import { useEffect, useState } from "react";
import type { ModuleResult } from "../../lib/engine";
import LiveSignalGlobe from "../LiveSignalGlobe";
import { cn } from "../../utils/cn";

export default function LookupTraceGraph({ target, names, results, running }: {
  target: string; names: string[]; results: ModuleResult[]; running: boolean;
}) {
  const [selected, setSelected] = useState<number | null>(null);
  useEffect(() => { if (selected === null && results.length) setSelected(0); }, [results.length, selected]);
  const steps = names.map((name, index) => ({ name, result: results[index], index, items: results[index]?.list?.length ?? 0 }))
    .sort((a, b) => b.items - a.items || a.name.localeCompare(b.name) || a.index - b.index);
  const rowHeight = 44;
  const height = Math.max(150, 70 + steps.length * rowHeight);
  const rootY = steps.length ? 35 + (steps.length - 1) * rowHeight / 2 : height / 2;
  const activeResult = selected === null ? null : results[selected];
  const safeValue = (field: string, value: unknown) => /password|passwd|pwd|hash|token|cookie|secret|session|credential|authorization|refresh/i.test(field)
    ? "•••••••• (redacted for safety)"
    : String(value ?? "—");

  return (
    <section className="mb-4 overflow-hidden rounded-2xl border border-ink-800 bg-ink-900/60">
      <header className="flex items-center gap-3 border-b border-ink-800 px-4 py-3">
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold text-ink-100">Live source graph</h3>
          <p className="text-xs text-ink-500">Globe is illustrative; graph paths show this query’s source status</p>
        </div>
        <span className="inline-flex items-center gap-2 text-xs text-ink-400"><span className={cn("size-1.5 rounded-full", running ? "animate-pulse bg-signal" : "bg-ink-500")} />{running ? `${results.length}/${names.length} complete` : `${results.length} checks`}</span>
      </header>
      <div className="max-h-[380px] overflow-auto p-3">
        <svg viewBox={`0 0 760 ${height}`} role="img" aria-label={`Live lookup graph for ${target}`} className="w-full min-w-[620px]">
          {steps.map((step, index) => {
            const y = 35 + index * rowHeight;
            const status = step.result?.status ?? (running && step.index === results.length ? "run" : "idle");
            const color = status === "ok" ? "#adadad" : status === "warn" ? "#c1c1c1" : status === "err" ? "#909090" : status === "run" ? "#9c9c9c" : "#727272";
            const title = step.name.replace(/[_-]+/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
            const edgePath = `M 141 ${rootY} C 214 ${rootY}, 214 ${y}, 276 ${y}`;
            const activate = () => step.result && setSelected(selected === step.index ? null : step.index);
            return <g key={`${step.name}:${step.index}`} role={step.result ? "button" : undefined} tabIndex={step.result ? 0 : undefined}
              aria-label={step.result ? `Inspect ${title}` : undefined} aria-pressed={step.result ? selected === step.index : undefined}
              onClick={activate} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); activate(); } }}
              className={step.result ? "cursor-pointer outline-none" : undefined}>
              <path d={edgePath} pathLength={1} fill="none" stroke={color} strokeOpacity=".48" strokeWidth="1.5" className={status === "run" ? "intelz-lookup-edge intelz-lookup-edge--active" : "intelz-lookup-edge"} style={{ animationDelay: `${index * 45}ms` }} />
              {status === "run" && <circle cx="282" cy={y} r="11" fill="none" stroke="#8cbfff" strokeOpacity=".7" className="intelz-lookup-node-pulse" />}
              <circle cx="282" cy={y} r="6" fill="#171717" stroke={selected === step.index ? "#ffffff" : color} strokeWidth={selected === step.index ? "3" : "2"} />
              <text x="302" y={y + 4} fill="#e7e7e7" fontSize="12" fontWeight="600">{title.length > 34 ? `${title.slice(0, 32)}…` : title}</text>
              <text x="560" y={y + 4} fill={color} fontSize="10">{status === "run" ? "searching" : status}</text>
              <text x="625" y={y + 4} fill="#a1a1a1" fontSize="10">{step.result ? `${step.result.rows.length} fields · ${step.items} items` : "waiting"}</text>
            </g>;
          })}
          {running && <circle cx="112" cy={rootY} r="27" fill="none" stroke="#8cbfff" strokeOpacity=".65" className="intelz-lookup-node-pulse" />}
          <foreignObject x={87} y={rootY - 25} width={50} height={50}>
            <div className="flex size-full items-center justify-center overflow-hidden rounded-full border border-sky-300/25 bg-black/85 shadow-[0_0_24px_rgba(70,145,230,.18)]">
              <LiveSignalGlobe className="size-full" scanning={running} />
            </div>
          </foreignObject>
          <text x="112" y={rootY + 42} fill="#a1a1a1" fontSize="10">{target.length > 16 ? `${target.slice(0, 14)}…` : target}</text>
        </svg>
      </div>
      {activeResult && <div className="mx-3 mb-3 rounded-xl border border-ink-750 bg-ink-950/70 p-3" aria-live="polite">
        <div className="mb-2 flex items-center gap-2"><strong className="text-xs text-ink-100">{activeResult.source} · returned data</strong><button type="button" onClick={() => setSelected(null)} className="ml-auto text-xs text-ink-400 hover:text-ink-100">Close</button></div>
        <div className="grid gap-x-4 sm:grid-cols-2">{activeResult.rows.map((row, i) => <div key={`${row.k}:${i}`} className="flex gap-2 border-t border-ink-800 py-1.5 text-xs"><span className="shrink-0 text-ink-500">{row.k}</span><span className="break-all text-ink-200">{safeValue(row.k, row.v)}</span></div>)}</div>
        {!!activeResult.list?.length && <div className="mt-2 space-y-1 border-t border-ink-800 pt-2">{activeResult.list.map((item, i) => <div key={`${item.a}:${i}`} className="break-all font-mono text-[11px] text-ink-300">{safeValue(item.b && /password|passwd|pwd|token|cookie|secret|credential|authorization/i.test(item.a) ? item.a : "", item.a)}{item.b ? ` · ${safeValue(item.a, item.b)}` : ""}</div>)}</div>}
      </div>}
      <p className="border-t border-ink-800 px-4 py-2 text-xs text-ink-500">Counts include returned fields and list items; some lists are suggestions, not findings. Nothing here verifies identity.</p>
    </section>
  );
}
