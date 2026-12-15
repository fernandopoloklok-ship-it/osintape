import { safeExternalUrl } from "../../lib/safe-url";
import { ExternalLink, Download, RefreshCw, Plus, X, ShieldAlert, ShieldCheck } from "lucide-react";
import type { LookupRecord, ModuleResult } from "../../lib/engine";
import { TYPE_LABEL, download } from "../../lib/engine";
import { useStore } from "../../lib/store";
import { Btn, CopyBtn, KV, Panel, Tag, seeingEyeLogoUrl } from "../ui";
import { cn } from "../../utils/cn";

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
    <div className="p-3">
      {r.rows.map((row, i) => <KV key={i} k={row.k} v={row.v} mono={row.mono} />)}
      {!!r.list?.length && <div className="mt-2.5 space-y-1">
        {r.source === "Kryptonite" ? r.list.map((item, i) => (
          <div key={i} className="border-t border-ink-800 pt-2 first:border-0 first:pt-0">
            <p className="text-[10px] text-ink-400 font-mono break-words">
              <span className="text-ink-600 mr-2">{String(i + 1).padStart(2, "0")}</span>{item.a}
            </p>
            {item.b && <p className="mt-1 text-[11.5px] leading-relaxed text-ink-200 break-words">{item.b}</p>}
          </div>
        )) : (
          <>
            {r.list.slice(0, 6).map((item, i) => (
              <p key={i} className="text-[11.5px] text-ink-200 break-words">
                <span className="text-ink-500 font-mono mr-2">{String(i + 1).padStart(2, "0")}</span>
                {item.a}{item.b && <span className="text-ink-400"> — {item.b}</span>}
              </p>
            ))}
            {r.list.length > 6 && <p className="text-[10.5px] text-ink-500">… +{r.list.length - 6} more</p>}
          </>
        )}
      </div>}
      {r.note && <p className="mt-2.5 text-[11px] leading-relaxed text-ink-400">{r.note}</p>}
      <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1">
        {r.links?.slice(0, 4).filter(l => safeExternalUrl(l.url)).map((l, i) => (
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

/* ---------- Discord lens: simple category cards with readable field rows ---------- */
function DiscordLensCards({ r }: { r: ModuleResult }) {
  const groups = new Map<string, Array<{ label: string; value: string }>>();
  for (const item of r.list ?? []) {
    const section = item.a || "Other";
    const separator = item.b?.indexOf(":") ?? -1;
    const label = separator > 0 ? item.b!.slice(0, separator).trim() : "Details";
    const value = separator > 0 ? item.b!.slice(separator + 1).trim() : item.b ?? "";
    const rows = groups.get(section) ?? [];
    rows.push({ label, value });
    groups.set(section, rows);
  }
  const sectionOrder = ["Profile", "Identity", "Messages", "Past usernames", "Servers", "Attachments sent", "Connected accounts"];
  const orderedGroups = [...groups.entries()].sort(([a], [b]) => {
    const aIndex = sectionOrder.indexOf(a), bIndex = sectionOrder.indexOf(b);
    return (aIndex < 0 ? sectionOrder.length : aIndex) - (bIndex < 0 ? sectionOrder.length : bIndex);
  });
  const count = r.rows.find((row) => row.k === "records")?.v;
  const status = r.status === "err" ? "failed" : r.status === "warn" ? "results" : "ready";
  return <>
    <Panel pad={false} className="md:col-span-2 overflow-hidden anim-card">
      <div className="flex items-center gap-3 px-4 py-3 border-b border-ink-750">
        <h3 className="font-disp font-semibold text-sm flex-1">Discord lookup</h3>
        <span className={cn("text-[10px] font-mono uppercase", r.status === "err" ? "text-danger" : r.status === "warn" ? "text-amberish" : "text-signal")}>{status}</span>
      </div>
      <div className="px-4 py-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-ink-400">
        <span>{count ?? String(groups.size)} {count === "1" ? "record" : "records"}</span>
        <span>Source: {r.source}</span>
      </div>
      {r.note && <p className="px-4 pb-3 text-xs leading-relaxed text-ink-400">{r.note}</p>}
    </Panel>
    {orderedGroups.map(([section, rows]) => <Panel key={section} pad={false} className="anim-card overflow-hidden self-start">
      <h3 className="px-4 py-3 border-b border-ink-750 font-disp font-semibold text-[13px] text-ink-100">{section}</h3>
      <div className="px-4 divide-y divide-ink-800">
        {rows.map((row, index) => <div key={`${row.label}-${index}`} className="grid grid-cols-[minmax(96px,0.38fr)_1fr] gap-3 py-2.5 items-start">
          <span className="text-xs text-ink-400 break-words">{row.label}</span>
          <span className="text-xs text-ink-100 break-words">{row.value}</span>
        </div>)}
      </div>
    </Panel>)}
    {!groups.size && <Panel className="md:col-span-2 text-sm text-ink-400">No Discord profile details were returned.</Panel>}
  </>;
}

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

/** A visual identity card, separate from compact lookup diagnostics. */
function DiscordProfileCard({ r }: { r: ModuleResult }) {
  const portrait = r.images?.find(img => /avatar|portrait/i.test(img.label));
  const banner = r.images?.find(img => /banner/i.test(img.label));
  const field = (key: string) => r.rows.find(row => row.k === key)?.v;
  const username = field("username") || "Discord profile";
  const displayName = field("display name");
  const technical = r.rows.filter(row => /^(public flags|accent color|banner|avatar hash|guild id)$/i.test(row.k));
  const facts = r.rows.filter(row => !["username", "display name"].includes(row.k) && !technical.includes(row));
  return <Panel pad={false} className="md:col-span-2 overflow-hidden anim-card">
    <header className="flex items-center gap-3 px-5 py-3 border-b border-ink-750">
      <h3 className="font-disp font-semibold text-sm flex-1">Discord profile</h3><Stamp status={r.status} />
    </header>
    <div className="relative bg-ink-850 border-b border-ink-750">
      {banner && safeExternalUrl(banner.url) ? <a href={safeExternalUrl(banner.url)} target="_blank" rel="noreferrer" className="focusable block" title="Open full banner"><img src={safeExternalUrl(banner.url)} alt="Discord profile banner" className="w-full h-40 sm:h-52 object-cover" loading="lazy" onError={e => { e.currentTarget.style.display = "none"; }} /></a> : <div className="h-28 sm:h-36 bg-gradient-to-r from-ink-850 via-ink-900 to-ink-850 flex items-start justify-end p-4"><span className="text-xs text-ink-400">Banner not returned by source</span></div>}
    </div>
    <div className="px-4 sm:px-6 pb-5">
      <div className="relative -mt-12 flex flex-col sm:flex-row sm:items-end gap-3 sm:gap-5">
        <div className="shrink-0 rounded-2xl border-4 border-ink-900 bg-ink-900 overflow-hidden size-28 sm:size-36">
          {portrait && safeExternalUrl(portrait.url) ? <a href={safeExternalUrl(portrait.url)} target="_blank" rel="noreferrer" className="focusable block size-full" title="Open full profile picture"><img src={safeExternalUrl(portrait.url)} alt="Discord profile picture" className="size-full object-cover" loading="lazy" onError={e => { e.currentTarget.src = seeingEyeLogoUrl; e.currentTarget.onerror = null; }} /></a> : <img src={seeingEyeLogoUrl} alt="Profile picture unavailable" className="size-full" />}
        </div>
        <div className="min-w-0 pb-1">
          <h4 className="font-disp text-xl sm:text-2xl font-semibold text-ink-100 break-words">{displayName || username}</h4>
          <p className="text-sm text-ink-300 mt-1 break-all">@{username}</p>
          <p className="text-[11px] text-ink-400 mt-2">Public profile · Source: {r.source}</p>
        </div>
      </div>
      <dl className="grid sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-4 mt-6">
        {facts.map((row, i) => <div key={i} className="border-t border-ink-750 pt-3 min-w-0"><dt className="text-xs text-ink-400 capitalize">{row.k}</dt><dd className="mt-1 text-sm text-ink-100 break-words">{row.v}</dd></div>)}
      </dl>
      {r.note && <p className="text-xs text-ink-400 mt-4">{r.note}</p>}
      <div className="mt-5 flex flex-wrap gap-2">{r.links?.filter(l => safeExternalUrl(l.url)).map((l, i) => <a key={i} href={safeExternalUrl(l.url)} target="_blank" rel="noreferrer" className="focusable inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-ink-600 text-xs text-ink-200 hover:bg-ink-800">{l.label}<ExternalLink size={12} /></a>)}</div>
      {!!technical.length && <details className="mt-4 border-t border-ink-750 pt-3"><summary className="focusable text-xs text-ink-400 cursor-pointer">Technical identifiers · {technical.length} fields</summary><div className="mt-2">{technical.map((row, i) => <KV key={i} k={row.k} v={row.v} mono />)}</div></details>}
    </div>
  </Panel>;
}

/** Keep successful connections focused on the account, not fetch diagnostics. */
function ConnectedAccountsCard({ r }: { r: ModuleResult }) {
  // Older History snapshots predate structured accounts.
  const accounts = r.accounts ?? (r.status === "ok" ? r.rows.filter(row => row.k !== "server").map((row, index, rows) => {
    const occurrence = rows.slice(0, index).filter(previous => previous.k === row.k).length;
    return { platform: row.k, name: row.v.split(" · ")[0].trim(), url: r.links?.filter(link => link.label === row.k)[occurrence]?.url };
  }) : []);
  return <Panel pad={false} className="self-start overflow-hidden">
    <h3 className="px-4 py-3 border-b border-ink-750 font-disp font-semibold text-[13px]">Connected accounts</h3>
    <div className="px-4 divide-y divide-ink-800">
      {accounts.map((account, index) => <div key={index} className="flex items-center gap-3 py-3">
        <div className="min-w-0 flex-1"><p className="text-[11px] text-ink-400">{account.platform}</p><p className="text-sm text-ink-100 break-words mt-0.5">{account.name}</p></div>
        {safeExternalUrl(account.url) && <a href={safeExternalUrl(account.url)} target="_blank" rel="noreferrer" className="focusable shrink-0 inline-flex items-center gap-1.5 text-xs text-ink-200 border border-ink-600 rounded-lg px-3 py-2 hover:bg-ink-800">Profile<ExternalLink size={12} /></a>}
      </div>)}
      {!accounts.length && <p className="py-4 text-xs text-ink-400">{r.status === "err" || r.list?.some(item => item.a === "Dustin profile API" && item.b?.includes("Unavailable")) ? "Linked-account service unavailable. Re-run to retry." : "No public accounts returned by the available sources."}</p>}
    </div>
  </Panel>;
}

/* ---------- dossier card ---------- */
export function ModuleCard({ r, index = 0 }: { r: ModuleResult; index?: number }) {
  if (r.title === "Discord profile lens") return <DiscordLensCards r={r} />;
  if (r.title.startsWith("Breach — ")) return <BreachCard r={r} />;
  if (r.title === "Discord profile") return <DiscordProfileCard r={r} />;
  if (r.title === "Connected accounts") return <ConnectedAccountsCard r={r} />;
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
        {r.title === "Search pivots" ? <span className="text-[10px] text-ink-400">Search links</span> : <Stamp status={r.status} />}
      </div>
      <div className="p-3">
        {r.title === "Search pivots" && <p className="mb-2 text-xs text-ink-400">Ready-made web searches—not confirmed matches. Open a link to search for this identifier.</p>}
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