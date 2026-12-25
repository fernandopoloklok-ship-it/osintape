import { useState } from "react";
import { safeExternalUrl } from "../../lib/safe-url";
import { ExternalLink, Download, RefreshCw, Plus, X, ShieldAlert, ShieldCheck } from "lucide-react";
import type { LookupRecord, ModuleResult } from "../../lib/engine";
import { TYPE_LABEL, download } from "../../lib/engine";
import { useStore } from "../../lib/store";
import { groupSection, resultStats } from "../../lib/result-tabs";
import { Btn, CopyBtn, Panel, Tag, seeingEyeLogoUrl } from "../ui";
import { cn } from "../../utils/cn";

function ResultKV({ k, v, mono }: { k: string; v: string; mono?: boolean }) {
  return <div className="grid grid-cols-[minmax(84px,0.34fr)_1fr_auto] items-start gap-2 py-1 border-b border-ink-800 last:border-0 group">
    <span className="font-mono text-[9px] uppercase tracking-wide text-ink-500 break-words">{k}</span>
    <span className={cn("min-w-0 text-[11px] leading-snug text-ink-200 break-words", mono && "font-mono")}>{v}</span>
    <CopyBtn text={v} className="opacity-0 group-hover:opacity-100 mt-0.5" />
  </div>;
}

/* ---------- breach exposure card ---------- */
function BreachCard({ r }: { r: ModuleResult }) {
  const tone = r.status === "ok" ? "text-signal" : r.status === "warn" ? "text-amberish" : "text-danger";
  const exposed = r.status === "warn";
  return <Panel pad={false} className="anim-card overflow-hidden self-start">
    <div className="flex items-center gap-2 px-3 py-2 border-b border-ink-750">
      {exposed ? <ShieldAlert size={13} className={tone} /> : <ShieldCheck size={13} className={tone} />}
      <h3 className="font-disp font-semibold text-[13px] text-ink-100 flex-1 min-w-0 truncate">{r.title}</h3>
      <span className={cn("font-mono text-[10px] uppercase", tone)}>{exposed ? "exposed" : r.status === "ok" ? "clean" : "failed"}</span>
    </div>
    <div className="p-2.5">
      {r.rows.map((row, i) => <ResultKV key={i} k={row.k} v={row.v} mono={row.mono} />)}
      {!!r.list?.length && <div className="mt-2 space-y-0.5">
        {r.list.map((item, i) => (
          <p key={i} className="text-[11.5px] text-ink-200 break-words">
            <span className="text-ink-500 font-mono mr-2">{String(i + 1).padStart(2, "0")}</span>
            {item.a}{item.b && <span className="text-ink-400"> — {item.b}</span>}
          </p>
        ))}
      </div>}
      {r.note && <p className="mt-2.5 text-[11px] leading-relaxed text-ink-400">{r.note}</p>}
      <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1">
        {r.links?.filter(l => safeExternalUrl(l.url)).map((l, i) => (
          <a key={i} href={safeExternalUrl(l.url)} target="_blank" rel="noreferrer"
            className="focusable text-[11px] text-ink-300 hover:text-ink-100 inline-flex items-center gap-1">
            {l.label}<ExternalLink size={10} />
          </a>
        ))}
        <span className="ml-auto text-[10px] text-ink-500">Source: {r.source}</span>
      </div>
    </div>
  </Panel>;
}

/* ---------- Discord lens: compact, source-labeled evidence ---------- */
function DiscordLensCards({ r }: { r: ModuleResult }) {
  const groups = new Map<string, Array<{ label: string; value: string }>>();
  for (const item of r.list ?? []) {
    const section = item.a || "Other returned data";
    const separator = item.b?.indexOf(":") ?? -1;
    const label = separator > 0 ? item.b!.slice(0, separator).trim() : "Details";
    const value = separator > 0 ? item.b!.slice(separator + 1).trim() : item.b ?? "";
    const rows = groups.get(section) ?? [];
    rows.push({ label, value });
    groups.set(section, rows);
  }
  const priority = ["Profile", "Identity", "Connected accounts", "Past usernames", "Servers", "Messages", "Attachments sent"];
  const orderedGroups = [...groups.entries()].sort(([a], [b]) => {
    const rank = (name: string) => priority.indexOf(name) < 0 ? priority.length : priority.indexOf(name);
    return rank(a) - rank(b) || a.localeCompare(b);
  });
  const count = r.rows.find((row) => row.k === "records")?.v ?? "0";
  const tone = r.status === "err" ? "text-danger" : r.status === "warn" ? "text-amberish" : "text-signal";
  return <Panel pad={false} className="md:col-span-2 overflow-hidden">
    <header className="flex items-center gap-2 px-3 py-2 border-b border-ink-800">
      <h3 className="font-disp font-semibold text-[13px] flex-1">Discord evidence</h3>
      <span className="font-mono text-[10px] text-ink-400">{count} corpus {count === "1" ? "record" : "records"}</span>
      <span className={cn("font-mono text-[9px] uppercase", tone)}>{r.status === "ok" ? "returned" : r.status === "warn" ? "review" : "failed"}</span>
    </header>
    {r.note && <p className="px-3 py-2 text-[10.5px] leading-relaxed text-ink-400 border-b border-ink-800">{r.note}</p>}
    {orderedGroups.length ? (
      <div className="grid grid-cols-1 md:grid-cols-2 gap-2 p-2">
        {orderedGroups.map(([section, rows]) => <section key={section} className="min-w-0 rounded-lg border border-ink-800 bg-ink-900/50 overflow-hidden">
          <h4 className="flex items-center justify-between gap-2 px-2.5 py-1.5 border-b border-ink-800 text-[10px] font-semibold text-ink-200">
            <span className="min-w-0 break-words">{section}</span>
            <span className="font-mono text-[9px] text-ink-500 shrink-0">{rows.length} {rows.length === 1 ? "field" : "fields"}</span>
          </h4>
          <div className="px-2.5 divide-y divide-ink-850">
            {rows.map((row, index) => <div key={`${row.label}-${index}`} className="grid grid-cols-[minmax(76px,0.36fr)_1fr] gap-2 py-1.5 items-start">
              <span className="text-[10px] text-ink-500 break-words">{row.label}</span>
              <span className="text-[11px] leading-snug text-ink-100 break-words">{row.value || "—"}</span>
            </div>)}
          </div>
        </section>)}
      </div>
    ) : <p className="px-3 py-2 text-[11px] text-ink-400">No source fields were returned. Profile information and search links are separate from corpus matches.</p>}
    <footer className="px-3 py-1.5 border-t border-ink-800 font-mono text-[9px] text-ink-600">Source: {r.source} · candidate evidence only</footer>
  </Panel>;
}

/* ---------- terminal status stamp ---------- */
function Stamp({ status }: { status: ModuleResult["status"] }) {
  return (
    <span className="flex items-center gap-1.5 font-mono text-[10px] font-semibold shrink-0">
      <span className={cn(
        status === "ok" && "text-signal",
        status === "warn" && "text-amberish",
        status === "err" && "text-danger",
        status === "run" && "text-ink-300",
      )}>
        {status === "ok" ? "Returned" : status === "warn" ? "Review" : status === "err" ? "Failed" : "Checking…"}
      </span>
    </span>
  );
}

/** Compact identity card; large empty hero regions buried actual lookup data. */
function DiscordProfileCard({ r }: { r: ModuleResult }) {
  const portrait = r.images?.find(img => /avatar|portrait/i.test(img.label));
  const banner = r.images?.find(img => /banner/i.test(img.label));
  const field = (key: string) => r.rows.find(row => row.k === key)?.v;
  const username = field("username") || "Discord profile";
  const displayName = field("display name");
  const technical = r.rows.filter(row => /^(public flags|accent color|banner|avatar hash|guild id)$/i.test(row.k));
  const facts = r.rows.filter(row => !["username", "display name"].includes(row.k) && !technical.includes(row));
  return <Panel pad={false} className="md:col-span-2 overflow-hidden">
    <header className="flex items-center gap-2 px-3 py-2 border-b border-ink-800">
      {portrait && safeExternalUrl(portrait.url) && <img src={safeExternalUrl(portrait.url)} alt="" className="size-8 rounded-md object-cover" loading="lazy" onError={e => { e.currentTarget.style.display = "none"; }} />}
      <div className="min-w-0 flex-1">
        <h3 className="font-disp font-semibold text-[12px]">{displayName || username}</h3>
        <p className="text-[10px] text-ink-500 break-all">@{username} · {r.source}</p>
      </div>
      <Stamp status={r.status} />
    </header>
    {banner && safeExternalUrl(banner.url) && <a href={safeExternalUrl(banner.url)} target="_blank" rel="noreferrer" className="focusable block" title="Open profile banner"><img src={safeExternalUrl(banner.url)} alt="Discord profile banner" className="w-full h-16 object-cover" loading="lazy" onError={e => { e.currentTarget.style.display = "none"; }} /></a>}
    <div className="p-2.5">
      {facts.length ? <dl className="grid grid-cols-2 lg:grid-cols-3 gap-x-3 gap-y-1.5">
        {facts.map((row, i) => <div key={i} className="min-w-0 border-b border-ink-800 pb-1"><dt className="text-[9px] uppercase tracking-wide text-ink-500">{row.k}</dt><dd className="text-[11px] leading-snug text-ink-100 break-words">{row.v}</dd></div>)}
      </dl> : <p className="text-[10px] text-ink-500">No additional public profile fields returned.</p>}
      {r.note && <p className="text-[10px] leading-snug text-ink-500 mt-2">{r.note}</p>}
      <div className="mt-2 flex flex-wrap gap-1.5">{r.links?.filter(l => safeExternalUrl(l.url)).map((l, i) => <a key={i} href={safeExternalUrl(l.url)} target="_blank" rel="noreferrer" className="focusable inline-flex items-center gap-1 px-2 py-1 rounded-md border border-ink-700 text-[10px] text-ink-300 hover:bg-ink-800">{l.label}<ExternalLink size={10} /></a>)}</div>
      {!!technical.length && <details className="mt-2 border-t border-ink-800 pt-1.5"><summary className="focusable text-[10px] text-ink-500 cursor-pointer">Technical fields · {technical.length}</summary><div className="mt-1">{technical.map((row, i) => <ResultKV key={i} k={row.k} v={row.v} mono />)}</div></details>}
    </div>
  </Panel>;
}

/** Compact account results that distinguish empty from unavailable sources. */
function ConnectedAccountsCard({ r }: { r: ModuleResult }) {
  const accounts = r.accounts ?? (r.status === "ok" ? r.rows.filter(row => row.k !== "server").map((row, index, rows) => {
    const occurrence = rows.slice(0, index).filter(previous => previous.k === row.k).length;
    return { platform: row.k, name: row.v.split(" · ")[0].trim(), url: r.links?.filter(link => link.label === row.k)[occurrence]?.url };
  }) : []);
  const diagnostics = r.list ?? [];
  return <Panel pad={false} className="self-start overflow-hidden">
    <header className="flex items-center gap-2 px-3 py-2 border-b border-ink-800">
      <h3 className="font-disp font-semibold text-[12px] flex-1">Connected accounts</h3>
      <span className={cn("font-mono text-[9px] uppercase", accounts.length ? "text-signal" : r.status === "err" ? "text-danger" : "text-amberish")}>{accounts.length ? `${accounts.length} found` : r.status === "err" ? "unavailable" : "none confirmed"}</span>
    </header>
    <div className="px-3 divide-y divide-ink-800">
      {accounts.map((account, index) => <div key={index} className="flex items-center gap-2 py-2">
        <div className="min-w-0 flex-1"><p className="text-[9px] uppercase tracking-wide text-ink-500">{account.platform}</p><p className="text-[11px] text-ink-100 break-words">{account.name}</p></div>
        {safeExternalUrl(account.url) && <a href={safeExternalUrl(account.url)} target="_blank" rel="noreferrer" className="focusable shrink-0 inline-flex items-center gap-1 text-[10px] text-ink-300 border border-ink-700 rounded px-2 py-1">Open<ExternalLink size={9} /></a>}
      </div>)}
      {!accounts.length && <p className="py-2 text-[10px] leading-snug text-ink-400">
        {r.status === "err" || diagnostics.some(item => item.b?.includes("Unavailable"))
          ? "Lookup unavailable/incomplete — this is not evidence of no linked accounts. Retry later."
          : "No public linked accounts were returned by the sources that responded. Private links are not visible."}
      </p>}
    </div>
    {!!diagnostics.length && <div className="px-3 py-1.5 border-t border-ink-800 flex flex-wrap gap-x-3 gap-y-1">
      {diagnostics.map((item, index) => <span key={index} className="text-[9px] text-ink-500"><b className="font-medium text-ink-400">{item.a}:</b> {item.b}</span>)}
    </div>}
  </Panel>;
}

/* ---------- possible identity: same-handle candidate profiles ---------- */
function PossibleIdentityCard({ r }: { r: ModuleResult }) {
  const accounts = r.accounts ?? [];
  const handle = r.rows.find((row) => row.k === "handle")?.v ?? "";
  const summary = new Map(r.rows.filter((row) => row.k !== "handle").map((row) => [row.k, String(row.v)]));
  const avatar = new Map((r.images ?? []).map((img) => [img.label.replace(/\s+avatar$/i, ""), img.url]));
  return <Panel pad={false} className="self-start overflow-hidden">
    <header className="flex flex-wrap items-center gap-2 px-3 py-2 border-b border-ink-800">
      <h3 className="font-disp font-semibold text-[12px] flex-1">Possible identity</h3>
      <span className={cn("font-mono text-[9px] uppercase", accounts.length ? "text-signal" : "text-amberish")}>
        {accounts.length ? `${accounts.length} candidates` : "no candidates"}
      </span>
      {handle && <span className="font-mono text-[9px] text-ink-500">same handle as {handle}</span>}
    </header>
    {accounts.length ? (
      <div className="grid grid-cols-1 gap-2.5 p-3 sm:grid-cols-2 xl:grid-cols-3">
        {accounts.map((account, index) => {
          const line = summary.get(account.platform) ?? "";
          const pic = avatar.get(account.platform);
          return <article key={`${account.platform}:${index}`} className="min-w-0 rounded-xl border border-ink-700 bg-gradient-to-br from-ink-850 to-ink-950 p-3">
            <div className="flex items-start gap-2.5">
              {pic && safeExternalUrl(pic)
                ? <img src={safeExternalUrl(pic)} alt="" loading="lazy" referrerPolicy="no-referrer"
                  className="size-9 shrink-0 rounded-lg border border-ink-700 object-cover"
                  onError={(e) => { e.currentTarget.style.display = "none"; }} />
                : <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-ink-700 bg-ink-900 font-mono text-[11px] text-ink-200">{account.platform.slice(0, 2).toUpperCase()}</span>}
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-[12.5px] font-semibold text-ink-100">{account.name}</span>
                  <span className="shrink-0 font-mono text-[9px] uppercase tracking-wider text-ink-500">{account.platform}</span>
                </div>
                {line && <p className="mt-1 break-words text-[10.5px] leading-snug text-ink-400">{line}</p>}
              </div>
            </div>
            {safeExternalUrl(account.url) && (
              <a href={safeExternalUrl(account.url)} target="_blank" rel="noreferrer"
                className="focusable mt-2.5 inline-flex items-center gap-1 rounded border border-ink-700 px-2 py-1 text-[10px] text-ink-300 hover:border-ink-500 hover:text-ink-100">
                Open profile <ExternalLink size={9} />
              </a>
            )}
          </article>;
        })}
      </div>
    ) : (
      <div className="px-3 py-2">{r.rows.map((row, i) => <ResultKV key={i} k={row.k} v={row.v} mono={row.mono} />)}</div>
    )}
    {r.note && <p className="border-t border-ink-800 px-3 py-2 text-[10px] leading-relaxed text-ink-500">{r.note}</p>}
  </Panel>;
}

/* ---------- readable ArchiveHunt evidence, sectioned like breach lookup ---------- */
const KRYPTONITE_SECTIONS = [
  { id: "stealer", title: "Stealer logs", dot: "bg-danger" },
  { id: "breach", title: "Breach records", dot: "bg-amberish" },
  { id: "social", title: "Social & platform hits", dot: "bg-signal" },
  { id: "other", title: "Other sources", dot: "bg-ink-500" },
] as const;

/* Group → section (stealer/breach/social/other) lives in
   src/lib/result-tabs.ts so the stat row and the evidence cards count
   under the same labels they render under. */

function IntelZEvidenceCard({ r }: { r: ModuleResult }) {
  const evidence = r.kryptoniteEvidence!;
  const moduleLabel = r.title.replace(/^ArchiveHunt · /, "").toLowerCase() || "lookup";
  const summaries = r.rows.filter((row) => row.k !== "module");
  const renderFields = (fields: NonNullable<ModuleResult["kryptoniteEvidence"]>["profiles"][number]["fields"]) => (
    <dl className="grid grid-cols-1 gap-x-5 sm:grid-cols-2">
      {fields.map((field, index) => {
        const safeUrl = /url|link|profile/i.test(field.label) ? safeExternalUrl(field.value) : undefined;
        return <div key={`${field.label}-${index}`} className="grid min-w-0 grid-cols-[minmax(86px,0.38fr)_1fr] gap-2 border-b border-white/[.055] py-2 last:border-0">
          <dt className="text-[10px] font-medium text-ink-500">{field.label}</dt>
          <dd className="min-w-0 break-words text-[11px] leading-relaxed text-ink-100">
            {safeUrl ? <a href={safeUrl} target="_blank" rel="noreferrer" className="underline decoration-zinc-300/30 underline-offset-2 hover:text-zinc-100">{field.value}</a> : field.value}
          </dd>
        </div>;
      })}
    </dl>
  );
  return <Panel pad={false} className="md:col-span-2 overflow-hidden">
    <header className="flex items-center gap-2 border-b border-ink-800 px-3.5 py-2.5">
      <h3 className="flex-1 text-[13px] font-semibold text-ink-100">ArchiveHunt {moduleLabel} results</h3>
      <span className={cn("font-mono text-[9px] uppercase", r.status === "err" ? "text-danger" : r.status === "warn" ? "text-amberish" : "text-signal")}>
        {r.status === "err" ? "Unavailable" : r.status === "warn" ? "Review" : "Returned"}
      </span>
    </header>
    {summaries.length > 0 && <div className="grid grid-cols-2 gap-x-4 border-b border-ink-800 bg-black/10 px-3.5 py-2 sm:grid-cols-4">
      {summaries.map((row, index) => <div key={`${row.k}-${index}`} className="min-w-0 py-1">
        <div className="text-[8px] uppercase tracking-[.12em] text-ink-600">{row.k}</div>
        <div className="mt-0.5 break-words font-mono text-[10px] text-ink-200">{row.v}</div>
      </div>)}
    </div>}
    {r.note && <p className="border-b border-ink-800 px-3.5 py-3 text-[10px] leading-relaxed text-ink-400">{r.note}</p>}
    <div className="space-y-3 p-3">
      {evidence.accounts.length > 0 && <section aria-label="Found accounts" className="overflow-hidden rounded-xl border border-zinc-200/10 bg-zinc-300/[.025]">
        <header className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200/[.08] px-3 py-2">
          <div className="min-w-0">
            <h4 className="text-[11px] font-semibold text-zinc-100">Found accounts</h4>
            <p className="mt-0.5 text-[9px] text-ink-500">Name, bio and profile for each account the source returned — candidate evidence only, not verified identity matches.</p>
          </div>
          <span className="font-mono text-[9px] text-ink-500">{evidence.accounts.length} {evidence.accounts.length === 1 ? "account" : "accounts"}</span>
        </header>
        <div className="grid grid-cols-1 gap-2 p-2 lg:grid-cols-2">
          {evidence.accounts.map((account, index) => (
            <article key={`${account.platform}-${index}`} className="min-w-0 overflow-hidden rounded-lg border border-white/[.075] bg-black/[.12]">
              <header className="flex items-center gap-2 border-b border-white/[.055] px-3 py-1.5">
                <span className="min-w-0 flex-1 truncate text-[9px] font-semibold uppercase tracking-wide text-ink-400">{account.platform.replace(/[_-]+/g, " ")}</span>
                <span className="shrink-0 font-mono text-[8px] uppercase tracking-wide text-ink-600">account</span>
              </header>
              <dl className="px-3 py-0.5">
                {account.fields.map((field, fieldIndex) => {
                  const safeUrl = /url|link|profile/i.test(field.label) ? safeExternalUrl(field.value) : undefined;
                  return <div key={`${field.label}-${fieldIndex}`} className="grid min-w-0 grid-cols-[minmax(72px,0.34fr)_1fr] gap-2 border-b border-white/[.055] py-1.5 last:border-0">
                    <dt className="text-[10px] font-medium text-ink-500">{field.label}</dt>
                    <dd className="min-w-0 break-words text-[11px] leading-relaxed text-ink-100">
                      {safeUrl ? <a href={safeUrl} target="_blank" rel="noreferrer" className="underline decoration-zinc-300/30 underline-offset-2 hover:text-zinc-100">{field.value}</a> : field.value}
                    </dd>
                  </div>;
                })}
              </dl>
            </article>
          ))}
        </div>
      </section>}
      {evidence.profiles.length > 0 && <section aria-label="Returned profile details" className="overflow-hidden rounded-xl border border-zinc-200/10 bg-zinc-300/[.025]">
        <header className="border-b border-zinc-200/[.08] px-3 py-2">
          <h4 className="text-[11px] font-semibold text-zinc-100">Profile details</h4>
          <p className="mt-0.5 text-[9px] text-ink-500">Fields returned by ArchiveHunt; these are not verified identity matches.</p>
        </header>
        <div className="divide-y divide-white/[.05]">
          {evidence.profiles.map((profile, index) => <article key={`${profile.name}-${index}`} className="px-3 py-2.5">
            <h5 className="mb-1.5 text-[10px] font-medium capitalize text-ink-300">{profile.name.replace(/[_-]+/g, " ")}</h5>
            {renderFields(profile.fields)}
          </article>)}
        </div>
      </section>}
      {evidence.groups.length > 0 && <section aria-label="Returned leak and corpus records" className="space-y-4">
        <div className="flex flex-wrap items-end justify-between gap-2 px-1">
          <div><h4 className="text-[11px] font-semibold text-ink-100">Leak & corpus records</h4><p className="mt-0.5 text-[9px] text-ink-500">Grouped into sections by record type, then by the source label returned with each record.</p></div>
          <span className="font-mono text-[9px] text-ink-500">{evidence.groups.length} {evidence.groups.length === 1 ? "source" : "sources"}</span>
        </div>
        {KRYPTONITE_SECTIONS.map((section) => {
          const inSection = evidence.groups
            .filter((group) => groupSection(group) === section.id)
            .sort((a, b) => b.count - a.count || b.returned - a.returned || a.name.localeCompare(b.name));
          if (!inSection.length) return null;
          const returned = inSection.reduce((total, group) => total + group.returned, 0);
          return <div key={section.id} className="space-y-2.5">
            <div className="flex items-center gap-2">
              <span className={cn("h-1.5 w-1.5 rounded-full", section.dot)} />
              <h5 className="text-[11px] font-semibold text-ink-100">{section.title}</h5>
              <span className="font-mono text-[9px] text-ink-500">{inSection.length} {inSection.length === 1 ? "source" : "sources"} · {returned.toLocaleString()} returned</span>
              <span className="h-px flex-1 bg-ink-800" />
            </div>
            {inSection.map((group, groupIndex) => <section key={`${group.name}-${groupIndex}`} className="overflow-hidden rounded-xl border border-white/[.075] bg-black/[.12]">
              <header className="flex flex-wrap items-center gap-2 border-b border-white/[.055] px-3 py-2">
                <h6 className="min-w-0 flex-1 break-words text-[10px] font-semibold text-ink-200">{group.name}</h6>
                <span className="font-mono text-[9px] text-ink-500">{group.count.toLocaleString()} indexed · {group.returned.toLocaleString()} details returned</span>
              </header>
              {group.records.length > 0 ? <div className="divide-y divide-white/[.055]">
                {group.records.map((record, recordIndex) => <article key={recordIndex} className="px-3 py-2.5">
                  {group.records.length > 1 && <span className="mb-1.5 block font-mono text-[8px] uppercase tracking-wider text-ink-600">Record {recordIndex + 1}</span>}
                  {record.fields.length ? renderFields(record.fields) : <p className="text-[10px] text-ink-500">The source returned a record without readable fields.</p>}
                </article>)}
              </div> : <p className="px-3 py-2.5 text-[10px] text-ink-500">The source reported matches but did not include record details in this response.</p>}
              {group.count > group.returned && <p className="border-t border-white/[.055] px-3 py-2 text-[9px] leading-relaxed text-amberish">{(group.count - group.returned).toLocaleString()} more matching rows were counted than returned; their contents aren’t available here.</p>}
            </section>)}
          </div>;
        })}
      </section>}
      {!evidence.profiles.length && !evidence.accounts.length && !evidence.groups.some((group) => group.count > 0 || group.returned > 0) && <p className="rounded-lg border border-white/[.055] px-3 py-3 text-[10px] leading-relaxed text-ink-500">{r.status === "err" ? `ArchiveHunt did not return a usable response for this ${moduleLabel} lookup, so whether matching records exist is undetermined. Retry later; a timeout is not a no-match.` : `ArchiveHunt returned no profile or corpus details for this ${moduleLabel} query. That is not proof the information is absent elsewhere.`}</p>}
    </div>
    <footer className="border-t border-ink-800 px-3.5 py-2 font-mono text-[9px] text-ink-600">Source: ArchiveHunt · {moduleLabel} module · candidate data only</footer>
  </Panel>;
}

/* ---------- consolidated Discord Lens dossier ---------- */
export function DiscordDossier({ results, target, archiveEnabled = true, running = false, onEnableArchiveHunt }: {
  results: ModuleResult[];
  target: string;
  archiveEnabled?: boolean;
  running?: boolean;
  onEnableArchiveHunt?: () => void;
}) {
  const [tab, setTab] = useState<"overview" | "usernames" | "avatars" | "servers" | "accounts" | "corpus">("overview");
  const sections = results.filter((result) => result.title !== "Search pivots");
  const profile = sections.find((result) => result.title === "Discord profile");
  const timeline = sections.find((result) => /snowflake/i.test(result.title));
  const connections = sections.find((result) => /connected accounts/i.test(result.title));
  const identity = sections.find((result) => /possible identity/i.test(result.title));
  const archiveResult = sections.find((result) => /^ArchiveHunt · Discord$/i.test(result.title));
  const corpus = sections.filter((result) => result.kryptoniteEvidence);
  const avatar = profile?.images?.find((image) => /avatar/i.test(image.label));
  const evidenceFields = corpus.flatMap((result) => [
    ...(result.kryptoniteEvidence?.profiles ?? []).flatMap((profile) => profile.fields.map((field) => ({ ...field, source: profile.name, kind: "ArchiveHunt profile" }))),
    ...(result.kryptoniteEvidence?.groups ?? []).flatMap((group) => group.records.flatMap((record) => record.fields.map((field) => ({ ...field, source: group.name, kind: "corpus candidate" })))),
  ]);
  const splitValues = (value: string) => value.split(/\s+·\s+/).map((part) => part.trim()).filter(Boolean);
  const publicServers = (connections?.rows ?? []).filter((row) => /^server$/i.test(row.k)).map((row) => ({ name: row.v, source: connections?.source ?? "public profile source", kind: "public or cached" }));
  const corpusServers = evidenceFields.flatMap((field) => {
    const leaf = field.label.split("·").pop()?.trim() ?? field.label;
    const directServer = /^(?:servers?|guilds?|server name|guild name)$/i.test(field.label.trim());
    const nestedServerName = /server|guild/i.test(field.label) && /^(?:name|title)$/i.test(leaf);
    return directServer || nestedServerName
      ? splitValues(field.value).map((name) => ({ name, source: field.source, kind: field.kind }))
      : [];
  });
  const servers = [...new Map([...publicServers, ...corpusServers].filter((server) => server.name).map((server) => [server.name.toLowerCase(), server])).values()];
  const historyFields = evidenceFields.flatMap((field) => /\b(?:previous|former|old|past|historical)\s+usernames?\b|\busernames?\s+history\b|\busernames\b/i.test(field.label)
    ? splitValues(field.value).map((value) => ({ value, source: field.source, label: field.label })) : []);
  const avatarHistory = evidenceFields.flatMap((field) => /\b(?:previous|former|old|past|historical)\s+avatars?\b|\bavatars?\s+history\b|\bavatars\b/i.test(field.label)
    ? splitValues(field.value).map((value) => ({ value, source: field.source, label: field.label })) : []);
  const uniqueHistory = (items: typeof historyFields) => [...new Map(items.map((item) => [`${item.value.toLowerCase()}|${item.source}`, item])).values()];
  const usernames = uniqueHistory(historyFields);
  const avatars = uniqueHistory(avatarHistory);
  const evidenceAccounts = corpus.flatMap((result) => (result.kryptoniteEvidence?.accounts ?? []).map((account) => {
    const url = account.fields.find((field) => /^(?:url|profile url|profile link|website)$/i.test(field.label))?.value;
    return { platform: account.platform, name: account.name, ...(url ? { url } : {}) };
  }));
  const accounts = [...new Map([...(connections?.accounts ?? []), ...evidenceAccounts].map((account) => [`${account.platform.toLowerCase()}|${account.name.toLowerCase()}`, account])).values()];
  const corpusRecords = corpus.reduce((sum, result) => sum + (result.kryptoniteEvidence?.groups ?? []).reduce((n, group) => n + group.count, 0), 0);
  const archiveState = !archiveEnabled ? "off" : archiveResult ? archiveResult.status === "err" ? "error" : archiveResult.status === "run" ? "checking" : "queried" : running ? "queued" : "not run";
  const answered = sections.filter((result) => result.status === "ok").length;
  const tabs = [
    { id: "overview" as const, label: "Profile", count: undefined },
    { id: "usernames" as const, label: "Username history", count: usernames.length },
    { id: "avatars" as const, label: "Avatar history", count: avatars.length },
    { id: "servers" as const, label: "Servers", count: servers.length },
    { id: "accounts" as const, label: "Linked accounts", count: accounts.length },
    { id: "corpus" as const, label: "Corpus", count: corpusRecords },
  ];
  const statusTone = (result?: ModuleResult) => result?.status === "ok" ? "text-signal" : result?.status === "warn" ? "text-amberish" : "text-ink-500";
  const valueCard = (title: string, value: string, sub: string) => <div key={title} className="rounded-xl border border-ink-800 bg-black/20 px-3 py-2.5">
    <p className="font-mono text-[8px] uppercase tracking-wider text-ink-500">{title}</p><p className="mt-1 font-disp text-[18px] font-semibold text-ink-100">{value}</p><p className="mt-0.5 text-[9px] text-ink-500">{sub}</p>
  </div>;
  const sourceCard = (result: ModuleResult | undefined, title: string) => result ? <section key={result.id} className="min-w-0 overflow-hidden rounded-xl border border-ink-800 bg-ink-900/55">
    <header className="flex items-center gap-2 border-b border-ink-800 px-3 py-2">
      <h3 className="min-w-0 flex-1 truncate text-[11px] font-semibold text-ink-100">{title}</h3>
      <span className={cn("font-mono text-[8px] uppercase", statusTone(result))}>{result.status === "ok" ? "returned" : result.status === "warn" ? "partial" : result.status === "run" ? "checking" : "unavailable"}</span>
    </header>
    {!!result.rows.length && <div className="px-3 divide-y divide-ink-850">{result.rows.map((row, index) => <div key={`${row.k}-${index}`} className="grid grid-cols-[minmax(82px,.4fr)_1fr] gap-2 py-1.5">
      <span className="break-words text-[9px] uppercase tracking-wide text-ink-500">{row.k}</span><span className={cn("break-words text-[10px] leading-snug text-ink-200", row.mono && "font-mono")}>{row.v}</span>
    </div>)}</div>}
    {!!result.links?.length && <div className="flex flex-wrap gap-x-3 gap-y-1 border-t border-ink-800 px-3 py-2">{result.links.filter((link) => safeExternalUrl(link.url)).map((link, index) => <a key={`${link.label}-${index}`} href={safeExternalUrl(link.url)} target="_blank" rel="noreferrer" className="focusable inline-flex items-center gap-1 text-[9px] text-ink-300 hover:text-white">{link.label}<ExternalLink size={9}/></a>)}</div>}
    {result.note && <p className="border-t border-ink-800 px-3 py-2 text-[9px] leading-relaxed text-ink-500">{result.note}</p>}
    <footer className="border-t border-ink-800 px-3 py-1.5 font-mono text-[8px] text-ink-600">Source: {result.source}</footer>
  </section> : null;
  const empty = (text: string) => <p className="rounded-xl border border-dashed border-ink-700 px-3 py-5 text-center text-[10px] text-ink-500">{text}</p>;
  return <Panel pad={false} className="md:col-span-2 overflow-hidden border-beam/30">
    <header className="flex flex-wrap items-center gap-3 border-b border-ink-800 bg-beam/[.06] px-3 py-3">
      {avatar && safeExternalUrl(avatar.url) && <img src={safeExternalUrl(avatar.url)} alt="Discord avatar" className="size-10 rounded-full border border-ink-700 object-cover" />}
      <div className="min-w-0 flex-1">
        <p className="font-mono text-[9px] uppercase tracking-[.18em] text-beam">Discord Lens <span className="text-ink-600">·</span> <span className="text-ink-400">{target}</span></p>
        <h2 className="truncate font-disp text-[16px] font-semibold text-ink-100">{profile?.rows.find((row) => /^(display name|username)$/i.test(row.k))?.v ?? "User dossier"}</h2>
      </div>
      <span className="rounded-lg border border-ink-700 bg-ink-900 px-3 py-2 font-mono text-[10px] text-ink-300">{corpusRecords.toLocaleString()} corpus results</span>
      <span className={cn("rounded-lg border px-3 py-2 font-mono text-[10px]", archiveState === "off" ? "border-amberish/30 text-amberish" : archiveState === "error" ? "border-danger/30 text-danger" : "border-ink-700 text-ink-400")}>ArchiveHunt {archiveState}</span>
      <span className="rounded-lg border border-beam/20 bg-beam/[.08] px-3 py-2 font-mono text-[10px] text-beam">{answered}/{sections.length} sources</span>
    </header>
    <nav className="flex flex-wrap items-center gap-1 border-b border-ink-800 bg-black/10 p-2" aria-label="Discord dossier sections">
      {tabs.map(({ id, label, count }) => <button key={id} type="button" onClick={() => setTab(id)} aria-pressed={tab === id}
        className={cn("focusable rounded-lg border px-3 py-2 text-[10px] font-semibold transition-colors", tab === id ? "border-beam/40 bg-beam/[.12] text-ink-100" : "border-transparent text-ink-400 hover:border-ink-700 hover:text-ink-100")}>
        {label}{count !== undefined && <span className="ml-2 rounded-full border border-ink-700 bg-ink-850 px-1.5 py-0.5 font-mono text-[9px]">{count.toLocaleString()}</span>}
      </button>)}
    </nav>
    <div className="space-y-3 p-3">
      {tab === "overview" && <>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {valueCard("Public profile", profile?.status === "ok" ? "Available" : "—", profile?.source ?? "No profile response")}
          {valueCard("Account created", profile?.rows.find((row) => /created/i.test(row.k))?.v ?? timeline?.rows.find((row) => /created/i.test(row.k))?.v ?? "—", "Snowflake timestamp")}
          {valueCard("Public links", accounts.length.toLocaleString(), connections?.source ?? "No linked accounts returned")}
          {valueCard("Corpus records", corpusRecords.toLocaleString(), corpus.length ? corpus.map((result) => result.source).join(" · ") : "No corpus result")}
        </div>
        <div className="grid grid-cols-1 gap-2 md:grid-cols-2">{sourceCard(profile, "Profile")}{sourceCard(timeline, "Account timeline")}{sourceCard(identity, "Same-handle candidates")}{sourceCard(connections, "Public connections")}</div>
        {archiveResult ? <div className="md:col-span-2"><ModuleCard r={archiveResult} /></div> : <section className="rounded-xl border border-ink-800 bg-ink-900/40 px-3 py-3">
          <p className="text-[10px] font-semibold text-ink-200">ArchiveHunt Discord ID source</p>
          <p className="mt-1 text-[9px] leading-relaxed text-ink-500">{!archiveEnabled ? "ArchiveHunt corpus or live lookups are disabled in settings. Enable both to request Discord-ID history and corpus records." : running ? "The Discord-ID corpus request is queued; its result will appear here when the source responds." : "No ArchiveHunt Discord-ID result was recorded in this run. Retry to check the source directly."}</p>
          <button type="button" disabled={running || !onEnableArchiveHunt} onClick={onEnableArchiveHunt} className="focusable mt-2 rounded-lg border border-beam/30 bg-beam/[.08] px-3 py-1.5 font-mono text-[9px] text-beam hover:bg-beam/[.14] disabled:opacity-40">{!archiveEnabled ? "Enable & run Discord-ID source" : "Retry Discord-ID source"}</button>
        </section>}
      </>}
      {tab === "usernames" && (usernames.length ? <section className="overflow-hidden rounded-xl border border-ink-800">
        <header className="border-b border-ink-800 px-3 py-2"><h3 className="text-[11px] font-semibold">Source-reported username history</h3><p className="mt-0.5 text-[9px] text-ink-500">Only fields explicitly labeled as previous or historical usernames are included; corpus mentions are not verified account changes.</p></header>
        <div className="divide-y divide-ink-800">{usernames.map((entry, index) => <div key={`${entry.value}-${entry.source}-${index}`} className="flex items-center gap-3 px-3 py-2"><span className="font-mono text-[9px] text-ink-500">{String(index + 1).padStart(2, "0")}</span><span className="min-w-0 flex-1 break-words font-mono text-[11px] text-ink-100">{entry.value}</span><span className="max-w-40 truncate font-mono text-[8px] text-ink-600">{entry.source}</span></div>)}</div>
      </section> : empty("No historical username fields were returned by the checked sources. The current profile name is not presented as history."))}
      {tab === "avatars" && (avatars.length ? <section className="overflow-hidden rounded-xl border border-ink-800">
        <header className="border-b border-ink-800 px-3 py-2"><h3 className="text-[11px] font-semibold">Source-reported avatar history</h3><p className="mt-0.5 text-[9px] text-ink-500">Only source fields explicitly labeled as previous or historical avatars are included; these references are not independently verified.</p></header>
        <div className="divide-y divide-ink-800">{avatars.map((entry, index) => { const url = safeExternalUrl(entry.value); return <div key={`${entry.value}-${entry.source}-${index}`} className="flex items-center gap-3 px-3 py-2"><span className="font-mono text-[9px] text-ink-500">{String(index + 1).padStart(2, "0")}</span><span className="min-w-0 flex-1 break-words font-mono text-[10px] text-ink-200">{entry.value}</span>{url && <a href={url} target="_blank" rel="noreferrer" className="focusable inline-flex shrink-0 items-center gap-1 text-[9px] text-ink-300 hover:text-white">Open reference <ExternalLink size={9}/></a>}<span className="max-w-32 truncate font-mono text-[8px] text-ink-600">{entry.source}</span></div>})}</div>
      </section> : empty("No historical avatar fields were returned by the checked sources. The current avatar is not presented as history."))}
      {tab === "servers" && (servers.length ? <section className="overflow-hidden rounded-xl border border-ink-800">
        <header className="border-b border-ink-800 px-3 py-2"><h3 className="text-[11px] font-semibold">Server references</h3><p className="mt-0.5 text-[9px] text-ink-500">Public/cache entries and source-labeled corpus mentions are separated conceptually; a corpus match does not confirm membership.</p></header>
        <div className="divide-y divide-ink-800">{servers.map((server, index) => <div key={`${server.name}-${index}`} className="flex items-center gap-3 px-3 py-2"><span className="grid size-7 shrink-0 place-items-center rounded-lg bg-ink-800 font-mono text-[10px] text-ink-300">{String(index + 1).padStart(2, "0")}</span><span className="min-w-0 flex-1 break-words text-[11px] text-ink-100">{server.name}</span><span className="rounded-full border border-ink-700 px-2 py-1 font-mono text-[8px] text-ink-500">{server.kind}</span><span className="max-w-32 truncate font-mono text-[8px] text-ink-600">{server.source}</span></div>)}</div>
      </section> : empty("No server references were returned. This lookup does not inspect private memberships or server activity."))}
      {tab === "accounts" && (accounts.length ? <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">{accounts.map((account, index) => <article key={`${account.platform}-${index}`} className="rounded-xl border border-ink-800 bg-ink-900/50 p-3">
        <p className="font-mono text-[8px] uppercase tracking-wider text-ink-500">{account.platform}</p><p className="mt-1 break-words text-[12px] font-semibold text-ink-100">{account.name}</p>
        {account.url && safeExternalUrl(account.url) && <a href={safeExternalUrl(account.url)} target="_blank" rel="noreferrer" className="focusable mt-2 inline-flex items-center gap-1 text-[9px] text-ink-300 hover:text-white">Open public profile <ExternalLink size={9}/></a>}
      </article>)}</div> : empty("No public connected accounts were returned by the sources that responded."))}
      {tab === "corpus" && (archiveResult ? <div className="grid grid-cols-1 gap-2"><ModuleCard r={archiveResult} /></div> : !archiveEnabled ? <div className="space-y-2">{empty("ArchiveHunt corpus or live lookups are disabled in settings, so no Discord-ID request ran.")}<button type="button" disabled={!onEnableArchiveHunt} onClick={onEnableArchiveHunt} className="focusable mx-auto block rounded-lg border border-beam/30 bg-beam/[.08] px-3 py-1.5 font-mono text-[9px] text-beam hover:bg-beam/[.14]">Enable & run Discord-ID source</button></div> : running ? empty("ArchiveHunt Discord-ID request is queued; waiting for its response.") : <div className="space-y-2">{empty("No ArchiveHunt Discord-ID result was recorded in this run.")}<button type="button" disabled={!onEnableArchiveHunt} onClick={onEnableArchiveHunt} className="focusable mx-auto block rounded-lg border border-beam/30 bg-beam/[.08] px-3 py-1.5 font-mono text-[9px] text-beam hover:bg-beam/[.14]">Retry Discord-ID source</button></div>)}
    </div>
    <footer className="border-t border-ink-800 px-3 py-2 text-[9px] text-ink-500">Public-source snapshot only. Discord messages, voice sessions, private server activity, and private files are not available in this dossier; absence of a result is not proof of absence.</footer>
  </Panel>;
}

/* ---------- dossier card ---------- */
export function ModuleCard({ r }: { r: ModuleResult; index?: number }) {
  if (r.kryptoniteEvidence) return <IntelZEvidenceCard r={r} />;
  if (r.title === "Discord profile lens") return <DiscordLensCards r={r} />;
  if (r.title.startsWith("Breach — ")) return <BreachCard r={r} />;
  if (r.title === "Discord profile") return <DiscordProfileCard r={r} />;
  if (r.title === "Connected accounts") return <ConnectedAccountsCard r={r} />;
  if (r.title === "Possible identity") return <PossibleIdentityCard r={r} />;
  const portrait = r.images?.find(img => /avatar|headshot|portrait/i.test(img.label));
  const extras = (r.images ?? []).filter(img => img !== portrait);
  const renderRows = (rows: ModuleResult["rows"]) => rows.map((row, i) => <ResultKV key={i} k={row.k} v={row.v} mono={row.mono} />);
  const renderLinks = (links: NonNullable<ModuleResult["links"]>) => links.filter(l => safeExternalUrl(l.url)).map((l, i) => <a key={i} href={safeExternalUrl(l.url)} target="_blank" rel="noreferrer" className="focusable text-[11px] text-ink-300 hover:text-ink-100 inline-flex items-center gap-1">{l.label}<ExternalLink size={10} /></a>);
  return <Panel className="overflow-hidden self-start" pad={false}>
    <div>
      <div className="flex items-center gap-2 px-2.5 py-1.5 border-b border-ink-750">
        <h3 className="font-disp font-semibold text-[12px] text-ink-100 flex-1 min-w-0">{r.title}</h3>
        {r.title === "Search pivots" ? <span className="text-[10px] text-ink-400">Search links</span> : <Stamp status={r.status} />}
      </div>
      <div className="p-2.5">
        {r.title === "Search pivots" && <p className="mb-1.5 text-[10px] leading-snug text-ink-400">Suggested web searches—not confirmed matches.</p>}
        <div className="flex gap-3">
          {portrait && safeExternalUrl(portrait.url) && <a href={safeExternalUrl(portrait.url)} target="_blank" rel="noreferrer" className="focusable shrink-0 self-start"><img src={safeExternalUrl(portrait.url)} alt={portrait.label} loading="lazy" className="size-12 rounded-md object-cover" onError={e => { e.currentTarget.style.display = "none"; }} /></a>}
          <div className="min-w-0 flex-1">{renderRows(r.rows)}</div>
        </div>
        {r.note && <p className="mt-2 text-[11px] leading-relaxed text-ink-400">{r.note}</p>}
        {!!r.list?.length && <div className="mt-2 space-y-1 text-xs">
          {r.list.map((item, i) => <p key={i} className="break-words">{item.a}{item.b && <span className="text-ink-400"> — {item.b}</span>}</p>)}
        </div>}
        {!!r.tags?.length && <p className="mt-2 text-[10px] text-ink-400">{r.tags.join(" · ")}</p>}
        {(!!r.links?.length || !!extras.length) && <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
          {renderLinks(r.links ?? [])}
          {extras.filter(img => safeExternalUrl(img.url)).map((img, i) => <a key={i} href={safeExternalUrl(img.url)} target="_blank" rel="noreferrer" className="focusable inline-block"><img src={safeExternalUrl(img.url)} alt={img.label} loading="lazy" className="h-16 max-w-full rounded object-cover" /></a>)}
        </div>}
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="text-[10px] text-ink-500 break-words">Source: {r.source}</span>
        </div>
      </div>
    </div>
  </Panel>;
}

export function PendingCard({ name }: { name: string }) {
  return (
    <Panel className="anim-fade" pad={false}>
      <div className="flex items-center gap-2.5 px-4 h-10 border-b border-ink-750 bg-ink-900/60">
        <span className="font-mono text-[10px] text-ink-500">··</span>
        <span className="font-disp font-medium text-[13px] text-ink-300 truncate">{name}</span>
        <span className="flex-1" />
        <Stamp status="run" />
      </div>
      <div className="p-4 space-y-2">
        <div className="skel h-3 rounded w-3/4" />
        <div className="skel h-3 rounded w-1/2" />
        <div className="skel h-3 rounded w-2/3" />
      </div>
    </Panel>
  );
}

/** Keep primary evidence first and manual search suggestions last, independent
 *  of which network request happened to resolve fastest. */
export function organizeResults(results: ModuleResult[]): ModuleResult[] {
  const priority = (r: ModuleResult) => {
    const title = r.title.toLowerCase();
    if (r.status === "err") return 5;
    if (/search pivots|dork|search links|pattern index/.test(title)) return 4;
    if (/connected accounts/.test(title)) return 3;
    if (/discord profile|^profile$|breach/.test(title)) return 0;
    return 1;
  };
  return results.map((result, index) => ({ result, index }))
    .sort((a, b) => priority(a.result) - priority(b.result) || a.index - b.index)
    .map(({ result }) => result);
}

/* ---------- subject portrait ---------- */
function portraitOf(results: ModuleResult[]): string | null {
  const imgs = results.flatMap((r) => (r.status === "ok" || r.status === "warn") ? (r.images ?? []) : []);
  const avatar = imgs.find((i) => /avatar|headshot|portrait|gravatar/i.test(i.label));
  return (avatar ?? imgs.find((i) => !/banner/i.test(i.label)) ?? imgs[0])?.url ?? null;
}
function bannerOf(results: ModuleResult[]): string | null {
  return results.flatMap((r) => r.images ?? []).find((i) => /banner/i.test(i.label))?.url ?? null;
}

export function SearchPortrait({ results, running, size = 88 }: { results: ModuleResult[]; running: boolean; size?: number }) {
  const url = portraitOf(results);
  return (
    <div data-portrait className="relative shrink-0 rounded-xl border border-ink-600 bg-ink-900 overflow-hidden" style={{ width: size, height: size }}>
      {url ? (
        <a href={safeExternalUrl(url)} target="_blank" rel="noreferrer" className="focusable block size-full" title="Open full portrait">
          <img
            src={safeExternalUrl(url)} alt="target portrait"
            className="size-full object-cover anim-fade"
            onError={(e) => { e.currentTarget.src = seeingEyeLogoUrl; e.currentTarget.onerror = null; }}
          />
        </a>
      ) : running ? (
        <div className="skel size-full" />
      ) : (
        <img src={seeingEyeLogoUrl} alt="no portrait" className="size-full object-cover opacity-40" />
      )}
      {url && <span className="absolute bottom-0 inset-x-0 h-[3px] bg-ink-200/50" />}
    </div>
  );
}

/* ---------- stat row (under the dossier header) ---------- */
function Stat({ label, value, tone }: { label: string; value: string | number; tone?: "amber" | "red" }) {
  return (
    <div className="flex items-baseline gap-1.5">
      <span className={cn(
        "font-disp text-[14px] font-semibold leading-none",
        tone === "amber" ? "text-amberish" : tone === "red" ? "text-danger" : "text-ink-100",
      )}>{value}</span>
      <span className="font-mono text-[9px] uppercase tracking-widest text-ink-500">{label}</span>
    </div>
  );
}

/* ---------- subject dossier header ---------- */
export function ResultsHeader({ record, running, onReset, onRerun }: {
  record: Pick<LookupRecord, "q" | "type" | "ms" | "results">;
  running: boolean;
  onReset: () => void;
  onRerun?: () => void;
}) {
  const { toast, addWatch, watchlist } = useStore();
  const watching = watchlist.some((w) => w.target === record.q);
  const stats = resultStats(record.results);
  const banner = bannerOf(record.results);

  return (
    <div className="relative rounded-xl border border-ink-700 bg-ink-850/90 overflow-hidden mb-3">
      {banner && (
        <div className="absolute inset-0" aria-hidden>
          <img src={safeExternalUrl(banner)} alt="" className="w-full h-full object-cover opacity-20" onError={(e) => { e.currentTarget.style.display = "none"; }} />
          <div className="absolute inset-0 bg-gradient-to-r from-ink-950/95 via-ink-950/80 to-ink-950/55" />
        </div>
      )}
      <div className="relative flex flex-wrap items-center gap-3 p-3">
        <SearchPortrait results={record.results} running={running} size={60} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-disp font-semibold text-[18px] tracking-tight text-ink-100 truncate max-w-[380px]">{record.q}</span>
            <CopyBtn text={record.q} />
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <Tag tone="blue">{TYPE_LABEL[record.type]}</Tag>
            {running
              ? <Tag tone="dim">RUNNING</Tag>
              : record.ms > 0 && <span className="font-mono text-[10px] text-ink-500">{record.ms}ms</span>}
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          {!watching && (
            <Btn kind="line" className="h-7 px-2.5 text-[11px]" onClick={() => addWatch(record.q, record.type)}>
              <Plus size={11} /> Watch
            </Btn>
          )}
          {onRerun && (
            <Btn kind="line" className="h-7 px-2.5 text-[11px]" onClick={onRerun} disabled={running}>
              <RefreshCw size={11} className={running ? "animate-spin" : ""} /> Re-run
            </Btn>
          )}
          <Btn
            kind="line" className="h-7 px-2.5 text-[11px]"
            onClick={() => {
              download(`proxy_${record.q.replace(/[^\w.-]/g, "_")}.json`, JSON.stringify(record, null, 2));
              toast("Report exported as JSON", "ok");
            }}
          >
            <Download size={11} /> Export
          </Btn>
          <Btn kind="ghost" className="h-7 px-2" onClick={onReset} title="New search"><X size={13} /></Btn>
        </div>
      </div>
      {/* stat row — linked accounts / answered sources / corpus records */}
      <div className="relative border-t border-ink-800 px-3 py-2.5 flex flex-wrap items-baseline gap-x-6 gap-y-1.5">
        <Stat label="Linked accounts" value={stats.linked} />
        <Stat label="Sources answered" value={`${stats.answered}/${stats.total}`} />
        <Stat label="Breach records" value={stats.breach} tone={stats.breach > 0 ? "amber" : undefined} />
        <Stat label="Stealer logs" value={stats.stealer} tone={stats.stealer > 0 ? "red" : undefined} />
      </div>
    </div>
  );
}