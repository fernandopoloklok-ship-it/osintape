import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Activity, Bot, Send, Plus, RefreshCw, Search as SearchIcon, Trash2, ExternalLink, Fingerprint, Hash, Eye, Radar } from "lucide-react";
import type { ModuleResult } from "../../lib/engine";
import { agentAmbiguousPrompt, agentConversationReply, agentLookupComplete, agentLookupStart, agentLookupThinking, agentThinkingText, extractAgentTarget, isAgentConfirmation, isAmbiguousBareUsername } from "../../lib/agent-language";
import { TYPE_LABEL, detectType, dns, normalize, planModules, runLookup, parseUA, identifyHash, snowflakeRows, inviteCode } from "../../lib/engine";
import { useStore } from "../../lib/store";
import type { WatchItem } from "../../lib/store";
import { Btn, CopyBtn, Dot, Empty, KV, Panel, PanelTitle, Seg, Tag, inputCls } from "../ui";
import { ModuleCard, PendingCard, organizeResults } from "./Results";
import { ViewHead } from "./Shell";
import Runner from "./Runner";
import { cn } from "../../utils/cn";
import LookupTraceGraph from "./LookupTraceGraph";

/* ============================= AGENT ============================= */

export function AgentView() {
  const { opts, pushEvent, addHistory, bumpSession, reserveLookup } = useStore();
  const [q, setQ] = useState("");
  const [results, setResults] = useState<ModuleResult[]>([]);
  const [names, setNames] = useState<string[]>([]);
  const [running, setRunning] = useState(false);
  const [responding, setResponding] = useState(false);
  const [thinkingPhase, setThinkingPhase] = useState(0);
  const [thinkingMessage, setThinkingMessage] = useState("");
  const [thinkingMode, setThinkingMode] = useState<"reply" | "lookup">("reply");
  const [pendingUsername, setPendingUsername] = useState<string | null>(null);
  const [meta, setMeta] = useState<{ q: string; type: string; ms: number } | null>(null);
  const [chat, setChat] = useState<Array<{ role: "assistant" | "user"; text: string }>>([
    { role: "assistant", text: "Good day — I am Intel Agent, ArchiveHunt’s analytical assistant. State your objective in ordinary language: a handle, an email address, a full name, a domain, an IPv4 address, or a platform identifier. I will resolve the identifier, dispatch it across the enabled sources, and consolidate everything that surfaces. When an input could be either conversation or a target, I will confirm before any lookup is spent." }
  ]);
  const [agentStage, setAgentStage] = useState("");
  const chatEndRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef(false);
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; cancelRef.current = true; }; }, []);
  useEffect(() => {
    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    chatEndRef.current?.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "end" });
  }, [chat, running, responding, results.length]);

  const run = useCallback(async (target?: string, userMessage?: string) => {
    const query = (target ?? q).trim();
    if (!query || running || responding) return;
    let lookupText = query;
    const displayedMessage = userMessage ?? query;
    setQ(displayedMessage);
    cancelRef.current = false;
    const confirmation = isAgentConfirmation(query);
    if (pendingUsername && confirmation === "yes") {
      lookupText = `look up username: ${pendingUsername}`;
      setPendingUsername(null);
    } else if (pendingUsername && confirmation === "no") {
      setPendingUsername(null);
      setQ("");
      setChat((messages) => [...messages,
        { role: "user", text: displayedMessage },
        { role: "assistant", text: "Okay, I won’t run a lookup. What would you like to talk about or check instead?" },
      ]);
      return;
    }
    const targetQuery = extractAgentTarget(lookupText);
    if (targetQuery && isAmbiguousBareUsername(query)) {
      setChat((messages) => [...messages,
        { role: "user", text: query },
        { role: "assistant", text: agentAmbiguousPrompt(query, targetQuery) },
      ]);
      setPendingUsername(targetQuery);
      setQ("");
      return;
    }
    if (targetQuery && !(await reserveLookup("agent"))) return;
    setPendingUsername(null);
    if (!targetQuery) {
      setChat((messages) => [...messages, { role: "user", text: displayedMessage }]);
      setResponding(true);
      setThinkingPhase(0);
      setThinkingMessage(query);
      setThinkingMode("reply");
      setQ("");
      // The reply is selected by transparent local language rules, not model
      // reasoning. Use a short, staged compose interval to make status changes
      // legible without implying that a generative model is running.
      const response = agentConversationReply(query)
        ?? "I can help with source-backed lookups, but I need a target or a clearer request. Try a username, full name, email, domain, IP address, or supported platform ID.";
      const composeMs = Math.min(3200, Math.max(1850, response.split(/\s+/).length * 68));
      const phaseTimers = [850, 1650].map((delay, index) => window.setTimeout(() => setThinkingPhase(index + 1), delay));
      await new Promise((resolve) => window.setTimeout(resolve, composeMs));
      phaseTimers.forEach((timer) => window.clearTimeout(timer));
      if (!mounted.current) return;
      setChat((messages) => [...messages, { role: "assistant", text: response }]);
      setResponding(false);
      setAgentStage("");
      return;
    }
    const t = detectType(targetQuery);
    const nq = normalize(targetQuery, t);
    const planned = planModules(nq, t, opts).map((module) => module.name);
    setChat((messages) => [...messages,
      { role: "user", text: displayedMessage },
      { role: "assistant", text: agentLookupThinking(displayedMessage, 0) },
    ]);
    setResponding(true);
    setThinkingPhase(0);
    setThinkingMessage(displayedMessage);
    setThinkingMode("lookup");
    const lookupPhaseTimers = [850, 1650].map((delay, index) => window.setTimeout(() => setThinkingPhase(index + 1), delay));
    await new Promise((resolve) => window.setTimeout(resolve, 2150));
    lookupPhaseTimers.forEach((timer) => window.clearTimeout(timer));
    if (!mounted.current) return;
    setResponding(false);
    setChat((messages) => [...messages, { role: "assistant", text: agentLookupStart(displayedMessage, TYPE_LABEL[t], planned.length) }]);
    setNames(planned);
    setAgentStage(planned.length ? `Preparing ${planned.length} source checks` : "No sources are enabled for this identifier type");
    setResults([]);
    setMeta({ q: nq, type: t, ms: 0 });
    setRunning(true);
    bumpSession();
    pushEvent("cmd", `agent engaged → ${nq}`);
    const rec = await runLookup(targetQuery, "auto", opts,
      (r) => {
        if (!mounted.current) return;
        setResults((rs) => [...rs, r]);
        const reply = r.status === "err" ? "unavailable" : r.status === "warn" ? "partial reply" : "replied";
        setAgentStage(`${r.source}: ${reply}`);
      },
      (k, tx) => pushEvent(k, tx),
      () => cancelRef.current || !mounted.current,
    );
    if (!mounted.current) return;
    const stopped = cancelRef.current;
    setRunning(false);
    setMeta({ q: rec.q, type: rec.type, ms: rec.ms });
    if (rec.results.length) addHistory(rec);
    const failed = rec.results.filter((result) => result.status === "err").length;
    const partial = rec.results.filter((result) => result.status === "warn").length;
    setAgentStage(stopped ? "You stopped the lookup" : "Source checks complete");
    const outcome = stopped ? "stopped" : planned.length === 0 ? "no-sources" : rec.results.length === 0 ? "no-results" : failed || partial ? "partial" : "done";
    const ending = agentLookupComplete(displayedMessage, outcome, rec.results.length, failed, partial);
    setChat((messages) => [...messages, { role: "assistant", text: ending }]);
    pushEvent("cmd", "trace complete");
  }, [q, running, responding, pendingUsername, opts, pushEvent, addHistory, bumpSession, reserveLookup]);

  return (
    <div className="mx-auto max-w-6xl">
      <ViewHead title="Intel Agent" />
      <section className="intelz-agent-shell overflow-hidden rounded-[1.75rem] border border-zinc-200/10 bg-gradient-to-br from-[#141414]/95 via-[#0e0e0e]/95 to-[#0a0a0a]/95 shadow-[0_26px_90px_-55px_#a8a8a855] backdrop-blur-xl" aria-label="Conversation with Intel Agent">
        <header className="flex items-center gap-3 border-b border-white/[.07] px-4 py-3.5 sm:px-5">
          <div className="intelz-agent-avatar grid size-12 shrink-0 place-items-center rounded-full border border-[#a8a8a8]/40 bg-[#a8a8a8]/[.12] text-zinc-100 shadow-[0_0_18px_rgba(168,168,168,0.22)]"><Bot size={22} /></div>
          <div className="min-w-0 flex-1">
            <h2 className="text-[17px] font-semibold tracking-tight text-white">Intel Agent</h2>
            <p className="mt-0.5 text-[13px] text-ink-400">Autonomous source analysis, in plain conversation</p>
          </div>
          <span className="hidden rounded-full border border-[#a8a8a8]/35 bg-[#a8a8a8]/[.10] px-3 py-1.5 font-mono text-[11px] text-[#d8d8d8] sm:inline" aria-label="Daily Intel Agent quota: 10 lookups">
            10 / day
          </span>
          <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 font-mono text-[11px] uppercase tracking-wider", (running || responding) ? "border-[#a8a8a8]/50 bg-[#a8a8a8]/[.14] text-[#eeeeee]" : "border-white/[.08] bg-white/[.025] text-ink-500")}>
            <Activity size={11} />{responding ? "Thinking…" : running ? `${results.length}/${names.length} live` : "Ready"}
          </span>
        </header>
        <div className="intelz-agent-transcript max-h-[460px] min-h-[280px] space-y-5 overflow-y-auto px-4 py-6 sm:px-6" aria-live="polite" aria-busy={running || responding}>
          {chat.map((message, index) => (
            <div key={index} className={cn("intelz-agent-message flex gap-3", message.role === "user" && "justify-end")}>
              {message.role === "assistant" && <span className="mt-0.5 grid size-9 shrink-0 place-items-center rounded-full border border-[#a8a8a8]/35 bg-[#a8a8a8]/[.10] text-zinc-100"><Bot size={16} /></span>}
              <p className={cn(
                "max-w-[min(88%,760px)] rounded-[1.25rem] px-5 py-3.5 text-[15px] leading-[1.65] shadow-[inset_0_1px_#ffffff08]",
                message.role === "assistant" ? "bg-white/[.045] text-ink-200" : "border border-[#a8a8a8]/30 bg-[#a8a8a8]/[.12] text-zinc-50",
              )}>{message.text}</p>
            </div>
          ))}
          {pendingUsername && <div className="intelz-agent-message ml-10 flex flex-wrap items-center gap-2 rounded-2xl border border-zinc-200/10 bg-zinc-300/[.035] px-3.5 py-3" role="group" aria-label={`Confirm username lookup for ${pendingUsername}`}>
            <span className="mr-auto text-[11px] text-ink-400">Search <span className="font-mono text-zinc-100">@{pendingUsername}</span> with ArchiveHunt?</span>
            <Btn kind="solid" className="h-8 px-3 text-[10px]" onClick={() => {
              const target = pendingUsername;
              setPendingUsername(null);
              void run(`look up username: ${target}`, `Yes, search @${target} as a username`);
            }}>Search username</Btn>
            <Btn kind="ghost" className="h-8 px-3 text-[10px]" onClick={() => {
              setPendingUsername(null);
              setChat((messages) => [...messages, { role: "assistant", text: "Got it—I won’t search that. What would you like to talk about or check instead?" }]);
            }}>No, just chatting</Btn>
          </div>}
          {responding && <div className="intelz-agent-message ml-10 flex max-w-[390px] items-start gap-3 rounded-2xl border border-zinc-200/10 bg-zinc-300/[.04] px-3.5 py-3" role="status">
            <span className="intelz-typing-dots mt-1 flex items-center gap-1"><i/><i/><i/></span>
            <div className="min-w-0 flex-1"><div className="text-[11px] font-medium text-zinc-100">Thinking…</div><div className="mt-1 text-[10px] text-ink-500">{thinkingMode === "lookup" ? agentLookupThinking(thinkingMessage, thinkingPhase) : agentThinkingText(thinkingMessage, thinkingPhase)}</div></div>
          </div>}
          {running && <div className="intelz-agent-message ml-10 flex max-w-[390px] items-start gap-3 rounded-2xl border border-zinc-200/10 bg-zinc-300/[.04] px-3.5 py-3" role="status">
            <span className="intelz-typing-dots mt-1 flex items-center gap-1"><i/><i/><i/></span>
            <div className="min-w-0 flex-1"><div className="text-[11px] font-medium text-zinc-100">On it</div><div className="mt-1 truncate text-[10px] text-ink-500">{agentStage || "Checking enabled sources"}</div><div className="mt-2 h-1 overflow-hidden rounded-full bg-white/[.06]"><div className="intelz-agent-progress h-full rounded-full bg-gradient-to-r from-[#777777] to-[#d8d8d8] transition-[width] duration-500" style={{ width: `${names.length ? Math.min(100, results.length / names.length * 100) : 0}%` }}/></div></div>
          </div>}
          <div ref={chatEndRef}/>
        </div>
        <form className="intelz-agent-composer flex gap-2 border-t border-white/[.07] p-3 sm:p-4" onSubmit={(event) => { event.preventDefault(); void run(); }}>
          <input value={q} onChange={(event) => setQ(event.target.value)}
            placeholder="Try ‘look up username: torvalds’ or paste an @handle…"
            aria-label="Identifier to investigate" spellCheck={false} autoComplete="off"
            className={cn(inputCls, "h-14 flex-1 rounded-full border-white/[.09] bg-black/25 px-6 text-[15px] placeholder:text-ink-600 focus:border-[#a8a8a8]/60 focus:ring-[#a8a8a8]/15 focus:shadow-[0_0_18px_rgba(168,168,168,0.18)]")} />
          <Btn kind="solid" className="h-14 rounded-full px-6 text-[14px]" disabled={running || responding || !q.trim()}>
            {running ? <><RefreshCw size={15} className="animate-spin" /> Checking</> : <><Send size={15} /> Send</>}
          </Btn>
        </form>
        {!meta && <div className="flex flex-wrap items-center gap-2 px-5 pb-3" aria-label="Try an example request">
          <span className="mr-1 font-mono text-[10px] uppercase tracking-wider text-ink-600">Try</span>
          {["Could you look into github.com?", "Check whether 8.8.8.8 has profiles", "What can you find about @torvalds?"].map((suggestion) => <button key={suggestion} type="button" onClick={() => setQ(suggestion)} className="intelz-agent-suggestion focusable rounded-full border border-white/[.08] bg-white/[.025] px-3.5 py-2 text-[12px] text-ink-400 transition-colors hover:border-[#a8a8a8]/40 hover:bg-[#a8a8a8]/[.10] hover:text-zinc-100">{suggestion}</button>)}
        </div>}
        <p className="px-5 pb-4 text-[12px] leading-relaxed text-ink-600">Username lookups use ArchiveHunt only and show the profile or corpus records it returns. Other lookup types use their enabled public sources. Matches are leads to review, not verified identity.</p>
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
      <ViewHead center title="Machine" sub="fingerprint artifacts · parsed fully offline"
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
  const { watchlist, addWatch, removeWatch, updateWatch, pushEvent, pushNotif, requestSearch, toast, reserveLookup } = useStore();
  const [target, setTarget] = useState("");
  const [checking, setChecking] = useState<Record<string, boolean>>({});
  const t = target.trim() ? detectType(target) : null;

  const check = useCallback(async (item: WatchItem) => {
    if (!(await reserveLookup())) return;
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
  }, [pushEvent, updateWatch, pushNotif, reserveLookup]);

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
      <ViewHead center title="Deep Search" sub="weaponized dork sets · fired through the engine of your choice" />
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
      <ViewHead center title="Email" sub="anatomy · mx · gravatar anchor · exposure hand-offs" />
      <Runner type="email" label="addr" placeholder="target@domain.tld" examples={["torvalds@linux-foundation.org", "support@github.com"]} />
    </div>
  );
}

export function DomainView() {
  return (
    <div>
      <ViewHead center title="Domain" sub="rdap registry · dns surface · reputation pivots" />
      <Runner type="domain" label="zone" placeholder="example.com or full URL" examples={["github.com", "wikipedia.org"]} />
    </div>
  );
}

