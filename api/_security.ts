/**
 * Abuse controls for API routes. Configure UPSTASH_REDIS_REST_URL and
 * UPSTASH_REDIS_REST_TOKEN for atomic, cross-instance counters. Without both,
 * local development falls back to per-process memory; Vercel instances do not
 * share it, so this fallback is not a durable production burst limiter.
 */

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

export async function allowLookup(req: any, res: any): Promise<boolean> {
  return allowRequest(req, res, "kryptonite:lookup", 20, 60_000);
}
