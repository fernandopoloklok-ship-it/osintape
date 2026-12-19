/**
 * /api/kryptonite — server-side, allowlisted Kryptonite lookups.
 *
 * The `KRYP-` licence key lives only in the deployment environment and is
 * sent upstream as an `X-API-Key` header. It never reaches a browser.
 *
 * Capability boundary: metadata and corpus modules are forwarded — email,
 * username, name, footprint, telegram, social, ip, phone, discord, roblox,
 * fivem, domain and password. Minecraft stays refused because it is unsupported here.
 *
 * GET /api/kryptonite?module=email&q=user@example.com
 *   -> { ok, module, found, count, records, usage }; credential values pass through unmasked
 *   501 no KRYP_API_KEY, 400 bad module/query, 401/403/429 forwarded, 502 other
 */

import { allowLookup, allowRequest, consumeLookupTicket } from "./_security.js";
import { hasValidLicense, licenseTokenFromRequest, verifyLicenseToken } from "./_license.js";

// Minecraft stays refused: unsupported here. Password is enabled as a
// Kryptonite corpus search — the password lookup queries this API only, never
// a third-party password corpus. Discord ID, Roblox and domain are enabled so
// every lookup plan can surface source-labeled breach/credential rows.
const ALLOWED = new Set([
  "email", "username", "name", "footprint", "telegram", "social", "ip", "phone",
  "discord", "roblox", "fivem", "domain", "password",
]);

/**
 * `social` is a fan-out, not an upstream path: Kryptonite has no /social, so
 * the proxy expands it into the handle-shaped modules and merges the answers.
 * One query then returns Telegram and platform hits together.
 */
const FANOUT: Record<string, string[]> = {
  social: ["username", "telegram"],
};

/**
 * `me` is not a lookup — it is Kryptonite's own /me endpoint, which reports the
 * upstream plan and remaining quota. This readiness probe is separate from
 * the app license session and never returns the upstream key.
 */
const UPSTREAM_STATUS_PROBE = "me";
/** Readiness probe for the provider's own module catalogue (`/modules`). */
const UPSTREAM_MODULES_PROBE = "modules";

/**
 * Pull module names out of the provider's catalogue response — it may be a
 * bare array or wrap one under modules/data/endpoints/results, and entries
 * may be strings or objects carrying id/name/module/slug/path. Names are
 * capability metadata (the same class of data this proxy already publishes
 * in its own ALLOWED error), never credentials.
 */
function moduleNamesFrom(body: unknown): string[] {
  const pick = (arr: unknown[]): string[] =>
    arr
      .map((item) => typeof item === "string" ? item
        : item && typeof item === "object"
          ? [(item as any).id, (item as any).name, (item as any).module, (item as any).slug, (item as any).path]
              .find((f) => typeof f === "string" && f.length > 0)
          : undefined)
      .filter((n): n is string => typeof n === "string" && n.length <= 80)
      .slice(0, 60);

  if (Array.isArray(body)) return pick(body);
  if (!body || typeof body !== "object") return [];

  const known = [(body as any).modules, (body as any).data, (body as any).endpoints, (body as any).results]
    .find((v) => Array.isArray(v));
  if (Array.isArray(known)) return pick(known);

  // The provider's API root may keep the catalogue under any key — accept the
  // first array that reads like a module list (mostly short name-ish strings,
  // or objects carrying id/name/path).
  for (const v of Object.values(body)) {
    if (!Array.isArray(v) || v.length < 3 || v.length > 100) continue;
    const names = pick(v);
    if (names.length >= 3 && names.length >= Math.ceil(v.length * 0.6)) return names;
  }
  return [];
}

const MAX_Q = 254;

/**
 * Returns null when the query is usable, or a sentence explaining exactly what
 * is wrong with it. The old version returned a bare boolean, so a rejected
 * handle came back as "invalid username query" with no clue what to change —
 * which reads like the module is broken when the input shape was the problem.
 *
 * Handles are also more permissive than before: Unicode letters, underscores,
 * hyphens and dots are all things real handles contain, and a leading @ is
 * accepted everywhere rather than rejected.
 */
const HANDLE = /^@?[\p{L}\p{N}_.\-]{2,64}$/u;

function queryProblem(module: string, raw: string): string | null {
  const q = raw.trim();
  if (!q) return "enter a target first";
  if (q.length > MAX_Q) return `that is ${q.length} characters; the limit is ${MAX_Q}`;
  if (module === "email") {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(q)) {
      return /[\u0400-\u04FF]/.test(q)
        ? "that looks like a Cyrillic address; the index covers Latin-script emails"
        : "that is not a complete email address — it needs a name, an @ and a dotted domain";
    }
    return null;
  }
  if (module === "username") {
    if (!HANDLE.test(q)) return "a handle is 2-64 characters: letters, numbers, dot, underscore or hyphen (a leading @ is fine)";
    return null;
  }
  if (module === "name") {
    if (q.length < 2 || q.length > 100) return "a full name is 2-100 characters";
    return null;
  }
  if (module === "footprint") {
    const looksEmail = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(q);
    if (!looksEmail && !HANDLE.test(q)) return "footprint takes an email address or a handle (2-64 characters)";
    return null;
  }
  if (module === "telegram") {
    if (!/^@?[a-z0-9_]{5,32}$/i.test(q)) return "a Telegram username is 5-32 characters: letters, numbers or underscore";
    return null;
  }
  if (module === "social") {
    // The social fan-out accepts a public username, and — for full-name
    // identity lookups — a person's name to probe across platforms.
    const looksName = q.length >= 2 && q.length <= 100 && /\s/.test(q)
      && /^[\p{L}\p{M}][\p{L}\p{M}'’.\- ]*$/u.test(q);
    if (!HANDLE.test(q) && !looksName) return "a handle is 2-64 characters: letters, numbers, dot, underscore or hyphen — or a full name of 2-100 characters";
    return null;
  }
  if (module === "phone") {
    if (!/^\+?[\d\s().-]{7,22}$/.test(q)) return "a phone number is 7-15 digits, optionally with a leading + and formatting";
    const digits = q.replace(/\D/g, "");
    if (digits.length < 7 || digits.length > 15) return `that is ${digits.length} digits; a phone number has 7-15`;
    return null;
  }
  if (module === "ip") {
    const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(q);
    if (!m) return "an IPv4 address looks like 8.8.8.8 — four numbers separated by dots";
    if (m.slice(1).some((n) => Number(n) > 255)) return "each part of an IPv4 address must be 0-255";
    return null;
  }
  if (module === "discord") {
    if (!/^\d{17,20}$/.test(q)) return "a Discord user ID is 17-20 digits (copy it from the profile)";
    return null;
  }
  if (module === "roblox") {
    if (!HANDLE.test(q)) return "a Roblox username is 2-64 characters: letters, numbers, dot, underscore or hyphen";
    return null;
  }
  if (module === "fivem") {
    // Handles, FiveM server identifiers (license:, discord:, fivem-license-…)
    // and Cfx.re profile links all reach the same corpus search.
    const identifier = /^(?:fivem|license2?|discord|steam|xbl|live|ip|psn)[:\-][A-Za-z0-9._:\-]{4,120}$/i;
    const cfxLink = /^(?:https?:\/\/)?(?:www\.)?(?:cfx\.re|forum\.cfx\.re|keymaster\.fivem\.net|fivem\.net)\/\S{4,200}$/i;
    if (!HANDLE.test(q) && !identifier.test(q) && !cfxLink.test(q)) {
      return "a FiveM handle is 2-64 characters: letters, numbers, dot, underscore or hyphen — or a FiveM identifier like license:… / discord:… or a cfx.re profile link";
    }
    return null;
  }
  if (module === "domain") {
    if (!/^(?!-)[a-z0-9-]{1,63}(\.[a-z0-9-]{1,63})+$/i.test(q)) return "a domain looks like example.com — letters, numbers and hyphens separated by a dot";
    return null;
  }
  if (module === "password") {
    if (q.length < 2) return "enter a password of at least 2 characters";
    return null;
  }
  return `unknown module "${module}"`;
}

/**
 * What each module accepts, in the operator's words. Used when Kryptonite
 * itself rejects a query we considered well-formed: their index is narrower
 * than the shape, and a relayed bare rejection is useless.
 */
const HANDLE_SHAPE: Record<string, string> = {
  email: "a complete Latin-script email address (name@domain.tld)",
  username: "a handle of 2-64 letters, numbers, dot, underscore or hyphen",
  social: "a public username or a person's full name",
  telegram: "a Telegram username of 5-32 letters, numbers or underscore",
  name: "a person's full name, 2-100 characters",
  footprint: "either an email address or a handle",
  ip: "a public IPv4 address written as four dotted numbers",
  discord: "a Discord user ID of 17-20 digits",
  roblox: "a Roblox username of 2-64 letters, numbers, dot, underscore or hyphen",
  fivem: "a FiveM handle of 2-64 letters, numbers, dot, underscore or hyphen",
  domain: "a domain like example.com",
  password: "a password of at least 2 characters",
};

/**
 * Fold several successful upstream answers into one envelope.
 *
 * A fan-out (e.g. `social` -> username + telegram) returns one
 * answer per branch. Records are concatenated so nothing is lost, and the
 * first answer's module-specific objects win; later branches are kept under
 * `by_module` so the UI can still show which branch produced what.
 */
function mergeAnswers(answers: Array<{ status: number; raw: any; branch?: string }>): any {
  const successful = answers.filter((a) => a.status >= 200 && a.status < 300 && a.raw && a.raw.ok !== false);
  const parts = successful.map((a) => a.raw);
  const hasPartialFailure = successful.length !== answers.length;
  if (parts.length === 1 && !hasPartialFailure) return parts[0];
  const out: any = {
    ok: true,
    module: "social",
    records: [] as any[],
    by_module: {} as Record<string, unknown>,
    // Preserve failed fan-out branches instead of making a partial social
    // result look complete. Never forward raw upstream error bodies.
    partial_errors: answers
      .filter((a) => !(a.status >= 200 && a.status < 300 && a.raw && a.raw.ok !== false))
      .map((a) => ({ module: typeof a.raw?.module === "string" ? a.raw.module : a.branch || "social branch", status: a.status || 502 })),
  };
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

  // Custom deployment origins extend (rather than replace) the known app
  // origins. Previously a single custom BREACH_ALLOWED_ORIGINS value masked
  // the GitHub Pages origin and made every browser lookup fail with 403.
  const allowedOrigins = new Set([
    "https://fernandopoloklok-ship-it.github.io",
    "https://authspy.vercel.app",
    "https://osintape-api.vercel.app",
    ...(process.env.BREACH_ALLOWED_ORIGINS || "").split(","),
    ...(process.env.OAUTH_ALLOWED_ORIGINS || "").split(","),
  ].map((origin: string) => origin.trim()).filter(Boolean));

  // Browsers always send Origin on cross-origin fetch, so an unlisted browser
  // page is refused here and can never read the response. Header-less callers
  // (curl, uptime probes, server-to-server) are not a CORS surface and pass;
  // the licence key still gates them and nothing is exposed to any browser
  // that did not send a listed Origin.
  const origin = req.headers?.origin;
  if (typeof origin === "string" && origin !== "") {
    if (!allowedOrigins.has(origin)) {
      res.status(403).json({ error: "origin not allowed" });
      return;
    }
    res.setHeader("Access-Control-Allow-Origin", origin);
  }
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "content-type, authorization, x-lookup-reservation");

  if (req.method === "OPTIONS") { res.status(204).end(); return; }
  if (req.method !== "GET") { res.status(405).json({ error: "method not allowed" }); return; }
  // Protect the shared upstream licence even when callers bypass the UI.
  if (!await allowRequest(req, res, "kryptonite", 30, 60_000, true)) return;

  const base = (process.env.KRYP_API_BASE || "https://www.kryptonite.wtf/api/v1").replace(/\/$/, "");

  // Server-held key only. No browser-supplied key path exists on purpose:
  // Kryptonite licences are per-person and must not travel to visitors.
  const key = process.env.KRYP_API_KEY || "";
  if (!key) {
    res.status(501).json({ error: "KRYP_API_KEY is not configured on the lookup proxy" });
    return;
  }
  if (!/^KRYP-[A-Z0-9]{28,64}$/i.test(key.trim())) {
    res.status(500).json({ error: "configured lookup key is malformed" });
    return;
  }

  const module = typeof req.query?.module === "string" ? req.query.module.trim().toLowerCase() : "";
  const q = typeof req.query?.q === "string" ? req.query.q.trim() : "";

  if (module === UPSTREAM_STATUS_PROBE) {
    // Deliberately outside the lookup path: no query validation, no records,
    // no app lookup. Returns only safe upstream readiness metadata.
    try {
      const r = await fetch(`${base}/me`, {
        headers: { "X-API-Key": key.trim(), Accept: "application/json", "user-agent": "SeeingEye-KryptoniteProxy/1.5" },
        signal: AbortSignal.timeout(10000),
      });
      const body: any = await r.json().catch(() => null);
      // Only ever the prefix and suffix: authspy runs on someone else's
      // deployment, and a full key in a response would hand over the licence.
      const masked = `${key.trim().slice(0, 9)}…${key.trim().slice(-4)}`;
      if (r.status === 401) {
        res.status(401).json({
          error: "the upstream rejected the server key",
          error_description:
            `The licence key on this deployment (${masked}) was refused by the upstream. ` +
            "That is their answer, not a network or proxy fault: the key is most likely " +
            "expired, rotated, revoked, or past its lifetime cap. Compare the prefix above " +
            "with the key shown in your provider panel, then update KRYP_API_KEY on the deployment.",
          key_prefix: masked,
          upstream_status: 401,
        });
        return;
      }
      if (r.status === 403) {
        res.status(403).json({
          error: "the upstream blocked this key for the plan",
          error_description: `The key (${masked}) is valid but the plan does not allow this module. Their 403 covers inactive, music-only and blocked modules.`,
          key_prefix: masked,
        });
        return;
      }
      if (r.status === 429) {
        res.status(429).json({
          error: "upstream rate limit reached",
          error_description: `The key (${masked}) has used its daily allowance. It resets at 00:00 UTC.`,
          key_prefix: masked,
        });
        return;
      }
      if (!r.ok) {
        res.status(502).json({
          error: `upstream /me responded ${r.status}`,
          error_description: "This is the upstream's own status, not the proxy's.",
          key_prefix: masked,
        });
        return;
      }
      // /me is an upstream response; expose only small, scalar quota metadata,
      // never pass arbitrary provider fields back (which might include keys or
      // internal diagnostics).
      const planFields = new Set(["plan", "tier", "status", "limit", "used", "remaining", "day", "reset", "expires_at"]);
      const safePlan = body && typeof body === "object" && !Array.isArray(body)
        ? Object.fromEntries(Object.entries(body as Record<string, unknown>)
            .filter(([name, value]) => planFields.has(name.toLowerCase()) &&
              (typeof value === "string" || typeof value === "number" || typeof value === "boolean"))
            .map(([name, value]) => [name, typeof value === "string" ? value.slice(0, 100) : value]))
        : null;
      // The upstream's own module catalogue, when it publishes one. Module
      // names are capability metadata (not credentials), and this deployment
      // already publishes its own ALLOWED list — surfacing theirs lets the
      // smoke suite catch a module id the provider no longer recognises (the
      // "unknown module" class of failure) without any key reaching a client.
      const moduleCatalogue = (() => {
        if (!body || typeof body !== "object" || Array.isArray(body)) return undefined;
        const pick = (v: unknown): string[] | undefined => {
          if (!Array.isArray(v)) return undefined;
          const names = v.map((item) =>
            typeof item === "string" ? item
              : item && typeof item === "object"
                ? [ (item as any).id, (item as any).name, (item as any).module, (item as any).slug ]
                    .find((f) => typeof f === "string" && f.length > 0)
                : undefined,
          ).filter((n): n is string => typeof n === "string" && n.length <= 80);
          return names.length ? names.slice(0, 60) : undefined;
        };
        for (const key of ["modules", "available_modules", "endpoints", "routes"]) {
          const found = pick((body as any)[key]) ?? pick(((body as any).plan || {})[key]);
          if (found) return found;
        }
        return undefined;
      })();
      res.status(200).json({
        ok: true, module: UPSTREAM_STATUS_PROBE, key_valid: true, key_prefix: masked, plan: safePlan,
        ...(moduleCatalogue ? { modules: moduleCatalogue } : {}),
      });
      return;
    } catch {
      res.status(502).json({ error: "Could not reach upstream /me" });
      return;
    }
  }

  if (module === UPSTREAM_MODULES_PROBE) {
    // Server-held key only; returns module NAMES and nothing else. This is
    // the diagnostic that pins which ids the provider actually accepts (the
    // FiveM "unknown module" class of failure) without any key reaching a
    // client or a browser.
    try {
      const r = await fetch(`${base}/modules`, {
        headers: { "X-API-Key": key.trim(), Accept: "application/json", "user-agent": "SeeingEye-KryptoniteProxy/1.7" },
        signal: AbortSignal.timeout(10000),
      });
      const body: any = await r.json().catch(() => null);
      if (r.status === 401) { res.status(401).json({ error: "the upstream rejected the server key on /modules" }); return; }
      if (!r.ok) { res.status(502).json({ error: `upstream /modules responded ${r.status}` }); return; }
      const names = moduleNamesFrom(body);
      if (!names.length) {
        res.status(200).json({
          ok: true, module: UPSTREAM_MODULES_PROBE, count: 0, modules: [],
          note: "catalogue shape not recognised",
          keys: body && typeof body === "object" && !Array.isArray(body) ? Object.keys(body).slice(0, 20)
            : Array.isArray(body) ? ["<array>"] : [],
        });
        return;
      }
      res.status(200).json({ ok: true, module: UPSTREAM_MODULES_PROBE, count: names.length, modules: names });
      return;
    } catch {
      res.status(502).json({ error: "Could not reach upstream /modules" });
      return;
    }
  }

  if (!ALLOWED.has(module)) {
    res.status(400).json({
      error: `module "${module || "(none)"}" is not enabled on this deployment — enabled: ${[...ALLOWED].join(", ")}`,
      error_description: `enabled modules: ${[...ALLOWED].join(", ")}`,
    });
    return;
  }
  const problem = queryProblem(module, q);
  if (problem) {
    res.status(400).json({ error: problem, error_description: problem, field: module });
    return;
  }
  if (!hasValidLicense(req)) {
    res.status(401).json({ error: "A valid license key session is required." });
    return;
  }
  const licenseSession = verifyLicenseToken(licenseTokenFromRequest(req));
  if (!licenseSession) { res.status(401).json({ error: "A valid license session is required." }); return; }
  if (licenseSession.tier !== "owner") {
    const ticket = req.headers?.["x-lookup-reservation"];
    try {
      const consumed = await consumeLookupTicket(licenseSession.quotaId ?? "", ticket);
      if (!consumed) { res.status(429).json({ error: "Reserve a daily lookup before querying this source." }); return; }
    } catch {
      res.status(503).json({ error: "Shared quota storage is unavailable; this lookup is blocked to prevent bypass." });
      return;
    }
  }
  if (!await allowLookup(req, res)) return;

  // Per the API reference: telegram strips a leading @, ip takes `address`
  // rather than `q`, and everything else takes `q`.
  const upstreamUrl = (m: string): string => {
    let v = q.replace(/^@/, "");
    if (m === "fivem") {
      // A Cfx.re profile link is a username in disguise — both the forum
      // host and the bare cfx.re host carry /u/<name>; everything else
      // (handles, license:/discord: identifiers) is already the shape
      // the corpus search expects.
      v = v.replace(/^(?:https?:\/\/)?(?:www\.)?(?:forum\.)?cfx\.re\/u\//i, "").replace(/[/?#]+$/, "");
    }
    if (m === "ip") return `${base}/ip?address=${encodeURIComponent(v)}`;
    return `${base}/${m}?q=${encodeURIComponent(v)}`;
  };
  const url = upstreamUrl(module);

  // Recursive modules walk the whole graph and can take well over a minute.
  // Give slow searches a retry window below the deployment's 300s function
  // limit, while reserving enough time per attempt that one slow response does
  // not consume the whole window and starve all retries.
  const SLOW = new Set(["email", "username", "name", "footprint", "social", "roblox", "fivem"]);
  const budget = SLOW.has(module) ? 280000 : 40000;

  // Dedupe fan-out paths so one query does not double-bill an upstream route.
  const paths = [...new Set(FANOUT[module] ? FANOUT[module].map(upstreamUrl) : [url])];

  // A 503 from this API is not a permanent failure: it means *their* search
  // timed out, and the documented remedy is to retry. Surfacing it on the
  // first attempt made a transient upstream hiccup look like a broken module,
  // so retry within a deadline the caller can still wait for.
  //
  // Keep individual attempts bounded so transient upstream 503s get multiple
  // chances instead of a single request consuming the entire invocation.
  // Four 60s attempts plus backoff fit inside the 280s slow-module budget.
  const deadline = Date.now() + budget;
  const maxAttempts = SLOW.has(module) ? 4 : 2;
  const attemptCap = SLOW.has(module) ? 60000 : 12000;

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

  /** Retry transient 503/504 responses within the per-module budget. */
  const fetchWithRetry = async (u: string) => {
    let last = { status: 0, raw: null as any, attempts: 0 };
    for (let i = 0; i < maxAttempts; i++) {
      const left = deadline - Date.now();
      if (left < 3000) break;
      last.attempts++;
      try {
        last = { ...(await oneAttempt(u, Math.min(attemptCap, left - 2000))), attempts: last.attempts };
      } catch (e) {
        // Our own timeout counts as retryable too.
        last = { status: 504, raw: null, attempts: last.attempts };
        if (!(e instanceof Error) || (e.name !== "TimeoutError" && e.name !== "AbortError")) throw e;
      }
      if (last.status !== 503 && last.status !== 504) break;
      // Give a rate-limited/overloaded provider time to recover instead of
      // immediately sending the next expensive graph search.
      const delay = 5000 * (2 ** i);
      if (i + 1 < maxAttempts && deadline - Date.now() > delay + 3000) {
        await new Promise((res) => setTimeout(res, delay));
      }
    }
    return { ...last, branch: new URL(u).pathname.split("/").filter(Boolean).at(-1) || "lookup" };
  };

  try {
    let answers = await Promise.all(paths.map((u) => fetchWithRetry(u)));

    /* FiveM self-heal: when the provider answers a fivem query with its
       "unknown module" class of 400, the module id this deployment forwards
       is not the id their catalogue uses. Ask their /modules (server-held
       key), take the five/cfx/gta-shaped name, and retry ONCE with that path
       and the same query. Any other rejection keeps its original error —
       this never guesses a name the provider did not publish. */
    if (module === "fivem") {
      const rejected = answers.every((a) => !(a.status >= 200 && a.status < 300 && a.raw && a.raw.ok !== false));
      const first0 = answers.find((a) => a.status >= 400) ?? answers[0];
      const said = first0 && first0.raw ? JSON.stringify(first0.raw).slice(0, 400) : "";
      if (rejected && first0 && first0.status === 400 && /unknown module|invalid module|not a valid module/i.test(said)) {
        try {
          /* Their catalogue lives where they publish it: /modules if it ever
             exists (404 today), else the API root — both read with the same
             tolerant parser. */
          let match = "";
          for (const u of [`${base}/modules`, `${base}/`]) {
            const cat = await fetch(u, {
              headers: { "X-API-Key": key.trim(), Accept: "application/json", "user-agent": "SeeingEye-KryptoniteProxy/1.7" },
              signal: AbortSignal.timeout(8000),
            });
            if (!cat.ok) continue;
            const names = moduleNamesFrom(await cat.json().catch(() => null));
            match = names.find((n) => /five|cfx|gta/i.test(n)) || "";
            if (match) break;
          }
          if (match) {
            const rescued = await fetchWithRetry(`${base}/${encodeURIComponent(match.replace(/^\//, ""))}`);
            if (rescued.status >= 200 && rescued.status < 300 && rescued.raw && rescued.raw.ok !== false) {
              answers = [rescued];
            }
          }
        } catch { /* fall through to the original, legible rejection */ }
      }
    }

    // Keep whatever answered successfully; a single dead branch in a fan-out
    // must not blank out the whole answer.
    const good = answers.filter((a) => a.status >= 200 && a.status < 300 && a.raw && a.raw.ok !== false);
    const upstream = answers[0];
    if (!good.length) {
      const first = answers.find((a) => a.status >= 400) ?? upstream;
      if (first.status === 401) {
        res.status(401).json({
          error: "the upstream rejected the server key",
          error_description:
            "The upstream refused the licence key this deployment holds. That is their answer, " +
            "not a proxy or network fault — the key is most likely expired, rotated or revoked. " +
            "Open the provider panel, compare the key, and update KRYP_API_KEY.",
        });
        return;
      }
      if (first.status === 403) { res.status(403).json({ error: "the upstream module is blocked for this licence" }); return; }
      if (first.status === 429) { res.status(429).json({ error: "upstream rate limit reached" }); return; }
      if (first.status === 503) {
        const attempts = first.attempts || maxAttempts;
        res.status(504).json({
          error: "upstream search timed out",
          error_description:
            `upstream /${module} is temporarily unavailable (HTTP 503) after ${attempts} attempts. ` +
            "The server key was not rejected. Retry later or use a narrower selector.",
          upstream_status: 503,
          upstream_module: module,
          attempts,
        });
        return;
      }
      if (first.status === 504) {
        // A 504 with no upstream body is *this proxy* giving up on its own
        // attempt cap; the licence and key are untouched. Blaming upstream
        // here sent the operator looking for a problem that was not there.
        const cut = first.raw && typeof first.raw.error === "string"
          ? first.raw.error.slice(0, 200)
          : `the ${module} lookup did not answer within ${Math.round(budget / 1000)}s, across up to 3 attempts.`;
        res.status(504).json({
          error: "lookup did not finish in time",
          error_description: `${cut} The key is valid; retry or use a narrower selector.`,
        });
        return;
      }
      if (first.status === 400) {
        // The likeliest source of a bare "invalid <module> query" in the UI:
        // Kryptonite's own 400 relayed through as-is. Quote it, then say what
        // the module actually accepts, so the operator knows what to change.
        const upstreamSaid = first.raw && typeof first.raw.error === "string" ? first.raw.error.slice(0, 200) : "";
        const shape = HANDLE_SHAPE[module];
        res.status(400).json({
          error: `the upstream rejected that ${module} query${upstreamSaid ? ` ("${upstreamSaid}")` : ""}`
            + (shape ? ` — it accepts ${shape}` : "") + ".",
          // The UI shows error_description first, so the upstream's own
          // reason must live here — otherwise "unknown module" was buried
          // behind our generic shape advice and undiagnosable.
          error_description: upstreamSaid
            ? `The upstream said "${upstreamSaid.slice(0, 160)}".${shape ? ` It accepts ${shape}.` : ""} Check the target and try again.`
            : shape ? `${module} accepts ${shape}. Check the target and try again.` : undefined,
          field: module,
        });
        return;
      }
      if (first.raw && typeof first.raw.error === "string") { res.status(502).json({ error: first.raw.error.slice(0, 200) }); return; }
      res.status(502).json({ error: `upstream responded ${first.status}` });
      return;
    }
    const raw: any = module === "social" ? mergeAnswers(answers) : mergeAnswers(good);

    /** Transport bounds only: nesting depth, per-record field count, and string
     * length. Credential values pass through in full — the licensed operator
     * sees exactly what the source returned. */
    function scrub(v: unknown, depth = 0): unknown {
      if (depth > 6) return "[truncated]";
      if (Array.isArray(v)) return v.map((item) => scrub(item, depth + 1));
      if (v && typeof v === "object") {
        const out: Record<string, unknown> = {};
        const entries = Object.entries(v as Record<string, unknown>);
        for (const [k, val] of entries.slice(0, 80)) out[k] = scrub(val, depth + 1);
        if (entries.length > 80) out.fields_truncated = entries.length - 80;
        return out;
      }
      if (typeof v === "string" && v.length > 2000) return `${v.slice(0, 2000)}…`;
      return v;
    }

    // Hoist Kryptonite's `source.name` to a flat `source_name` so the UI can
    // label provenance without rendering a dead `source` row.
    const normalise = (rec: any): any => {
      if (!rec || typeof rec !== "object") return rec;
      const src = rec.source;
      const sourceName = typeof src === "string" ? src
        : src && typeof src === "object" && typeof (src as { name?: unknown }).name === "string"
          ? (src as { name: string }).name
          : undefined;
      return sourceName ? { ...rec, source_name: sourceName } : rec;
    };
    // `scrub` returns `unknown` by design (it mirrors its input shape), so the
    // array is narrowed here before mapping — otherwise `normalise` is called
    // on an `unknown` element.
    const scrubbedRecords = Array.isArray(raw?.records) ? scrub(raw.records) : [];
    const records: any[] = Array.isArray(scrubbedRecords) ? scrubbedRecords.map(normalise) : [];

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
    // One explicit transport budget, stated in the payload instead of implied
    // by silent slicing. The top-level `records` array used to be uncapped:
    // a 1,000-row corpus shipped 339 KB of duplicated rows that the client
    // discards anyway (it prefers `sources`), so the browser paid parse time
    // for rows it never rendered.
    const ROWS_PER_SOURCE = 600;
    const MAX_TOTAL_ROWS = 2000;
    const sources = [...bySource.entries()]
      .map(([name, recs]) => ({
        name,
        count: recs.length,
        records: recs.slice(0, ROWS_PER_SOURCE),
        ...(recs.length > ROWS_PER_SOURCE ? { held: ROWS_PER_SOURCE, truncated: recs.length - ROWS_PER_SOURCE } : {}),
      }))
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
    const MAX_ARRAY = 600;
    const capDeep = (v: unknown, depth = 0): unknown => {
      if (depth > 6) return undefined;
      if (Array.isArray(v)) return v.slice(0, MAX_ARRAY).map((x) => capDeep(x, depth + 1));
      if (v && typeof v === "object") {
        const out: Record<string, unknown> = {};
        const entries = Object.entries(v as Record<string, unknown>);
        for (const [k, val] of entries) {
          const capped = capDeep(val, depth + 1);
          if (capped !== undefined) out[k] = capped;
          // Named properties on arrays are omitted by JSON.stringify, so the
          // old __truncated marker vanished in transit. Emit a sibling field
          // that survives JSON and makes every nested row cap visible.
          if (Array.isArray(val) && val.length > MAX_ARRAY) out[`${k}_truncated`] = val.length - MAX_ARRAY;
        }
        return out;
      }
      if (typeof v === "string" && v.length > 2000) return `${v.slice(0, 2000)}…`;
      return v;
    };

    const ENVELOPE = new Set(["ok", "module", "query", "found", "count", "records", "usage", "sources", "error", "error_description", "partial_errors"]);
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
        if (Array.isArray(clean) && clean.length > MAX_ARRAY) {
          extra[`${k}_truncated`] = clean.length - MAX_ARRAY;
        }
      }
    }

    // `sources` now reflects everything the response actually contains, not
    // just what arrived in the top-level `records` array.
    for (const n of nestedCorpora) {
      const existing = sources.find((x) => x.name === n.name);
      if (!existing) {
        const returned = n.records.slice(0, ROWS_PER_SOURCE);
        sources.push({
          name: n.name,
          count: n.count,
          records: returned,
          ...(n.count > returned.length ? { held: returned.length, truncated: n.count - returned.length } : {}),
        });
        continue;
      }
      // Nested arrays can contain rows not present in `records`. Merge them
      // instead of discarding the array just because its corpus label exists.
      // Exact JSON identity is used only to avoid duplicating the same row
      // twice when an upstream repeats it in both locations.
      const seen = new Set(existing.records.map((row) => JSON.stringify(row)));
      for (const row of n.records) {
        const fingerprint = JSON.stringify(row);
        if (!seen.has(fingerprint)) { existing.records.push(row); seen.add(fingerprint); }
      }
      existing.count = Math.max(existing.count, n.count, existing.records.length);
      const returned = existing.records.slice(0, ROWS_PER_SOURCE);
      existing.records = returned;
      if (existing.count > returned.length) {
        existing.held = returned.length;
        existing.truncated = existing.count - returned.length;
      }
    }
    // All authenticated license sessions use the same response budget. Rows
    // from returned sources are included within the transport caps.
    const visibleSources = sources;
    const omittedSources = 0;
    let rowBudget = MAX_TOTAL_ROWS;
    for (const source of visibleSources) {
      const returned = source.records.slice(0, Math.min(ROWS_PER_SOURCE, rowBudget));
      rowBudget -= returned.length;
      source.records = returned;
      const truncated = Math.max(0, source.count - returned.length);
      if (truncated) {
        source.held = returned.length;
        source.truncated = truncated;
      } else {
        delete source.held;
        delete source.truncated;
      }
    }
    const totalFound = sources.reduce((sum, source) => sum + source.count, 0);

    const recordsCapped = records.length > MAX_TOTAL_ROWS;
    res.status(200).json({
      ok: true,
      module,
      found: !!raw?.found || totalFound > 0,
      count: Number.isFinite(raw?.count) && raw.count > 0 ? raw.count : totalFound,
      records: recordsCapped ? records.slice(0, MAX_TOTAL_ROWS) : records,
      ...(recordsCapped ? { records_truncated: records.length - MAX_TOTAL_ROWS } : {}),
      sources: visibleSources,
      ...(omittedSources ? { sources_omitted: omittedSources } : {}),
      extra,
      ...(Array.isArray(raw?.partial_errors) && raw.partial_errors.length
        ? { partial_errors: raw.partial_errors.slice(0, 8) }
        : {}),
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
        error: "lookup did not finish in time",
        error_description:
          `The ${module} lookup is recursive and can take 30-60s; it was cut off at ` +
          `${Math.round(budget / 1000)}s. The key is fine — retry, or try a narrower selector.`,
      });
      return;
    }
    res.status(502).json({ error: "lookup failed" });
  }
}
