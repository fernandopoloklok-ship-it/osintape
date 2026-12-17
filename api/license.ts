import { allowRequest } from "./_security.js";
import { authenticateLicenseKey, licenseTokenFromRequest, verifyLicenseToken } from "./_license.js";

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
  if (!await allowRequest(req, res, "license", 10, 15 * 60_000)) return;

  const body = req.body && typeof req.body === "object" ? req.body : {};
  if (body.action === "login") {
    if (!process.env.LICENSE_KEY || (process.env.LICENSE_SESSION_SECRET || "").length < 32) {
      res.status(503).json({ error: "License sign-in is not configured on the service." });
      return;
    }
    const session = authenticateLicenseKey(body.key);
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
    res.status(200).json({ ok: true, expiresAt: session.exp });
    return;
  }

  res.status(400).json({ error: "action must be login or verify" });
}
