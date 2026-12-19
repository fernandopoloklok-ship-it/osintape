/**
 * Results tabs — the tabbed workspace: Overview · Profiles · Activity ·
 * Exposure · Analysis.
 *
 * Overview is the full module grid (children). Profiles / Activity /
 * Exposure slice that grid by src/lib/result-tabs.ts's classifier and
 * show live counts. Analysis runs the AI over the finished lookup
 * (src/lib/ai.ts → /api/ai) and renders its plain-text report:
 * Summary · Exposure · Candidates · Notable · Next steps.
 *
 * The analysis launches the first time the tab is opened for a set of
 * results and survives tab switches; a new run (new results reference)
 * resets it. Running lookups can't be analyzed — the tab says so instead
 * of reporting stale state.
 */

import { useEffect, useRef, useState, type ReactNode } from "react";
import { RefreshCw, Sparkles } from "lucide-react";
import { runAnalysis } from "../../lib/ai";
import { tabOf } from "../../lib/result-tabs";
import { TYPE_LABEL, type ModuleResult, type SelType } from "../../lib/engine";
import { ModuleCard, organizeResults } from "./Results";
import { Dot } from "../ui";

type TabKey = "overview" | "profiles" | "activity" | "exposure" | "analysis";

const CONTENT_TABS: Array<{ key: Exclude<TabKey, "overview" | "analysis">; label: string }> = [
  { key: "profiles", label: "Profiles" },
  { key: "activity", label: "Activity" },
  { key: "exposure", label: "Exposure" },
];

type Status = "idle" | "loading" | "done" | "error";

interface AnalysisState {
  for: ModuleResult[] | null;
  status: Status;
  text: string;
  error: string;
}

const IDLE: AnalysisState = { for: null, status: "idle", text: "", error: "" };

export function ResultTabs({ q, type, results, running, children }: {
  q: string;
  type: SelType;
  results: ModuleResult[];
  running: boolean;
  children: ReactNode;
}) {
  const [tab, setTab] = useState<TabKey>("overview");
  const [state, setState] = useState<AnalysisState>(IDLE);
  const seq = useRef(0);

  const ready = !running && results.length > 0;

  const counts: Record<Exclude<TabKey, "overview" | "analysis">, number> = { profiles: 0, activity: 0, exposure: 0 };
  for (const mod of results) {
    const bucket = tabOf(mod);
    if (bucket) counts[bucket]++;
  }
  const filtered = tab !== "overview" && tab !== "analysis"
    ? organizeResults(results.filter((mod) => tabOf(mod) === tab))
    : [];

  const launch = () => {
    const id = ++seq.current;
    setState({ for: results, status: "loading", text: "", error: "" });
    runAnalysis({ q, selector: TYPE_LABEL[type] ?? type, results })
      .then((text) => { if (seq.current === id) setState({ for: results, status: "done", text, error: "" }); })
      .catch((err: unknown) => {
        if (seq.current === id) {
          setState({ for: results, status: "error", text: "", error: err instanceof Error ? err.message : "Analysis failed." });
        }
      });
  };

  useEffect(() => {
    if (tab !== "analysis" || !ready) return;
    if (state.for === results && state.status !== "idle") return;
    launch();
    // `state` is read for the guard only; `results` identity drives launches.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, ready, results]);

  const tabCls = (active: boolean) =>
    `flex items-center gap-1.5 pb-2 -mb-px border-b-2 font-mono text-[10px] uppercase tracking-widest transition-colors ${
      active ? "border-blood text-ink-100" : "border-transparent text-ink-500 hover:text-ink-300"
    }`;

  return (
    <div className="mt-3">
      <div className="flex items-center gap-4 border-b border-ink-800" role="tablist">
        <button role="tab" aria-selected={tab === "overview"} className={tabCls(tab === "overview")} onClick={() => setTab("overview")}>
          Overview <span className="text-ink-500 normal-case tracking-normal">({results.length})</span>
        </button>
        {CONTENT_TABS.map(({ key, label }) => (
          <button
            key={key}
            role="tab"
            aria-selected={tab === key}
            className={tabCls(tab === key)}
            onClick={() => setTab(key)}
            title={counts[key] ? undefined : "no modules in this category for this run"}
          >
            {label} <span className="text-ink-500 normal-case tracking-normal">({counts[key]})</span>
          </button>
        ))}
        <button
          role="tab"
          aria-selected={tab === "analysis"}
          className={tabCls(tab === "analysis")}
          onClick={() => setTab("analysis")}
          disabled={!ready && tab !== "analysis"}
          title={ready ? undefined : "runs finish first"}
        >
          <Sparkles size={11} aria-hidden />
          Analysis
        </button>
      </div>
      <div className="mt-3" role="tabpanel">
        {tab === "overview" && children}
        {tab !== "overview" && tab !== "analysis" && (filtered.length ? (
          <div className="grid grid-cols-1 md:grid-cols-2 items-start gap-2">
            {filtered.map((mod, i) => <ModuleCard key={mod.id} r={mod} index={i} />)}
          </div>
        ) : (
          <div className="rounded-xl border border-ink-700 bg-ink-850/90 px-4 py-6 text-center">
            <p className="text-[12px] text-ink-400">
              No {CONTENT_TABS.find((entry) => entry.key === tab)?.label} modules in this run.
            </p>
            <p className="mt-1 font-mono text-[10px] text-ink-600">Overview holds every module that ran.</p>
          </div>
        ))}
        {tab === "analysis" && (
          <AnalysisPanel
            state={state}
            target={q}
            selector={TYPE_LABEL[type] ?? type}
            count={results.length}
            ready={ready}
            onRetry={launch}
          />
        )}
      </div>
    </div>
  );
}

function AnalysisPanel({ state, target, selector, count, ready, onRetry }: {
  state: AnalysisState;
  target: string;
  selector: string;
  count: number;
  ready: boolean;
  onRetry: () => void;
}) {
  if (!ready && state.status === "idle") {
    return (
      <Shell target={target} selector={selector}>
        <p className="text-[12px] text-ink-400">
          {count > 0 ? "The lookup is still running — Analysis opens when every module answers."
            : "No results to analyze yet — run a lookup first."}
        </p>
      </Shell>
    );
  }

  if (state.status === "loading") {
    return (
      <Shell target={target} selector={selector}>
        <div className="flex items-center gap-2">
          <Dot status="run" />
          <span className="text-[12px] text-ink-300">Analyzing {count} module{count === 1 ? "" : "s"} from this lookup…</span>
        </div>
      </Shell>
    );
  }

  if (state.status === "error") {
    return (
      <Shell target={target} selector={selector}>
        <div className="flex items-start gap-2">
          <Dot status="err" />
          <div className="min-w-0">
            <p className="text-[12px] text-ink-300">{state.error}</p>
            <button className="mt-2 inline-flex items-center gap-1.5 rounded-md border border-ink-700 px-2.5 py-1 font-mono text-[10px] uppercase tracking-widest text-ink-300 hover:text-ink-100" onClick={onRetry}>
              <RefreshCw size={11} aria-hidden /> Retry
            </button>
          </div>
        </div>
      </Shell>
    );
  }

  return (
    <Shell target={target} selector={selector}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Dot status="ok" />
          <span className="font-mono text-[10px] uppercase tracking-widest text-ink-400">Generated from this run's records</span>
        </div>
        <button className="inline-flex items-center gap-1.5 rounded-md border border-ink-700 px-2.5 py-1 font-mono text-[10px] uppercase tracking-widest text-ink-300 hover:text-ink-100" onClick={onRetry}>
          <RefreshCw size={11} aria-hidden /> Regenerate
        </button>
      </div>
      <AnalysisText text={state.text} />
      <p className="mt-3 border-t border-ink-800 pt-2 text-[11px] text-ink-500">
        Written only from the records this lookup returned — nothing is invented. Verify before acting.
      </p>
    </Shell>
  );
}

function Shell({ target, selector, children }: { target?: string; selector?: string; children: ReactNode }) {
  return (
    <div className="rounded-xl border border-ink-700 bg-ink-850/90 p-4">
      <div className="mb-3 flex items-center gap-2">
        <Sparkles size={13} className="text-ink-400" aria-hidden />
        <span className="font-mono text-[10px] uppercase tracking-widest text-ink-400">Analysis</span>
        {target && (
          <span className="truncate font-mono text-[10px] text-ink-500">
            · {target}{selector ? ` (${selector})` : ""}
          </span>
        )}
      </div>
      {children}
    </div>
  );
}

/** Plain-text renderer: "## " headers, "- " bullets, **bold** spans. */
function AnalysisText({ text }: { text: string }) {
  const lines = text.split("\n");
  return (
    <div className="space-y-1.5 text-[12.5px] leading-relaxed text-ink-200">
      {lines.map((raw, i) => {
        const line = raw.trimEnd();
        if (!line.trim()) return null;
        const heading = line.match(/^#{1,4}\s+(.*)$/);
        if (heading) {
          return (
            <h4 key={i} className="mt-3 font-mono text-[10px] uppercase tracking-widest text-ink-400 first:mt-0">
              {heading[1]}
            </h4>
          );
        }
        const bullet = line.match(/^\s*(?:[-*•]|\d+[.)])\s+(.*)$/);
        const content = bullet ? bullet[1] : line;
        return (
          <p key={i} className={bullet ? "relative pl-3.5" : undefined}>
            {bullet && <span className="absolute left-0 text-ink-500" aria-hidden>–</span>}
            <Bold text={content} />
          </p>
        );
      })}
    </div>
  );
}

function Bold({ text }: { text: string }) {
  const parts = text.split(/\*\*([^*]+)\*\*/g);
  return (
    <>
      {parts.map((part, i) =>
        i % 2 === 1
          ? <strong key={i} className="font-medium text-ink-100">{part}</strong>
          : <span key={i}>{part}</span>,
      )}
    </>
  );
}
