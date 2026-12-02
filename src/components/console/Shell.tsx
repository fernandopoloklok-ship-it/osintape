import { useEffect, useRef, useState } from "react";
import type { ComponentType, ReactNode } from "react";
import {
  Search, Bot, Cpu, Eye, Radar, Mail, Globe, MapPin, UserSearch, Split, Bitcoin,
  Network, History, Bell, Megaphone, CircleHelp, Home, ChevronRight,
  ChevronDown, Terminal, Trash2, Menu, Link2,
} from "lucide-react";
import { cn } from "../../utils/cn";
import { useStore } from "../../lib/store";
import { timeAgo } from "../../lib/engine";
import { Dot, Modal, Tag, Wordmark, DiscordGlyph, RobloxGlyph, TikTokGlyph, RedditGlyph, GithubGlyph, useAutoScroll } from "../ui";

/* ============================= nav registry ============================= */

type Icon = ComponentType<{ size?: number; className?: string }>;
export interface NavItem { id: string; label: string; icon: Icon; children?: Array<{ id: string; label: string }> }
export interface NavSection { title: string; items: NavItem[] }

export const NAV: NavSection[] = [
  {
    title: "Intelligence",
    items: [
      { id: "search", label: "Search", icon: Search },
      { id: "agent", label: "Agent", icon: Bot },
      { id: "machine", label: "Machine", icon: Cpu, children: [{ id: "machine:ua", label: "User-Agent" }, { id: "machine:hash", label: "Hash ID" }] },
      { id: "monitor", label: "Monitor", icon: Eye },
      { id: "deepsearch", label: "Deep Search", icon: Radar },
      { id: "email", label: "Email", icon: Mail },
      { id: "domain", label: "Domain", icon: Globe },
    ],
  },
  {
    title: "Platforms",
    items: [
      { id: "discord", label: "Discord", icon: DiscordGlyph },
      { id: "roblox", label: "Roblox", icon: RobloxGlyph },
      { id: "tiktok", label: "TikTok", icon: TikTokGlyph },
      { id: "github", label: "GitHub", icon: GithubGlyph },
      { id: "reddit", label: "Reddit", icon: RedditGlyph },
    ],
  },
  {
    title: "Tools",
    items: [
      { id: "geolocation", label: "Geolocation", icon: MapPin },
      { id: "person", label: "Person Search", icon: UserSearch },
      { id: "doublecounter", label: "Double Counter", icon: Split },
      { id: "grabify", label: "Grabify", icon: Link2 },
      { id: "crypto", label: "Crypto", icon: Bitcoin },
      { id: "network", label: "Network", icon: Network, children: [{ id: "network:subnet", label: "Subnet" }, { id: "network:ports", label: "Ports" }, { id: "network:oui", label: "MAC / OUI" }] },
    ],
  },
  {
    title: "Activity",
    items: [{ id: "history", label: "History", icon: History }],
  },
];

export function findNav(view: string): { section: string; label: string; sub?: string } {
  for (const s of NAV) {
    for (const it of s.items) {
      if (it.id === view) return { section: s.title, label: it.label };
      const ch = it.children?.find((c) => c.id === view);
      if (ch) return { section: s.title, label: it.label, sub: ch.label };
    }
  }
  return { section: "Intelligence", label: "Search" };
}

/* ============================= sidebar ============================= */

export function Sidebar({ onNavigate, onExit }: { onNavigate?: () => void; onExit: () => void }) {
  const { view, go, history } = useStore();
  const [open, setOpen] = useState<Record<string, boolean>>({ machine: view.startsWith("machine:"), network: view.startsWith("network:") });
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const nav = (id: string) => { go(id); onNavigate?.(); };

  return (
    <aside className="h-full w-[218px] shrink-0 border-r border-ink-800 bg-ink-900/85 backdrop-blur-md flex flex-col">
      <button onClick={onExit} className="focusable flex items-center h-14 px-4 border-b border-ink-800 cursor-pointer hover:bg-ink-850 transition-colors" title="Back to landing">
        <Wordmark />
      </button>

      <nav className="flex-1 overflow-y-auto px-3 py-3">
        {NAV.map((sec) => (
          <div key={sec.title} className="mb-4">
            <button
              onClick={() => setCollapsed((c) => ({ ...c, [sec.title]: !c[sec.title] }))}
              className="focusable w-full flex items-center gap-1.5 px-1.5 mb-1.5 cursor-pointer group"
            >
              <ChevronDown size={10} className={cn("text-ink-500 transition-transform", collapsed[sec.title] && "-rotate-90")} />
              <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-ink-400 group-hover:text-ink-300">{sec.title}</span>
              <span className="flex-1 border-t border-dashed border-ink-750 ml-1" />
            </button>

            {!collapsed[sec.title] && (
              <div className="ml-[7px] border-l border-ink-750 pl-2 space-y-px">
                {sec.items.map((it) => {
                  const active = view === it.id || view.startsWith(it.id + ":");
                  const Ico = it.icon;
                  return (
                    <div key={it.id}>
                      <div
                        className={cn(
                          "relative flex items-center gap-2.5 rounded-lg pr-1.5 h-[30px] text-[12.5px] transition-colors cursor-pointer group",
                          active ? "bg-ink-750 text-ink-100" : "text-ink-300 hover:text-ink-100 hover:bg-ink-850",
                        )}
                        onClick={() => nav(it.children ? it.children[0].id : it.id)}
                      >
                        {active && <span className="absolute -left-[9px] top-[7px] h-4 w-[2px] bg-ink-100" />}
                        <span className="pl-2.5"><Ico size={13.5} className={active ? "text-ink-100" : "text-ink-400 group-hover:text-ink-200"} /></span>
                        <span className="flex-1 truncate">{it.label}</span>
                        {it.id === "history" && history.length > 0 && (
                          <span className="font-mono text-[9.5px] text-ink-500">{history.length}</span>
                        )}
                        {it.children && (
                          <button
                            onClick={(e) => { e.stopPropagation(); setOpen((o) => ({ ...o, [it.id]: !o[it.id] })); }}
                            className="focusable p-0.5 text-ink-500 hover:text-ink-200 cursor-pointer"
                          >
                            <ChevronRight size={11} className={cn("transition-transform duration-150", open[it.id] && "rotate-90")} />
                          </button>
                        )}
                      </div>
                      {it.children && open[it.id] && (
                        <div className="ml-[22px] border-l border-ink-750 pl-2 mt-px space-y-px">
                          {it.children.map((c) => (
                            <button
                              key={c.id} onClick={() => nav(c.id)}
                              className={cn(
                                "focusable w-full text-left px-2.5 h-[26px] rounded-md text-[11.5px] transition-colors cursor-pointer",
                                view === c.id ? "text-ink-100 bg-ink-800" : "text-ink-400 hover:text-ink-200",
                              )}
                            >{c.label}</button>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ))}
      </nav>

    </aside>
  );
}

/* ============================= changelog ============================= */

const CHANGELOG: Array<{ v: string; date: string; items: string[] }> = [
  { v: "v2.1", date: "2026-02-19", items: ["Every module unrestricted — tiers, credits and paywalls burned", "Erasure engine — the Collector renders, seethes, and is unmade behind you", "Breach corpus wired into Email", "Comment archive wired into Reddit", "TikTok live relay with offline fallback", "Geo fallback relays + BTC ledger fallback"] },
  { v: "v2.0", date: "2026-02-11", items: ["Agent pipelines — chained module runs with live plan", "Chain footprint — BTC / ETH / LTC balances via public ledgers", "Network toolkit — subnet math, port intel, OUI vendor", "Snowflake decoder rebuilt — fully offline", "Hardened relay routes for Roblox", "Liquid ink background engine (WebGL)"] },
  { v: "v1.4", date: "2026-01-08", items: ["RDAP registry lookups replace legacy whois", "Gravatar identity anchor probe", "Double Counter similarity engine"] },
  { v: "v1.0", date: "2025-11-30", items: ["Initial console — search, sweep, dorks", "Zero-contact module policy"] },
];

export function ChangelogModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  return (
    <Modal open={open} onClose={onClose} title={<span className="flex items-center gap-2"><Megaphone size={14} className="text-blood" /> Changelog</span>} wide>
      <div className="space-y-6">
        {CHANGELOG.map((r, i) => (
          <div key={r.v}>
            <div className="flex items-center gap-2.5 mb-2.5">
              <Tag tone={i === 0 ? "red" : "dim"}>{r.v}</Tag>
              <span className="font-mono text-[10.5px] text-ink-500">{r.date}</span>
              {i === 0 && <span className="font-mono text-[9.5px] text-blood uppercase tracking-widest">current</span>}
            </div>
            <ul className="space-y-1.5">
              {r.items.map((it) => (
                <li key={it} className="flex gap-2.5 text-[12.5px] text-ink-200">
                  <span className="text-ink-500 font-mono text-[11px] mt-px">+</span>{it}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </Modal>
  );
}

/* ============================= topbar ============================= */

export function Topbar({ onMenu }: { onMenu: () => void }) {
  const { view, go, notifs, markNotifsRead } = useStore();
  const crumb = findNav(view);
  const [pop, setPop] = useState<"bell" | "help" | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const unread = notifs.some((n) => !n.read);

  useEffect(() => {
    const fn = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setPop(null);
    };
    window.addEventListener("mousedown", fn);
    return () => window.removeEventListener("mousedown", fn);
  }, []);

  return (
    <div ref={wrapRef} className="relative z-40">
      <header className="h-14 shrink-0 border-b border-ink-800 bg-ink-900/70 backdrop-blur-md flex items-center gap-2 px-3 sm:px-4">
        <button onClick={onMenu} className="focusable lg:hidden p-1.5 text-ink-300 hover:text-ink-100 cursor-pointer"><Menu size={16} /></button>

        {/* breadcrumbs */}
        <div className="flex items-center gap-1.5 min-w-0 text-[12px]">
          <button onClick={() => go("search")} className="focusable text-ink-400 hover:text-ink-100 cursor-pointer p-1"><Home size={13} /></button>
          <span className="text-ink-600">/</span>
          <span className="text-ink-400 hidden sm:inline">{crumb.section}</span>
          <span className="text-ink-600 hidden sm:inline">/</span>
          <span className="font-semibold text-ink-100 truncate">{crumb.label}</span>
          {crumb.sub && (<><span className="text-ink-600">/</span><span className="text-ink-300 truncate">{crumb.sub}</span></>)}
        </div>

        <div className="flex-1" />

        {/* actions */}
        <button
          onClick={() => setPop(pop === "help" ? null : "help")}
          className="focusable p-1.5 text-ink-400 hover:text-ink-100 cursor-pointer" title="Shortcuts"
        ><CircleHelp size={15} /></button>

        <button
          onClick={() => { setPop(pop === "bell" ? null : "bell"); if (pop !== "bell") markNotifsRead(); }}
          className="focusable relative p-1.5 text-ink-400 hover:text-ink-100 cursor-pointer" title="Notifications"
        >
          <Bell size={15} />
          {unread && <span className="absolute top-1 right-1 size-1.5 rounded-full bg-ink-200" />}
        </button>

      </header>

      {/* popovers */}
      {pop === "bell" && (
        <div className="absolute right-3 top-[60px] w-[320px] anim-card rounded-xl border border-ink-600 bg-ink-850 shadow-2xl shadow-black/60 overflow-hidden">
          <div className="px-4 h-10 flex items-center justify-between border-b border-ink-700">
            <span className="text-[12px] font-semibold">Notifications</span>
            <Tag>{notifs.length}</Tag>
          </div>
          <div className="max-h-[320px] overflow-y-auto">
            {notifs.map((n) => (
              <div key={n.id} className="px-4 py-3 border-b border-ink-750 last:border-0">
                <div className="flex items-center gap-2">
                  {!n.read && <Dot status="ok" />}
                  <span className="text-[12px] font-medium text-ink-100">{n.title}</span>
                  <span className="ml-auto font-mono text-[9.5px] text-ink-500">{timeAgo(n.ts)}</span>
                </div>
                <p className="text-[11.5px] text-ink-400 mt-1 leading-relaxed">{n.body}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {pop === "help" && (
        <div className="absolute right-3 top-[60px] w-[260px] anim-card rounded-xl border border-ink-600 bg-ink-850 shadow-2xl shadow-black/60 p-4">
          <div className="font-mono text-[10px] uppercase tracking-[0.16em] text-ink-400 mb-3">Shortcuts</div>
          {[
            ["/", "Focus search"],
            ["⌘ K", "Focus search"],
            ["↵", "Run lookup"],
            ["Esc", "Close / cancel"],
          ].map(([k, d]) => (
            <div key={k} className="flex items-center justify-between py-1.5">
              <span className="text-[12px] text-ink-300">{d}</span>
              <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded border border-ink-600 bg-ink-800 text-ink-300">{k}</kbd>
            </div>
          ))}
        </div>
      )}

    </div>
  );
}

/* ============================= activity rail ============================= */

const KIND_TONE: Record<string, string> = {
  cmd: "text-ink-100", ok: "text-signal", warn: "text-amberish", err: "text-danger", info: "text-ink-400",
};

export function ActivityRail({ onClose }: { onClose?: () => void }) {
  const { activity, clearActivity, sessionLookups } = useStore();
  const scrollRef = useAutoScroll(activity.length);

  return (
    <aside className="h-full w-[280px] shrink-0 border-l border-ink-800 bg-ink-900/70 backdrop-blur-md flex flex-col">
      <div className="h-11 shrink-0 flex items-center gap-2 px-4 border-b border-ink-800">
        <Terminal size={12} className="text-ink-400" />
        <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-ink-400">activity</span>
        <div className="flex-1" />
        {activity.length > 0 && (
          <button onClick={clearActivity} className="focusable text-ink-500 hover:text-ink-200 cursor-pointer" title="Clear feed">
            <Trash2 size={12} />
          </button>
        )}
        {onClose && (
          <button onClick={onClose} className="focusable text-ink-500 hover:text-ink-200 cursor-pointer xl:hidden font-mono text-[11px]">✕</button>
        )}
      </div>

      <div ref={scrollRef} className="flex-1 overflow-y-auto px-3 py-3 font-mono text-[10.5px] leading-[1.7]">
        {activity.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center">
            <div className="font-mono text-[22px] text-ink-600 mb-2 caret">&gt;_</div>
            <div className="text-[11px] text-ink-500">Waiting for activity</div>
          </div>
        ) : (
          activity.map((e) => (
            <div key={e.id} className="flex gap-2 anim-fade">
              <span className="text-ink-600 shrink-0">{new Date(e.ts).toTimeString().slice(0, 8)}</span>
              <span className={cn("break-words min-w-0", KIND_TONE[e.kind])}>
                {e.kind === "cmd" ? "» " : ""}{e.text}
              </span>
            </div>
          ))
        )}
      </div>

      <div className="shrink-0 border-t border-ink-800 px-4 py-2.5 flex items-center justify-between font-mono text-[9.5px] text-ink-500">
        <span>session · {sessionLookups} lookups</span>
      </div>
    </aside>
  );
}

/* ============================= view scaffold ============================= */

export function ViewHead({ title, sub, right }: { title: string; sub?: string; right?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3 mb-5">
      <div>
        <h2 className="font-disp font-semibold text-[20px] tracking-tight text-ink-100">{title}</h2>
        {sub && <p className="font-mono text-[11px] text-ink-500 mt-1">{sub}</p>}
      </div>
      {right}
    </div>
  );
}