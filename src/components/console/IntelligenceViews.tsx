import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Bot, Send, Plus, RefreshCw, Search as SearchIcon, Trash2, ExternalLink, Fingerprint, Hash, Eye, Radar } from "lucide-react";
import type { ModuleResult } from "../../lib/engine";
import { TYPE_LABEL, detectType, dns, normalize, planModules, runLookup, parseUA, identifyHash, snowflakeRows, inviteCode } from "../../lib/engine";
import { useStore } from "../../lib/store";
import type { WatchItem } from "../../lib/store";
import { Btn, CopyBtn, Dot, Empty, KV, Panel, PanelTitle, Seg, Tag, inputCls } from "../ui";
import { ModuleCard, PendingCard, organizeResults } from "./Results";
import { ViewHead } from "./Shell";
import Runner from "./Runner";
import { cn } from "../../utils/cn";

/* ============================= AGENT ============================= */

function LookupTraceGraph({ target, names, results, running }: {
  target: string; names: string[]; results: ModuleResult[]; running: boolean;
}) {
  const steps = names.map((name, index) => ({
    name,
    result: results[index],
    index,
    items: results[index]?.list?.length ?? 0,
  })).sort((a, b) => b.items - a.items || a.name.localeCompare(b.name) || a.index - b.index);
  const rowHeight = 44;
  const height = Math.max(150, 70 + steps.length * rowHeight);
  const rootY = steps.length ? 35 + (steps.length - 1) * rowHeight / 2 : height / 2;

  return (
    <section className="mb-4 overflow-hidden rounded-2xl border border-ink-800 bg-ink-900/60">
      <header className="flex items-center gap-3 border-b border-ink-800 px-4 py-3">
        <div className="grid size-8 place-items-center rounded-xl bg-signal/10 text-signal"><Radar size={15} /></div>
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold text-ink-100">Live source graph</h3>
          <p className="text-xs text-ink-500">Checks with more returned items are listed first</p>
        </div>
        <span className="inline-flex items-center gap-2 text-xs text-ink-400">
          <span className={cn("size-1.5 rounded-full", running ? "animate-pulse bg-signal" : "bg-ink-500")} />
          {running ? `${results.length}/${names.length} complete` : `${results.length} checks`}
        </span>
      </header>
      <div className="max-h-[380px] overflow-auto p-3">
        <svg viewBox={`0 0 760 ${height}`} role="img" aria-label={`Live lookup graph for ${target}`} className="w-full min-w-[620px]">
          {steps.map((step, index) => {
            const y = 35 + index * rowHeight;
            const status = step.result?.status ?? (running && step.index === results.length ? "run" : "idle");
            const color = status === "ok" ? "#34d399" : status === "warn" ? "#fbbf24" : status === "err" ? "#fb7185" : status === "run" ? "#60a5fa" : "#64748b";
            const title = step.name.replace(/[_-]+/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
            return <g key={`${step.name}:${step.index}`}>
              <path d={`M 135 ${rootY} C 210 ${rootY}, 210 ${y}, 276 ${y}`} fill="none" stroke={color} strokeOpacity=".38" strokeWidth="1.5" />
              <circle cx="282" cy={y} r="6" fill="#0f172a" stroke={color} strokeWidth="2" />
              <text x="302" y={y + 4} fill="#e2e8f0" fontSize="12" fontWeight="600">{title.length > 34 ? `${title.slice(0, 32)}…` : title}</text>
              <text x="560" y={y + 4} fill={color} fontSize="10">{status === "run" ? "searching" : status}</text>
              <text x="625" y={y + 4} fill="#94a3b8" fontSize="10">{step.result ? `${step.result.rows.length} fields · ${step.items} items` : "waiting"}</text>
            </g>;
          })}
          <circle cx="112" cy={rootY} r="18" fill="#0f172a" stroke="#94a3b8" strokeOpacity=".7" />
          <text x="112" y={rootY + 4} textAnchor="middle" fill="#e2e8f0" fontSize="11" fontWeight="700">Q</text>
          <text x="10" y={rootY + 38} fill="#94a3b8" fontSize="10">{target.length > 16 ? `${target.slice(0, 14)}…` : target}</text>
        </svg>
      </div>
      <p className="border-t border-ink-800 px-4 py-2 text-xs text-ink-500">Counts include returned fields and list items; some lists are suggestions, not findings. Nothing here verifies identity.</p>
    </section>
  );
}

export function AgentView() {
  const { opts, pushEvent, addHistory, bumpSession } = useStore();
  const [q, setQ] = useState("");
  const [results, setResults] = useState<ModuleResult[]>([]);
  const [names, setNames] = useState<string[]>([]);
  const [running, setRunning] = useState(false);
  const [meta, setMeta] = useState<{ q: string; type: string; ms: number } | null>(null);
  const [chat, setChat] = useState<Array<{ role: "assistant" | "user"; text: string }>>([
    { role: "assistant", text: "Share a username, email, domain, IP address, or platform ID. I’ll choose the lookup type, run every enabled public-source check, and organize the results." },
  ]);
  const cancelRef = useRef(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; cancelRef.current = true; }; }, []);

  const run = useCallback(async (target?: string) => {
    const query = (target ?? q).trim();
    if (!query || running) return;
    setQ(query);
    cancelRef.current = false;
    const t = detectType(query);
    const nq = normalize(query, t);
    setChat((messages) => [...messages,
      { role: "user", text: query },
      { role: "assistant", text: `I identified this as ${TYPE_LABEL[t]}. I’m checking all enabled public sources now; returned evidence will stay grouped by source.` },
    ]);
    setNames(planModules(nq, t, opts).map((m) => m.name));
    setResults([]);
    setMeta({ q: nq, type: t, ms: 0 });
    setRunning(true);
    bumpSession();
    pushEvent("cmd", `agent engaged → ${nq}`);
    const rec = await runLookup(query, "auto", opts,
      (r) => { if (mounted.current) setResults((rs) => [...rs, r]); },
      (k, tx) => pushEvent(k, tx),
      () => cancelRef.current || !mounted.current,
    );
    if (!mounted.current) return;
    const stopped = cancelRef.current;
    setRunning(false);
    setMeta({ q: rec.q, type: rec.type, ms: rec.ms });
    if (rec.results.length) addHistory(rec);
    const failed = rec.results.filter((result) => result.status === "err").length;
    setChat((messages) => [...messages, {
      role: "assistant",
      text: stopped
        ? `Trace stopped after ${rec.results.length} checks. Results already returned are preserved below; unfinished checks are not treated as clean.`
        : failed
          ? `Trace complete: ${rec.results.length} checks returned, ${failed} unavailable or incomplete. Review each source card below; a failed check is not a clean result. Matches are leads, not verified identity.`
          : `Trace complete: ${rec.results.length} source checks returned. I’ve organized every returned result below. Treat matches as leads, not verified identity.`,
    }]);
    pushEvent("cmd", "trace complete");
  }, [q, running, opts, pushEvent, addHistory, bumpSession]);

  return (
    <div className="mx-auto max-w-6xl">
      <ViewHead title="Chatbot Tracer" sub="One prompt. Automatic target detection. Every enabled public-source check." />
      <section className="rounded-2xl border border-ink-750 bg-ink-900/75 overflow-hidden">
        <header className="flex items-center gap-3 px-4 py-3 border-b border-ink-800">
          <div className="grid size-9 place-items-center rounded-xl bg-signal/10 text-signal"><Bot size={18} /></div>
          <div className="min-w-0 flex-1">
            <h2 className="text-sm font-semibold text-ink-100">Tracer assistant</h2>
            <p className="text-xs text-ink-500">Runs all enabled checks for the detected identifier type</p>
          </div>
          {running && <span className="inline-flex items-center gap-2 text-xs text-ink-400"><span className="size-1.5 rounded-full bg-signal animate-pulse" />{results.length}/{names.length} checks</span>}
        </header>
        <div className="max-h-64 overflow-y-auto space-y-3 p-4" aria-live="polite">
          {chat.map((message, index) => (
            <div key={index} className={cn("flex gap-2.5", message.role === "user" && "justify-end")}>
              {message.role === "assistant" && <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-lg bg-ink-750 text-ink-300"><Bot size={14} /></span>}
              <p className={cn(
                "max-w-[min(88%,720px)] rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed",
                message.role === "assistant" ? "rounded-tl-sm bg-ink-800 text-ink-200" : "rounded-tr-sm bg-signal/15 text-ink-100",
              )}>{message.text}</p>
            </div>
          ))}
          {running && <p className="ml-9 text-xs text-ink-500">Checking sources · {results.length} of {names.length} complete</p>}
        </div>
        <form className="flex gap-2 border-t border-ink-800 p-3" onSubmit={(event) => { event.preventDefault(); void run(); }}>
          <input value={q} onChange={(event) => setQ(event.target.value)}
            placeholder="Username, email, domain, IP address, or platform ID"
            aria-label="Target to trace" spellCheck={false} autoComplete="off"
            className={cn(inputCls, "h-11 flex-1 bg-ink-950/70")} />
          <Btn kind="solid" className="h-11 px-4" disabled={running || !q.trim()}>
            {running ? <><RefreshCw size={14} className="animate-spin" /> Working</> : <><Send size={14} /> Trace</>}
          </Btn>
        </form>
        <p className="px-4 pb-3 text-xs text-ink-500">No private accounts are accessed. Suggestions and failed checks are kept distinct from returned evidence.</p>
      </section>

      {meta && (
        <div className="mt-5">
          <div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-ink-800 bg-ink-900/50 px-4 py-3">
            <span className="text-sm font-medium text-ink-100">{running ? "Live results" : "Trace results"}</span>
            <span className="text-xs text-ink-500">{TYPE_LABEL[meta.type as keyof typeof TYPE_LABEL]} · {results.length}{names.length ? `/${names.length}` : ""} checks · {meta.ms ? `${(meta.ms / 1000).toFixed(1)}s` : "in progress"}</span>
            <span className="flex-1" />
            <Btn kind="ghost" className="h-8 px-3" onClick={() => void run(meta.q)} disabled={running}><RefreshCw size={12} /> Run again</Btn>
            <Btn kind="line" className="h-8 px-3" onClick={() => {
              if (running) {
                cancelRef.current = true;
                setChat((messages) => [...messages, { role: "assistant", text: "I’ll stop after the current source check. Returned results will stay visible." }]);
              } else {
                setMeta(null); setResults([]); setQ("");
              }
            }}>{running ? "Stop" : "Clear"}</Btn>
          </div>
          <LookupTraceGraph target={meta.q} names={names} results={results} running={running} />
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
            {organizeResults(results).map((result, index) => <ModuleCard key={result.id} r={result} index={index} />)}
            {running && names[results.length] && <PendingCard name={names[results.length]} />}
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================= MACHINE ============================= */

export function MachineView() {
  const { view, go } = useStore();
  const tab = view === "machine:hash" ? "hash" : "ua";
  const [ua, setUa] = useState(typeof navigator !== "undefined" ? navigator.userAgent : "");
  const [hash, setHash] = useState("5f4dcc3b5aa765d61d8327deb882cf99");

  const parsed = useMemo(() => parseUA(ua), [ua]);
  const hid = useMemo(() => identifyHash(hash), [hash]);

  return (
    <div>
      <ViewHead title="Machine" sub="fingerprint artifacts · parsed fully offline"
        right={<Seg value={tab} onChange={(v) => go(v === "ua" ? "machine:ua" : "machine:hash")}
          options={[{ v: "ua", label: <span className="flex items-center gap-1.5"><Fingerprint size={11} /> User-Agent</span> }, { v: "hash", label: <span className="flex items-center gap-1.5"><Hash size={11} /> Hash ID</span> }]} />}
      />

      {tab === "ua" ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Panel>
            <PanelTitle right={<Btn kind="ghost" className="h-6 px-2 text-[10.5px]" onClick={() => setUa(navigator.userAgent)}>use mine</Btn>}>raw string</PanelTitle>
            <textarea value={ua} onChange={(e) => setUa(e.target.value)} rows={7} spellCheck={false}
              className={cn(inputCls, "h-auto py-2.5 font-mono text-[11.5px] leading-relaxed resize-none")} placeholder="Paste a User-Agent string…" />
            <div className="flex flex-wrap gap-1.5 mt-3">
              {[
                ["win chrome", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"],
                ["iphone safari", "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1"],
                ["googlebot", "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)"],
              ].map(([l, s]) => (
                <button key={l} onClick={() => setUa(s)} className="focusable font-mono text-[10px] px-2 py-1 rounded-md border border-ink-750 text-ink-400 hover:text-ink-100 hover:border-ink-500 cursor-pointer">{l}</button>
              ))}
            </div>
          </Panel>
          <Panel>
            <PanelTitle>decoded</PanelTitle>
            {ua.trim() ? (
              <>
                <div className="flex flex-wrap gap-1.5 mb-3">
                  <Tag tone="blue">{parsed.browser} {parsed.browserVer.split(".")[0]}</Tag>
                  <Tag>{parsed.os}</Tag>
                  <Tag>{parsed.device}</Tag>
                  {parsed.bot && <Tag tone="amber">automated client</Tag>}
                </div>
                <KV k="browser" v={parsed.browser} />
                <KV k="version" v={parsed.browserVer || "—"} mono />
                <KV k="engine" v={parsed.engine} />
                <KV k="os" v={parsed.os} />
                <KV k="device class" v={parsed.device} />
                <KV k="automation" v={parsed.bot ? "likely bot / script" : "no bot markers"} />
                <KV k="entropy hint" v={`${ua.length} chars · ${parsed.browserVer ? "version pinned" : "version masked"}`} mono />
              </>
            ) : <Empty icon={<Fingerprint size={22} />} title="Paste a UA string" />}
          </Panel>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Panel>
            <PanelTitle>hash input</PanelTitle>
            <input value={hash} onChange={(e) => setHash(e.target.value)} spellCheck={false}
              className={cn(inputCls, "font-mono text-[11.5px]")} placeholder="Paste a hash…" />
            <div className="flex flex-wrap gap-1.5 mt-3">
              {[
                ["md5", "5f4dcc3b5aa765d61d8327deb882cf99"],
                ["sha1", "5baa61e4c9b93f3f0682250b6cf8331b7ee68fd8"],
                ["sha256", "5e884898da28047151d0e56f8dc6292773603d0d6aabbdd62a11ef721d1542d8"],
                ["bcrypt", "$2y$10$N9qo8uLOickgx2ZMRZoMyeIjZAgcfl7p92ldGxad68LJZdL17lhWy"],
              ].map(([l, s]) => (
                <button key={l} onClick={() => setHash(s)} className="focusable font-mono text-[10px] px-2 py-1 rounded-md border border-ink-750 text-ink-400 hover:text-ink-100 hover:border-ink-500 cursor-pointer">{l}</button>
              ))}
            </div>
            {hash.trim() && (
              <div className="mt-4">
                <KV k="length" v={`${hid.len} chars`} mono />
                <KV k="charset" v={hid.charset} mono />
              </div>
            )}
          </Panel>
          <Panel>
            <PanelTitle>candidates</PanelTitle>
            {hash.trim() ? (
              <div className="space-y-3">
                {hid.candidates.map((c) => (
                  <div key={c.name}>
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-[12.5px] font-medium text-ink-100">{c.name}</span>
                      <span className="font-mono text-[10.5px] text-ink-400">{c.prob}%</span>
                    </div>
                    <div className="h-[4px] rounded-full bg-ink-750 overflow-hidden">
                      <div className={cn("h-full rounded-full", c.prob >= 70 ? "bg-signal/70" : c.prob >= 30 ? "bg-amberish/70" : "bg-ink-500")} style={{ width: `${c.prob}%` }} />
                    </div>
                  </div>
                ))}
                <div className="pt-2 border-t border-ink-750 flex flex-wrap gap-1.5">
                  <a className="focusable inline-flex items-center gap-1 rounded-lg border border-ink-600 bg-ink-800 px-2 py-1 text-[10.5px] font-mono text-ink-300 hover:text-ink-100" href={`https://crackstation.net/`} target="_blank" rel="noreferrer">CrackStation <ExternalLink size={9} /></a>
                  <a className="focusable inline-flex items-center gap-1 rounded-lg border border-ink-600 bg-ink-800 px-2 py-1 text-[10.5px] font-mono text-ink-300 hover:text-ink-100" href={`https://hashes.com/en/decrypt/hash`} target="_blank" rel="noreferrer">hashes.com <ExternalLink size={9} /></a>
                </div>
              </div>
            ) : <Empty icon={<Hash size={22} />} title="Paste a hash" />}
          </Panel>
        </div>
      )}
    </div>
  );
}

/* ============================= MONITOR ============================= */

async function lightCheck(item: WatchItem): Promise<{ status: WatchItem["status"]; note: string }> {
  const t = item.type;
  try {
    if (t === "username") {
      const res = await fetch(`https://api.github.com/users/${encodeURIComponent(item.target)}`);
      if (res.ok) { const j = await res.json(); return { status: "hit", note: `GitHub live · ${j.public_repos} repos · ${j.followers} followers` }; }
      return { status: "clear", note: "GitHub account absent" };
    }
    if (t === "domain") {
      const a = await dns(item.target, "A");
      return a.length ? { status: "hit", note: `resolves → ${a[0]}` } : { status: "clear", note: "no A record" };
    }
    if (t === "email") {
      const mx = await dns(item.target.split("@")[1] ?? "", "MX");
      return mx.length ? { status: "hit", note: `MX live → ${mx[0].slice(0, 40)}` } : { status: "clear", note: "domain cannot receive mail" };
    }
    if (t === "ip") {
      const res = await fetch(`https://ipapi.co/${item.target}/json/`);
      const j = await res.json();
      if (j.error) return { status: "fail", note: "geo source rate-limited" };
      return { status: "hit", note: `${j.city ?? "?"}, ${j.country_name ?? "?"} · ${j.org ?? ""}`.slice(0, 60) };
    }
    if (t === "discord") {
      const rows = snowflakeRows(item.target);
      return rows ? { status: "hit", note: `created ${rows[0].v.slice(0, 10)} · offline decode` } : { status: "fail", note: "invalid snowflake" };
    }
    if (t === "invite") {
      const code = inviteCode(item.target);
      if (!code) return { status: "fail", note: "not a valid invite code" };
      const res = await fetch(`https://discord.com/api/v10/invites/${encodeURIComponent(code)}?with_counts=true`);
      if (res.ok) { const j = await res.json(); return { status: "hit", note: `${j.guild?.name ?? "server"} · ${j.approximate_member_count ?? "?"} members` }; }
      return { status: "clear", note: "invite dead / expired" };
    }
    return { status: "clear", note: "no passive probe for this type" };
  } catch {
    return { status: "fail", note: "probe unreachable" };
  }
}

export function MonitorView() {
  const { watchlist, addWatch, removeWatch, updateWatch, pushEvent, pushNotif, requestSearch, toast } = useStore();
  const [target, setTarget] = useState("");
  const [checking, setChecking] = useState<Record<string, boolean>>({});
  const t = target.trim() ? detectType(target) : null;

  const check = useCallback(async (item: WatchItem) => {
    setChecking((c) => ({ ...c, [item.id]: true }));
    pushEvent("info", `monitor probe → ${item.target}`);
    const prev = item.status;
    const r = await lightCheck(item);
    updateWatch(item.id, { status: r.status, note: r.note, lastCheck: Date.now() });
    pushEvent(r.status === "hit" ? "ok" : r.status === "fail" ? "err" : "warn", `${item.target} → ${r.note}`);
    if (r.status === "hit" && prev !== "hit" && prev !== "idle") {
      pushNotif("Watchlist change", `${item.target}: ${r.note}`);
    }
    setChecking((c) => ({ ...c, [item.id]: false }));
  }, [pushEvent, updateWatch, pushNotif]);

  const checkAll = async () => {
    toast(`Probing ${watchlist.length} targets…`, "info");
    for (const item of watchlist) await check(item);
  };

  return (
    <div>
      <ViewHead title="Monitor" sub="passive watchlist · probes on demand, never scheduled against the target"
        right={watchlist.length > 0 ? <Btn kind="line" onClick={checkAll}><RefreshCw size={12} /> Check all</Btn> : undefined} />

      <div className="flex gap-2 mb-5">
        <input value={target} onChange={(e) => setTarget(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && target.trim() && t) { addWatch(normalize(target, t), t); setTarget(""); } }}
          placeholder="Add target — username, email, IP, domain, invite…" spellCheck={false} className={cn(inputCls, "flex-1")} />
        {t && <Tag tone="blue" className="self-center hidden sm:inline-flex">{TYPE_LABEL[t]}</Tag>}
        <Btn kind="solid" disabled={!target.trim()} onClick={() => { if (t) { addWatch(normalize(target, t), t); setTarget(""); } }}>
          <Plus size={13} /> Watch
        </Btn>
      </div>

      {watchlist.length === 0 ? (
        <Empty icon={<Eye size={26} />} title="Nothing on the board" sub="add a selector to start passive tracking" />
      ) : (
        <div className="space-y-2">
          {watchlist.map((w) => (
            <Panel key={w.id} pad={false} className="anim-fade">
              <div className="flex flex-wrap items-center gap-3 px-4 py-3">
                <Dot status={checking[w.id] ? "run" : w.status === "hit" ? "ok" : w.status === "fail" ? "err" : w.status === "clear" ? "warn" : "idle"} />
                <button onClick={() => requestSearch(w.target)} className="focusable font-mono text-[12.5px] text-ink-100 hover:underline cursor-pointer truncate max-w-[220px]">{w.target}</button>
                <Tag>{TYPE_LABEL[w.type] ?? w.type}</Tag>
                <span className="text-[11px] text-ink-400 flex-1 min-w-[140px] truncate">{checking[w.id] ? "probing…" : w.note}</span>
                <span className="font-mono text-[9.5px] text-ink-500 hidden md:inline">
                  {w.lastCheck ? new Date(w.lastCheck).toTimeString().slice(0, 5) : "—"}
                </span>
                <div className="flex items-center gap-1">
                  <Btn kind="ghost" className="h-7 px-2" title="Probe now" onClick={() => check(w)} disabled={!!checking[w.id]}>
                    <RefreshCw size={12} className={checking[w.id] ? "animate-spin" : ""} />
                  </Btn>
                  <Btn kind="ghost" className="h-7 px-2" title="Full lookup" onClick={() => requestSearch(w.target)}><SearchIcon size={12} /></Btn>
                  <Btn kind="ghost" className="h-7 px-2 hover:text-danger" title="Remove" onClick={() => removeWatch(w.id)}><Trash2 size={12} /></Btn>
                </div>
              </div>
            </Panel>
          ))}
        </div>
      )}
    </div>
  );
}

/* ============================= DEEP SEARCH ============================= */

const ENGINES: Record<string, { label: string; url: (q: string) => string }> = {
  google: { label: "Google", url: (q) => `https://www.google.com/search?q=${encodeURIComponent(q)}` },
  bing: { label: "Bing", url: (q) => `https://www.bing.com/search?q=${encodeURIComponent(q)}` },
  ddg: { label: "DuckDuckGo", url: (q) => `https://duckduckgo.com/?q=${encodeURIComponent(q)}` },
  yandex: { label: "Yandex", url: (q) => `https://yandex.com/search/?text=${encodeURIComponent(q)}` },
  startpage: { label: "Startpage", url: (q) => `https://www.startpage.com/sp/search?query=${encodeURIComponent(q)}` },
};

const DORK_CATS: Array<{ id: string; label: string; make: (q: string) => string[] }> = [
  { id: "identity", label: "Identity", make: (q) => [`"${q}"`, `"${q}" ("about me" | "profile" | "bio")`, `intext:"${q}" ("email" | "contact")`] },
  { id: "social", label: "Social", make: (q) => [`site:facebook.com | site:instagram.com "${q}"`, `site:linkedin.com/in "${q}"`, `site:tiktok.com | site:twitch.tv "${q}"`] },
  { id: "documents", label: "Documents", make: (q) => [`"${q}" filetype:pdf | filetype:docx | filetype:xlsx`] },
  { id: "pastes", label: "Pastes", make: (q) => [`"${q}" site:pastebin.com | site:ghostbin.com | site:controlc.com`] },
  { id: "code", label: "Code", make: (q) => [`"${q}" site:github.com | site:gitlab.com | site:bitbucket.org`] },
  { id: "images", label: "Images", make: (q) => [`"${q}" site:flickr.com | site:imgur.com | site:500px.com`] },
  { id: "breach", label: "Breach mentions", make: (q) => [`"${q}" ("leak" | "breach" | "dump" | "combolist")`] },
];

export function DeepSearchView() {
  const [q, setQ] = useState("");
  const [engine, setEngine] = useState("google");
  const [cats, setCats] = useState<Record<string, boolean>>({ identity: true, social: true, documents: true });
  const { pushEvent } = useStore();

  const dorks = useMemo(() => {
    if (!q.trim()) return [];
    return DORK_CATS.filter((c) => cats[c.id]).flatMap((c) => c.make(q.trim()).map((d) => ({ cat: c.label, d })));
  }, [q, cats]);

  return (
    <div>
      <ViewHead title="Deep Search" sub="weaponized dork sets · fired through the engine of your choice" />
      <div className="flex flex-col sm:flex-row gap-2 mb-4">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Selector or phrase to hunt…" spellCheck={false} autoFocus className={cn(inputCls, "h-10 flex-1")} />
        <select value={engine} onChange={(e) => setEngine(e.target.value)} className={cn(inputCls, "h-10 w-full sm:w-[150px] cursor-pointer")}>
          {Object.entries(ENGINES).map(([k, v]) => <option key={k} value={k} className="bg-ink-850">{v.label}</option>)}
        </select>
      </div>

      <div className="flex flex-wrap gap-1.5 mb-5">
        {DORK_CATS.map((c) => (
          <button key={c.id} onClick={() => setCats((s) => ({ ...s, [c.id]: !s[c.id] }))}
            className={cn(
              "focusable h-7 px-3 rounded-full border text-[11.5px] font-medium transition-colors cursor-pointer",
              cats[c.id] ? "border-ink-400 bg-ink-700 text-ink-100" : "border-ink-700 text-ink-400 hover:text-ink-200 hover:border-ink-500",
            )}>
            {c.label}
          </button>
        ))}
      </div>

      {dorks.length === 0 ? (
        <Empty icon={<Radar size={26} />} title="No dorks armed" sub="type a selector — the set builds as you type" />
      ) : (
        <div className="space-y-2">
          {dorks.map(({ cat, d }, i) => (
            <Panel key={i} pad={false} className="anim-fade">
              <div className="flex items-center gap-3 px-4 py-2.5">
                <Tag className="shrink-0 hidden sm:inline-flex">{cat}</Tag>
                <code className="flex-1 font-mono text-[11.5px] text-ink-200 truncate">{d}</code>
                <CopyBtn text={d} />
                <a
                  href={ENGINES[engine].url(d)} target="_blank" rel="noreferrer"
                  onClick={() => pushEvent("info", `dork fired → ${ENGINES[engine].label}`)}
                  className="focusable shrink-0 inline-flex items-center gap-1.5 h-7 px-2.5 rounded-lg border border-ink-600 bg-ink-800 text-[11px] font-medium text-ink-200 hover:text-ink-100 hover:border-ink-500 transition-colors"
                >
                  Fire <ExternalLink size={10} />
                </a>
              </div>
            </Panel>
          ))}
          <div className="pt-2 font-mono text-[10px] text-ink-500">{dorks.length} dorks · engine: {ENGINES[engine].label} · results open externally</div>
        </div>
      )}
    </div>
  );
}

/* ============================= EMAIL / DOMAIN ============================= */

export function EmailView() {
  return (
    <div>
      <ViewHead title="Email" sub="anatomy · mx · gravatar anchor · exposure hand-offs" />
      <Runner type="email" label="addr" placeholder="target@domain.tld" examples={["torvalds@linux-foundation.org", "support@github.com"]} />
    </div>
  );
}

export function DomainView() {
  return (
    <div>
      <ViewHead title="Domain" sub="rdap registry · dns surface · reputation pivots" />
      <Runner type="domain" label="zone" placeholder="example.com or full URL" examples={["github.com", "wikipedia.org"]} />
    </div>
  );
}

