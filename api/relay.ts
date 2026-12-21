/**
 * /api/relay — server-side read relay for CORS-blind public sources.
 *
 * The console races public-source reads through third-party CORS proxies;
 * those are blocked by shields and change without notice, which is why the
 * Roblox checks, TikTok checks and the Discord connection sources (Spotify,
 * TikTok, Roblox links) failed from some networks. This route fetches an
 * exact-match allowlisted https host from the server — no CORS, no third
 * party — and returns the upstream status and body unchanged, so a 404
 * still reads as "no match" after the hop.
 *
 * SSRF hardening: https only, no credentials, no port, hostname must be on
 * the allowlist (exact match), redirects refused, body capped, GET only,
 * burst-limited per source address.
 *
 * GET /api/relay?url=<encoded>  ->  upstream body with the upstream status
 * 400 bad or foreign url, 403 origin not allowed, 405 method,
 * 413 upstream body too large, 502 upstream unreachable
 */

import { allowRequest } from "./_security.js";

/** remux-free passthrough; the8s upstream cap keeps a stuck host harmless */
export const config = { maxDuration: 15 };

/** Exact hostnames the console may read through this route. */
const ALLOWED_HOSTS = new Set([
  // Roblox account checks
  "users.roblox.com", "thumbnails.roblox.com", "friends.roblox.com",
  "users.roproxy.com", "friends.roproxy.com",
  // TikTok account checks
  "tikwm.com", "www.tiktok.com",
  // Discord profile + connected accounts (Spotify, TikTok, Roblox links)
  "dcdn.dstn.to", "japi.rest", "discord.dog",
  // Focused platform rows: profile-page reads (page-meta reader leads here
  // instead of through third-party proxies)
  "www.twitch.tv", "www.youtube.com", "m.youtube.com", "t.me",
  "linktr.ee", "soundcloud.com", "www.soundcloud.com",
  // Bluesky public appview — the profile API the browser reader falls back to
  "public.api.bsky.app",
]);

const MAX_URL = 2048;
const MAX_BODY = 1_500_000;

export default async function handler(req: any, res: any) {
  res.setHeader("Vary", "Origin");
  res.setHeader("Cache-Control", "no-store");
  const allowedOrigins = (process.env.RELAY_ALLOWED_ORIGINS || process.env.MEDIA_ALLOWED_ORIGINS || process.env.OAUTH_ALLOWED_ORIGINS ||
    "https://fernandopoloklok-ship-it.github.io,https://authspy.vercel.app,https://osintape-api.vercel.app")
    .split(",").map((value: string) => value.trim()).filter(Boolean);
  const origin = req.headers?.origin;
  if (typeof origin === "string" && origin !== "") {
    if (!allowedOrigins.includes(origin)) { res.status(403).json({ error: "origin not allowed" }); return; }
    res.setHeader("Access-Control-Allow-Origin", origin);
  }

  if (req.method === "OPTIONS") { res.status(204).end(); return; }
  if (req.method !== "GET") { res.status(405).json({ error: "method not allowed" }); return; }
  if (!await allowRequest(req, res, "relay", 60, 60_000)) return;

  const raw = typeof req.query?.url === "string" ? req.query.url : "";
  if (!raw || raw.length > MAX_URL) { res.status(400).json({ error: "url must be a valid absolute URL" }); return; }
  let target: URL;
  try { target = new URL(raw); } catch { res.status(400).json({ error: "url must be a valid absolute URL" }); return; }
  const host = target.hostname.toLowerCase();
  if (target.protocol !== "https:" || target.username || target.password ||
      (target.port && target.port !== "443") || !ALLOWED_HOSTS.has(host)) {
    res.status(400).json({ error: "url host is not on the relay allowlist" });
    return;
  }

  try {
    const upstream = await fetch(target.toString(), {
      redirect: "error",
      signal: AbortSignal.timeout(8000),
      headers: {
        "Accept": "*/*",
        "User-Agent": "Mozilla/5.0 (compatible; ArchiveHunt-ReadRelay/1.0)",
      },
    });
    const text = await upstream.text();
    if (text.length > MAX_BODY) { res.status(413).json({ error: "upstream body too large" }); return; }
    res.status(upstream.status);
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.end(text);
  } catch {
    res.status(502).json({ error: "upstream unreachable" });
  }
}
