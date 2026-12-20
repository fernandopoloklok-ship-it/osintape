import { useCallback, useState } from "react";
import { Activity, Download, Plus, RefreshCw, Server, Trash2, Zap } from "lucide-react";
import {
  CUSTOM_RELAYS_KEY, loadCustomRelays, probeRelay, relayPool, relayedText,
  type CustomRelay,
} from "../../lib/engine";
import { useStore } from "../../lib/store";
import { Btn, CopyBtn, Empty, Field, Panel, PanelTitle, Tag, inputCls } from "../ui";
import { ViewHead } from "./Shell";
import { cn } from "../../utils/cn";

interface ProbeState { status: "testing" | "live" | "dead"; ms?: number; ip?: string }

/* Public proxy list scrapers — fetched through the app's own relay race, so
   they work even where the list hosts are CORS-blocked. */
const PROXY_LIST_SOURCES = [
  { id: "proxyscrape", name: "ProxyScrape", kind: "txt" as const, url: "https://api.proxyscrape.com/v2/?request=displayproxies&protocol=http&timeout=4000&country=all&ssl=all&anonymity=all" },
  { id: "speedx", name: "TheSpeedX", kind: "txt" as const, url: "https://raw.githubusercontent.com/TheSpeedX/PROXY-List/master/http.txt" },
  { id: "geonode", name: "Geonode", kind: "json" as const, url: "https://proxylist.geonode.com/api/proxy-list?limit=100&page=1&sort_by=lastChecked&sort_type=desc" },
];

function parseList(kind: "txt" | "json", body: string): string[] {
  const out: string[] = [];
  if (kind === "json") {
    try {
      const j = JSON.parse(body);
      for (const row of Array.isArray(j?.data) ? j.data : []) {
        const host = row?.ip ?? row?.host;
        const port = row?.port;
        if (host && port) out.push(`${host}:${port}`);
      }
    } catch { /* fall through to line parse */ }
  }
  if (!out.length) {
    for (const line of body.split(/\r?\n/)) {
      const m = line.trim().match(/^(\d{1,3}(?:\.\d{1,3}){3}:\d{2,5})$/);
      if (m) out.push(m[1]);
    }
  }
  return [...new Set(out)];
}

export function ProxyView() {
  const { toast, pushEvent } = useStore();
  const [customs, setCustoms] = useState<CustomRelay[]>(() => loadCustomRelays());
  const [probes, setProbes] = useState<Record<string, ProbeState>>({});
  const [egress, setEgress] = useState<string>("—");
  const [name, setName] = useState("");
  const [template, setTemplate] = useState("");
  const [lists, setLists] = useState<Record<string, { status: "idle" | "fetching" | "ok" | "failed"; proxies: string[]; at?: number }>>(
    () => Object.fromEntries(PROXY_LIST_SOURCES.map((s) => [s.id, { status: "idle" as const, proxies: [] }])),
  );
  const [filter, setFilter] = useState("");

  const pool = relayPool();

  const probeOne = useCallback(async (entry: ReturnType<typeof relayPool>[number]) => {
    setProbes((p) => ({ ...p, [entry.name]: { status: "testing" } }));
    const r = await probeRelay(entry.wrap);
    setProbes((p) => ({
      ...p,
      [entry.name]: r ? { status: "live", ms: r.ms, ip: r.ip } : { status: "dead" },
    }));
    return r;
  }, []);

  const probeAll = async () => {
    pushEvent("info", `probing ${pool.length} relay routes`);
    const results = await Promise.all(pool.map((e) => probeOne(e)));
    const live = results.filter(Boolean).length;
    pushEvent(live ? "ok" : "err", `${live}/${pool.length} relay routes live`);
    toast(`${live}/${pool.length} routes live`, live ? "ok" : "err");
    const first = results.find((r): r is NonNullable<typeof r> => !!r && r.ms > 0);
    if (first) setEgress(first.ip);
  };

  const directEgress = async () => {
    try {
      const ip = await fetch("https://api.ipify.org?format=json").then((r) => r.json()).then((j) => j.ip);
      setEgress(String(ip ?? "—"));
      pushEvent("ok", `direct egress → ${ip}`);
    } catch {
      pushEvent("warn", "direct egress probe refused");
      toast("Egress probe refused", "err");
    }
  };

  const addRelay = () => {
    const t = template.trim();
    if (!name.trim() || !t.includes("{url}")) {
      toast("Template must contain {url} where the target goes", "warn");
      return;
    }
    const next = [...customs, { name: name.trim(), url: t }].slice(0, 12);
    try { localStorage.setItem(CUSTOM_RELAYS_KEY, JSON.stringify(next)); } catch { /* private mode */ }
    setCustoms(next);
    setName(""); setTemplate("");
    pushEvent("ok", `custom relay added → ${next[next.length - 1].name}`);
    toast("Custom relay saved — it now races first on every scrape", "ok");
  };

  const removeRelay = (n: string) => {
    const next = customs.filter((c) => c.name !== n);
    try { localStorage.setItem(CUSTOM_RELAYS_KEY, JSON.stringify(next)); } catch { /* private mode */ }
    setCustoms(next);
    pushEvent("warn", `custom relay removed → ${n}`);
  };

  const fetchList = async (id: string) => {
    const src = PROXY_LIST_SOURCES.find((s) => s.id === id)!;
    setLists((l) => ({ ...l, [id]: { ...l[id], status: "fetching" } }));
    pushEvent("info", `proxy list → ${src.name}`);
    try {
      const body = await relayedText(src.url, 9000, (t) => t.length > 0);
      const proxies = parseList(src.kind, body);
      setLists((l) => ({ ...l, [id]: { status: proxies.length ? "ok" : "failed", proxies, at: Date.now() } }));
      pushEvent(proxies.length ? "ok" : "warn", `${src.name} → ${proxies.length} proxies`);
    } catch {
      setLists((l) => ({ ...l, [id]: { status: "failed", proxies: [] } }));
      pushEvent("err", `${src.name} refused`);
    }
  };

  const fetchAll = async () => { for (const s of PROXY_LIST_SOURCES) await fetchList(s.id); };

  const allProxies = [...new Set(PROXY_LIST_SOURCES.flatMap((s) => lists[s.id]?.proxies ?? []))];
  const shown = filter.trim()
    ? allProxies.filter((p) => p.includes(filter.trim()))
    : allProxies;

  const download = () => {
    const blob = new Blob([allProxies.join("\n") + "\n"], { type: "text/plain" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "infosight-proxies.txt";
    a.click();
    URL.revokeObjectURL(a.href);
    pushEvent("ok", `exported ${allProxies.length} proxies`);
  };

  return (
    <div>
      <ViewHead
        title="Proxy"
        sub="relay pool health · operator egress routes · fresh public lists"
        right={
          <div className="flex items-center gap-2">
            <Btn kind="line" onClick={() => void directEgress()}><Activity size={13} /> Egress IP</Btn>
            <Btn kind="solid" onClick={() => void probeAll()}><Zap size={13} /> Test pool</Btn>
          </div>
        }
      />

      <Panel className="mb-4">
        <PanelTitle right={<span className="font-mono text-[10.5px] text-ink-500">egress {egress}</span>}>relay pool</PanelTitle>
        <div className="space-y-1.5">
          {pool.map((entry) => {
            const p = probes[entry.name];
            return (
              <div key={entry.name} className="flex items-center gap-3 rounded-lg border border-ink-750 bg-ink-900 px-3 py-2">
                <Server size={13} className="shrink-0 text-ink-500" />
                <span className="min-w-0 flex-1 truncate text-[12.5px] text-ink-200">{entry.name}</span>
                <Tag tone={entry.custom ? "viol" : "dim"}>{entry.custom ? "custom" : "builtin"}</Tag>
                {p?.status === "testing" && <Tag tone="amber">testing…</Tag>}
                {p?.status === "live" && <Tag tone="green">{p.ms} ms · {p.ip}</Tag>}
                {p?.status === "dead" && <Tag tone="red">dead</Tag>}
                {!p && <span className="font-mono text-[10px] text-ink-600">unprobed</span>}
                <Btn kind="ghost" onClick={() => void probeOne(entry)} title="Probe this route">Probe</Btn>
                {entry.custom && (
                  <button
                    type="button"
                    title="Remove relay"
                    onClick={() => removeRelay(entry.name)}
                    className="focusable rounded-md p-1.5 text-ink-500 hover:text-blood transition-colors cursor-pointer"
                  >
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        <div className="mt-4 grid gap-2 sm:grid-cols-[160px_1fr_auto] sm:items-end">
          <Field label="name">
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="my proxy" className={inputCls} />
          </Field>
          <Field label="url template" hint="{url} is replaced with the encoded target">
            <input
              value={template}
              onChange={(e) => setTemplate(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && addRelay()}
              placeholder="http://user:pass@host:port/?url={url}"
              spellCheck={false}
              className={cn(inputCls, "font-mono")}
            />
          </Field>
          <Btn kind="line" className="h-9" onClick={addRelay}><Plus size={13} /> Add route</Btn>
        </div>
        <p className="mt-3 text-[11px] leading-relaxed text-ink-500">
          Custom routes race ahead of the built-in pool on every public-source scrape. Module API egress stays on the pinned
          security-reviewed route — custom proxies never reach license or module traffic.
        </p>
      </Panel>

      <Panel>
        <PanelTitle
          right={
            <div className="flex items-center gap-2">
              <Tag tone={allProxies.length ? "green" : "dim"}>{allProxies.length} proxies</Tag>
              <Btn kind="ghost" onClick={() => void fetchAll()}><RefreshCw size={12} /> Fetch fresh</Btn>
            </div>
          }
        >
          public lists
        </PanelTitle>

        <div className="mb-3 flex flex-wrap items-center gap-2">
          {PROXY_LIST_SOURCES.map((s) => {
            const st = lists[s.id];
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => void fetchList(s.id)}
                className="focusable rounded-lg border border-ink-700 bg-ink-900 px-2.5 py-1.5 text-[11px] text-ink-300 hover:border-ink-600 hover:text-ink-100 transition-colors cursor-pointer"
              >
                {s.name} ·{" "}
                <span className={cn("font-mono", st?.status === "ok" ? "text-signal" : st?.status === "failed" ? "text-blood" : st?.status === "fetching" ? "text-amberish" : "text-ink-600")}>
                  {st?.status === "idle" ? "fetch" : st?.status === "fetching" ? "…" : st?.status === "ok" ? `${st.proxies.length}` : "failed"}
                </span>
              </button>
            );
          })}
          {allProxies.length > 0 && (
            <>
              <input
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                placeholder="filter host…"
                className={cn(inputCls, "h-7 w-36 font-mono text-[11px]")}
              />
              <CopyBtn text={shown.join("\n")} />
              <Btn kind="ghost" onClick={download}><Download size={12} /> .txt</Btn>
            </>
          )}
        </div>

        {allProxies.length === 0 ? (
          <Empty
            icon={<Zap size={26} />}
            title="No proxies yet"
            sub="fetch fresh lists from the public sources above — exports are host:port lines for your own tooling"
          />
        ) : (
          <>
            <div className="grid max-h-[260px] grid-cols-2 gap-x-4 gap-y-1 overflow-y-auto pr-1 sm:grid-cols-3 lg:grid-cols-4">
              {shown.slice(0, 400).map((p) => (
                <span key={p} className="truncate rounded px-1.5 py-0.5 font-mono text-[11px] text-ink-300 hover:bg-ink-800">{p}</span>
              ))}
            </div>
            <p className="mt-3 text-[11px] leading-relaxed text-ink-500">
              Browsers can't dial raw sockets, so list entries are exported for use in your tooling rather than tested from
              here. The relay pool above is what this app itself routes through.
            </p>
          </>
        )}
      </Panel>
    </div>
  );
}
