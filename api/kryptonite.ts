/**
 * /api/kryptonite — server-side, allowlisted Kryptonite lookups.
 *
 * Why this exists: Kryptonite's own API reference says the `KRYP-` licence key
 * must be "sent in headers only" and "never" placed in frontend code or a
 * public repo, and that one licence belongs to one person. A static site cannot
 * hold that key, so it lives here, in the deployment environment, and the
 * browser never sees it.
 *
 * This endpoint is also a capability boundary. It only forwards the modules
 * that return public-record/identity metadata. Password, phone, domain and
 * Roblox modules are refused: Kryptonite's documentation describes those as
 * plaintext password search, "leak rows", "leak-origin search" and "leak
 * enrichment", which this project's quality gates exclude.
 *
 * GET /api/kryptonite?module=email&q=user@example.com
 *   -> { ok, module, found, count, records, usage }
 *   501 no KRYP_API_KEY configured, 400 bad module/query, 401/403/429 forwarded
 *
 * Configure: KRYP_API_KEY (KRYP-… licence key), KRYP_API_BASE
 *            (default https://www.kryptonite.wtf/api/v1),
 *            BREACH_ALLOWED_ORIGINS / OAUTH_ALLOWED_ORIGINS for the caller.
 */

const ALLOWED = new Set(["email", "username", "name", "footprint", "telegram"]);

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
    "https://fernandopoloklok-ship-it.github.io,https://authspy.vercel.app")
    .split(",").map((o) => o.trim()).filter(Boolean);
  const origin = req.headers?.origin;
  if (typeof origin !== "string" || !allowedOrigins.includes(origin)) {
    res.status(403).json({ error: "origin not allowed" });
    return;
  }
  res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "content-type");

  if (req.method === "OPTIONS") { res.status(204).end(); return; }
  if (req.method !== "GET") { res.status(405).json({ error: "method not allowed" }); return; }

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
  if (!ALLOWED.has(module)) {
    res.status(400).json({ error: "module is not enabled on this deployment" });
    return;
  }
  if (!validQuery(module, q)) {
    res.status(400).json({ error: `invalid ${module} query` });
    return;
  }

  const base = (process.env.KRYP_API_BASE || "https://www.kryptonite.wtf/api/v1").replace(/\/$/, "");
  const url = module === "telegram"
    ? `${base}/telegram?q=${encodeURIComponent(q.replace(/^@/, ""))}`
    : `${base}/${module}?q=${encodeURIComponent(q)}`;

  try {
    const upstream = await fetch(url, {
      headers: {
        "X-API-Key": key.trim(),
        Accept: "application/json",
        "user-agent": "SeeingEye-KryptoniteProxy/1.0",
      },
      signal: AbortSignal.timeout(12000),
    });

    if (upstream.status === 401) { res.status(401).json({ error: "Kryptonite rejected the server key" }); return; }
    if (upstream.status === 403) { res.status(403).json({ error: "module is blocked for this Kryptonite licence" }); return; }
    if (upstream.status === 429) { res.status(429).json({ error: "Kryptonite daily cap reached" }); return; }
    if (!upstream.ok) { res.status(502).json({ error: `Kryptonite responded ${upstream.status}` }); return; }

    const raw: any = await upstream.json();
    if (raw && raw.ok === false && typeof raw.error === "string") {
      res.status(502).json({ error: raw.error.slice(0, 200) });
      return;
    }

    // Strip any credential-shaped field before it can reach a browser. The
    // allowlist above already avoids those modules; this is defence in depth
    // in case upstream adds fields.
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

    const records = Array.isArray(raw?.records) ? scrub(raw.records) : [];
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
  } catch {
    // Never echo raw upstream exception text.
    res.status(502).json({ error: "Kryptonite lookup failed" });
  }
}
