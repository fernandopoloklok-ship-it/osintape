import { exchangeGitHubCode } from "./oauth-exchange";
/**
 * cloud.ts — account sign-in + SQLite research database in the cloud.
 *
 * Two providers, one database engine:
 *  - GitHub : classic PAT (gist scope). The serialized SQLite file lives in a
 *             *secret gist* owned by the user.
 *  - Google : Google Identity Services (sign-in button). The same serialized
 *             SQLite file lives in the user's *Google Drive* (drive.file scope,
 *             only ever sees the one file this app creates).
 *
 * Both are pure client-side flows — no server of ours anywhere. Close the tab,
 * clear the cache, switch machines: sign back in, history comes back.
 */
import initSqlJs from "sql.js/dist/sql-wasm-inline.js";
import type { SqlJsDatabase, SqlJsStatic } from "sql.js/dist/sql-wasm-inline.js";
import type { EngineOpts, LookupRecord } from "./engine";
import type { Notif, WatchItem } from "./store";
import { ACCOUNT_SIGN_IN_ENABLED, GOOGLE_CLIENT_ID, OAUTH_EXCHANGE_URLS } from "./auth.config";

const TOKEN_KEY = "proxy_gh_token_v1";
const GIST_KEY_PREFIX = "proxy_gh_gist_v2:";
const USER_KEY = "proxy_gh_user_v1";
const GIST_FILE = "research.sqlite.b64";

const GH_OAUTH_KEY = "proxy_gh_oauth_v1";
const GUSER_KEY = "proxy_g_user_v1";
const GFILE_KEY_PREFIX = "proxy_g_file_v2:";
const GFILE_NAME = "osintape-research.sqlite.b64";
const GSCOPE = "openid email profile https://www.googleapis.com/auth/drive.file";

try {
  localStorage.removeItem("proxy_gh_gist_v1");
  localStorage.removeItem("proxy_g_file_v1");
} catch { /* browser storage unavailable */ }

function accountCacheKey(provider: Provider): string | null {
  try {
    const raw = localStorage.getItem(provider === "github" ? USER_KEY : GUSER_KEY);
    if (!raw) return null;
    const user = JSON.parse(raw) as Partial<CloudUser>;
    if (user.provider !== provider || typeof user.login !== "string" || !user.login.trim()) return null;
    const suffix = encodeURIComponent(`${provider}:${user.login.trim().toLowerCase()}`);
    return provider === "github" ? `${GIST_KEY_PREFIX}${suffix}` : `${GFILE_KEY_PREFIX}${suffix}`;
  } catch { return null; }
}

export type Provider = "github" | "google";
export interface CloudUser { login: string; avatar: string; name: string | null; provider: Provider }
export interface CloudStatus {
  state: "off" | "connecting" | "on";
  user: CloudUser | null;
  provider: Provider | null;
  lastSync: number | null;
  epoch: number; // bumps on every successful connect (drives hydration)
  error: string | null;
  syncing: boolean;
}
export interface Snapshot {
  accountId: string;
  history: LookupRecord[];
  watchlist: WatchItem[];
  notifs: Notif[];
  opts: EngineOpts;
  motion: boolean;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS research_scoped (
  account_id TEXT NOT NULL,
  id TEXT NOT NULL,
  q TEXT NOT NULL,
  type TEXT NOT NULL,
  ts INTEGER NOT NULL,
  ms INTEGER NOT NULL,
  results TEXT NOT NULL,
  PRIMARY KEY (account_id, id)
);
CREATE TABLE IF NOT EXISTS kv (
  k TEXT PRIMARY KEY,
  v TEXT NOT NULL
);
`;

let SQL: SqlJsStatic | null = null;
let db: SqlJsDatabase | null = null;
let hydrated = false;
let hydratedScope: string | null = null;
let status: CloudStatus = {
  state: "off", user: null, provider: null, lastSync: null, epoch: 0, error: null, syncing: false,
};
const listeners = new Set<() => void>();
let syncTimer: ReturnType<typeof setTimeout> | null = null;
let pendingSnap: Snapshot | null = null;
let inFlight: Promise<void> | null = null;

/** Browser TypeErrors ("Failed to fetch") mean the network path broke —
 * surface that honestly instead of leaking a raw fetch message. */
export function humanError(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  if (/failed to fetch|networkerror|load failed|fetch failed/i.test(m)) {
    return "network unreachable — check your connection and try again";
  }
  return m;
}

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

/* ------------------------------ sqlite ----------------------------- */

async function ensureSql(): Promise<SqlJsStatic> {
  if (!SQL) SQL = await initSqlJs();
  return SQL;
}

function openDb(bytes?: Uint8Array): void {
  if (!SQL) throw new Error("sqlite not initialized");
  const initialize = () => {
    db!.run(SCHEMA);
    // Older builds stored every license's records in one unscoped table. Do
    // not guess which account owned those rows: discard the shared data.
    db!.run("DROP TABLE IF EXISTS research");
    db!.run("DELETE FROM kv WHERE k = 'snapshot'");
  };
  try {
    db = bytes && bytes.length ? new SQL.Database(bytes) : new SQL.Database();
    initialize();
    hydrated = false;
    hydratedScope = null;
  } catch {
    // corrupt payload → fresh, account-scoped database.
    db = new SQL.Database();
    initialize();
    hydrated = false;
    hydratedScope = null;
  }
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
  const cacheKey = accountCacheKey("github");
  const id = cacheKey ? localStorage.getItem(cacheKey) : null;
  if (id) {
    try {
      await gh<GistResp>(`/gists/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ files: { [GIST_FILE]: { content } } }),
      });
      return;
    } catch (e) {
      if ((e as { status?: number }).status !== 404) throw e;
      if (cacheKey) localStorage.removeItem(cacheKey);
    }
  }
  const g = await gh<GistResp>("/gists", {
    method: "POST",
    body: JSON.stringify({
      description: "ArchiveHunt · research database",
      public: false,
      files: { [GIST_FILE]: { content } },
    }),
  });
  if (cacheKey) localStorage.setItem(cacheKey, g.id);
}

export async function connectGitHub(pat: string): Promise<CloudUser> {
  const token = pat.trim();
  if (!token) throw new Error("Paste a GitHub token first.");
  emit({ state: "connecting", error: null });
  localStorage.setItem(TOKEN_KEY, token);
  try {
    const u = await gh<{ login: string; avatar_url: string; name: string | null }>("/user");
    const user: CloudUser = { login: u.login, avatar: u.avatar_url, name: u.name ?? null, provider: "github" };
    localStorage.setItem(USER_KEY, JSON.stringify(user));

    await ensureSql();
    const gistKey = accountCacheKey("github");
    const cachedId = gistKey ? localStorage.getItem(gistKey) : null;
    let content = cachedId ? await getGistContent(cachedId) : null;
    let bytes: Uint8Array | undefined;
    if (content) {
      try { bytes = fromB64(content); } catch { bytes = undefined; }
    }
    openDb(bytes);
    if (!content) await putGist(toB64(db!.export()));

    hydrated = false;
    emit({ state: "on", user, provider: "github", error: null, epoch: status.epoch + 1 });
    return user;
  } catch (e) {
    const msg = humanError(e);
    const statusN = (e as { status?: number }).status;
    if (statusN === 401 || /bad credentials/i.test(msg)) {
      localStorage.removeItem(TOKEN_KEY);
      localStorage.removeItem(USER_KEY);
    }
    emit({ state: "off", user: null, provider: null, error: msg });
    throw e instanceof Error ? e : new Error(msg);
  }
}

/* ------------------------------ google ---------------------------- */

interface GisResp {
  access_token?: string; expires_in?: number; id_token?: string;
  error?: string; error_description?: string;
}
interface GisErr { type?: string; message?: string }
interface GisTokenClient { requestAccessToken(override?: { prompt?: string }): void }

function getGoogleClientId(): string {
  return GOOGLE_CLIENT_ID.trim();
}

const GG_NOT_CONNECTED = "Google sign-in isn't connected on this deployment yet.";

function loadGisScript(): Promise<void> {
  const g = (window as unknown as { google?: { accounts?: { oauth2?: unknown } } }).google;
  if (g?.accounts?.oauth2) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>("script[data-gis]");
    if (existing) {
      existing.addEventListener("load", () => resolve());
      existing.addEventListener("error", () => reject(new Error("failed to load Google sign-in script")));
      return;
    }
    const s = document.createElement("script");
    s.src = "https://accounts.google.com/gsi/client";
    s.async = true;
    s.defer = true;
    s.dataset.gis = "1";
    s.onload = () => resolve();
    s.onerror = () => reject(new Error("failed to load Google sign-in script"));
    document.head.appendChild(s);
  });
}

function gisClient(callback: (r: GisResp) => void, error_callback?: (e: GisErr) => void): GisTokenClient {
  const oauth2 = (window as unknown as {
    google: { accounts: { oauth2: { initTokenClient(cfg: Record<string, unknown>): GisTokenClient } } };
  }).google.accounts.oauth2;
  return oauth2.initTokenClient({
    client_id: getGoogleClientId(),
    scope: GSCOPE,
    callback,
    ...(error_callback ? { error_callback } : {}),
  });
}

/** current access token, silently re-issued when expired */
async function ensureGToken(): Promise<string> {
  if (gAccessToken && Date.now() < gExpiresAt) return gAccessToken;
  if (!getGoogleClientId()) throw new Error(GG_NOT_CONNECTED);
  await loadGisScript();
  return new Promise((resolve, reject) => {
    let client: GisTokenClient;
    try {
      client = gisClient((r) => {
        if (r.error || !r.access_token) { reject(new Error(r.error_description || r.error || "Google token failed")); return; }
        gAccessToken = r.access_token;
        gExpiresAt = Date.now() + (Number(r.expires_in || 3600) - 60) * 1000;
        resolve(gAccessToken);
      }, (e) => reject(new Error(e.message || "Google sign-in failed")));
    } catch (e) { reject(e); return; }
    try { client.requestAccessToken({ prompt: "" }); }
    catch (e) { reject(e instanceof Error ? e : new Error(String(e))); }
  });
}

let gAccessToken: string | null = null;
let gExpiresAt = 0;

async function gfetch(url: string, init?: RequestInit): Promise<Response> {
  const tok = await ensureGToken();
  return fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${tok}`,
      ...(init?.headers as Record<string, string> | undefined),
    },
  });
}

async function driveFind(): Promise<string | null> {
  const q = encodeURIComponent(`name='${GFILE_NAME}' and trashed=false`);
  const res = await gfetch(`https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id)&spaces=drive`);
  if (!res.ok) throw new Error(`Drive list failed (${res.status})`);
  const j = await res.json() as { files?: Array<{ id: string }> };
  return j.files?.[0]?.id ?? null;
}

async function driveDownload(id: string): Promise<string | null> {
  const res = await gfetch(`https://www.googleapis.com/drive/v3/files/${id}?alt=media`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Drive download failed (${res.status})`);
  return res.text();
}

async function driveUpload(content: string): Promise<void> {
  const cacheKey = accountCacheKey("google");
  const cached = cacheKey ? localStorage.getItem(cacheKey) : null;
  const target = cached || await driveFind();
  if (target) {
    const res = await gfetch(
      `https://www.googleapis.com/upload/drive/v3/files/${target}?uploadType=media`,
      { method: "PATCH", headers: { "Content-Type": "text/plain" }, body: content },
    );
    if (res.ok) { if (cacheKey) localStorage.setItem(cacheKey, target); return; }
    if (res.status !== 404) throw new Error(`Drive update failed (${res.status})`);
    if (cacheKey) localStorage.removeItem(cacheKey);
  }
  const boundary = "osintape" + Math.random().toString(36).slice(2);
  const meta = JSON.stringify({ name: GFILE_NAME, description: "ArchiveHunt · research database" });
  const body =
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${meta}\r\n` +
    `--${boundary}\r\nContent-Type: text/plain\r\n\r\n${content}\r\n--${boundary}--`;
  const res = await gfetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart", {
    method: "POST",
    headers: { "Content-Type": `multipart/related; boundary=${boundary}` },
    body,
  });
  if (!res.ok) throw new Error(`Drive create failed (${res.status})`);
  const j = await res.json() as { id?: string };
  if (j.id && cacheKey) localStorage.setItem(cacheKey, j.id);
}

async function openGoogleDb(): Promise<void> {
  await ensureSql();
  let bytes: Uint8Array | undefined;
  const cacheKey = accountCacheKey("google");
  const fileId = cacheKey ? localStorage.getItem(cacheKey) : null;
  try {
    const content = fileId ? await driveDownload(fileId) : await driveFind().then((id) => (id ? driveDownload(id) : null));
    if (content) {
      try { bytes = fromB64(content); } catch { bytes = undefined; }
    }
  } catch { /* offline/list hiccup → fresh local db, next sync repairs */ }
  openDb(bytes);
  if (!bytes) await driveUpload(toB64(db!.export()));
}

function decodeIdToken(idToken: string): Record<string, string> {
  const part = idToken.split(".")[1] || "";
  const b64 = part.replace(/-/g, "+").replace(/_/g, "/");
  return JSON.parse(atob(b64)) as Record<string, string>;
}

/** Full Google sign-in (button → popup). */
export async function connectGoogle(): Promise<CloudUser> {
  if (!ACCOUNT_SIGN_IN_ENABLED) throw new Error("Account sign-in is temporarily disabled.");
  if (!getGoogleClientId()) throw new Error(GG_NOT_CONNECTED);
  emit({ state: "connecting", error: null });
  try {
    await loadGisScript();
    const profile = await new Promise<{ login: string; avatar: string; name: string | null }>((resolve, reject) => {
      let client: GisTokenClient;
      try {
        client = gisClient((r) => {
          if (r.error || !r.access_token) { reject(new Error(r.error_description || r.error || "Google sign-in was denied")); return; }
          gAccessToken = r.access_token;
          gExpiresAt = Date.now() + (Number(r.expires_in || 3600) - 60) * 1000;
          try {
            const claims = r.id_token ? decodeIdToken(r.id_token) : {};
            resolve({
              login: claims.email || claims.sub || "google user",
              avatar: claims.picture || "",
              name: claims.name || null,
            });
          } catch { reject(new Error("could not read Google profile")); }
        }, (e) => reject(new Error(e.message || "Google sign-in failed")));
      } catch (e) { reject(e); return; }
      try { client.requestAccessToken(); }
      catch (e) { reject(e instanceof Error ? e : new Error(String(e))); }
    });

    const user: CloudUser = { ...profile, provider: "google" };
    localStorage.setItem(GUSER_KEY, JSON.stringify(user));

    await openGoogleDb();

    hydrated = false;
    emit({ state: "on", user, provider: "google", error: null, epoch: status.epoch + 1 });
    return user;
  } catch (e) {
    const msg = humanError(e);
    emit({ state: "off", user: null, provider: null, error: msg });
    throw e instanceof Error ? e : new Error(msg);
  }
}

/** Silent re-login for Google after a reload (no popup if consent stands). */
async function reconnectGoogle(): Promise<void> {
  const raw = localStorage.getItem(GUSER_KEY);
  if (!raw || !getGoogleClientId()) return;
  emit({ state: "connecting", error: null });
  try {
    await ensureGToken();
    const user = JSON.parse(raw) as CloudUser;
    user.provider = "google";
    await openGoogleDb();
    hydrated = false;
    emit({ state: "on", user, provider: "google", error: null, epoch: status.epoch + 1 });
  } catch {
    emit({ state: "off", user: null, provider: null, error: null });
  }
}

/* --------------------------- lifecycle ----------------------------- */

export function disconnectCloud(): void {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
  localStorage.removeItem(GUSER_KEY);
  gAccessToken = null;
  gExpiresAt = 0;
  try { db?.close(); } catch { /* noop */ }
  db = null;
  hydrated = false;
  hydratedScope = null;
  pendingSnap = null;
  if (syncTimer) { clearTimeout(syncTimer); syncTimer = null; }
  emit({ state: "off", user: null, provider: null, lastSync: null, error: null, syncing: false });
}

/** Pull the cloud snapshot out of SQLite. Called once per connect by the store. */
export function cloudLoad(accountId: string): {
  history: LookupRecord[];
  watchlist: WatchItem[];
  notifs: Notif[];
  opts: EngineOpts | null;
  motion: boolean | null;
} | null {
  if (!db || status.state !== "on" || !/^[A-Za-z0-9_-]{16,128}$/.test(accountId)) return null;
  if (hydratedScope !== accountId) {
    hydrated = false;
    hydratedScope = accountId;
    if (pendingSnap && pendingSnap.accountId !== accountId) pendingSnap = null;
    if (syncTimer) { clearTimeout(syncTimer); syncTimer = null; }
  }
  const out = {
    history: [] as LookupRecord[],
    watchlist: [] as WatchItem[],
    notifs: [] as Notif[],
    opts: null as EngineOpts | null,
    motion: null as boolean | null,
  };
  try {
    const rs = db.exec(`SELECT id, q, type, ts, ms, results FROM research_scoped WHERE account_id = '${accountId}' ORDER BY ts DESC LIMIT 150`);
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
    const kv = db.exec(`SELECT v FROM kv WHERE k = 'snapshot:${accountId}'`);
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
  if (!db || !/^[A-Za-z0-9_-]{16,128}$/.test(snap.accountId) || hydratedScope !== snap.accountId) return;
  db.run("BEGIN");
  try {
    db.run("DELETE FROM research_scoped WHERE account_id = ?", [snap.accountId]);
    for (const r of snap.history) {
      db.run(
        "INSERT OR REPLACE INTO research_scoped (account_id, id, q, type, ts, ms, results) VALUES (?, ?, ?, ?, ?, ?, ?)",
        [snap.accountId, r.id, r.q, r.type, r.ts, r.ms, JSON.stringify(r.results)],
      );
    }
    db.run("INSERT OR REPLACE INTO kv (k, v) VALUES (?, ?)", [
      `snapshot:${snap.accountId}`,
      JSON.stringify({ watchlist: snap.watchlist, notifs: snap.notifs, opts: snap.opts, motion: snap.motion }),
    ]);
    db.run("COMMIT");
  } catch (e) {
    try { db.run("ROLLBACK"); } catch { /* noop */ }
    throw e;
  }
}

async function uploadDb(): Promise<void> {
  const b64 = toB64(db!.export());
  if (status.provider === "google") await driveUpload(b64);
  else await putGist(b64);
}

export async function cloudSyncNow(): Promise<void> {
  if (status.state !== "on" || !db || !hydrated) return;
  const snap = pendingSnap;
  pendingSnap = null;
  if (syncTimer) { clearTimeout(syncTimer); syncTimer = null; }
  if (inFlight) {
    try { await inFlight; } catch { /* previous attempt already reported */ }
  }
  if (!snap && status.lastSync) return; // nothing new since last sync

  const run = (async () => {
    emit({ syncing: true });
    try {
      if (snap) writeSnapshot(snap);
      await uploadDb();
      emit({ lastSync: Date.now(), error: null, syncing: false });
    } catch (e) {
      const msg = humanError(e);
      emit({ syncing: false, error: msg });
    }
  })();
  inFlight = run;
  await run;
}

/** Debounced write-through: called by the store on every persisted change. */
export function cloudScheduleSync(snap: Snapshot): void {
  if (status.state !== "on" || !db || !hydrated || hydratedScope !== snap.accountId) return;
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

/* --------------------- github oauth (one click) ---------------------- */

interface GhOAuthPending { state: string; dest: string; ts: number }
interface GhAppConfig { client_id: string; client_secret: string }

const GH_APP_KEY = "proxy_gh_app_v1";
const GH_APP_SKEY = "proxy_gh_app_v1_s"; // session backup — survives mid-flow storage wipes
const GH_RETRY_KEY = "proxy_gh_retry_v1";

function saveGhAppConfig(cfg: GhAppConfig): void {
  try { localStorage.setItem(GH_APP_KEY, JSON.stringify(cfg)); } catch { /* private mode */ }
  try { sessionStorage.setItem(GH_APP_SKEY, JSON.stringify(cfg)); } catch { /* ignore */ }
}

function getGhAppConfig(): GhAppConfig | null {
  const stores: Array<[Storage, string]> = [
    [sessionStorage, GH_APP_SKEY],
    [localStorage, GH_APP_KEY],
  ];
  for (const [store, key] of stores) {
    try {
      const raw = store.getItem(key);
      if (!raw) continue;
      const j = JSON.parse(raw) as GhAppConfig;
      if (j && j.client_id && j.client_secret) return j;
    } catch { /* try next */ }
  }
  return null;
}

function oauthCallbackUrl(): string {
  return window.location.origin + window.location.pathname;
}

function newOauthState(prefix: "o" | "mf"): string {
  return `${prefix}.${Array.from(crypto.getRandomValues(new Uint8Array(16)))
    .map((b) => b.toString(16).padStart(2, "0")).join("")}`;
}

function savePending(state: string, dest: string): void {
  sessionStorage.setItem(GH_OAUTH_KEY, JSON.stringify({ state, dest, ts: Date.now() } satisfies GhOAuthPending));
}

function takePending(): GhOAuthPending | null {
  try {
    const raw = sessionStorage.getItem(GH_OAUTH_KEY);
    return raw ? (JSON.parse(raw) as GhOAuthPending) : null;
  } catch { return null; }
}

/**
 * "Connect GitHub" — one click, zero forms:
 *  · first time on this browser → GitHub's App-manifest page (fully
 *    pre-filled: name, callback, gists permission) where a single
 *    "Create GitHub App" click registers the OAuth app for us;
 *  · afterwards → straight to GitHub's authorize page (account picker).
 * Returns land on ?code=… which finishGitHubOAuthIfPending() completes.
 */
export function startGitHubOAuth(dest: string): void {
  if (!ACCOUNT_SIGN_IN_ENABLED) throw new Error("Account sign-in is temporarily disabled.");
  const app = getGhAppConfig();
  if (app) {
    const state = newOauthState("o");
    savePending(state, dest);
    const params = new URLSearchParams({
      client_id: app.client_id,
      redirect_uri: oauthCallbackUrl(),
      state,
      prompt: "select_account",
    });
    window.location.assign(`https://github.com/login/oauth/authorize?${params}`);
    return;
  }

  /* first connect: register the GitHub App itself via the manifest flow */
  const state = newOauthState("mf");
  savePending(state, dest);
  const callback = oauthCallbackUrl();
  const manifest = {
    name: `intelz-${Math.random().toString(36).slice(2, 7)}`,
    description: "ArchiveHunt research console",
    url: window.location.origin,
    redirect_url: callback,
    callback_urls: [callback],
    request_oauth_on_install: true,
    public: true,
    default_permissions: { gists: "write" },
    default_events: [] as string[],
  };
  const form = document.createElement("form");
  form.method = "POST";
  form.action = `https://github.com/settings/apps/new?state=${encodeURIComponent(state)}`;
  form.target = "_top";
  const input = document.createElement("input");
  input.type = "hidden";
  input.name = "manifest";
  input.value = JSON.stringify(manifest);
  form.appendChild(input);
  document.body.appendChild(form);
  form.submit();

  /* if the navigation was blocked (sandboxed embed), say so instead of hanging */
  window.setTimeout(() => {
    const pending = takePending();
    if (pending && pending.state === state) {
      sessionStorage.removeItem(GH_OAUTH_KEY);
      emit({ error: "GitHub window was blocked — open this site directly (not inside an embed) and try again." });
    }
  }, 4000);
}

/** Runs at boot: completes a manifest registration or an oauth return. */
export async function finishGitHubOAuthIfPending(): Promise<void> {
  if (!ACCOUNT_SIGN_IN_ENABLED) {
    sessionStorage.removeItem(GH_OAUTH_KEY);
    sessionStorage.removeItem(GH_RETRY_KEY);
    const pausedUrl = new URL(window.location.href);
    if (pausedUrl.searchParams.has("code") || pausedUrl.searchParams.has("error")) {
      window.history.replaceState({}, "", pausedUrl.pathname + (pausedUrl.hash || ""));
    }
    emit({ state: "off", user: null, provider: null, error: "Account sign-in is temporarily disabled." });
    return;
  }
  const url = new URL(window.location.href);
  const code = url.searchParams.get("code");
  const retState = url.searchParams.get("state");
  const oauthErr = url.searchParams.get("error");
  const pending = takePending();

  if (!code && !oauthErr && !pending) return;

  /* always clean the address bar, whatever happens below */
  window.history.replaceState({}, "", window.location.pathname + (window.location.hash || ""));

  if (oauthErr) {
    sessionStorage.removeItem(GH_OAUTH_KEY);
    emit({ error: oauthErr === "access_denied" ? "GitHub sign-in was cancelled." : oauthErr });
    return;
  }
  if (!code || !pending) return;

  if (pending.state !== retState || !Number.isFinite(pending.ts) || pending.ts > Date.now() || Date.now() - pending.ts > 10 * 60e3) {
    sessionStorage.removeItem(GH_OAUTH_KEY);
    emit({ error: "GitHub sign-in expired — try again." });
    return;
  }

  if (retState?.startsWith("mf.")) {
    /* step 1 done — we just registered the GitHub App; collect its credentials */
    emit({ state: "connecting", error: null });
    try {
      const res = await fetch(
        `https://api.github.com/app-manifests/${encodeURIComponent(code)}/conversions`,
        { method: "POST", headers: { Accept: "application/vnd.github+json" } },
      );
      if (!res.ok) throw new Error(`GitHub app setup failed (${res.status}) — the link expired, try again.`);
      const app = await res.json() as { client_id?: string; client_secret?: string };
      if (!app.client_id || !app.client_secret) throw new Error("GitHub app setup returned no credentials.");
      saveGhAppConfig({ client_id: app.client_id, client_secret: app.client_secret });
      /* step 2: authorize the app for this account (Install & Authorize page) */
      startGitHubOAuth(pending.dest);
    } catch (e) {
      sessionStorage.removeItem(GH_OAUTH_KEY);
      emit({ state: "off", user: null, provider: null, error: humanError(e) });
    }
    return;
  }

  /* step 2 done — exchange the user code for an access token */
  emit({ state: "connecting", error: null });
  try {
    const app = getGhAppConfig();
    if (!app) {
      /* storage was wiped mid-flow — self-heal: run setup once more */
      sessionStorage.removeItem(GH_OAUTH_KEY);
      if (!sessionStorage.getItem(GH_RETRY_KEY)) {
        sessionStorage.setItem(GH_RETRY_KEY, "1");
        startGitHubOAuth(pending.dest);
        return;
      }
      throw new Error("GitHub setup incomplete — click Connect GitHub to try again.");
    }
    const token = await exchangeGitHubCode(OAUTH_EXCHANGE_URLS, {
      code, redirect_uri: oauthCallbackUrl(),
      client_id: app.client_id, client_secret: app.client_secret,
    });
    sessionStorage.removeItem(GH_OAUTH_KEY);
    sessionStorage.removeItem(GH_RETRY_KEY);
    await connectGitHub(token);
    if (pending.dest) window.location.hash = pending.dest;
  } catch (e) {
    sessionStorage.removeItem(GH_OAUTH_KEY);
    emit({ state: "off", user: null, provider: null, error: humanError(e) });
  }
}

/* boot: complete sign-in when enabled; otherwise preserve only local app data. */
if (typeof localStorage !== "undefined") {
  if (ACCOUNT_SIGN_IN_ENABLED) {
    void (async () => {
      try {
        await finishGitHubOAuthIfPending();
        if (status.state === "on") return; // oauth path already connected
      } catch { /* fall through to normal reconnect */ }
      const ghToken = localStorage.getItem(TOKEN_KEY);
      if (ghToken) {
        void connectGitHub(ghToken).catch(() => { /* status already set */ });
      } else if (localStorage.getItem(GUSER_KEY) && getGoogleClientId()) {
        void reconnectGoogle().catch(() => { /* status already set */ });
      }
    })();
  } else {
    try {
      disconnectCloud();
      sessionStorage.removeItem(GH_OAUTH_KEY);
      sessionStorage.removeItem(GH_RETRY_KEY);
      const pausedUrl = new URL(window.location.href);
      if (pausedUrl.searchParams.has("code") || pausedUrl.searchParams.has("error")) {
        window.history.replaceState({}, "", pausedUrl.pathname + (pausedUrl.hash || ""));
      }
    } catch { /* keep anonymous/local mode even when storage is unavailable */ }
  }
}
