/**
 * breach.ts — shared result shapes for breach/exposure cards.
 *
 * Password exposure checks used to live here against a third-party k-anonymity
 * corpus; they now query the ArchiveHunt proxy only (BreachView's password tab
 * → kryptoniteLookup), so no password-request code remains in this module.
 */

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
