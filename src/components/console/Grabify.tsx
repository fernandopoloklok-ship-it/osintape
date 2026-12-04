import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Copy, Trash2, Crosshair, ExternalLink, Check, ShieldAlert, Download, Eye, Link2, Shuffle, Radio, ChevronDown, ChevronRight } from "lucide-react";
import type { Capture, GrabPayload, StoredCapture, Vault } from "../../lib/engine";
import { captureVisitor, encodeGrab, sendCapture, download, timeAgo, createVault, vaultRead, vaultAppend, parseVault, vaultToken, randomCover } from "../../lib/engine";
import { useStore } from "../../lib/store";
import { Btn, Empty, Field, Panel, PanelTitle, Tag, inputCls } from "../ui";
import { ViewHead } from "./Shell";
import { cn } from "../../utils/cn";

const CONSENT_KEY = "proxy_grab_consent";
const VAULT_KEY = "proxy_grab_vault";
const LOG_KEY = "proxy_grabs_v1";
const LINKS_KEY = "proxy_grab_links";
const MODE_KEY = "proxy_grab_mode";
const WEBHOOK_RE = /^https:\/\/(discord\.com|discordapp\.com)\/api\/webhooks\/\d+\/[\w-]+/;

interface GenLink { id: string; cover: string; url: string; payload: GrabPayload }
function loadLocal(): StoredCapture[] { try { return JSON.parse(localStorage.getItem(LOG_KEY) ?? "[]"); } catch { return []; } }
function saveLocal(l: StoredCapture[]) { try { localStorage.setItem(LOG_KEY, JSON.stringify(l.slice(0, 100))); } catch { /* quota */ } }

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
  const { toast, pushEvent } = useStore();
  const [consent, setConsent] = useState(() => localStorage.getItem(CONSENT_KEY) === "1");
  const [vault, setVault] = useState<Vault | null>(() => parseVault(localStorage.getItem(VAULT_KEY) ?? ""));
  const [mode, setMode] = useState<"off" | "local" | "live">(() => {
    const m = localStorage.getItem(MODE_KEY);
    const hasVault = !!parseVault(localStorage.getItem(VAULT_KEY) ?? "");
    if (m === "live") return hasVault ? "live" : "local";
    return m === "local" ? "local" : "off";
  });
  const [arming, setArming] = useState(false);
  const [vaultDead, setVaultDead] = useState(false);
  const [dest, setDest] = useState("https://example.com");
  const [webhook, setWebhook] = useState("");
  const [label, setLabel] = useState("campaign-01");
  const [links, setLinks] = useState<GenLink[]>(() => { try { return JSON.parse(localStorage.getItem(LINKS_KEY) ?? "[]"); } catch { return []; } });
  const [remote, setRemote] = useState<StoredCapture[]>([]);
  const [local, setLocal] = useState<StoredCapture[]>(loadLocal);
  const [testing, setTesting] = useState(false);
  const [sync, setSync] = useState<number | null>(null);
  const [copiedId, setCopiedId] = useState("");
  const [openRow, setOpenRow] = useState("");
  const polling = useRef(false);

  const webhookOk = WEBHOOK_RE.test(webhook.trim());

  /* try to upgrade to a shared cross-device vault; harmless if unreachable */
  const tryVault = useCallback(async () => {
    try {
      const v = await createVault();
      setVault(v); setVaultDead(false);
      localStorage.setItem(VAULT_KEY, vaultToken(v));
      setMode("live"); localStorage.setItem(MODE_KEY, "live");
      toast("Shared vault connected — captures sync live", "ok");
      pushEvent("ok", `vault armed · ${v.p}:${v.id.slice(0, 8)}`);
      return true;
    } catch {
      setVaultDead(true);
      toast("No shared vault reachable — running local mode", "warn");
      pushEvent("warn", "vault unreachable · local mode");
      return false;
    }
  }, [pushEvent, toast]);

  /* arming always succeeds: the campaign works locally first, vault is an upgrade */
  const arm = async () => {
    if (!consent || arming) return;
    setArming(true); setVaultDead(false);
    setMode("local"); localStorage.setItem(MODE_KEY, "local");
    toast("Campaign armed — link created below", "ok");
    pushEvent("info", "grabify · campaign armed (local)");
    await tryVault();
    setArming(false);
  };

  /* one click: arm on first use, then the link is right there */
  const [creating, setCreating] = useState(false);
  const createLink = async () => {
    if (!consent || creating) return;
    if (!armed) {
      setCreating(true);
      await arm();
      setCreating(false);
    }
    generate(1);
  };

  const disarm = () => {
    setVault(null); setMode("off"); setVaultDead(false); setRemote([]); setLinks([]);
    localStorage.removeItem(VAULT_KEY); localStorage.removeItem(LINKS_KEY); localStorage.removeItem(MODE_KEY);
    toast("Campaign disarmed", "warn");
  };

  const buildLink = useCallback((cover?: string): GenLink => {
    const cov = cover ?? randomCover().full;
    const payload: GrabPayload = { d: dest.trim(), w: webhook.trim(), l: label.trim(), s: vault ? vaultToken(vault) : "", c: cov };
    return { id: Math.random().toString(36).slice(2), cover: cov, url: `${location.origin}${location.pathname}#v=${encodeGrab(payload)}`, payload };
  }, [dest, webhook, label, vault]);

  const generate = (n: number) => {
    const batch = Array.from({ length: n }, () => buildLink());
    const next = [...batch, ...links].slice(0, 30);
    setLinks(next); localStorage.setItem(LINKS_KEY, JSON.stringify(next));
    pushEvent("info", `generated ${n} decoy link${n > 1 ? "s" : ""}`);
    if (!vault && !webhookOk) {
      toast("Link created — local only: connect vault or add a webhook so remote clicks reach you", "warn");
      pushEvent("warn", "link has no delivery channel · remote clicks invisible");
    }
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
        if (alive) { setRemote(caps); setSync(Date.now()); setVaultDead(false); }
      } catch { if (alive) setVaultDead(true); }
      polling.current = false;
    };
    tick();
    const iv = setInterval(tick, 4000);
    return () => { alive = false; clearInterval(iv); };
  }, [vault]);

  const test = async () => {
    if (testing) return;
    setTesting(true);
    pushEvent("cmd", "grabify · self-test capture");
    const cap = await captureVisitor();
    const stored: StoredCapture = { ...cap, cover: "self-test", label: label.trim() || "self-test" };
    let delivered = false;
    if (vault) delivered = await vaultAppend(vault, stored);
    const wh = webhookOk ? await sendCapture(webhook.trim(), cap, stored.label) : false;
    const nextLocal = [stored, ...local]; setLocal(nextLocal); saveLocal(nextLocal);
    if (vault && delivered) { try { setRemote(await vaultRead(vault)); setSync(Date.now()); } catch { /* poll will catch */ } }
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

  const armed = mode !== "off";
  const live = mode === "live" && !!vault;

  return (
    <div>
      <ViewHead title="Grabify" sub="link intelligence · a click resolves the visitor and lands them in your results" />

      {/* ethical gate */}
      <div className={cn("rounded-xl border p-3.5 mb-4 flex flex-wrap items-center gap-3", consent ? "border-ink-700 bg-ink-850/70" : "border-amberish/30 bg-amberish/5")}>
        <ShieldAlert size={16} className={consent ? "text-ink-400" : "text-amberish"} />
        <label className="flex items-center gap-2.5 cursor-pointer flex-1 min-w-[240px]">
          <input type="checkbox" checked={consent} onChange={(e) => { setConsent(e.target.checked); localStorage.setItem(CONSENT_KEY, e.target.checked ? "1" : "0"); }}
            className="size-4 accent-[#cfc9b6] cursor-pointer" />
          <span className="text-[12px] text-ink-200">I will only deploy these links against <span className="text-ink-100 font-medium">consenting or authorized targets</span> — security testing, research, or my own links. Ethical use only.</span>
        </label>
        {armed && <Tag tone="green"><Radio size={9} /> live</Tag>}
      </div>

      <div>
        {/* builder */}
        <Panel>
          <PanelTitle right={live ? <Tag tone="green">armed</Tag> : armed ? <Tag tone="amber">local</Tag> : <Tag tone="dim">unarmed</Tag>}>create a link</PanelTitle>
          {/* the whole flow, in order — nothing else to figure out */}
          <div className="mb-3.5 flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-[10px] uppercase tracking-[0.14em] text-ink-500">
            {["1 · consent", "2 · arm", "3 · generate", "4 · share"].map((s, i) => (
              <span key={s} className="flex items-center gap-2">
                {i > 0 && <span className="text-ink-700">→</span>}
                <span className={armed || i === 0 ? "text-ink-300" : ""}>{s}</span>
              </span>
            ))}
          </div>
          <Field label="destination" hint="where visitors land after the grab — this is the only field you need">
            <input value={dest} onChange={(e) => setDest(e.target.value)} placeholder="https://…" spellCheck={false} className={inputCls} />
          </Field>

          <details className="mt-3 group">
            <summary className="focusable cursor-pointer list-none inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-ink-500 hover:text-ink-300">
              <ChevronRight size={11} className="transition-transform group-open:rotate-90" /> advanced — label & webhook
            </summary>
            <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label="campaign label">
                <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="campaign-01" spellCheck={false} className={inputCls} />
              </Field>
              <Field label="discord webhook" hint="optional · extra delivery channel">
                <input value={webhook} onChange={(e) => setWebhook(e.target.value)} placeholder="https://discord.com/api/webhooks/…" spellCheck={false}
                  className={cn(inputCls, "font-mono text-[11.5px]", webhook && !webhookOk && "border-danger/50")} />
              </Field>
            </div>
          </details>

          <div className="flex flex-wrap gap-2 mt-4">
            <Btn kind="solid" onClick={createLink} disabled={!consent || creating}>
              <Link2 size={13} /> {creating ? "Arming…" : "Create link"}
            </Btn>
            {armed && (
              <Btn kind="line" onClick={() => generate(5)}><Shuffle size={13} /> Batch of 5</Btn>
            )}
            {armed && !live && (
              <Btn kind="line" onClick={async () => { setArming(true); await tryVault(); setArming(false); }} disabled={arming}>
                <Radio size={13} className={arming ? "animate-pulse" : ""} /> {arming ? "Connecting…" : "Connect vault"}
              </Btn>
            )}
            {armed && <Btn kind="ghost" onClick={disarm} className="text-ink-400">Disarm</Btn>}
            <Btn kind="line" onClick={test} disabled={testing || !consent}>
              <Crosshair size={13} className={testing ? "animate-pulse" : ""} /> {testing ? "Capturing…" : "Test on myself"}
            </Btn>
          </div>
          <div className="mt-3 font-mono text-[9.5px] text-ink-500 leading-relaxed">
            tip — arm once, generate as many links as you want, share them: every click lands in results below. use <b className="text-ink-300 font-medium">Test on myself</b> to see it instantly.
          </div>
          {live && (
            <div className="mt-3 font-mono text-[9.5px] text-ink-500 flex items-center gap-2">
              <span className="size-1.5 rounded-full bg-signal" />
              vault {vault!.p}:{vault!.id.slice(0, 10)} · polling every 4s{sync ? ` · synced ${timeAgo(sync)}` : ""}
            </div>
          )}
          {armed && !live && (
            <div className="mt-3 font-mono text-[9.5px] text-amberish leading-relaxed">
              local mode — clicks capture on this device{webhookOk ? " and deliver via webhook" : ""}{vaultDead ? " · shared vault unreachable — retry with connect vault" : ""}. add a discord webhook to receive cross-device captures.
            </div>
          )}
          <details className="mt-4 group">
            <summary className="focusable cursor-pointer list-none inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.14em] text-ink-500 hover:text-ink-300">
              <ChevronRight size={11} className="transition-transform group-open:rotate-90" /> what a click captures
            </summary>
            <div className="mt-3 space-y-1.5">
              {["IP address", "city · region · country", "coordinates", "ASN / organization", "browser · OS · device", "screen · viewport · DPR", "cores · memory · language", "timezone · referrer", "full user-agent"].map((f) => (
                <div key={f} className="flex items-center gap-2 font-mono text-[10.5px] text-ink-300">
                  <span className="size-1 bg-ink-400 shrink-0" />{f}
                </div>
              ))}
            </div>
            <div className="mt-3 font-mono text-[9.5px] text-ink-500 leading-relaxed">
              each link wears an innocuous cover domain. the click resolves the visitor, writes to your vault, and continues to the destination.
            </div>
          </details>
        </Panel>
      </div>

      {/* generated decoy links */}
      {links.length > 0 && (
        <div className="mt-5">
          <div className="flex items-center justify-between mb-3">
            <div className="font-mono text-[10.5px] uppercase tracking-[0.18em] text-ink-400">decoy links · {links.length}</div>
            <Btn kind="ghost" className="h-7 text-[11px] text-ink-400" onClick={() => { setLinks([]); localStorage.removeItem(LINKS_KEY); }}><Trash2 size={11} /> Clear</Btn>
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

      {/* live results */}
      <div className="mt-6">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2.5">
            <span className="font-mono text-[10.5px] uppercase tracking-[0.18em] text-ink-400">results · {results.length}</span>
            {live && <span className="flex items-center gap-1 font-mono text-[9px] text-signal"><span className="size-1.5 rounded-full bg-signal animate-pulse" /> live</span>}
          </div>
          <div className="flex gap-2">
            <Btn kind="line" className="h-7 text-[11px]" disabled={!results.length} onClick={() => { download("proxy_grabs.json", JSON.stringify(results, null, 2)); toast("Results exported", "ok"); }}><Download size={11} /> Export</Btn>
            <Btn kind="danger" className="h-7 text-[11px]" disabled={!results.length} onClick={() => { setLocal([]); saveLocal([]); setRemote([]); toast("Results cleared", "warn"); }}><Trash2 size={11} /> Clear</Btn>
          </div>
        </div>
        {results.length === 0 ? (
          <Empty icon={<Eye size={24} />} title="No captures yet"
            sub={live ? "share a decoy link — clicks land here live" : armed ? "share a decoy link — same-device clicks land here" : "arm a campaign, then share a link or run a self-test"} />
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
      try { const log = loadLocal(); log.unshift(stored); saveLocal(log); } catch { /* quota */ }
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
              <Tag tone={delivered || webhooked ? "green" : cap ? "dim" : "amber"}>{delivered ? "in results" : webhooked ? "webhook" : cap ? "local" : "resolving"}</Tag>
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
        <div className="mt-4 text-center font-mono text-[9px] tracking-[0.2em] text-ink-600 uppercase">auth.spy · link intelligence</div>
      </div>
    </div>
  );
}