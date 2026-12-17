import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { DEFAULT_OPTS, uid } from "./engine";
import type { EngineOpts, EvKind, LookupRecord } from "./engine";
import { cloudLoad, cloudScheduleSync, cloudSyncNow, connectGitHub, connectGoogle, disconnectCloud, getCloudStatus, subscribeCloud } from "./cloud";
import type { CloudStatus, CloudUser } from "./cloud";
import { DAILY_AGENT_LOOKUP_LIMIT, DAILY_LOOKUP_LIMIT, isUnlimitedLookupUser, normalizeDailyUsage, reserveDailyLookup } from "./lookup-quota";
import type { DailyLookupUsage } from "./lookup-quota";

export interface ActivityEvent { id: string; ts: number; kind: EvKind; text: string }
export interface Toast { id: string; text: string; kind: "ok" | "warn" | "err" | "info"; undo?: () => void }
export interface WatchItem {
  id: string; target: string; type: string; added: number;
  lastCheck: number | null; status: "idle" | "clear" | "hit" | "fail"; note: string;
}
export interface Notif { id: string; title: string; body: string; ts: number; read: boolean }

interface Persisted {
  motion: boolean;
  history: LookupRecord[];
  watchlist: WatchItem[];
  opts: EngineOpts;
  notifs: Notif[];
}

const KEY = "proxy_v1";
const LOOKUP_USAGE_KEY = "intelz_lookup_usage_v1";
const AGENT_LOOKUP_USAGE_KEY = "intelz_agent_lookup_usage_v1";
const HISTORY_CAP = 150;

function storedUsage(key: string, limit: number): DailyLookupUsage {
  try { return normalizeDailyUsage(JSON.parse(localStorage.getItem(key) ?? "null"), new Date(), limit); }
  catch { return normalizeDailyUsage(null, new Date(), limit); }
}

function storedLookupUsage(): DailyLookupUsage {
  return storedUsage(LOOKUP_USAGE_KEY, DAILY_LOOKUP_LIMIT);
}

function storedAgentLookupUsage(): DailyLookupUsage {
  return storedUsage(AGENT_LOOKUP_USAGE_KEY, DAILY_AGENT_LOOKUP_LIMIT);
}

const DEFAULTS: Persisted = {
  motion: true,
  history: [], watchlist: [], opts: DEFAULT_OPTS, notifs: [],
};

const SEED_WATCH: WatchItem[] = [
  { id: "w1", target: "torvalds", type: "username", added: Date.now() - 86400e3 * 2, lastCheck: Date.now() - 3600e3 * 3, status: "hit", note: "GitHub live · 8 repos · followers climbing" },
  { id: "w2", target: "github.com", type: "domain", added: Date.now() - 86400e3 * 2, lastCheck: Date.now() - 3600e3 * 3, status: "hit", note: "resolves → 140.82.121.3" },
  { id: "w3", target: "8.8.8.8", type: "ip", added: Date.now() - 86400e3, lastCheck: null, status: "idle", note: "never checked" },
];

const SEED_HISTORY: LookupRecord[] = [
  {
    id: "h-seed-1", q: "torvalds", type: "username", ts: Date.now() - 3600e3 * 2, ms: 1840,
    results: [
      {
        id: "hs1", title: "GitHub", source: "api.github.com", status: "ok", conf: 98,
        rows: [
          { k: "login", v: "torvalds", mono: true }, { k: "id", v: "1024025", mono: true },
          { k: "created", v: "2011-09-03", mono: true }, { k: "repos / followers", v: "8 / 240000+", mono: true },
          { k: "name", v: "Linus Torvalds" }, { k: "location", v: "Portland, OR" },
          { k: "site", v: "kernel.org", mono: true },
        ],
        images: [{ label: "avatar", url: "https://github.com/torvalds.png?size=256" }],
        links: [{ label: "Profile", url: "https://github.com/torvalds" }, { label: "Gists", url: "https://gist.github.com/torvalds" }],
        tags: ["account confirmed"],
      },
      {
        id: "hs2", title: "Presence sweep", source: "pattern index", status: "ok", conf: 61,
        rows: [
          { k: "X / Twitter", v: "no signal" }, { k: "GitLab", v: "probable · 71%" },
          { k: "Keybase", v: "probable · 66%" }, { k: "Steam", v: "no signal" },
          { k: "Lichess", v: "probable · 58%" },
        ],
        links: [{ label: "GitLab", url: "https://gitlab.com/torvalds" }, { label: "Keybase", url: "https://keybase.io/torvalds" }],
        tags: ["3/22 probable"],
      },
    ],
  },
];

function load(): Persisted {
  const fresh: Persisted = { ...DEFAULTS, watchlist: SEED_WATCH, history: SEED_HISTORY, notifs: SEED_NOTIFS };
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return fresh;
    const p = JSON.parse(raw);
    if (!p || typeof p !== "object") return fresh;
    return {
      motion: typeof p.motion === "boolean" ? p.motion : DEFAULTS.motion,
      history: Array.isArray(p.history)
        ? p.history.filter((h: any) => h && typeof h.q === "string" && Array.isArray(h.results))
        : fresh.history,
      watchlist: Array.isArray(p.watchlist) ? p.watchlist : fresh.watchlist,
      opts: { ...DEFAULTS.opts, ...(p.opts && typeof p.opts === "object" ? p.opts : {}) },
      notifs: Array.isArray(p.notifs) ? p.notifs : fresh.notifs,
    };
  } catch { return fresh; }
}

interface Store {
  view: string;
  go: (v: string) => void;
  motion: boolean; setMotion: (b: boolean) => void;
  opts: EngineOpts; setOpts: (o: EngineOpts) => void;
  history: LookupRecord[];
  addHistory: (r: LookupRecord) => void;
  removeHistory: (id: string) => void;
  clearHistory: () => void;
  watchlist: WatchItem[];
  addWatch: (target: string, type: string) => void;
  removeWatch: (id: string) => void;
  updateWatch: (id: string, patch: Partial<WatchItem>) => void;
  activity: ActivityEvent[];
  pushEvent: (kind: EvKind, text: string) => void;
  clearActivity: () => void;
  toasts: Toast[];
  toast: (text: string, kind?: Toast["kind"], undo?: () => void) => void;
  dismissToast: (id: string) => void;
  notifs: Notif[];
  markNotifsRead: () => void;
  pushNotif: (title: string, body: string) => void;
  sessionLookups: number;
  bumpSession: () => void;
  lookupUsage: { used: number; remaining: number; limit: number; unlimited: boolean };
  reserveLookup: () => boolean;
  agentLookupUsage: { used: number; remaining: number; limit: number; unlimited: boolean };
  reserveAgentLookup: () => boolean;
  searchSeed: string | null;
  requestSearch: (q: string) => void;
  clearSeed: () => void;
  replay: LookupRecord | null;
  setReplay: (r: LookupRecord | null) => void;
  cloud: CloudStatus;
  signInGitHub: (pat: string) => Promise<CloudUser>;
  signInGoogle: () => Promise<CloudUser>;
  signOut: () => void;
  syncNow: () => Promise<void>;
}

const Ctx = createContext<Store | null>(null);

const SEED_NOTIFS: Notif[] = [
  { id: "n1", title: "All tiers burned", body: "Quotas, credits and paywalls removed. Every module is unrestricted.", ts: Date.now() - 3600e3 * 2, read: false },
  { id: "n2", title: "The Collector is watching", body: "Erasure engine online — the figure renders, seethes, and is unmade.", ts: Date.now() - 3600e3 * 9, read: false },
  { id: "n3", title: "New corpora wired", body: "Breach corpora, comment archives, TikTok relay, geo fallback.", ts: Date.now() - 3600e3 * 30, read: false },
  { id: "n4", title: "Zero-contact guarantee", body: "Every module queries public sources only. Targets are never touched.", ts: Date.now() - 3600e3 * 49, read: true },
];

export function StoreProvider({ children }: { children: ReactNode }) {
  const init = useRef(load());
  const [view, setView] = useState("search");
  const [motion, setMotion] = useState(init.current.motion);
  const [opts, setOpts] = useState<EngineOpts>(init.current.opts);
  const [history, setHistory] = useState<LookupRecord[]>(init.current.history);
  const [watchlist, setWatchlist] = useState<WatchItem[]>(init.current.watchlist);
  const [activity, setActivity] = useState<ActivityEvent[]>([]);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [notifs, setNotifs] = useState<Notif[]>(init.current.notifs);
  const [sessionLookups, setSessionLookups] = useState(0);
  const [dailyUsage, setDailyUsage] = useState<DailyLookupUsage>(storedLookupUsage);
  const [agentDailyUsage, setAgentDailyUsage] = useState<DailyLookupUsage>(storedAgentLookupUsage);
  const [searchSeed, setSearchSeed] = useState<string | null>(null);
  const [replay, setReplay] = useState<LookupRecord | null>(null);
  const [cloud, setCloud] = useState<CloudStatus>(getCloudStatus());
  const cloudHydrated = useRef(false);

  useEffect(() => subscribeCloud(() => setCloud(getCloudStatus())), []);

  useEffect(() => {
    const p: Persisted = { motion, history: history.slice(0, HISTORY_CAP), watchlist, opts, notifs };
    try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* full */ }
    cloudScheduleSync(p);
  }, [motion, history, watchlist, opts, notifs]);

  /* pull the cloud SQLite snapshot once per connect, merge over local */
  useEffect(() => {
    if (cloud.state === "off") { cloudHydrated.current = false; return; }
    if (cloud.state !== "on" || cloudHydrated.current) return;
    const data = cloudLoad();
    if (!data) return;
    cloudHydrated.current = true;
    if (data.history.length || data.watchlist.length || data.notifs.length) {
      setHistory((local) => {
        const m = new Map<string, LookupRecord>();
        for (const r of data.history) m.set(r.id, r);
        for (const r of local) m.set(r.id, r); // local copy wins on id clash
        return [...m.values()].sort((a, b) => b.ts - a.ts).slice(0, HISTORY_CAP);
      });
      setWatchlist((local) => {
        const m = new Map<string, WatchItem>();
        for (const w of data.watchlist) m.set(w.id, w);
        for (const w of local) m.set(w.id, w);
        return [...m.values()];
      });
      setNotifs((local) => {
        const m = new Map<string, Notif>();
        for (const n of data.notifs) m.set(n.id, n);
        for (const n of local) m.set(n.id, n);
        return [...m.values()].sort((a, b) => b.ts - a.ts).slice(0, 100);
      });
    }
    if (data.opts) setOpts({ ...DEFAULT_OPTS, ...data.opts });
    if (typeof data.motion === "boolean") setMotion(data.motion);
  }, [cloud.state, cloud.epoch]);

  const pushEvent = useCallback((kind: EvKind, text: string) => {
    setActivity((a) => [...a.slice(-160), { id: uid(), ts: Date.now(), kind, text }]);
  }, []);

  const dismissToast = useCallback((id: string) => setToasts((t) => t.filter((x) => x.id !== id)), []);

  const toast = useCallback((text: string, kind: Toast["kind"] = "info", undo?: () => void) => {
    const id = uid();
    setToasts((t) => [...t.slice(-3), { id, text, kind, undo }]);
    window.setTimeout(() => dismissToast(id), undo ? 6500 : 3800);
  }, [dismissToast]);

  const ownerUnlimited = isUnlimitedLookupUser(cloud.user?.provider, cloud.user?.login);
  const lookupUsage = {
    used: dailyUsage.used,
    remaining: ownerUnlimited ? Number.POSITIVE_INFINITY : Math.max(0, DAILY_LOOKUP_LIMIT - dailyUsage.used),
    limit: DAILY_LOOKUP_LIMIT,
    unlimited: ownerUnlimited,
  };
  const agentLookupUsage = {
    used: agentDailyUsage.used,
    remaining: ownerUnlimited ? Number.POSITIVE_INFINITY : Math.max(0, DAILY_AGENT_LOOKUP_LIMIT - agentDailyUsage.used),
    limit: DAILY_AGENT_LOOKUP_LIMIT,
    unlimited: ownerUnlimited,
  };
  const reserveLookup = useCallback(() => {
    const unlimited = isUnlimitedLookupUser(cloud.user?.provider, cloud.user?.login);
    if (unlimited) return true;
    const persisted = storedLookupUsage();
    const current = persisted.day === dailyUsage.day && persisted.used < dailyUsage.used ? dailyUsage : persisted;
    const result = reserveDailyLookup(current);
    setDailyUsage(result.usage);
    if (!result.allowed) {
      toast("Daily limit reached: 60 lookups. Resets at 00:00 UTC. Sign in to a whitelisted GitHub account for unlimited access.", "warn");
      return false;
    }
    try { localStorage.setItem(LOOKUP_USAGE_KEY, JSON.stringify(result.usage)); } catch { /* quota still applies for this app session */ }
    return true;
  }, [cloud.user?.login, cloud.user?.provider, dailyUsage, toast]);
  const reserveAgentLookup = useCallback(() => {
    const unlimited = isUnlimitedLookupUser(cloud.user?.provider, cloud.user?.login);
    if (unlimited) return true;
    const persisted = storedAgentLookupUsage();
    const current = persisted.day === agentDailyUsage.day && persisted.used < agentDailyUsage.used ? agentDailyUsage : persisted;
    const result = reserveDailyLookup(current, new Date(), DAILY_AGENT_LOOKUP_LIMIT);
    setAgentDailyUsage(result.usage);
    if (!result.allowed) {
      toast("Intel Agent daily limit reached: 10 lookups. Resets at 00:00 UTC.", "warn");
      return false;
    }
    try { localStorage.setItem(AGENT_LOOKUP_USAGE_KEY, JSON.stringify(result.usage)); } catch { /* quota still applies for this app session */ }
    return true;
  }, [cloud.user?.login, cloud.user?.provider, agentDailyUsage, toast]);

  useEffect(() => {
    const refresh = () => {
      setDailyUsage(storedLookupUsage());
      setAgentDailyUsage(storedAgentLookupUsage());
    };
    const timer = window.setInterval(refresh, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const go = useCallback((v: string) => {
    setView(v);
    if (!v.startsWith("search")) setReplay(null);
  }, []);

  const store: Store = useMemo(() => ({
    view, go,
    motion, setMotion,
    opts, setOpts,
    history,
    addHistory: (r) => setHistory((h) => [r, ...h].slice(0, HISTORY_CAP)),
    removeHistory: (id) => {
      setHistory((h) => {
        const item = h.find((x) => x.id === id);
        if (item) {
          toast(`Deleted "${item.q}"`, "warn", () => setHistory((cur) => [item, ...cur].slice(0, HISTORY_CAP)));
        }
        return h.filter((x) => x.id !== id);
      });
    },
    clearHistory: () => {
      setHistory((h) => {
        const snap = h;
        if (snap.length) toast(`Cleared ${snap.length} records`, "warn", () => setHistory(snap));
        return [];
      });
    },
    watchlist,
    addWatch: (target, type) => {
      setWatchlist((w) => [{ id: uid(), target, type, added: Date.now(), lastCheck: null, status: "idle", note: "never checked" }, ...w]);
      toast(`Watching ${target}`, "ok");
      pushEvent("info", `monitor + ${target}`);
    },
    removeWatch: (id) => {
      setWatchlist((w) => {
        const item = w.find((x) => x.id === id);
        if (item) toast(`Removed ${item.target}`, "warn", () => setWatchlist((cur) => [item, ...cur]));
        return w.filter((x) => x.id !== id);
      });
    },
    updateWatch: (id, patch) => setWatchlist((w) => w.map((x) => (x.id === id ? { ...x, ...patch } : x))),
    activity, pushEvent,
    clearActivity: () => setActivity([]),
    toasts, toast, dismissToast,
    notifs,
    markNotifsRead: () => setNotifs((n) => n.map((x) => ({ ...x, read: true }))),
    pushNotif: (title, body) => setNotifs((n) => [{ id: uid(), title, body, ts: Date.now(), read: false }, ...n]),
    sessionLookups,
    bumpSession: () => setSessionLookups((n) => n + 1),
    lookupUsage,
    reserveLookup,
    agentLookupUsage,
    reserveAgentLookup,
    searchSeed,
    requestSearch: (q) => { setSearchSeed(q); setReplay(null); setView("search"); },
    clearSeed: () => setSearchSeed(null),
    replay, setReplay,
    cloud,
    signInGitHub: (pat) => connectGitHub(pat),
    signInGoogle: () => connectGoogle(),
    signOut: () => { cloudHydrated.current = false; disconnectCloud(); },
    syncNow: () => cloudSyncNow(),
  }), [view, go, motion, opts, history, watchlist, activity, toasts, notifs, sessionLookups, lookupUsage.used, lookupUsage.remaining, lookupUsage.unlimited, reserveLookup, agentLookupUsage.used, agentLookupUsage.remaining, agentLookupUsage.unlimited, reserveAgentLookup, searchSeed, replay, cloud, pushEvent, toast, dismissToast]);

  return <Ctx.Provider value={store}>{children}</Ctx.Provider>;
}

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error("store missing");
  return s;
}