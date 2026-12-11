/**
 * /api/breach — server-side HIBP (Have I Been Pwned) breach + paste lookup.
 *
 * Why this exists: HIBP's authenticated endpoints send no CORS headers and
 * their API key must never ship inside the static frontend bundle. This
 * function holds the key (env HIBP_API_KEY), calls HIBP for one email address,
 * and returns only the breach/paste metadata the Breach module renders.
 *
 * Deliberately returns metadata only — names, dates, data classes, record
 * counts, paste sources. It never returns passwords, hashes, cookies, stealer
 * logs or any credential material, even if HIBP's plan would allow it.
 *
 * GET /api/breach?email=user@example.com
 *   -> { breaches: [...], pastes: [...] }
 *   501 when no key is available (neither HIBP_API_KEY env nor X-HIBP-Key header)
 *   400 invalid email, 401 bad key, 429 upstream rate limit, 502 upstream error
 *
 * Configure: HIBP_API_KEY (optional 32-char hex subscription key — preferred,
 *            stays server-side), BREACH_ALLOWED_ORIGINS (comma-separated exact
 *            origins; defaults to the same origins as the OAuth endpoint).
 *
 * If HIBP_API_KEY is unset, the request's X-HIBP-Key header is used instead so
 * an operator can supply their own key from Breach settings without the key
 * ever being compiled into the site. Either way the key is never logged.
 */

const MAX_EMAIL = 254;

export default async function handler(req: any, res: any) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Vary", "Origin");

  const allowedOrigins = (process.env.BREACH_ALLOWED_ORIGINS ||
    process.env.OAUTH_ALLOWED_ORIGINS ||
    "https://fernandopoloklok-ship-it.github.io,https://authspy.vercel.app,https://osintape-api.vercel.app")
    .split(",").map((origin) => origin.trim()).filter(Boolean);
  // Browsers always send Origin, so an unlisted page is refused and can never
  // read a response. Header-less callers (curl, probes) are not a CORS surface.
  const origin = req.headers?.origin;
  if (typeof origin === "string" && origin !== "") {
    if (!allowedOrigins.includes(origin)) {
      res.status(403).json({ error: "origin not allowed" });
      return;
    }
    res.setHeader("Access-Control-Allow-Origin", origin);
  }
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "content-type, x-hibp-key");

  if (req.method === "OPTIONS") { res.status(204).end(); return; }
  if (req.method !== "GET") { res.status(405).json({ error: "method not allowed" }); return; }

  // Prefer the server-held key. A browser-supplied key is accepted only so a
  // self-hosted operator can bring their own; it is never logged or stored.
  const headerKey = req.headers?.["x-hibp-key"];
  const key = process.env.HIBP_API_KEY ||
    (typeof headerKey === "string" ? headerKey.trim() : "");
  if (!key) {
    res.status(501).json({ error: "HIBP_API_KEY is not configured on the breach server" });
    return;
  }
  if (!/^[a-f0-9]{32}$/i.test(key)) {
    res.status(500).json({ error: "configured HIBP key is malformed (expected 32 hex characters)" });
    return;
  }

  const email = typeof req.query?.email === "string" ? req.query.email.trim().toLowerCase() : "";
  if (!email || email.length > MAX_EMAIL || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    res.status(400).json({ error: "a valid email address is required" });
    return;
  }

  const base = "https://haveibeenpwned.com/api/v3";
  const headers = {
    "hibp-api-key": key,
    "user-agent": "SeeingEye-BreachModule/1.0",
    Accept: "application/json",
  };

  async function get(path: string): Promise<{ status: number; body: unknown }> {
    const r = await fetch(`${base}${path}`, { headers, signal: AbortSignal.timeout(10000) });
    if (r.status === 404) return { status: 200, body: [] };
    let body: unknown = null;
    try { body = await r.json(); } catch { /* empty body */ }
    return { status: r.status, body };
  }

  try {
    const [breaches, pastes] = await Promise.all([
      get(`/breachedaccount/${encodeURIComponent(email)}?truncateResponse=false`),
      get(`/pasteaccount/${encodeURIComponent(email)}`),
    ]);
    const failed = [breaches, pastes].find((r) => r.status !== 200);
    if (failed) {
      if (failed.status === 401) { res.status(401).json({ error: "invalid HIBP API key" }); return; }
      if (failed.status === 429) { res.status(429).json({ error: "HIBP rate limit exceeded" }); return; }
      res.status(502).json({ error: `HIBP responded ${failed.status}` });
      return;
    }
    res.status(200).json({
      emails: [email],
      breaches: Array.isArray(breaches.body) ? breaches.body : [],
      pastes: Array.isArray(pastes.body) ? pastes.body : [],
    });
  } catch {
    // Never surface raw upstream exception text.
    res.status(502).json({ error: "upstream breach lookup failed" });
  }
}
