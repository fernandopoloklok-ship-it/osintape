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
const KEY = "seeing_eye_cases_v1";
export function loadCases(): CaseFile[] {
  try {
    const data = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(data) ? data.filter((c: any) => c && typeof c.id === "string" && typeof c.title === "string" && typeof c.subject === "string" && typeof c.details === "string" && typeof c.notes === "string" && ["open", "closed"].includes(c.status) && Number.isFinite(c.updated) && Number.isFinite(c.created) && Array.isArray(c.reports) && c.reports.every((r: any) => r && typeof r.id === "string" && typeof r.q === "string" && Array.isArray(r.results))) : [];
  } catch { return []; }
}
export function saveCases(cases: CaseFile[]): void {
  localStorage.setItem(KEY, JSON.stringify(cases));
}
