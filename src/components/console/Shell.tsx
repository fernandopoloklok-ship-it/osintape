import { useEffect, useRef, useState } from "react";
import type { ComponentType, ReactNode } from "react";
import {
  Search, Bot, Cpu, Eye, Radar, Mail, Globe, MapPin, UserSearch, Split, Bitcoin, ShieldAlert,
  Network, FolderOpen, History, Bell, Megaphone, ChevronRight,
  ChevronDown, Menu, Link2, FileSearch, ImageDown, Clapperboard, KeyRound,
  Phone, Home, Skull, Server, ScanFace,
} from "lucide-react";
import { cn } from "../../utils/cn";
import { useStore } from "../../lib/store";
import { timeAgo } from "../../lib/engine";
import { Dot, Modal, Tag, Wordmark, DiscordGlyph, RobloxGlyph, TikTokGlyph, RedditGlyph, GithubGlyph } from "../ui";

/* ============================= nav registry ============================= */

type Icon = ComponentType<{ size?: number; className?: string }>;
export interface NavItem { id: string; label: string; icon: Icon; badge?: string; children?: Array<{ id: string; label: string }> }
export interface NavSection { title: string; items: NavItem[] }

export const NAV: NavSection[] = [
  {
    title: "Intelligence",
    items: [
      { id: "search", label: "Search", icon: Search },
      { id: "agent", label: "Intel Agent", icon: Bot },
      { id: "machine", label: "Machine", icon: Cpu, children: [{ id: "machine:ua", label: "User-Agent" }, { id: "machine:hash", label: "Hash ID" }] },
      { id: "monitor", label: "Monitor", icon: Eye },
      { id: "deepsearch", label: "Deep Search", icon: Radar },
      { id: "email", label: "Email", icon: Mail },
      { id: "phone", label: "Phone", icon: Phone },
      { id: "breach", label: "Breach", icon: ShieldAlert },
      { id: "darkweb", label: "Darkweb", icon: Skull },
      { id: "domain", label: "Domain", icon: Globe },
    ],
  },
  {
    title: "Platforms",
    items: [
      { id: "discord", label: "Discord", icon: DiscordGlyph },
      { id: "discord-roblox", label: "Discord to Roblox", icon: DiscordGlyph },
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
      { id: "metadata", label: "Metadata", icon: FileSearch },
      { id: "proxy", label: "Proxy", icon: Server },
      { id: "converter", label: "Converter", icon: ImageDown },
      { id: "youtube", label: "YouTube", icon: Clapperboard },
      { id: "face", label: "Face Match", icon: ScanFace },
      { id: "crypto", label: "Crypto", icon: Bitcoin },
      { id: "network", label: "Network", icon: Network, children: [{ id: "network:subnet", label: "Subnet" }, { id: "network:ports", label: "Ports" }, { id: "network:oui", label: "MAC / OUI" }] },
    ],
  },
  {
    title: "Records",
    items: [{ id: "cases", label: "Cases", icon: FolderOpen }, { id: "history", label: "History", icon: History }],
  },
];

export function findNav(view: string): { section: string; label: string; sub?: string } {
  if (view === "home") return { section: "", label: "Home" };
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
  const { view, go, history, licenseToken } = useStore();
  const [open, setOpen] = useState<Record<string, boolean>>({ machine: view.startsWith("machine:"), network: view.startsWith("network:") });
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({ Tools: true, Records: true });

  const nav = (id: string) => { go(id); onNavigate?.(); };
  /* quick search: jump to the search page and focus its input (the same
     mechanism the global ⌘K / slash shortcut uses) */
  const focusSearch = () => {
    onNavigate?.();
    if (view !== "search") { go("search"); setTimeout(() => window.dispatchEvent(new Event("ff-focus-search")), 90); }
    else window.dispatchEvent(new Event("ff-focus-search"));
  };

  return (
    <aside className="h-full w-64 shrink-0 border-r border-ink-800 bg-ink-950 flex flex-col">
      <button onClick={onExit} className="focusable flex items-center h-14 px-4 shrink-0 cursor-pointer hover:bg-ink-900/60 transition-colors" title="Back to landing">
        <Wordmark />
      </button>

      {/* quick search */}
      <div className="shrink-0 px-2.5 pt-0.5 pb-1.5">
        <button
          onClick={focusSearch}
          className="focusable w-full flex items-center gap-2 h-9 px-2.5 rounded-lg border border-ink-800 bg-ink-900 text-ink-500 hover:text-ink-300 hover:border-ink-700 transition-colors cursor-pointer"
        >
          <Search size={13} className="shrink-0" />
          <span className="flex-1 text-left text-[12px]">Search…</span>
          <kbd className="font-mono text-[9px] px-1.5 py-0.5 rounded border border-ink-700 bg-ink-850 text-ink-500">⌘K</kbd>
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-2.5 pb-2">
        <button
          type="button"
          onClick={() => nav("home")}
          className={cn(
            "focusable relative flex w-full items-center gap-2.5 rounded-lg px-2.5 h-[31px] text-left text-[12.5px] transition-colors group mb-0.5",
            view === "home" ? "bg-ink-800 text-white" : "text-ink-300 hover:text-ink-100 hover:bg-ink-900",
          )}
        >
          <Home size={14} className={cn("shrink-0", view === "home" ? "text-white" : "text-ink-400 group-hover:text-ink-200")} />
          <span className="flex-1 truncate">Home</span>
        </button>
        {NAV.map((sec) => (
          <div key={sec.title} className="mb-0.5">
            <button
              onClick={() => setCollapsed((c) => ({ ...c, [sec.title]: !c[sec.title] }))}
              className="focusable w-full flex items-center justify-between px-2.5 mt-3.5 mb-1 cursor-pointer group"
            >
              <span className="text-[11px] text-ink-500 group-hover:text-ink-300 transition-colors">{sec.title}</span>
              <ChevronDown size={10} className={cn("text-ink-600 transition-transform", collapsed[sec.title] && "-rotate-90")} />
            </button>

            {!collapsed[sec.title] && (
              <div className="space-y-px">
                {sec.items.map((it) => {
                  const active = view === it.id || view.startsWith(it.id + ":");
                  const Ico = it.icon;
                  return (
                    <div key={it.id}>
                      <div className="flex items-center gap-0.5">
                        <button
                          type="button"
                          onClick={() => nav(it.children ? it.children[0].id : it.id)}
                          className={cn(
                            "focusable relative flex min-w-0 flex-1 items-center gap-2.5 rounded-lg px-2.5 h-[31px] text-left text-[12.5px] transition-colors group",
                            active ? "bg-[#a8a8a8]/[.16] text-white shadow-[inset_0_0_0_1px_rgba(168,168,168,.28)]" : "text-ink-300 hover:text-ink-100 hover:bg-ink-900",
                          )}
                        >
                          <Ico size={14} className={cn("shrink-0", active ? "text-[#d0d0d0]" : "text-ink-400 group-hover:text-ink-200")} />
                          <span className="flex-1 truncate">{it.label}</span>
                          {it.badge && (
                            <span className="shrink-0 font-mono text-[8px] uppercase tracking-wider px-1.5 py-px rounded-full border border-ink-700 text-ink-400">{it.badge}</span>
                          )}
                          {it.id === "history" && history.length > 0 && <span className="shrink-0 font-mono text-[9.5px] text-ink-500">{history.length}</span>}
                        </button>
                        {it.children && <button
                          type="button"
                          aria-label={`${open[it.id] ? "Collapse" : "Expand"} ${it.label} navigation`}
                          aria-expanded={!!open[it.id]}
                          onClick={() => setOpen((o) => ({ ...o, [it.id]: !o[it.id] }))}
                          className="intelz-control focusable grid size-6 shrink-0 place-items-center rounded-md text-ink-500 hover:bg-ink-800 hover:text-ink-200"
                        >
                          <ChevronRight size={11} className={cn("transition-transform duration-200", open[it.id] && "rotate-90")} />
                        </button>}
                      </div>
                      {it.children && open[it.id] && (
                        <div className="mt-px mb-0.5 pl-[26px] space-y-px">
                          {it.children.map((c) => (
                            <button
                              key={c.id} onClick={() => nav(c.id)}
                              className={cn(
                                "focusable w-full text-left px-2.5 h-[27px] rounded-lg text-[11.5px] transition-colors cursor-pointer",
                                view === c.id ? "text-white bg-ink-800" : "text-ink-400 hover:text-ink-100 hover:bg-ink-900",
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

      {/* license account row */}
      <div className="shrink-0 border-t border-ink-800 p-2.5">
        <div className="flex items-center gap-2.5 rounded-lg px-2 py-2" title={licenseToken ? "License session active" : "No license session"}>
          <span className="grid size-7 shrink-0 place-items-center rounded-full border border-ink-700 bg-ink-800">
            <KeyRound size={13} className="text-ink-300" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[12px] font-medium text-ink-100">License session</span>
            <span className="block font-mono text-[9.5px] text-ink-500">{licenseToken ? "active" : "no session"}</span>
          </span>
          <span className="shrink-0 rounded-full border border-ink-700 px-1.5 py-0.5 font-mono text-[9px] text-ink-400">{licenseToken ? "on" : "—"}</span>
        </div>
      </div>
    </aside>
  );
}

/* ============================= changelog ============================= */

const CHANGELOG: Array<{ v: string; date: string; items: string[] }> = [
  { v: "v2.52", date: "2026-12-11", items: ["Discord corpus requests get a longer bounded response window, with timeouts shown as source delays rather than empty evidence", "Added Discord to Roblox: resolves a Roblox profile only from a public Discord connected-account link, never a guessed handle"] },
  { v: "v2.51", date: "2026-12-11", items: ["Rebranded the product as OpenAggregate across the landing page, workspace wordmark, metadata and monochrome emblem", "Replaced colored interface accents with a black-and-gray palette throughout the workspace", "Kept existing lookup behavior and historical release notes intact"] },
  { v: "v2.50", date: "2026-12-11", items: ["Product renamed ArchiveHunt across the live product, metadata, source labels and mark; shipped history remains intact", "Discord lookup restored and consolidated into the Discord Lens dossier with profile, account timeline, linked accounts, candidate profiles, corpus results and source links", "Snowflake validation copy aligned to Discord's 17–20 digit range"] },
  { v: "v2.49", date: "2026-12-20", items: ["Usage cards follow the reference layout — checkerboard grid (narrow|wide, wide|narrow), taller cards, day-first date line", "Charts redrawn as slim airy columns with a four-tick zero-based axis and softer bar caps"] },
  { v: "v2.48", date: "2026-12-20", items: ["Minimal mark — the emblem is reduced to a flat violet eye outline and pupil, shared by header, license gate and favicon", "Quieter chrome — shortcuts popover and Beta pill removed from the rail, notifications and credits alone in the top bar", "Leaner workspace — tool list drops the eyebrow and hint row, plain icons, shorter view descriptors"] },
  { v: "v2.47", date: "2026-12-20", items: ["Darkweb monitoring — watch emails, usernames or keywords for onion mentions across public dark-web search endpoints", "Proxy view — relay pool health probes, operator egress routes that race first on every scrape, and fresh public proxy lists", "Geolocation from a photo — EXIF GPS fix with camera, altitude and accuracy, read locally", "Face Match — local 128-d descriptor compare; photos never leave the device"] },
  { v: "v2.46", date: "2026-12-11", items: ["Lookup credits counter in the top bar — dotted balance of today's allowance", "Dashboard rebuilt on the minimal reference: Search types, Credits spent, Scans and Searches this year with streak chips and the pixel calendar", "Ambient layer removed — no pointer light, no card glow; flat surfaces and a flat focus ring"] },
  { v: "v2.45", date: "2026-12-11", items: ["New InfoSight mark — the violet all-seeing eye replaces the old emblem across header, license gate and favicon", "Landing headline rewritten as See through every alias, the ring now breathes and sweeps, and the CTA reads Inside", "FiveM, Twitch, Bluesky, YouTube channel, Telegram, Linktree and SoundCloud pages removed — provider APIs for them are unavailable", "Intel Agent roomier type and a sharper opening brief; violet accents across sidebar, breadcrumbs and primary actions"] },
  { v: "v2.43", date: "2026-12-20", items: ["Home opens on the dashboard — welcome line, usage charts and recent lookups first", "The statement hero search moved to its own Search view, reached from the sidebar or ⌘K", "Top bar stops crowding on small screens: the license pill collapses to its key icon"] },
  { v: "v2.42", date: "2026-12-11", items: ["Blue focus glow on every search surface plus a cursor-following light across the workspace", "Tool pages center their headline, glyph and input card; the search card gains a sources count footer", "Search home adds a dashboard grid — lookups, sources hit, bar charts and summary tiles from your own history"] },
  { v: "v2.41", date: "2026-12-11", items: ["Left rail rebuilt — plain section labels, badge pills, a quick-search field, and the license account row at the bottom", "Top bar breadcrumb is now a pill chip with help and notifications clustered into one rounded control group", "Search page centers the statement hero over a rounded input card with a leading search icon"] },
  { v: "v2.40", date: "2026-12-11", items: ["Landing hero states the mission — the InfoSight mark, a one-line headline, then the search", "Results header gains a stat row: linked accounts, sources answered, breach records, stealer logs", "Results workspace splits into Overview · Profiles · Activity · Exposure · Analysis tabs with live counts"] },
  { v: "v2.39", date: "2026-12-11", items: ["Analysis tab on every finished lookup — an AI write-up of the run's own records (Summary, Exposure, Candidates, Notable, Next steps), license-gated and never fed credential values", "Twitch, YouTube, Telegram, Linktree and SoundCloud profile pages read again — the page reader was rejecting the very HTML it parses", "FiveM lookups surface breach and credential rows: plain handles also search the general username corpus, discord: IDs search the Discord corpus"] },
  { v: "v2.38", date: "2026-12-11", items: ["Left sidebar lists the new lookups — Phone, FiveM, Bluesky, Twitch, YouTube channels, Telegram, Linktree and SoundCloud each open a focused page", "Lookup type menu no longer hides Username under the top bar — it flips below the trigger when space runs out", "Focused platform pages run only their own source, never the whole fan-out"] },
  { v: "v2.37", date: "2026-12-11", items: ["Discord scans now chain a Possible identity card — same-handle candidate profiles across nine public platforms, with stats and direct links", "Discord scans pivot username site dorks from the resolved profile handle for deeper reconnaissance alongside breach records", "Location breach map: fast panning no longer flashes white, and more breach location fields (country codes, ISO-3 names, coordinate pairs) plot as markers"] },
  { v: "v2.36", date: "2026-12-11", items: ["Removed all credential masking — lookup values now display in full for the licensed operator", "Email search results are sectioned by record type, matching breach lookup and the exposure graphs", "Dropped concealment banners, masked labels, and the credential-visibility toggle"] },
  { v: "v2.35", date: "2026-12-11", items: ["Refreshed license authorization with the site emblem and matching monochrome styling", "Expanded conversational parsing for greetings, help questions, and longer lookup requests", "Added a brief staged source-planning state before Intel Agent starts enabled checks"] },
  { v: "v2.34", date: "2026-12-11", items: ["Replaced Free/Pro lookup tiers with license-key sign-in and unlimited app lookups", "Kept server-side burst protection and provider limits", "Added signed, expiring license sessions without storing the key in the browser"] },
  { v: "v2.33", date: "2026-12-11", items: ["Intel Agent now accepts simple natural-language lookup prompts and extracts the target before checking sources", "Added live typing, per-source progress, automatic chat scrolling, and grounded conversational summaries", "Rounded the agent workspace and added softer violet motion while respecting reduced-motion settings"] },
  { v: "v2.32", date: "2026-12-11", items: ["Softened the workspace with rounder surfaces and less rigid panel styling", "Reworked Search home feature accordions with a subtle violet edge glow and smooth hover response", "Removed the decorative landing-page grid and floating callout chips"] },
  { v: "v2.31", date: "2026-12-11", items: ["Added scroll-triggered, expandable feature cards to the signed-in Search home", "Home cards open the corresponding Intel Agent, email, domain, or breach research views", "Home scroll/dropdown motion follows reduced-motion preferences"] },
  { v: "v2.30", date: "2026-12-11", items: ["Feature and research-mode cards now drop into view as you scroll", "Expandable feature details open in an animated accordion", "Scroll reveals respect reduced-motion settings"] },
  { v: "v2.29", date: "2026-12-11", items: ["Shifted InfoSight's site-wide accent palette to violet and near-black", "Added interactive preview tabs, selectable graph nodes, and a searchable workspace launcher to the home page", "Home-page tool links now open their corresponding workspace modules"] },
  { v: "v2.28", date: "2026-12-11", items: ["Renamed Tracer assistant to Intel Agent throughout the workspace", "Rebuilt the homepage with a glass-forward research overview inspired by modern OSINT product pages", "Added restrained glow, glass reflections, and an illustrative source-map motion treatment"] },
  { v: "v2.27", date: "2026-12-11", items: ["Replaced generic blur pops with a calmer hand-drawn orbit and flowing source paths", "Metrics count into place and source nodes respond to hover, focus, and selection", "Ambient light drifts slowly through landing and workspace surfaces"] },
  { v: "v2.26", date: "2026-12-11", items: ["Reworked email exposure into a source relationship map with animated metrics and filterable, expandable record details", "Added a restrained InfoSight color system and motion-led interactions across landing, navigation, cards, and controls", "Keyboard access and reduced-motion preferences are preserved"] },
  { v: "v2.25", date: "2026-12-11", items: ["Email exposure now renders source responses and explicit failures instead of an empty state", "Added live scan feedback, elapsed time, staggered source bars, and selectable result rows", "Motion and tactile hover/press feedback are now consistent across workspace views, with reduced-motion support"] },
  { v: "v2.24", date: "2026-12-11", items: ["Live source graph now appears across Tracer, Search, and Runner, with selectable source details", "InfoSight is included in email Tracer lookups", "Removed HIBP and XposedOrNot email checks; privacy-preserving password hash-prefix check remains"] },
  { v: "v2.23", date: "2026-12-11", items: ["InfoSight visual identity across the landing page and workspace", "Tracer now exposes every enabled lookup mode with conversational routing and varied greetings", "All returned records and credential fields remain visible by default; concealment stays optional"] },
  { v: "v2.22", date: "2026-12-11", items: ["Trace results are grouped by source and sorted by returned record count", "A live source graph maps each response to its returned rows", "Expanded result limits while keeping every transport cap visible", "Credential values remain visible by default when returned"] },
  { v: "v2.21", date: "2026-12-11", items: ["Public-source searches now return source counts and usage details", "Search and sign-in services consolidated under the current app domain", "Browser requests are limited to approved origins"] },
  { v: "v2.20", date: "2026-12-11", items: ["Credential-related search results are grouped with source attribution", "Service credentials are kept out of the browser bundle", "Sensitive fields are filtered before results reach the page"] },
  { v: "v2.19", date: "2026-12-11", items: ["Breach module — HIBP breach + paste metadata through the fixed trusted server endpoint, keyless XposedOrNot fallback, k-anonymous password check", "Email runs the breach modules by default; each one can be switched off", "No credential, cookie or stealer-log retrieval by design"] },
  { v: "v2.18", date: "2026-12-06", items: ["Landing and brand refresh", "Landing illustration interaction updated", "Logo background removed — clean mark on transparent"] },
  { v: "v2.17", date: "2026-12-06", items: ["Landing and brand refresh, with a new logo and landing background tuned to the theme colors"] },
  { v: "v2.16", date: "2026-12-06", items: ["Console palette refreshed", "Landing layout and visual identity updated"] },
  { v: "v2.15", date: "2026-12-06", items: ["Landing and brand refresh, with a custom logo and landing background"] },
  { v: "v2.14", date: "2026-12-06", items: ["Landing and brand refresh, with a custom landing background"] },
  { v: "v2.13", date: "2026-12-06", items: ["Grabify simplified — gate, one destination field, one button: create a link, share it, captures land in results", "Grabify gate now states authorized law enforcement tool only, unlocked by government-ID confirmation"] },
  { v: "v2.12", date: "2026-12-03", items: ["Double Counter: Doogle shutdown + Oct 2026 breach reflected — dead lookup replaced with the official /privacy deletion path"] },
  { v: "v2.11", date: "2026-12-03", items: ["Grabify: links now carry an obfuscated #v fragment (payload no longer readable as base64 JSON) and a plain cover-style loading screen", "Grabify warns when a link is created with no vault or webhook — remote clicks would not reach you"] },
  { v: "v2.10", date: "2026-12-03", items: ["Discord: guild tags + nitro on profiles, connections + mutual servers via discord.dog, guild dorks", "Double Counter rewritten in plain language — score first, details collapsed"] },
  { v: "v2.9", date: "2026-12-03", items: ["Six new social lookups — Bluesky, Twitch, YouTube channels, Telegram, Linktree, SoundCloud", "City / location pulled wherever profiles publish it (Reddit, Gravatar, GitLab, Keybase)", "MP4 opens in a new tab for manual download — audio still saves instantly", "Grabify is now one click: Create link arms and generates", "Double Counter: snowflake id decoder + what the checker actually sees"] },
  { v: "v2.8", date: "2026-12-03", items: ["mp4 fixed — server-side remux when YouTube has no combined stream", "downloads start automatically — no more new tabs", "TikTok lookups: oEmbed fallback + honest states", "new live lookups: npm + dev.to", "Grabify: numbered flow, destination-first, advanced tucked away"] },
  { v: "v2.7", date: "2026-12-03", items: ["Console requires sign-in — connected accounts only", "GitHub lookups deeper: top repos, last activity, orgs, account age", "Landing card trimmed to just Connect GitHub", "Converter failures now state their exact reason"] },
  { v: "v2.6", date: "2026-12-03", items: ["First-party converter now fetches YouTube itself (/api/media), no community instances in the path", "Converter errors shown honestly alongside the community-tier fallbacks"] },
  { v: "v2.5", date: "2026-12-03", items: ["GitHub sign-in endpoint fixed — exchanges now reach the real Vercel deployment", "Network failures show honest messages, never raw fetch errors", "YouTube: piped + invidious retry through CORS-proof read relays"] },
  { v: "v2.4", date: "2026-12-03", items: ["Landing and brand refresh", "GitHub connect crash fixed — two-step setup is now self-healing", "YouTube fetch rebuilt — live cobalt / piped / invidious instance lists", "Visual interface refresh"] },
  { v: "v2.3", date: "2026-12-02", items: ["One-click sign-in — Connect GitHub with zero forms (Google parks until its client id ships)", "GitHub registers its own OAuth app on first connect — no developer setup", "SQLite research database synced to your own GitHub gist", "Sign-up on the landing page — before you even enter the console", "History survives cleared cache, new devices and closed tabs", "Topbar sync chip — live connection status", "Deploy pipeline — every push builds and publishes the site"] },
  { v: "v2.2", date: "2026-12-02", items: ["Console identity updated", "Activity feed removed", "Metadata extractor & privacy checker", "Image converter — webp / png / jpg", "YouTube → mp4 / mp3", "Rounded interface pass — no more boxy corners", "Module fetches relay-backed for accurate results everywhere"] },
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
  const { view, notifs, markNotifsRead, signOutLicense, history } = useStore();
  const crumb = findNav(view);
  /* Lookup credits: the day's general allowance minus the lookups this device
     has run today — the dotted counter the reference carries top-right. */
  const DAILY_CREDITS = 60;
  const dayStart = new Date().setHours(0, 0, 0, 0);
  const credits = Math.max(0, DAILY_CREDITS - history.filter((h) => h.ts >= dayStart).length);
  const litDots = credits === 0 ? 0 : Math.max(1, Math.ceil((credits / DAILY_CREDITS) * 9));
  const [pop, setPop] = useState<"bell" | null>(null);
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
      <header className="h-14 shrink-0 bg-black/85 backdrop-blur-md flex items-center gap-2.5 px-3 sm:px-4">
        <button onClick={onMenu} className="focusable lg:hidden p-1.5 text-ink-300 hover:text-ink-100 cursor-pointer"><Menu size={16} /></button>

        {/* segmented pill breadcrumb */}
        <div className="flex min-w-0 max-w-[54vw] items-center gap-1 rounded-full border border-ink-700 bg-ink-900 p-1 text-[12.5px] sm:max-w-[62vw]">
          {crumb.section && <span className="shrink-0 truncate px-2.5 py-1 text-ink-400">{crumb.section}</span>}
          <span className="flex min-w-0 shrink items-center gap-1.5 rounded-full border border-[#a8a8a8]/45 bg-[#a8a8a8]/[.15] px-3 py-1 font-medium text-white">
            <span className="truncate">{crumb.label}</span>
            {crumb.sub && (
              <>
                <ChevronRight size={11} className="shrink-0 text-ink-500" />
                <span className="truncate font-normal text-ink-300">{crumb.sub}</span>
              </>
            )}
          </span>
        </div>

        <div className="flex-1" />

        <button
          onClick={() => { signOutLicense(); window.location.hash = ""; }}
          className="focusable flex shrink-0 items-center gap-1.5 h-9 whitespace-nowrap rounded-full border border-ink-700 bg-ink-900 px-2.5 text-[9px] font-mono text-ink-400 hover:border-ink-500 hover:text-ink-200 cursor-pointer sm:px-3.5 sm:text-[10.5px]"
          title="Sign out of this license session"
        >
          <KeyRound size={12}/><span className="hidden sm:inline">License active · Sign out</span>
        </button>

        {/* actions */}
        <div className="flex h-9 items-center">
          <button
            onClick={() => { setPop(pop === "bell" ? null : "bell"); if (pop !== "bell") markNotifsRead(); }}
            className="focusable relative p-2 rounded-full text-ink-400 hover:bg-ink-800 hover:text-ink-100 cursor-pointer" title="Notifications"
          >
            <Bell size={15} />
            {unread && <span className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-ink-200" />}
          </button>
        </div>

        {/* lookup credits — dotted counter, flat like the reference */}
        <button
          type="button"
          className="focusable flex h-9 shrink-0 cursor-pointer items-center gap-2.5 rounded-full border border-ink-700 bg-ink-900 px-3 hover:border-ink-600"
          title={`${credits} of ${DAILY_CREDITS} lookup credits left today`}
          aria-label={`Lookup credits left today: ${credits} of ${DAILY_CREDITS}`}
        >
          <span className="flex items-center gap-[3px]" aria-hidden="true">
            {Array.from({ length: 9 }, (_, i) => (
              <i key={i} className={cn("size-1 rounded-full", i < litDots ? "bg-[#a8a8a8]" : "bg-ink-700")} />
            ))}
          </span>
          <span className="font-mono text-[11px] tabular-nums text-white">{credits}</span>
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

    </div>
  );
}

/* ============================= view scaffold ============================= */

export function ViewHead({ title, sub, right, center, glyph }: { title: string; sub?: string; right?: ReactNode; center?: boolean; glyph?: ReactNode }) {
  if (center) {
    /* centered tool-page header: glyph, headline, controls, descriptor */
    return (
      <div className="intelz-view-head mb-7 flex flex-col items-center gap-2.5 text-center">
        {glyph && <div className="mb-0.5 text-ink-200">{glyph}</div>}
        <h2 className="font-disp text-[26px] font-semibold leading-tight tracking-tight text-white">{title}</h2>
        {right && <div>{right}</div>}
        {sub && <p className="max-w-[560px] font-mono text-[11px] leading-5 text-ink-500">{sub}</p>}
      </div>
    );
  }
  return (
    <div className="intelz-view-head flex flex-wrap items-end justify-between gap-3 mb-5">
      <div>
        <h2 className="font-disp font-semibold text-[20px] tracking-tight text-ink-100">{title}</h2>
        {sub && <p className="font-mono text-[11px] text-ink-500 mt-1">{sub}</p>}
      </div>
      {right}
    </div>
  );
}