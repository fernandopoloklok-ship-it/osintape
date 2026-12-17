/**
 * /api/oauth — exchanges a GitHub OAuth ?code for an access token.
 *
 * GitHub's token endpoint (github.com/login/oauth/access_token) does not
 * send CORS headers, so browsers cannot call it directly. This Vercel
 * serverless function does the exchange server-side and returns the token
 * only to configured deployment origins. Configure OAUTH_ALLOWED_ORIGINS
 * for additional deployments; arbitrary origins are rejected.
 *
 * The client secret lives here (or in Vercel env vars) — never in the
 * browser bundle.
 */

import { allowRequest } from "./_security.js";
import { ACCOUNT_SIGN_IN_ENABLED } from "../src/lib/auth.config.js";

interface OAuthBody {
  code?: string;
  redirect_uri?: string;
  /** browser-held app credentials (self-registered via the manifest flow) */
  client_id?: string;
  client_secret?: string;
}

const CLIENT_ID = process.env.GITHUB_CLIENT_ID || "__GITHUB_CLIENT_ID__";
const CLIENT_SECRET = process.env.GITHUB_CLIENT_SECRET || "__GITHUB_CLIENT_SECRET__";
const CONFIGURED = !CLIENT_ID.startsWith("__") && !CLIENT_SECRET.startsWith("__");

export default async function handler(req: any, res: any) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Vary", "Origin");
  const configuredOrigins = (process.env.OAUTH_ALLOWED_ORIGINS || "")
    .split(",").map((origin) => origin.trim()).filter(Boolean);
  const allowedOrigins = new Set([
    "https://fernandopoloklok-ship-it.github.io",
    "https://osintape-api.vercel.app",
    "https://osintape-api-fernandopoloklok-5962s-projects.vercel.app",
    ...configuredOrigins,
  ]);
  // Browsers always send Origin, so an unlisted page is refused and can never
  // read a response. Header-less callers (curl, probes) are not a CORS surface.
  const origin = req.headers?.origin;
  if (typeof origin === "string" && origin !== "") {
    if (!allowedOrigins.has(origin)) {
      res.status(403).json({ error: "origin not allowed" });
      return;
    }
    res.setHeader("Access-Control-Allow-Origin", origin);
  }
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "content-type");

  if (req.method === "OPTIONS") { res.status(204).end(); return; }
  if (req.method === "POST" && !ACCOUNT_SIGN_IN_ENABLED) {
    res.status(503).json({ error: "sign_in_disabled", error_description: "Account sign-in is temporarily disabled." });
    return;
  }
  if (!await allowRequest(req, res, "oauth", 10, 10 * 60_000)) return;
  if (req.method === "GET") {
    // Readiness probe: no secrets, just whether the exchange can work.
    res.status(200).json({
      ok: true,
      service: "oauth-exchange",
      method: "POST { code, redirect_uri, client_id?, client_secret? }",
      server_credentials: CONFIGURED
        ? { client_id: CLIENT_ID.startsWith("__") ? "missing" : "set", client_secret: CLIENT_SECRET.startsWith("__") ? "missing" : "set" }
        : { client_id: "missing", client_secret: "missing" },
      accepts_browser_credentials: true,
      hint: CONFIGURED
        ? "Server-side OAuth app configured; the browser may omit client_id/client_secret."
        : "No server-side OAuth app configured; the browser must send client_id and client_secret (register the app at github.com/settings/applications).",
    });
    return;
  }
  if (req.method !== "POST") { res.status(405).json({ error: "method not allowed" }); return; }

  if (Number(req.headers?.["content-length"] || 0) > 8192) {
    res.status(413).json({ error: "request body too large" });
    return;
  }
  try {
    const body: OAuthBody = typeof req.body === "object" && req.body ? req.body : JSON.parse(req.body || "{}");
    const { code, redirect_uri } = body;
    if (typeof code !== "string" || code.length < 1 || code.length > 512 ||
        typeof redirect_uri !== "string" || redirect_uri.length > 2048) {
      res.status(400).json({ error: "missing code or redirect_uri" });
      return;
    }
    const callback = new URL(redirect_uri);
    // Bind the exchange to the requesting deployment, not an arbitrary callback.
    if (callback.origin !== origin || callback.username || callback.password || callback.hash || callback.search ||
        (origin === "https://fernandopoloklok-ship-it.github.io" && callback.pathname !== "/osintape/")) {
      res.status(400).json({ error: "invalid redirect_uri" });
      return;
    }
    if ((body.client_id && (typeof body.client_id !== "string" || body.client_id.length > 128)) ||
        (body.client_secret && (typeof body.client_secret !== "string" || body.client_secret.length > 256))) {
      res.status(400).json({ error: "invalid credentials format" });
      return;
    }
    const cid = body.client_id || CLIENT_ID;
    const sec = body.client_secret || CLIENT_SECRET;
    if (!cid || cid.startsWith("__") || !sec || sec.startsWith("__")) {
      res.status(501).json({
        error: "oauth_not_configured",
        error_description:
          "No GitHub OAuth app is configured for this exchange. Register one at github.com/settings/applications and set GITHUB_CLIENT_ID / GITHUB_CLIENT_SECRET for this deployment, or sign in with the app credentials the browser supplies.",
      });
      return;
    }

    const gh = await fetch("https://github.com/login/oauth/access_token", {
      method: "POST",
      signal: AbortSignal.timeout(10000),
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
      },
      body: new URLSearchParams({
        client_id: cid,
        client_secret: sec,
        code,
        redirect_uri,
      }).toString(),
    });
    const j = await gh.json() as {
      access_token?: string; scope?: string; token_type?: string;
      error?: string; error_description?: string;
    };

    if (!j.access_token) {
      res.status(502).json({
        error: j.error || "exchange_failed",
        error_description: j.error_description || "GitHub did not return a token",
      });
      return;
    }
    res.status(200).json({ access_token: j.access_token, scope: j.scope, token_type: j.token_type });
  } catch {
    res.status(400).json({ error: "OAuth exchange failed" });
  }
}
