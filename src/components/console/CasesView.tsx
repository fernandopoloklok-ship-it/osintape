import { useEffect, useState } from "react";
import { Plus, Download, Trash2, FolderOpen } from "lucide-react";
import { loadCases, saveCases } from "../../lib/cases";
import type { CaseFile } from "../../lib/cases";
import { download } from "../../lib/engine";
import { useStore } from "../../lib/store";
import { Btn, inputCls } from "../ui";
import { ViewHead } from "./Shell";

export function CasesView() {
  const { history, toast, accountId } = useStore();
  const [cases, setCases] = useState<CaseFile[]>(() => accountId ? loadCases(accountId) : []);
  const [selected, setSelected] = useState<string | null>(null);
  useEffect(() => { setCases(accountId ? loadCases(accountId) : []); setSelected(null); }, [accountId]);
  const [title, setTitle] = useState("");
  const [query, setQuery] = useState("");
  const current = cases.find(c => c.id === selected);
  const persist = (next: CaseFile[]) => {
    try { if (!accountId) throw new Error("No authorized account scope"); saveCases(accountId, next); setCases(next); return true; }
    catch { toast("Case not saved: device storage is unavailable or full. Export a backup.", "err"); return false; }
  };
  const patch = (change: Partial<CaseFile>) => {
    if (current) persist(cases.map(c => c.id === current.id ? { ...c, ...change, updated: Date.now() } : c));
  };
  const create = () => {
    if (!title.trim()) return;
    const c: CaseFile = { id: crypto.randomUUID(), title: title.trim(), subject: "", details: "", notes: "", status: "open", created: Date.now(), updated: Date.now(), reports: [] };
    if (persist([c, ...cases])) { setSelected(c.id); setTitle(""); }
  };
  return <div>
    <ViewHead title="Cases" sub="Organize subject details, evidence and leads. Saved on this device under this license account—not cloud-synced." />
    <form onSubmit={e => { e.preventDefault(); create(); }} className="flex gap-2 mb-5">
      <input aria-label="New case name" value={title} onChange={e => setTitle(e.target.value)} maxLength={120} placeholder="Case name" className={`${inputCls} flex-1`} required />
      <Btn kind="solid" type="submit" disabled={!title.trim()}><Plus size={14} /> Start case</Btn>
    </form>
    <div className="grid gap-5 lg:grid-cols-[240px_minmax(0,1fr)]">
      <aside className="space-y-2">
        <input aria-label="Search cases" value={query} onChange={e => setQuery(e.target.value)} placeholder="Find a case…" className={`${inputCls} w-full`} />
        {cases.filter(c => `${c.title} ${c.subject}`.toLowerCase().includes(query.toLowerCase())).map(c => <button key={c.id} onClick={() => setSelected(c.id)} className={`focusable w-full text-left p-3 rounded-lg border cursor-pointer ${selected === c.id ? "border-blood bg-ink-850" : "border-ink-700 bg-ink-900"}`}>
          <div className="text-sm text-ink-100 break-words">{c.title}</div>
          <div className="text-xs text-ink-400 mt-1">{c.status} · {c.reports.length} reports</div>
        </button>)}
        {!cases.length && <p className="text-xs text-ink-400 p-3">No cases yet. Start one above.</p>}
      </aside>
      {current ? <section className="min-w-0 rounded-xl border border-ink-700 bg-ink-900/70 p-5 space-y-5">
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Case status" className={inputCls} value={current.status} onChange={e => patch({ status: e.target.value as CaseFile["status"] })}><option value="open">Open</option><option value="closed">Closed</option></select>
          <Btn kind="line" onClick={() => download(`case-${current.id}.json`, JSON.stringify(current, null, 2))}><Download size={13} /> Export case</Btn>
          <Btn kind="danger" onClick={() => { if (window.confirm(`Delete “${current.title}” from this device? Export first if you need a backup.`) && persist(cases.filter(c => c.id !== current.id))) setSelected(null); }}><Trash2 size={13} /> Delete</Btn>
        </div>
        <label className="block text-xs text-ink-300">Case name<input className={`${inputCls} mt-2 w-full`} value={current.title} maxLength={120} onChange={e => patch({ title: e.target.value })} /></label>
        <label className="block text-xs text-ink-300">Subject / primary handle<input className={`${inputCls} mt-2 w-full`} value={current.subject} maxLength={250} onChange={e => patch({ subject: e.target.value })} placeholder="Name, alias or account ID" /></label>
        <label className="block text-xs text-ink-300">Subject details<textarea className={`${inputCls} mt-2 w-full min-h-32 py-3`} value={current.details} maxLength={30000} onChange={e => patch({ details: e.target.value })} placeholder="Record relevant public or consented information. Include source URLs, dates and whether each detail is verified." /></label>
        <label className="block text-xs text-ink-300">Notes / unverified leads<textarea className={`${inputCls} mt-2 w-full min-h-28 py-3`} value={current.notes} maxLength={30000} onChange={e => patch({ notes: e.target.value })} placeholder="Keep assumptions and next steps separate from evidence." /></label>
        <div>
          <h2 className="font-semibold text-sm mb-2">Attach a lookup report</h2>
          <p className="text-xs text-ink-400 mb-3">Select deliberately: matching names do not prove the same person. Attached reports are snapshots.</p>
          <select aria-label="Attach lookup report" value="" className={`${inputCls} w-full`} onChange={e => { const report = history.find(h => h.id === e.target.value); if (report && !current.reports.some(r => r.id === report.id)) patch({ reports: [...current.reports, structuredClone(report)] }); }}>
            <option value="">Choose from history…</option>
            {history.filter(h => !current.reports.some(r => r.id === h.id)).map(h => <option key={h.id} value={h.id}>{h.q} · {h.type} · {new Date(h.ts).toLocaleString()}</option>)}
          </select>
        </div>
        <div className="space-y-3">
          {current.reports.map(report => <details key={report.id} className="rounded-lg border border-ink-700 p-3">
            <summary className="cursor-pointer text-sm break-words">{report.q} · {report.type} · {report.results.length} sources · {new Date(report.ts).toLocaleString()}</summary>
            <div className="mt-3 space-y-4">
              <Btn kind="line" onClick={() => patch({ reports: current.reports.filter(r => r.id !== report.id) })}>Remove from case</Btn>
              {report.results.map((r, i) => <div key={`${r.id}-${i}`} className="border-t border-ink-800 pt-3">
                <h3 className="text-sm font-medium">{r.title}</h3>
                <p className="text-xs text-ink-400 mt-1">Source: {r.source} · {r.status === "ok" ? "Data returned" : r.status === "err" ? "Lookup failed" : "Needs review"}</p>
                <dl className="mt-2 text-xs space-y-2">{r.rows.map((row, j) => <div key={j} className="grid sm:grid-cols-[160px_minmax(0,1fr)] gap-1"><dt className="text-ink-400">{row.k}</dt><dd className="text-ink-100 break-words">{row.v}</dd></div>)}</dl>
                {r.list?.map((item, j) => <p key={j} className="text-xs mt-2 break-words">{item.a}{item.b ? ` — ${item.b}` : ""}</p>)}
                {r.links?.map((link, j) => <p key={j} className="text-xs text-ink-400 mt-2 break-all">{link.label}: {link.url}</p>)}
                {r.note && <p className="text-xs text-ink-400 mt-2">{r.note}</p>}
              </div>)}
            </div>
          </details>)}
          {!current.reports.length && <p className="text-xs text-ink-400">No evidence attached yet. Run a lookup, then select it above.</p>}
        </div>
        <p className="text-[11px] text-ink-500">Last saved {new Date(current.updated).toLocaleString()} · Anyone using this browser profile may access local cases. Export backups before clearing browser data.</p>
      </section> : <div className="rounded-xl border border-dashed border-ink-700 p-10 text-center text-ink-400"><FolderOpen size={28} className="mx-auto mb-3" /><p className="text-sm">Start or select a case to build a dossier.</p></div>}
    </div>
  </div>;
}
