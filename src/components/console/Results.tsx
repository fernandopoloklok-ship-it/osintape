import { safeExternalUrl } from "../../lib/safe-url";
import { ExternalLink, Download, RefreshCw, Plus, X } from "lucide-react";
import type { LookupRecord, ModuleResult } from "../../lib/engine";
import { TYPE_LABEL, download } from "../../lib/engine";
import { useStore } from "../../lib/store";
import { Btn, CopyBtn, KV, Panel, Tag, seeingEyeLogoUrl } from "../ui";
import { cn } from "../../utils/cn";

/* ---------- terminal status stamp ---------- */
function Stamp({ status, conf }: { status: ModuleResult["status"]; conf?: number }) {
  return (
    <span className="flex items-center gap-1.5 font-mono text-[10px] font-semibold shrink-0">
      {typeof conf === "number" && <span className="text-ink-500 font-normal">{conf}</span>}
      <span className={cn(
        status === "ok" && "text-signal",
        status === "warn" && "text-amberish",
        status === "err" && "text-danger",
        status === "run" && "text-ink-300 animate-pulse",
      )}>
        {status === "ok" ? "[OK]" : status === "warn" ? "[!!]" : status === "err" ? "[XX]" : "[··]"}
      </span>
    </span>
  );
}

/* ---------- dossier card ---------- */
export function ModuleCard({ r, index = 0 }: { r: ModuleResult; index?: number }) {
  return (
    <Panel className="anim-card overflow-hidden" pad={false}>
      <div style={{ animationDelay: `${Math.min(index * 40, 240)}ms` }}>
        {/* file header */}
        <div className="flex items-center gap-2.5 px-4 h-10 border-b border-ink-750 bg-ink-900/60">
          <span className="font-mono text-[10px] text-ink-500 font-semibold">{String(index + 1).padStart(2, "0")}</span>
          <span className="font-disp font-semibold text-[13px] text-ink-100 truncate">{r.title}</span>
          <span className="flex-1" />
          <span className="font-mono text-[8.5px] uppercase tracking-[0.2em] text-ink-500 hidden sm:inline">{r.source}</span>
          <Stamp status={r.status} conf={r.conf} />
        </div>

        <div className="p-4 pt-3">
          {r.tags && r.tags.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mb-2.5">
              {r.tags.map((t) => (
                <span key={t} className={cn(
                  "font-mono text-[9px] uppercase tracking-[0.14em] px-1.5 py-0.5 border rounded-[3px]",
                  r.status === "ok" ? "border-signal/30 text-signal" : r.status === "warn" ? "border-amberish/30 text-amberish" : "border-danger/30 text-danger",
                )}>{t}</span>
              ))}
            </div>
          )}

          {(() => {
            const imgs = r.images ?? [];
            const portrait = imgs.find((i) => /avatar|headshot|portrait|gravatar/i.test(i.label));
            const banner = imgs.find((i) => /banner/i.test(i.label));
            const extras = imgs.filter((i) => i !== portrait && i !== banner);
            const rowsBlock = (
              <div className="min-w-0 flex-1">
                {r.rows.map((row, i) => <KV key={i} k={row.k} v={row.v} mono={row.mono} />)}
              </div>
            );
            return (
              <>
                {portrait ? (
                  <div className="flex gap-4">
                    {/* profile beside the account description */}
                    <div className="shrink-0 w-[104px] sm:w-[116px]">
                      <a href={safeExternalUrl(portrait.url)} target="_blank" rel="noreferrer" title={`${portrait.label} — full PNG`}
                        className="focusable group relative block rounded-xl overflow-hidden border border-ink-600 hover:border-ink-400 transition-colors">
                        <img src={safeExternalUrl(portrait.url)} alt={portrait.label} loading="lazy"
                          className="w-full aspect-square object-cover block bg-ink-900"
                          onError={(e) => { (e.currentTarget.parentElement as HTMLElement).style.display = "none"; }} />
                        <span className="absolute bottom-0 inset-x-0 h-[3px] bg-ink-200/50" />
                        <span className="absolute bottom-1.5 left-1.5 font-mono text-[8px] px-1 py-0.5 rounded bg-black/75 text-ink-200 uppercase tracking-wider opacity-0 group-hover:opacity-100 transition-opacity">{portrait.label} ↗</span>
                      </a>
                      {extras.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 mt-1.5">
                          {extras.map((img) => (
                            <a key={img.label + img.url} href={safeExternalUrl(img.url)} target="_blank" rel="noreferrer" title={img.label}
                              className="focusable block rounded-md overflow-hidden border border-ink-600 hover:border-ink-400 transition-colors">
                              <img src={safeExternalUrl(img.url)} alt={img.label} loading="lazy" className="size-9 object-cover block bg-ink-900"
                                onError={(e) => { (e.currentTarget.parentElement as HTMLElement).style.display = "none"; }} />
                            </a>
                          ))}
                        </div>
                      )}
                    </div>
                    {rowsBlock}
                  </div>
                ) : (
                  <>
                    {rowsBlock}
                    {extras.length > 0 && (
                      <div className="flex flex-wrap gap-2 mt-3 pt-3 border-t border-dotted border-ink-700">
                        {extras.map((img) => (
                          <a key={img.label + img.url} href={safeExternalUrl(img.url)} target="_blank" rel="noreferrer" title={`${img.label} — full PNG`}
                            className="focusable group relative block rounded-lg overflow-hidden border border-ink-600 hover:border-ink-400 transition-colors">
                            <img src={safeExternalUrl(img.url)} alt={img.label} loading="lazy" className="h-16 max-w-[180px] object-cover block bg-ink-900"
                              onError={(e) => { (e.currentTarget.parentElement as HTMLElement).style.display = "none"; }} />
                            <span className="absolute bottom-1 left-1 font-mono text-[8px] px-1 py-0.5 rounded bg-black/75 text-ink-200 uppercase tracking-wider">{img.label} ↗</span>
                          </a>
                        ))}
                      </div>
                    )}
                  </>
                )}
                {banner && (
                  <a href={safeExternalUrl(banner.url)} target="_blank" rel="noreferrer" title="banner — full PNG"
                    className="focusable group relative block mt-3 rounded-lg overflow-hidden border border-ink-600 hover:border-ink-400 transition-colors">
                    <img src={safeExternalUrl(banner.url)} alt="banner" loading="lazy" className="w-full h-20 object-cover block bg-ink-900"
                      onError={(e) => { (e.currentTarget.parentElement as HTMLElement).style.display = "none"; }} />
                    <span className="absolute bottom-1 left-1.5 font-mono text-[8px] px-1 py-0.5 rounded bg-black/75 text-ink-200 uppercase tracking-wider">banner ↗</span>
                  </a>
                )}
              </>
            );
          })()}

          {r.list && r.list.length > 0 && (
            <div className="mt-3 rounded-lg border border-ink-700 bg-ink-950/70 overflow-hidden">
              <div className="flex items-center gap-2 px-3 h-7 border-b border-ink-750 bg-ink-900/70">
                <span className="font-mono text-[8.5px] uppercase tracking-[0.22em] text-ink-400">ledger</span>
                <span className="flex-1 border-t border-dotted border-ink-700" />
                <span className="font-mono text-[8.5px] text-ink-500">{r.list.length} entries</span>
              </div>
              <div className="max-h-[200px] overflow-y-auto px-3 py-1.5 font-mono text-[10.5px] leading-[1.9]">
                {r.list.map((e, i) => (
                  <div key={i} className="flex items-baseline gap-2 group">
                    <span className="text-ink-600 select-none w-5 text-right shrink-0">{String(i + 1).padStart(2, "0")}</span>
                    <span className="text-ink-200 truncate flex-1 group-hover:text-ink-100">{e.a}</span>
                    {e.b && <span className="text-ink-500 shrink-0">{e.b}</span>}
                  </div>
                ))}
              </div>
            </div>
          )}

          {r.links && r.links.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mt-3 pt-3 border-t border-dotted border-ink-700">
              {r.links.map((l) => (
                <a
                  key={l.label + l.url} href={safeExternalUrl(l.url)} target="_blank" rel="noreferrer"
                  className="focusable inline-flex items-center gap-1 rounded-md border border-ink-600 bg-ink-800 px-2 py-1 text-[10.5px] font-mono text-ink-300 hover:text-ink-100 hover:border-ink-500 transition-colors"
                >
                  {l.label} <ExternalLink size={9} className="text-ink-500" />
                </a>
              ))}
            </div>
          )}
        </div>
      </div>
    </Panel>
  );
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