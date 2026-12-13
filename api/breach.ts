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
 * GET /api/breach?email=user@example.com            -> HIBP, then XposedOrNot
 * GET /api/breach?email=...&source=xon               -> XposedOrNot only
 *
 * Always answers 200 with a `sources` envelope so one dead provider cannot
 * blank the whole panel:
 *   { sources: [ { id: "hibp", status: "ok"|"unavailable"|"error", ... },
 *                { id: "xon",  status: ..., breaches: [...] } ] }
 *
 * HIBP without a key is reported as `unavailable` — not an error — because the
 * keyless corpus still has value and an operator reading "failed" assumes the
 * whole lookup is broken.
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
  const key = (process.env.HIBP_API_KEY ||
    (typeof headerKey === "string" ? headerKey.trim() : "")).trim();
  const keyUsable = /^[a-f0-9]{32}$/i.test(key);

  const email = typeof req.query?.email === "string" ? req.query.email.trim().toLowerCase() : "";
  if (!email || email.length > MAX_EMAIL || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    res.status(400).json({ error: "a valid email address is required" });
    return;
  }

  const only = typeof req.query?.source === "string" ? req.query.source.toLowerCase() : "";

  /* ------------------------------ HIBP ------------------------------ */

  interface SourceAnswer {
    id: string;
    label: string;
    status: "ok" | "unavailable" | "error";
    breaches?: unknown[];
    pastes?: unknown[];
    reason?: string;
    how?: string;
  }

  /** HIBP: rich metadata, needs a subscription key. */
  const runHibp = async (): Promise<SourceAnswer> => {
    if (!key) {
      return {
        id: "hibp",
        label: "Have I Been Pwned",
        status: "unavailable",
        reason: "no subscription key on this server",
        how: "Add HIBP_API_KEY to the deployment (or paste a 32-character key in Breach settings) to unlock dates, data classes and paste records.",
      };
    }
    if (!keyUsable) {
      return {
        id: "hibp",
        label: "Have I Been Pwned",
        status: "unavailable",
        reason: "the configured key is not 32 hex characters",
        how: "Re-paste the subscription key; HIBP keys are 32 hex characters.",
      };
    }
    const headers = {
      "hibp-api-key": key,
      "user-agent": "SeeingEye-BreachModule/2.0",
      Accept: "application/json",
    };
    async function get(path: string): Promise<{ status: number; body: unknown }> {
      const r = await fetch(`https://haveibeenpwned.com/api/v3${path}`, {
        headers, signal: AbortSignal.timeout(12000),
      });
      if (r.status === 404) return { status: 200, body: [] };
      let body: unknown = null;
      try { body = await r.json(); } catch { /* empty */ }
      return { status: r.status, body };
    }
    const [breaches, pastes] = await Promise.all([
      get(`/breachedaccount/${encodeURIComponent(email)}?truncateResponse=false`),
      get(`/pasteaccount/${encodeURIComponent(email)}`),
    ]);
    const failed = [breaches, pastes].find((r) => r.status !== 200);
    if (failed) {
      if (failed.status === 401) {
        return { id: "hibp", label: "Have I Been Pwned", status: "error",
          reason: "HIBP rejected the API key", how: "The subscription key is wrong or expired." };
      }
      if (failed.status === 429) {
        return { id: "hibp", label: "Have I Been Pwned", status: "error",
          reason: "HIBP rate limit reached", how: "Wait a minute and retry." };
      }
      return { id: "hibp", label: "Have I Been Pwned", status: "error", reason: `HIBP responded ${failed.status}` };
    }
    return {
      id: "hibp",
      label: "Have I Been Pwned",
      status: "ok",
      breaches: Array.isArray(breaches.body) ? breaches.body : [],
      pastes: Array.isArray(pastes.body) ? pastes.body : [],
    };
  };

  /* --------------------------- XposedOrNot --------------------------- */

  /**
   * XposedOrNot: keyless, so this is the source that always has to work.
   * It is fetched here rather than in the browser on purpose — the browser
   * call is subject to CORS and to whatever extension or DNS block the
   * operator has, and a dead keyless source is what made "email services
   * still won't work" true even when the address had hundreds of breaches.
   */
  const runXon = async (): Promise<SourceAnswer> => {
    try {
      const r = await fetch(
        `https://api.xposedornot.com/v1/check-email/${encodeURIComponent(email)}`,
        {
          headers: { Accept: "application/json", "user-agent": "SeeingEye-BreachModule/2.0" },
          signal: AbortSignal.timeout(15000),
        },
      );
      let body: any = null;
      try { body = await r.json(); } catch { /* empty */ }

      // 404 is their documented "not found", and it arrives with an error body.
      if (r.status === 404) {
        return { id: "xon", label: "XposedOrNot", status: "ok", breaches: [] };
      }
      if (!r.ok) {
        return { id: "xon", label: "XposedOrNot", status: "error", reason: `XposedOrNot responded ${r.status}` };
      }
      // Their payload is `breaches: [[a, b, c]]` — a list of lists of names.
      const raw = body?.breaches;
      const names: string[] = Array.isArray(raw)
        ? (raw as unknown[]).flat().filter((x): x is string => typeof x === "string")
        : [];
      return { id: "xon", label: "XposedOrNot", status: "ok", breaches: names };
    } catch (e) {
      const timedOut = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
      return {
        id: "xon",
        label: "XposedOrNot",
        status: "error",
        reason: timedOut ? "XposedOrNot did not answer within 15s" : "could not reach XposedOrNot",
      };
    }
  };

  try {
    const wanted = only === "xon"
      ? [runXon()]
      : only === "hibp"
        ? [runHibp()]
        // Both at once: whichever answers, the operator gets something.
        : [runHibp(), runXon()];
    const sources = await Promise.all(wanted);
    const usable = sources.filter((s) => s.status === "ok");
    res.status(200).json({
      emails: [email],
      ok: usable.length > 0,
      // Flat fields kept for older bundles that predate the envelope.
      breaches: (sources.find((s) => s.id === "hibp")?.breaches as unknown[]) ?? [],
      pastes: (sources.find((s) => s.id === "hibp")?.pastes as unknown[]) ?? [],
      sources,
    });
  } catch {
    // Never surface raw upstream exception text.
    res.status(502).json({ error: "upstream breach lookup failed" });
  }
  return;
}

