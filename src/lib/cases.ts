import type { LookupRecord } from "./engine";

export interface CaseFile {
  id: string;
  title: string;
  subject: string;
  status: "open" | "closed";
  created: number;
  updated: number;
  details: string;
  notes: string;
  reports: LookupRecord[];
}

const KEY_PREFIX = "intelz_cases_v2:";
function storageKey(accountId: string): string {
  if (!/^[A-Za-z0-9_-]{16,128}$/.test(accountId)) throw new Error("Invalid account scope");
  return `${KEY_PREFIX}${accountId}`;
}

export function loadCases(accountId: string): CaseFile[] {
  try {
    const data = JSON.parse(localStorage.getItem(storageKey(accountId)) || "[]");
    return Array.isArray(data) ? data.filter((c: any) => c && typeof c.id === "string" && typeof c.title === "string" && typeof c.subject === "string" && typeof c.details === "string" && typeof c.notes === "string" && ["open", "closed"].includes(c.status) && Number.isFinite(c.updated) && Number.isFinite(c.created) && Array.isArray(c.reports) && c.reports.every((r: any) => r && typeof r.id === "string" && typeof r.q === "string" && Array.isArray(r.results))) : [];
  } catch { return []; }
}

export function saveCases(accountId: string, cases: CaseFile[]): void {
  localStorage.setItem(storageKey(accountId), JSON.stringify(cases));
}
