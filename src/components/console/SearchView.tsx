import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowUp, AtSign, FolderClosed, SlidersHorizontal, Crosshair, User, ChevronDown, Globe, Server, MessageCircle, Bitcoin, Link2 } from "lucide-react";
import type { ModuleResult, SelType } from "../../lib/engine";
import { DEFAULT_OPTS, TYPE_LABEL, planModules, runLookup, detectType, normalize } from "../../lib/engine";
import { useStore } from "../../lib/store";
import { Btn, Dot, Tag, Toggle } from "../ui";
import { ModuleCard, PendingCard, ResultsHeader, organizeResults } from "./Results";
import { cn } from "../../utils/cn";
import LookupTraceGraph from "./LookupTraceGraph";

const TYPE_ICONS: Record<string, React.ReactNode> = {
  auto: <Crosshair size={12} />, email: <AtSign size={12} />, username: <User size={12} />,
  ip: <Server size={12} />, domain: <Globe size={12} />, discord: <MessageCircle size={12} />,
  invite: <Link2 size={12} />, crypto: <Bitcoin size={12} />,
};
const ALL_TYPES: SelType[] = ["auto", "username", "email", "ip", "domain", "discord", "invite", "crypto"];
const EXAMPLES = ["torvalds", "8.8.8.8", "github.com", "175928847299117063"];

export default function SearchView() {
  const store = useStore();
  const { opts, setOpts, pushEvent, addHistory, bumpSession, history, go, replay, setReplay } = store;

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
    if (!query || running) return;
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
  }, [running, forced, opts, pushEvent, bumpSession, addHistory, setReplay]);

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

  /* outside click for popovers */
  useEffect(() => {
    const fn = (e: MouseEvent) => {
      if (popRef.current && !popRef.current.contains(e.target as Node)) setPop(null);
    };
    window.addEventListener("mousedown", fn);
    return () => window.removeEventListener("mousedown", fn);
  }, []);

  const hasSession = meta !== null;
  const detected = q.trim() ? (forced === "auto" ? detectType(q) : forced) : null;

  return (
    <div className={cn("min-h-full flex flex-col", !hasSession && "justify-center")}>
      <div className={cn("w-full mx-auto", hasSession ? "max-w-[980px] pt-6" : "max-w-[660px] pb-16")}>

        {!hasSession && (
          <h1 className="anim-rise font-disp font-semibold tracking-tight text-center text-[clamp(1.5rem,3.4vw,2.15rem)] mb-8">
            What would you like to investigate?
          </h1>
        )}

        {/* ============ query card ============ */}
        <div className={cn("relative rounded-2xl border border-ink-700 bg-ink-850/90 backdrop-blur-md", !hasSession && "anim-rise")} style={!hasSession ? { animationDelay: "0.08s" } : undefined}>
          <div className="flex items-center gap-2 pl-5 pr-3 pt-1">
            <input
              ref={inputRef}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") run(q); }}
              placeholder="Search email, username, IP…"
              spellCheck={false}
              autoFocus={!hasSession}
              className="flex-1 bg-transparent h-[52px] text-[15px] text-ink-100 placeholder:text-ink-500 min-w-0"
            />
            {detected && (
              <Tag tone="dim" className="hidden sm:inline-flex shrink-0">{TYPE_LABEL[detected]}</Tag>
            )}
          </div>

          <div ref={popRef} className="relative flex items-center gap-1 px-3 pb-3">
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
              {(["auto", "email", "username"] as SelType[]).map((t) => (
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
                onClick={() => setPop(pop === "type" ? null : "type")}
                className={cn(
                  "focusable flex items-center h-8 px-1.5 rounded-lg transition-colors cursor-pointer",
                  !["auto", "email", "username"].includes(forced) ? "bg-ink-700 text-ink-100 border border-ink-500" : "text-ink-400 hover:text-ink-200",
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
                running ? "bg-ink-600 text-ink-100 hover:bg-ink-500" : "bg-ink-100 text-ink-950 hover:bg-blood hover:text-ink-100",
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
                  <Toggle on={opts.index} onChange={(b) => setOpts({ ...opts, index: b })} label="Presence pattern index" />
                  <Toggle on={opts.pivots} onChange={(b) => setOpts({ ...opts, pivots: b })} label="Dorks & pivot hand-offs" />
                  <Toggle on={opts.breach !== false} onChange={(b) => setOpts({ ...opts, breach: b })} label="Kryptonite email source" />
                </div>
                <div className="mt-4 pt-3 border-t border-ink-750 flex items-center justify-between">
                  <span className="font-mono text-[9.5px] text-ink-500">zero-contact enforced</span>
                  <Btn kind="ghost" className="h-6 px-2 text-[10.5px]" onClick={() => setOpts(DEFAULT_OPTS)}>Reset</Btn>
                </div>
              </div>
            )}

            {/* type popover */}
            {pop === "type" && (
              <div className="absolute right-12 bottom-[46px] z-30 w-[190px] anim-card rounded-xl border border-ink-600 bg-ink-850 shadow-2xl shadow-black/70 p-1.5">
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
              </div>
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
                  className="focusable font-mono text-[10.5px] px-2 py-1 rounded-md border border-ink-750 text-ink-400 hover:text-ink-100 hover:border-ink-400 transition-colors cursor-pointer"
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
          </div>
        )}
      </div>
    </div>
  );
}