/**
 * kryptonite.ts — Kryptonite lookups through a server-side proxy.
 *
 * The `KRYP-` licence key never exists in this file, the bundle, or the
 * browser. It lives in the KRYP_API_KEY environment variable of the
 * `api/kryptonite.ts` deployment, which this module calls.
 *
 * Capability boundary: only metadata modules are reachable — email, username,
 * name, footprint, telegram, ip and social. The proxy refuses Discord ID,
 * password, phone, domain, Roblox and Minecraft modules because Kryptonite documents
 * those as plaintext password search, "leak rows", "leak-origin search" and
 * "leak enrichment". Email breach previews are limited and credential values
 * are partially redacted server-side; the browser applies a second safe pass.
 *
 * Nothing runs automatically: the operator types a target, presses a button,
 * and sees exactly which proxy answered plus remaining daily quota.
 */

import type { BreachResult, BreachRow } from "./breach";
import { loadLicenseToken, takeLookupReservation } from "./license";

export const DEFAULT_KRYPTONITE_PROXY = "https://osintape-api.vercel.app/api/kryptonite";
/** Stable Vercel project alias used only when the custom production alias is unreachable. */
const KRYPTONITE_PROXY_MIRROR = "https://osintape-api-fernandopoloklok-5962s-projects.vercel.app/api/kryptonite";

export type KryptoniteModule =
  | "email" | "username" | "name" | "footprint" | "telegram" | "ip" | "social";

export const KRYPTONITE_MODULES: Array<{ id: KryptoniteModule; label: string; placeholder: string }> = [
  { id: "email", label: "Email", placeholder: "name@example.com" },
  { id: "username", label: "Username", placeholder: "handle or @handle" },
  { id: "social", label: "Social profiles", placeholder: "public username" },
  { id: "telegram", label: "Telegram", placeholder: "username or t.me link" },
  { id: "name", label: "Full name", placeholder: "first and last name" },
  { id: "footprint", label: "Footprint", placeholder: "email or public username" },
  { id: "ip", label: "IPv4 address", placeholder: "8.8.8.8" },
];

export interface KryptoniteUsage { plan?: string; limit?: number; used?: number; remaining?: number; day?: string }
export interface KryptonitePayload {
  ok: boolean;
  module: string;
  found: boolean;
  count: number;
  records: unknown[];
  /** Per-source breakdown, present when the proxy saw more than one corpus. */
  sources?: Array<{ name: string; count: number; records: unknown[]; truncated?: number; held?: number }>;
  /** Module-specific objects (profile, ip, geo, platforms, stealer logs…). */
  extra?: Record<string, unknown>;
  usage?: KryptoniteUsage;
  /** Omitted source groups for a free-tier limited email breach preview. */
  sources_omitted?: number;
  /** Failed branches from a successful partial social fan-out. */
  partial_errors?: Array<{ module?: string; status?: number }>;
}

const LEGACY_PROXY_STORE = "seeing_eye_kryp_proxy_v1";
try {
  if (typeof localStorage !== "undefined") localStorage.removeItem(LEGACY_PROXY_STORE);
} catch { /* storage may be disabled */ }

// The client always uses the trusted service; custom proxy URLs are not stored
// or accepted from browser state.
export function loadKryptoniteProxy(): string {
  return DEFAULT_KRYPTONITE_PROXY;
}

/* ------------------------------ rendering helpers ------------------------------ */

/** Field names that indicate a stealer-log / infostealer corpus row. */
const STEALER_HINTS = /stealer|infostealer|redline|raccoon|lumma|vidar|meta\s?stealer|cookie|autofill|machine|device|os\b|browser|passwords?\b|login/i;

/** A record's source, whichever shape it arrives in. */
function sourceOf(rec: unknown): string {
  if (!rec || typeof rec !== "object") return "";
  const r = rec as Record<string, unknown>;
  // `source_name` wins when present: it is the label the proxy already
  // normalised, including for rows lifted out of a module object where
  // `source` may be an unrelated object.
  if (typeof r.source_name === "string" && r.source_name) return r.source_name;
  const s = r.source;
  if (typeof s === "string") return s;
  if (s && typeof s === "object" && typeof (s as any).name === "string") return (s as any).name;
  if (typeof r.breach === "string") return r.breach;
  return "";
}

/**
 * Group records by their originating corpus. Kryptonite returns one flat
 * `records` array that mixes breaches, stealer logs, social hits and platform
 * rows; the operator needs to see which corpus each row came from, and rows
 * from the same corpus read best together.
 */
function groupBySource(records: unknown[]): Array<{ name: string; records: unknown[] }> {
  const groups = new Map<string, unknown[]>();
  for (const rec of records) {
    const name = sourceOf(rec) || "unspecified source";
    const bucket = groups.get(name);
    if (bucket) bucket.push(rec);
    else groups.set(name, [rec]);
  }
  return [...groups.entries()]
    .map(([name, recs]) => ({ name, records: recs }))
    .sort((a, b) => b.records.length - a.records.length);
}

/** Credential and account-identifier fields kept only in partially masked form. */
const PRIVATE_FIELD = /password|passwd|pwd|hash|cookie|token|session|auth|secret|autofill|credential|authorization|refresh/i;
function hasCredentialField(row: unknown): boolean {
  if (!row || typeof row !== "object") return false;
  const value = row as Record<string, unknown>;
  return (Array.isArray(value.redacted) && value.redacted.length > 0)
    || Object.keys(value).some((key) => PRIVATE_FIELD.test(key));
}

// No authenticated paid entitlement is wired up; do not allow the browser to
// request or locally reveal full credentials. The server applies this too.
let allowCredentials = false;
export function setKryptoniteCredentials(_on: boolean): void { allowCredentials = false; }
export function kryptoniteCredentialsEnabled(): boolean { return false; }

function maskPrivateValue(value: unknown, field: string): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === "object") return safe(value);
  const text = String(value);
  if (/\*{2,}/.test(text)) return text;
  const at = /email|mail/i.test(field) ? text.lastIndexOf("@") : -1;
  if (at > 0) {
    const local = text.slice(0, at);
    const visible = Math.floor(local.length / 2);
    return `${local.slice(0, visible)}${"*".repeat(Math.max(1, local.length - visible))}@${text.slice(at + 1)}`;
  }
  const visible = Math.floor(text.length / 2);
  return `${text.slice(0, visible)}${"*".repeat(Math.max(1, Math.min(32, text.length - visible)))}`;
}

function safe(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(safe);
  if (v && typeof v === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
      out[k] = PRIVATE_FIELD.test(k) ? maskPrivateValue(val, k) : safe(val);
    }
    return out;
  }
  return v;
}

/* ------------------------------ lookup ------------------------------ */

export interface KryptoniteLookupResult {
  result: BreachResult;
  usage?: KryptoniteUsage;
  /** Records grouped by corpus. `count` is the true corpus size, which can be
   *  larger than `records` because the proxy caps rows for transport. */
  groups?: Array<{
    name: string;
    records: unknown[];
    count?: number;
    /** How many rows the proxy actually held vs. reported, when it capped. */
    truncated?: number;
  }>;
  /** Module-specific objects worth their own card (profile, geo, platforms). */
  extras?: Array<{ name: string; value: unknown }>;
  /** Failed branches are kept visible when a fan-out returns partial results. */
  partialErrors?: Array<{ module?: string; status?: number }>;
  /** Number of extra source groups omitted by the minimal email preview. */
  sourcesOmitted?: number;
  /** Convenience counts shown in the header strip. */
  stats?: { breaches: number; stealer: number; social: number; platforms: number; credentialRows?: number };
}

/** Which upstream modules a UI selection fans out to. */
export function modulesFor(module: KryptoniteModule): KryptoniteModule[] {
  // The proxy owns the social fan-out. Calling it once avoids paying for
  // duplicated username requests (discord handles also map to /username) and
  // lets it preserve per-branch failures in one honest response.
  if (module === "social") return ["social"];
  // Footprint remains a single upstream lookup.
  if (module === "footprint") return ["footprint"];
  return [module];
}

/**
 * Fetch one module (or a fan-out of modules) through the proxy and turn the
 * response into a renderable result.
 *
 * The earlier version read `payload.records` only and dropped everything else,
 * so a response whose hits lived in `profile`, `platforms` or a per-source
 * array rendered as "none returned" — the "doesn't show leaks" bug. Every
 * non-empty key is now surfaced.
 */
export async function kryptoniteLookup(
  proxyUrl: string,
  module: KryptoniteModule,
  q: string,
): Promise<KryptoniteLookupResult> {
  let base: URL;
  try { base = new URL(proxyUrl); } catch { return { result: { source: "Tracer", status: "err", rows: [{ k: "status", v: "Search service is not configured correctly." }] } }; }
  if (base.protocol !== "https:") {
    return { result: { source: "Tracer", status: "err", rows: [{ k: "status", v: "Search service requires a secure connection." }] } };
  }

  const targets = modulesFor(module);
  if (!q.trim()) {
    return { result: { source: "Tracer", status: "err", rows: [{ k: "status", v: "enter a target first" }] } };
  }
  if (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(q.trim()) && module !== "email" && module !== "footprint") {
    return { result: { source: "Tracer", status: "err", rows: [{ k: "status", v: "Choose Email or Footprint mode for an email address." }] } };
  }

  // The stable project alias reaches the same production deployment as the
  // branded alias. Some networks fail on one Vercel hostname while the other
  // remains reachable, so fail over only after a network-level fetch failure.
  const primary = new URL(DEFAULT_KRYPTONITE_PROXY);
  const useMirror = base.origin === primary.origin && base.pathname === primary.pathname;
  const bases = useMirror ? [base, new URL(KRYPTONITE_PROXY_MIRROR)] : [base];
  const settled = await Promise.all(targets.map((m) => fetchWithFailover(bases, m, q.trim())));
  const ok = settled.filter((part) => part.body);
  if (!ok.length) {
    // Every fan-out branch failed: report the first real error rather than a
    // generic one, so a timeout or key problem stays legible.
    return { result: settled[0].failure! };
  }

  return aggregate(module, ok);
}

interface OneResult { module: KryptoniteModule; body: KryptonitePayload | null; usage?: KryptoniteUsage; failure?: BreachResult; networkFailure?: boolean }

async function fetchWithFailover(bases: URL[], module: KryptoniteModule, q: string): Promise<OneResult> {
  let last: OneResult | undefined;
  for (const base of bases) {
    last = await fetchOne(base, module, q);
    if (!last.networkFailure) return last;
  }
  return last!;
}

async function fetchOne(base: URL, module: KryptoniteModule, q: string): Promise<OneResult> {
  const url = new URL(base.toString());
  url.searchParams.set("module", module);
  url.searchParams.set("q", q);
  // Be explicit when concealing, so the proxy can default to returning every
  // credential field while preserving the optional local hide switch.
  url.searchParams.set("creds", allowCredentials ? "1" : "0");

  // The proxy retries upstream 503s inside a 280s deadline for slow modules.
  // Keep this browser cap below Vercel's 300s function ceiling but above the
  // proxy budget, so the server can deliver its final success/error response.
  const slow = module === "username" || module === "name"
    || module === "footprint" || module === "social";
  const capSeconds = slow ? 290 : 45;

  /**
   * One attempt. A browser timeout is not a final answer: the request may
   * still be running server-side, so retry once before giving up — and say
   * plainly which side timed out, because "proxy was still working" and "the
   * lookup really is too slow" need different responses from the operator.
   */
  let res: Response | null = null;
  let lastError = "";
  const reservation = takeLookupReservation();
  for (let attempt = 0; attempt < 2 && !res; attempt++) {
    try {
      const headers: Record<string, string> = {};
      try {
        const token = loadLicenseToken();
        if (token) headers.Authorization = `Bearer ${token}`;
      } catch { /* private browsing: continue anonymously */ }
      if (reservation) headers["X-Lookup-Reservation"] = reservation;
      res = await fetch(url.toString(), {
        credentials: "omit",
        headers,
        redirect: "error",
        signal: AbortSignal.timeout(capSeconds * 1000),
      });
    } catch (e) {
      const timedOut = e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
      lastError = timedOut ? "timeout" : "unreachable";
      if (!timedOut) break; // a network failure will not fix itself
      if (attempt === 0) await new Promise((r) => setTimeout(r, 1200));
    }
  }

  if (!res) {
    return {
      module,
      body: null,
      networkFailure: lastError === "unreachable",
      failure: {
        source: "Tracer",
        status: "err",
        rows: [{
          k: "status",
          v: lastError === "timeout"
            ? `This ${module} search took longer than ${capSeconds}s. Try again later or use a narrower identifier.`
            : "Could not reach the search service. Check your connection and try again.",
        }],
        note: lastError === "timeout" ? "The source may still be processing this search." : undefined,
      },
    };
  }

  let body: any = null;
  try { body = await res.json(); } catch { /* non-JSON */ }

  const fail = (v: string): OneResult => ({ module, body: null, failure: { source: "Tracer", status: "err", rows: [{ k: "status", v }] } });

  const serviceMessage = [body?.error_description, body?.error]
    .find((message): message is string => typeof message === "string" && message.trim().length > 0);
  const unavailable = (fallback: string) => fail(serviceMessage
    ? `Search unavailable: ${serviceMessage.replace(/\s+/g, " ").slice(0, 240)}`
    : fallback);

  if (res.status === 501) return unavailable("This search is temporarily unavailable. Try again later.");
  if (res.status === 504) {
    // The proxy cut the lookup off, not the browser. Say which, so nobody
    // goes looking for a key problem that isn't there.
    return fail("This source took too long to respond. Try again later or use a narrower identifier.");
  }
  if (!res.ok) {
    const msg = res.status === 429 ? (serviceMessage ? `Upstream limit reached: ${serviceMessage.slice(0, 200)}` : "Too many requests in a short time. Wait and retry.")
      : res.status === 401 ? "License session expired. Sign out and enter your key again."
      : res.status === 403 ? (serviceMessage ? `Search not available: ${serviceMessage.replace(/\s+/g, " ").slice(0, 240)}` : "This search is not available right now.")
      : `Search source returned an error (HTTP ${res.status}).`;
    return fail(msg);
  }
  return { module, body: body as KryptonitePayload, usage: body?.usage };
}

/** Pull every non-empty key other than the envelope into named extras. */
const ENVELOPE_KEYS = new Set(["ok", "module", "query", "found", "count", "records", "usage", "sources", "extra", "partial_errors"]);
function extrasOf(body: KryptonitePayload): Array<{ name: string; value: unknown }> {
  const out: Array<{ name: string; value: unknown }> = [];
  // The proxy nests module-specific objects under `extra`; older/other
  // deployments put them at the top level, so read both.
  const flat: Record<string, unknown> = {
    ...(body.extra && typeof body.extra === "object" ? (body.extra as Record<string, unknown>) : {}),
    ...(body as unknown as Record<string, unknown>),
  };
  for (const [k, v] of Object.entries(flat)) {
    if (ENVELOPE_KEYS.has(k)) continue;
    if (v === null || v === undefined || v === "") continue;
    if (Array.isArray(v) && v.length === 0) continue;
    if (typeof v === "object" && !Array.isArray(v) && Object.keys(v as object).length === 0) continue;
    out.push({ name: k, value: safe(v) });
  }
  return out;
}

/** Keys whose array value is really a record list, not a detail object. */
const RECORD_ARRAY_HINT = /^(leaks?|records?|results?|hits?|breaches?|entries|rows|accounts|combolist)$/i;

/**
 * Some modules return their hits *inside* a module-specific object rather than
 * in the top-level `records`. The IP module is the clearest case: it answers
 * `{ found: true, count: 0, records: [], ip: { geo, leaks: [ ...hundreds ] } }`.
 * Reading only `records` therefore reports zero findings when hundreds exist.
 * This walks the extras and lifts any record-shaped array out into a corpus.
 */
function hoistRecordArrays(value: unknown, name: string, out: Array<{ name: string; records: unknown[] }>) {
  if (!value || typeof value !== "object") return;
  if (Array.isArray(value)) {
    const objs = value.filter((x) => x && typeof x === "object");
    if (objs.length) out.push({ name, records: objs as unknown[] });
    return;
  }
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (Array.isArray(v) && RECORD_ARRAY_HINT.test(k)) {
      const objs = v.filter((x) => x && typeof x === "object");
      if (objs.length) {
        // A record array usually names its corpus per row; group by that when
        // possible so "NULLED CR …" and "BIGBASKET …" read as separate cards.
        const byCorpus = new Map<string, unknown[]>();
        for (const row of objs) {
          const c = (row as any)?.source ?? (row as any)?.breach ?? name;
          const key = typeof c === "string" ? c : name;
          const bucket = byCorpus.get(key);
          if (bucket) bucket.push(row);
          else byCorpus.set(key, [row]);
        }
        for (const [corpus, rows] of byCorpus) out.push({ name: corpus, records: rows });
      }
    } else if (v && typeof v === "object") {
      hoistRecordArrays(v, k, out);
    }
  }
}

function aggregate(module: KryptoniteModule, parts: OneResult[]): KryptoniteLookupResult {
  const bodies = parts.map((p) => p.body).filter(Boolean) as KryptonitePayload[];
  const partialErrors = bodies.flatMap((body) => Array.isArray(body.partial_errors) ? body.partial_errors : []);
  const sourcesOmitted = bodies.reduce((count, body) => count + (Number(body.sources_omitted) || 0), 0);
  const limitedNote = sourcesOmitted ? ` This response omits ${sourcesOmitted} additional source group${sourcesOmitted === 1 ? "" : "s"}.` : "";
  const partialNote = partialErrors.length
    ? ` Partial result: ${partialErrors.length} upstream branch${partialErrors.length === 1 ? "" : "es"} failed${partialErrors.some((e) => e.status) ? ` (HTTP ${[...new Set(partialErrors.map((e) => e.status).filter(Boolean))].join(", ")})` : ""}; this is not a complete social search.`
    : "";

  // Records: prefer the proxy's per-source breakdown when present, else the
  // flat array. Fan-out branches contribute their own records too.
  const allRecords: unknown[] = [];
  // True corpus sizes as reported by the proxy. Rows are capped for transport,
  // so counting rows alone would understate a corpus of hundreds as "2".
  const reportedCounts = new Map<string, number>();
  for (const b of bodies) {
    // `sources` is a breakdown OF `records`, so reading both would duplicate
    // every row. Prefer the breakdown (it carries provenance); fall back to
    // the flat array only when no breakdown was sent.
    if (Array.isArray(b.sources) && b.sources.length) {
      for (const s of b.sources) {
        if (!Array.isArray(s.records)) continue;
        for (const r of s.records) {
          allRecords.push(safe({ ...(r as object), source_name: (r as any)?.source_name ?? s.name }));
        }
        if (typeof s.count === "number" && s.count > 0) {
          const prev = reportedCounts.get(s.name) ?? 0;
          reportedCounts.set(s.name, Math.max(prev, s.count));
        }
        // The proxy states how many rows it trimmed; trust the larger of the
        // two so a corpus never looks complete when it is not.
        if (typeof (s as { truncated?: number }).truncated === "number") {
          const held = s.records.length + ((s as { truncated?: number }).truncated ?? 0);
          const prev = reportedCounts.get(s.name) ?? 0;
          reportedCounts.set(s.name, Math.max(prev, held));
        }
      }
      continue;
    }
    if (Array.isArray(b.records)) for (const r of b.records) allRecords.push(safe(r));
  }

  // Dedupe extras: a fan-out returns the same platform object from more than
  // one branch, and repeating it as three cards reads as three findings.
  const extras: Array<{ name: string; value: unknown }> = [];
  const seenExtras = new Map<string, { name: string; value: unknown }>();
  for (const b of bodies) {
    for (const e of extrasOf(b)) {
      const fingerprint = `${e.name}:${JSON.stringify(e.value).slice(0, 500)}`;
      const prior = seenExtras.get(fingerprint);
      if (prior) {
        // Same object from another branch: merge array payloads instead of
        // dropping the extra rows they carried.
        if (Array.isArray(prior.value) && Array.isArray(e.value)) {
          const merged = [...prior.value];
          for (const item of e.value) {
            if (!merged.some((x) => JSON.stringify(x) === JSON.stringify(item))) merged.push(item);
          }
          prior.value = merged;
        }
        continue;
      }
      const fresh = { ...e };
      seenExtras.set(fingerprint, fresh);
      extras.push(fresh);
    }
  }

  // Lift hits that arrived nested inside module-specific objects — but only
  // when the envelope itself carried no records. If it did, the extras are
  // supplementary detail (profile, platform links) and are already rendered as
  // extras; hoisting them again would count the same finding twice.
  const nested: Array<{ name: string; records: unknown[] }> = [];
  if (!allRecords.length) for (const e of extras) hoistRecordArrays(e.value, e.name, nested);
  for (const n of nested) {
    for (const rec of n.records) allRecords.push(safe({ ...(rec as object), source_name: (rec as any)?.source_name ?? n.name }));
  }

  const groups: Array<{ name: string; records: unknown[]; count?: number; truncated?: number }> = groupBySource(allRecords);
  // Keep source groups even when the shared transport budget left them with
  // zero returned rows. Their reported count is useful context, but never
  // substitute it for fabricated record details.
  for (const [name, count] of reportedCounts) {
    if (!groups.some((group) => group.name === name)) groups.push({ name, records: [], count, truncated: count });
  }
  // Prefer the reported size when it exceeds the rows we actually hold, and
  // record the shortfall so the card can say exactly what was omitted.
  for (const g of groups) {
    const reported = reportedCounts.get(g.name);
    if (reported && reported > g.records.length) {
      g.count = reported;
      g.truncated = reported - g.records.length;
    } else {
      g.count = g.records.length;
    }
  }
  const totalRecords = groups.reduce((n, g) => n + (g.count ?? g.records.length), 0);
  const usage = parts.find((p) => p.usage)?.usage;

  // Classify so the header can say what was actually found. A row counts as
  // "stealer" when its corpus or fields look like an infostealer log; "social"
  // when it names a social/gaming platform.
  let stealer = 0;
  let social = 0;
  let credentialRows = 0;
  for (const g of groups) {
    // Count the corpus's true size, not the sample we hold: a 500-row stealer
    // corpus that shipped 8 rows still means 500 stolen credentials.
    const size = g.count ?? g.records.length;
    // A row the proxy marked as having carried a password IS a stealer hit,
    // whatever the corpus is called. "Stealer Logs" also has to match by name
    // even when every row in the sample had its credential stripped — that is
    // why this read "stealer 0" on a corpus literally named Stealer Logs.
    const hasCredential = g.records.some(hasCredentialField);
    credentialRows += g.records.filter(hasCredentialField).length;
    if (STEALER_HINTS.test(g.name) || hasCredential) { stealer += size; continue; }
    if (/telegram|discord|twitter|x\.com|instagram|tiktok|steam|roblox|twitch|github/i.test(g.name)) social += size;
  }
  const platforms = extras.filter((e) => /platform|social|account|link/i.test(e.name)).length;

  const stats = { breaches: totalRecords, stealer, social, platforms, credentialRows };

  if (!allRecords.length && !extras.length && !reportedCounts.size) {
    return {
      result: {
        source: "Tracer",
        status: "ok",
        rows: [
          { k: "module", v: module, mono: true },
          { k: "results", v: "0", mono: true },
          { k: "records", v: "none returned for this selector" },
        ],
        note: "No record returned is not proof of absence — the index only covers what its sources have published. " +
          "Try the Footprint module, which maps platforms for an email or a handle." + partialNote,
        tags: ["no record"],
      },
      usage,
      groups: [],
      extras: [],
      partialErrors,
      sourcesOmitted,
      stats,
    };
  }

  // One screen of rows: a provenance block, then the largest corpus expanded.
  const rows: BreachRow[] = [
    { k: "module", v: module, mono: true },
    { k: "records", v: String(totalRecords), mono: true },
    { k: "corpora", v: String(groups.length), mono: true },
  ];
  if (stealer) rows.push({ k: "stealer rows", v: String(stealer), mono: true });
  if (credentialRows) rows.push({ k: "credential rows", v: `${credentialRows} partially redacted`, mono: true });
  if (social) rows.push({ k: "social rows", v: String(social), mono: true });

  const lead = groups[0];
  if (lead) rows.push({ k: "largest corpus", v: lead.name, mono: true });

  const tags = [
    `${totalRecords} record${totalRecords === 1 ? "" : "s"}`,
    ...(groups.length > 1 ? [`${groups.length} corpora`] : []),
    ...(stealer ? [`${stealer} stealer`] : []),
    ...(social ? [`${social} social`] : []),
  ];

  return {
    result: {
      source: "Tracer",
      status: "warn",
      rows,
      note:
        "Records returned through public-source searches. Credential values are partially redacted for safety. " +
        "Password/phone/domain search modules are not reachable from this app. Each corpus below is shown separately — a record is a " +
        "candidate match, not a confirmed identity." + limitedNote + partialNote,
      tags,
    },
    usage,
    groups,
    extras,
    partialErrors,
    sourcesOmitted,
    stats,
  };
}
