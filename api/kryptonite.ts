/**
 * /api/kryptonite — server-side, allowlisted Kryptonite lookups.
 *
 * The `KRYP-` licence key lives only in the deployment environment and is
 * sent upstream as an `X-API-Key` header. It never reaches a browser.
 *
 * Capability boundary: only metadata modules are forwarded — email, username,
 * name, footprint, telegram. Password, phone, domain, Roblox and Minecraft
 * modules are refused, because Kryptonite documents those as plaintext
 * password search, "leak rows", "leak-origin search" and "leak enrichment".
 *
 * GET /api/kryptonite?module=email&q=user@example.com
 *   -> { ok, module, found, count, records, usage }
 *   501 no KRYP_API_KEY, 400 bad module/query, 401/403/429 forwarded, 502 other
 */

const ALLOWED = new Set(["email", "username", "name", "footprint", "telegram"]);

/**
 * `me` is not a lookup — it is Kryptonite's own /me endpoint, which reports the
 * plan and remaining quota and, per their docs, does not consume a daily
 * request. It answers "is this key valid and how much is left?" without
 * spending anything, which is what you want when diagnosing a failure.
 */
const FREE_PROBE = "me";

const MAX_Q = 254;

function validQuery(module: string, q: string): boolean {
  if (!q || q.length > MAX_Q) return false;
  if (module === "email") return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(q);
  if (module === "username") return /^@?[\w.\-]{2,64}$/.test(q);
  if (module === "name") return q.trim().length >= 2 && q.trim().length <= 100;
  if (module === "footprint") return /^(@?[\w.\-]{2,64}|[^\s@]+@[^\s@]+\.[^\s@]{2,})$/.test(q);
  if (module === "telegram") return /^@?[a-z0-9_]{5,32}$/i.test(q);
  return false;
}

export default async function handler(req: any, res: any) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Vary", "Origin");

  const allowedOrigins = (process.env.BREACH_ALLOWED_ORIGINS ||
    process.env.OAUTH_ALLOWED_ORIGINS ||
    "https://fernandopoloklok-ship-it.github.io,https://authspy.vercel.app,https://osintape-api.vercel.app")
    .split(",").map((o: string) => o.trim()).filter(Boolean);

  // Browsers always send Origin on cross-origin fetch, so an unlisted browser
  // page is refused here and can never read the response. Header-less callers
  // (curl, uptime probes, server-to-server) are not a CORS surface and pass;
  // the licence key still gates them and nothing is exposed to any browser
  // that did not send a listed Origin.
  const origin = req.headers?.origin;
  if (typeof origin === "string" && origin !== "") {
    if (!allowedOrigins.includes(origin)) {
      res.status(403).json({ error: "origin not allowed" });
      return;
    }
    res.setHeader("Access-Control-Allow-Origin", origin);
  }
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "content-type");

  if (req.method === "OPTIONS") { res.status(204).end(); return; }
  if (req.method !== "GET") { res.status(405).json({ error: "method not allowed" }); return; }

  const base = (process.env.KRYP_API_BASE || "https://www.kryptonite.wtf/api/v1").replace(/\/$/, "");

  // Server-held key only. No browser-supplied key path exists on purpose:
  // Kryptonite licences are per-person and must not travel to visitors.
  const key = process.env.KRYP_API_KEY || "";
  if (!key) {
    res.status(501).json({ error: "KRYP_API_KEY is not configured on the Kryptonite proxy" });
    return;
  }
  if (!/^KRYP-[A-Z0-9]{28,64}$/i.test(key.trim())) {
    res.status(500).json({ error: "configured Kryptonite key is malformed" });
    return;
  }

  const module = typeof req.query?.module === "string" ? req.query.module.trim().toLowerCase() : "";
  const q = typeof req.query?.q === "string" ? req.query.q.trim() : "";

  if (module === FREE_PROBE) {
    // Deliberately outside the lookup path: no query validation, no records,
    // no quota. Returns only plan/quota metadata.
    try {
      const r = await fetch(`${base}/me`, {
        headers: { "X-API-Key": key.trim(), Accept: "application/json", "user-agent": "SeeingEye-KryptoniteProxy/1.5" },
        signal: AbortSignal.timeout(10000),
      });
      const body: any = await r.json().catch(() => null);
      if (r.status === 401) { res.status(401).json({ error: "Kryptonite rejected the server key" }); return; }
      if (!r.ok) { res.status(502).json({ error: `Kryptonite /me responded ${r.status}` }); return; }
      res.status(200).json({ ok: true, module: FREE_PROBE, key_valid: true, plan: body });
      return;
    } catch {
      res.status(502).json({ error: "Could not reach Kryptonite /me" });
      return;
    }
  }

  if (!ALLOWED.has(module)) {
    res.status(400).json({ error: "module is not enabled on this deployment" });
    return;
  }
  if (!validQuery(module, q)) {
    res.status(400).json({ error: `invalid ${module} query` });
    return;
  }

  const url = module === "telegram"
    ? `${base}/telegram?q=${encodeURIComponent(q.replace(/^@/, ""))}`
    : `${base}/${module}?q=${encodeURIComponent(q)}`;

  // Recursive modules (email, username, footprint) walk the whole graph and
  // routinely take 20-40s. A short timeout here is what made "Kryptonite
  // lookup failed" for every module except telegram. Vercel allows 300s on
  // this plan; stay well under that but far above the upstream's own pace.
  const SLOW = new Set(["email", "username", "name", "footprint"]);
  const budget = SLOW.has(module) ? 55000 : 15000;

  try {
    const upstream = await fetch(url, {
      headers: {
        "X-API-Key": key.trim(),
        Accept: "application/json",
        "user-agent": "SeeingEye-KryptoniteProxy/1.4",
      },
      signal: AbortSignal.timeout(budget),
    });

    if (upstream.status === 401) { res.status(401).json({ error: "Kryptonite rejected the server key" }); return; }
    if (upstream.status === 403) { res.status(403).json({ error: "Kryptonite module is blocked for this licence" }); return; }
    if (upstream.status === 429) { res.status(429).json({ error: "Kryptonite daily cap reached" }); return; }
    if (upstream.status === 503) {
      // Documented as "search timed out or temporarily unavailable". Not a
      // bad key and not a broken deployment — the recursive walk ran long.
      res.status(504).json({
        error: "Kryptonite search timed out upstream",
        error_description:
          "Kryptonite answered 503: its own search timed out or is temporarily unavailable. " +
          "The key is fine. Retry, or use a narrower selector.",
      });
      return;
    }
    if (!upstream.ok) { res.status(502).json({ error: `Kryptonite responded ${upstream.status}` }); return; }

    const raw: any = await upstream.json();
    if (raw && raw.ok === false && typeof raw.error === "string") {
      res.status(502).json({ error: raw.error.slice(0, 200) });
      return;
    }

    // Defence in depth: strip credential-shaped fields even though the
    // allowlist above already avoids the modules that return them.
    const BLOCKED = /^(password|pass|passwd|hash|hashed_password|cookie|cookies|token|session|auth|secret|autofill)$/i;
    const scrub = (v: unknown): unknown => {
      if (Array.isArray(v)) return v.map(scrub);
      if (v && typeof v === "object") {
        const out: Record<string, unknown> = {};
        for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
          if (BLOCKED.test(k)) continue;
          out[k] = scrub(val);
        }
        return out;
      }
      return v;
    };

    // Hoist Kryptonite's `source.name` to a flat `source_name` so the UI can
    // label provenance without rendering a dead `source` row.
    const normalise = (rec: any): any => {
      if (!rec || typeof rec !== "object") return rec;
      const src = rec.source;
      const sourceName = typeof src === "string" ? src
        : src && typeof src.name === "string" ? src.name : undefined;
      return sourceName ? { ...rec, source_name: sourceName } : rec;
    };
    const records = Array.isArray(raw?.records) ? scrub(raw.records).map(normalise) : [];
    res.status(200).json({
      ok: true,
      module,
      found: !!raw?.found,
      count: Number.isFinite(raw?.count) ? raw.count : (Array.isArray(records) ? records.length : 0),
      records,
      usage: raw?.usage && typeof raw.usage === "object"
        ? {
            plan: typeof raw.usage.plan === "string" ? raw.usage.plan : undefined,
            limit: Number(raw.usage.limit) || undefined,
            used: Number(raw.usage.used) || undefined,
            remaining: Number(raw.usage.remaining) || undefined,
            day: typeof raw.usage.day === "string" ? raw.usage.day : undefined,
          }
        : undefined,
    });
  } catch (e) {
    // Never echo raw upstream exception text, but DO distinguish a timeout
    // from a real failure. The old catch-all said "lookup failed" for both,
    // and the browser additionally blamed a missing key, which sent the
    // operator to re-paste a key that was already correct.
    const timedOut = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
    if (timedOut) {
      res.status(504).json({
        error: "Kryptonite did not finish in time",
        error_description:
          `The ${module} lookup is recursive and can take 30-60s; it was cut off at ` +
          `${Math.round(budget / 1000)}s. The key is fine — retry, or try a narrower selector.`,
      });
      return;
    }
    res.status(502).json({ error: "Kryptonite lookup failed" });
  }
}
