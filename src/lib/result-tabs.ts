/**
 * Tabbed-workspace shape + header stats.
 *
 * The results workspace splits into Overview · Profiles · Activity ·
 * Exposure · Analysis (the tab strip lives in AnalysisPanel.tsx), and the
 * target header carries a stat row (linked accounts, sources answered,
 * breach records, stealer logs). Group sectioning is shared with the
 * evidence cards in Results.tsx so a corpus group counts under the same
 * label it renders under. Pure functions — the regression suite
 * unit-tests them without a DOM.
 */

import type { ModuleResult } from "./engine";

export type ResultTab = "profiles" | "activity" | "exposure";

type EvidenceGroup = NonNullable<ModuleResult["kryptoniteEvidence"]>["groups"][number];

/** Stealer bucket wins on credential-bearing fields, then source name. */
export function groupSection(group: EvidenceGroup): "stealer" | "breach" | "social" | "other" {
  const credentialish = group.records.some((record) => record.fields.some(
    (field) => /pass(?:word|wd)?|pwd|combo|credential|cookie|token|hash|secret/i.test(field.label),
  ));
  if (credentialish) return "stealer";
  const name = group.name.toLowerCase();
  if (/stealer|infostealer|redline|raccoon|lumma|vidar|credential/i.test(name)) return "stealer";
  if (/telegram|discord|twitter|x\.com|instagram|tiktok|steam|roblox|twitch|github|facebook|linkedin|social/i.test(name)) return "social";
  if (/\d{4,}|breach|leak|dump|combo|corpus|database|hacking|shopping|gaming|tech/i.test(name)) return "breach";
  return "other";
}

/** Which content tab a module belongs to; null keeps it Overview-only. */
export function tabOf(mod: ModuleResult): ResultTab | null {
  const title = mod.title;
  /* Corpus lookups are exposure data — and "exposure pivots" must not fall
     into Activity just because the title contains "pivot". */
  if (/^ArchiveHunt · /i.test(title) || /exposure|breach|stealer|password/i.test(title)) return "exposure";
  if (/dork|pivot|search links|pattern index/i.test(title)) return "activity";
  /* Account-shaped hits: explicit cards first, then title identity checks
     for modules that returned nothing but still belong to this tab. */
  if (mod.accounts?.length || mod.kryptoniteEvidence?.accounts?.length || mod.kryptoniteEvidence?.profiles?.length) return "profiles";
  if (/profile|identity|connected|social|footprint|discord|github|gitlab|reddit|bluesky|tiktok|roblox|keybase|twitch|youtube|telegram|linktree|soundcloud|steam|gravatar|number intel/i.test(title)) return "profiles";
  return null;
}

export interface ResultStats {
  linked: number;
  answered: number;
  total: number;
  breach: number;
  stealer: number;
}

/** Stat-row counts over a finished (or still running) result set. */
export function resultStats(results: ModuleResult[]): ResultStats {
  const stats: ResultStats = { linked: 0, answered: 0, total: results.length, breach: 0, stealer: 0 };
  for (const mod of results) {
    if (mod.status === "ok" || mod.status === "warn") stats.answered++;
    stats.linked += (mod.accounts?.length ?? 0) + (mod.kryptoniteEvidence?.accounts?.length ?? 0);
    for (const group of mod.kryptoniteEvidence?.groups ?? []) {
      const section = groupSection(group);
      if (section === "breach") stats.breach += group.count;
      else if (section === "stealer") stats.stealer += group.count;
    }
  }
  return stats;
}
