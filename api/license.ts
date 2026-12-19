import { allowRequest, reserveDailyLookup } from "./_security.js";
import { authenticateLicenseKey, authenticateOwnershipKey, licenseTokenFromRequest, verifyLicenseToken } from "./_license.js";

const MAX_BODY_BYTES = 4096;

export default async function handler(req: any, res: any) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Vary", "Origin");
  const allowedOrigins = new Set([
    "https://fernandopoloklok-ship-it.github.io",
    "http://localhost:5173",
    ...(process.env.BREACH_ALLOWED_ORIGINS || "").split(","),
    ...(process.env.OAUTH_ALLOWED_ORIGINS || "").split(","),
  ].map((origin) => origin.trim()).filter(Boolean));

  const origin = req.headers?.origin;
  if (typeof origin === "string" && origin !== "") {
    if (!allowedOrigins.has(origin)) {
      res.status(403).json({ error: "origin not allowed" });
      return;
    }
    res.setHeader("Access-Control-Allow-Origin", origin);
  }
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "content-type, authorization");

  if (req.method === "OPTIONS") { res.status(204).end(); return; }
  if (req.method !== "POST") { res.status(405).json({ error: "method not allowed" }); return; }
  if (Number(req.headers?.["content-length"] || 0) > MAX_BODY_BYTES) {
    res.status(413).json({ error: "request body too large" });
    return;
  }
  const body = req.body && typeof req.body === "object" ? req.body : {};
  if (body.action === "reserve") {
    const session = verifyLicenseToken(licenseTokenFromRequest(req));
    if (!session) { res.status(401).json({ error: "A valid license session is required." }); return; }
    if (session.tier === "owner") { res.status(200).json({ ok: true, unlimited: true }); return; }
    if (!await allowRequest(req, res, "license-reserve", 60, 60_000, true)) return;
    if (!session.quotaId) { res.status(401).json({ error: "License session cannot reserve lookups. Sign in again." }); return; }
    try {
      const quota = await reserveDailyLookup(session.quotaId, body.kind === "agent");
      if (!quota.allowed) {
        res.setHeader("Retry-After", String(quota.retryAfter));
        res.status(429).json({ error: quota.reason === "agent" ? "Daily Intel Agent limit reached (10 lookups). Try again tomorrow." : "Daily lookup limit reached (60 lookups across modules). Try again tomorrow.", retry_after: quota.retryAfter, remaining: quota.remaining, agent_remaining: quota.agentRemaining });
        return;
      }
      res.status(200).json({ ok: true, remaining: quota.remaining, agent_remaining: quota.agentRemaining, reservation: quota.ticket });
      return;
    } catch {
      res.status(503).json({ error: "Shared daily quota storage is unavailable. Lookups are temporarily blocked to prevent quota bypass." });
      return;
    }
  }
  const isLogin = body.action === "login" || body.action === "login-owner";
  if (body.action === "login-owner" && !await allowRequest(req, res, "owner-login-global", 5, 15 * 60_000, true, true)) return;
  // Sign-in is globally capped (not only per source address): the source
  // address is caller-choosable from the browser, so a per-address limit
  // alone multiplies guesses against the license key without bound.
  if (isLogin && !await allowRequest(req, res, "login-global", 20, 15 * 60_000, true, true)) return;
  if (!await allowRequest(req, res, "license", 10, 15 * 60_000, isLogin)) return;
  if (isLogin) {
    const ownerLogin = body.action === "login-owner";
    if ((!ownerLogin && !process.env.LICENSE_KEY) || (process.env.LICENSE_SESSION_SECRET || "").length < 32) {
      res.status(503).json({ error: "License sign-in is not configured on the service." });
      return;
    }
    if (ownerLogin && !process.env.OWNERSHIP_KEY) {
      res.status(503).json({ error: "Ownership authorization is not configured on the service." });
      return;
    }
    const session = ownerLogin ? authenticateOwnershipKey(body.key) : authenticateLicenseKey(body.key);
    if (!session) {
      res.status(401).json({ error: "That license key was not accepted." });
      return;
    }
    res.status(200).json({ ok: true, ...session });
    return;
  }

  if (body.action === "verify") {
    const session = verifyLicenseToken(licenseTokenFromRequest(req));
    if (!session) {
      res.status(401).json({ error: "License session expired. Enter the key again." });
      return;
    }
    res.status(200).json({ ok: true, expiresAt: session.exp, tier: session.tier, accountId: session.accountId });
    return;
  }

  res.status(400).json({ error: "action must be login, verify, or reserve" });
}
