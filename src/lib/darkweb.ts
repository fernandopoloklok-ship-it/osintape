/* Darkweb monitoring: public dark-web search endpoints scanned through the
   engine relay race, with a watchlist that persists in localStorage. Only
   sources the operator configures are queried — nothing else is contacted. */
import { relayedText } from "./engine";

export interface DarkMention {
  title: string;
  url: string;
  source: string;
  host: string;
}

export interface DarkSourceResult {
  id: string;
  name: string;
  status: "ok" | "empty" | "failed";
  mentions: DarkMention[];
}

export interface DarkWatchItem {
  id: string;
  target: string;
  addedAt: number;
  lastScan?: number;
  mentions?: DarkMention[];
  sources?: DarkSourceResult[];
}

export interface DarkSourceDef {
  id: string;
  name: string;
  kind: "html" | "json";
  build: (q: string) => string;
}

/* Built-in public search endpoints. Every scan reports per-source status, so
   a dead endpoint degrades to "failed" instead of failing the whole watch. */
export const DARK_SOURCES: DarkSourceDef[] = [
  {
    id: "ahmia",
    name: "Ahmia",
    kind: "html",
    build: (q) => `https://ahmia.fi/search/?q=${encodeURIComponent(q)}`,
  },
  {
    id: "darksearch",
    name: "DarkSearch",
    kind: "json",
    build: (q) => `https://darksearch.io/api/search?limit=10&page=1&query=${encodeURIComponent(q)}`,
  },
];

const ONION_URL = /https?:\/\/[a-z0-9]{16,60}\.onion[a-z0-9/._~?=&#%:+-]*/gi;

function addMention(found: Map<string, DarkMention>, url: string, title: string, source: string): void {
  try {
    const u = new URL(url.trim());
    if (!u.hostname.toLowerCase().endsWith(".onion")) return;
    const key = u.hostname.toLowerCase();
    if (found.has(key)) return;
    found.set(key, {
      title: (title || u.hostname).trim().replace(/\s+/g, " ").slice(0, 160),
      url: u.toString(),
      source,
      host: u.hostname,
    });
  } catch { /* unparseable url */ }
}

/** Pull .onion mentions out of HTML, reader-relay markdown, or bare text. */
export function parseMentions(text: string, source: string): DarkMention[] {
  const found = new Map<string, DarkMention>();
  if (/<a\s/i.test(text)) {
    try {
      const doc = new DOMParser().parseFromString(text, "text/html");
      for (const a of Array.from(doc.querySelectorAll("a[href]"))) {
        const href = a.getAttribute("href") || "";
        if (/\.onion/i.test(href)) addMention(found, href, a.textContent || "", source);
      }
    } catch { /* not real html */ }
  }
  for (const m of text.matchAll(/\[([^\]]{0,140})\]\((https?:\/\/[^)\s]+\.onion[^)\s]*)\)/gi)) {
    addMention(found, m[2], m[1], source);
  }
  for (const m of text.matchAll(ONION_URL)) addMention(found, m[0], "", source);
  return [...found.values()].slice(0, 40);
}

function mentionsFromJson(payload: unknown, source: string): DarkMention[] {
  const found = new Map<string, DarkMention>();
  const rows: any[] = Array.isArray(payload)
    ? payload
    : Array.isArray((payload as any)?.message?.data)
      ? (payload as any).message.data
      : Array.isArray((payload as any)?.results)
        ? (payload as any).results
        : Array.isArray((payload as any)?.data)
          ? (payload as any).data
          : [];
  for (const row of rows) {
    if (row && typeof row === "object") {
      const url = String(row.url ?? row.link ?? row.onion ?? "");
      const title = String(row.title ?? row.name ?? row.description ?? "");
      if (url) addMention(found, url, title, source);
    } else if (typeof row === "string") {
      addMention(found, row, "", source);
    }
  }
  return [...found.values()].slice(0, 40);
}

/** Scan one target across every configured source (parallel, partial-ok). */
export async function scanTarget(target: string, extra: DarkSourceDef[] = []): Promise<DarkSourceResult[]> {
  const sources = [...DARK_SOURCES, ...extra];
  return Promise.all(
    sources.map(async (s): Promise<DarkSourceResult> => {
      try {
        const txt = await relayedText(s.build(target), 9000, (t) => t.length > 0);
        const mentions =
          s.kind === "json"
            ? (() => {
                try { return mentionsFromJson(JSON.parse(txt), s.name); }
                catch { return parseMentions(txt, s.name); }
              })()
            : parseMentions(txt, s.name);
        return { id: s.id, name: s.name, status: mentions.length ? "ok" : "empty", mentions };
      } catch {
        return { id: s.id, name: s.name, status: "failed", mentions: [] };
      }
    }),
  );
}

const DARKWATCH_KEY = "darkweb_watch_v1";
const DARKWATCH_CAP = 40;

export function loadDarkWatch(): DarkWatchItem[] {
  try {
    const raw = localStorage.getItem(DARKWATCH_KEY);
    if (!raw) return [];
    const list = JSON.parse(raw);
    if (!Array.isArray(list)) return [];
    return list
      .filter((i) => i && typeof i.id === "string" && typeof i.target === "string")
      .slice(0, DARKWATCH_CAP);
  } catch { return []; }
}

export function saveDarkWatch(items: DarkWatchItem[]): void {
  try { localStorage.setItem(DARKWATCH_KEY, JSON.stringify(items.slice(0, DARKWATCH_CAP))); } catch { /* private mode */ }
}

export const DARKWEB_AUTO_KEY = "darkweb_auto_v1";
export function loadDarkAuto(): boolean {
  try { return localStorage.getItem(DARKWEB_AUTO_KEY) === "1"; } catch { return false; }
}
export function saveDarkAuto(on: boolean): void {
  try { localStorage.setItem(DARKWEB_AUTO_KEY, on ? "1" : "0"); } catch { /* private mode */ }
}
