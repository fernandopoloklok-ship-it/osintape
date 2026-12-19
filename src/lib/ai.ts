/**
 * Analysis-tab client: serializes a finished lookup into a compact,
 * metadata-only payload, posts it to /api/ai with the licence session, and
 * returns the AI's plain-text analysis.
 *
 * Credential values are withheld HERE as well as on the server (api/ai.ts
 * re-redacts): the operator's UI shows every record unmasked, but the
 * third-party model never receives secret-shaped values. Flip the redaction
 * rules below (both files) only on explicit direction.
 */

import { loadLicenseToken } from "./license";
import { KRYPTONITE_API_ORIGINS } from "./kryptonite";
import type { ModuleResult } from "./engine";

/** same field-shape rule the server enforces */
const SECRET = /pass(?:word|wd)?|pwd|secret|token|cookie|hash|credential|session|auth|bearer|api[-_ ]?key/i;

const MAX_MODULES = 40;
const MAX_ROWS = 30;
const MAX_GROUPS = 6;
const MAX_GROUP_RECORDS = 2;
const MAX_FIELDS = 10;
const MAX_ACCOUNTS = 12;
const MAX_PROFILES = 4;
const MAX_JSON = 60_000;

const hidden = (label: string, value: string) => (SECRET.test(label) ? "[withheld]" : value);

function clip(value: unknown, max: number): string {
  const text = typeof value === "string" ? value : String(value ?? "");
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

export interface AnalysisInput {
  q: string;
  selector: string;
  results: ModuleResult[];
}

/** Compact, redacted, size-bounded view of the run for the model. */
export function serializeForAnalysis({ q, selector, results }: AnalysisInput): {
  target: string; selector: string; modules: Array<Record<string, unknown>>;
} {
  const modules: Array<Record<string, unknown>> = [];

  for (const mod of results.slice(0, MAX_MODULES)) {
    const entry: Record<string, unknown> = {
      title: mod.title,
      status: mod.status,
      source: mod.source,
    };
    if (mod.tags?.length) entry.tags = mod.tags.slice(0, 6).map((t) => clip(t, 40));
    if (mod.note) entry.note = clip(mod.note, 300);

    if (Array.isArray(mod.rows) && mod.rows.length) {
      entry.rows = mod.rows.slice(0, MAX_ROWS).map((row) => ({
        k: clip((row as any)?.k, 80),
        v: hidden(String((row as any)?.k ?? ""), clip((row as any)?.v, 200)),
      }));
    }

    const evidence = mod.kryptoniteEvidence;
    const groups = Array.isArray(evidence?.groups) ? evidence.groups.slice(0, MAX_GROUPS) : [];
    if (groups.length) {
      entry.groups = groups.map((group) => ({
        name: clip(group?.name, 60),
        count: Number(group?.count ?? 0),
        returned: Array.isArray(group?.records) ? group.records.length : 0,
        records: (Array.isArray(group?.records) ? group.records : [])
          .slice(0, MAX_GROUP_RECORDS)
          .map((record) => ({
            fields: (Array.isArray(record?.fields) ? record.fields : []).slice(0, MAX_FIELDS).map((field) => ({
              label: clip(field?.label, 60),
              value: hidden(String(field?.label ?? ""), clip(field?.value, 200)),
            })),
          })),
      }));
    }

    /* Account-shaped hits: the plain account checks plus the evidence cards. */
    const accounts = [
      ...(Array.isArray(mod.accounts) ? mod.accounts : []),
      ...(Array.isArray(evidence?.accounts) ? evidence.accounts : []),
    ].slice(0, MAX_ACCOUNTS);
    if (accounts.length) {
      entry.accounts = accounts.map((account: any) => ({
        platform: clip(account?.platform, 40),
        name: clip(account?.name ?? "", 80),
      }));
    }

    const profiles = Array.isArray(evidence?.profiles) ? evidence.profiles.slice(0, MAX_PROFILES) : [];
    if (profiles.length) {
      entry.profiles = profiles.map((profile) => ({
        name: clip(profile?.name, 60),
        fields: (Array.isArray(profile?.fields) ? profile.fields : []).slice(0, MAX_FIELDS).map((field) => ({
          label: clip(field?.label, 60),
          value: hidden(String(field?.label ?? ""), clip(field?.value, 200)),
        })),
      }));
    }

    modules.push(entry);
  }

  /* Bound the whole payload: drop the tail (and say so) rather than fail. */
  let json = JSON.stringify(modules);
  while (json.length > MAX_JSON && modules.length > 1) {
    modules.pop();
    json = JSON.stringify(modules);
  }
  if (json.length > MAX_JSON) {
    modules.length = 0;
    modules.push({ title: "results", status: "warn", source: "local", note: "lookup payload omitted — too large to analyze" });
  }

  return { target: q.slice(0, 200), selector: selector.slice(0, 60), modules };
}

/** POST the payload; resolves with the analysis text, rejects with an honest message. */
export async function runAnalysis(input: AnalysisInput): Promise<string> {
  const token = loadLicenseToken();
  if (!token) throw new Error("Sign in with your licence session to run Analysis.");
  const payload = serializeForAnalysis(input);

  let lastNetworkError = "";
  for (const origin of KRYPTONITE_API_ORIGINS) {
    let response: Response;
    try {
      response = await fetch(`${origin}/api/ai`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(payload),
        credentials: "omit",
        redirect: "error",
        signal: AbortSignal.timeout(55_000),
      });
    } catch {
      lastNetworkError = "The analysis service couldn't be reached.";
      continue; // mirror failover — same pattern as the licence session calls
    }

    if (!response.ok) {
      let message = `Analysis failed (${response.status}).`;
      try {
        const parsed = await response.json();
        if (parsed?.error) message = String(parsed.error);
      } catch { /* keep the status message */ }
      if (response.status === 401) message = "Sign in with your licence session to run Analysis.";
      throw new Error(message);
    }

    const parsed = await response.json().catch(() => null);
    const analysis = typeof parsed?.analysis === "string" ? parsed.analysis.trim() : "";
    if (!analysis) throw new Error("The AI returned an empty analysis — try again.");
    return analysis;
  }
  throw new Error(lastNetworkError || "The analysis service couldn't be reached.");
}
