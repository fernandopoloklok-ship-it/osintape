import { useCallback, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { ArrowUp, ArrowRight, AtSign, FolderClosed, SlidersHorizontal, Crosshair, User, ChevronDown, Globe, Server, MessageCircle, Bitcoin, Link2, Bot, Network, Fingerprint, Phone, Search, LayoutGrid } from "lucide-react";
import type { ModuleResult, SelType } from "../../lib/engine";
import { DEFAULT_OPTS, TYPE_LABEL, planModules, runLookup, detectType, normalize } from "../../lib/engine";
import { useStore } from "../../lib/store";
import { Btn, Dot, Tag, Toggle } from "../ui";
import { ModuleCard, PendingCard, ResultsHeader, organizeResults } from "./Results";
import { ResultTabs } from "./AnalysisPanel";
import { cn } from "../../utils/cn";
import LookupTraceGraph from "./LookupTraceGraph";
import LiveSignalGlobe from "../LiveSignalGlobe";

const TYPE_ICONS: Record<string, React.ReactNode> = {
  auto: <Crosshair size={12} />, email: <AtSign size={12} />, username: <User size={12} />, name: <Fingerprint size={12} />, accounts: <Network size={12} />,
  phone: <Phone size={12} />, ip: <Server size={12} />, domain: <Globe size={12} />, discord: <MessageCircle size={12} />,
  invite: <Link2 size={12} />, crypto: <Bitcoin size={12} />,
};
const ALL_TYPES: SelType[] = ["auto", "username", "name", "accounts", "email", "phone", "ip", "domain", "discord", "invite", "crypto"];
const EXAMPLES = ["torvalds", "Ada Lovelace", "8.8.8.8", "+639171234567", "github.com", "175928847299117063"];
const HOME_FEATURES = [
  { icon: Bot, title: "Intel Agent", subtitle: "Route a query conversationally", detail: "Send an identifier and the agent selects a supported lookup type, runs enabled public-source checks, and keeps returned evidence grouped by source.", view: "agent" },
  { icon: Network, title: "Email footprint", subtitle: "Inspect address anchors and hand-offs", detail: "Review the email lookup flow for address anatomy, MX records, Gravatar anchors, and available exposure hand-offs.", view: "email" },
  { icon: Globe, title: "Domain research", subtitle: "Inspect public domain context", detail: "Review supported DNS, registration, and related public-source information in a dedicated view.", view: "domain" },
  { icon: Fingerprint, title: "Breach & password tools", subtitle: "Explore exposure and local hash checks", detail: "The breach workspace includes the interactive email source graph and password hash-prefix check. The full password hash stays in the browser; only the comparison prefix is sent to the public source.", view: "breach" }
];

function HomeScrollReveal({ children, delay = 0 }: { children: ReactNode; delay?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!ref.current) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window)) { setVisible(true); return; }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) { setVisible(true); observer.disconnect(); }
    }, { threshold: 0.14, rootMargin: "0px 0px -28px 0px" });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return <div ref={ref} className={`intelz-home-scroll-reveal ${visible ? "is-visible" : ""}`} style={{ transitionDelay: `${delay}ms` }}>{children}</div>;
}

type HistoryRow = { id: string; q: string; type: string; ts: number; results: ModuleResult[] };

const RANGE_OPTIONS = [
  { v: "weekly" as const, label: "Weekly" },
  { v: "monthly" as const, label: "Monthly" },
  { v: "yearly" as const, label: "Yearly" },
];
const SPANS = { weekly: 7 * 864e5, monthly: 30 * 864e5, yearly: 365 * 864e5 };
const WEEKDAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/* Dashboard grid on the reference layout: Search types, Credits spent,
   Scans and Searches this year — every number computed from this device's
   own lookup history. Flat surfaces, flat pills, no ambient glow. */
type RangeKey = "weekly" | "monthly" | "yearly";
const MONTH_LETTERS = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];

function HomeStats({ history }: { history: HistoryRow[] }) {
  const [typeRange, setTypeRange] = useState<RangeKey>("monthly");
  const [creditRange, setCreditRange] = useState<RangeKey>("weekly");
  const [scanRange, setScanRange] = useState<RangeKey>("monthly");
  const now = Date.now();
  const dayStartOf = (d: Date) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x.getTime(); };
  const within = (span: number) => history.filter((h) => now - h.ts <= span);

  const pills = (value: RangeKey, set: (r: RangeKey) => void) => (
    <div className="flex shrink-0 items-center gap-0.5 rounded-full border border-ink-800 bg-ink-950 p-0.5">
      {RANGE_OPTIONS.map(({ v, label }) => (
        <button
          key={v}
          onClick={() => set(v)}
          className={cn(
            "focusable rounded-full px-2.5 py-1 text-[10.5px] font-medium transition-colors cursor-pointer",
            value === v ? "bg-ink-100 text-ink-950" : "text-ink-400 hover:text-ink-200",
          )}
        >{label}</button>
      ))}
    </div>
  );

  const empty = (text: string) => (
    <div className="flex items-center justify-center gap-2 text-[12px] text-ink-500">
      <LayoutGrid size={13} className="text-ink-600" /> {text}
    </div>
  );

  /* ---- card A: search types ---- */
  const searches = within(SPANS[typeRange]);
  const byType = new Map<string, number>();
  for (const h of searches) {
    const k = TYPE_LABEL[h.type] ?? h.type;
    byType.set(k, (byType.get(k) ?? 0) + 1);
  }
  const typeBreakdown = [...byType.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  const maxType = Math.max(1, ...typeBreakdown.map(([, n]) => n));

  /* ---- card B: credits spent (lookup count in range) ---- */
  const creditsSpent = within(SPANS[creditRange]).length;
  const creditBuckets = (): Array<{ label: string; n: number }> => {
    if (creditRange === "weekly") {
      const today = new Date(); today.setHours(0, 0, 0, 0);
      const mondayOffset = (today.getDay() + 6) % 7;
      const monday = new Date(today); monday.setDate(today.getDate() - mondayOffset);
      return Array.from({ length: 7 }, (_, i) => {
        const d = new Date(monday); d.setDate(monday.getDate() + i);
        const t0 = d.getTime();
        return { label: WEEKDAY_NAMES[d.getDay()], n: history.filter((h) => h.ts >= t0 && h.ts < t0 + 864e5).length };
      });
    }
    if (creditRange === "monthly") {
      return Array.from({ length: 6 }, (_, i) => {
        const start = new Date(); start.setHours(0, 0, 0, 0); start.setDate(start.getDate() - (5 - i) * 5);
        const t0 = start.getTime();
        return { label: String(start.getDate()), n: history.filter((h) => h.ts >= t0 && h.ts < t0 + 5 * 864e5).length };
      });
    }
    const year = new Date().getFullYear();
    return Array.from({ length: 12 }, (_, m) => {
      const t0 = new Date(year, m, 1).getTime();
      const t1 = new Date(year, m + 1, 1).getTime();
      return { label: MONTH_LETTERS[m], n: history.filter((h) => h.ts >= t0 && h.ts < t1).length };
    });
  };
  const cBuckets = creditBuckets();
  const cMax = Math.max(1, ...cBuckets.map((b) => b.n));
  const cTicks = [...new Set([cMax, Math.round(cMax * 2 / 3), Math.round(cMax / 3), 0])];
  const todayLabel = new Date().toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });

  /* ---- card C: scans line over the selected span ---- */
  const scanSeries = (): Array<{ label: string; n: number }> => {
    if (scanRange === "weekly" || scanRange === "monthly") {
      const days = scanRange === "weekly" ? 7 : 30;
      return Array.from({ length: days }, (_, i) => {
        const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - (days - 1 - i));
        const t0 = d.getTime();
        return { label: String(d.getDate()), n: history.filter((h) => h.ts >= t0 && h.ts < t0 + 864e5).length };
      });
    }
    const year = new Date().getFullYear();
    return Array.from({ length: 12 }, (_, m) => {
      const t0 = new Date(year, m, 1).getTime();
      const t1 = new Date(year, m + 1, 1).getTime();
      return { label: MONTH_LETTERS[m], n: history.filter((h) => h.ts >= t0 && h.ts < t1).length };
    });
  };
  const sPoints = scanSeries();
  const sMax = Math.max(1, ...sPoints.map((p) => p.n));
  const sTicks = [...new Set([sMax, Math.round(sMax / 2), 0])];
  const sCount = within(SPANS[scanRange]).length;
  const scanTitle = scanRange === "weekly" ? "Scans last 7 days" : scanRange === "monthly" ? "Scans last 30 days" : "Scans this year";
  const sTickIdx = sPoints.length <= 7
    ? sPoints.map((_, i) => i)
    : [0, 0.2, 0.4, 0.6, 0.8, 1].map((f) => Math.round(f * (sPoints.length - 1)));
  const linePts = sPoints
    .map((p, i) => `${sPoints.length === 1 ? 50 : (i / (sPoints.length - 1)) * 100},${96 - (p.n / sMax) * 88}`)
    .join(" ");

  /* ---- card D: searches this year + streaks + pixel calendar ---- */
  const yearStart = new Date(new Date().getFullYear(), 0, 1).getTime();
  const yearHistory = history.filter((h) => h.ts >= yearStart);
  const activeDays = new Set(history.map((h) => dayStartOf(new Date(h.ts))));
  let currentStreak = 0;
  const cursor = new Date(); cursor.setHours(0, 0, 0, 0);
  if (!activeDays.has(cursor.getTime())) cursor.setDate(cursor.getDate() - 1);
  while (activeDays.has(cursor.getTime())) { currentStreak++; cursor.setDate(cursor.getDate() - 1); }
  const sortedDays = [...activeDays].sort((a, b) => a - b);
  let topStreak = 0;
  let run = 0;
  let prev = 0;
  for (const d of sortedDays) {
    run = prev && Math.round((d - prev) / 864e5) === 1 ? run + 1 : 1;
    topStreak = Math.max(topStreak, run);
    prev = d;
  }
  const dayCounts = new Map<number, number>();
  for (const h of history) {
    const k = dayStartOf(new Date(h.ts));
    dayCounts.set(k, (dayCounts.get(k) ?? 0) + 1);
  }
  let busiest = "None yet";
  if (dayCounts.size) {
    const [best] = [...dayCounts.entries()].sort((a, b) => b[1] - a[1]);
    busiest = new Date(best[0]).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  }
  const yearChips = [
    { value: String(yearHistory.length), label: "Credits spent" },
    { value: `${currentStreak} days`, label: "Current streak" },
    { value: `${topStreak} days`, label: "Top streak" },
    { value: busiest, label: "Busiest day" },
  ];
  // pixel calendar: Monday on/before Jan 1 through Dec 31, Mon..Sun columns
  const gridStart = new Date(yearStart);
  gridStart.setDate(gridStart.getDate() - ((gridStart.getDay() + 6) % 7));
  const gridEnd = new Date(new Date().getFullYear(), 11, 31).getTime();
  const pixelWeeks: number[][] = [];
  for (let t = gridStart.getTime(); t <= gridEnd;) {
    const week: number[] = [];
    for (let i = 0; i < 7; i++) { week.push(t); t += 864e5; }
    pixelWeeks.push(week);
  }

  const card = "rounded-2xl border border-ink-800 bg-ink-900 p-5";

  return (
    <section aria-label="Usage overview" className="mt-8 grid gap-3 md:grid-cols-2">
      {/* A — search types */}
      <div className={`${card} flex min-h-[280px] flex-col`}>
        <div className="flex items-start justify-between gap-3">
          <div className="text-[12.5px] font-medium text-ink-200">Search types</div>
          {pills(typeRange, setTypeRange)}
        </div>
        <div className="flex flex-1 items-center justify-between gap-6 pt-4">
          <div className="shrink-0">
            <div className="font-disp text-[34px] font-semibold leading-none text-white">{searches.length}</div>
            <div className="mt-1.5 text-[11px] text-ink-500">searches</div>
          </div>
          <div className="min-w-0 flex-1">
            {typeBreakdown.length === 0 ? (
              empty("No searches in this range")
            ) : (
              <div className="space-y-2">
                {typeBreakdown.map(([label, n]) => (
                  <div key={label} className="flex items-center gap-2.5">
                    <span className="w-20 shrink-0 truncate text-right text-[10.5px] text-ink-500">{label}</span>
                    <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/[0.05]">
                      <span className="block h-full rounded-full bg-[#8b5cf6]/80" style={{ width: `${(n / maxType) * 100}%` }} />
                    </span>
                    <span className="w-6 shrink-0 font-mono text-[10px] tabular-nums text-ink-400">{n}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* B — credits spent */}
      <div className={`${card} flex min-h-[280px] flex-col`}>
        <div className="flex items-start justify-between gap-3">
          <div className="text-[12.5px] font-medium text-ink-200">Credits spent</div>
          {pills(creditRange, setCreditRange)}
        </div>
        <div className="mt-3 flex items-baseline gap-2">
          <span className="font-disp text-[34px] font-semibold leading-none text-white">{creditsSpent}</span>
          <span className="text-[11px] text-ink-500">{todayLabel}</span>
        </div>
        <div className="relative mt-4 flex h-[150px] flex-1 gap-2">
          <div className="flex w-4 flex-col justify-between pb-5 text-right font-mono text-[9px] text-ink-600">
            {cTicks.map((t) => <span key={t}>{t}</span>)}
          </div>
          <div className="flex flex-1 gap-2">
            {cBuckets.map((b, i) => (
              <div key={i} className="flex h-full flex-1 flex-col items-center gap-1.5">
                <div className="relative w-full flex-1 overflow-hidden rounded-md bg-white/[0.04]">
                  <div
                    className="absolute inset-x-0 bottom-0 rounded-md bg-[#8b5cf6]/85"
                    style={{ height: b.n ? `${Math.max(6, (b.n / cMax) * 100)}%` : "0%" }}
                    title={`${b.n}`}
                  />
                </div>
                <span className="text-[9px] leading-none text-ink-600">{b.label}</span>
              </div>
            ))}
          </div>
          {creditsSpent === 0 && (
            <div className="absolute inset-0 flex items-center justify-center">{empty("No credits spent yet")}</div>
          )}
        </div>
      </div>

      {/* C — scans line */}
      <div className={`${card} flex min-h-[280px] flex-col`}>
        <div className="flex items-start justify-between gap-3">
          <div className="text-[12.5px] font-medium text-ink-200">{scanTitle}</div>
          {pills(scanRange, setScanRange)}
        </div>
        <div className="mt-3 font-disp text-[34px] font-semibold leading-none text-white">{sCount}</div>
        <div className="relative mt-4 flex h-[150px] flex-1 gap-2">
          <div className="flex w-4 flex-col justify-between pb-5 text-right font-mono text-[9px] text-ink-600">
            {sTicks.map((t) => <span key={t}>{t}</span>)}
          </div>
          <div className="relative flex-1 pb-5">
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-x-0 top-0 h-[calc(100%-20px)] w-full" aria-hidden="true">
              <polyline points={linePts} fill="none" stroke="#8b5cf6" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
            </svg>
            <div className="absolute inset-x-0 bottom-0 flex justify-between font-mono text-[9px] text-ink-600">
              {sTickIdx.map((i) => <span key={i}>{sPoints[i]?.label}</span>)}
            </div>
            {sCount === 0 && (
              <div className="absolute inset-x-0 top-0 flex h-[calc(100%-20px)] items-center justify-center">{empty("No scans in this range")}</div>
            )}
          </div>
        </div>
      </div>

      {/* D — searches this year */}
      <div className={`${card} flex min-h-[280px] flex-col`}>
        <div className="text-[12.5px] font-medium text-ink-200">Searches this year</div>
        <div className="mt-3 font-disp text-[34px] font-semibold leading-none text-white">{yearHistory.length}</div>
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {yearChips.map(({ value, label }) => (
            <div key={label} className="rounded-lg border border-ink-800 bg-ink-950 px-3 py-2.5">
              <div className="text-[13px] font-semibold leading-none text-white">{value}</div>
              <div className="mt-1.5 text-[9.5px] leading-none text-ink-500">{label}</div>
            </div>
          ))}
        </div>
        <div className="relative mt-5 flex-1">
          <div className="flex gap-[3px] overflow-hidden" aria-hidden={yearHistory.length > 0 ? undefined : "true"}>
            {pixelWeeks.map((week, wi) => (
              <div key={wi} className="flex flex-col gap-[3px]">
                {week.map((t) => (
                  <span
                    key={t}
                    className={cn(
                      "size-[5px] rounded-[1px]",
                      activeDays.has(t) && t >= yearStart ? "bg-[#8b5cf6]" : "bg-white/[0.05]",
                    )}
                  />
                ))}
              </div>
            ))}
          </div>
          {yearHistory.length === 0 && (
            <div className="absolute inset-0 flex items-center justify-center">
              <span className="rounded-md bg-ink-900/85 px-3 py-1.5 text-[12px] text-ink-500">Each day you search lights a pixel here</span>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

/* Dashboard-first home — the reference app opens on welcome + usage, never a
   statement hero. The hero search lives on its own Search view (⌘K / `/`,
   sidebar Search row); this page is the workspace dashboard. */
export function HomeView() {
  const { history, go, setReplay } = useStore();
  return (
    <div className="min-h-full">
      <div className="w-full mx-auto max-w-[980px] pt-6 pb-12">
        <h1 className="anim-rise font-disp text-[clamp(1.6rem,3.2vw,2.1rem)] font-semibold tracking-tight text-white">
          Welcome back
        </h1>
        <HomeStats history={history} />
        {history.length > 0 && <HomeScrollReveal>
          <section aria-label="Recent lookups" className="mt-10 border-t border-ink-800 pt-5">
            <div className="mb-2 flex items-center justify-between"><h2 className="text-xs font-medium text-ink-300">Recent lookups</h2><button type="button" onClick={() => go("history")} className="focusable rounded-full px-2.5 py-1 text-[9px] text-ink-500 transition-colors hover:bg-ink-850 hover:text-ink-200">View history</button></div>
            <div className="divide-y divide-ink-850">{history.slice(0, 3).map((record) => <button key={record.id} type="button" onClick={() => { setReplay(record); go("search"); }} className="group flex w-full items-center gap-3 rounded-xl px-2.5 py-3 text-left transition-colors hover:bg-ink-900">
              <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-ink-300 transition-colors group-hover:text-white">{record.q}</span><span className="rounded-full bg-ink-800 px-2 py-1 font-mono text-[8px] uppercase tracking-wide text-ink-300">{TYPE_LABEL[record.type]}</span><span className="hidden text-[9px] text-ink-600 sm:inline">{new Date(record.ts).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</span><ArrowRight size={12} className="text-ink-700 transition-transform group-hover:translate-x-0.5 group-hover:text-ink-200"/>
            </button>)}</div>
          </section>
        </HomeScrollReveal>}
        <section aria-labelledby="home-features-heading" className="mt-14 pb-4">
          <HomeScrollReveal>
            <div className="mb-5 flex items-end justify-between gap-4">
              <div><p className="font-mono text-[9px] uppercase tracking-[.14em] text-zinc-200/65">Research tools</p><h2 id="home-features-heading" className="mt-2 text-lg font-medium tracking-tight text-ink-100">Choose a tool</h2></div>
              <span className="pb-0.5 font-mono text-[8px] text-ink-600">Expand for details</span>
            </div>
          </HomeScrollReveal>
          <div className="space-y-2.5">
            {HOME_FEATURES.map(({ icon: Icon, title, subtitle, detail, view }, index) => (
              <HomeScrollReveal key={title} delay={index * 75}>
                <details className="intelz-home-feature group overflow-hidden rounded-2xl border border-ink-800 bg-ink-900 transition-colors open:border-ink-600">
                  <summary className="focusable flex cursor-pointer list-none items-center gap-3 px-4 py-3.5 marker:hidden [&::-webkit-details-marker]:hidden">
                    <span className="grid size-9 shrink-0 place-items-center rounded-xl border border-ink-700 bg-ink-800 text-ink-200"><Icon size={15}/></span>
                    <span className="min-w-0 flex-1"><span className="block text-xs font-medium text-ink-100">{title}</span><span className="mt-1 block text-[10px] text-ink-500">{subtitle}</span></span>
                    <ChevronDown size={14} className="shrink-0 text-ink-500 transition-transform duration-300 group-open:rotate-180 group-open:text-ink-200" />
                  </summary>
                  <div className="intelz-home-feature-content px-4 pb-4 pl-16">
                    <p className="max-w-lg text-[11px] leading-5 text-ink-400">{detail}</p>
                    <button type="button" onClick={() => go(view)} className="focusable mt-3 inline-flex items-center gap-1.5 text-[10px] font-medium text-ink-200 transition-colors hover:text-white">Open {title}<ArrowRight size={12}/></button>
                  </div>
                </details>
              </HomeScrollReveal>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

export default function SearchView() {
  const store = useStore();
  const { opts, setOpts, pushEvent, addHistory, bumpSession, reserveLookup, history, go, replay, setReplay } = store;

  const [q, setQ] = useState("");
  const [forced, setForced] = useState<SelType>("auto");
  const [results, setResults] = useState<ModuleResult[]>([]);
  const [meta, setMeta] = useState<{ q: string; type: string; ms: number } | null>(null);
  const [running, setRunning] = useState(false);
  const [planNames, setPlanNames] = useState<string[]>([]);
  const [pop, setPop] = useState<"filter" | "type" | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);
  const cancelRef = useRef(false);
  const popRef = useRef<HTMLDivElement>(null);
  const typeBtnRef = useRef<HTMLButtonElement | null>(null);
  const typePopRef = useRef<HTMLDivElement | null>(null);
  const [typePos, setTypePos] = useState<{ x: number; y: number } | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; cancelRef.current = true; };
  }, []);

  /* replay from history */
  useEffect(() => {
    if (replay) {
      setQ(replay.q);
      setResults(replay.results);
      setMeta({ q: replay.q, type: replay.type, ms: replay.ms });
      setForced("auto");
    }
  }, [replay]);

  const run = useCallback(async (raw: string, typeOverride?: SelType) => {
    const query = raw.trim();
    if (!query || running || !(await reserveLookup())) return;
    setReplay(null);
    cancelRef.current = false;
    const ft = typeOverride ?? forced;
    const t = ft === "auto" ? detectType(query) : ft;
    const nq = normalize(query, t);
    setPlanNames(planModules(nq, t, opts).map((m) => m.name));
    setResults([]);
    setMeta({ q: nq, type: t, ms: 0 });
    setRunning(true);
    bumpSession();

    const rec = await runLookup(
      query, ft, opts,
      (r) => { if (mounted.current) setResults((rs) => [...rs, r]); },
      (kind, text) => pushEvent(kind, text),
      () => cancelRef.current || !mounted.current,
    );
    if (!mounted.current) return;
    setRunning(false);
    setMeta({ q: rec.q, type: rec.type, ms: rec.ms });
    if (rec.results.length) addHistory(rec);
  }, [running, forced, opts, pushEvent, bumpSession, reserveLookup, addHistory, setReplay]);

  const runRef = useRef(run);
  runRef.current = run;

  /* seed from other views (watchlist re-check, monitor, etc.) */
  useEffect(() => {
    if (store.searchSeed) {
      const seed = store.searchSeed;
      store.clearSeed();
      setQ(seed);
      setForced("auto");
      setTimeout(() => runRef.current(seed, "auto"), 60);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store.searchSeed]);

  /* keyboard */
  useEffect(() => {
    const fn = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      const typing = tag === "INPUT" || tag === "TEXTAREA";
      if ((e.key === "/" && !typing) || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k")) {
        e.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      }
      if (e.key === "Escape") {
        if (cancelRef.current === false && running) {
          cancelRef.current = true;
          pushEvent("warn", "run cancelled by operator");
        }
        setPop(null);
      }
    };
    const focus = () => inputRef.current?.focus();
    window.addEventListener("keydown", fn);
    window.addEventListener("ff-focus-search", focus);
    return () => { window.removeEventListener("keydown", fn); window.removeEventListener("ff-focus-search", focus); };
  }, [running, pushEvent]);

  /* outside click for popovers — the type menu portals to the body, so its
     own element is exempted here and closed by its own handlers instead */
  useEffect(() => {
    const fn = (e: MouseEvent) => {
      if (popRef.current && !popRef.current.contains(e.target as Node) && !typePopRef.current?.contains(e.target as Node)) setPop(null);
    };
    window.addEventListener("mousedown", fn);
    return () => window.removeEventListener("mousedown", fn);
  }, []);

  /* The type menu portals out of the results scroll container (which clips
     its top rows under the topbar) and flips below the trigger whenever the
     space above is too short for the full list. */
  const toggleTypePop = () => {
    if (pop === "type") { setPop(null); return; }
    const el = typeBtnRef.current;
    if (el) {
      const r = el.getBoundingClientRect();
      const h = ALL_TYPES.length * 32 + 12; /* h-8 rows + p-1.5 padding */
      const above = r.top - 8 - h >= 72; /* stay clear of the topbar */
      const y = above ? r.top - 8 - h : Math.min(r.bottom + 8, window.innerHeight - h - 8);
      const x = Math.min(Math.max(8, r.right - 190), window.innerWidth - 198);
      setTypePos({ x, y: Math.max(8, y) });
    } else {
      setTypePos(null);
    }
    setPop("type");
  };

  const hasSession = meta !== null;
  const detected = q.trim() ? (forced === "auto" ? detectType(q) : forced) : null;

  return (
    <div className={cn("min-h-full flex flex-col", !hasSession && "justify-center")}>
      <div className={cn("w-full mx-auto", hasSession ? "max-w-[980px] pt-6" : "max-w-[860px] pb-12")}>

        {!hasSession && (
          /* Statement hero: mark, headline, one-liner — same structure as
             the reference landing, InfoSight's own palette and globe. */
          <section className="anim-rise mb-4 flex flex-col items-center text-center" aria-label="Authorized research workspace">
            <figure className="relative mx-auto aspect-square w-[150px] sm:w-[176px]">
              <LiveSignalGlobe className="absolute inset-0 size-full" scanning={Boolean(q.trim())} />
            </figure>
            <h1 className="font-disp text-balance text-[clamp(1.7rem,4vw,2.6rem)] font-semibold leading-[1.05] tracking-tight text-white">
              See through every alias
            </h1>
            <p className="mx-auto mt-3 max-w-[520px] text-[12.5px] leading-5 text-ink-400">
              Autonomous identity resolution for open-source investigations.
            </p>
          </section>
        )}

        {/* ============ query card ============ */}
        <div className={cn("zore-card relative rounded-3xl border border-ink-700 bg-ink-900", !hasSession && "anim-rise intelz-home-search")} style={!hasSession ? { animationDelay: "0.08s" } : undefined}>
          <div className="flex items-center gap-3 pl-4 pr-3 pt-1">
            <Search size={16} className="shrink-0 text-ink-500" />
            <input
              ref={inputRef}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") run(q); }}
              placeholder="Search email, username, full name, phone number, social accounts, IP…"
              spellCheck={false}
              autoFocus={!hasSession}
              className="flex-1 bg-transparent h-[52px] text-[15px] text-ink-100 placeholder:text-ink-500 min-w-0"
            />
            {detected && (
              <Tag tone="dim" className="hidden sm:inline-flex shrink-0">{TYPE_LABEL[detected]}</Tag>
            )}
          </div>

          <div ref={popRef} className="relative mt-1 flex items-center gap-1 border-t border-white/[0.05] px-3 pb-3 pt-2.5">
            <button
              onClick={() => setPop(pop === "filter" ? null : "filter")}
              className={cn("focusable p-2 rounded-lg transition-colors cursor-pointer", pop === "filter" ? "bg-ink-700 text-ink-100" : "text-ink-400 hover:text-ink-100 hover:bg-ink-750")}
              title="Module filters"
            ><SlidersHorizontal size={14} /></button>

            <button
              onClick={() => go("history")}
              className="focusable flex items-center gap-1.5 px-2 h-8 rounded-lg text-ink-400 hover:text-ink-100 hover:bg-ink-750 transition-colors cursor-pointer"
              title="Saved reports"
            >
              <FolderClosed size={14} />
              <span className="font-mono text-[11px]">{history.length}</span>
            </button>

            <div className="flex-1" />

            {/* type pills */}
            <div className="hidden sm:flex items-center gap-1">
              {(["auto", "email", "username", "accounts", "phone"] as SelType[]).map((t) => (
                <button
                  key={t} onClick={() => setForced(t)}
                  className={cn(
                    "focusable flex items-center gap-1.5 h-8 px-3 rounded-lg text-[12px] font-medium transition-colors cursor-pointer",
                    forced === t ? "bg-ink-700 text-ink-100 border border-ink-500" : "text-ink-400 hover:text-ink-200 border border-transparent",
                  )}
                >
                  {TYPE_ICONS[t]} {TYPE_LABEL[t]}
                </button>
              ))}
              <button
                ref={typeBtnRef}
                onClick={toggleTypePop}
                className={cn(
                  "focusable flex items-center h-8 px-1.5 rounded-lg transition-colors cursor-pointer",
                  !(["auto", "email", "username", "accounts", "phone"] as SelType[]).includes(forced) ? "bg-ink-700 text-ink-100 border border-ink-500" : "text-ink-400 hover:text-ink-200",
                )}
                title="More selector types"
              >
                {!["auto", "email", "username"].includes(forced)
                  ? <span className="flex items-center gap-1.5 text-[12px] font-medium px-1">{TYPE_ICONS[forced]} {TYPE_LABEL[forced]}</span>
                  : <ChevronDown size={13} />}
              </button>
            </div>

            {/* submit */}
            <button
              onClick={() => (running ? (cancelRef.current = true) : run(q))}
              disabled={!q.trim() && !running}
              className={cn(
                "focusable ml-1.5 size-9 rounded-full flex items-center justify-center transition-colors cursor-pointer shrink-0 disabled:opacity-30 disabled:cursor-not-allowed",
                running ? "bg-ink-600 text-ink-100 hover:bg-ink-500" : "bg-ink-700 text-ink-100 hover:bg-beam hover:text-white",
              )}
              title={running ? "Cancel run" : "Run lookup"}
            >
              {running ? <span className="block size-2.5 bg-ink-100 rounded-[4px]" /> : <ArrowUp size={16} strokeWidth={2.5} />}
            </button>

            {/* filter popover */}
            {pop === "filter" && (
              <div className="absolute left-2 bottom-[46px] z-30 w-[260px] anim-card rounded-xl border border-ink-600 bg-ink-850 shadow-2xl shadow-black/70 p-4">
                <div className="sm:hidden mb-4">
                  <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-ink-400 mb-2">Selector type</div>
                  <div className="grid grid-cols-2 gap-1">
                    {ALL_TYPES.map((t) => (
                      <button key={t} onClick={() => setForced(t)}
                        className={cn(
                          "focusable flex items-center gap-1.5 px-2 h-7 rounded-md text-[11px] cursor-pointer",
                          forced === t ? "bg-ink-700 text-ink-100" : "text-ink-400 hover:text-ink-200",
                        )}>
                        {TYPE_ICONS[t]} {TYPE_LABEL[t]}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-ink-400 mb-3">Module groups</div>
                <div className="space-y-3">
                  <Toggle on={opts.live} onChange={(b) => setOpts({ ...opts, live: b })} label="Live public sources" />
                  <Toggle on={opts.index} onChange={(b) => setOpts({ ...opts, index: b })} label="Manual profile pivots (not probed)" />
                  <Toggle on={opts.pivots} onChange={(b) => setOpts({ ...opts, pivots: b })} label="Dorks & pivot hand-offs" />
                  <Toggle on={opts.breach !== false} onChange={(b) => setOpts({ ...opts, breach: b })} label="InfoSight email source" />
                </div>
                <div className="mt-4 pt-3 border-t border-ink-750 flex items-center justify-between">
                  <span className="font-mono text-[9.5px] text-ink-500">zero-contact enforced</span>
                  <Btn kind="ghost" className="h-6 px-2 text-[10.5px]" onClick={() => setOpts(DEFAULT_OPTS)}>Reset</Btn>
                </div>
              </div>
            )}

            {/* type popover */}
            {pop === "type" && typePos && createPortal(
              <div
                ref={typePopRef}
                style={{ position: "fixed", left: typePos.x, top: typePos.y, width: 190 }}
                className="z-[1000] anim-card rounded-xl border border-ink-600 bg-ink-850 shadow-2xl shadow-black/70 p-1.5"
              >
                {ALL_TYPES.map((t) => (
                  <button
                    key={t} onClick={() => { setForced(t); setPop(null); }}
                    className={cn(
                      "focusable w-full flex items-center gap-2.5 px-2.5 h-8 rounded-md text-[12px] transition-colors cursor-pointer",
                      forced === t ? "bg-ink-700 text-ink-100" : "text-ink-300 hover:bg-ink-750 hover:text-ink-100",
                    )}
                  >
                    {TYPE_ICONS[t]} {TYPE_LABEL[t]}
                    {forced === t && <Dot status="ok" className="ml-auto" />}
                  </button>
                ))}
              </div>,
              document.body,
            )}
          </div>

        </div>

        {/* under-card meta */}
        {!hasSession && (
          <>
            <div className="anim-fade flex items-center justify-center gap-2 mt-4 font-mono text-[10.5px] text-ink-500" style={{ animationDelay: "0.15s" }}>
              <kbd className="px-1.5 py-0.5 rounded-md border border-ink-700 bg-ink-850 text-[9.5px]">↵</kbd>
              to search
            </div>
            <div className="anim-fade flex flex-wrap items-center justify-center gap-1.5 mt-6" style={{ animationDelay: "0.22s" }}>
              <span className="font-mono text-[9.5px] text-ink-600 uppercase tracking-widest mr-1">try</span>
              {EXAMPLES.map((ex) => (
                <button
                  key={ex} onClick={() => { setQ(ex); inputRef.current?.focus(); }}
                  className="focusable font-mono text-[10.5px] px-3 py-1.5 rounded-full border border-ink-700 bg-ink-900 text-ink-400 hover:text-ink-100 hover:border-ink-500 transition-all cursor-pointer"
                >{ex}</button>
              ))}
            </div>
          </>
        )}

        {/* ============ results ============ */}
        {hasSession && meta && (
          <div className="mt-6 pb-10">
            <ResultsHeader
              record={{ q: meta.q, type: meta.type as any, ms: meta.ms, results }}
              running={running}
              onReset={() => { cancelRef.current = true; setMeta(null); setResults([]); setQ(""); setReplay(null); setTimeout(() => inputRef.current?.focus(), 50); }}
              onRerun={() => run(meta.q)}
            />
            <ResultTabs q={meta.q} type={meta.type as SelType} results={results} running={running}>
              <LookupTraceGraph target={meta.q} names={planNames} results={results} running={running} />
              <div className="grid grid-cols-1 md:grid-cols-2 items-start gap-2">
                {organizeResults(results).map((r, i) => <ModuleCard key={r.id} r={r} index={i} />)}
                {running && planNames[results.length] && <PendingCard name={planNames[results.length]} />}
              </div>
              {running && (
                <div className="mt-4 font-mono text-[10.5px] text-ink-500 flex items-center gap-2">
                  <Dot status="run" /> module {Math.min(results.length + 1, planNames.length)}/{planNames.length} · esc to cancel
                </div>
              )}
            </ResultTabs>
          </div>
        )}
      </div>
    </div>
  );
}