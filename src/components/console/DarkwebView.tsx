import { useCallback, useEffect, useRef, useState } from "react";
import { Plus, RefreshCw, Skull, Trash2, ExternalLink, Radar } from "lucide-react";
import { useStore } from "../../lib/store";
import { Btn, Empty, Tag, Toggle, inputCls } from "../ui";
import { ViewHead } from "./Shell";
import { cn } from "../../utils/cn";
import {
  loadDarkWatch, saveDarkWatch, scanTarget, loadDarkAuto, saveDarkAuto,
  type DarkSourceResult, type DarkWatchItem,
} from "../../lib/darkweb";

function sourceTone(status: DarkSourceResult["status"]): "green" | "amber" | "red" {
  return status === "ok" ? "green" : status === "empty" ? "amber" : "red";
}

function SourceChips({ sources }: { sources?: DarkSourceResult[] }) {
  if (!sources?.length) return <span className="font-mono text-[10px] text-ink-600">not scanned yet</span>;
  return (
    <span className="flex flex-wrap gap-1.5">
      {sources.map((s) => (
        <Tag key={s.id} tone={sourceTone(s.status)}>{s.name} · {s.status}</Tag>
      ))}
    </span>
  );
}

export function DarkwebView() {
  const { toast, pushEvent, pushNotif, reserveLookup } = useStore();
  const [items, setItems] = useState<DarkWatchItem[]>(() => loadDarkWatch());
  const [target, setTarget] = useState("");
  const [scanning, setScanning] = useState<Record<string, boolean>>({});
  const [expanded, setExpanded] = useState<string | null>(null);
  const [auto, setAuto] = useState<boolean>(() => loadDarkAuto());
  const autoRef = useRef(false);
  autoRef.current = auto;

  const persist = useCallback((next: DarkWatchItem[]) => {
    setItems(next);
    saveDarkWatch(next);
  }, []);

  const addTarget = () => {
    const t = target.trim();
    if (!t) return;
    if (items.some((i) => i.target.toLowerCase() === t.toLowerCase())) {
      toast("That target is already watched", "warn");
      return;
    }
    persist([{ id: `dw_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`, target: t, addedAt: Date.now() }, ...items].slice(0, 40));
    setTarget("");
    pushEvent("info", `darkweb watch → ${t}`);
    toast("Watch target added", "ok");
  };

  const scan = useCallback(async (item: DarkWatchItem) => {
    if (scanning[item.id] || !(await reserveLookup())) return;
    setScanning((s) => ({ ...s, [item.id]: true }));
    pushEvent("info", `darkweb scan → ${item.target}`);
    const sources = await scanTarget(item.target);
    const mentions = sources.flatMap((s) => s.mentions);
    const prev = item.mentions?.length ?? -1;
    const failed = sources.filter((s) => s.status === "failed").length;
    persist(items.map((i) => (i.id === item.id ? { ...i, lastScan: Date.now(), mentions, sources } : i)));
    if (mentions.length > prev && mentions.length > 0) {
      pushNotif("Darkweb mention found", `${item.target}: ${mentions.length} onion result(s)`);
      pushEvent("ok", `darkweb ${item.target} → ${mentions.length} mention(s)`);
    } else if (failed === sources.length) {
      pushEvent("err", `darkweb scan refused for ${item.target}`);
      toast("Every dark-web source is unreachable right now", "err");
    } else {
      pushEvent("ok", `darkweb ${item.target} → ${mentions.length} mention(s), ${failed} source(s) down`);
    }
    setScanning((s) => ({ ...s, [item.id]: false }));
  }, [items, scanning, pushEvent, pushNotif, reserveLookup, persist]);

  const scanAll = async () => { for (const item of items) await scan(item); };

  // auto-scan every 6 hours while this view is mounted and the toggle is on
  useEffect(() => {
    if (!auto) return;
    const tick = () => { if (autoRef.current) void scanAll(); };
    const id = window.setInterval(tick, 6 * 60 * 60 * 1000);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto, items.length]);

  const busyCount = Object.values(scanning).filter(Boolean).length;

  return (
    <div>
      <ViewHead
        title="Darkweb monitoring"
        sub="onion mentions via public search endpoints · watchlist stays on this device"
        right={
          <div className="flex items-center gap-3">
            <Toggle on={auto} onChange={(b) => { setAuto(b); saveDarkAuto(b); }} label="auto · 6h" />
            <Btn kind="line" onClick={() => void scanAll()} disabled={!items.length || busyCount > 0}>
              <RefreshCw size={13} className={busyCount ? "animate-spin" : ""} /> Scan all
            </Btn>
          </div>
        }
      />

      <div className="flex gap-2 mb-5">
        <input
          value={target}
          onChange={(e) => setTarget(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && addTarget()}
          placeholder="email, username, keyword or domain to watch"
          spellCheck={false}
          className={cn(inputCls, "h-10 flex-1 font-mono")}
        />
        <Btn kind="solid" className="h-10 px-5" onClick={addTarget} disabled={!target.trim()}>
          <Plus size={13} /> Watch
        </Btn>
      </div>

      {!items.length ? (
        <Empty
          icon={<Skull size={26} />}
          title="No watch targets"
          sub="add a target to scan public dark-web search endpoints for onion mentions"
        />
      ) : (
        <div className="space-y-3">
          {items.map((item) => {
            const busy = !!scanning[item.id];
            const open = expanded === item.id;
            const mentions = item.mentions ?? [];
            return (
              <div key={item.id} className="anim-card rounded-xl border border-ink-700 bg-ink-850">
                <div className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <Skull size={14} className="shrink-0 text-ink-500" />
                  <span className="min-w-0 flex-1 truncate font-mono text-[13px] text-ink-100">{item.target}</span>
                  <SourceChips sources={item.sources} />
                  <Tag tone={mentions.length ? "red" : "dim"}>{mentions.length} mention{mentions.length === 1 ? "" : "s"}</Tag>
                  <span className="font-mono text-[10px] text-ink-600">
                    {item.lastScan ? `scanned ${new Date(item.lastScan).toLocaleString()}` : "never scanned"}
                  </span>
                  <Btn kind="line" onClick={() => void scan(item)} disabled={busy} title="Scan now">
                    <Radar size={12} className={busy ? "animate-spin" : ""} /> {busy ? "Scanning" : "Scan"}
                  </Btn>
                  {mentions.length > 0 && (
                    <Btn kind="ghost" onClick={() => setExpanded(open ? null : item.id)}>
                      {open ? "Hide" : "Show"} results
                    </Btn>
                  )}
                  <button
                    type="button"
                    title="Remove target"
                    onClick={() => persist(items.filter((i) => i.id !== item.id))}
                    className="focusable rounded-md p-1.5 text-ink-500 hover:text-blood transition-colors cursor-pointer"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
                {open && mentions.length > 0 && (
                  <div className="border-t border-ink-750 px-4 py-2">
                    {mentions.map((m) => (
                      <a
                        key={m.url}
                        href={m.url}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="group flex items-center gap-3 border-b border-dotted border-ink-750 py-2 last:border-0"
                      >
                        <span className="w-24 shrink-0 truncate font-mono text-[10px] text-ink-500">{m.source}</span>
                        <span className="min-w-0 flex-1 truncate text-[12.5px] text-ink-200 group-hover:text-ink-100">{m.title}</span>
                        <span className="max-w-[240px] shrink-0 truncate font-mono text-[10.5px] text-ink-500">{m.host}</span>
                        <ExternalLink size={11} className="shrink-0 text-ink-600 group-hover:text-ink-300" />
                      </a>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
