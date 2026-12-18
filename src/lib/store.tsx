import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { DEFAULT_OPTS, uid } from "./engine";
import type { EngineOpts, EvKind, LookupRecord } from "./engine";
import { cloudLoad, cloudScheduleSync, cloudSyncNow, connectGitHub, connectGoogle, disconnectCloud, getCloudStatus, subscribeCloud } from "./cloud";
import type { CloudStatus, CloudUser } from "./cloud";
import { ACCOUNT_SIGN_IN_ENABLED } from "./auth.config";
import { LICENSE_SESSION_STORAGE_KEY, licenseAccountId, loadLicenseToken, reserveLicenseLookup, saveLicenseToken } from "./license";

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

const KEY_PREFIX = "intelz_account_v2:";
const LEGACY_SHARED_KEYS = ["proxy_v1", "seeing_eye_cases_v1", "proxy_grab_consent", "proxy_grab_vault", "proxy_grabs_v1", "proxy_grab_links"];
const HISTORY_CAP = 150;

function storageKey(accountId: string): string {
  if (!/^[A-Za-z0-9_-]{16,128}$/.test(accountId)) throw new Error("Invalid account scope");
  return `${KEY_PREFIX}${accountId}`;
}

const DEFAULTS: Persisted = {
  motion: true,
  history: [], watchlist: [], opts: DEFAULT_OPTS, notifs: [],
};

function load(accountId: string | null): Persisted {
  if (!accountId) return DEFAULTS;
  try {
    const raw = localStorage.getItem(storageKey(accountId));
    if (!raw) return DEFAULTS;
    const p = JSON.parse(raw);
    if (!p || typeof p !== "object") return DEFAULTS;
    return {
      motion: typeof p.motion === "boolean" ? p.motion : DEFAULTS.motion,
      history: Array.isArray(p.history)
        ? p.history.filter((h: any) => h && typeof h.q === "string" && Array.isArray(h.results))
        : [],
      watchlist: Array.isArray(p.watchlist) ? p.watchlist : [],
      opts: { ...DEFAULTS.opts, ...(p.opts && typeof p.opts === "object" ? p.opts : {}) },
      notifs: Array.isArray(p.notifs) ? p.notifs : [],
    };
  } catch { return DEFAULTS; }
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
  reserveLookup: (kind?: "general" | "agent") => Promise<boolean>;
  licenseToken: string | null;
  accountId: string | null;
  setLicenseToken: (token: string | null) => void;
  signOutLicense: () => void;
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

export function StoreProvider({ children }: { children: ReactNode }) {
  const [licenseToken, setLicenseTokenState] = useState<string | null>(loadLicenseToken);
  const [licenseScope, setLicenseScope] = useState<string | null>(() => licenseAccountId(licenseToken));
  const init = useRef(load(licenseScope));
  const [view, setView] = useState("search");
  const [motion, setMotion] = useState(init.current.motion);
  const [opts, setOpts] = useState<EngineOpts>(init.current.opts);
  const [history, setHistory] = useState<LookupRecord[]>(init.current.history);
  const [watchlist, setWatchlist] = useState<WatchItem[]>(init.current.watchlist);
  const [activity, setActivity] = useState<ActivityEvent[]>([]);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [notifs, setNotifs] = useState<Notif[]>(init.current.notifs);
  const [sessionLookups, setSessionLookups] = useState(0);
  const [searchSeed, setSearchSeed] = useState<string | null>(null);
  const [replay, setReplay] = useState<LookupRecord | null>(null);
  const [cloud, setCloud] = useState<CloudStatus>(getCloudStatus());
  const cloudHydrated = useRef(false);
  const activeScope = useRef(licenseScope);
  const skipPersist = useRef(false);

  const setLicenseToken = useCallback((token: string | null) => {
    const nextScope = licenseAccountId(token);
    if (activeScope.current !== nextScope) {
      const next = load(nextScope);
      activeScope.current = nextScope;
      skipPersist.current = true;
      cloudHydrated.current = false;
      try {
        for (let i = sessionStorage.length - 1; i >= 0; i--) {
          const key = sessionStorage.key(i);
          if (key?.startsWith("proxy_cache:")) sessionStorage.removeItem(key);
        }
      } catch { /* private mode */ }
      setLicenseScope(nextScope);
      setMotion(next.motion);
      setOpts(next.opts);
      setHistory(next.history);
      setWatchlist(next.watchlist);
      setNotifs(next.notifs);
      setReplay(null);
      setSearchSeed(null);
      setActivity([]);
      setToasts([]);
      setSessionLookups(0);
      setView("search");
    }
    saveLicenseToken(token);
    setLicenseTokenState(token);
  }, []);
  const signOutLicense = useCallback(() => setLicenseToken(null), [setLicenseToken]);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === LICENSE_SESSION_STORAGE_KEY) setLicenseToken(event.newValue);
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [setLicenseToken]);

  useEffect(() => subscribeCloud(() => setCloud(getCloudStatus())), []);

  // Old builds used one global key, so its contents cannot be safely assigned
  // to any individual license account. Drop that shared cache instead of
  // migrating one user's records into another account.
  useEffect(() => {
    try { LEGACY_SHARED_KEYS.forEach((key) => localStorage.removeItem(key)); } catch { /* private mode */ }
  }, []);

  useEffect(() => {
    if (skipPersist.current) { skipPersist.current = false; return; }
    if (!licenseScope) return;
    const p: Persisted = { motion, history: history.slice(0, HISTORY_CAP), watchlist, opts, notifs };
    try { localStorage.setItem(storageKey(licenseScope), JSON.stringify(p)); } catch { /* full */ }
    cloudScheduleSync({ ...p, accountId: licenseScope });
  }, [licenseScope, motion, history, watchlist, opts, notifs]);

  /* Pull only this license account's cloud snapshot; never merge other scopes. */
  useEffect(() => {
    if (!licenseScope || cloud.state === "off") { cloudHydrated.current = false; return; }
    if (cloud.state !== "on" || cloudHydrated.current) return;
    const data = cloudLoad(licenseScope);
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
  }, [cloud.state, cloud.epoch, licenseScope]);

  const pushEvent = useCallback((kind: EvKind, text: string) => {
    setActivity((a) => [...a.slice(-160), { id: uid(), ts: Date.now(), kind, text }]);
  }, []);

  const dismissToast = useCallback((id: string) => setToasts((t) => t.filter((x) => x.id !== id)), []);

  const toast = useCallback((text: string, kind: Toast["kind"] = "info", undo?: () => void) => {
    const id = uid();
    setToasts((t) => [...t.slice(-3), { id, text, kind, undo }]);
    window.setTimeout(() => dismissToast(id), undo ? 6500 : 3800);
  }, [dismissToast]);

  const reserveLookup = useCallback(async (kind: "general" | "agent" = "general") => {
    if (!licenseToken) {
      toast("Sign in with a valid license before running a lookup.", "warn");
      return false;
    }
    try {
      await reserveLicenseLookup(licenseToken, kind);
      return true;
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "Lookup reservation failed.";
      toast(message, message.toLowerCase().includes("limit reached") ? "warn" : "err");
      return false;
    }
  }, [licenseToken, toast]);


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
    reserveLookup,
    licenseToken,
    accountId: licenseScope,
    setLicenseToken,
    signOutLicense,
    searchSeed,
    requestSearch: (q) => { setSearchSeed(q); setReplay(null); setView("search"); },
    clearSeed: () => setSearchSeed(null),
    replay, setReplay,
    cloud,
    signInGitHub: (pat) => ACCOUNT_SIGN_IN_ENABLED ? connectGitHub(pat) : Promise.reject(new Error("Account sign-in is temporarily disabled.")),
    signInGoogle: () => ACCOUNT_SIGN_IN_ENABLED ? connectGoogle() : Promise.reject(new Error("Account sign-in is temporarily disabled.")),
    signOut: () => { cloudHydrated.current = false; disconnectCloud(); },
    syncNow: () => cloudSyncNow(),
  }), [view, go, motion, opts, history, watchlist, activity, toasts, notifs, sessionLookups, reserveLookup, licenseToken, licenseScope, setLicenseToken, signOutLicense, searchSeed, replay, cloud, pushEvent, toast, dismissToast]);

  return <Ctx.Provider value={store}>{children}</Ctx.Provider>;
}

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error("store missing");
  return s;
}