import { useEffect, useMemo, useState } from "react";
import { BarChart3, Bot, ChevronDown, ChevronUp, Database, ExternalLink, KeyRound, Lock, MessageCircle, Radar, RefreshCw, Search, Send, ShieldAlert, ShieldCheck, Skull, UserRound } from "lucide-react";
import type { BreachResult } from "../../lib/breach";
import type { KryptoniteLookupResult } from "../../lib/kryptonite";
import { DEFAULT_OPTS, planModules } from "../../lib/engine";
import { routeTraceQuery, type TraceMode } from "../../lib/trace-routing";
import {
  KRYPTONITE_MODULES, kryptoniteLookup, loadKryptoniteProxy, setKryptoniteCredentials,
} from "../../lib/kryptonite";
import { passwordCheck, passwordPrefix } from "../../lib/breach";
import { useStore } from "../../lib/store";
import { Btn, CopyBtn, Empty, KV, Panel, Tag, inputCls } from "../ui";
import { ViewHead } from "./Shell";
import { cn } from "../../utils/cn";

/* ------------------------------ result card ------------------------------ */

function BreachCard({ r }: { r: BreachResult }) {
  const tone = r.status === "ok" ? "text-signal" : r.status === "warn" ? "text-amberish" : "text-danger";
  return (
    <Panel pad={false} className="anim-card overflow-hidden self-start">
      <div className="flex items-center gap-2 px-4 py-2.5 border-b border-ink-750">
        {r.status === "ok" ? <ShieldCheck size={14} className={tone} /> : <ShieldAlert size={14} className={tone} />}
        <h3 className="font-disp font-semibold text-[13px] flex-1 min-w-0 truncate">{r.source}</h3>
        <span className={cn("font-mono text-[10px] uppercase", tone)}>
          {r.status === "ok" ? "clean" : r.status === "warn" ? "exposed" : "failed"}
        </span>
      </div>
      <div className="p-4">
        {r.rows.map((row, i) => <KV key={i} k={row.k} v={row.v} mono={row.mono} />)}
        {!!r.list?.length && (
          <div className="mt-3 space-y-1.5">
            {r.list.map((item, i) => (
              <div key={i} className="flex gap-2 text-[11.5px] text-ink-200">
                <span className="text-ink-500 font-mono shrink-0">{String(i + 1).padStart(2, "0")}</span>
                <span className="min-w-0 break-words">{item.a}{item.b && <span className="text-ink-400"> — {item.b}</span>}</span>
              </div>
            ))}
          </div>
        )}
        {r.note && <p className="mt-3 text-[11px] leading-relaxed text-ink-400">{r.note}</p>}
        <div className="mt-3 flex flex-wrap items-center gap-3">
          {r.links?.map((l, i) => (
            <a key={i} href={l.url} target="_blank" rel="noreferrer"
              className="focusable text-[11px] text-ink-300 hover:text-ink-100 inline-flex items-center gap-1">
              {l.label}<ExternalLink size={10} />
            </a>
          ))}
          {r.tags?.length ? <span className="ml-auto text-[10px] text-ink-500">{r.tags.join(" · ")}</span> : null}
        </div>
      </div>
    </Panel>
  );
}

/** Visualize the count returned by the existing k-anonymity password check.
 * The password itself never leaves the device; only its hash prefix is sent. */
type LookupGraphItem = { label: string; returned: number; reported?: number; records?: unknown[] };

function GraphDisclosure({ title, summary, children, defaultOpen = false }: { title: string; summary: string; children: React.ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="overflow-hidden rounded-xl border border-ink-700 bg-ink-900/70">
      <button type="button" onClick={() => setOpen((value) => !value)} aria-expanded={open}
        className="focusable flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-ink-800/60">
        <span className="grid size-8 shrink-0 place-items-center rounded-lg border border-signal/20 bg-signal/10 text-signal"><BarChart3 size={15} /></span>
        <span className="min-w-0 flex-1">
          <span className="block text-xs font-semibold text-ink-100">{title}</span>
          <span className="mt-0.5 block truncate text-[10px] text-ink-500">{summary}</span>
        </span>
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-ink-700 px-2.5 py-1.5 font-mono text-[9px] uppercase tracking-wider text-ink-300">
          {open ? "Close graph" : "Open graph"}{open ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
        </span>
      </button>
      {open && <div className="border-t border-ink-800 p-3">{children}</div>}
    </section>
  );
}

function EmailScanStatus({ seconds }: { seconds: number }) {
  return (
    <section className="anim-card relative overflow-hidden rounded-2xl border border-signal/20 bg-gradient-to-br from-signal/[.08] via-ink-900/80 to-ink-950 p-5 sm:p-6" aria-live="polite">
      <div className="pointer-events-none absolute -right-8 -top-10 size-40 rounded-full bg-signal/[.06] blur-3xl" />
      <div className="relative flex items-center gap-4 sm:gap-5">
        <div className="relative grid size-16 shrink-0 place-items-center rounded-full border border-signal/20 bg-ink-950/80 text-signal">
          <span className="absolute inset-0 rounded-full border border-signal/20 animate-ping [animation-duration:2.4s]" />
          <span className="absolute inset-1 rounded-full border border-dashed border-signal/30 animate-[spin_12s_linear_infinite]" />
          <span className="absolute inset-2 rounded-full bg-[conic-gradient(from_0deg,transparent_0deg,rgba(52,211,153,.22)_72deg,transparent_115deg)] animate-[spin_2.2s_linear_infinite]" />
          <Radar size={21} className="relative z-10" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h3 className="text-sm font-semibold text-ink-100">Searching Kryptonite</h3>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-signal/20 bg-signal/10 px-2 py-0.5 font-mono text-[9px] uppercase tracking-wider text-signal"><span className="size-1.5 rounded-full bg-signal animate-pulse" />live</span>
          </div>
          <p className="mt-1 text-xs leading-relaxed text-ink-400">Waiting for the source response. A result or an explicit error will appear here; no reply is not treated as a clean result.</p>
          <div className="mt-3 flex items-center gap-2 font-mono text-[10px] text-ink-500">
            <span className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-ink-800"><span className="absolute inset-y-0 w-1/3 rounded-full bg-gradient-to-r from-transparent via-signal to-transparent animate-[scan-sweep_1.5s_ease-in-out_infinite]" /></span>
            <span className="tabular-nums">{seconds}s</span>
          </div>
        </div>
      </div>
    </section>
  );
}

function LookupCountsGraph({ title, items, emptyLabel, showCredentials }: { title: string; items: LookupGraphItem[]; emptyLabel: string; showCredentials: boolean }) {
  const max = Math.max(1, ...items.map((item) => item.returned));
  const [selected, setSelected] = useState<string | null>(null);
  const active = items.find((item) => item.label === selected);
  return (
    <div aria-label={`${title} lookup counts graph`} className="space-y-2.5">
      {items.length ? items.map((item, index) => (
        <button key={item.label} type="button" onClick={() => setSelected((current) => current === item.label ? null : item.label)}
          aria-expanded={selected === item.label} aria-label={`Open ${item.label} graph rows`}
          style={{ animationDelay: `${Math.min(index, 8) * 70}ms` }}
          className={cn("focusable animate-[intelz-enter_420ms_ease-out_both] grid w-full grid-cols-[minmax(100px,.6fr)_minmax(64px,1fr)_auto] items-center gap-3 rounded-md px-1 py-1 text-left transition-colors hover:bg-ink-800/50", selected === item.label && "bg-signal/[.08] ring-1 ring-signal/20")}>
          <span className="truncate font-mono text-[9px] uppercase tracking-wide text-ink-400" title={item.label}>{item.label}</span>
          <div className="h-2 overflow-hidden rounded-full bg-ink-800">
            <div className="h-full origin-left rounded-full bg-gradient-to-r from-signal/70 to-signal animate-[intelz-bar-grow_750ms_cubic-bezier(.2,.8,.2,1)_both]"
              style={{ width: item.returned ? `${Math.max(3, (item.returned / max) * 100)}%` : "0%", animationDelay: `${Math.min(index, 8) * 90}ms` }} />
          </div>
          <span className="inline-flex min-w-14 items-center justify-end gap-1.5 font-mono text-[10px] tabular-nums text-ink-200">
            {item.returned.toLocaleString()}{item.reported !== undefined && item.reported > item.returned ? ` / ${item.reported.toLocaleString()}` : ""}
            {selected === item.label ? <ChevronUp size={11} /> : <ChevronDown size={11} />}
          </span>
        </button>
      )) : <p className="py-4 text-center text-xs text-ink-500">{emptyLabel}</p>}
      {active && (
        <div className="animate-[intelz-enter_280ms_ease-out_both] space-y-2 rounded-lg border border-ink-800 bg-ink-950/70 p-3">
          <div className="flex items-center justify-between gap-2">
            <h5 className="text-[10px] font-semibold text-ink-200">Rows · {active.label}</h5>
            <span className="font-mono text-[9px] text-ink-500">{active.records?.length ?? 0} returned</span>
          </div>
          {active.records?.length ? active.records.map((record, index) => (
            <ExpandableGraphRecord key={`${active.label}:${index}`} record={record} index={index} source={active.label} showCredentials={showCredentials} />
          )) : <p className="py-2 text-[10px] text-ink-500">This source returned a count only; no row details are available to open.</p>}
        </div>
      )}
      <p className="border-t border-ink-800 pt-2 text-[9px] leading-relaxed text-ink-600">Counts show records returned by the selected sources; a zero or missing bar does not prove an identifier is absent elsewhere. Select a bar to open its returned rows.</p>
    </div>
  );
}

function emailLookupGraphItems(results: BreachResult[], data: KryptoniteLookupResult | null): LookupGraphItem[] {
  const items: LookupGraphItem[] = [];
  const hasKryptoniteDetails = (data?.groups?.length ?? 0) > 0 || (data?.extras?.length ?? 0) > 0;
  for (const result of results) {
    if (hasKryptoniteDetails && /kryptonite/i.test(result.source)) continue;
    let found = false;
    for (const row of result.rows) {
      if (!/^(breaches?|breach count|pastes?|keyless corpus|seen in breaches)$/i.test(row.k.trim())) continue;
      const numeric = row.v.replace(/,/g, "").match(/(?:^|[^\d])(~?\d+)(?=\D|$)/)?.[1];
      if (!numeric) continue;
      const count = Number(numeric.replace("~", ""));
      if (!Number.isFinite(count)) continue;
      const label = /keyless corpus/i.test(row.k) ? `${result.source} breaches` : `${result.source} · ${row.k}`;
      items.push({ label, returned: count, records: result.list ?? [] });
      found = true;
    }
    if (!found) items.push({ label: result.source, returned: 0, records: result.list ?? [] });
  }
  for (const group of data?.groups ?? []) {
    items.push({
      label: `Kryptonite · ${group.name}`,
      returned: group.records.length,
      reported: group.count,
      records: group.records,
    });
  }
  const accountCandidates = (data?.extras ?? []).filter((extra) => /account|platform|social/i.test(extra.name));
  if (accountCandidates.length) items.push({ label: "Kryptonite · Possible Accounts", returned: accountCandidates.length });
  if (!items.length && data) items.push({ label: "Kryptonite · returned records", returned: 0 });
  return items;
}

function PasswordCountGraph({ result }: { result: BreachResult }) {
  const text = result.rows.find((row) => row.k === "seen in breaches")?.v ?? "";
  const match = /([\d,]+)/.exec(text);
  const parsed = match ? Number(match[1].replace(/,/g, "")) : null;
  const count = parsed !== null && Number.isFinite(parsed) ? parsed : null;
  const width = count === null || count === 0 ? 0 : Math.max(2, Math.min(100, (Math.log10(count + 1) / 9) * 100));
  const tone = count === null ? "bg-ink-500" : count > 0 ? "bg-danger" : "bg-signal";
  return (
    <section className="rounded-xl border border-ink-700 bg-ink-950/70 p-4" aria-label="Password corpus frequency graph">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-xs font-semibold text-ink-100">Password corpus frequency</h4>
          <p className="mt-1 text-[10px] text-ink-500">Logarithmic view · k-anonymity hash-prefix check</p>
        </div>
        <span className={cn("font-mono text-sm font-semibold tabular-nums", count === null ? "text-ink-400" : count > 0 ? "text-danger" : "text-signal")}>
          {count === null ? "no count returned" : `${count.toLocaleString()} ${count === 1 ? "match" : "matches"}`}
        </span>
      </div>
      <div className="mt-3 h-2 overflow-hidden rounded-full bg-ink-800" role="img" aria-label={count === null ? "No password corpus count returned" : `${count.toLocaleString()} password corpus matches`}>
        <div className={`h-full rounded-full transition-[width] duration-500 ${tone}`} style={{ width: `${width}%` }} />
      </div>
      <p className="mt-2 text-[10px] leading-relaxed text-ink-500">
        Only the first 10 characters of the locally computed password hash are sent; the plaintext password is not queried against Kryptonite.
      </p>
    </section>
  );
}

/* --------------------------- Kryptonite corpora --------------------------- */

/**
 * Renders one card per corpus plus a card for each module-specific object.
 *
 * Kryptonite mixes breaches, stealer logs, social hits and profile objects in
 * one response. Collapsing that into the single summary card is what made real
 * hits look like "no results" — the summary only had room for one record. Each
 * corpus gets its own card so the operator sees what was actually found.
 */
/**
 * Kinds of corpus, in the order an investigator wants to read them: stolen
 * credentials first, then breach membership, then social/telegram hits.
 */
const SECTION_ORDER = [
  { id: "stealer", title: "Stealer logs", dot: "bg-danger", bar: "bg-danger",
    note: "These rows can contain credentials. Returned values are visible by default; use the checkbox above to conceal them." },
  { id: "breach", title: "Breach records", dot: "bg-amberish", bar: "bg-amberish",
    note: "Source labels and counts are reported by the public indexes." },
  { id: "social", title: "Social & platform hits", dot: "bg-signal", bar: "bg-signal",
    note: "Public profile and platform matches." },
] as const;

const STEALER_NAME = /stealer|infostealer|redline|raccoon|lumma|vidar|meta\s?stealer/i;
const SOCIAL_NAME = /telegram|discord|twitter|x\.com|instagram|tiktok|steam|roblox|twitch|github|facebook|linkedin/i;

type SectionChartItem = { label: string; returned: number; reported: number };

function SectionCountGraph({ title, items, tone }: { title: string; items: SectionChartItem[]; tone: string }) {
  const max = Math.max(1, ...items.map((item) => item.returned));
  return (
    <div className="rounded-xl border border-ink-800 bg-ink-950/70 p-3" role="img" aria-label={`${title} graph`}>
      <div className="mb-2 flex items-center justify-between gap-3">
        <span className="font-mono text-[9px] uppercase tracking-[.16em] text-ink-500">Returned rows by source</span>
        <span className="text-[9px] text-ink-600">bar = returned · label = returned / reported</span>
      </div>
      <div className="space-y-2">
        {items.map((item) => {
          const width = item.returned ? Math.max(3, (item.returned / max) * 100) : 0;
          return (
            <div key={item.label} className="grid grid-cols-[minmax(72px,1fr)_minmax(90px,2fr)_auto] items-center gap-2">
              <span className="truncate text-[10px] text-ink-300" title={item.label}>{item.label}</span>
              <span className="h-1.5 overflow-hidden rounded-full bg-ink-800">
                <span className={`block h-full rounded-full ${tone}`} style={{ width: `${width}%` }} />
              </span>
              <span className="font-mono text-[9px] tabular-nums text-ink-500">{item.returned.toLocaleString()} / {item.reported.toLocaleString()}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function readableValue(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "string" && /^hidden:\d+$/i.test(value.trim())) return `${value.trim()} · placeholder returned by source`;
  if (Array.isArray(value)) return value.map(readableValue).join(" · ");
  if (typeof value === "object") {
    return Object.entries(value as Record<string, unknown>).map(([key, nested]) => `${key}: ${readableValue(nested)}`).join(" · ");
  }
  return String(value);
}

function safeHttpsUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.href : null;
  } catch { return null; }
}

function accountRows(value: unknown): Array<{ key: string; value: unknown }> {
  let parsed = value;
  if (typeof parsed === "string") {
    try { parsed = JSON.parse(parsed); } catch { return [{ key: "details", value: parsed }]; }
  }
  if (Array.isArray(parsed)) return parsed.flatMap((row, index) => {
    if (row && typeof row === "object" && !Array.isArray(row)) {
      const item = row as Record<string, unknown>;
      if ("key" in item || "label" in item) return [{ key: String(item.key ?? item.label ?? `field ${index + 1}`), value: item.value ?? item.val ?? "—" }];
      return Object.entries(item).map(([key, itemValue]) => ({ key, value: itemValue }));
    }
    return [{ key: `detail ${index + 1}`, value: row }];
  });
  if (parsed && typeof parsed === "object") return Object.entries(parsed as Record<string, unknown>).map(([key, itemValue]) => ({ key, value: itemValue }));
  return parsed === undefined || parsed === null ? [] : [{ key: "details", value: parsed }];
}

function PossibleAccountCard({ record, index, showCredentials }: { record: unknown; index: number; showCredentials: boolean }) {
  const item = record && typeof record === "object" ? record as Record<string, unknown> : { value: record };
  const title = String(item.label ?? item.title ?? `Account ${index + 1}`);
  const kind = String(item.title ?? item.label ?? "Possible account");
  const subtitle = typeof item.subtitle === "string" ? item.subtitle : "";
  const profileUrl = safeHttpsUrl(item.profileUrl ?? item.url);
  const avatarUrl = safeHttpsUrl(item.avatarUrl);
  const rows = accountRows(item.rows).map((row) => ({
    ...row,
    value: !showCredentials && SENSITIVE_FIELD.test(row.key) ? "[hidden by choice]" : credentialSafe(row.value, showCredentials),
  }));
  const known = new Set(["title", "label", "subtitle", "rows", "profileUrl", "url", "avatarUrl"]);
  const otherFields = Object.entries(item)
    .filter(([key]) => !known.has(key))
    .map(([key, value]) => [key, !showCredentials && SENSITIVE_FIELD.test(key) ? "[hidden by choice]" : credentialSafe(value, showCredentials)] as [string, unknown]);
  return (
    <article className="min-w-0 rounded-xl border border-ink-700 bg-gradient-to-br from-ink-850 to-ink-950 p-3.5 shadow-[0_8px_24px_rgba(0,0,0,.18)]">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-ink-700 bg-ink-900 text-ink-200"><UserRound size={17} /></span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h5 className="truncate text-sm font-semibold text-ink-100">{title}</h5>
            <span className="rounded-md border border-ink-700 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wider text-ink-400">{kind}</span>
          </div>
          {subtitle && <p className="mt-1 break-all font-mono text-[11px] text-ink-300">{subtitle}</p>}
        </div>
      </div>
      {(profileUrl || avatarUrl) && (
        <div className="mt-3 flex flex-wrap gap-2">
          {profileUrl && <a href={profileUrl} target="_blank" rel="noreferrer" className="focusable inline-flex items-center gap-1.5 rounded-lg border border-ink-700 px-2.5 py-1.5 text-[10px] text-ink-300 transition-colors hover:border-ink-500 hover:text-white">Open profile <ExternalLink size={10} /></a>}
          {avatarUrl && <a href={avatarUrl} target="_blank" rel="noreferrer" className="focusable inline-flex items-center gap-1.5 rounded-lg border border-ink-700 px-2.5 py-1.5 text-[10px] text-ink-500 hover:text-ink-200">Avatar source <ExternalLink size={10} /></a>}
        </div>
      )}
      {(rows.length > 0 || otherFields.length > 0) && (
        <dl className="mt-3 grid grid-cols-[minmax(84px,.38fr)_minmax(0,1fr)] gap-x-3 gap-y-1.5 border-t border-ink-800 pt-3">
          {[...rows, ...otherFields.map(([key, value]) => ({ key, value }))].map(({ key, value }, rowIndex) => (
            <div key={`${key}:${rowIndex}`} className="contents">
              <dt className="text-[9px] font-mono uppercase tracking-wider text-ink-500">{key}</dt>
              <dd className="min-w-0 break-words text-[11px] leading-relaxed text-ink-200">{readableValue(value)}</dd>
            </div>
          ))}
        </dl>
      )}
    </article>
  );
}

/** Which section a corpus belongs to. A withheld credential wins over the name. */
function sectionOf(name: string, records?: unknown[]): "stealer" | "breach" | "social" | "other" {
  const hasCred = Array.isArray(records)
    && records.some((r) => Array.isArray((r as { redacted?: unknown[] })?.redacted) && (r as { redacted?: unknown[] }).redacted!.length);
  if (STEALER_NAME.test(name) || hasCred) return "stealer";
  if (SOCIAL_NAME.test(name)) return "social";
  if (/\d{4,}|breach|leak|dump|combo|marketing|hacking|shopping|gaming|tech/i.test(name)) return "breach";
  return "other";
}

/**
 * Tell the operator, per corpus, whether the rows on screen actually carry a
 * credential and — if the proxy withheld it — how to get it. "Doesn't show all
 * the credentials" was often this: rows were present but had `redacted`, and
 * nothing on the card said the toggle would change that.
 */
function updateCredsHint(rows: unknown[], open: boolean, showCredentials: boolean): string {
  const redacted = rows.filter(
    (r) => Array.isArray((r as { redacted?: unknown[] })?.redacted) && (r as { redacted?: unknown[] }).redacted!.length,
  ).length;
  if (!redacted) return showCredentials ? (open ? "" : "credentials included") : "";
  return showCredentials
    ? `${redacted} row${redacted === 1 ? "" : "s"} carry a credential`
    : `${redacted} credential${redacted === 1 ? "" : "s"} withheld — enable “show credentials”`;
}

const SENSITIVE_FIELD = /password|passwd|pwd|token|cookie|secret|session|credential|authorization|refresh/i;
function credentialSafe(value: unknown, show: boolean): unknown {
  if (show || value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) return value.map((item) => credentialSafe(item, show));
  return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([key, nested]) => [
    key, SENSITIVE_FIELD.test(key) ? "[hidden]" : credentialSafe(nested, show),
  ]));
}
function sensitiveFieldCount(value: unknown): number {
  if (Array.isArray(value)) return value.reduce((count, item) => count + sensitiveFieldCount(item), 0);
  if (!value || typeof value !== "object") return 0;
  return Object.entries(value as Record<string, unknown>).reduce((count, [key, nested]) =>
    count + (SENSITIVE_FIELD.test(key) ? 1 : sensitiveFieldCount(nested)), 0);
}

function ExpandableGraphRecord({ record, index, source, showCredentials }: { record: unknown; index: number; source: string; showCredentials: boolean }) {
  const raw = record && typeof record === "object" && !Array.isArray(record)
    ? record as Record<string, unknown>
    : { value: record };
  const primary = ["username", "email", "user", "id", "title", "name", "date"]
    .map((key) => raw[key]).find((value) => value !== undefined && value !== null && value !== "");
  const safe = credentialSafe(raw, showCredentials) as Record<string, unknown>;
  const fields = Object.entries(safe).filter(([key, value]) =>
    !["source", "source_name", "redacted", "links"].includes(key) && value !== null && value !== undefined && value !== "");
  const redacted = Array.isArray(raw.redacted) ? raw.redacted.map(String) : [];
  const links = Array.isArray(raw.links) ? raw.links.flatMap((link) => {
    if (!link || typeof link !== "object") return [];
    const item = link as Record<string, unknown>;
    const url = safeHttpsUrl(item.url);
    return url ? [{ label: String(item.label ?? "Open source"), url }] : [];
  }) : [];
  return (
    <details className="group rounded-lg border border-ink-800 bg-ink-950/70">
      <summary className="focusable flex cursor-pointer list-none items-center gap-2 px-3 py-2.5 text-[11px] text-ink-200">
        <span className="rounded bg-ink-800 px-1.5 py-0.5 font-mono text-[9px] text-ink-400">#{index + 1}</span>
        <span className="min-w-0 flex-1 truncate">{primary === undefined ? `Record ${index + 1}` : readableValue(primary)}</span>
        <span className="text-[9px] text-ink-500">{source}</span>
        <ChevronDown size={13} className="shrink-0 text-ink-500 transition-transform group-open:rotate-180" />
      </summary>
      <div className="border-t border-ink-800 px-3 py-3">
        {redacted.length > 0 && <p className="mb-2 rounded-md border border-amberish/20 bg-amberish/5 px-2 py-1.5 text-[10px] text-amberish">Source marked these fields as withheld: {redacted.join(", ")}</p>}
        {fields.length ? (
          <dl className="grid grid-cols-[minmax(90px,.35fr)_minmax(0,1fr)] gap-x-3 gap-y-1.5">
            {fields.map(([key, value]) => (
              <div key={key} className="contents">
                <dt className="break-words font-mono text-[9px] uppercase tracking-wider text-ink-500">{key.replace(/[_-]+/g, " ")}</dt>
                <dd className="min-w-0 break-words text-[11px] leading-relaxed text-ink-200">{readableValue(value)}</dd>
              </div>
            ))}
          </dl>
        ) : <p className="text-[10px] text-ink-500">No row details were returned.</p>}
        {!!links.length && (
          <div className="mt-3 flex flex-wrap gap-2 border-t border-ink-800 pt-2">
            {links.map((link, linkIndex) => <a key={`${link.url}:${linkIndex}`} href={link.url} target="_blank" rel="noreferrer" className="focusable rounded-md border border-ink-700 px-2 py-1 text-[9px] text-ink-300 hover:text-white">{link.label} <ExternalLink size={9} className="inline" /></a>)}
          </div>
        )}
      </div>
    </details>
  );
}

function CorporaCards({ data, onPivot, showCredentials }: {
  data: KryptoniteLookupResult; onPivot?: (email: string) => void; showCredentials: boolean;
}) {
  const groups = data.groups ?? [];
  const extras = data.extras ?? [];
  const stats = data.stats;
  // Which corpora the operator has opened all the way up.
  // The operator asked for complete results, so every corpus and extra starts
  // expanded. Explicit false entries are only written when the operator
  // chooses "show fewer rows"; newly arriving groups remain expanded too.
  const [openCorpora, setOpenCorpora] = useState<Record<string, boolean>>({});
  useEffect(() => { setOpenCorpora({}); }, [data]);

  const card = (
    title: string,
    tone: string,
    body: React.ReactNode,
    count?: number,
    footer?: React.ReactNode,
  ) => (
    <Panel pad={false} className="anim-card overflow-hidden self-start">
      <div className="flex items-center gap-2 px-4 py-2.5 border-b border-ink-750">
        <Database size={13} className={tone} />
        <h3 className="font-disp font-semibold text-[12.5px] flex-1 min-w-0 truncate">{title}</h3>
        {count !== undefined && <span className="font-mono text-[10px] text-ink-500">{count}</span>}
      </div>
        <div className="space-y-3 p-4">{body}</div>
      {footer && <div className="border-t border-ink-750 px-4 py-2">{footer}</div>}
    </Panel>
  );

  /**
   * A corpus card shows the first ROWS_PER_CARD rows and then offers the rest.
   *
   * It used to hard-cap at 8 and silently drop the remainder, which is exactly
   * "doesn't show all the credentials": a 250-row stealer corpus rendered 8
   * rows and the other 242 existed only in the JSON. Expanding keeps every row
   * reachable while a wall of thousands still opens compact.
   */
  const ROWS_PER_CARD = 25;

  /** Render a record as key/value lines, capped so one huge row cannot flood. */
  const recordRows = (rec: unknown, i: number, fallbackSource?: string) => {
    if (!rec || typeof rec !== "object") {
      return <div key={i} className="rounded-lg border border-ink-800 bg-ink-950/60 p-3 font-mono text-[11px] text-ink-200 break-words">{String(rec)}</div>;
    }
    const obj = rec as Record<string, unknown>;
    const sourceValue = obj.source_name ?? obj.source;
    const sourceName = typeof sourceValue === "string" ? sourceValue
      : sourceValue && typeof sourceValue === "object" && typeof (sourceValue as { name?: unknown }).name === "string"
        ? String((sourceValue as { name: string }).name)
        : fallbackSource ?? "";
    // Every field the API returned, not a truncated sample: "not complete" meant
    // the card showed the first few keys and dropped the rest on the floor.
    const safeRow = credentialSafe(obj, showCredentials) as Record<string, unknown>;
    const entries = Object.entries(safeRow)
      .filter(([k]) => k !== "source" && k !== "source_name" && k !== "redacted")
      .filter(([, v]) => v !== null && v !== undefined && v !== "");
    const redacted = Array.isArray(obj.redacted) ? (obj.redacted as unknown[]).map(String) : [];
    const hiddenFields = sensitiveFieldCount(obj);
    const full = JSON.stringify(safeRow);
    // A stealer row almost always carries an email. Being able to jump that
    // address straight into the breach checker is the difference between
    // "here is a credential" and "here is what else that account touched".
    const rawEmail = obj.email ?? obj.mail ?? obj.username;
    const pivotEmail = typeof rawEmail === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(rawEmail)
      ? rawEmail.toLowerCase() : "";
    return (
      <div key={i} className="border-t border-ink-800 pt-2 first:border-0 first:pt-0">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <span className="rounded-md bg-ink-800 px-1.5 py-1 font-mono text-[9px] text-ink-400">#{i + 1}</span>
          {sourceName && <span className="inline-flex min-w-0 items-center gap-1.5 rounded-md border border-ink-700 bg-ink-900 px-2 py-1 text-[9px] text-ink-300"><Database size={10} className="shrink-0 text-ink-500" /><span className="text-ink-500">Source</span><span className="truncate" title={sourceName}>{sourceName}</span></span>}
          <div className="ml-auto flex items-center gap-2">
            {pivotEmail && (
              <button
                onClick={() => onPivot?.(pivotEmail)}
                title={`Run a full email exposure check on ${pivotEmail}`}
                className="focusable font-mono text-[9px] text-ink-500 hover:text-ink-200 cursor-pointer"
              >pivot → email</button>
            )}
            <button
              onClick={() => { void navigator.clipboard?.writeText(full); }}
              title="Copy the complete row as JSON"
              className="focusable font-mono text-[9px] text-ink-500 hover:text-ink-200 cursor-pointer"
            >copy full row</button>
          </div>
        </div>
        {(redacted.length > 0 || (!showCredentials && hiddenFields > 0)) && (
          <div className="mb-1 inline-flex items-center gap-1.5 rounded-lg border border-danger/30 bg-danger/10 px-2 py-1 text-xs text-danger">
            <Lock size={11} />
            {redacted.length > 0
              ? `Credential fields withheld by source · ${redacted.join(", ")}`
              : `${hiddenFields} credential field${hiddenFields === 1 ? "" : "s"} hidden`}
          </div>
        )}
        <dl className="grid grid-cols-[minmax(78px,.35fr)_minmax(0,1fr)] gap-x-3 gap-y-1 rounded-lg border border-ink-800 bg-ink-950/70 p-3">
          {entries.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="break-words font-mono text-[9px] uppercase tracking-wider text-ink-500">{k.replace(/[_-]+/g, " ")}</dt>
              <dd className="min-w-0 break-words text-[11px] leading-relaxed text-ink-200">
                {SENSITIVE_FIELD.test(k) && !showCredentials ? <span className="text-ink-600">[concealed by choice]</span> : readableValue(v)}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    );
  };

  const accountExtras = extras.filter((extra) => /^(cards|accounts|profiles|possible accounts)$/i.test(extra.name) && Array.isArray(extra.value));
  const regularExtras = extras.filter((extra) => !accountExtras.includes(extra));
  const possibleAccounts = accountExtras.flatMap((extra) => (extra.value as unknown[]).filter((item) => !!item && typeof item === "object"));
  const accountCounts = new Map<string, number>();
  for (const account of possibleAccounts) {
    const item = account as Record<string, unknown>;
    const platform = String(item.label ?? item.title ?? "Other");
    accountCounts.set(platform, (accountCounts.get(platform) ?? 0) + 1);
  }
  const accountGraph: SectionChartItem[] = [...accountCounts].map(([label, count]) => ({ label, returned: count, reported: count }));
  const otherGroups = groups.filter((group) => sectionOf(group.name, group.records) === "other")
    .sort((a, b) => (b.count ?? b.records.length) - (a.count ?? a.records.length) || a.name.localeCompare(b.name));

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
      {!!stats && (
        <Panel className="md:col-span-2">
          <div className="flex flex-wrap gap-2.5">
            <span className="rounded-lg bg-ink-800 px-3 py-2 text-xs text-ink-300">Reported rows <b className="ml-1.5 text-ink-100">{stats.breaches.toLocaleString()}</b></span>
            <span className="rounded-lg bg-ink-800 px-3 py-2 text-xs text-ink-300">Sources <b className="ml-1.5 text-ink-100">{groups.length}</b></span>
            {!!stats.stealer && <span className="rounded-lg bg-danger/10 px-3 py-2 text-xs text-danger">Credential-source rows <b className="ml-1">{stats.stealer.toLocaleString()}</b></span>}
            {!!stats.credentialRows && <span className="rounded-lg bg-danger/10 px-3 py-2 text-xs text-danger">Rows with credentials <b className="ml-1">{stats.credentialRows.toLocaleString()}</b> · {showCredentials ? "shown" : "hidden"}</span>}
            {!!stats.social && <span className="rounded-lg bg-signal/10 px-3 py-2 text-xs text-signal">Social rows <b className="ml-1">{stats.social.toLocaleString()}</b></span>}
            {!!stats.platforms && <span className="rounded-lg bg-ink-800 px-3 py-2 text-xs text-ink-300">Profile sections <b className="ml-1.5 text-ink-100">{stats.platforms}</b></span>}
          </div>
        </Panel>
      )}
      {!!data.partialErrors?.length && (
        <div className="md:col-span-2 border border-amberish/40 bg-amberish/5 px-3 py-2 font-mono text-[10.5px] text-amberish">
          Partial social lookup — {data.partialErrors.map((e) => `${e.module ?? "branch"} HTTP ${e.status ?? "error"}`).join(", ")} failed. Results below are incomplete; retry later.
        </div>
      )}
      {/*
        Sections, not one flat grid. A single email lookup can return a dozen
        corpora across stealer logs, breaches and social hits; listing them
        interleaved made the panel unreadable and buried the credential hits.
        Each kind gets a heading, and the corpora under it are ordered by size.
      */}
      {SECTION_ORDER.map((section) => {
        const inSection = groups.filter((g) => sectionOf(g.name, g.records) === section.id)
          .sort((a, b) => (b.count ?? b.records.length) - (a.count ?? a.records.length) || b.records.length - a.records.length || a.name.localeCompare(b.name));
        if (!inSection.length) return null;
        const records = inSection.reduce((n, g) => n + g.records.length, 0);
        return (
          <div key={section.id} className="space-y-2">
            <div className="flex items-center gap-2 pt-1">
              <span className={cn("h-1.5 w-1.5 rounded-full", section.dot)} />
              <h4 className="font-disp font-semibold text-[12px] text-ink-100">{section.title}</h4>
              <span className="font-mono text-[10px] text-ink-500">
                {inSection.length} {inSection.length === 1 ? "source" : "sources"} · {records.toLocaleString()} returned
              </span>
              <span className="flex-1 h-px bg-ink-800" />
            </div>
            {section.note && <p className="font-mono text-[9.5px] text-ink-600">{section.note}</p>}
            <SectionCountGraph
              title={section.title}
              items={inSection.map((group) => ({ label: group.name, returned: group.records.length, reported: group.count ?? group.records.length }))}
              tone={section.bar}
            />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {inSection.map((g) => {
                const key = `${section.id}:${g.name}`;
                const open = openCorpora[key] !== false;
                const shown = open ? g.records : g.records.slice(0, ROWS_PER_CARD);
                const hidden = g.records.length - shown.length;
                const tone = section.id === "stealer" ? "text-danger" : section.id === "breach" ? "text-amberish" : "text-signal";
                const discrepancy = (g.count ?? g.records.length) - g.records.length;
                const footer = hidden > 0 || open || !!g.truncated ? (
                  <div className="flex items-center gap-2 flex-wrap">
                    {hidden > 0 || open ? (
                      <button
                        onClick={() => setOpenCorpora((o) => ({ ...o, [key]: !open }))}
                        className="focusable font-mono text-[10px] text-ink-400 hover:text-ink-100 cursor-pointer"
                      >
                        {open
                          ? "show fewer rows"
                          : `show all ${g.records.length} rows${hidden > 0 ? ` (+${hidden} more)` : ""}`}
                      </button>
                    ) : null}
                    <span className="font-mono text-[9.5px] text-ink-600 ml-auto">
                      {updateCredsHint(shown, open, showCredentials)}
                    </span>
                    {!!g.truncated && (
                      <span className="font-mono text-[9.5px] text-amberish">
                        {`${g.truncated.toLocaleString()} row${g.truncated === 1 ? "" : "s"} not included in this response (transport limit)`}
                      </span>
                    )}
                  </div>
                ) : undefined;

                return card(
                  g.name,
                  tone,
                  shown.map((record, index) => recordRows(record, index, g.name)),
                  g.records.length,
                  discrepancy > 0 || footer ? (
                    <>
                      {discrepancy > 0 && (
                        <p className="mb-2 font-mono text-[9.5px] text-amberish">
                          {discrepancy.toLocaleString()} additional row{discrepancy === 1 ? " was" : "s were"} counted by the response, but no row details were included; their credential details are unavailable here.
                        </p>
                      )}
                      {footer}
                    </>
                  ) : undefined,
                );
              })}
            </div>
          </div>
        );
      })}
      {otherGroups.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center gap-2 pt-1">
            <span className="h-1.5 w-1.5 rounded-full bg-ink-500" />
            <h4 className="font-disp font-semibold text-[12px] text-ink-100">Other sources</h4>
            <span className="font-mono text-[10px] text-ink-500">{otherGroups.length} sources</span>
            <span className="flex-1 h-px bg-ink-800" />
          </div>
          <SectionCountGraph
            title="Other sources"
            items={otherGroups.map((group) => ({ label: group.name, returned: group.records.length, reported: group.count ?? group.records.length }))}
            tone="bg-ink-400"
          />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {otherGroups.map((g) => {
              const key = `other:${g.name}`;
              const open = openCorpora[key] !== false;
              const shown = open ? g.records : g.records.slice(0, ROWS_PER_CARD);
              const hidden = g.records.length - shown.length;
              return card(
                g.name, "text-ink-300", shown.map((record, index) => recordRows(record, index, g.name)), g.records.length,
                (g.count ?? g.records.length) > g.records.length || hidden > 0 || open ? (
                  <>
                    {(g.count ?? g.records.length) > g.records.length && (
                      <p className="mb-2 text-xs text-amberish">
                        {((g.count ?? g.records.length) - g.records.length).toLocaleString()} additional rows were counted but not included in the returned details.
                      </p>
                    )}
                    {(hidden > 0 || open) && (
                      <button
                        onClick={() => setOpenCorpora((o) => ({ ...o, [key]: !open }))}
                        className="focusable text-xs text-ink-400 hover:text-ink-100 cursor-pointer"
                      >
                        {open ? "Show fewer rows" : `Show all ${g.records.length} returned rows (+${hidden} more)`}
                      </button>
                    )}
                  </>
                ) : undefined,
              );
            })}
          </div>
        </div>
      )}
      {possibleAccounts.length > 0 && (
        <section className="md:col-span-2 space-y-3" aria-labelledby="possible-accounts-heading">
          <div className="flex flex-wrap items-center gap-2 border-b border-ink-800 pb-2">
            <span className="grid size-7 place-items-center rounded-lg border border-ink-700 bg-ink-900 text-ink-300"><UserRound size={14} /></span>
            <h4 id="possible-accounts-heading" className="font-disp text-sm font-semibold text-ink-100">Possible Accounts</h4>
            <span className="rounded-md border border-ink-700 px-2 py-0.5 font-mono text-[9px] text-ink-400">{possibleAccounts.length} candidates</span>
            <span className="ml-auto text-[10px] text-ink-500">Candidate links only · verify each profile independently</span>
          </div>
          <SectionCountGraph title="Possible Accounts" items={accountGraph} tone="bg-signal" />
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {possibleAccounts.map((account, index) => <PossibleAccountCard key={index} record={account} index={index} showCredentials={showCredentials} />)}
          </div>
        </section>
      )}
      {regularExtras.map((e) => {
        const key = `extra:${e.name}`;
        const open = openCorpora[key] !== false;
        const expandable = Array.isArray(e.value) || (e.value && typeof e.value === "object");
        const list = Array.isArray(e.value) ? (e.value as unknown[]) : null;
        const entries = !list && e.value && typeof e.value === "object"
          ? Object.entries(e.value as Record<string, unknown>)
          : null;
        const shownList = list ? (open ? list : list.slice(0, ROWS_PER_CARD)) : null;
        const safeEntries = entries?.map(([key, value]) => [
          key, !showCredentials && SENSITIVE_FIELD.test(key) ? "[hidden]" : credentialSafe(value, showCredentials),
        ] as [string, unknown]);
        const shownEntries = safeEntries ? (open ? safeEntries : safeEntries.slice(0, ROWS_PER_CARD)) : null;
        const total = list ? list.length : entries ? entries.length : 0;
        return card(
          e.name,
          "text-ink-300",
          <div className="space-y-2">
            {shownList
              ? shownList.map((record, index) => recordRows(record, index, e.name))
              : shownEntries
                ? <dl className="grid grid-cols-[minmax(78px,.35fr)_minmax(0,1fr)] gap-x-3 gap-y-1 rounded-lg border border-ink-800 bg-ink-950/70 p-3">
                    {shownEntries.map(([k, v]) => (
                      <div key={k} className="contents">
                        <dt className="break-words font-mono text-[9px] uppercase tracking-wider text-ink-500">{k.replace(/[_-]+/g, " ")}</dt>
                        <dd className="min-w-0 break-words text-[11px] leading-relaxed text-ink-200">{readableValue(v)}</dd>
                      </div>
                    ))}
                  </dl>
                : <div className="rounded-lg border border-ink-800 bg-ink-950/70 p-3 text-[11px] text-ink-200 break-words">{readableValue(e.value)}</div>}
          </div>,
          Array.isArray(e.value) ? e.value.length : undefined,
          expandable && total > ROWS_PER_CARD ? (
            <button
              onClick={() => setOpenCorpora((o) => ({ ...o, [key]: !open }))}
              className="focusable font-mono text-[10px] text-ink-400 hover:text-ink-100 cursor-pointer"
            >
              {open ? "show fewer" : `show all ${total} fields (+${total - ROWS_PER_CARD} more)`}
            </button>
          ) : undefined,
        );
      })}
    </div>
  );
}

/* ------------------------------ tracer graph ------------------------------ */

function LiveTraceGraph({ data, target, busy, showCredentials }: { data: KryptoniteLookupResult | null; target: string; busy: boolean; showCredentials: boolean }) {
  const [selectedSource, setSelectedSource] = useState<string | null>(null);
  const [visibleRows, setVisibleRows] = useState(100);
  const baseSources = data?.groups ?? [];
  const extraSources = (data?.extras ?? [])
    .filter((extra) => !baseSources.some((group) => group.name === extra.name))
    .map((extra) => ({
      name: extra.name,
      records: Array.isArray(extra.value) ? extra.value : [extra.value],
      count: Array.isArray(extra.value) ? extra.value.length : 1,
    }));
  const sources = [...baseSources, ...extraSources].sort((a, b) =>
    b.records.length - a.records.length || (b.count ?? 0) - (a.count ?? 0) || a.name.localeCompare(b.name),
  );
  const activeSource = sources.find((source) => source.name === selectedSource) ?? null;
  const rowHeight = 54;
  const height = Math.max(180, 72 + sources.length * rowHeight);
  const rootY = sources.length ? 36 + ((sources.length - 1) * rowHeight) / 2 : height / 2;
  const totalRows = sources.reduce((n, source) => n + source.records.length, 0);

  return (
    <section className="rounded-2xl border border-ink-750 bg-gradient-to-br from-ink-900 to-ink-950 overflow-hidden">
      <header className="flex flex-wrap items-center gap-3 px-4 py-3 border-b border-ink-800">
        <div className="grid size-8 place-items-center rounded-xl bg-signal/10 text-signal"><MessageCircle size={16} /></div>
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold text-ink-100">Live trace</h3>
          <p className="text-xs text-ink-500">Sources ranked by returned records · largest first</p>
        </div>
        <span className="inline-flex items-center gap-2 rounded-full border border-ink-700 px-2.5 py-1 text-xs text-ink-300">
          <span className={cn("size-1.5 rounded-full", busy ? "bg-signal animate-pulse" : sources.length ? "bg-signal" : "bg-ink-500")} />
          {busy ? "Searching" : sources.length ? `${totalRows} returned` : "Ready"}
        </span>
      </header>
      {sources.length ? (
        <div className="max-h-[420px] overflow-auto p-3">
          <svg viewBox={`0 0 760 ${height}`} role="group" aria-label={`Interactive trace graph for ${target}, sorted by returned record count`} className="w-full min-w-[640px]">
            <defs>
              <linearGradient id="trace-line" x1="0" x2="1">
                <stop offset="0" stopColor="#64748b" stopOpacity=".55" />
                <stop offset="1" stopColor="#34d399" stopOpacity=".8" />
              </linearGradient>
            </defs>
            {sources.map((source, index) => {
              const y = 36 + index * rowHeight;
              const returned = source.records.length;
              const reported = source.count ?? returned;
              const section = sectionOf(source.name, source.records);
              const color = section === "stealer" ? "#fb7185" : section === "breach" ? "#fbbf24" : section === "social" ? "#34d399" : "#94a3b8";
              const selected = selectedSource === source.name;
              const openSource = () => { setSelectedSource(selected ? null : source.name); setVisibleRows(100); };
              return <g key={`${source.name}:${index}`} role="button" tabIndex={0} aria-label={`Open ${source.name}: ${returned} returned rows`} aria-pressed={selected}
                className="cursor-pointer outline-none" onClick={openSource}
                onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); openSource(); } }}>
                <path d={`M 154 ${rootY} C 230 ${rootY}, 230 ${y}, 294 ${y}`} fill="none" stroke="url(#trace-line)" strokeWidth={selected ? 3 : 1.5} />
                <path d={`M 314 ${y} C 395 ${y}, 395 ${y}, 478 ${y}`} fill="none" stroke={color} strokeOpacity={selected ? 1 : .55} strokeWidth={selected ? 3 : 1.5} />
                <circle cx="300" cy={y} r={selected ? 9 : 7} fill="#0f172a" stroke={color} strokeWidth={selected ? 3 : 2} />
                <circle cx="484" cy={y} r={selected ? 9 : 7} fill={color} fillOpacity=".9" />
                <text x="324" y={y - 3} fill="#e2e8f0" fontSize="12" fontWeight="600">{source.name.length > 26 ? `${source.name.slice(0, 24)}…` : source.name}</text>
                <text x="324" y={y + 13} fill="#94a3b8" fontSize="10">{section === "other" ? "Public source" : section === "stealer" ? "Credential corpus" : section === "breach" ? "Breach corpus" : "Social source"} · select to open rows</text>
                <text x="504" y={y + 4} fill="#e2e8f0" fontSize="12" fontWeight="600">{returned.toLocaleString()} returned</text>
                {reported > returned ? <text x="620" y={y + 4} fill="#fbbf24" fontSize="10">of {reported.toLocaleString()} reported</text> : null}
              </g>;
            })}
            <circle cx="132" cy={rootY} r="20" fill="#0f172a" stroke="#e2e8f0" strokeOpacity=".5" />
            <text x="132" y={rootY + 4} textAnchor="middle" fill="#e2e8f0" fontSize="10" fontWeight="700">Q</text>
            <text x="12" y={rootY + 40} fill="#94a3b8" fontSize="10">{target.length > 20 ? `${target.slice(0, 18)}…` : target}</text>
          </svg>
          {activeSource && (
            <div className="mt-3 space-y-2 rounded-xl border border-ink-700 bg-ink-950/70 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="text-xs font-semibold text-ink-100">{activeSource.name}</h4>
                  <p className="mt-0.5 text-[10px] text-ink-500">{activeSource.records.length.toLocaleString()} returned rows · click a row to expand its fields</p>
                </div>
                <button type="button" onClick={() => setSelectedSource(null)} className="focusable rounded-md border border-ink-700 px-2 py-1 text-[9px] text-ink-400 hover:text-ink-100">Close rows</button>
              </div>
              {activeSource.records.length ? (
                <div className="max-h-[420px] space-y-1.5 overflow-auto pr-1">
                  {activeSource.records.slice(0, visibleRows).map((record, index) => (
                    <ExpandableGraphRecord key={`${activeSource.name}:${index}`} record={record} index={index} source={activeSource.name} showCredentials={showCredentials} />
                  ))}
                  {visibleRows < activeSource.records.length && (
                    <button type="button" onClick={() => setVisibleRows((count) => Math.min(activeSource.records.length, count + 100))}
                      className="focusable mt-1 w-full rounded-lg border border-ink-700 py-2 text-[10px] text-ink-400 hover:text-ink-100">
                      Load next {Math.min(100, activeSource.records.length - visibleRows)} rows
                    </button>
                  )}
                </div>
              ) : <p className="text-[10px] text-ink-500">This source returned a count but no row details.</p>}
            </div>
          )}
        </div>
      ) : data ? (
        <div className="space-y-3 px-4 py-5">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              ["Breach rows", data.stats?.breaches ?? 0],
              ["Stealer rows", data.stats?.stealer ?? 0],
              ["Social rows", data.stats?.social ?? 0],
              ["Possible accounts", (data.extras ?? []).filter((extra) => /account|platform|social/i.test(extra.name)).length],
            ].map(([label, value]) => (
              <div key={String(label)} className="rounded-lg border border-ink-800 bg-ink-950/70 p-2.5">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-[9px] uppercase tracking-wide text-ink-500">{label}</span>
                  <b className="font-mono text-xs tabular-nums text-ink-200">{Number(value).toLocaleString()}</b>
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-ink-800" role="img" aria-label={`${label}: ${value}`}>
                  <div className="h-full rounded-full bg-signal" style={{ width: Number(value) ? `${Math.max(3, Math.min(100, (Math.log10(Number(value) + 1) / 6) * 100))}%` : "0%" }} />
                </div>
              </div>
            ))}
          </div>
          <p className="text-xs text-ink-500">No source rows were returned for this lookup. The chart shows zero returned results, not proof that no records exist elsewhere.</p>
        </div>
      ) : (
        <div className="flex items-center gap-3 px-5 py-8 text-sm text-ink-400">
          <span className={cn("size-2 rounded-full", busy ? "bg-signal animate-pulse" : "bg-ink-600")} />
          {busy ? "Waiting for the first source response…" : "Run a trace to map returned sources here."}
        </div>
      )}
      <p className="px-4 py-2.5 border-t border-ink-800 text-xs leading-relaxed text-ink-500">
        Each line shows a source response for this query; it is not proof that records belong to the same person.
      </p>
    </section>
  );
}

/* ------------------------------ views ------------------------------ */

type Tab = "email" | "password" | "tracer";
type TraceMessage = { role: "assistant" | "user"; text: string };

const GREETINGS = [
  "Hey there — what public identifier should I trace? I can route email, username, social, Telegram, name, footprint, or IPv4 lookups.",
  "Hello! Give me an identifier and I’ll find the supported lookup path, then lay out the returned evidence for review.",
  "Hi, I’m ready when you are. Pick a lookup type or describe the public identifier you want to check.",
  "Welcome back. What are we tracing today: an email, handle, Telegram account, name, footprint, or IPv4 address?",
  "Good to see you. Send a public identifier and I’ll route it to the matching enabled sources.",
  "Hey! You can type a request naturally or choose one of the lookup modes below. I’ll show what sources actually return.",
  "Ready to investigate? Start with a public identifier; every match stays a lead until you verify it.",
  "Hello, researcher. Tell me what to look up and I’ll organize the returned rows by source.",
];
const ACKNOWLEDGEMENTS = [
  (label: string) => `On it — routing this ${label} request to the selected public-source lookup. I’ll keep returned records separate from source counts.`,
  (label: string) => `Got it. I’m checking the enabled ${label} path now; a match is a lead, not identity verification.`,
  (label: string) => `Understood — starting the ${label} lookup. I’ll report only what the sources return.`,
  (label: string) => `Thanks, I have the ${label} identifier. Checking its supported sources now.`,
];
const pick = <T,>(items: T[]): T => items[Math.floor(Math.random() * items.length)];

/** Public Discord profile only. The Kryptonite Discord endpoint is intentionally
 * excluded because its own description combines profiles with leaked tokens,
 * IP/device data, and credential hits; this route calls IntelZ's existing
 * public-profile module instead and never submits the ID to Kryptonite. */
async function publicDiscordProfileLookup(id: string): Promise<KryptoniteLookupResult> {
  const profileModule = planModules(id, "discord", { ...DEFAULT_OPTS, pivots: false }, ["discord profile"])[0];
  if (!profileModule) {
    return { result: { source: "Public Discord profile", status: "err", rows: [{ k: "status", v: "Public profile lookup is unavailable." }] }, groups: [] };
  }
  const profile = await profileModule.run();
  const status = profile.status === "warn" || profile.status === "err" ? profile.status : "ok";
  const source = `Public Discord profile · ${profile.source}`;
  const profileFields = Object.fromEntries(profile.rows.map((row) => [row.k, row.v]));
  const safeLinks = (profile.links ?? []).flatMap((link) => {
    const url = safeHttpsUrl(link.url);
    return url ? [{ label: link.label, url }] : [];
  });
  const safeImages = (profile.images ?? []).flatMap((image) => {
    const url = safeHttpsUrl(image.url);
    return url ? [{ label: image.label, url }] : [];
  });
  const record = {
    source_name: source,
    ...profileFields,
    ...(safeLinks.length ? { links: safeLinks } : {}),
    ...(safeImages.length ? { images: safeImages } : {}),
  };
  return {
    result: { source, status, rows: profile.rows, links: safeLinks, note: profile.note, tags: profile.tags },
    groups: [{ name: source, records: [record], count: 1 }],
    stats: { breaches: 0, stealer: 0, social: 0, platforms: 0 },
  };
}


export function BreachView() {
  const { pushEvent, pushNotif, bumpSession, opts, toast, setOpts } = useStore();
  const enabled = opts.breach !== false;
  const [tab, setTab] = useState<Tab>("tracer");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<BreachResult[]>([]);
  const [emailKrypData, setEmailKrypData] = useState<KryptoniteLookupResult | null>(null);
  const [emailKrypResult, setEmailKrypResult] = useState<BreachResult | null>(null);
  const [emailKrypBusy, setEmailKrypBusy] = useState(false);
  const [emailElapsed, setEmailElapsed] = useState(0);
  const [krypQ, setKrypQ] = useState("");
  const [krypBusy, setKrypBusy] = useState(false);
  const [krypResult, setKrypResult] = useState<BreachResult | null>(null);
  const [krypData, setKrypData] = useState<KryptoniteLookupResult | null>(null);
  const [krypCreds, setKrypCreds] = useState(true);
  const [krypElapsed, setKrypElapsed] = useState(0);
  const [traceMessages, setTraceMessages] = useState<TraceMessage[]>(() => [
    { role: "assistant", text: pick(GREETINGS) },
  ]);
  const [traceModuleLabel, setTraceModuleLabel] = useState("");
  const [traceMode, setTraceMode] = useState<TraceMode>("auto");
  const krypProxy = loadKryptoniteProxy();
  const traceGroups = krypData?.groups ?? [];

  useEffect(() => {
    if (!emailKrypBusy) return;
    const started = Date.now();
    setEmailElapsed(0);
    const timer = setInterval(() => setEmailElapsed(Math.round((Date.now() - started) / 1000)), 1000);
    return () => clearInterval(timer);
  }, [emailKrypBusy]);

  // A slow module legitimately takes over a minute. A frozen "Querying" badge
  // is indistinguishable from a hung tab, so count the seconds out loud and
  // say what the wait means — the operator should never have to guess whether
  // the browser gave up again.
  useEffect(() => {
    if (!krypBusy) return;
    const started = Date.now();
    setKrypElapsed(0);
    const t = setInterval(() => setKrypElapsed(Math.round((Date.now() - started) / 1000)), 1000);
    return () => clearInterval(t);
  }, [krypBusy]);

  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
  const prefix = useMemo(() => (password.length >= 2 ? passwordPrefix(password) : ""), [password]);

  const runEmail = async (target?: string) => {
    const q = (target ?? email).trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(q) || busy) return;
    if (target) setEmail(target);
    setBusy(true);
    setEmailKrypBusy(true);
    setEmailKrypData(null);
    setEmailKrypResult(null);
    setKryptoniteCredentials(krypCreds);
    bumpSession();
    setResults([]);
    pushEvent("cmd", `email exposure check ${q} · Kryptonite`);

    try {
      const kryptonite = await kryptoniteLookup(krypProxy, "email", q);
      const kryptoniteCard = { ...kryptonite.result, source: "Kryptonite · Email" };
      setEmailKrypData(kryptonite);
      setEmailKrypResult(kryptoniteCard);
      setResults([kryptoniteCard]);
      pushEvent(
        kryptoniteCard.status === "ok" ? "ok" : kryptoniteCard.status === "warn" ? "warn" : "err",
        `Kryptonite email query → ${kryptoniteCard.status.toUpperCase()}`,
      );
      const hasHits = (kryptonite.groups ?? []).some((group) => (group.count ?? group.records.length) > 0)
        || !!kryptonite.extras?.length;
      if (hasHits) {
        pushNotif("Breach exposure found", `${q} appears in Kryptonite-indexed records.`);
        toast("Exposure found — review the Kryptonite source card", "warn");
      } else if (kryptoniteCard.status === "err") {
        toast("Kryptonite email query failed", "info");
      } else {
        toast("No matches returned by Kryptonite", "ok");
      }
    } catch (error) {
      const msg = error instanceof Error ? error.message : "Email exposure lookup failed.";
      const failed: BreachResult = { source: "Kryptonite · Email", status: "err", rows: [{ k: "status", v: msg }], note: "The source did not return a usable result. This is not evidence that the address is absent from indexed records." };
      setEmailKrypResult(failed);
      setResults([failed]);
      pushEvent("err", `email exposure ${q} → ${msg}`);
      toast(msg, "err");
    } finally {
      setEmailKrypBusy(false);
      setBusy(false);
    }
  };

  const runTracer = async (raw = krypQ) => {
    const input = raw.trim();
    if (!input || krypBusy) return;
    setTraceMessages((messages) => [...messages, { role: "user", text: input }]);
    if (/^(?:hi|hello|hey|good morning|good afternoon|good evening)[!. ,]*$/i.test(input)) {
      setTraceMessages((messages) => [...messages, { role: "assistant", text: pick(GREETINGS) }]);
      setKrypQ("");
      return;
    }
    if (/^(?:help|what can you do|what can i search|show modes)[?!. ]*$/i.test(input)) {
      const modes = [...KRYPTONITE_MODULES.map((mode) => mode.label), "public Discord profile"].join(", ");
      setTraceMessages((messages) => [...messages, { role: "assistant", text: `I can route these enabled lookups: ${modes}. Choose a mode below or send an identifier directly.` }]);
      setKrypQ("");
      return;
    }
    const route = routeTraceQuery(input, traceMode);
    setKrypData(null);
    setKrypResult(null);
    setTraceModuleLabel("");
    if ("error" in route) {
      setTraceMessages((messages) => [...messages, { role: "assistant", text: route.error }]);
      return;
    }

    setTraceModuleLabel(route.label);
    setKrypQ(route.query);
    setKrypBusy(true);
    setKrypData(null);
    setKrypResult(null);
    bumpSession();
    pushEvent("cmd", `trace ${route.label} → ${route.query}`);
    setKryptoniteCredentials(krypCreds);
    setTraceMessages((messages) => [...messages, {
      role: "assistant",
      text: pick(ACKNOWLEDGEMENTS)(route.label),
    }]);
    try {
      const data = route.module === "discordProfile"
        ? await publicDiscordProfileLookup(route.query)
        : await kryptoniteLookup(krypProxy, route.module, route.query);
      const displayResult = { ...data.result, source: "Tracer" };
      setKrypData(data);
      setKrypResult(displayResult);
      const status = data.result.status;
      pushEvent(status === "ok" ? "ok" : status === "warn" ? "warn" : "err", `trace ${route.label} → ${status.toUpperCase()}`);
      const returned = (data.groups ?? []).reduce((sum, group) => sum + group.records.length, 0);
      const sourceCount = data.groups?.length ?? 0;
      const reported = (data.groups ?? []).reduce((sum, group) => sum + (group.count ?? group.records.length), 0);
      const omitted = (data.groups ?? []).reduce((sum, group) => sum + Math.max(0, (group.count ?? group.records.length) - group.records.length), 0);
      const summary = status === "err"
        ? displayResult.rows.find((row) => row.k === "status")?.v ?? "The search could not be completed."
        : returned
          ? `Found ${returned.toLocaleString()} returned record${returned === 1 ? "" : "s"} across ${sourceCount} source${sourceCount === 1 ? "" : "s"}${omitted ? `; ${omitted.toLocaleString()} additional rows were counted but their details are not in this response` : ""}. The graph and returned rows are below.`
          : reported
            ? `Sources reported ${reported.toLocaleString()} matching rows, but no record details were returned. Nothing has been filled in or guessed.`
            : "No matching rows were returned. That does not prove the identifier is absent from every source.";
      setTraceMessages((messages) => [...messages, { role: "assistant", text: summary }]);
    } catch (error) {
      const message = error instanceof Error ? error.message : "The search could not be completed.";
      const failed: BreachResult = { source: "Tracer", status: "err", rows: [{ k: "status", v: message }] };
      setKrypData(null);
      setKrypResult(failed);
      pushEvent("err", `trace ${route.label} → failed`);
      setTraceMessages((messages) => [...messages, { role: "assistant", text: message }]);
      toast(message, "err");
    } finally {
      setKrypBusy(false);
    }
  };

  const runPassword = async () => {
    if (password.length < 2 || busy) return;
    setBusy(true);
    bumpSession();
    setResults([]);
    pushEvent("cmd", `password exposure check · prefix ${prefix}`);
    const r = await passwordCheck(password);
    setResults([r]);
    pushEvent(r.status === "warn" ? "warn" : r.status === "ok" ? "ok" : "err", `pwned passwords → ${r.status.toUpperCase()}`);
    setBusy(false);
  };

  return (
    <div>
      <ViewHead
        title="Exposure & Tracer"
        sub="Guided public-source research and privacy-preserving password checks"
        right={
          <label className="flex items-center gap-2 cursor-pointer">
            <Tag tone={enabled ? "green" : "amber"}>{enabled ? "live" : "off"}</Tag>
            <input type="checkbox" checked={enabled} onChange={(e) => setOpts({ ...opts, breach: e.target.checked })}
              className="accent-[#cfc9b6] cursor-pointer" title="Enable or disable exposure checks" />
            <span className="text-[11px] text-ink-400">exposure checks</span>
          </label>
        }
      />

      {/* tabs */}
      <div className="inline-flex flex-wrap items-center rounded-xl border border-ink-700 bg-ink-900/70 p-1 gap-1 mb-5">
        {([["tracer", "Tracer", <Bot key="b" size={14} />], ["email", "Email exposure", <Database key="d" size={14} />], ["password", "Password check", <KeyRound key="k" size={14} />]] as const).map(([v, label, icon]) => (
          <button key={v} onClick={() => { setTab(v as Tab); setResults([]); }}
            className={cn(
              "focusable rounded-lg font-medium px-3 h-9 text-[13px] inline-flex items-center gap-2 transition-colors cursor-pointer",
              tab === v ? "bg-ink-700 text-ink-100" : "text-ink-400 hover:text-ink-200",
            )}>
            {icon}{label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-4 items-start">
        <div>
          {tab === "tracer" ? (
            <>
              <section className="rounded-2xl border border-ink-750 bg-ink-900/70 overflow-hidden">
                <header className="flex items-center gap-3 px-4 py-3 border-b border-ink-800">
                  <div className="grid size-9 place-items-center rounded-xl bg-signal/10 text-signal"><Bot size={18} /></div>
                  <div className="min-w-0 flex-1">
                    <h2 className="text-sm font-semibold text-ink-100">Tracer assistant</h2>
                    <p className="text-xs text-ink-500">Conversational lookup · {KRYPTONITE_MODULES.length} enabled modes · source-labeled results</p>
                  </div>
                  {traceModuleLabel && <Tag tone="blue">{traceModuleLabel}</Tag>}
                </header>
                <div className="max-h-64 overflow-y-auto space-y-3 p-4" aria-live="polite">
                  {traceMessages.map((message, index) => (
                    <div key={index} className={cn("flex gap-2.5", message.role === "user" && "justify-end")}>
                      {message.role === "assistant" && <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg bg-ink-750 text-ink-300"><Bot size={14} /></span>}
                      <p className={cn(
                        "max-w-[min(88%,680px)] rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed",
                        message.role === "assistant" ? "rounded-tl-sm bg-ink-800 text-ink-200" : "rounded-tr-sm bg-signal/15 text-ink-100",
                      )}>{message.text}</p>
                    </div>
                  ))}
                  {krypBusy && <p className="ml-9 text-xs text-ink-500">Searching · {krypElapsed}s elapsed</p>}
                </div>
                <div className="border-t border-ink-800 p-3">
                  <p className="mb-2 px-1 font-mono text-[9px] uppercase tracking-[.16em] text-ink-500">Choose a lookup mode · or leave on auto</p>
                  <div className="mb-3 flex flex-wrap gap-1.5" role="group" aria-label="Tracer lookup modes">
                    {[{ id: "auto" as const, label: "Auto" }, ...KRYPTONITE_MODULES.map(({ id, label }) => ({ id, label })), { id: "discordProfile" as const, label: "Discord public profile" }].map(({ id, label }) => (
                      <button key={id} type="button" onClick={() => setTraceMode(id)} aria-pressed={traceMode === id}
                        className={cn("focusable rounded-lg border px-2.5 py-1.5 text-[10px] transition-colors", traceMode === id ? "border-blood/50 bg-blood/10 text-blood" : "border-ink-700 bg-ink-850 text-ink-400 hover:text-ink-200")}>
                        {label}
                      </button>
                    ))}
                  </div>
                  <form className="flex flex-col gap-2 sm:flex-row" onSubmit={(event) => { event.preventDefault(); void runTracer(); }}>
                    <input value={krypQ} onChange={(event) => setKrypQ(event.target.value)}
                      placeholder={traceMode === "auto" ? "Ask naturally or enter an email, username, name, Telegram link, IPv4, or Discord user ID" : traceMode === "discordProfile" ? "Discord user ID, mention, or profile URL" : KRYPTONITE_MODULES.find((mode) => mode.id === traceMode)?.placeholder}
                      aria-label="Request or identifier to trace" spellCheck={false} autoComplete="off"
                      className={cn(inputCls, "h-11 flex-1 bg-ink-950/70")} />
                    <Btn kind="solid" className="h-11 px-4" disabled={!krypQ.trim() || krypBusy}>
                      {krypBusy ? <><RefreshCw size={14} className="animate-spin" /> Searching</> : <><Send size={14} /> Send</>}
                    </Btn>
                  </form>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 px-4 pb-3 text-xs text-ink-500">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={krypCreds} onChange={(event) => setKrypCreds(event.target.checked)} className="accent-blood" />
                    Show credential fields when returned
                  </label>
                  {krypCreds && <span className="text-amberish">Returned credential fields are visible</span>}
                </div>
              </section>
              {(krypBusy || krypResult) && (
                <GraphDisclosure
                  title={`${traceModuleLabel || "Tracer"} lookup graph`}
                  summary={krypBusy ? `Building the graph for ${traceModuleLabel || "this lookup"}…` : `${traceGroups.length} source groups · ${traceGroups.reduce((n, group) => n + group.records.length, 0).toLocaleString()} returned rows`}
                >
                  <LiveTraceGraph data={krypData} target={krypQ} busy={krypBusy} showCredentials={krypCreds} />
                </GraphDisclosure>
              )}
              {krypResult && (
                <div className="space-y-3">
                  {(krypData?.groups?.length ?? 0) > 0 || (krypData?.extras?.length ?? 0) > 0 ? (
                    <CorporaCards data={krypData!} showCredentials={krypCreds} onPivot={(address) => { setTab("email"); void runEmail(address); }} />
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3"><BreachCard r={krypResult} /></div>
                  )}
                  {traceGroups.length > 0 ? (
                    <p className="text-xs text-ink-500">
                      Showing all {traceGroups.reduce((count, group) => count + group.records.length, 0).toLocaleString()} returned rows across {traceGroups.length} sources.
                      {traceGroups.some((group) => (group.count ?? group.records.length) > group.records.length)
                        ? ` Some sources reported ${traceGroups.reduce((count, group) => count + Math.max(0, (group.count ?? group.records.length) - group.records.length), 0).toLocaleString()} more rows than they returned.`
                        : ""}
                    </p>
                  ) : null}
                </div>
              )}
            </>
          ) : tab === "email" ? (
            <>
              <div className="flex flex-col sm:flex-row gap-2">
                <input value={email} onChange={(e) => setEmail(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && runEmail()}
                  placeholder="target@domain.tld" spellCheck={false} autoFocus
                  className={cn(inputCls, "h-10 flex-1 font-mono")} />
                <Btn kind="solid" className="h-10 px-5" disabled={!emailValid || busy || !enabled} onClick={runEmail}>
                  {busy ? <><RefreshCw size={13} className="animate-spin" /> Checking</> : <><Search size={13} /> Check exposure</>}
                </Btn>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                <span className="font-mono text-[9.5px] uppercase tracking-widest text-ink-600 mr-1">try</span>
                {["test@example.com", "account@adobe.com"].map((ex) => (
                  <button key={ex} onClick={() => setEmail(ex)}
                    className="focusable font-mono text-[10.5px] px-2 py-1 rounded-md border border-ink-750 text-ink-400 hover:text-ink-100 hover:border-ink-400 transition-colors cursor-pointer">
                    {ex}
                  </button>
                ))}
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[10px] text-ink-500">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={krypCreds} onChange={(event) => setKrypCreds(event.target.checked)} className="accent-blood" />
                  Show credential fields returned by Kryptonite
                </label>
                <span>Email lookups use Kryptonite only</span>
              </div>
            </>
          ) : (
            <>
              <div className="flex flex-col sm:flex-row gap-2">
                <input value={password} onChange={(e) => setPassword(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && runPassword()}
                  placeholder="type a password — never sent, only its hash prefix" spellCheck={false}
                  autoComplete="off" type="password" autoFocus
                  className={cn(inputCls, "h-10 flex-1 font-mono")} />
                <Btn kind="solid" className="h-10 px-5" disabled={password.length < 2 || busy || !enabled} onClick={runPassword}>
                  {busy ? <><RefreshCw size={13} className="animate-spin" /> Checking</> : <><Skull size={13} /> Check password</>}
                </Btn>
              </div>
              {prefix && (
                <div className="mt-3 flex items-center gap-2 font-mono text-[10.5px] text-ink-500">
                  <span className="uppercase tracking-widest text-[9.5px]">hash prefix</span>
                  <code className="text-ink-300">{prefix}</code>
                  <CopyBtn text={prefix} />
                  <span className="ml-auto hidden sm:inline">SHA3 Keccak-512 truncated · only these 10 chars leave the device</span>
                </div>
              )}
            </>
          )}

          {tab !== "tracer" && <div className="mt-6">
            {results.length === 0 ? (
              tab === "email" && busy
                ? <EmailScanStatus seconds={emailElapsed} />
                : <Empty
                    icon={tab === "email" ? <ShieldCheck size={26} /> : <KeyRound size={26} />}
                    title={tab === "email" ? "No check run yet" : "No password checked yet"}
                    sub={tab === "email" ? "Run a Kryptonite email lookup to see its source result and records" : "k-anonymity: your password never leaves this device"}
                  />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {tab === "email" && (
                  <div className="md:col-span-2">
                    <GraphDisclosure title="Email exposure lookup graph" summary="Select a source bar to inspect its returned rows." defaultOpen>
                      <LookupCountsGraph title="Email exposure" items={emailLookupGraphItems(results, emailKrypData)} emptyLabel="The source replied without countable records. Open the result card for its status." showCredentials={krypCreds} />
                    </GraphDisclosure>
                  </div>
                )}
                {tab === "password" && results.map((r, i) => <BreachCard key={i} r={r} />)}
                {tab === "password" && results[0] && (
                  <div className="md:col-span-2">
                    <GraphDisclosure title="Password exposure lookup graph" summary="Open to view the corpus frequency returned for the locally hashed password.">
                      <PasswordCountGraph result={results[0]} />
                    </GraphDisclosure>
                  </div>
                )}
                {tab === "email" && emailKrypBusy && (
                  <Panel className="md:col-span-2 text-xs text-ink-400">
                    <span className="inline-flex items-center gap-2"><RefreshCw size={12} className="animate-spin" /> Kryptonite email query in progress…</span>
                  </Panel>
                )}
                {tab === "email" && emailKrypResult && (
                  <div className="md:col-span-2 space-y-3">
                    <div className="animate-[intelz-enter_420ms_ease-out_both]"><BreachCard r={emailKrypResult} /></div>
                    {emailKrypData && ((emailKrypData.groups?.length ?? 0) > 0 || (emailKrypData.extras?.length ?? 0) > 0) && (
                      <div className="animate-[intelz-enter_520ms_ease-out_both] [animation-delay:100ms]">
                        <CorporaCards data={emailKrypData} showCredentials={krypCreds} onPivot={(address) => { setEmail(address); void runEmail(address); }} />
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>}
        </div>

      </div>
    </div>
  );
}
