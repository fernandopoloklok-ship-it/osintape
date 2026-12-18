import { useEffect, useMemo, useState } from "react";
import { Activity, AlertTriangle, AtSign, Database, Layers3, Search, ShieldCheck, Sparkles } from "lucide-react";
import type { BreachResult } from "../../lib/breach";
import type { KryptoniteLookupResult } from "../../lib/kryptonite";
import { cn } from "../../utils/cn";
import LiveSignalGlobe from "../LiveSignalGlobe";
import { ExpandableGraphRecord, sectionOf } from "./ExposureGraphParts";
import LocationBreachMap, { extractBreachLocations } from "./LocationBreachMap";

type SourceNode = { id: string; name: string; records: unknown[]; reported: number; section: "stealer" | "breach" | "social" | "other" };
const sectionColor = { stealer: "#929292", breach: "#bfbfbf", social: "#bdbdbd", other: "#a4a4a4" };
const sectionTitle = { stealer: "Credential corpus", breach: "Breach corpus", social: "Public profile source", other: "Index source" };

function safeSearch(value: unknown): string {
  try { return JSON.stringify(value).toLowerCase(); } catch { return String(value).toLowerCase(); }
}

function AnimatedCount({ value }: { value: number }) {
  const [count, setCount] = useState(0);
  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) { setCount(value); return; }
    const started = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const progress = Math.min(1, (now - started) / 820);
      const eased = 1 - Math.pow(1 - progress, 3);
      setCount(value * eased);
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return <span aria-label={value.toLocaleString()}>{Math.round(count).toLocaleString()}</span>;
}

export default function EmailExposureDashboard({ data, summary, target }: {
  data: KryptoniteLookupResult | null; summary: BreachResult; target: string;
}) {
  const groups = data?.groups ?? [];
  const extras = data?.extras ?? [];
  const nodes: SourceNode[] = useMemo(() => [
    ...groups.map((group, index) => ({
      id: `corpus-${index}-${group.name}`,
      name: group.name,
      records: group.records,
      reported: group.count ?? group.records.length,
      section: sectionOf(group.name, group.records),
    })),
    ...extras.map((extra, index) => ({
      id: `extra-${index}-${extra.name}`,
      name: extra.name,
      records: Array.isArray(extra.value) ? extra.value : [extra.value],
      reported: Array.isArray(extra.value) ? extra.value.length : 1,
      section: sectionOf(extra.name, Array.isArray(extra.value) ? extra.value : [extra.value]),
    })),
  ], [groups, extras]);
  const graphNodes: SourceNode[] = nodes.length ? nodes : [{
    id: "empty-kryptonite", name: "Kryptonite email index", records: [], reported: 0, section: "other",
  }];
  const [selectedId, setSelectedId] = useState(graphNodes[0].id);
  const [filter, setFilter] = useState("");
  useEffect(() => { setSelectedId(graphNodes[0]?.id ?? ""); setFilter(""); }, [data, summary]);
  const selected = graphNodes.find((node) => node.id === selectedId) ?? graphNodes[0];
  const rows = selected.records.filter((record) => !filter || safeSearch(record).includes(filter.trim().toLowerCase()));
  const returnedRows = groups.reduce((total, group) => total + group.records.length, 0);
  const indexedRows = groups.reduce((total, group) => total + (group.count ?? group.records.length), 0);
  const credentialRows = data?.stats?.credentialRows ?? groups.reduce((total, group) => total + group.records.filter((record) => {
    if (!record || typeof record !== "object") return false;
    const row = record as Record<string, unknown>;
    return Object.keys(row).some((key) => /password|passwd|pwd|token|cookie|secret|credential/i.test(key))
      || (Array.isArray(row.redacted) && row.redacted.length > 0);
  }).length, 0);

  const categoryTotals = ["breach", "stealer", "social", "other"].map((section) => {
    const statValue = section === "breach" ? data?.stats?.breaches : section === "stealer" ? data?.stats?.stealer : section === "social" ? data?.stats?.social : data?.stats?.platforms;
    const fallback = groups.filter((group) => sectionOf(group.name, group.records) === section)
      .reduce((total, group) => total + (group.count ?? group.records.length), 0);
    return { id: section, count: typeof statValue === "number" ? statValue : fallback, title: section === "other" ? "Profiles & other" : sectionTitle[section as keyof typeof sectionTitle] };
  });
  const maxCategory = Math.max(1, ...categoryTotals.map((item) => item.count));
  const status = summary.status;
  const statusText = status === "err" ? "Source unavailable" : status === "warn" ? "Records returned · review sources" : "Response received · inspect coverage";
  const rowHeight = 52;
  const graphHeight = Math.max(190, 76 + graphNodes.length * rowHeight);
  const rootY = 38 + ((graphNodes.length - 1) * rowHeight) / 2;
  const maxNode = Math.max(1, ...graphNodes.map((node) => node.records.length));
  const partialCount = data?.partialErrors?.length ?? 0;
  const locations = useMemo(() => extractBreachLocations(data), [data]);
  const locatedRecords = locations.reduce((total, marker) => total + marker.count, 0);

  return (
    <section className="space-y-4" aria-label="Email exposure intelligence report">
      <header className="relative overflow-hidden rounded-2xl border border-ink-700 bg-[radial-gradient(ellipse_at_top_left,rgba(255,255,255,.075),transparent_54%),linear-gradient(130deg,#101010,#070707_72%)] p-4 sm:p-5">
        <div className="pointer-events-none absolute -right-16 -top-24 size-64 rounded-full border border-white/[.04]" />
        <div className="pointer-events-none absolute -right-9 -top-16 size-48 rounded-full border border-white/[.05]" />
        <div className="relative flex flex-wrap items-start gap-3">
          <div className="grid size-10 shrink-0 place-items-center rounded-xl border border-white/10 bg-white/[.04] text-ink-100"><AtSign size={18} /></div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-[9px] uppercase tracking-[.2em] text-ink-500">Exposure intelligence</span>
              <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono text-[9px] uppercase tracking-wider", status === "err" ? "border-danger/30 bg-danger/5 text-danger" : status === "warn" ? "border-amberish/30 bg-amberish/5 text-amberish" : "border-signal/20 bg-signal/5 text-signal")}>
                <span className={cn("size-1.5 rounded-full", status === "err" ? "bg-danger" : status === "warn" ? "bg-amberish" : "bg-signal")} />{statusText}
              </span>
            </div>
            <h2 className="mt-1.5 break-all font-mono text-sm font-medium text-ink-100">{target}</h2>
            <p className="mt-1 text-[11px] leading-relaxed text-ink-400">Email exposure check · source-labeled records · absence from an index is not proof of absence elsewhere.</p>
          </div>
          <div className="flex items-center gap-1.5 rounded-lg border border-ink-700 bg-black/20 px-2.5 py-1.5 font-mono text-[9px] text-ink-400"><Activity size={12} className="text-signal" />REPORT READY</div>
        </div>
        {summary.note && <p className="relative mt-4 border-t border-white/[.06] pt-3 text-[10px] leading-relaxed text-ink-500">{summary.note}</p>}
      </header>

      <div className="grid grid-cols-2 gap-2.5 xl:grid-cols-4">
        {[
          { label: "Rows received", value: returnedRows, icon: Database, note: "record details delivered" },
          { label: "Index count", value: indexedRows, icon: Layers3, note: "reported across corpora" },
          { label: "Corpora", value: groups.length, icon: Activity, note: "separately attributed" },
          { label: "Credential rows", value: credentialRows, icon: ShieldCheck, note: "returned by source" },
        ].map((metric, index) => {
          const Icon = metric.icon;
          return <article key={metric.label} style={{ animationDelay: `${index * 70}ms` }} className="intelz-panel animate-[intelz-enter_420ms_ease-out_both] rounded-xl border border-ink-700 bg-gradient-to-br from-ink-850/80 to-ink-950 p-3 sm:p-4">
            <div className="flex items-center justify-between gap-2"><span className="font-mono text-[9px] uppercase tracking-[.14em] text-ink-500">{metric.label}</span><Icon size={14} className="text-ink-400" /></div>
            <div className="mt-2 font-mono text-2xl font-semibold tabular-nums tracking-tight text-ink-100"><AnimatedCount value={metric.value} /></div>
            <p className="mt-1 text-[9px] text-ink-600">{metric.note}</p>
          </article>;
        })}
      </div>

      <section className="rounded-2xl border border-ink-700 bg-ink-950/80 p-3 sm:p-4" aria-label="Location breaches map">
        <div className="mb-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h3 className="text-xs font-semibold text-ink-100">Location breaches</h3>
          <p className="text-[10px] text-ink-500">Places found in returned records</p>
          <span className="ml-auto font-mono text-[9px] text-ink-500">
            {locatedRecords.toLocaleString()} located record{locatedRecords === 1 ? "" : "s"} · {locations.length} place{locations.length === 1 ? "" : "s"}
          </span>
        </div>
        <LocationBreachMap locations={locations} />
      </section>

      <div className="grid gap-3 xl:grid-cols-[minmax(0,1.55fr)_minmax(260px,.75fr)]">
        <section className="overflow-hidden rounded-2xl border border-ink-700 bg-ink-950/80">
          <div className="flex flex-wrap items-center gap-3 border-b border-ink-800 px-4 py-3">
            <div className="min-w-0 flex-1"><h3 className="text-xs font-semibold text-ink-100">Source relationship map</h3></div>
            <span className="font-mono text-[9px] text-ink-500">{graphNodes.length} node{graphNodes.length === 1 ? "" : "s"}</span>
          </div>
          <div className="overflow-x-auto p-3 sm:p-4">
            <svg viewBox={`0 0 760 ${graphHeight}`} role="group" aria-label={`Interactive source map for ${target}`} className="w-full min-w-[600px]">
              <defs>
                <linearGradient id="email-graph-line" x1="0" x2="1"><stop offset="0" stopColor="#a3a3a3" stopOpacity=".18"/><stop offset="1" stopColor="#dedede" stopOpacity=".7"/></linearGradient>
              </defs>
              {graphNodes.map((node, index) => {
                const y = 38 + index * rowHeight;
                const selectedNode = selected?.id === node.id;
                const color = sectionColor[node.section];
                const rowPct = node.records.length ? Math.max(3, node.records.length / maxNode * 100) : 0;
                const activate = () => setSelectedId(node.id);
                return <g key={node.id} role="button" tabIndex={0} aria-label={`${node.name}, ${node.records.length} returned rows`} aria-pressed={selectedNode}
                  onClick={activate} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); activate(); } }} className="email-source-node cursor-pointer outline-none">
                  <path d={`M 148 ${rootY} C 226 ${rootY}, 226 ${y}, 294 ${y}`} fill="none" stroke="url(#email-graph-line)" strokeWidth={selectedNode ? 2.5 : 1.25} strokeDasharray={status === "err" ? "3 6" : "5 6"} className="email-branch" style={{ animationDelay: `${index * 90}ms` }} />
                  <circle cx="300" cy={y} r={selectedNode ? 9 : 7} fill="#070707" stroke={color} strokeWidth={selectedNode ? 3 : 2} />
                  <text x="322" y={y - 3} fill="#f2f2f2" fontSize="12" fontWeight="600">{node.name.length > 31 ? `${node.name.slice(0, 29)}…` : node.name}</text>
                  <text x="322" y={y + 13} fill="#777777" fontSize="9">{sectionTitle[node.section]} · click to inspect</text>
                  <rect x="570" y={y - 4} width="72" height="7" rx="3.5" fill="#191919" />
                  <rect x="570" y={y - 4} width={72 * rowPct / 100} height="7" rx="3.5" fill={color} fillOpacity=".85" className="origin-left motion-safe:animate-[intelz-bar-grow_700ms_ease-out_both]" style={{ transformOrigin: "left", animationDelay: `${index * 80}ms` }} />
                  <text x="660" y={y + 4} fill={color} fontSize="11" fontWeight="600">{node.records.length.toLocaleString()}</text>
                </g>;
              })}
              <foreignObject x={87} y={rootY - 25} width={50} height={50}>
                <div className="flex size-full items-center justify-center overflow-hidden rounded-full border border-sky-300/25 bg-black/85">
                  <LiveSignalGlobe className="size-full" />
                </div>
              </foreignObject>
            </svg>
          </div>
        </section>

        <aside className="rounded-2xl border border-ink-700 bg-gradient-to-br from-ink-900 to-ink-950 p-4">
          <div className="flex items-center gap-2"><span className="grid size-8 place-items-center rounded-lg bg-white/[.04] text-ink-100"><Sparkles size={15} /></span><div><h3 className="text-xs font-semibold text-ink-100">Record mix</h3><p className="text-[10px] text-ink-500">Index categories returned</p></div></div>
          <div className="mt-5 space-y-4">
            {categoryTotals.map((item, index) => <button key={item.id} type="button" onClick={() => {
              const first = graphNodes.find((node) => node.section === item.id);
              if (first) setSelectedId(first.id);
            }} className="group w-full text-left" style={{ animationDelay: `${index * 60}ms` }}>
              <div className="mb-1.5 flex items-center justify-between gap-2"><span className="text-[10px] text-ink-400 group-hover:text-ink-100">{item.title}</span><span className="font-mono text-[10px] tabular-nums text-ink-200">{item.count.toLocaleString()}</span></div>
              <div className="h-1.5 overflow-hidden rounded-full bg-ink-800"><div className="h-full origin-left rounded-full animate-[intelz-bar-grow_650ms_ease-out_both] transition-[width] duration-500" style={{ width: `${item.count ? Math.max(2, item.count / maxCategory * 100) : 0}%`, backgroundColor: sectionColor[item.id as keyof typeof sectionColor], animationDelay: `${index * 90}ms` }} /></div>
            </button>)}
          </div>
          <div className="mt-5 rounded-xl border border-ink-800 bg-black/20 p-3">
            {partialCount ? <p className="flex gap-2 text-[10px] leading-relaxed text-amberish"><AlertTriangle size={13} className="mt-0.5 shrink-0" />Partial response: {partialCount} upstream branch{partialCount === 1 ? "" : "es"} did not return.</p>
              : status === "err" ? <p className="flex gap-2 text-[10px] leading-relaxed text-danger"><AlertTriangle size={13} className="mt-0.5 shrink-0" />The source did not return data. This is an unavailable check, not a clean result.</p>
              : status === "ok" && returnedRows === 0 ? <p className="flex gap-2 text-[10px] leading-relaxed text-ink-400"><ShieldCheck size={13} className="mt-0.5 shrink-0" />No records were returned by this index for this query.</p>
              : <p className="text-[10px] leading-relaxed text-ink-500">Category totals are reported by the index. Click a category to focus its first source in the graph.</p>}
          </div>
        </aside>
      </div>

      <section className="overflow-hidden rounded-2xl border border-ink-700 bg-ink-900/70">
        <header className="flex flex-wrap items-center gap-3 border-b border-ink-800 px-4 py-3">
          <div className="min-w-0 flex-1"><h3 className="text-xs font-semibold text-ink-100">{selected?.name ?? "Source records"}</h3><p className="mt-0.5 text-[10px] text-ink-500">{selected ? `${selected.records.length.toLocaleString()} rows returned${selected.reported > selected.records.length ? ` · ${selected.reported.toLocaleString()} reported` : ""}` : "Select a source node to explore details"}</p></div>
          <label className="relative block w-full sm:w-56"><Search size={12} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-500"/><input value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="Filter returned fields" className="h-8 w-full rounded-lg border border-ink-700 bg-ink-950 pl-8 pr-3 text-[10px] text-ink-100 placeholder:text-ink-600 focus:border-ink-400 focus:outline-none" /></label>
        </header>
        <div className="max-h-[520px] space-y-1.5 overflow-auto p-3">
          {rows.length ? rows.map((record, index) => <ExpandableGraphRecord key={`${selected.id}:${index}`} record={record} index={index} source={selected.name} />)
            : <div className="grid min-h-28 place-items-center rounded-xl border border-dashed border-ink-800 p-5 text-center"><div><Database size={19} className="mx-auto mb-2 text-ink-600"/><p className="text-xs text-ink-400">{selected.records.length ? "No records match that filter." : "This source returned no row details."}</p><p className="mt-1 text-[10px] text-ink-600">Counts and record details are kept separate; a count alone does not reveal rows.</p></div></div>}
        </div>
      </section>
    </section>
  );
}
