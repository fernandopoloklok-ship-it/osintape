/**
 * Abuse controls for API routes. Configure UPSTASH_REDIS_REST_URL and
 * UPSTASH_REDIS_REST_TOKEN for atomic, cross-instance counters. Without both,
 * local development falls back to per-process memory; Vercel instances do not
 * share it, so that fallback is not a durable production quota.
 */
import { createHash } from "node:crypto";
import { getDailyLookupLimit } from "../src/lib/lookup-quota.js";

type Bucket = { count: number; resetAt: number };
type SecurityGlobal = typeof globalThis & { __osintapeBuckets?: Map<string, Bucket> };
const globalSecurity = globalThis as SecurityGlobal;
const buckets = globalSecurity.__osintapeBuckets ??= new Map<string, Bucket>();

export function clientAddress(req: any): string {
  // Vercel sets x-real-ip at the edge. Do not trust caller-controlled
  // x-forwarded-for values as an identity.
  const realIp = req.headers?.["x-real-ip"];
  if (typeof realIp === "string" && realIp.length <= 64) return realIp.trim();
  const socketIp = req.socket?.remoteAddress;
  return typeof socketIp === "string" ? socketIp.slice(0, 64) : "unknown";
}

export function checkWindow(key: string, limit: number, windowMs: number, now = Date.now()): { allowed: boolean; remaining: number; retryAfter: number } {
  let bucket = buckets.get(key);
  if (bucket && bucket.resetAt <= now) { buckets.delete(key); bucket = undefined; }
  if (!bucket) {
    if (buckets.size >= 10000) {
      for (const [k, v] of buckets) if (v.resetAt <= now) buckets.delete(k);
      if (buckets.size >= 10000) return { allowed: false, remaining: 0, retryAfter: 60 };
    }
    bucket = { count: 0, resetAt: now + windowMs };
    buckets.set(key, bucket);
  }
  if (bucket.count >= limit) return { allowed: false, remaining: 0, retryAfter: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)) };
  bucket.count++;
  return { allowed: true, remaining: limit - bucket.count, retryAfter: 0 };
}

export async function verifiedGitHubLogin(req: any): Promise<{ login: string; id: number } | null> {
  const authorization = req.headers?.authorization;
  if (typeof authorization !== "string" || authorization.length > 4200) return null;
  const match = /^Bearer\s+([A-Za-z0-9_\-.]+)$/i.exec(authorization);
  if (!match) return null;
  try {
    const response = await fetch("https://api.github.com/user", {
      headers: { Authorization: `Bearer ${match[1]}`, Accept: "application/vnd.github+json", "User-Agent": "IntelZ-Lookup-Guard" },
      signal: AbortSignal.timeout(3000),
      redirect: "error",
    });
    if (!response.ok) return null;
    const user = await response.json() as { login?: unknown; id?: unknown };
    if (typeof user.login !== "string" || !Number.isSafeInteger(user.id)) return null;
    return { login: user.login.toLowerCase(), id: user.id as number };
  } catch { return null; }
}

export function rateLimitResponse(res: any, retryAfter: number, message = "Too many requests. Try again shortly."): void {
  res.setHeader("Retry-After", String(retryAfter));
  res.setHeader("Cache-Control", "no-store");
  res.status(429).json({ error: message, retry_after: retryAfter });
}

const REDIS_LIMIT_SCRIPT = "local n=redis.call('INCR',KEYS[1]); if n==1 then redis.call('PEXPIRE',KEYS[1],ARGV[1]); end; local ttl=redis.call('PTTL',KEYS[1]); local lim=tonumber(ARGV[2]); return {n<=lim and 1 or 0, math.max(0,lim-n), math.max(1,math.ceil(ttl/1000))}";

async function consume(key: string, limit: number, windowMs: number): Promise<{ allowed: boolean; remaining: number; retryAfter: number }> {
  const endpoint = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!endpoint && !token) return checkWindow(key, limit, windowMs);
  if (!endpoint || !token) throw new Error("rate limit store is only partially configured");
  let url: URL;
  try { url = new URL(endpoint); } catch { throw new Error("invalid rate limit store URL"); }
  if (url.protocol !== "https:" || !url.hostname.endsWith(".upstash.io") || url.username || url.password) {
    throw new Error("rate limit store URL must be a trusted Upstash HTTPS endpoint");
  }
  const response = await fetch(url.toString().replace(/\/$/, ""), {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(["EVAL", REDIS_LIMIT_SCRIPT, "1", `osintape:${key}`, String(Math.max(1000, Math.ceil(windowMs))), String(limit)]),
    signal: AbortSignal.timeout(2500),
    redirect: "error",
  });
  if (!response.ok) throw new Error("rate limit store rejected the counter operation");
  const payload = await response.json() as { result?: unknown };
  if (!Array.isArray(payload.result) || payload.result.length < 3) throw new Error("invalid rate limit store response");
  const [allowed, remaining, retryAfter] = payload.result.map(Number);
  if (![allowed, remaining, retryAfter].every(Number.isFinite)) throw new Error("invalid rate limit store values");
  return { allowed: allowed === 1, remaining, retryAfter: Math.max(1, retryAfter) };
}

function storageUnavailable(res: any): void {
  res.status(503).json({ error: "Rate-limit storage is unavailable; lookup requests are temporarily blocked." });
}

export async function allowRequest(req: any, res: any, scope: string, limit: number, windowMs: number): Promise<boolean> {
  const ip = clientAddress(req);
  try {
    const result = await consume(`${scope}:ip:${ip}`, limit, windowMs);
    res.setHeader("X-RateLimit-Limit", String(limit));
    res.setHeader("X-RateLimit-Remaining", String(result.remaining));
    res.setHeader("X-RateLimit-Storage", process.env.UPSTASH_REDIS_REST_URL ? "shared" : "local-fallback");
    if (!result.allowed) rateLimitResponse(res, result.retryAfter);
    return result.allowed;
  } catch {
    storageUnavailable(res);
    return false;
  }
}

export async function allowLookup(req: any, res: any): Promise<{ allowed: boolean; owner: boolean; remaining: number }> {
  const identity = await verifiedGitHubLogin(req);
  const ip = clientAddress(req);
  try {
    // Burst limits also apply to the allowlisted owner.
    const burst = await consume(`kryptonite:burst:${ip}`, 20, 60_000);
    if (!burst.allowed) {
      rateLimitResponse(res, burst.retryAfter);
      return { allowed: false, owner: false, remaining: 0 };
    }
    const owner = identity?.login === "fernandopoloklok";
    if (owner) return { allowed: true, owner: true, remaining: Number.POSITIVE_INFINITY };
    const dailyLimit = getDailyLookupLimit("github", identity?.login);
    const now = new Date();
    const dayKey = now.toISOString().slice(0, 10);
    const untilUtcReset = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1) - now.getTime();
    const key = identity ? `kryptonite:day:${dayKey}:github:${identity.id}` : `kryptonite:day:${dayKey}:ip:${ip}`;
    const daily = await consume(key, dailyLimit, untilUtcReset);
    res.setHeader("X-RateLimit-Daily-Limit", String(dailyLimit));
    res.setHeader("X-RateLimit-Daily-Remaining", String(daily.remaining));
    res.setHeader("X-RateLimit-Storage", process.env.UPSTASH_REDIS_REST_URL ? "shared" : "local-fallback");
    if (!daily.allowed) {
      rateLimitResponse(res, daily.retryAfter, `Daily lookup limit reached (${dailyLimit}). Resets at 00:00 UTC.`);
      return { allowed: false, owner: false, remaining: 0 };
    }
    return { allowed: true, owner: false, remaining: daily.remaining };
  } catch {
    storageUnavailable(res);
    return { allowed: false, owner: false, remaining: 0 };
  }
}

export async function allowGuestPreview(req: any, res: any): Promise<boolean> {
  const ipHash = createHash("sha256").update(clientAddress(req)).digest("hex");
  try {
    // One anonymous preview per source IP for ten years. A shared Upstash
    // counter makes this consistent across serverless instances; the browser
    // also remembers its use for a friendlier UI.
    const result = await consume(`guest:email-preview:${ipHash}`, 1, 10 * 365 * 24 * 60 * 60 * 1000);
    res.setHeader("X-Guest-Preview-Remaining", String(result.remaining));
    res.setHeader("X-RateLimit-Storage", process.env.UPSTASH_REDIS_REST_URL ? "shared" : "local-fallback");
    if (!result.allowed) rateLimitResponse(res, result.retryAfter, "This network has already used its one anonymous preview.");
    return result.allowed;
  } catch {
    storageUnavailable(res);
    return false;
  }
}
