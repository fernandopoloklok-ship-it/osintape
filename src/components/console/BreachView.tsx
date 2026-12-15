import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { Database, ExternalLink, KeyRound, Lock, Radar, RefreshCw, Search, ShieldAlert, ShieldCheck, Skull } from "lucide-react";
import type { BreachResult, HIBPConfig } from "../../lib/breach";
import type { KryptoniteModule, KryptoniteLookupResult, KryptoniteUsage } from "../../lib/kryptonite";
import {
  DEFAULT_KRYPTONITE_PROXY, KRYPTONITE_MODULES, kryptoniteLookup,
  kryptoniteCredentialsEnabled, loadKryptoniteProxy, saveKryptoniteProxy, setKryptoniteCredentials,
} from "../../lib/kryptonite";
import {
  clearHIBPConfig, hibpBreachCheck, isValidHibpKey, loadHIBPConfig, passwordCheck,
  passwordPrefix, saveHIBPConfig, xonEmailCheck,
} from "../../lib/breach";
import { useStore } from "../../lib/store";
import { Btn, CopyBtn, Empty, KV, Panel, PanelTitle, Tag, inputCls } from "../ui";
import { ViewHead } from "./Shell";
import { cn } from "../../utils/cn";

/* ------------------------------ result card ------------------------------ */

function BreachCard({ r }: { r: BreachResult }) {
  const tone = r.status === "ok" ? "text-signal" : r.status === "warn" ? "text-amberish" : "text-danger";
  return (
    <Panel pad={false} className="anim-card overflow-hidden self-start">
      <div className="flex items-center gap-2 px-4 py-2.5 border-b border-ink-750">
        {r.status === "ok" ? <ShieldCheck size={14} className={tone} /> : <ShieldAlert size={14} className={tone} />}
        <h3 className="font-disp font-semibold text-[13px] flex-1 min-w-0 truncate">{r.source}</h3>
        <span className={cn("font-mono text-[10px] uppercase", tone)}>
          {r.status === "ok" ? "clean" : r.status === "warn" ? "exposed" : "failed"}
        </span>
      </div>
      <div className="p-4">
        {r.rows.map((row, i) => <KV key={i} k={row.k} v={row.v} mono={row.mono} />)}
        {!!r.list?.length && (
          <div className="mt-3 space-y-1.5">
            {r.list.map((item, i) => (
              <div key={i} className="flex gap-2 text-[11.5px] text-ink-200">
                <span className="text-ink-500 font-mono shrink-0">{String(i + 1).padStart(2, "0")}</span>
                <span className="min-w-0 break-words">{item.a}{item.b && <span className="text-ink-400"> — {item.b}</span>}</span>
              </div>
            ))}
          </div>
        )}
        {r.note && <p className="mt-3 text-[11px] leading-relaxed text-ink-400">{r.note}</p>}
        <div className="mt-3 flex flex-wrap items-center gap-3">
          {r.links?.map((l, i) => (
            <a key={i} href={l.url} target="_blank" rel="noreferrer"
              className="focusable text-[11px] text-ink-300 hover:text-ink-100 inline-flex items-center gap-1">
              {l.label}<ExternalLink size={10} />
            </a>
          ))}
          {r.tags?.length ? <span className="ml-auto text-[10px] text-ink-500">{r.tags.join(" · ")}</span> : null}
        </div>
      </div>
    </Panel>
  );
}

/** Adapt Kryptonite's full per-corpus rows for the email-exposure results grid. */
function asKryptoniteExposure(data: KryptoniteLookupResult): BreachResult {
  const result: BreachResult = { ...data.result };
  const groups = data.groups ?? [];
  if (!groups.length) return result;

  result.list = groups.flatMap((group) => group.records.map((record, index) => {
    if (!record || typeof record !== "object") {
      return { a: `${group.name} · record ${index + 1}`, b: String(record) };
    }
    const row = record as Record<string, unknown>;
    const fields = Object.entries(row)
      .filter(([key]) => key !== "source" && key !== "source_name" && key !== "redacted")
      .map(([key, value]) => `${key}: ${typeof value === "string" ? value : JSON.stringify(value)}`);
    if (Array.isArray(row.redacted) && row.redacted.length) {
      fields.push(`credential fields withheld: ${row.redacted.map(String).join(", ")}`);
    }
    return { a: `${group.name} · record ${index + 1}`, b: fields.join(" · ") };
  }));

  const returned = groups.reduce((sum, group) => sum + group.records.length, 0);
  const reported = groups.reduce((sum, group) => sum + (group.count ?? group.records.length), 0);
  if (reported > returned) {
    result.note = `${result.note ? `${result.note} ` : ""}${reported - returned} additional row${reported - returned === 1 ? " was" : "s were"} reported but not returned by the source.`;
  }
  return result;
}

/* --------------------------- Kryptonite corpora --------------------------- */

/**
 * Renders one card per corpus plus a card for each module-specific object.
 *
 * Kryptonite mixes breaches, stealer logs, social hits and profile objects in
 * one response. Collapsing that into the single summary card is what made real
 * hits look like "no results" — the summary only had room for one record. Each
 * corpus gets its own card so the operator sees what was actually found.
 */
/**
 * Kinds of corpus, in the order an investigator wants to read them: stolen
 * credentials first, then breach membership, then social/telegram hits.
 */
const SECTION_ORDER = [
  { id: "stealer", title: "Stealer logs", dot: "bg-danger",
    note: "Malware logs — these are the rows that carry a credential. Values are withheld unless the toggle above is on." },
  { id: "breach", title: "Breach corpora", dot: "bg-amberish",
    note: "Site breaches and marketing/combo leaks this selector appears in." },
  { id: "social", title: "Social & platform hits", dot: "bg-signal",
    note: "Telegram, Discord and social-profile records." },
] as const;

const STEALER_NAME = /stealer|infostealer|redline|raccoon|lumma|vidar|meta\s?stealer/i;
const SOCIAL_NAME = /telegram|discord|twitter|x\.com|instagram|tiktok|steam|roblox|twitch|github|facebook|linkedin/i;

/** Which section a corpus belongs to. A withheld credential wins over the name. */
function sectionOf(name: string, records?: unknown[]): "stealer" | "breach" | "social" | "other" {
  const hasCred = Array.isArray(records)
    && records.some((r) => Array.isArray((r as { redacted?: unknown[] })?.redacted) && (r as { redacted?: unknown[] }).redacted!.length);
  if (STEALER_NAME.test(name) || hasCred) return "stealer";
  if (SOCIAL_NAME.test(name)) return "social";
  if (/\d{4,}|breach|leak|dump|combo|marketing|hacking|shopping|gaming|tech/i.test(name)) return "breach";
  return "other";
}

/**
 * Tell the operator, per corpus, whether the rows on screen actually carry a
 * credential and — if the proxy withheld it — how to get it. "Doesn't show all
 * the credentials" was often this: rows were present but had `redacted`, and
 * nothing on the card said the toggle would change that.
 */
function updateCredsHint(rows: unknown[], open: boolean): string {
  const redacted = rows.filter(
    (r) => Array.isArray((r as { redacted?: unknown[] })?.redacted) && (r as { redacted?: unknown[] }).redacted!.length,
  ).length;
  if (!redacted) return kryptoniteCredentialsEnabled() ? (open ? "" : "credentials included") : "";
  return kryptoniteCredentialsEnabled()
    ? `${redacted} row${redacted === 1 ? "" : "s"} carry a credential`
    : `${redacted} credential${redacted === 1 ? "" : "s"} withheld — enable “include credentials”`;
}

function CorporaCards({ data, onPivot }: { data: KryptoniteLookupResult; onPivot?: (email: string) => void }) {
  const groups = data.groups ?? [];
  const extras = data.extras ?? [];
  const stats = data.stats;
  // Which corpora the operator has opened all the way up.
  // The operator asked for complete results, so every corpus and extra starts
  // expanded. Explicit false entries are only written when the operator
  // chooses "show fewer rows"; newly arriving groups remain expanded too.
  const [openCorpora, setOpenCorpora] = useState<Record<string, boolean>>({});
  useEffect(() => { setOpenCorpora({}); }, [data]);

  const card = (
    title: string,
    tone: string,
    body: React.ReactNode,
    count?: number,
    footer?: React.ReactNode,
  ) => (
    <Panel pad={false} className="anim-card overflow-hidden self-start">
      <div className="flex items-center gap-2 px-4 py-2.5 border-b border-ink-750">
        <Database size={13} className={tone} />
        <h3 className="font-disp font-semibold text-[12.5px] flex-1 min-w-0 truncate">{title}</h3>
        {count !== undefined && <span className="font-mono text-[10px] text-ink-500">{count}</span>}
      </div>
      <div className="p-4 space-y-2">{body}</div>
      {footer && <div className="border-t border-ink-750 px-4 py-2">{footer}</div>}
    </Panel>
  );

  /**
   * A corpus card shows the first ROWS_PER_CARD rows and then offers the rest.
   *
   * It used to hard-cap at 8 and silently drop the remainder, which is exactly
   * "doesn't show all the credentials": a 250-row stealer corpus rendered 8
   * rows and the other 242 existed only in the JSON. Expanding keeps every row
   * reachable while a wall of thousands still opens compact.
   */
  const ROWS_PER_CARD = 25;

  /** Render a record as key/value lines, capped so one huge row cannot flood. */
  const recordRows = (rec: unknown, i: number) => {
    if (!rec || typeof rec !== "object") {
      return <div key={i} className="font-mono text-[11px] text-ink-200 break-words">{String(rec)}</div>;
    }
    const obj = rec as Record<string, unknown>;
    // Every field the API returned, not a truncated sample: "not complete" meant
    // the card showed the first few keys and dropped the rest on the floor.
    const entries = Object.entries(obj)
      .filter(([k]) => k !== "source" && k !== "source_name" && k !== "redacted")
      .filter(([, v]) => v !== null && v !== undefined && v !== "");
    // The proxy withholds credential fields but records that they were there.
    // A row that carried a password is a credential hit, and must not read
    // like an ordinary contact record — so say so, without the value.
    const redacted = Array.isArray(obj.redacted) ? (obj.redacted as unknown[]).map(String) : [];
    const full = JSON.stringify(obj);
    // A stealer row almost always carries an email. Being able to jump that
    // address straight into the breach checker is the difference between
    // "here is a credential" and "here is what else that account touched".
    const rawEmail = obj.email ?? obj.mail ?? obj.username;
    const pivotEmail = typeof rawEmail === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(rawEmail)
      ? rawEmail.toLowerCase() : "";
    return (
      <div key={i} className="border-t border-ink-800 pt-2 first:border-0 first:pt-0">
        <div className="flex items-center gap-2 mb-1">
          <span className="font-mono text-[9.5px] text-ink-600">#{i + 1}</span>
          <div className="ml-auto flex items-center gap-2">
            {pivotEmail && (
              <button
                onClick={() => onPivot?.(pivotEmail)}
                title={`Run a full email exposure check on ${pivotEmail}`}
                className="focusable font-mono text-[9px] text-ink-500 hover:text-ink-200 cursor-pointer"
              >pivot → email</button>
            )}
            <button
              onClick={() => { void navigator.clipboard?.writeText(full); }}
              title="Copy the complete row as JSON"
              className="focusable font-mono text-[9px] text-ink-500 hover:text-ink-200 cursor-pointer"
            >copy full row</button>
          </div>
        </div>
        {redacted.length > 0 && (
          <div className="mb-1 inline-flex items-center gap-1.5 rounded border border-danger/30 bg-danger/10 px-1.5 py-0.5 font-mono text-[9.5px] text-danger">
            <Lock size={9} />
            credential present · {redacted.join(", ")} not transmitted
          </div>
        )}
        {entries.map(([k, v]) => (
          <div key={k} className="flex gap-2 text-[11.5px] leading-snug">
            <span className="text-ink-500 font-mono shrink-0 min-w-[7rem]">{k}</span>
            <span className="text-ink-200 min-w-0 break-words">
              {typeof v === "object" ? JSON.stringify(v) : String(v)}
            </span>
          </div>
        ))}
      </div>
    );
  };

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
      {!!stats && (
        <Panel className="md:col-span-2">
          <div className="flex flex-wrap gap-x-6 gap-y-2 font-mono text-[11px]">
            <span className="text-ink-400">records <span className="text-ink-100">{stats.breaches}</span></span>
            <span className="text-ink-400">stealer <span className={stats.stealer ? "text-amberish" : "text-ink-100"}>{stats.stealer}</span></span>
            {!!stats.credentialRows && (
              <span className="text-ink-400">credentials seen <span className="text-danger">{stats.credentialRows}</span> <span className="text-ink-600">withheld</span></span>
            )}
            <span className="text-ink-400">social <span className={stats.social ? "text-signal" : "text-ink-100"}>{stats.social}</span></span>
            <span className="text-ink-400">object groups <span className="text-ink-100">{stats.platforms}</span></span>
            <span className="text-ink-400">corpora <span className="text-ink-100">{groups.length}</span></span>
          </div>
        </Panel>
      )}
      {/*
        Sections, not one flat grid. A single email lookup can return a dozen
        corpora across stealer logs, breaches and social hits; listing them
        interleaved made the panel unreadable and buried the credential hits.
        Each kind gets a heading, and the corpora under it are ordered by size.
      */}
      {SECTION_ORDER.map((section) => {
        const inSection = groups.filter((g) => sectionOf(g.name, g.records) === section.id);
        if (!inSection.length) return null;
        const records = inSection.reduce((n, g) => n + (g.count ?? g.records.length), 0);
        return (
          <div key={section.id} className="space-y-2">
            <div className="flex items-center gap-2 pt-1">
              <span className={cn("h-1.5 w-1.5 rounded-full", section.dot)} />
              <h4 className="font-disp font-semibold text-[12px] text-ink-100">{section.title}</h4>
              <span className="font-mono text-[10px] text-ink-500">
                {inSection.length} {inSection.length === 1 ? "corpus" : "corpora"} · {records} {records === 1 ? "row" : "rows"}
              </span>
              <span className="flex-1 h-px bg-ink-800" />
            </div>
            {section.note && <p className="font-mono text-[9.5px] text-ink-600">{section.note}</p>}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
              {inSection.map((g) => {
                const key = `${section.id}:${g.name}`;
                const open = openCorpora[key] !== false;
                const shown = open ? g.records : g.records.slice(0, ROWS_PER_CARD);
                const hidden = g.records.length - shown.length;
                const tone = section.id === "stealer" ? "text-danger" : section.id === "breach" ? "text-amberish" : "text-signal";
                const discrepancy = (g.count ?? g.records.length) - g.records.length;
                const footer = hidden > 0 || open || !!g.truncated ? (
                  <div className="flex items-center gap-2 flex-wrap">
                    {hidden > 0 || open ? (
                      <button
                        onClick={() => setOpenCorpora((o) => ({ ...o, [key]: !open }))}
                        className="focusable font-mono text-[10px] text-ink-400 hover:text-ink-100 cursor-pointer"
                      >
                        {open
                          ? "show fewer rows"
                          : `show all ${g.records.length} rows${hidden > 0 ? ` (+${hidden} more)` : ""}`}
                      </button>
                    ) : null}
                    <span className="font-mono text-[9.5px] text-ink-600 ml-auto">
                      {updateCredsHint(shown, open)}
                    </span>
                    {!!g.truncated && (
                      <span className="font-mono text-[9.5px] text-amberish">
                        {`${g.truncated} row${g.truncated === 1 ? "" : "s"} reported but not returned by the API`}
                      </span>
                    )}
                  </div>
                ) : undefined;

                // Stealer findings are credentials, not just rows in a corpus.
                // Give each returned row its own card so multiple passwords and
                // their matching emails/origins cannot look like one merged hit.
                if (section.id === "stealer" && shown.length > 1) {
                  return (
                    <div key={key} className="md:col-span-2 space-y-2">
                      <div className="flex items-center gap-2 px-1">
                        <span className="font-mono text-[10px] text-ink-400">{g.name}</span>
                        <span className="font-mono text-[9px] text-ink-600">{g.records.length} returned · {g.count ?? g.records.length} reported</span>
                        <span className="flex-1 h-px bg-ink-800" />
                      </div>
                      {discrepancy > 0 && (
                        <p className="font-mono text-[10px] text-amberish">
                          {discrepancy} additional row{discrepancy === 1 ? " was" : "s were"} reported but not returned by the API; no credential details are available for those rows.
                        </p>
                      )}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                        {shown.map((record, index) => (
                          <Fragment key={`${key}:${index}`}>
                            {card(
                              `${g.name} · Credential ${index + 1}`,
                              tone,
                              recordRows(record, index),
                              1,
                            )}
                          </Fragment>
                        ))}
                      </div>
                      {footer && <div className="px-1">{footer}</div>}
                    </div>
                  );
                }

                return card(
                  g.name,
                  tone,
                  shown.map(recordRows),
                  g.count ?? g.records.length,
                  discrepancy > 0 || footer ? (
                    <>
                      {discrepancy > 0 && (
                        <p className="mb-2 font-mono text-[9.5px] text-amberish">
                          {discrepancy} additional row{discrepancy === 1 ? " was" : "s were"} reported but not returned by the API; no credential details are available for those rows.
                        </p>
                      )}
                      {footer}
                    </>
                  ) : undefined,
                );
              })}
            </div>
          </div>
        );
      })}
      {groups.some((g) => sectionOf(g.name, g.records) === "other") && (
        <div className="space-y-2">
          <div className="flex items-center gap-2 pt-1">
            <span className="h-1.5 w-1.5 rounded-full bg-ink-500" />
            <h4 className="font-disp font-semibold text-[12px] text-ink-100">Other corpora</h4>
            <span className="flex-1 h-px bg-ink-800" />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {groups.filter((g) => sectionOf(g.name, g.records) === "other").map((g) => {
              const key = `other:${g.name}`;
              const open = openCorpora[key] !== false;
              const shown = open ? g.records : g.records.slice(0, ROWS_PER_CARD);
              const hidden = g.records.length - shown.length;
              return card(
                g.name, "text-ink-300", shown.map(recordRows), g.count ?? g.records.length,
                hidden > 0 || open ? (
                  <button
                    onClick={() => setOpenCorpora((o) => ({ ...o, [key]: !open }))}
                    className="focusable font-mono text-[10px] text-ink-400 hover:text-ink-100 cursor-pointer"
                  >
                    {open ? "show fewer rows" : `show all ${g.records.length} rows (+${hidden} more)`}
                  </button>
                ) : undefined,
              );
            })}
          </div>
        </div>
      )}
      {extras.map((e) => {
        const key = `extra:${e.name}`;
        const open = openCorpora[key] !== false;
        const expandable = Array.isArray(e.value) || (e.value && typeof e.value === "object");
        const list = Array.isArray(e.value) ? (e.value as unknown[]) : null;
        const entries = !list && e.value && typeof e.value === "object"
          ? Object.entries(e.value as Record<string, unknown>)
          : null;
        const shownList = list ? (open ? list : list.slice(0, ROWS_PER_CARD)) : null;
        const shownEntries = entries ? (open ? entries : entries.slice(0, ROWS_PER_CARD)) : null;
        const total = list ? list.length : entries ? entries.length : 0;
        return card(
          e.name,
          "text-ink-300",
          <div className="space-y-1">
            {shownList
              ? shownList.map(recordRows)
              : shownEntries
                ? shownEntries.map(([k, v]) => (
                    <div key={k} className="flex gap-2 text-[11.5px] leading-snug">
                      <span className="text-ink-500 font-mono shrink-0 min-w-[7rem]">{k}</span>
                      <span className="text-ink-200 min-w-0 break-words" title={String(v)}>
                        {typeof v === "object" ? JSON.stringify(v) : String(v)}
                      </span>
                    </div>
                  ))
                : <div className="text-[11.5px] text-ink-200 break-words">{String(e.value)}</div>}
          </div>,
          Array.isArray(e.value) ? e.value.length : undefined,
          expandable && total > ROWS_PER_CARD ? (
            <button
              onClick={() => setOpenCorpora((o) => ({ ...o, [key]: !open }))}
              className="focusable font-mono text-[10px] text-ink-400 hover:text-ink-100 cursor-pointer"
            >
              {open ? "show fewer" : `show all ${total} fields (+${total - ROWS_PER_CARD} more)`}
            </button>
          ) : undefined,
        );
      })}
    </div>
  );
}

/* ------------------------------ HIBP settings ------------------------------ */

function SettingsPanel({ cfg, onSave }: { cfg: HIBPConfig; onSave: (c: HIBPConfig) => void }) {
  const [proxy, setProxy] = useState(cfg.proxyUrl);
  const [key, setKey] = useState(cfg.key);
  const [show, setShow] = useState(false);
  const { toast } = useStore();

  useEffect(() => { setProxy(cfg.proxyUrl); setKey(cfg.key); }, [cfg]);

  const keyValid = !key.trim() || isValidHibpKey(key);
  const proxyValid = /^https:\/\/[^\s]+$/i.test(proxy.trim());

  return (
    <Panel>
      <PanelTitle right={<Tag tone={cfg.key ? "green" : "dim"}>{cfg.key ? "key saved" : "no key"}</Tag>}>
        HIBP configuration
      </PanelTitle>
      <p className="text-[11.5px] text-ink-400 leading-relaxed mb-4">
        HIBP has no browser CORS and its key must not ship in the bundle, so requests go through your own proxy
        (<code className="font-mono text-ink-300">api/breach.ts</code> deployed next to <code className="font-mono text-ink-300">/api/oauth</code>).
        If your proxy holds the key as <code className="font-mono text-ink-300">HIBP_API_KEY</code>, leave the key field empty —
        the browser never needs it.
      </p>
      <div className="space-y-3">
        <label className="block">
          <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-ink-400">proxy url</span>
          <input value={proxy} onChange={(e) => setProxy(e.target.value)} spellCheck={false} autoComplete="off"
            className={cn(inputCls, "mt-1.5 font-mono", !proxyValid && "border-blood/60")} placeholder="https://your-backend.vercel.app/api/breach" />
        </label>
        <label className="block">
          <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-ink-400">HIBP api key — optional</span>
          <div className="flex gap-2 mt-1.5">
            <input value={key} onChange={(e) => setKey(e.target.value)} spellCheck={false} autoComplete="off"
              type={show ? "text" : "password"} placeholder="32-character hex subscription key"
              className={cn(inputCls, "flex-1 font-mono", !keyValid && "border-blood/60")} />
            <Btn kind="line" onClick={() => setShow((s) => !s)}>{show ? "hide" : "show"}</Btn>
          </div>
          {!keyValid && <span className="block mt-1 text-[10.5px] text-danger">HIBP keys are 32 hex characters</span>}
        </label>
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <Btn kind="solid" disabled={!keyValid || !proxyValid}
            onClick={() => {
              const next = { proxyUrl: proxy.trim(), key: key.trim() };
              saveHIBPConfig(next);
              onSave(loadHIBPConfig());
              toast("HIBP settings saved on this device", "ok");
            }}>
            Save
          </Btn>
          <Btn kind="line" onClick={() => { clearHIBPConfig(); onSave(loadHIBPConfig()); toast("HIBP settings cleared", "warn"); }}>
            Reset
          </Btn>
          <span className="text-[10.5px] text-ink-500 ml-auto">key stored in this browser&apos;s localStorage only</span>
        </div>
        <p className="text-[10.5px] leading-relaxed text-ink-500 border-t border-ink-750 pt-3">
          A key held in the browser can be reached by a compromised script or an XSS flaw. For shared or production
          deployments set <code className="font-mono">HIBP_API_KEY</code> on the proxy and leave this empty. Only
          point the proxy at a host you control.
        </p>
      </div>
    </Panel>
  );
}

/* ------------------------------ views ------------------------------ */

type Tab = "email" | "password" | "csint";

export function BreachView() {
  const { pushEvent, pushNotif, bumpSession, opts, toast, setOpts } = useStore();
  const enabled = opts.breach !== false;
  const krypEnabled = opts.kryptonite !== false;
  const [tab, setTab] = useState<Tab>("email");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [emailKrypBusy, setEmailKrypBusy] = useState(false);
  const emailKrypRunId = useRef(0);
  const [results, setResults] = useState<BreachResult[]>([]);
  const [cfg, setCfg] = useState<HIBPConfig>(() => loadHIBPConfig());
  const [krypProxy, setKrypProxy] = useState<string>(() => loadKryptoniteProxy());
  const [krypInput, setKrypInput] = useState(krypProxy);
  const [krypModule, setKrypModule] = useState<KryptoniteModule>("email");
  const [krypQ, setKrypQ] = useState("");
  const [krypBusy, setKrypBusy] = useState(false);
  const [krypResult, setKrypResult] = useState<BreachResult | null>(null);
  const [krypData, setKrypData] = useState<KryptoniteLookupResult | null>(null);
  const [krypUsage, setKrypUsage] = useState<KryptoniteUsage | undefined>();
  const [krypCreds, setKrypCreds] = useState(true);
  const [krypElapsed, setKrypElapsed] = useState(0);
  const krypMeta = KRYPTONITE_MODULES.find((m) => m.id === krypModule) ?? KRYPTONITE_MODULES[0];

  // A slow module legitimately takes over a minute. A frozen "Querying" badge
  // is indistinguishable from a hung tab, so count the seconds out loud and
  // say what the wait means — the operator should never have to guess whether
  // the browser gave up again.
  useEffect(() => {
    if (!krypBusy) return;
    const started = Date.now();
    setKrypElapsed(0);
    const t = setInterval(() => setKrypElapsed(Math.round((Date.now() - started) / 1000)), 1000);
    return () => clearInterval(t);
  }, [krypBusy]);

  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
  const prefix = useMemo(() => (password.length >= 2 ? passwordPrefix(password) : ""), [password]);

  const runEmail = async (target?: string) => {
    const q = (target ?? email).trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(q) || busy) return;
    const emailRunId = ++emailKrypRunId.current;
    setEmailKrypBusy(false);
    if (target) setEmail(target);
    setBusy(true);
    bumpSession();
    setResults([]);
    pushEvent("cmd", `breach check ${q}`);
    let xon: BreachResult;
    let hibp: BreachResult;
    try {
      [xon, hibp] = await Promise.all([xonEmailCheck(q), hibpBreachCheck(q, cfg)]);
    } catch (e) {
      // A thrown failure used to leave the panel empty with no explanation.
      const msg = e instanceof Error ? e.message : "breach lookup failed";
      setResults([{ source: "Have I Been Pwned", status: "err", rows: [{ k: "status", v: msg }], note: "Retry — HIBP rate-limits and fails transiently." }]);
      pushEvent("err", `breach ${q} → ${msg}`);
      toast(msg, "err");
      setBusy(false);
      return;
    }
    setResults([hibp, xon]);
    for (const r of [hibp, xon]) {
      pushEvent(r.status === "ok" ? "ok" : r.status === "warn" ? "warn" : "err", `${r.source} → ${r.status.toUpperCase()}`);
    }
    const exposed = hibp.status === "warn" || xon.status === "warn";
    if (exposed) {
      pushNotif("Breach exposure found", `${q} appears in at least one indexed breach corpus.`);
      toast("Exposure found — review the source cards", "warn");
    } else if (hibp.status === "warn" && xon.status === "err") {
      toast("Keyless source unreachable — HIBP answered", "info");
    } else if (hibp.status === "warn") {
      // status "warn" without exposure means the provider is not configured.
      toast("Checked the keyless corpus — HIBP is not configured", "info");
    } else {
      toast(`Clean across ${[hibp, xon].filter((r) => r.status === "ok").length} source(s)`, "ok");
    }
    setBusy(false);

    if (krypEnabled) {
      setKryptoniteCredentials(krypCreds);
      setEmailKrypBusy(true);
      void kryptoniteLookup(krypProxy, "email", q)
        .then((data) => {
          if (emailRunId !== emailKrypRunId.current) return;
          const result = asKryptoniteExposure(data);
          setResults((current) => [...current.filter((item) => item.source !== "Kryptonite"), result]);
          if (data.usage) setKrypUsage(data.usage);
        })
        .catch((error) => {
          if (emailRunId !== emailKrypRunId.current) return;
          const message = error instanceof Error ? error.message : "Kryptonite lookup failed";
          setResults((current) => [...current.filter((item) => item.source !== "Kryptonite"), {
            source: "Kryptonite", status: "err", rows: [{ k: "status", v: message }],
          }]);
        })
        .finally(() => {
          if (emailRunId === emailKrypRunId.current) setEmailKrypBusy(false);
        });
    } else {
      setEmailKrypBusy(false);
    }
  };

  const runKryptonite = async () => {
    const q = krypQ.trim();
    if (!q || krypBusy) return;
    setKrypBusy(true);
    bumpSession();
    pushEvent("cmd", `kryptonite ${krypModule} → ${q}`);
    setKryptoniteCredentials(krypCreds);
    const data = await kryptoniteLookup(krypProxy, krypModule, q);
    setKrypData(data);
    setKrypResult(data.result);
    setKrypUsage(data.usage);
    const st = data.result.status;
    pushEvent(st === "ok" ? "ok" : st === "warn" ? "warn" : "err", `kryptonite ${krypModule} → ${st.toUpperCase()}`);
    setKrypBusy(false);
  };

  const runPassword = async () => {
    if (password.length < 2 || busy) return;
    setBusy(true);
    bumpSession();
    setResults([]);
    pushEvent("cmd", `password exposure check · prefix ${prefix}`);
    const r = await passwordCheck(password);
    setResults([r]);
    pushEvent(r.status === "warn" ? "warn" : r.status === "ok" ? "ok" : "err", `pwned passwords → ${r.status.toUpperCase()}`);
    setBusy(false);
  };

  return (
    <div>
      <ViewHead
        title="Breach"
        sub="authorised exposure review · HIBP metadata · k-anonymous password check"
        right={
          <label className="flex items-center gap-2 cursor-pointer">
            <Tag tone={enabled ? "green" : "amber"}>{enabled ? "live" : "off"}</Tag>
            <input type="checkbox" checked={enabled} onChange={(e) => setOpts({ ...opts, breach: e.target.checked })}
              className="accent-[#cfc9b6] cursor-pointer" title="Enable or disable breach lookups" />
            <span className="text-[11px] text-ink-400">breach module</span>
          </label>
        }
      />

      {/* tabs */}
      <div className="inline-flex items-center rounded-lg border border-ink-600 bg-ink-900 p-0.5 gap-0.5 mb-5">
        {([["email", "Email exposure", <Database key="d" size={11} />], ["password", "Password check", <KeyRound key="k" size={11} />], ["csint", "CSINT", <Radar key="r" size={11} />]] as const).map(([v, label, icon]) => (
          <button key={v} onClick={() => { setTab(v as Tab); setResults([]); }}
            className={cn(
              "focusable rounded-md font-medium px-3 h-7 text-[12px] inline-flex items-center gap-1.5 transition-colors cursor-pointer",
              tab === v ? "bg-ink-700 text-ink-100" : "text-ink-400 hover:text-ink-200",
            )}>
            {icon}{label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_360px] gap-4 items-start">
        <div>
          {tab === "csint" ? (
            <>
              <div className="flex flex-wrap gap-1.5 mb-2">
                {KRYPTONITE_MODULES.map((m) => (
                  <button key={m.id} onClick={() => { setKrypModule(m.id); setKrypResult(null); setKrypData(null); }}
                    className={cn(
                      "focusable h-7 px-3 rounded-full border text-[11.5px] font-medium transition-colors cursor-pointer",
                      krypModule === m.id ? "border-ink-400 bg-ink-700 text-ink-100" : "border-ink-700 text-ink-400 hover:text-ink-200 hover:border-ink-500",
                    )}>
                    {m.label}
                  </button>
                ))}
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input value={krypQ} onChange={(e) => setKrypQ(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && runKryptonite()}
                  placeholder={krypMeta.placeholder} spellCheck={false} autoComplete="off"
                  className={cn(inputCls, "h-10 flex-1 font-mono")} />
                <Btn kind="solid" className="h-10 px-5" disabled={!krypQ.trim() || krypBusy || !krypEnabled} onClick={runKryptonite}>
                  {krypBusy ? <><RefreshCw size={13} className="animate-spin" /> Querying</> : <><Radar size={13} /> Query proxy</>}
                </Btn>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
                <label className="inline-flex items-center gap-2 cursor-pointer" title="Return the full rows, passwords included">
                  <input type="checkbox" checked={krypCreds} onChange={(e) => setKrypCreds(e.target.checked)}
                    className="accent-[#cfc9b6] cursor-pointer" />
                  <span className="font-mono text-[10px] text-ink-400">
                    include credentials <span className="text-ink-600">(passwords in returned rows)</span>
                  </span>
                </label>
                <span className="font-mono text-[10px] text-ink-600">·</span>
                <span className="font-mono text-[10px] text-ink-500">
                  key lives on the server · {KRYPTONITE_MODULES.length} modules
                </span>
              </div>
              {krypBusy && (
                <p className="mt-2 font-mono text-[10.5px] text-ink-400">
                  working · {krypElapsed}s elapsed
                  <span className="text-ink-600">
                    {krypElapsed < 30
                      ? " — email, username and social walk a graph of related corpora"
                      : krypElapsed < 290
                        ? " — still going. The proxy gives slow searches multiple bounded attempts before returning the provider’s final answer."
                        : " — reaching the browser’s wait limit; the provider may still be processing the search."}
                  </span>
                </p>
              )}
              {krypCreds && (
                <p className="mt-2 rounded border border-danger/30 bg-danger/10 px-2 py-1.5 font-mono text-[10px] text-danger">
                  Full rows will include plaintext passwords where the corpus has them. Handle as sensitive; nothing is written to history while this is on.
                </p>
              )}
              <div className="mt-6">
                {!krypResult ? (
                  <Empty icon={<Radar size={26} />} title={krypBusy ? `Querying Kryptonite… ${krypElapsed}s` : "No Kryptonite query yet"}
                    sub="email · username · social · discord · telegram · name · footprint · ip" />
                ) : (
                  <div className="space-y-3">
                    {krypResult.status === "err" && (
                      <div className="flex items-center gap-2">
                        <Btn kind="ghost" className="h-8 px-3" onClick={runKryptonite} disabled={krypBusy}>
                          <><RefreshCw size={12} /> Retry this lookup</>
                        </Btn>
                        <span className="font-mono text-[10px] text-ink-500">
                          slow modules walk a graph and can take over a minute
                        </span>
                      </div>
                    )}
                    {krypData && <CorporaCards data={krypData} onPivot={(addr) => { setTab("email"); void runEmail(addr); }} />}
                    {/* The legacy summary flattens only the first row, which
                        looked like the rest of the reported credentials were
                        missing. Detailed corpus cards above are authoritative. */}
                    {(!krypData || !krypData.groups?.length) && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <BreachCard r={krypResult} />
                      </div>
                    )}
                    {krypData?.groups?.length ? (
                      <p className="font-mono text-[10px] text-ink-500">
                        showing all {krypData.groups.reduce((n, g) => n + g.records.length, 0)} returned records across {krypData.groups.length} sources
                        {krypData.groups.some((g) => (g.count ?? g.records.length) > g.records.length)
                          ? ` · ${krypData.groups.reduce((n, g) => n + Math.max(0, (g.count ?? g.records.length) - g.records.length), 0)} reported rows were not returned by the API`
                          : ""}
                      </p>
                    ) : null}
                  </div>
                )}
              </div>
            </>
          ) : tab === "email" ? (
            <>
              <div className="flex flex-col sm:flex-row gap-2">
                <input value={email} onChange={(e) => setEmail(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && runEmail()}
                  placeholder="target@domain.tld" spellCheck={false} autoFocus
                  className={cn(inputCls, "h-10 flex-1 font-mono")} />
                <Btn kind="solid" className="h-10 px-5" disabled={!emailValid || busy || !enabled} onClick={runEmail}>
                  {busy ? <><RefreshCw size={13} className="animate-spin" /> Checking</> : <><Search size={13} /> Check exposure</>}
                </Btn>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                <span className="font-mono text-[9.5px] uppercase tracking-widest text-ink-600 mr-1">try</span>
                {["test@example.com", "account@adobe.com"].map((ex) => (
                  <button key={ex} onClick={() => setEmail(ex)}
                    className="focusable font-mono text-[10.5px] px-2 py-1 rounded-md border border-ink-750 text-ink-400 hover:text-ink-100 hover:border-ink-400 transition-colors cursor-pointer">
                    {ex}
                  </button>
                ))}
              </div>
              {krypEnabled && krypCreds && (
                <p className="mt-3 rounded border border-danger/30 bg-danger/10 px-2 py-1.5 font-mono text-[10px] text-danger">
                  Kryptonite may return plaintext credentials from matching stealer logs. Treat these results as sensitive.
                </p>
              )}
              {emailKrypBusy && (
                <p className="mt-3 font-mono text-[10.5px] text-ink-400">
                  <RefreshCw size={11} className="inline animate-spin mr-1.5" />Kryptonite credential search is running; slow provider searches can take several minutes.
                </p>
              )}
            </>
          ) : (
            <>
              <div className="flex flex-col sm:flex-row gap-2">
                <input value={password} onChange={(e) => setPassword(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && runPassword()}
                  placeholder="type a password — never sent, only its hash prefix" spellCheck={false}
                  autoComplete="off" type="password" autoFocus
                  className={cn(inputCls, "h-10 flex-1 font-mono")} />
                <Btn kind="solid" className="h-10 px-5" disabled={password.length < 2 || busy || !enabled} onClick={runPassword}>
                  {busy ? <><RefreshCw size={13} className="animate-spin" /> Checking</> : <><Skull size={13} /> Check password</>}
                </Btn>
              </div>
              {prefix && (
                <div className="mt-3 flex items-center gap-2 font-mono text-[10.5px] text-ink-500">
                  <span className="uppercase tracking-widest text-[9.5px]">hash prefix</span>
                  <code className="text-ink-300">{prefix}</code>
                  <CopyBtn text={prefix} />
                  <span className="ml-auto hidden sm:inline">SHA3 Keccak-512 truncated · only these 10 chars leave the device</span>
                </div>
              )}
            </>
          )}

          <div className="mt-6">
            {results.length === 0 ? (
              <Empty
                icon={tab === "email" ? <ShieldCheck size={26} /> : <KeyRound size={26} />}
                title={busy ? "Querying sources…" : tab === "email" ? "No check run yet" : "No password checked yet"}
                sub={tab === "email" ? "HIBP/XON provide breach metadata; Kryptonite can add matching stealer-log rows" : "k-anonymity: your password never leaves this device"}
              />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {results.map((r, i) => <BreachCard key={i} r={r} />)}
              </div>
            )}
          </div>
        </div>

        <div className="space-y-4">
          <Panel>
            <PanelTitle right={<Tag tone="dim">{krypUsage?.remaining !== undefined ? `${krypUsage.remaining} left` : "key · server"}</Tag>}>
              Kryptonite proxy
            </PanelTitle>
            <p className="text-[11.5px] text-ink-400 leading-relaxed mb-3">
              Queries go to <code className="font-mono text-ink-300">api/kryptonite.ts</code>, which holds the
              <code className="font-mono text-ink-300"> KRYP_API_KEY</code>. The licence key never reaches this browser or the bundle.
            </p>
            <label className="block">
              <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-ink-400">proxy url</span>
              <input value={krypInput} onChange={(e) => setKrypInput(e.target.value)} spellCheck={false} autoComplete="off"
                placeholder={DEFAULT_KRYPTONITE_PROXY}
                className={cn(inputCls, "mt-1.5 font-mono", !/^https:\/\//i.test(krypInput.trim()) && "border-blood/60")} />
            </label>
            <div className="flex items-center gap-2 mt-3">
              <Btn kind="line" disabled={!/^https:\/\//i.test(krypInput.trim())}
                onClick={() => { saveKryptoniteProxy(krypInput.trim()); setKrypProxy(loadKryptoniteProxy()); toast("Kryptonite proxy saved", "ok"); }}>
                Save
              </Btn>
              <Btn kind="line" onClick={() => { saveKryptoniteProxy(DEFAULT_KRYPTONITE_PROXY); setKrypInput(DEFAULT_KRYPTONITE_PROXY); setKrypProxy(DEFAULT_KRYPTONITE_PROXY); }}>
                Default
              </Btn>
              <button onClick={() => setOpts({ ...opts, kryptonite: !krypEnabled })}
                className="focusable ml-auto text-[11px] text-ink-400 hover:text-ink-200 cursor-pointer underline-offset-2 hover:underline">
                {krypEnabled ? "disable module" : "enable module"}
              </button>
            </div>
            {krypUsage && (
              <p className="mt-3 pt-3 border-t border-ink-750 font-mono text-[10px] text-ink-500">
                plan {krypUsage.plan ?? "—"} · used {krypUsage.used ?? "—"} · remaining {krypUsage.remaining ?? "—"} · {krypUsage.day ?? ""}
              </p>
            )}
          </Panel>
          <SettingsPanel cfg={cfg} onSave={setCfg} />
          <Panel>
            <PanelTitle>what this module does not do</PanelTitle>
            <ul className="space-y-1.5 text-[11.5px] text-ink-400 leading-relaxed">
              <li>· HIBP and XposedOrNot return breach metadata/names, not passwords</li>
              <li>· Kryptonite may return credential fields when a matching stealer-log row includes them</li>
              <li>· no password lookup by email — password checks use hash-prefix k-anonymity</li>
              <li>· no data dumps are stored or redistributed by this app</li>
              <li>· no automatic queries — each lookup starts with your click</li>
            </ul>
          </Panel>
        </div>
      </div>
    </div>
  );
}
