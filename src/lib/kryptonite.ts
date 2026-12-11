/**
 * kryptonite.ts — Kryptonite lookups through a server-side proxy.
 *
 * The `KRYP-` licence key never exists in this file, the bundle, or the
 * browser. It lives in the KRYP_API_KEY environment variable of the
 * `api/kryptonite.ts` deployment, which this module calls.
 *
 * Only metadata modules are reachable: email, username, name, footprint,
 * telegram. The proxy refuses password, phone, domain and Roblox modules
 * because Kryptonite documents those as plaintext password search, "leak
 * rows", "leak-origin search" and "leak enrichment". Results are additionally
 * scrubbed of credential-shaped fields by the proxy.
 *
 * Nothing runs automatically: the operator types a target, presses a button,
 * and sees exactly which proxy answered plus remaining daily quota.
 */

import type { BreachResult, BreachRow } from "./breach";

const PROXY_STORE = "seeing_eye_kryp_proxy_v1";
export const DEFAULT_KRYPTONITE_PROXY = "https://osintape-api.vercel.app/api/kryptonite";

export type KryptoniteModule = "email" | "username" | "name" | "footprint" | "telegram";

export const KRYPTONITE_MODULES: Array<{ id: KryptoniteModule; label: string; placeholder: string }> = [
  { id: "email", label: "Email", placeholder: "target@domain.tld" },
  { id: "username", label: "Username", placeholder: "handle or @handle" },
  { id: "name", label: "Name", placeholder: "full name" },
  { id: "footprint", label: "Footprint", placeholder: "email or username" },
  { id: "telegram", label: "Telegram", placeholder: "username without @" },
];

export interface KryptoniteUsage { plan?: string; limit?: number; used?: number; remaining?: number; day?: string }
export interface KryptonitePayload {
  ok: boolean;
  module: string;
  found: boolean;
  count: number;
  records: unknown[];
  usage?: KryptoniteUsage;
}

export function loadKryptoniteProxy(): string {
  try {
    const raw = localStorage.getItem(PROXY_STORE);
    if (raw) {
      const j = JSON.parse(raw);
      if (j && typeof j.proxyUrl === "string" && /^https:\/\//i.test(j.proxyUrl)) return j.proxyUrl;
    }
  } catch { /* private mode */ }
  return DEFAULT_KRYPTONITE_PROXY;
}

export function saveKryptoniteProxy(proxyUrl: string): void {
  try {
    if (/^https:\/\//i.test(proxyUrl)) localStorage.setItem(PROXY_STORE, JSON.stringify({ proxyUrl }));
    else localStorage.removeItem(PROXY_STORE);
  } catch { /* quota / private mode */ }
}

function flatten(value: unknown, prefix = ""): BreachRow[] {
  const rows: BreachRow[] = [];
  const walk = (v: unknown, label: string) => {
    if (v === null || v === undefined || v === "") return;
    if (Array.isArray(v)) {
      const scalars = v.filter((x) => typeof x !== "object");
      if (scalars.length && scalars.length === v.length) {
        rows.push({ k: label, v: scalars.slice(0, 12).map(String).join(" · ") });
        return;
      }
      v.slice(0, 6).forEach((x, i) => walk(x, `${label} ${i + 1}`));
      return;
    }
    if (typeof v === "object") {
      for (const [k, val] of Object.entries(v as Record<string, unknown>)) walk(val, prefix ? `${prefix}.${k}` : k);
      return;
    }
    const s = String(v);
    rows.push({ k: label, v: s.length > 220 ? `${s.slice(0, 217)}…` : s, mono: /^(id|ip|email|phone|url|asn|domain)$/i.test(label) });
  };
  walk(value, prefix);
  return rows.slice(0, 40);
}

/** Fetch one module through the proxy and flatten it into a renderable result. */
export async function kryptoniteLookup(
  proxyUrl: string,
  module: KryptoniteModule,
  q: string,
): Promise<{ result: BreachResult; usage?: KryptoniteUsage }> {
  let base: URL;
  try { base = new URL(proxyUrl); } catch { return { result: { source: "Kryptonite", status: "err", rows: [{ k: "status", v: "invalid proxy URL" }] } }; }
  if (base.protocol !== "https:") {
    return { result: { source: "Kryptonite", status: "err", rows: [{ k: "status", v: "proxy must be https" }] } };
  }
  base.searchParams.set("module", module);
  base.searchParams.set("q", q.trim());

  let res: Response;
  try {
    res = await fetch(base.toString(), { credentials: "omit", redirect: "error", signal: AbortSignal.timeout(14000) });
  } catch {
    return {
      result: {
        source: "Kryptonite",
        status: "err",
        rows: [{ k: "status", v: "proxy unreachable — deploy api/kryptonite.ts and set KRYP_API_KEY" }],
      },
    };
  }

  let body: any = null;
  try { body = await res.json(); } catch { /* non-JSON */ }
  if (res.status === 501) {
    return { result: { source: "Kryptonite", status: "err", rows: [{ k: "status", v: "proxy is up but KRYP_API_KEY is not set on the server" }] } };
  }
  if (!res.ok) {
    const msg = typeof body?.error === "string" ? body.error : `proxy HTTP ${res.status}`;
    return { result: { source: "Kryptonite", status: "err", rows: [{ k: "status", v: msg }] } };
  }

  const payload = body as KryptonitePayload;
  const usage = payload?.usage;
  const records = Array.isArray(payload?.records) ? payload.records : [];
  const rows: BreachRow[] = [
    { k: "module", v: payload.module || module, mono: true },
    { k: "results", v: String(payload.count ?? records.length), mono: true },
    ...(usage?.remaining !== undefined ? [{ k: "quota left", v: `${usage.remaining}${usage.limit ? ` / ${usage.limit}` : ""} today`, mono: true }] : []),
  ];

  if (!payload.found || !records.length) {
    return {
      result: {
        source: "Kryptonite",
        status: "ok",
        rows: [...rows, { k: "records", v: "none returned for this selector" }],
        note: "No record returned is not proof of absence — the index only covers what its sources have published.",
        tags: ["no record"],
      },
      usage,
    };
  }

  const detail = records.length === 1
    ? flatten(records[0])
    : records.slice(0, 3).flatMap((r, i) => flatten(r, `record ${i + 1}`));

  return {
    result: {
      source: "Kryptonite",
      status: "warn",
      rows: [...rows, ...detail],
      note:
        "Records returned through the server-side Kryptonite proxy. Credential, cookie, token and password fields are stripped; " +
        "password/phone/domain modules are not reachable from this app. A record is a candidate match, not a confirmed identity.",
      tags: [`${records.length} record${records.length === 1 ? "" : "s"}`],
    },
    usage,
  };
}
