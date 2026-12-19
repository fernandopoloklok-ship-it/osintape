import { createHash, randomBytes } from "node:crypto";
/**
 * Abuse controls for API routes. Configure UPSTASH_REDIS_REST_URL and
 * UPSTASH_REDIS_REST_TOKEN for atomic, cross-instance counters. Without both,
 * local development falls back to per-process memory; Vercel instances do not
 * share it, so this fallback is not a durable production burst limiter.
 */

type Bucket = { count: number; resetAt: number; kind: "ip" | "global" };
type DailyQuota = { day: string; total: number; agent: number };
type LookupTicket = { remaining: number; expiresAt: number };
type SecurityGlobal = typeof globalThis & { __osintapeBuckets?: Map<string, Bucket>; __osintapeDailyQuota?: Map<string, DailyQuota>; __osintapeLookupTickets?: Map<string, LookupTicket> };
const globalSecurity = globalThis as SecurityGlobal;
const buckets = globalSecurity.__osintapeBuckets ??= new Map<string, Bucket>();
const dailyQuotas = globalSecurity.__osintapeDailyQuota ??= new Map<string, DailyQuota>();
const lookupTickets = globalSecurity.__osintapeLookupTickets ??= new Map<string, LookupTicket>();

export function clientAddress(req: any): string {
  // Vercel sets x-real-ip at the edge. Do not trust caller-controlled
  // x-forwarded-for values as an identity.
  const realIp = req.headers?.["x-real-ip"];
  if (typeof realIp === "string" && realIp.length <= 64) return realIp.trim();
  const socketIp = req.socket?.remoteAddress;
  return typeof socketIp === "string" ? socketIp.slice(0, 64) : "unknown";
}

/* Expiry GC runs at most once a second: sweeping the whole map on every
   insert let a flood of caller-chosen keys burn CPU proportional to the
   map size. Per-bucket expiry on read still handles normal turnover. */
let lastExpirySweep = 0;

export function checkWindow(key: string, limit: number, windowMs: number, now = Date.now(), kind: "ip" | "global" = "ip"): { allowed: boolean; remaining: number; retryAfter: number } {
  let bucket = buckets.get(key);
  if (bucket && bucket.resetAt <= now) { buckets.delete(key); bucket = undefined; }
  if (!bucket) {
    if (buckets.size >= 10000) {
      if (now - lastExpirySweep > 1000) {
        for (const [k, v] of buckets) if (v.resetAt <= now) buckets.delete(k);
        lastExpirySweep = now;
      }
      // Evict within the caller's own class first, so an ip-keyed flood can
      // never reset a global cap; then any non-global entry. NEVER deny:
      // a full map must degrade throttling, not lock every caller out.
      if (buckets.size >= 10000) {
        for (const [k, v] of buckets) {
          if (v.kind === kind) { buckets.delete(k); if (buckets.size < 10000) break; }
        }
      }
      if (buckets.size >= 10000) {
        for (const [k, v] of buckets) {
          if (v.kind !== "global") { buckets.delete(k); if (buckets.size < 10000) break; }
        }
      }
      while (buckets.size >= 10000) {
        const oldest = buckets.keys().next().value;
        if (oldest === undefined) break;
        buckets.delete(oldest);
      }
    }
    bucket = { count: 0, resetAt: now + windowMs, kind };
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

async function consume(key: string, limit: number, windowMs: number, kind: "ip" | "global" = "ip"): Promise<{ allowed: boolean; remaining: number; retryAfter: number }> {
  const endpoint = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!endpoint && !token) return checkWindow(key, limit, windowMs, Date.now(), kind);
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

export async function allowRequest(req: any, res: any, scope: string, limit: number, windowMs: number, requireShared = false, global = false): Promise<boolean> {
  const kind = global ? "global" : "ip";
  const id = global ? "1" : clientAddress(req);
  if (requireShared && (!process.env.UPSTASH_REDIS_REST_URL || !process.env.UPSTASH_REDIS_REST_TOKEN)
    && (process.env.NODE_ENV === "production" || process.env.VERCEL === "1")) {
    storageUnavailable(res);
    return false;
  }
  try {
    const result = await consume(`${scope}:${kind}:${id}`, limit, windowMs, kind);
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
  // Shared storage in production: the lookup burst guard must be the
  // coordinated, durable counter, not a per-instance memory fallback —
  // and production already requires shared storage for daily tickets.
  return allowRequest(req, res, "kryptonite:lookup", 20, 60_000, true);
}


const DAILY_QUOTA_LUA = "local total=tonumber(redis.call('GET',KEYS[1]) or '0'); local agent=tonumber(redis.call('GET',KEYS[2]) or '0'); local isAgent=ARGV[2]=='1'; if total>=60 then return {0,1,60-total,10-agent}; end; if isAgent and agent>=10 then return {0,2,60-total,10-agent}; end; total=redis.call('INCR',KEYS[1]); if total==1 then redis.call('PEXPIRE',KEYS[1],ARGV[1]); end; if isAgent then agent=redis.call('INCR',KEYS[2]); if agent==1 then redis.call('PEXPIRE',KEYS[2],ARGV[1]); end; end; redis.call('SET',KEYS[3],'1','PX',600000); return {1,0,60-total,10-agent}";

export type DailyQuotaResult = { allowed: boolean; remaining: number; agentRemaining: number; retryAfter: number; reason?: "total" | "agent"; ticket?: string };

export async function reserveDailyLookup(identity: string, isAgent: boolean, now = Date.now()): Promise<DailyQuotaResult> {
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(identity)) throw new Error("invalid quota identity");
  const date = new Date(now);
  const day = date.toISOString().slice(0, 10);
  const resetAt = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + 1);
  const retryAfter = Math.max(1, Math.ceil((resetAt - now) / 1000));
  const endpoint = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!endpoint && !token && (process.env.NODE_ENV === "production" || process.env.VERCEL === "1")) {
    throw new Error("shared quota storage is not configured");
  }
  if (!endpoint && !token) {
    let usage = dailyQuotas.get(identity);
    if (!usage || usage.day !== day) usage = { day, total: 0, agent: 0 };
    if (usage.total >= 60) {
      dailyQuotas.set(identity, usage);
      return { allowed: false, remaining: 0, agentRemaining: Math.max(0, 10 - usage.agent), retryAfter, reason: "total" };
    }
    if (isAgent && usage.agent >= 10) {
      dailyQuotas.set(identity, usage);
      return { allowed: false, remaining: 60 - usage.total, agentRemaining: 0, retryAfter, reason: "agent" };
    }
    usage.total++;
    if (isAgent) usage.agent++;
    dailyQuotas.set(identity, usage);
    const ticket = randomBytes(18).toString("base64url");
    lookupTickets.set(createHash("sha256").update(`${identity}:${ticket}`).digest("hex"), { remaining: 1, expiresAt: now + 600_000 });
    return { allowed: true, remaining: 60 - usage.total, agentRemaining: 10 - usage.agent, retryAfter, ticket };
  }
  if (!endpoint || !token) throw new Error("rate-limit storage is only partially configured");
  let url: URL;
  try { url = new URL(endpoint); } catch { throw new Error("invalid rate-limit storage URL"); }
  if (url.protocol !== "https:" || !url.hostname.endsWith(".upstash.io") || url.username || url.password) {
    throw new Error("rate-limit storage URL must be a trusted Upstash HTTPS endpoint");
  }
  const digest = createHash("sha256").update(identity).digest("hex");
  const prefix = `osintape:daily:${digest}:${day}`;
  const ticket = randomBytes(18).toString("base64url");
  const ticketKey = `osintape:ticket:${createHash("sha256").update(`${identity}:${ticket}`).digest("hex")}`;
  const response = await fetch(url.toString().replace(/\/$/, ""), {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(["EVAL", DAILY_QUOTA_LUA, "3", `${prefix}:total`, `${prefix}:agent`, ticketKey, String(retryAfter * 1000), isAgent ? "1" : "0"]),
    signal: AbortSignal.timeout(2500),
    redirect: "error",
  });
  if (!response.ok) throw new Error("rate-limit store rejected the quota reservation");
  const payload = await response.json() as { result?: unknown };
  if (!Array.isArray(payload.result) || payload.result.length < 4) throw new Error("invalid daily quota response");
  const [allowed, reason, remaining, agentRemaining] = payload.result.map(Number);
  if (![allowed, reason, remaining, agentRemaining].every(Number.isFinite)) throw new Error("invalid daily quota values");
  return {
    allowed: allowed === 1,
    remaining: Math.max(0, remaining),
    agentRemaining: Math.max(0, agentRemaining),
    retryAfter,
    ...(allowed === 1 ? { ticket } : { reason: reason === 2 ? "agent" : "total" }),
  };
}


const CONSUME_TICKET_LUA = "local n=tonumber(redis.call('GET',KEYS[1]) or '0'); if n<1 then return 0; end; if n==1 then redis.call('DEL',KEYS[1]); else redis.call('DECR',KEYS[1]); end; return 1";

export async function consumeLookupTicket(identity: string, ticket: unknown): Promise<boolean> {
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(identity) || typeof ticket !== "string" || !/^[A-Za-z0-9_-]{20,100}$/.test(ticket)) return false;
  const ticketDigest = createHash("sha256").update(`${identity}:${ticket}`).digest("hex");
  const endpoint = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!endpoint && !token && (process.env.NODE_ENV === "production" || process.env.VERCEL === "1")) {
    throw new Error("shared quota storage is not configured");
  }
  if (!endpoint && !token) {
    const key = ticketDigest;
    const stored = lookupTickets.get(key);
    if (!stored || stored.expiresAt <= Date.now() || stored.remaining < 1) { lookupTickets.delete(key); return false; }
    stored.remaining--;
    if (stored.remaining < 1) lookupTickets.delete(key);
    return true;
  }
  if (!endpoint || !token) throw new Error("rate-limit storage is only partially configured");
  let url: URL;
  try { url = new URL(endpoint); } catch { throw new Error("invalid rate-limit storage URL"); }
  if (url.protocol !== "https:" || !url.hostname.endsWith(".upstash.io") || url.username || url.password) throw new Error("rate-limit storage URL must be a trusted Upstash HTTPS endpoint");
  const response = await fetch(url.toString().replace(/\/$/, ""), {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(["EVAL", CONSUME_TICKET_LUA, "1", `osintape:ticket:${ticketDigest}`]),
    signal: AbortSignal.timeout(2500),
    redirect: "error",
  });
  if (!response.ok) throw new Error("rate-limit store rejected the reservation ticket");
  const payload = await response.json() as { result?: unknown };
  return Number(payload.result) === 1;
}
