/**
 * Privacy-preserving password exposure check. Plaintext passwords are never
 * queried; only a locally computed 10-character SHA3-512 prefix is sent.
 */

import { keccak512 } from "js-sha3";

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

const LEGACY_CONFIG_STORE = "seeing_eye_hibp_v1";
try {
  if (typeof localStorage !== "undefined") localStorage.removeItem(LEGACY_CONFIG_STORE);
} catch { /* storage may be disabled */ }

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
