import { useEffect, useMemo, useState } from "react";
import { Database, ExternalLink, KeyRound, Radar, RefreshCw, Search, ShieldAlert, ShieldCheck, Skull } from "lucide-react";
import type { BreachResult, HIBPConfig } from "../../lib/breach";
import type { KryptoniteModule, KryptoniteUsage } from "../../lib/kryptonite";
import {
  DEFAULT_KRYPTONITE_PROXY, KRYPTONITE_MODULES, kryptoniteLookup,
  loadKryptoniteProxy, saveKryptoniteProxy,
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

type Tab = "email" | "password" | "kryptonite";

export function BreachView() {
  const { pushEvent, pushNotif, bumpSession, opts, toast, setOpts } = useStore();
  const enabled = opts.breach !== false;
  const krypEnabled = opts.kryptonite !== false;
  const [tab, setTab] = useState<Tab>("email");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<BreachResult[]>([]);
  const [cfg, setCfg] = useState<HIBPConfig>(() => loadHIBPConfig());
  const [krypProxy, setKrypProxy] = useState<string>(() => loadKryptoniteProxy());
  const [krypInput, setKrypInput] = useState(krypProxy);
  const [krypModule, setKrypModule] = useState<KryptoniteModule>("email");
  const [krypQ, setKrypQ] = useState("");
  const [krypBusy, setKrypBusy] = useState(false);
  const [krypResult, setKrypResult] = useState<BreachResult | null>(null);
  const [krypUsage, setKrypUsage] = useState<KryptoniteUsage | undefined>();
  const krypMeta = KRYPTONITE_MODULES.find((m) => m.id === krypModule) ?? KRYPTONITE_MODULES[0];

  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim());
  const prefix = useMemo(() => (password.length >= 2 ? passwordPrefix(password) : ""), [password]);

  const runEmail = async () => {
    const q = email.trim().toLowerCase();
    if (!emailValid || busy) return;
    setBusy(true);
    bumpSession();
    setResults([]);
    pushEvent("cmd", `breach check ${q}`);
    const [xon, hibp] = await Promise.all([xonEmailCheck(q), hibpBreachCheck(q, cfg)]);
    setResults([hibp, xon]);
    for (const r of [hibp, xon]) {
      pushEvent(r.status === "ok" ? "ok" : r.status === "warn" ? "warn" : "err", `${r.source} → ${r.status.toUpperCase()}`);
    }
    const exposed = hibp.status === "warn" || xon.status === "warn";
    if (exposed) {
      pushNotif("Breach exposure found", `${q} appears in at least one indexed breach corpus.`);
      toast("Exposure found — review the source cards", "warn");
    } else if (hibp.status === "err" && xon.status === "ok") {
      toast("HIBP unavailable — keyless source returned clean", "info");
    } else {
      toast("No exposure returned by the enabled sources", "ok");
    }
    setBusy(false);
  };

  const runKryptonite = async () => {
    const q = krypQ.trim();
    if (!q || krypBusy) return;
    setKrypBusy(true);
    bumpSession();
    pushEvent("cmd", `kryptonite ${krypModule} → ${q}`);
    const { result, usage } = await kryptoniteLookup(krypProxy, krypModule, q);
    setKrypResult(result);
    setKrypUsage(usage);
    pushEvent(result.status === "ok" ? "ok" : result.status === "warn" ? "warn" : "err", `kryptonite ${krypModule} → ${result.status.toUpperCase()}`);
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
        {([["email", "Email exposure", <Database key="d" size={11} />], ["password", "Password check", <KeyRound key="k" size={11} />], ["kryptonite", "Kryptonite", <Radar key="r" size={11} />]] as const).map(([v, label, icon]) => (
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
          {tab === "kryptonite" ? (
            <>
              <div className="flex flex-wrap gap-1.5 mb-2">
                {KRYPTONITE_MODULES.map((m) => (
                  <button key={m.id} onClick={() => { setKrypModule(m.id); setKrypResult(null); }}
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
              <p className="mt-3 font-mono text-[10px] text-ink-500">
                key lives on the server · credential modules refused · only {KRYPTONITE_MODULES.length} metadata modules reachable
              </p>
              <div className="mt-6">
                {!krypResult ? (
                  <Empty icon={<Radar size={26} />} title={krypBusy ? "Querying Kryptonite…" : "No Kryptonite query yet"}
                    sub="email · username · name · footprint · telegram" />
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <BreachCard r={krypResult} />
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
                sub={tab === "email" ? "metadata only — no passwords, cookies or stealer logs" : "k-anonymity: your password never leaves this device"}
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
              <li>· no credential, cookie, token or stealer-log retrieval</li>
              <li>· no password lookup by email — hash-prefix checks only, one way</li>
              <li>· no data dumps stored or redistributed</li>
              <li>· no automatic lookups — every query is a deliberate click</li>
            </ul>
          </Panel>
        </div>
      </div>
    </div>
  );
}
