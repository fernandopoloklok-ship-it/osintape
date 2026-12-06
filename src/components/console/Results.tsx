import { safeExternalUrl } from "../../lib/safe-url";
import { ExternalLink, Download, RefreshCw, Plus, X } from "lucide-react";
import type { LookupRecord, ModuleResult } from "../../lib/engine";
import { TYPE_LABEL, download } from "../../lib/engine";
import { useStore } from "../../lib/store";
import { Btn, CopyBtn, KV, Panel, Tag, seeingEyeLogoUrl } from "../ui";
import { cn } from "../../utils/cn";

/* ---------- terminal status stamp ---------- */
function Stamp({ status }: { status: ModuleResult["status"] }) {
  return (
    <span className="flex items-center gap-1.5 font-mono text-[10px] font-semibold shrink-0">
      <span className={cn(
        status === "ok" && "text-signal",
        status === "warn" && "text-amberish",
        status === "err" && "text-danger",
        status === "run" && "text-ink-300 animate-pulse",
      )}>
        {status === "ok" ? "Returned" : status === "warn" ? "Review" : status === "err" ? "Failed" : "Checking…"}
      </span>
    </span>
  );
}

/* ---------- dossier card ---------- */
export function ModuleCard({ r, index = 0 }: { r: ModuleResult; index?: number }) {
  const technical = /^(unix ms|worker \/ process|increment|public flags|accent color|banner|avatar hash|guild id)$/i;
  const primary = r.rows.filter(row => !technical.test(row.k));
  const summary = primary.slice(0, 4);
  const rest = [...primary.slice(4), ...r.rows.filter(row => technical.test(row.k))];
  const portrait = r.images?.find(img => /avatar|headshot|portrait/i.test(img.label));
  const extras = (r.images ?? []).filter(img => img !== portrait);
  const renderRows = (rows: ModuleResult["rows"]) => rows.map((row, i) => <KV key={i} k={row.k} v={row.v} mono={row.mono} />);
  const renderLinks = (links: NonNullable<ModuleResult["links"]>) => links.filter(l => safeExternalUrl(l.url)).map((l, i) => <a key={i} href={safeExternalUrl(l.url)} target="_blank" rel="noreferrer" className="focusable text-[11px] text-ink-300 hover:text-ink-100 inline-flex items-center gap-1">{l.label}<ExternalLink size={10} /></a>);
  const extraLinks = (r.links ?? []).slice(3);
  return <Panel className="anim-card overflow-hidden self-start" pad={false}>
    <div style={{ animationDelay: `${Math.min(index * 40, 240)}ms` }}>
      <div className="flex items-center gap-2 px-3 py-2 border-b border-ink-750">
        <h3 className="font-disp font-semibold text-[13px] text-ink-100 flex-1 min-w-0">{r.title}</h3>
        <Stamp status={r.status} />
      </div>
      <div className="p-3">
        <div className="flex gap-3">
          {portrait && safeExternalUrl(portrait.url) && <a href={safeExternalUrl(portrait.url)} target="_blank" rel="noreferrer" className="focusable shrink-0 self-start"><img src={safeExternalUrl(portrait.url)} alt={portrait.label} loading="lazy" className="size-12 rounded-md object-cover" onError={e => { e.currentTarget.style.display = "none"; }} /></a>}
          <div className="min-w-0 flex-1">{renderRows(summary)}</div>
        </div>
        {r.note && <p className="mt-2 text-[11px] leading-relaxed text-ink-400">{r.note}</p>}
        {!!r.list?.length && <div className="mt-2 space-y-1 text-xs">{r.list.slice(0, 3).map((item, i) => <p key={i} className="break-words">{item.a}{item.b && <span className="text-ink-400"> — {item.b}</span>}</p>)}</div>}
        {(rest.length > 0 || extras.length > 0 || (r.list?.length ?? 0) > 3 || extraLinks.length > 0 || !!r.tags?.length) && <details className="mt-2 border-t border-ink-800 pt-2">
          <summary className="focusable cursor-pointer text-[11px] text-ink-300">More details{rest.length ? ` · ${rest.length} fields` : ""}</summary>
          <div className="mt-2 space-y-2">
            {renderRows(rest)}
            {r.tags && <p className="text-[10px] text-ink-400">{r.tags.join(" · ")}</p>}
            {r.list?.slice(3).map((item, i) => <p key={i} className="text-xs break-words">{item.a}{item.b ? ` — ${item.b}` : ""}</p>)}
            <div className="flex flex-wrap gap-3">{renderLinks(extraLinks)}</div>
            {extras.filter(img => safeExternalUrl(img.url)).map((img, i) => <a key={i} href={safeExternalUrl(img.url)} target="_blank" rel="noreferrer" className="focusable inline-block mr-2"><img src={safeExternalUrl(img.url)} alt={img.label} loading="lazy" className="h-16 max-w-full rounded object-cover" /></a>)}
          </div>
        </details>}
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
          {renderLinks((r.links ?? []).slice(0, 3))}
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

/* ---------- subject dossier header ---------- */
export function ResultsHeader({ record, running, onReset, onRerun }: {
  record: Pick<LookupRecord, "q" | "type" | "ms" | "results">;
  running: boolean;
  onReset: () => void;
  onRerun?: () => void;
}) {
  const { toast, addWatch, watchlist } = useStore();
  const watching = watchlist.some((w) => w.target === record.q);
  const okCount = record.results.filter((r) => r.status === "ok").length;
  const banner = bannerOf(record.results);

  return (
    <div className="relative rounded-2xl border border-ink-700 bg-ink-850/90 backdrop-blur-md overflow-hidden mb-4 anim-fade">
      {banner && (
        <div className="absolute inset-0" aria-hidden>
          <img src={safeExternalUrl(banner)} alt="" className="w-full h-full object-cover opacity-20" onError={(e) => { e.currentTarget.style.display = "none"; }} />
          <div className="absolute inset-0 bg-gradient-to-r from-ink-950/95 via-ink-950/80 to-ink-950/55" />
        </div>
      )}
      <div className="relative flex flex-wrap items-center gap-4 p-4">
        <SearchPortrait results={record.results} running={running} size={88} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-disp font-semibold text-[22px] tracking-tight text-ink-100 truncate max-w-[380px]">{record.q}</span>
            <CopyBtn text={record.q} />
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <Tag tone="blue">{TYPE_LABEL[record.type]}</Tag>
            <Tag tone={okCount > 0 ? "green" : "dim"}>{okCount}/{record.results.length} hits</Tag>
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
    </div>
  );
}