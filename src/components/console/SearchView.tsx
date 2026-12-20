import { useCallback, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { ArrowUp, ArrowRight, AtSign, FolderClosed, SlidersHorizontal, Crosshair, User, ChevronDown, Globe, Server, MessageCircle, Bitcoin, Link2, Bot, Network, Fingerprint, Phone, Search, LayoutGrid, Database, CalendarDays, Zap } from "lucide-react";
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
const DAY_LABELS = ["S", "M", "T", "W", "T", "F", "S"];
const WEEKDAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/* Dashboard grid in the reference layout: two chart cards over four stat
   tiles, every number computed from this device's own lookup history. */
function HomeStats({ history }: { history: HistoryRow[] }) {
  const [range, setRange] = useState<"weekly" | "monthly" | "yearly">("weekly");
  const now = Date.now();
  const inRange = history.filter((h) => now - h.ts <= SPANS[range]);
  const recordsInRange = inRange.reduce((n, h) => n + h.results.length, 0);

  const bucket = (value: (h: HistoryRow) => number) =>
    Array.from({ length: 7 }, (_, i) => {
      const start = new Date();
      start.setHours(0, 0, 0, 0);
      start.setDate(start.getDate() - (6 - i));
      const t0 = start.getTime();
      return {
        label: DAY_LABELS[start.getDay()],
        n: history.filter((h) => h.ts >= t0 && h.ts < t0 + 864e5).reduce((acc, h) => acc + value(h), 0),
      };
    });

  const lookupDays = bucket(() => 1);
  const recordDays = bucket((h) => h.results.length);
  const maxLookups = Math.max(1, ...lookupDays.map((d) => d.n));
  const maxRecords = Math.max(1, ...recordDays.map((d) => d.n));

  const weekdayHits = Array<number>(7).fill(0);
  for (const h of history) weekdayHits[new Date(h.ts).getDay()] += 1;
  const busiest = history.length ? WEEKDAY_NAMES[weekdayHits.indexOf(Math.max(...weekdayHits))] : "\u2014";

  const tiles = [
    { icon: Search, label: "Lookups total", value: String(history.length) },
    { icon: LayoutGrid, label: "Last 7 days", value: String(history.filter((h) => now - h.ts <= SPANS.weekly).length) },
    { icon: Database, label: "Sources hit", value: String(history.reduce((n, h) => n + h.results.length, 0)) },
    { icon: CalendarDays, label: "Busiest day", value: busiest },
  ];

  const rangePills = (
    <div className="flex shrink-0 items-center gap-0.5 rounded-full border border-ink-800 bg-ink-950 p-0.5">
      {RANGE_OPTIONS.map(({ v, label }) => (
        <button
          key={v}
          onClick={() => setRange(v)}
          className={cn(
            "focusable rounded-full px-2.5 py-1 text-[10.5px] font-medium transition-colors cursor-pointer",
            range === v ? "bg-[#8b5cf6] text-white shadow-[0_0_14px_rgba(139,92,246,0.35)]" : "text-ink-400 hover:text-ink-200",
          )}
        >{label}</button>
      ))}
    </div>
  );

  const chart = (days: Array<{ label: string; n: number }>, max: number, tone: "gray" | "beam") => (
    <div className="mt-4 flex h-[112px] items-end gap-2">
      {days.map((d, i) => (
        <div key={i} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5">
          <div className="flex w-full flex-1 items-end">
            <div
              className={cn(
                "w-full rounded-t transition-[height]",
                d.n
                  ? tone === "beam" ? "bg-beam/75 hover:bg-beam" : "bg-ink-600 hover:bg-ink-500"
                  : "bg-white/[0.03]",
              )}
              style={{ height: d.n ? `${Math.max(12, (d.n / max) * 100)}%` : "100%" }}
              title={`${d.n}`}
            />
          </div>
          <span className="text-[9px] leading-none text-ink-600">{d.label}</span>
        </div>
      ))}
    </div>
  );

  const rangeWord = range === "weekly" ? "this week" : range === "monthly" ? "this month" : "this year";

  return (
    <section aria-label="Usage overview" className="mt-10 grid gap-3 md:grid-cols-2">
      <div className="rounded-2xl border border-ink-800 bg-ink-900 p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[12.5px] font-medium text-ink-200">Lookups</div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="font-disp text-[34px] font-semibold leading-none text-white">{inRange.length}</span>
              <span className="text-[11px] text-ink-500">{rangeWord}</span>
            </div>
          </div>
          {rangePills}
        </div>
        {inRange.length === 0 && (
          <div className="mt-4 flex items-center justify-center gap-2 text-[12px] text-ink-500">
            <LayoutGrid size={13} className="text-ink-600" /> No lookups in this range
          </div>
        )}
        {chart(lookupDays, maxLookups, "gray")}
      </div>

      <div className="rounded-2xl border border-ink-800 bg-ink-900 p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-[12.5px] font-medium text-ink-200">Sources hit</div>
            <div className="mt-2 flex items-baseline gap-2">
              <span className="font-disp text-[34px] font-semibold leading-none text-white">{recordsInRange}</span>
              <span className="text-[11px] text-ink-500">{rangeWord}</span>
            </div>
          </div>
          <span className="flex shrink-0 items-center gap-1.5 rounded-full border border-ink-800 bg-ink-950 px-2.5 py-1 font-mono text-[9.5px] text-ink-500">
            <Zap size={10} className="text-beam" /> modules returned
          </span>
        </div>
        {recordsInRange === 0 && (
          <div className="mt-4 flex items-center justify-center gap-2 text-[12px] text-ink-500">
            <LayoutGrid size={13} className="text-ink-600" /> No sources answered in this range
          </div>
        )}
        {chart(recordDays, maxRecords, "beam")}
      </div>

      <div className="grid grid-cols-2 gap-3 md:col-span-2 lg:grid-cols-4">
        {tiles.map(({ icon: Icon, label, value }) => (
          <div key={label} className="rounded-2xl border border-ink-800 bg-ink-900 p-4">
            <span className="grid size-8 place-items-center rounded-lg border border-ink-700 bg-ink-850 text-ink-300">
              <Icon size={14} />
            </span>
            <div className="mt-3 text-[11px] text-ink-500">{label}</div>
            <div className="mt-1 font-disp text-[24px] font-semibold leading-none text-white">{value}</div>
          </div>
        ))}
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