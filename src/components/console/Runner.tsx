import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowUp, Zap } from "lucide-react";
import type { EngineOpts, ModuleResult, SelType } from "../../lib/engine";
import { detectType, extractDiscordId, inviteCode, normalize, planModules, runLookup } from "../../lib/engine";
import { useStore } from "../../lib/store";
import { DiscordDossier, ModuleCard, PendingCard, ResultsHeader, organizeResults } from "./Results";
import { ResultTabs } from "./AnalysisPanel";
import { cn } from "../../utils/cn";
import LookupTraceGraph from "./LookupTraceGraph";

export default function Runner({ type, placeholder, examples, only, label }: {
  type: SelType;
  placeholder: string;
  examples?: string[];
  only?: string[];
  label?: string;
}) {
  const { opts, setOpts, pushEvent, addHistory, bumpSession, reserveLookup } = useStore();
  const [q, setQ] = useState("");
  const [results, setResults] = useState<ModuleResult[]>([]);
  const [meta, setMeta] = useState<{ q: string; type: string; ms: number } | null>(null);
  const [running, setRunning] = useState(false);
  const [planNames, setPlanNames] = useState<string[]>([]);
  const cancelRef = useRef(false);
  const mounted = useRef(true);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; cancelRef.current = true; };
  }, []);

  const invalidHint =
    !q.trim() ? null
    : type === "discord" && !extractDiscordId(q)
      ? "not a valid Discord ID — use a 17–20 digit snowflake, <@mention>, or profile link"
      : type === "invite" && !inviteCode(q)
        ? "not a valid Discord invite — use discord.gg/code or a bare code"
        : null;

  const run = useCallback(async (raw: string, runOpts: EngineOpts = opts) => {
    const query = raw.trim();
    if (!query || running) return;
    if (type === "discord" && !extractDiscordId(query)) return;
    if (type === "invite" && !inviteCode(query)) return;
    if (!(await reserveLookup())) return;
    cancelRef.current = false;
    const t = type === "auto" ? detectType(query) : (type as Exclude<SelType, "auto">);
    const nq = normalize(query, t);
    setPlanNames(planModules(nq, t, runOpts, only).map((m) => m.name));
    setResults([]);
    setMeta({ q: nq, type: t, ms: 0 });
    setRunning(true);
    bumpSession();
    const rec = await runLookup(query, type, runOpts,
      (r) => { if (mounted.current) setResults((rs) => [...rs, r]); },
      (kind, text) => pushEvent(kind, text),
      () => cancelRef.current || !mounted.current,
      only,
    );
    if (!mounted.current) return;
    setRunning(false);
    setMeta({ q: rec.q, type: rec.type, ms: rec.ms });
    if (rec.results.length) addHistory(rec);
  }, [running, type, opts, only, pushEvent, bumpSession, reserveLookup, addHistory]);

  const planType = type === "auto" ? detectType(q.trim() || "0") : type;
  const sourceCount = planModules(q.trim() || "0", planType, opts, only).length;

  return (
    <div>
      <div className="mx-auto max-w-[720px]">
        <div className="zore-card relative overflow-hidden rounded-2xl border border-ink-700 bg-ink-900">
          <div className="flex items-center gap-2.5 pl-4 pr-4 pt-3 pb-2">
            {label && <span className="font-mono text-[10px] uppercase tracking-widest text-ink-500 shrink-0 hidden sm:inline">{label}</span>}
            <input
              ref={inputRef}
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") run(q); if (e.key === "Escape" && running) cancelRef.current = true; }}
              placeholder={placeholder}
              spellCheck={false}
              autoFocus
              className="flex-1 bg-transparent h-10 text-[14px] text-ink-100 placeholder:text-ink-500 min-w-0"
            />
          </div>
          <div className="flex items-center gap-2 border-t border-white/[0.05] px-3 py-2.5">
            <span className="flex items-center gap-1.5 font-mono text-[10.5px] text-ink-500" title="Enabled sources for this selector type">
              <Zap size={11} className="text-beam" /> {sourceCount} {sourceCount === 1 ? "source" : "sources"}
            </span>
            <div className="flex-1" />
            <button
              onClick={() => (running ? (cancelRef.current = true) : run(q))}
              disabled={(!q.trim() && !running) || !!invalidHint}
              className={cn(
                "focusable size-8 rounded-full flex items-center justify-center transition-colors cursor-pointer shrink-0 disabled:opacity-30",
                running ? "bg-ink-600 text-ink-100" : "bg-ink-700 text-ink-100 hover:bg-beam hover:text-white",
              )}
              title={running ? "Cancel run" : "Run lookup"}
            >
              {running ? <span className="block size-2 bg-ink-100 rounded-[4px]" /> : <ArrowUp size={14} strokeWidth={2.5} />}
            </button>
          </div>
        </div>

        {invalidHint && (
          <div className="mt-2.5 text-center font-mono text-[10.5px] text-blood tracking-wide">⚠ {invalidHint}</div>
        )}

        {examples && !meta && (
          <div className="flex flex-wrap items-center justify-center gap-1.5 mt-3.5">
            <span className="font-mono text-[9.5px] text-ink-600 uppercase tracking-widest mr-1">try</span>
            {examples.map((ex) => (
              <button key={ex} onClick={() => { setQ(ex); inputRef.current?.focus(); }}
                className="focusable font-mono text-[10.5px] px-2.5 py-1 rounded-full border border-ink-750 text-ink-400 hover:text-ink-100 hover:border-ink-400 transition-colors cursor-pointer">
                {ex}
              </button>
            ))}
          </div>
        )}
      </div>

      {meta && (
        <div className="mt-6">
          <ResultsHeader
            record={{ q: meta.q, type: meta.type as any, ms: meta.ms, results }}
            running={running}
            onReset={() => { cancelRef.current = true; setMeta(null); setResults([]); setQ(""); }}
            onRerun={() => run(meta.q)}
          />
          <ResultTabs q={meta.q} type={meta.type as SelType} results={results} running={running}>
            {meta.type === "discord" && !only?.some((name) => /discord\s*→\s*roblox/i.test(name)) && <DiscordDossier results={results} target={meta.q} archiveEnabled={opts.breach !== false && opts.live} running={running} onEnableArchiveHunt={() => { const nextOpts = { ...opts, breach: true, live: true }; setOpts(nextOpts); void run(meta.q, nextOpts); }} />}
            <LookupTraceGraph target={meta.q} names={planNames} results={results} running={running} />
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {organizeResults(results).map((r, i) => <ModuleCard key={r.id} r={r} index={i} />)}
              {running && planNames[results.length] && <PendingCard name={planNames[results.length]} />}
            </div>
          </ResultTabs>
        </div>
      )}
    </div>
  );
}