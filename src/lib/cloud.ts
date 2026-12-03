/**
 * cloud.ts — account sign-in + SQLite research database hosted on GitHub.
 *
 * How it works (no server of ours anywhere):
 *  - Sign-in  : the user pastes a classic GitHub PAT (gist scope). Validated
 *               against GET /user. Token lives only in this browser.
 *  - Database : real SQLite (sql.js, wasm inlined) running in the page.
 *  - Storage  : the serialized .sqlite file (base64) lives in a *secret gist*
 *               owned by the user — the "SQL DB on GitHub". Close the tab,
 *               clear the cache, switch machines: sign back in, the research
 *               history is pulled out of the gist and restored.
 */
import initSqlJs from "sql.js/dist/sql-wasm-inline.js";
import type { SqlJsDatabase, SqlJsStatic } from "sql.js/dist/sql-wasm-inline.js";
import type { EngineOpts, LookupRecord } from "./engine";
import type { Notif, WatchItem } from "./store";

const TOKEN_KEY = "proxy_gh_token_v1";
const GIST_KEY = "proxy_gh_gist_v1";
const USER_KEY = "proxy_gh_user_v1";
const GIST_FILE = "research.sqlite.b64";

export interface CloudUser { login: string; avatar: string; name: string | null }
export interface CloudStatus {
  state: "off" | "connecting" | "on";
  user: CloudUser | null;
  lastSync: number | null;
  epoch: number; // bumps on every successful connect (drives hydration)
  error: string | null;
  syncing: boolean;
}
export interface Snapshot {
  history: LookupRecord[];
  watchlist: WatchItem[];
  notifs: Notif[];
  opts: EngineOpts;
  motion: boolean;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS research (
  id TEXT PRIMARY KEY,
  q TEXT NOT NULL,
  type TEXT NOT NULL,
  ts INTEGER NOT NULL,
  ms INTEGER NOT NULL,
  results TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS kv (
  k TEXT PRIMARY KEY,
  v TEXT NOT NULL
);
`;

let SQL: SqlJsStatic | null = null;
let db: SqlJsDatabase | null = null;
let hydrated = false;
let status: CloudStatus = { state: "off", user: null, lastSync: null, epoch: 0, error: null, syncing: false };
const listeners = new Set<() => void>();
let syncTimer: ReturnType<typeof setTimeout> | null = null;
let pendingSnap: Snapshot | null = null;
let inFlight: Promise<void> | null = null;

function emit(patch: Partial<CloudStatus>) {
  status = { ...status, ...patch };
  listeners.forEach((l) => l());
}

export function subscribeCloud(fn: () => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

export function getCloudStatus(): CloudStatus { return status; }

/* ------------------------------ base64 ------------------------------ */

function toB64(bytes: Uint8Array): string {
  let s = "";
  const CH = 0x8000;
  for (let i = 0; i < bytes.length; i += CH) {
    s += String.fromCharCode(...bytes.subarray(i, i + CH));
  }
  return btoa(s);
}

function fromB64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/* ----------------------------- github ----------------------------- */

async function gh<T>(path: string, init?: RequestInit): Promise<T> {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) throw new Error("not signed in");
  const res = await fetch(`https://api.github.com${path}`, {
    ...init,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...(init?.headers as Record<string, string> | undefined),
    },
  });
  if (!res.ok) {
    let msg = `GitHub API error (${res.status})`;
    try {
      const j = await res.json();
      if (j && typeof j.message === "string") msg = j.message;
    } catch { /* keep default */ }
    const err = new Error(msg) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return res.json() as Promise<T>;
}

interface GistResp { id: string; files?: Record<string, { content?: string }> }

async function getGistContent(id: string): Promise<string | null> {
  try {
    const g = await gh<GistResp>(`/gists/${id}`);
    return g.files?.[GIST_FILE]?.content ?? null;
  } catch (e) {
    if ((e as { status?: number }).status === 404) return null;
    throw e;
  }
}

async function putGist(content: string): Promise<void> {
  const id = localStorage.getItem(GIST_KEY);
  if (id) {
    try {
      await gh<GistResp>(`/gists/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ files: { [GIST_FILE]: { content } } }),
      });
      return;
    } catch (e) {
      if ((e as { status?: number }).status !== 404) throw e;
      // gist vanished — fall through and recreate
      localStorage.removeItem(GIST_KEY);
    }
  }
  const g = await gh<GistResp>("/gists", {
    method: "POST",
    body: JSON.stringify({
      description: "osintape · research database",
      public: false,
      files: { [GIST_FILE]: { content } },
    }),
  });
  localStorage.setItem(GIST_KEY, g.id);
}

/* ------------------------------ sqlite ----------------------------- */

async function ensureSql(): Promise<SqlJsStatic> {
  if (!SQL) SQL = await initSqlJs();
  return SQL;
}

function openDb(bytes?: Uint8Array): void {
  if (!SQL) throw new Error("sqlite not initialized");
  try {
    db = bytes && bytes.length ? new SQL.Database(bytes) : new SQL.Database();
    db.run(SCHEMA);
  } catch {
    // corrupt payload → fresh database (never lose the session over it)
    db = new SQL.Database();
    db.run(SCHEMA);
  }
}

/* ---------------------------- lifecycle ---------------------------- */

export async function connectCloud(pat: string): Promise<CloudUser> {
  const token = pat.trim();
  if (!token) throw new Error("Paste a GitHub token first.");
  emit({ state: "connecting", error: null });
  localStorage.setItem(TOKEN_KEY, token);
  try {
    const u = await gh<{ login: string; avatar_url: string; name: string | null }>("/user");
    const user: CloudUser = { login: u.login, avatar: u.avatar_url, name: u.name ?? null };
    localStorage.setItem(USER_KEY, JSON.stringify(user));

    await ensureSql();
    const cachedId = localStorage.getItem(GIST_KEY);
    let content = cachedId ? await getGistContent(cachedId) : null;
    let bytes: Uint8Array | undefined;
    if (content) {
      try { bytes = fromB64(content); } catch { bytes = undefined; }
    }
    openDb(bytes);
    if (!content) await putGist(toB64(db!.export()));

    hydrated = false;
    emit({ state: "on", user, error: null, epoch: status.epoch + 1 });
    return user;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    const statusN = (e as { status?: number }).status;
    if (statusN === 401 || /bad credentials/i.test(msg)) {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(USER_KEY);
    }
    emit({ state: "off", user: null, error: msg });
    throw e instanceof Error ? e : new Error(msg);
  }
}

export function disconnectCloud(): void {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
  try { db?.close(); } catch { /* noop */ }
  db = null;
  hydrated = false;
  pendingSnap = null;
  if (syncTimer) { clearTimeout(syncTimer); syncTimer = null; }
  emit({ state: "off", user: null, lastSync: null, error: null, syncing: false });
}

/** Pull the cloud snapshot out of SQLite. Called once per connect by the store. */
export function cloudLoad(): {
  history: LookupRecord[];
  watchlist: WatchItem[];
  notifs: Notif[];
  opts: EngineOpts | null;
  motion: boolean | null;
} | null {
  if (!db || status.state !== "on") return null;
  const out = {
    history: [] as LookupRecord[],
    watchlist: [] as WatchItem[],
    notifs: [] as Notif[],
    opts: null as EngineOpts | null,
    motion: null as boolean | null,
  };
  try {
    const rs = db.exec("SELECT id, q, type, ts, ms, results FROM research ORDER BY ts DESC LIMIT 150");
    for (const row of rs[0]?.values ?? []) {
      const [id, q, type, ts, ms, results] = row;
      if (typeof q !== "string") continue;
      let parsed: unknown;
      try { parsed = JSON.parse(String(results)); } catch { continue; }
      if (!Array.isArray(parsed)) continue;
      out.history.push({
        id: String(id), q,
        type: type as LookupRecord["type"],
        ts: Number(ts) || 0,
        ms: Number(ms) || 0,
        results: parsed as LookupRecord["results"],
      });
    }
    const kv = db.exec("SELECT v FROM kv WHERE k = 'snapshot'");
    const raw = kv[0]?.values?.[0]?.[0];
    if (typeof raw === "string") {
      const s = JSON.parse(raw) as Partial<Snapshot>;
      if (Array.isArray(s.watchlist)) out.watchlist = s.watchlist as WatchItem[];
      if (Array.isArray(s.notifs)) out.notifs = s.notifs as Notif[];
      if (s.opts && typeof s.opts === "object") out.opts = s.opts as EngineOpts;
      if (typeof s.motion === "boolean") out.motion = s.motion;
    }
  } catch {
    // unreadable db → hand back empty (store keeps its local copy either way)
  }
  hydrated = true;
  return out;
}

/* ------------------------------ sync ------------------------------- */

function writeSnapshot(snap: Snapshot): void {
  if (!db) return;
  db.run("BEGIN");
  try {
    db.run("DELETE FROM research");
    for (const r of snap.history) {
      db.run(
        "INSERT OR REPLACE INTO research (id, q, type, ts, ms, results) VALUES (?, ?, ?, ?, ?, ?)",
        [r.id, r.q, r.type, r.ts, r.ms, JSON.stringify(r.results)],
      );
    }
    db.run("INSERT OR REPLACE INTO kv (k, v) VALUES (?, ?)", [
      "snapshot",
      JSON.stringify({ watchlist: snap.watchlist, notifs: snap.notifs, opts: snap.opts, motion: snap.motion }),
    ]);
    db.run("COMMIT");
  } catch (e) {
    try { db.run("ROLLBACK"); } catch { /* noop */ }
    throw e;
  }
}

export async function cloudSyncNow(): Promise<void> {
  if (status.state !== "on" || !db || !hydrated) return;
  const snap = pendingSnap;
  pendingSnap = null;
  if (syncTimer) { clearTimeout(syncTimer); syncTimer = null; }
  if (inFlight) {
    try { await inFlight; } catch { /* previous attempt already reported */ }
  }
  if (!snap && status.lastSync) return; // manual press with nothing new → no-op

  const run = (async () => {
    emit({ syncing: true });
    try {
      if (snap) writeSnapshot(snap);
      await putGist(toB64(db!.export()));
      emit({ lastSync: Date.now(), error: null, syncing: false });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      emit({ syncing: false, error: msg });
    }
  })();
  inFlight = run;
  await run;
}

/** Debounced write-through: called by the store on every persisted change. */
export function cloudScheduleSync(snap: Snapshot): void {
  if (status.state !== "on" || !db || !hydrated) return;
  pendingSnap = snap;
  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = setTimeout(() => { void cloudSyncNow(); }, 1200);
}

/* best-effort flush when the tab goes away */
if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") void cloudSyncNow();
  });
  window.addEventListener("pagehide", () => { void cloudSyncNow(); });
}

/* auto reconnect on app start */
if (typeof localStorage !== "undefined" && localStorage.getItem(TOKEN_KEY)) {
  void connectCloud(localStorage.getItem(TOKEN_KEY)!).catch(() => { /* status already set */ });
}
