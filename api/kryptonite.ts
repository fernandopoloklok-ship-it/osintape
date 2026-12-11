/**
 * /api/kryptonite — server-side, allowlisted Kryptonite lookups.
 *
 * The `KRYP-` licence key lives only in the deployment environment and is
 * sent upstream as an `X-API-Key` header. It never reaches a browser.
 *
 * Capability boundary: only metadata modules are forwarded — email, username,
 * name, footprint, telegram, discord, social, ip. Password, phone, domain, Roblox and Minecraft
 * modules are refused, because Kryptonite documents those as plaintext
 * password search, "leak rows", "leak-origin search" and "leak enrichment".
 *
 * GET /api/kryptonite?module=email&q=user@example.com[&creds=1]
 *   -> { ok, module, found, count, records, usage }
 *   501 no KRYP_API_KEY, 400 bad module/query, 401/403/429 forwarded, 502 other
 */

const ALLOWED = new Set([
  "email", "username", "name", "footprint", "telegram",
  // Added so the UI can cover social/gaming handles and Discord snowflakes.
  // These are still metadata lookups; the credential modules below stay shut.
  "discord", "social", "ip",
]);

/**
 * `social` is a fan-out, not an upstream path: Kryptonite has no /social, so
 * the proxy expands it into the handle-shaped modules and merges the answers.
 * One query then returns Discord, Telegram and platform hits together.
 */
const FANOUT: Record<string, string[]> = {
  social: ["username", "discord", "telegram"],
};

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
  if (module === "discord") return /^\d{15,25}$/.test(q) || /^@?[\w.\-]{2,64}$/.test(q);
  if (module === "social") return /^@?[\w.\-]{2,64}$/.test(q);
  if (module === "ip") return /^(\d{1,3}\.){3}\d{1,3}$/.test(q);
  return false;
}

/**
 * Fold several successful upstream answers into one envelope.
 *
 * A fan-out (e.g. `social` -> username + discord + telegram) returns one
 * answer per branch. Records are concatenated so nothing is lost, and the
 * first answer's module-specific objects win; later branches are kept under
 * `by_module` so the UI can still show which branch produced what.
 */
function mergeAnswers(answers: Array<{ status: number; raw: any }>): any {
  const parts = answers.map((a) => a.raw).filter(Boolean);
  if (parts.length === 1) return parts[0];
  const out: any = { ok: true, module: "social", records: [] as any[], by_module: {} as Record<string, unknown> };
  for (const p of parts) {
    if (Array.isArray(p.records)) out.records.push(...p.records);
    const label = typeof p.module === "string" ? p.module : "branch";
    (out.by_module as Record<string, unknown>)[label] = p;
    out.found = out.found || !!p.found;
    if (p.usage) out.usage = p.usage;
    if (typeof p.count === "number") out.count = (out.count || 0) + p.count;
  }
  out.count = out.records.length || out.count || 0;
  return out;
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

  // Per the API reference: telegram strips a leading @, ip takes `address`
  // rather than `q`, and everything else takes `q`. `discord` is a handle or a
  // snowflake, so it goes upstream as a username lookup when it is not numeric.
  const upstreamUrl = (m: string): string => {
    const v = q.replace(/^@/, "");
    if (m === "ip") return `${base}/ip?address=${encodeURIComponent(v)}`;
    if (m === "discord" && !/^\d+$/.test(v)) return `${base}/username?q=${encodeURIComponent(v)}`;
    if (m === "discord") return `${base}/discord?q=${encodeURIComponent(v)}`;
    return `${base}/${m}?q=${encodeURIComponent(v)}`;
  };
  const url = upstreamUrl(module);

  // Recursive modules (email, username, footprint) walk the whole graph and
  // routinely take 20-40s. A short timeout here is what made "Kryptonite
  // lookup failed" for every module except telegram. Vercel allows 300s on
  // this plan; stay well under that but far above the upstream's own pace.
  const SLOW = new Set(["email", "username", "name", "footprint", "discord", "social"]);
  const budget = SLOW.has(module) ? 55000 : 15000;

  // Dedupe: `social` maps to username + discord + telegram, but a non-numeric
  // discord handle also resolves to /username. Without this, one query would
  // hit the same endpoint twice and bill two requests for one answer.
  const paths = [...new Set(FANOUT[module] ? FANOUT[module].map(upstreamUrl) : [url])];

  // A 503 from this API is not a permanent failure: it means *their* search
  // timed out, and the documented remedy is to retry. Surfacing it on the
  // first attempt made a transient upstream hiccup look like a broken module,
  // so retry within a deadline the caller can still wait for.
  const deadline = Date.now() + (SLOW.has(module) ? 145000 : 40000);
  const attemptCap = SLOW.has(module) ? 42000 : 12000;

  const oneAttempt = async (u: string, cap: number) => {
    const r = await fetch(u, {
      headers: {
        "X-API-Key": key.trim(),
        Accept: "application/json",
        "user-agent": "SeeingEye-KryptoniteProxy/1.7",
      },
      signal: AbortSignal.timeout(cap),
    });
    let j: any = null;
    try { j = await r.json(); } catch { /* empty */ }
    return { status: r.status, raw: j };
  };

  /** Retry 503/504 twice; anything else is final. */
  const fetchWithRetry = async (u: string) => {
    let last = { status: 0, raw: null as any };
    for (let i = 0; i < 3; i++) {
      const left = deadline - Date.now();
      if (left < 3000) break;
      try {
        last = await oneAttempt(u, Math.min(attemptCap, left));
      } catch (e) {
        // Our own timeout counts as retryable too.
        last = { status: 504, raw: null };
        if (!(e instanceof Error) || (e.name !== "TimeoutError" && e.name !== "AbortError")) throw e;
      }
      if (last.status !== 503 && last.status !== 504) break;
      if (i < 2 && deadline - Date.now() > 6000) {
        await new Promise((res) => setTimeout(res, 1500 * (i + 1)));
      }
    }
    return last;
  };

  try {
    const answers = await Promise.all(paths.map((u) => fetchWithRetry(u)));

    // Keep whatever answered successfully; a single dead branch in a fan-out
    // must not blank out the whole answer.
    const good = answers.filter((a) => a.status >= 200 && a.status < 300 && a.raw && a.raw.ok !== false);
    const upstream = answers[0];
    if (!good.length) {
      const first = answers.find((a) => a.status >= 400) ?? upstream;
      if (first.status === 401) { res.status(401).json({ error: "Kryptonite rejected the server key" }); return; }
      if (first.status === 403) { res.status(403).json({ error: "Kryptonite module is blocked for this licence" }); return; }
      if (first.status === 429) { res.status(429).json({ error: "Kryptonite daily cap reached" }); return; }
      if (first.status === 503) {
        res.status(504).json({
          error: "Kryptonite search timed out upstream",
          error_description:
            "Kryptonite answered 503: its own search timed out or is temporarily unavailable. " +
            "The key is fine. Retry, or use a narrower selector.",
        });
        return;
      }
      if (first.raw && typeof first.raw.error === "string") { res.status(502).json({ error: first.raw.error.slice(0, 200) }); return; }
      res.status(502).json({ error: `Kryptonite responded ${first.status}` });
      return;
    }
    const raw: any = mergeAnswers(good);

    // Credential fields are withheld by default. The licence holder can ask
    // for the full rows with `&creds=1`; that is an informed choice made by the
    // operator running the deployment, and the UI states it plainly. Without
    // the flag nothing credential-shaped leaves the server, and every record
    // that lost a field says so via `redacted`.
    const includeCred = /^(1|true|yes|on)$/i.test(String(req.query?.creds || ""));
    const BLOCKED = /^(password|pass|passwd|pwd|hash|hashed_password|cookie|cookies|token|session|auth|secret|autofill)$/i;
    /**
     * Strip credential fields — but never silently. A stealer-log row is
     * mostly a password plus an email; dropping the password left a row that
     * looked like an ordinary contact record, so an operator could not tell a
     * credential hit from a plain marketing entry. Each object that lost a
     * field now carries `redacted: ["password"]`, which the UI renders as
     * "credential present · not transmitted". The secret still never leaves
     * the server; the *fact* that it exists does.
     */
    const scrub = (v: unknown): unknown => {
      if (includeCred) return v;
      if (Array.isArray(v)) return v.map(scrub);
      if (v && typeof v === "object") {
        const out: Record<string, unknown> = {};
        const stripped: string[] = [];
        for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
          if (BLOCKED.test(k)) { stripped.push(k.toLowerCase()); continue; }
          out[k] = scrub(val);
        }
        if (stripped.length) out.redacted = [...new Set(stripped)];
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

    // Group by corpus so the UI can render breaches, stealer logs and social
    // hits as separate cards instead of one undifferentiated list.
    const bySource = new Map<string, any[]>();
    for (const rec of records) {
      const name = (rec && typeof rec === "object" && typeof rec.source_name === "string" && rec.source_name)
        || "unspecified source";
      const bucket = bySource.get(name);
      if (bucket) bucket.push(rec);
      else bySource.set(name, [rec]);
    }
    const sources = [...bySource.entries()]
      .map(([name, recs]) => ({ name, count: recs.length, records: recs.slice(0, 250) }))
      .sort((a, b) => b.count - a.count);

    // Pass through module-specific objects verbatim (scrubbed). Dropping these
    // is what made a response with hits in `profile`/`platforms` render as
    // "none returned" — the operator saw an empty result that wasn't empty.
    // Some modules put their hits *inside* a module-specific object instead of
    // in `records`. The ip module is the clearest case: it answers
    // `{ found: true, count: 0, records: [], ip: { geo, leaks: [...] } }`, so a
    // proxy that only reads `records` reports zero findings when hundreds
    // exist. Lift record-shaped arrays into `sources` so the envelope stops
    // lying about what it found.
    const RECORD_ARRAY = /^(leaks?|records?|results?|hits?|breaches?|entries|rows|accounts|combolist)$/i;
    const nestedCorpora: Array<{ name: string; count: number; records: any[] }> = [];
    const liftRecordArrays = (value: unknown, fallback: string) => {
      if (!value || typeof value !== "object") return;
      if (Array.isArray(value)) return;
      for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
        if (Array.isArray(v) && RECORD_ARRAY.test(k)) {
          const rows = v.filter((x) => x && typeof x === "object") as any[];
          if (!rows.length) continue;
          // Group by the row's own corpus name so each leak list keeps its
          // provenance ("NULLED CR ...", "BIGBASKET ...") as a separate bucket.
          const byCorpus = new Map<string, any[]>();
          for (const row of rows) {
            const c = row?.source_name ?? row?.source;
            const key = typeof c === "string" && c ? c : fallback;
            const bucket = byCorpus.get(key);
            if (bucket) bucket.push(row);
            else byCorpus.set(key, [row]);
          }
          for (const [name, recs] of byCorpus) nestedCorpora.push({ name, count: recs.length, records: recs });
        } else if (v && typeof v === "object") {
          // `by_module` nests whole branch envelopes; recurse but stop there.
          if (k !== "by_module") liftRecordArrays(v, k);
        }
      }
    };

    // Cap the passthrough. A single ip query can nest hundreds of leak rows in
    // `ip.leaks`; forwarding that verbatim produced a multi-megabyte response
    // that the browser then had to parse. Truncate arrays and note the cut.
    const MAX_ARRAY = 250;
    const capDeep = (v: unknown, depth = 0): unknown => {
      if (depth > 6) return undefined;
      if (Array.isArray(v)) {
        const head = v.slice(0, MAX_ARRAY).map((x) => capDeep(x, depth + 1));
        if (v.length > MAX_ARRAY) (head as any).__truncated = v.length - MAX_ARRAY;
        return head;
      }
      if (v && typeof v === "object") {
        const out: Record<string, unknown> = {};
        for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
          const capped = capDeep(val, depth + 1);
          if (capped !== undefined) out[k] = capped;
        }
        return out;
      }
      if (typeof v === "string" && v.length > 2000) return `${v.slice(0, 2000)}…`;
      return v;
    };

    const ENVELOPE = new Set(["ok", "module", "query", "found", "count", "records", "usage", "sources", "error", "error_description"]);
    const extra: Record<string, unknown> = {};
    if (raw && typeof raw === "object") {
      for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
        if (ENVELOPE.has(k)) continue;
        if (v === null || v === undefined || v === "") continue;
        if (Array.isArray(v) && v.length === 0) continue;
        if (typeof v === "object" && !Array.isArray(v) && Object.keys(v as object).length === 0) continue;
        // Lift from the full list first: the corpus count must report the true
        // size, not whatever survived truncation. Then cap for transport.
        const clean = scrub(v);
        liftRecordArrays(clean, k);
        extra[k] = capDeep(clean);
      }
    }

    // `sources` now reflects everything the response actually contains, not
    // just what arrived in the top-level `records` array.
    for (const n of nestedCorpora) {
      const existing = sources.find((x) => x.name === n.name);
      if (existing) continue; // already counted from top-level records
      sources.push({ name: n.name, count: n.count, records: n.records.slice(0, 250) });
    }
    sources.sort((a, b) => b.count - a.count);
    const totalFound = records.length + nestedCorpora.reduce((sum, n) => sum + n.count, 0);

    res.status(200).json({
      ok: true,
      module,
      found: !!raw?.found || totalFound > 0,
      count: Number.isFinite(raw?.count) && raw.count > 0 ? raw.count : totalFound,
      records,
      sources,
      extra,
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
