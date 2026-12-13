/**
 * breach.ts — authorised breach-exposure checks.
 *
 * Three sources. Nothing fires until the operator presses check, and the whole
 * breach module can be switched off in Settings:
 *
 *  - HIBP (Have I Been Pwned) breach + paste search for an email address.
 *    Needs a paid HIBP subscription key and has NO browser CORS, so requests
 *    go through a user-configured proxy (your own api/breach.ts deployment).
 *    The key is attached as a header by the proxy owner or entered per-session
 *    in Breach settings; it is never bundled and never persisted unless the
 *    operator explicitly saves it on their own device.
 *  - XposedOrNot keyless email breach check — the existing engine fallback.
 *  - XposedOrNot anonymous password check. The password is hashed locally with
 *    SHA3 Keccak-512 (k-anonymity); only the first 10 hex characters leave the
 *    device. The password itself never travels.
 *
 * Deliberately NOT included: credential, cookie, token or stealer-log
 * retrieval, and no "where does this password appear" search. Results here are
 * metadata only — which breaches exist, when, what data classes, paste
 * exposure, and a "seen N times" count for a password hash prefix.
 */

import { keccak512 } from "js-sha3";
import { relayedJson } from "./engine";

export type BreachStatus = "ok" | "warn" | "err";
export interface BreachRow { k: string; v: string; mono?: boolean }
export interface BreachResult {
  source: string;
  status: BreachStatus;
  rows: BreachRow[];
  links?: Array<{ label: string; url: string }>;
  list?: Array<{ a: string; b?: string }>;
  note?: string;
  tags?: string[];
}

export interface HIBPConfig {
  /** Proxy endpoint that fronts HIBP, e.g. https://osintape-api.vercel.app/api/breach */
  proxyUrl: string;
  /** Optional subscription key attached as X-HIBP-Key by the proxy. */
  key: string;
}

const CONFIG_STORE = "seeing_eye_hibp_v1";
const DEFAULT_PROXY = "https://osintape-api.vercel.app/api/breach";

/* ----------------------------- config storage ----------------------------- */

export function isValidHibpKey(key: string): boolean {
  return /^[a-f0-9]{32}$/i.test(key.trim());
}

/** Returns saved HIBP proxy config, or a sensible default proxy with no key. */
export function loadHIBPConfig(): HIBPConfig {
  try {
    const raw = localStorage.getItem(CONFIG_STORE);
    if (raw) {
      const j = JSON.parse(raw);
      if (j && typeof j === "object") {
        return {
          proxyUrl: typeof j.proxyUrl === "string" && j.proxyUrl ? j.proxyUrl : DEFAULT_PROXY,
          key: typeof j.key === "string" ? j.key : "",
        };
      }
    }
  } catch { /* private mode */ }
  return { proxyUrl: DEFAULT_PROXY, key: "" };
}

export function saveHIBPConfig(cfg: HIBPConfig): void {
  try {
    const clean: HIBPConfig = {
      proxyUrl: cfg.proxyUrl.trim() || DEFAULT_PROXY,
      key: isValidHibpKey(cfg.key) ? cfg.key.trim().toLowerCase() : "",
    };
    if (clean.key || clean.proxyUrl !== DEFAULT_PROXY) localStorage.setItem(CONFIG_STORE, JSON.stringify(clean));
    else localStorage.removeItem(CONFIG_STORE);
  } catch { /* quota / private mode */ }
}

export function clearHIBPConfig(): void {
  try { localStorage.removeItem(CONFIG_STORE); } catch { /* private mode */ }
}

/* --------------------------- XposedOrNot keyless email --------------------------- */

function pwnCount(n: number | undefined): string {
  if (!n || !Number.isFinite(n)) return "—";
  return n >= 1e9 ? `${(n / 1e9).toFixed(1)}B` : n >= 1e6 ? `${Math.round(n / 1e6)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}K` : String(n);
}

/**
 * Keyless email breach check via XposedOrNot. Returns breach NAMES only (the
 * free endpoint exposes no dates or data classes), but it always works without
 * a proxy or key. `found: false` still means "not in this corpus".
 */
export async function xonEmailCheck(emailRaw: string): Promise<BreachResult> {
  const email = emailRaw.trim().toLowerCase();
  const url = `https://api.xposedornot.com/v1/check-email/${encodeURIComponent(email)}`;
  try {
    let j: any = null;
    try {
      const res = await fetch(url, { credentials: "omit", redirect: "error", signal: AbortSignal.timeout(8000) });
      if (res.ok) j = await res.json();
    } catch { /* CORS or network — fall through to the read relays */ }
    if (!j || typeof j !== "object") {
      j = await relayedJson(url, 9000, false, (v) => !!v && typeof v === "object");
    }
    const names: string[] = Array.isArray(j?.breaches) ? (j.breaches as unknown[]).flat().filter((x): x is string => typeof x === "string") : [];
    if (!names.length) {
      return {
        source: "XposedOrNot",
        status: "ok",
        rows: [{ k: "breaches", v: "0 — address not in any indexed breach corpus" }],
        links: [{ label: "XposedOrNot", url: `https://xposedornot.com/?email=${encodeURIComponent(email)}` }],
        note: "Absence from this corpus is not proof the address is clean.",
        tags: ["clean"],
      };
    }
    return {
      source: "XposedOrNot",
      status: "warn",
      rows: [
        { k: "breach count", v: String(names.length), mono: true },
        { k: "corpora", v: names.slice(0, 20).join(" · ") + (names.length > 20 ? ` … +${names.length - 20} more (all listed below)` : "") },
      ],
      list: names.map((n) => ({ a: n })),
      links: [
        { label: "XposedOrNot", url: `https://xposedornot.com/?email=${encodeURIComponent(email)}` },
        { label: "HIBP", url: `https://haveibeenpwned.com/account/${encodeURIComponent(email)}` },
      ],
      note: "Breach names only — upgrade to HIBP (needs a proxy + key) for dates, data classes and paste exposure.",
      tags: [`exposed ×${names.length}`],
    };
  } catch {
    return {
      source: "XposedOrNot",
      status: "err",
      rows: [{ k: "status", v: "corpus rate-limited — pivot manually" }],
      links: [{ label: "XposedOrNot", url: `https://xposedornot.com/?email=${encodeURIComponent(email)}` }],
    };
  }
}

/* ---------------------------------- HIBP ---------------------------------- */

export interface HibpBreach {
  Name: string; Title?: string; Domain?: string; BreachDate?: string; AddedDate?: string;
  PwnCount?: number; DataClasses?: string[]; IsVerified?: boolean; IsSensitive?: boolean;
  IsSpamList?: boolean; Description?: string;
}
export interface HibpPaste {
  Source?: string; Id?: string; Title?: string | null; Date?: string | null; EmailCount?: number;
}

function asBreaches(value: unknown): HibpBreach[] {
  if (!Array.isArray(value)) return [];
  return value.filter((b): b is HibpBreach =>
    !!b && typeof b === "object" && typeof (b as HibpBreach).Name === "string");
}
function asPastes(value: unknown): HibpPaste[] {
  if (!Array.isArray(value)) return [];
  return value.filter((p): p is HibpPaste => !!p && typeof p === "object");
}

/**
 * Call the configured proxy. The proxy is expected to answer:
 *   { breaches: HibpBreach[], pastes: HibpPaste[] }      on success
 *   { error: "…" }                                        on failure
 * Keys pressed by the operator leave the browser ONLY to that proxy origin —
 * if the operator changes the proxy, they change who sees the key, so the
 * settings panel warns about it.
 */
/** One provider's answer inside the proxy's `sources` envelope. */
export interface BreachSourceAnswer {
  id: string;
  label: string;
  status: "ok" | "unavailable" | "error";
  breaches?: unknown[];
  pastes?: unknown[];
  reason?: string;
  how?: string;
}

async function fetchHibp(emailRaw: string, cfg: HIBPConfig): Promise<{ breaches: HibpBreach[]; pastes: HibpPaste[]; sources?: BreachSourceAnswer[] }> {
  const email = emailRaw.trim().toLowerCase();
  let base: URL;
  try { base = new URL(cfg.proxyUrl); } catch { throw new Error("invalid proxy URL in Breach settings"); }
  if (base.protocol !== "https:") throw new Error("breach proxy must be https");
  base.searchParams.set("email", email);

  const headers: Record<string, string> = { Accept: "application/json" };
  if (cfg.key && isValidHibpKey(cfg.key)) headers["X-HIBP-Key"] = cfg.key;

  let res: Response;
  try {
    res = await fetch(base.toString(), { headers, credentials: "omit", redirect: "error" });
  } catch {
    throw new Error("breach proxy unreachable — check the proxy URL in Breach settings");
  }
  let body: any = null;
  try { body = await res.json(); } catch { /* non-JSON */ }
  if (res.status === 501) throw new Error("proxy is up but has no HIBP key configured on its server");
  // The proxy now answers 200 with a degraded source list instead of 501, but
  // an older deployment can still send these — keep them legible.

  if (res.status === 401) throw new Error("HIBP rejected the API key");
  if (res.status === 403) throw new Error("proxy refused this site origin");
  if (res.status === 429) throw new Error("HIBP rate limit reached — wait and retry");
  if (!res.ok) throw new Error(typeof body?.error === "string" ? body.error : `breach proxy HTTP ${res.status}`);
  if (body && typeof body.error === "string") throw new Error(body.error);
  return {
    breaches: asBreaches(body?.breaches),
    pastes: asPastes(body?.pastes),
    sources: Array.isArray(body?.sources) ? (body.sources as BreachSourceAnswer[]) : undefined,
  };
}

export async function hibpBreachCheck(email: string, cfg: HIBPConfig): Promise<BreachResult> {
  try {
    const { breaches, pastes, sources } = await fetchHibp(email, cfg);

    // The proxy can now answer with one degraded provider instead of failing
    // outright. A missing HIBP key is a *configuration* state, not a broken
    // lookup — say exactly that, and hand over the keyless counts so the
    // operator still gets a result.
    const hibp = sources?.find((x) => x.id === "hibp");
    const xon = sources?.find((x) => x.id === "xon");
    const xonNames = Array.isArray(xon?.breaches) ? xon!.breaches.filter((n): n is string => typeof n === "string") : [];

    if (hibp && hibp.status !== "ok") {
      return {
        source: "Have I Been Pwned",
        status: "warn",
        rows: [
          { k: "status", v: hibp.status === "unavailable"
              ? `not enabled — ${hibp.reason ?? "no subscription key"}`
              : `failed — ${hibp.reason ?? "unknown error"}` },
          ...(xonNames.length
            ? [{ k: "keyless corpus", v: `${xonNames.length} breaches via XposedOrNot`, mono: false }]
            : []),
        ],
        list: xonNames.slice(0, 200).map((n) => ({ a: n, b: "XposedOrNot" })),
        links: [{ label: "HIBP", url: `https://haveibeenpwned.com/account/${encodeURIComponent(email)}` }],
        note: hibp.how
          ?? "HIBP needs a 32-character subscription key held by the breach proxy. The keyless corpus below is still complete for what it covers.",
        tags: [hibp.status === "unavailable" ? "not configured" : "error"],
      };
    }
    if (!breaches.length && !pastes.length) {
      return {
        source: "Have I Been Pwned",
        status: "ok",
        rows: [
          { k: "breaches", v: "0 — address not in any indexed breach" },
          { k: "pastes", v: "0 — no paste exposure on record" },
        ],
        links: [{ label: "HIBP", url: `https://haveibeenpwned.com/account/${encodeURIComponent(email)}` }],
        note: "Attribution: Have I Been Pwned (haveibeenpwned.com, CC BY 4.0). Absence is not proof an address is clean.",
        tags: ["clean"],
      };
    }

    const sensitive = breaches.filter((b) => b.IsSensitive).length;
    const unverified = breaches.filter((b) => b.IsVerified === false).length;
    const dataClasses = Array.from(new Set(breaches.flatMap((b) => b.DataClasses ?? [])));
    const latest = breaches
      .map((b) => b.BreachDate ?? "")
      .filter((d) => /^\d{4}-\d{2}/.test(d))
      .sort()
      .pop();
    const totalRecords = breaches.reduce((sum, b) => sum + (b.PwnCount ?? 0), 0);

    return {
      source: "Have I Been Pwned",
      status: "warn",
      rows: [
        { k: "breaches", v: String(breaches.length), mono: true },
        { k: "pastes", v: String(pastes.length), mono: true },
        ...(latest ? [{ k: "most recent", v: latest.slice(0, 7), mono: true }] : []),
        { k: "records", v: totalRecords ? `~${pwnCount(totalRecords)} across all breaches` : "—" },
        ...(dataClasses.length ? [{ k: "data classes", v: dataClasses.slice(0, 8).join(" · ") + (dataClasses.length > 8 ? ` …+${dataClasses.length - 8}` : "") }] : []),
        ...(sensitive ? [{ k: "sensitive", v: `${sensitive} flagged sensitive by HIBP` }] : []),
        ...(unverified ? [{ k: "unverified", v: `${unverified} not yet confirmed` }] : []),
      ],
      list: breaches
        .slice()
        .sort((a, b) => String(b.BreachDate ?? "").localeCompare(String(a.BreachDate ?? "")))
        .slice(0, 200)
        .map((b) => ({
          a: `${b.Title || b.Name}${b.BreachDate ? ` (${b.BreachDate.slice(0, 4)})` : ""}`,
          b: [b.Domain, (b.DataClasses ?? []).slice(0, 3).join(", "), b.PwnCount ? `${pwnCount(b.PwnCount)} records` : null]
            .filter(Boolean).join(" · ") || undefined,
        })),
      links: [
        { label: "HIBP", url: `https://haveibeenpwned.com/account/${encodeURIComponent(email)}` },
        ...breaches.slice(0, 4).map((b) => ({ label: b.Name, url: `https://haveibeenpwned.com/PwnedWebsites#${encodeURIComponent(b.Name)}` })),
      ],
      note: `Breach metadata from Have I Been Pwned (haveibeenpwned.com, CC BY 4.0).${pastes.length ? ` ${pastes.length} paste record(s) also on file.` : ""} A breach hit means the account existed at that service — not that any password still works.`,
      tags: [`exposed ×${breaches.length}`],
    };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "breach lookup failed";
    return {
      source: "Have I Been Pwned",
      status: "err",
      rows: [{ k: "status", v: msg }],
      links: [{ label: "HIBP", url: `https://haveibeenpwned.com/account/${encodeURIComponent(email)}` }],
      note: "HIBP needs a proxy (no browser CORS) and a subscription key. Set the proxy URL and, if the proxy does not hold the key server-side, add your key in Breach settings.",
    };
  }
}

/* --------------------------- XposedOrNot passwords --------------------------- */

/** SHA3 Keccak-512 of the password; only the first 10 hex chars are ever sent. */
export function passwordPrefix(password: string): string {
  return keccak512(password).slice(0, 10).toLowerCase();
}

export interface PasswordExposure { found: boolean; count: number; prefix: string }

export async function passwordExposure(password: string): Promise<PasswordExposure> {
  const prefix = passwordPrefix(password);
  // Direct call only. The generic relays would forward a truncated hash to a
  // third party; the anonymous endpoint is CORS-open and needs no proxy.
  const res = await fetch(`https://passwords.xposedornot.com/api/v1/pass/anon/${prefix}`, {
    credentials: "omit",
    redirect: "error",
    signal: AbortSignal.timeout(8000),
  });
  let j: any = null;
  try { j = await res.json(); } catch { /* empty body = not found */ }
  const hit = j?.SearchPassAnon;
  const count = hit && Number.isFinite(Number(hit.count)) ? Number(hit.count) : 0;
  return { found: res.ok && count > 0, count, prefix };
}

export async function passwordCheck(password: string): Promise<BreachResult> {
  if (password.length < 2) {
    return { source: "XposedOrNot Pwned Passwords", status: "err", rows: [{ k: "status", v: "enter a password of at least 2 characters" }] };
  }
  try {
    const { found, count, prefix } = await passwordExposure(password);
    return {
      source: "XposedOrNot Pwned Passwords",
      status: found ? "warn" : "ok",
      rows: [
        { k: "seen in breaches", v: found ? `${count.toLocaleString()} times` : "0 — not present in the corpus", mono: true },
        { k: "hash prefix sent", v: `${prefix}… (first 10 chars of SHA3-512)`, mono: true },
      ],
      note: found
        ? "This exact password appears in public breach wordlists. Change it anywhere it is (or was) reused. The password never left this device — only its 10-character hash prefix."
        : "No match for this password's hash prefix. A clean result is no guarantee of safety if the phrase is common or slightly modified.",
      links: [{ label: "HIBP Pwned Passwords", url: "https://haveibeenpwned.com/Passwords" }],
      tags: found ? ["pwned password"] : ["not in corpus"],
    };
  } catch {
    return {
      source: "XposedOrNot Pwned Passwords",
      status: "err",
      rows: [{ k: "status", v: "password corpus unreachable — retry shortly" }],
      note: "The anonymous endpoint accepts only the hashed prefix; no password text is transmitted.",
    };
  }
}
