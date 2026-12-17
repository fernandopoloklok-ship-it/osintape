import { ChevronDown, ExternalLink } from "lucide-react";

export function sectionOf(name: string, records: unknown[] = []): "stealer" | "breach" | "social" | "other" {
  const text = name.toLowerCase();
  if (/stealer|infostealer|redline|raccoon|lumma|vidar|credential/i.test(text)
    || records.some((record) => record && typeof record === "object" && Object.keys(record).some((key) => /password|passwd|cookie|token|credential/i.test(key)))) return "stealer";
  if (/telegram|discord|twitter|x\.com|instagram|tiktok|steam|roblox|twitch|github|facebook|linkedin|social/i.test(text)) return "social";
  if (/breach|leak|dump|combo|corpus|database|hacking|shopping|gaming|tech/i.test(text)) return "breach";
  return "other";
}

const PRIVATE_FIELD = /password|passwd|pwd|token|cookie|secret|session|credential|authorization|refresh|email|mail|username|login|account/i;
function partialMask(value: unknown, field: string): string {
  const text = String(value ?? "");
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
function display(value: unknown, showCredentials: boolean, key = ""): string {
  if (value === null || value === undefined || value === "") return "—";
  if (Array.isArray(value)) return value.map((item) => display(item, showCredentials, key)).join(" · ");
  if (typeof value === "object") return Object.entries(value as Record<string, unknown>).map(([nestedKey, nested]) => `${nestedKey}: ${display(nested, showCredentials, nestedKey)}`).join(" · ");
  return !showCredentials && PRIVATE_FIELD.test(key) ? partialMask(value, key) : String(value);
}

function safeLink(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try { const url = new URL(value); return url.protocol === "https:" ? url.href : null; } catch { return null; }
}

export function ExpandableGraphRecord({ record, index, source, showCredentials }: { record: unknown; index: number; source: string; showCredentials: boolean }) {
  const raw = record && typeof record === "object" && !Array.isArray(record) ? record as Record<string, unknown> : { value: record };
  const primary = ["username", "email", "user", "id", "title", "name", "date"].map((key) => raw[key]).find((value) => value !== undefined && value !== null && value !== "");
  const fields = Object.entries(raw).filter(([key, value]) => !["source", "source_name", "redacted", "links"].includes(key) && value !== null && value !== undefined && value !== "");
  const hidden = Array.isArray(raw.redacted) ? raw.redacted.map(String) : [];
  const links = Array.isArray(raw.links) ? raw.links.flatMap((link) => {
    if (!link || typeof link !== "object") return [];
    const item = link as Record<string, unknown>;
    const url = safeLink(item.url);
    return url ? [{ label: String(item.label ?? "Open source"), url }] : [];
  }) : [];
  return (
    <details className="group rounded-xl border border-ink-800 bg-ink-950/70 transition-colors open:border-ink-600">
      <summary className="focusable flex cursor-pointer list-none items-center gap-2.5 px-3 py-2.5 text-[11px] text-ink-200">
        <span className="grid size-6 shrink-0 place-items-center rounded-md border border-ink-800 bg-ink-900 font-mono text-[9px] text-ink-500">{String(index + 1).padStart(2, "0")}</span>
        <span className="min-w-0 flex-1 truncate">{primary === undefined ? `Record ${index + 1}` : display(primary, showCredentials)}</span>
        <span className="max-w-[30%] truncate rounded-full border border-ink-800 px-2 py-0.5 font-mono text-[8px] uppercase tracking-wider text-ink-500">{source}</span>
        <ChevronDown size={13} className="shrink-0 text-ink-500 transition-transform group-open:rotate-180" />
      </summary>
      <div className="border-t border-ink-800 px-3 py-3 group-open:animate-[intelz-enter_250ms_ease-out_both]">
        {hidden.length > 0 && <p className="mb-2 rounded-md border border-amberish/20 bg-amberish/5 px-2 py-1.5 text-[10px] text-amberish">Fields partially masked in this free preview: {hidden.join(", ")}</p>}
        {fields.length ? <dl className="grid grid-cols-[minmax(90px,.35fr)_minmax(0,1fr)] gap-x-3 gap-y-2">
          {fields.map(([key, value]) => <div key={key} className="contents"><dt className="break-words font-mono text-[9px] uppercase tracking-wider text-ink-500">{key.replace(/[_-]+/g, " ")}</dt><dd className="min-w-0 break-words text-[11px] leading-relaxed text-ink-200">{display(value, showCredentials, key)}</dd></div>)}
        </dl> : <p className="text-[10px] text-ink-500">No row details were returned.</p>}
        {!!links.length && <div className="mt-3 flex flex-wrap gap-2 border-t border-ink-800 pt-2">{links.map((link) => <a key={link.url} href={link.url} target="_blank" rel="noreferrer" className="focusable inline-flex items-center gap-1 rounded-md border border-ink-700 px-2 py-1 text-[9px] text-ink-300 hover:text-ink-100">{link.label}<ExternalLink size={9}/></a>)}</div>}
      </div>
    </details>
  );
}
