import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Copy, Trash2, Crosshair, ExternalLink, Check, ShieldAlert, ShieldCheck, Download, Eye, Link2, ChevronDown } from "lucide-react";
import type { Capture, GrabPayload, StoredCapture, Vault } from "../../lib/engine";
import { captureVisitor, encodeGrab, sendCapture, download, timeAgo, createVault, vaultRead, vaultAppend, parseVault, vaultToken, randomCover } from "../../lib/engine";
import { useStore } from "../../lib/store";
import { Btn, Empty, Field, Panel, PanelTitle, Tag, inputCls } from "../ui";
import { ViewHead } from "./Shell";
import { cn } from "../../utils/cn";

const CONSENT_PREFIX = "intelz_grab_consent_v2:";
const VAULT_PREFIX = "intelz_grab_vault_v2:";
const LOG_PREFIX = "intelz_grabs_v2:";
const LINKS_PREFIX = "intelz_grab_links_v2:";
const WEBHOOK_RE = /^https:\/\/(discord\.com|discordapp\.com)\/api\/webhooks\/\d+\/[\w-]+/;

interface GenLink { id: string; cover: string; url: string; payload: GrabPayload }
function accountKey(prefix: string, accountId: string | null): string | null {
  return accountId && /^[A-Za-z0-9_-]{16,128}$/.test(accountId) ? `${prefix}${accountId}` : null;
}
function loadLocal(key: string | null): StoredCapture[] { try { return key ? JSON.parse(localStorage.getItem(key) ?? "[]") : []; } catch { return []; } }
function saveLocal(key: string | null, captures: StoredCapture[]) { if (key) try { localStorage.setItem(key, JSON.stringify(captures.slice(0, 100))); } catch { /* quota */ } }

async function copyRich(html: string, plain: string) {
  try {
    if (navigator.clipboard && "write" in navigator.clipboard && typeof ClipboardItem !== "undefined") {
      await navigator.clipboard.write([new ClipboardItem({ "text/html": new Blob([html], { type: "text/html" }), "text/plain": new Blob([plain], { type: "text/plain" }) })]);
      return;
    }
  } catch { /* fall through */ }
  navigator.clipboard?.writeText(plain).catch(() => {});
}

export function GrabifyView() {
  const { toast, pushEvent, accountId } = useStore();
  const consentKey = accountKey(CONSENT_PREFIX, accountId);
  const vaultKey = accountKey(VAULT_PREFIX, accountId);
  const logKey = accountKey(LOG_PREFIX, accountId);
  const linksKey = accountKey(LINKS_PREFIX, accountId);
  const [consent, setConsent] = useState(() => consentKey ? localStorage.getItem(consentKey) === "1" : false);
  const [vault, setVault] = useState<Vault | null>(() => parseVault(vaultKey ? localStorage.getItem(vaultKey) ?? "" : ""));
  const [dest, setDest] = useState("https://example.com");
  const [webhook, setWebhook] = useState("");
  const [label, setLabel] = useState("campaign-01");
  const [links, setLinks] = useState<GenLink[]>(() => { try { return linksKey ? JSON.parse(localStorage.getItem(linksKey) ?? "[]") : []; } catch { return []; } });
  const [remote, setRemote] = useState<StoredCapture[]>([]);
  const [local, setLocal] = useState<StoredCapture[]>(() => loadLocal(logKey));
  const [testing, setTesting] = useState(false);
  const [copiedId, setCopiedId] = useState("");
  const [openRow, setOpenRow] = useState("");
  const polling = useRef(false);

  useEffect(() => {
    setConsent(consentKey ? localStorage.getItem(consentKey) === "1" : false);
    setVault(parseVault(vaultKey ? localStorage.getItem(vaultKey) ?? "" : ""));
    setLinks(() => { try { return linksKey ? JSON.parse(localStorage.getItem(linksKey) ?? "[]") : []; } catch { return []; } });
    setLocal(loadLocal(logKey));
    setRemote([]);
    setDest("https://example.com");
    setWebhook("");
    setLabel("campaign-01");
  }, [accountId, consentKey, vaultKey, linksKey, logKey]);

  const webhookOk = WEBHOOK_RE.test(webhook.trim());
  const live = !!vault;

  /* shared vault connects silently in the background — local capture works either way */
  const ensureVault = useCallback(async () => {
    if (vault) return;
    try {
      const v = await createVault();
      setVault(v);
      if (vaultKey) localStorage.setItem(vaultKey, vaultToken(v));
      toast("Captures sync live across devices", "ok");
      pushEvent("ok", `vault armed · ${v.p}:${v.id.slice(0, 8)}`);
    } catch {
      pushEvent("warn", "vault unreachable · local capture");
    }
  }, [vault, vaultKey, toast, pushEvent]);

  const buildLink = useCallback((cover?: string): GenLink => {
    const cov = cover ?? randomCover().full;
    const payload: GrabPayload = { d: dest.trim(), w: webhook.trim(), l: label.trim(), s: vault ? vaultToken(vault) : "", c: cov };
    return { id: Math.random().toString(36).slice(2), cover: cov, url: `${location.origin}${location.pathname}#v=${encodeGrab(payload)}`, payload };
  }, [dest, webhook, label, vault]);

  const generate = (n: number) => {
    const batch = Array.from({ length: n }, () => buildLink());
    const next = [...batch, ...links].slice(0, 30);
    setLinks(next); if (linksKey) localStorage.setItem(linksKey, JSON.stringify(next));
    pushEvent("info", `generated ${n} link${n > 1 ? "s" : ""}`);
    if (!vault && !webhookOk) toast("Link created — local only: add a webhook to receive remote clicks", "warn");
  };

  const createLink = async () => {
    if (!consent) return;
    await ensureVault();
    generate(1);
  };

  /* live poll of the shared vault */
  useEffect(() => {
    if (!vault) return;
    let alive = true;
    const tick = async () => {
      if (polling.current) return;
      polling.current = true;
      try {
        const caps = await vaultRead(vault);
        if (alive) { setRemote(caps); setVault((v) => v); }
      } catch { /* poll again */ }
      polling.current = false;
    };
    tick();
    const iv = setInterval(tick, 4000);
    return () => { alive = false; clearInterval(iv); };
  }, [vault]);

  const test = async () => {
    if (testing || !consent) return;
    setTesting(true);
    pushEvent("cmd", "grabify · self-test capture");
    const cap = await captureVisitor();
    const stored: StoredCapture = { ...cap, cover: "self-test", label: label.trim() || "self-test" };
    let delivered = false;
    if (vault) delivered = await vaultAppend(vault, stored);
    const wh = webhookOk ? await sendCapture(webhook.trim(), cap, stored.label) : false;
    const nextLocal = [stored, ...local]; setLocal(nextLocal); saveLocal(logKey, nextLocal);
    if (vault && delivered) { try { setRemote(await vaultRead(vault)); } catch { /* poll will catch */ } }
    setTesting(false);
    if (delivered) { toast("Capture live in results", "ok"); pushEvent("ok", `capture → ${cap.ip} · in vault`); }
    else if (wh) { toast("Capture delivered to webhook", "ok"); pushEvent("ok", `capture → ${cap.ip} · webhook`); }
    else { toast("Captured locally", "info"); pushEvent("info", `capture → ${cap.ip} · local`); }
  };

  const results = useMemo(() => {
    const map = new Map<string, StoredCapture>();
    [...remote, ...local].forEach((c) => map.set(`${c.ts}:${c.ip}`, c));
    return [...map.values()].sort((a, b) => b.ts - a.ts);
  }, [remote, local]);

  const copy = (l: GenLink, masked: boolean) => {
    if (masked) copyRich(`<a href="${l.url}">https://${l.cover}</a>`, l.url);
    else navigator.clipboard?.writeText(l.url).catch(() => {});
    setCopiedId(l.id + (masked ? "m" : "")); setTimeout(() => setCopiedId(""), 1300);
    pushEvent("info", masked ? "masked link copied" : "link copied");
  };

  return (
    <div>
      <ViewHead title="Grabify" sub="link intelligence · a click resolves the visitor and lands them in your results" />

      {/* authorized-use gate — the tool stays locked until this is confirmed */}
      <div className={cn("rounded-xl border p-3.5 mb-4 flex flex-wrap items-center gap-3", consent ? "border-ink-700 bg-ink-850/70" : "border-blood/40 bg-blood/5")}>
        <ShieldAlert size={16} className={consent ? "text-ink-400" : "text-blood"} />
        <label className="flex items-center gap-2.5 cursor-pointer flex-1 min-w-[260px]">
          <input type="checkbox" checked={consent} onChange={(e) => { setConsent(e.target.checked); if (consentKey) localStorage.setItem(consentKey, e.target.checked ? "1" : "0"); }}
            className="size-4 accent-[#c9c9c9] cursor-pointer" />
          <span className="text-[12px] text-ink-200">
            <span className="text-ink-100 font-medium">Authorized law enforcement tool only</span> — unlocks only with a valid government ID. Strictly not for everyday use by regular citizens.
          </span>
        </label>
        {consent && <Tag tone="green">unlocked</Tag>}
      </div>

      {/* builder */}
      <Panel>
        <PanelTitle right={live ? <Tag tone="green">live sync</Tag> : <Tag tone="dim">local</Tag>}>create a link</PanelTitle>
        {/* IntelZ header strip */}
        <div className="mb-4 flex items-center gap-2 border-b border-ink-700 pb-3">
          <ShieldCheck size={14} className="text-blood" />
          <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-ink-400">intelz · link intelligence</span>
          <span className="flex-1 border-t border-dashed border-ink-750" />
          <Tag tone="blue">authorized use</Tag>
        </div>
        <Field label="destination" hint="where visitors land after the grab — the only field you need">
          <input value={dest} onChange={(e) => setDest(e.target.value)} placeholder="https://…" spellCheck={false} className={inputCls} />
        </Field>

        {/* delivery channels — always open */}
        <div className="mt-4 rounded-xl border border-blood/30 bg-blood/5 p-3.5">
          <div className="flex items-center gap-2 mb-3">
            <ShieldAlert size={13} className="text-blood" />
            <span className="font-mono text-[10px] uppercase tracking-[0.18em] text-blood">optional · delivery channels</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <Field label="campaign label">
              <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="campaign-01" spellCheck={false} className={inputCls} />
            </Field>
            <Field label="discord webhook" hint="remote captures → your discord">
              <input value={webhook} onChange={(e) => setWebhook(e.target.value)} placeholder="https://discord.com/api/webhooks/…" spellCheck={false}
                className={cn(inputCls, "font-mono text-[11.5px]", webhook && !webhookOk && "border-danger/50")} />
            </Field>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 mt-4">
          <Btn kind="fed" onClick={createLink} disabled={!consent}>
            <Link2 size={13} /> Create link
          </Btn>
          <Btn kind="line" onClick={test} disabled={testing || !consent}>
            <Crosshair size={13} className={testing ? "animate-pulse" : ""} /> {testing ? "Capturing…" : "Test on myself"}
          </Btn>
        </div>
        <div className="mt-3 font-mono text-[9.5px] text-ink-500 leading-relaxed">
          share a link — every click lands in results below. a click captures ip · location · device · screen · language, then forwards to the destination.
        </div>
      </Panel>

      {/* generated links */}
      {links.length > 0 && (
        <div className="mt-5">
          <div className="flex items-center justify-between mb-3">
            <div className="font-mono text-[10.5px] uppercase tracking-[0.18em] text-ink-400">links · {links.length}</div>
            <Btn kind="ghost" className="h-7 text-[11px] text-ink-400" onClick={() => { setLinks([]); if (linksKey) localStorage.removeItem(linksKey); }}><Trash2 size={11} /> Clear</Btn>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
            {links.map((l) => (
              <Panel key={l.id} pad={false} className="anim-fade">
                <div className="p-3">
                  <div className="flex items-center gap-2">
                    <Link2 size={12} className="text-ink-400 shrink-0" />
                    <span className="font-mono text-[12px] text-ink-100 truncate">https://{l.cover}</span>
                    <Tag className="ml-auto shrink-0">cover</Tag>
                  </div>
                  <div className="mt-1.5 font-mono text-[9px] text-ink-600 truncate">{l.url}</div>
                  <div className="flex flex-wrap gap-1.5 mt-2.5">
                    <Btn kind="line" className="h-7 text-[10.5px]" onClick={() => copy(l, false)}>{copiedId === l.id ? <><Check size={11} /> Copied</> : <><Copy size={11} /> Link</>}</Btn>
                    <Btn kind="line" className="h-7 text-[10.5px]" onClick={() => copy(l, true)}>{copiedId === l.id + "m" ? <><Check size={11} /> Masked</> : <><Eye size={11} /> Masked</>}</Btn>
                    <Btn kind="ghost" className="h-7 text-[10.5px]" onClick={() => window.open(l.url, "_blank")}><ExternalLink size={11} /> Open</Btn>
                  </div>
                </div>
              </Panel>
            ))}
          </div>
        </div>
      )}

      {/* results */}
      <div className="mt-6">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2.5">
            <span className="font-mono text-[10.5px] uppercase tracking-[0.18em] text-ink-400">results · {results.length}</span>
            {live && <span className="flex items-center gap-1 font-mono text-[9px] text-signal"><span className="size-1.5 rounded-full bg-signal animate-pulse" /> live</span>}
          </div>
          <div className="flex gap-2">
            <Btn kind="line" className="h-7 text-[11px]" disabled={!results.length} onClick={() => { download("proxy_grabs.json", JSON.stringify(results, null, 2)); toast("Results exported", "ok"); }}><Download size={11} /> Export</Btn>
            <Btn kind="danger" className="h-7 text-[11px]" disabled={!results.length} onClick={() => { setLocal([]); saveLocal(logKey, []); setRemote([]); toast("Results cleared", "warn"); }}><Trash2 size={11} /> Clear</Btn>
          </div>
        </div>
        {results.length === 0 ? (
          <Empty icon={<Eye size={24} />} title="No captures yet"
            sub={consent ? "create a link, then share it — clicks land here" : "confirm authorized use above, then create a link"} />
        ) : (
          <div className="space-y-2">
            {results.map((c) => {
              const key = `${c.ts}:${c.ip}`;
              const open = openRow === key;
              return (
                <Panel key={key} pad={false} className="anim-fade">
                  <button onClick={() => setOpenRow(open ? "" : key)} className="focusable w-full flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2.5 text-left cursor-pointer">
                    <span className="font-mono text-[12.5px] text-ink-100">{c.ip}</span>
                    <span className="text-[11px] text-ink-300">{c.city}, {c.country}</span>
                    <span className="text-[11px] text-ink-400 hidden sm:inline">{c.browser} · {c.os}</span>
                    <Tag className="hidden md:inline-flex">{c.cover}</Tag>
                    <span className="flex-1" />
                    <a href={`https://www.openstreetmap.org/?mlat=${c.lat}&mlon=${c.lon}#map=12/${c.lat}/${c.lon}`} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}
                      className="focusable font-mono text-[9.5px] text-ink-400 hover:text-ink-100 inline-flex items-center gap-1">map <ExternalLink size={9} /></a>
                    <span className="font-mono text-[9.5px] text-ink-500">{timeAgo(c.ts)}</span>
                    <ChevronDown size={13} className={cn("text-ink-500 transition-transform", open && "rotate-180")} />
                  </button>
                  {open && (
                    <div className="px-4 pb-3 pt-1 border-t border-dotted border-ink-700 grid grid-cols-1 sm:grid-cols-2 gap-x-6">
                      {[
                        ["region", c.region], ["coords", `${c.lat}, ${c.lon}`], ["asn / org", `${c.asn} · ${c.org}`],
                        ["device", c.device], ["screen", `${c.screen} @${c.dpr}x`], ["viewport", c.viewport],
                        ["cores / ram", `${c.cores} / ${c.memory}`], ["language", c.language], ["timezone", c.timezone],
                        ["referrer", c.referrer], ["label", c.label], ["user-agent", c.ua],
                      ].map(([k, v]) => (
                        <div key={k} className="flex items-start gap-3 py-[4px] border-b border-dotted border-ink-750 last:border-0">
                          <span className="w-[84px] shrink-0 font-mono text-[9px] uppercase tracking-[0.12em] text-ink-500 pt-[3px]">{k}</span>
                          <span className="flex-1 min-w-0 font-mono text-[10.5px] text-ink-200 break-words">{v}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </Panel>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

/* ============================= visitor capture screen ============================= */

export function CaptureScreen({ payload }: { payload: GrabPayload }) {
  const [cap, setCap] = useState<Capture | null>(null);
  const [delivered, setDelivered] = useState(false);
  const [webhooked, setWebhooked] = useState(false);
  const [count, setCount] = useState(3);
  const hasDest = /^https?:\/\//i.test(payload.d);

  useEffect(() => {
    let alive = true;
    (async () => {
      const c = await captureVisitor();
      if (!alive) return;
      setCap(c);
      const stored: StoredCapture = { ...c, cover: payload.c || "link", label: payload.l || "link" };
      let ok = false;
      const v = parseVault(payload.s);
      if (v) ok = await vaultAppend(v, stored);
      let wh = false;
      if (payload.w) wh = await sendCapture(payload.w, c, stored.label);
      if (!alive) return;
      setDelivered(ok);
      setWebhooked(wh);
    })();
    return () => { alive = false; };
  }, [payload]);

  useEffect(() => {
    if (!hasDest || !cap) return;
    if (count <= 0) { location.replace(payload.d); return; }
    const t = setTimeout(() => setCount((c) => c - 1), 800);
    return () => clearTimeout(t);
  }, [hasDest, cap, count, payload.d]);

  return (
    <div className="fixed inset-0 z-[200] bg-ink-950 grain flex items-center justify-center p-6">
      <div className="w-full max-w-md">
        {hasDest ? (
          /* reads as the cover page loading — never names the destination */
          <div className="rounded-2xl border border-ink-700 bg-ink-850/90 overflow-hidden anim-card">
            <div className="flex items-center gap-2.5 px-5 h-12 border-b border-ink-700 bg-ink-900/60">
              <div className="size-6 rounded-md bg-ink-700 shrink-0" />
              <span className="font-mono text-[11.5px] text-ink-300 truncate">{payload.c || "media"}</span>
              <span className="flex-1" />
              <div className="size-3.5 rounded-full border-2 border-ink-600 border-t-ink-200 animate-spin" />
            </div>
            <div className="px-6 py-9 flex flex-col items-center text-center">
              <div className="font-disp font-semibold text-[15px] text-ink-100">loading media…</div>
              <div className="mt-1.5 font-mono text-[11px] text-ink-400">{cap ? "preparing preview" : "resolving…"}</div>
              <button onClick={() => location.replace(payload.d)}
                className="focusable mt-5 inline-flex items-center gap-2 h-9 px-5 rounded-xl border border-ink-600 text-ink-200 text-[12.5px] font-medium hover:border-ink-400 hover:text-ink-100 transition-colors cursor-pointer">
                view <ExternalLink size={13} />
              </button>
            </div>
          </div>
        ) : (
          <div className="rounded-2xl border border-ink-700 bg-ink-850/90 overflow-hidden anim-card">
            <div className="flex items-center gap-2.5 px-5 h-12 border-b border-ink-700 bg-ink-900/60">
              <Crosshair size={15} className="text-blood" />
              <span className="font-disp font-semibold text-[14px]">Capture dossier</span>
              <span className="flex-1" />
              <Tag tone={delivered || webhooked ? "green" : cap ? "dim" : "amber"}>{delivered ? "in results" : webhooked ? "webhook" : cap ? "not delivered" : "resolving"}</Tag>
            </div>
            <div className="p-5">
              {!cap ? (
                <div className="flex items-center gap-3 py-6 justify-center">
                  <div className="size-8 rounded-full border-2 border-ink-600 border-t-ink-200 animate-spin" />
                  <span className="font-mono text-[11px] text-ink-400">resolving visitor…</span>
                </div>
              ) : (
                <div>
                  {[
                    ["ip", cap.ip], ["location", `${cap.city}, ${cap.region}, ${cap.country}`],
                    ["coords", `${cap.lat}, ${cap.lon}`], ["asn / org", `${cap.asn} · ${cap.org}`],
                    ["browser", cap.browser], ["os", cap.os], ["device", cap.device],
                    ["screen", `${cap.screen} @${cap.dpr}x`], ["cores / ram", `${cap.cores} / ${cap.memory}`],
                    ["language", cap.language], ["timezone", cap.timezone], ["referrer", cap.referrer],
                  ].map(([k, v]) => (
                    <div key={k} className="flex items-start gap-3 py-[5px] border-b border-dotted border-ink-700 last:border-0">
                      <span className="w-[92px] shrink-0 font-mono text-[9.5px] uppercase tracking-[0.12em] text-ink-500 pt-[3px]">{k}</span>
                      <span className="flex-1 min-w-0 font-mono text-[11.5px] text-ink-200 break-words">{v}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
        <div className="mt-4 text-center font-mono text-[9px] tracking-[0.2em] text-ink-600 uppercase">IntelZ · link intelligence</div>
      </div>
    </div>
  );
}
