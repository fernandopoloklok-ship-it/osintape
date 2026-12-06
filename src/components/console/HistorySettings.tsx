import { useMemo, useState } from "react";
import { Download, History as HistoryIcon, Search, Trash2 } from "lucide-react";
import { TYPE_LABEL, download, timeAgo } from "../../lib/engine";
import { useStore } from "../../lib/store";
import { Btn, Dot, Empty, Panel, Tag, inputCls } from "../ui";
import { AuthCard } from "../AuthPanel";
import { ViewHead } from "./Shell";
import { cn } from "../../utils/cn";

export function HistoryView() {
  const { history, removeHistory, clearHistory, setReplay, go, toast, cloud } = useStore();
  const [q, setQ] = useState("");
  const [type, setType] = useState("all");
  const [sort, setSort] = useState("new");
  const [sel, setSel] = useState<Record<string, boolean>>({});

  const types = useMemo(() => Array.from(new Set(history.map((h) => h.type))), [history]);

  const list = useMemo(() => {
    let l = history.filter((h) => (type === "all" || h.type === type) && h.q.toLowerCase().includes(q.toLowerCase()));
    if (sort === "old") l = [...l].reverse();
    if (sort === "hits") l = [...l].sort((a, b) => b.results.filter((r) => r.status === "ok").length - a.results.filter((r) => r.status === "ok").length);
    return l;
  }, [history, q, type, sort]);

  const selected = list.filter((h) => sel[h.id]);
  const allSel = list.length > 0 && selected.length === list.length;

  const open = (id: string) => {
    const rec = history.find((h) => h.id === id);
    if (rec) { setReplay(rec); go("search"); }
  };

  return (
    <div>
      <ViewHead title="History" sub={`${history.length} reports · ${cloud.state === "on" ? "synced to your GitHub database" : "stored locally on this device"}`}
        right={
          <div className="flex gap-2">
            <Btn kind="line" disabled={!history.length} onClick={() => { download("federal_history.json", JSON.stringify(history, null, 2)); toast("History exported", "ok"); }}>
              <Download size={12} /> Export all
            </Btn>
            <Btn kind="danger" disabled={!history.length} onClick={() => { clearHistory(); setSel({}); }}><Trash2 size={12} /> Clear</Btn>
          </div>
        } />

      <AuthCard />

      <div className="flex flex-col sm:flex-row gap-2 mb-4">
        <div className="flex items-center gap-2 flex-1 rounded-lg border border-ink-600 bg-ink-900 px-3 h-9">
          <Search size={13} className="text-ink-500" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter reports…" className="flex-1 bg-transparent text-[13px] placeholder:text-ink-500 min-w-0" />
        </div>
        <select value={type} onChange={(e) => setType(e.target.value)} className={cn(inputCls, "sm:w-[140px] cursor-pointer")}>
          <option value="all" className="bg-ink-850">All types</option>
          {types.map((t) => <option key={t} value={t} className="bg-ink-850">{TYPE_LABEL[t] ?? t}</option>)}
        </select>
        <select value={sort} onChange={(e) => setSort(e.target.value)} className={cn(inputCls, "sm:w-[140px] cursor-pointer")}>
          <option value="new" className="bg-ink-850">Newest first</option>
          <option value="old" className="bg-ink-850">Oldest first</option>
          <option value="hits" className="bg-ink-850">Most hits</option>
        </select>
      </div>

      {selected.length > 0 && (
        <div className="anim-fade flex items-center gap-3 mb-3 rounded-lg border border-ink-600 bg-ink-800 px-3 py-2">
          <span className="text-[12px] text-ink-200">{selected.length} selected</span>
          <div className="flex-1" />
          <Btn kind="line" className="h-7 text-[11px]" onClick={() => { download("proxy_selection.json", JSON.stringify(selected, null, 2)); toast(`${selected.length} reports exported`, "ok"); }}>
            <Download size={11} /> Export
          </Btn>
          <Btn kind="danger" className="h-7 text-[11px]" onClick={() => { selected.forEach((h) => removeHistory(h.id)); setSel({}); }}>
            <Trash2 size={11} /> Delete
          </Btn>
        </div>
      )}

      {list.length === 0 ? (
        <Empty icon={<HistoryIcon size={26} />} title={history.length ? "Nothing matches the filter" : "No reports yet"} sub={history.length ? undefined : "every completed run lands here automatically"} />
      ) : (
        <Panel pad={false}>
          <div className="flex items-center gap-3 px-4 h-9 border-b border-ink-700">
            <input type="checkbox" checked={allSel} onChange={() => setSel(allSel ? {} : Object.fromEntries(list.map((h) => [h.id, true])))}
              className="accent-[#cfc9b6] cursor-pointer" />
            <span className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-ink-500">selector</span>
          </div>
          <div className="max-h-[520px] overflow-y-auto">
            {list.map((h) => {
              const hits = h.results.filter((r) => r.status === "ok").length;
              return (
                <div key={h.id} className="flex items-center gap-3 px-4 py-2.5 border-b border-ink-750 last:border-0 hover:bg-ink-800/60 group">
                  <input type="checkbox" checked={!!sel[h.id]} onChange={() => setSel((s) => ({ ...s, [h.id]: !s[h.id] }))} className="accent-[#cfc9b6] cursor-pointer" />
                  <button onClick={() => open(h.id)} className="focusable flex-1 min-w-0 flex items-center gap-3 text-left cursor-pointer">
                    <span className="font-mono text-[12.5px] text-ink-100 truncate group-hover:underline">{h.q}</span>
                    <Tag className="hidden sm:inline-flex shrink-0">{TYPE_LABEL[h.type] ?? h.type}</Tag>
                    <span className="hidden md:flex items-center gap-1.5 shrink-0 font-mono text-[10px] text-ink-500">
                      <Dot status={hits ? "ok" : "warn"} /> {hits}/{h.results.length}
                    </span>
                  </button>
                  <span className="font-mono text-[9.5px] text-ink-500 shrink-0">{timeAgo(h.ts)}</span>
                  <span className="font-mono text-[9.5px] text-ink-600 shrink-0 hidden md:inline">{h.ms}ms</span>
                  <button onClick={() => removeHistory(h.id)} className="focusable shrink-0 text-ink-600 hover:text-danger opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer">
                    <Trash2 size={12} />
                  </button>
                </div>
              );
            })}
          </div>
        </Panel>
      )}
    </div>
  );
}