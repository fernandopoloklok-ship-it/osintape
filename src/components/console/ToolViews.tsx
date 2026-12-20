import { useMemo, useState } from "react";
import { Crosshair, Locate, MapPin, Network as NetIcon, Search, Split, UserSearch, ArrowLeftRight, Bitcoin, ExternalLink, ChevronRight, FileImage } from "lucide-react";
import exifr from "exifr";
import { OUI, PORTS, calcSubnet, levenshtein, usernamePermutations } from "../../lib/engine";
import { useStore } from "../../lib/store";
import { Btn, CopyBtn, Empty, Field, KV, Panel, PanelTitle, Seg, Tag, inputCls } from "../ui";
import { ViewHead } from "./Shell";
import Runner from "./Runner";
import { cn } from "../../utils/cn";

/* ============================= GEOLOCATION ============================= */

function DarkMap({ lat, lon }: { lat: number; lon: number }) {
  const bbox = `${lon - 0.05}%2C${lat - 0.025}%2C${lon + 0.05}%2C${lat + 0.025}`;
  return (
    <div className="rounded-xl overflow-hidden border border-ink-700 bg-ink-900">
      <iframe
        title="map"
        src={`https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik&marker=${lat}%2C${lon}`}
        className="w-full h-[300px] grayscale invert-[0.92] hue-rotate-180 contrast-[0.88] brightness-[0.9]"
        loading="lazy"
      />
    </div>
  );
}

export function GeolocationView() {
  const { toast, pushEvent, bumpSession, reserveLookup } = useStore();
  const [mode, setMode] = useState<"ip" | "coord" | "image">("ip");
  const [ip, setIp] = useState("");
  const [coord, setCoord] = useState("");
  const [busy, setBusy] = useState(false);
  const [fix, setFix] = useState<{ lat: number; lon: number; rows: Array<[string, string]>; label: string } | null>(null);

  const locateIp = async (target?: string) => {
    const q = (target ?? ip).trim();
    if (busy || !(await reserveLookup())) return;
    setBusy(true);
    bumpSession();
    pushEvent("cmd", `geolocate ${q || "self"}`);
    try {
      const j = await fetch(`https://ipapi.co/${q ? q + "/" : ""}json/`).then((r) => r.json());
      if (j.error) throw new Error(j.reason || "refused");
      setFix({
        lat: j.latitude, lon: j.longitude, label: q || j.ip,
        rows: [
          ["ip", j.ip], ["location", [j.city, j.region, j.country_name].filter(Boolean).join(", ")],
          ["coordinates", `${j.latitude}, ${j.longitude}`], ["asn / org", `${j.asn ?? "—"} · ${j.org ?? "—"}`],
          ["timezone", `${j.timezone ?? "—"}`], ["postal", j.postal ?? "—"],
        ],
      });
      pushEvent("ok", `fix acquired · ${j.city ?? "?"}, ${j.country_name ?? "?"}`);
    } catch {
      toast("Geo source rate-limited — try again shortly", "err");
      pushEvent("err", "geolocation source refused");
    }
    setBusy(false);
  };

  const locateCoord = async () => {
    const m = coord.trim().match(/^(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)$/);
    if (!m) { toast("Format: lat, lon — e.g. 48.8584, 2.2945", "warn"); return; }
    const lat = parseFloat(m[1]), lon = parseFloat(m[2]);
    if (Math.abs(lat) > 90 || Math.abs(lon) > 180) { toast("Coordinates out of range", "warn"); return; }
    pushEvent("cmd", `reverse geocode ${lat}, ${lon}`);
    setBusy(true);
    let place = "—";
    try {
      const j = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lon}&zoom=14`).then((r) => r.json());
      place = j.display_name ?? "no named feature";
      pushEvent("ok", "reverse geocode resolved");
    } catch { pushEvent("warn", "reverse geocode unavailable"); }
    setFix({
      lat, lon, label: `${lat}, ${lon}`,
      rows: [["decimal", `${lat}, ${lon}`], ["place", place], ["dms", `${Math.abs(lat).toFixed(3)}°${lat >= 0 ? "N" : "S"}, ${Math.abs(lon).toFixed(3)}°${lon >= 0 ? "E" : "W"}`]],
    });
    setBusy(false);
  };

  /* image → GPS: EXIF is parsed in this tab, never uploaded */
  const locateImage = async (f: File) => {
    pushEvent("cmd", `image geolocate ${f.name}`);
    setBusy(true);
    setFix(null);
    try {
      const meta: any = (await exifr.parse(f, { translateKeys: true })) ?? {};
      let lat = typeof meta.latitude === "number" ? meta.latitude : Number.NaN;
      let lon = typeof meta.longitude === "number" ? meta.longitude : Number.NaN;
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
        // targeted GPS pass — exifr.gps normalizes the rationals for us
        const g: any = await exifr.gps(f).catch(() => null);
        if (g && typeof g.latitude === "number" && typeof g.longitude === "number") {
          lat = g.latitude;
          lon = g.longitude;
        }
      }
      if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
        toast("No GPS geotags in this image", "warn");
        pushEvent("warn", `${f.name}: no usable GPS geotag`);
        setBusy(false);
        return;
      }
      const camera = [meta.Make, meta.Model].filter(Boolean).join(" ") || "—";
      const captured = meta.DateTimeOriginal ? new Date(meta.DateTimeOriginal).toLocaleString() : "—";
      const alt = Number(meta.GPSAltitude);
      const acc = Number(meta.GPSHPositioningError);
      setFix({
        lat, lon, label: f.name,
        rows: [
          ["decimal", `${lat}, ${lon}`],
          ["dms", `${Math.abs(lat).toFixed(3)}°${lat >= 0 ? "N" : "S"}, ${Math.abs(lon).toFixed(3)}°${lon >= 0 ? "E" : "W"}`],
          ["camera", camera],
          ["captured", captured],
          ["altitude", Number.isFinite(alt) ? `${alt.toFixed(1)} m` : "—"],
          ["accuracy", Number.isFinite(acc) ? `±${acc.toFixed(1)} m` : "—"],
        ],
      });
      pushEvent("ok", `gps fix from ${f.name} · ${lat.toFixed(4)}, ${lon.toFixed(4)}`);
    } catch {
      toast("Could not read EXIF from that image", "err");
      pushEvent("err", `image metadata read failed · ${f.name}`);
    }
    setBusy(false);
  };

  return (
    <div>
      <ViewHead title="Geolocation" sub="ip → fix · coordinates → place · photo → gps · dark ortho view"
        right={<Seg value={mode} onChange={(v) => { setMode(v); setFix(null); }} options={[{ v: "ip" as const, label: "IP" }, { v: "coord" as const, label: "Coordinates" }, { v: "image" as const, label: "Image" }]} />} />

      {mode === "ip" ? (
        <div className="flex flex-col sm:flex-row gap-2 mb-5">
          <input value={ip} onChange={(e) => setIp(e.target.value)} onKeyDown={(e) => e.key === "Enter" && locateIp()}
            placeholder="8.8.8.8 — or leave blank for your own egress" spellCheck={false} className={cn(inputCls, "h-10 flex-1")} />
          <div className="flex gap-2">
            <Btn kind="line" className="h-10" onClick={() => { setIp(""); locateIp(""); }} disabled={busy}><Locate size={13} /> My IP</Btn>
            <Btn kind="solid" className="h-10 px-5" onClick={() => locateIp()} disabled={busy || !ip.trim()}>
              <Crosshair size={13} /> {busy ? "Fixing…" : "Locate"}
            </Btn>
          </div>
        </div>
      ) : mode === "coord" ? (
        <div className="flex flex-col sm:flex-row gap-2 mb-5">
          <input value={coord} onChange={(e) => setCoord(e.target.value)} onKeyDown={(e) => e.key === "Enter" && locateCoord()}
            placeholder="48.8584, 2.2945" spellCheck={false} className={cn(inputCls, "h-10 flex-1 font-mono")} />
          <Btn kind="solid" className="h-10 px-5" onClick={locateCoord} disabled={busy || !coord.trim()}>
            <Crosshair size={13} /> {busy ? "Resolving…" : "Resolve"}
          </Btn>
        </div>
      ) : (
        <label className="focusable mb-5 flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-ink-650 px-6 py-10 text-center text-ink-400 transition-colors hover:border-ink-500 hover:text-ink-200">
          <FileImage size={22} className="text-ink-500" />
          <span className="text-[13px]">Drop or choose a photo — GPS geotags are read locally</span>
          <span className="text-[11px] text-ink-600">EXIF / GPS only · nothing is uploaded</span>
          <input
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void locateImage(f);
              e.target.value = "";
            }}
          />
        </label>
      )}

      {!fix ? (
        <Empty icon={<MapPin size={26} />} title="No fix yet" sub="ip geolocation is city-grade — never GPS-grade" />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 anim-card">
          <div>
            <DarkMap lat={fix.lat} lon={fix.lon} />
            <div className="flex flex-wrap gap-1.5 mt-3">
              {[
                ["Google Maps", `https://www.google.com/maps?q=${fix.lat},${fix.lon}`],
                ["OpenStreetMap", `https://www.openstreetmap.org/?mlat=${fix.lat}&mlon=${fix.lon}#map=15/${fix.lat}/${fix.lon}`],
                ["Bing Aerial", `https://www.bing.com/maps?cp=${fix.lat}~${fix.lon}&lvl=17&style=a`],
                ["Sun position", `https://www.suncalc.org/#/${fix.lat},${fix.lon},14`],
              ].map(([l, u]) => (
                <a key={l} href={u} target="_blank" rel="noreferrer" className="focusable inline-flex items-center gap-1 rounded-lg border border-ink-600 bg-ink-800 px-2 py-1 text-[10.5px] font-mono text-ink-300 hover:text-ink-100 hover:border-ink-500 transition-colors">
                  {l} <ExternalLink size={9} />
                </a>
              ))}
            </div>
          </div>
          <Panel>
            <PanelTitle right={<Tag tone="blue">{fix.label}</Tag>}>fix data</PanelTitle>
            {fix.rows.map(([k, v]) => <KV key={k} k={k} v={v} mono={k !== "place" && k !== "location"} />)}
          </Panel>
        </div>
      )}
    </div>
  );
}

/* ============================= PERSON SEARCH ============================= */

export function PersonView() {
  const [first, setFirst] = useState("");
  const [last, setLast] = useState("");
  const [city, setCity] = useState("");
  const [armed, setArmed] = useState(false);
  const { pushEvent } = useStore();

  const perms = useMemo(() => usernamePermutations(first, last), [first, last]);
  const full = `${first.trim()} ${last.trim()}`.trim();
  const dash = full.replace(/\s+/g, "-");
  const under = full.replace(/\s+/g, "_");
  const e = encodeURIComponent;

  const sites: Array<[string, string]> = full ? [
    ["TruePeopleSearch", `https://www.truepeoplesearch.com/results?name=${e(full)}&citystatezip=${e(city)}`],
    ["FastPeopleSearch", `https://www.fastpeoplesearch.com/name/${e(dash)}`],
    ["ThatsThem", `https://thatsthem.com/name/${e(dash)}`],
    ["Whitepages", `https://www.whitepages.com/name/${e(dash)}`],
    ["Webmii", `https://webmii.com/people?n=%22${e(full)}%22`],
    ["PeekYou", `https://www.peekyou.com/${e(under)}`],
    ["Spokeo", `https://www.spokeo.com/${e(dash)}`],
    ["LinkedIn dork", `https://www.google.com/search?q=site:linkedin.com/in+%22${e(full)}%22+${e(city)}`],
  ] : [];

  return (
    <div>
      <ViewHead center title="Person Search" sub="name → handle permutations · people-index hand-offs" />
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4">
        <Field label="first name"><input value={first} onChange={(ev) => setFirst(ev.target.value)} className={inputCls} placeholder="John" /></Field>
        <Field label="last name"><input value={last} onChange={(ev) => setLast(ev.target.value)} className={inputCls} placeholder="Doe" /></Field>
        <Field label="city / region" hint="optional"><input value={city} onChange={(ev) => setCity(ev.target.value)} className={inputCls} placeholder="Austin TX" /></Field>
      </div>
      <Btn kind="solid" disabled={!perms.length} onClick={() => { setArmed(true); pushEvent("cmd", `person pivot → ${full}`); }}>
        <UserSearch size={13} /> Build pivot sheet
      </Btn>

      {armed && perms.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mt-6 anim-card">
          <Panel>
            <PanelTitle right={<CopyBtn text={perms.join("\n")} />}>handle permutations · {perms.length}</PanelTitle>
            <div className="flex flex-wrap gap-1.5">
              {perms.map((p) => (
                <a key={p} href={`https://www.google.com/search?q=%22${e(p)}%22`} target="_blank" rel="noreferrer"
                  className="focusable font-mono text-[11px] px-2 py-1 rounded-lg border border-ink-600 bg-ink-800 text-ink-200 hover:text-ink-100 hover:border-ink-400 transition-colors">
                  {p}
                </a>
              ))}
            </div>
            <p className="mt-3 font-mono text-[9.5px] text-ink-500">each chip fires an exact-match dork · feed handles into Search for the sweep</p>
          </Panel>
          <Panel>
            <PanelTitle>people indexes</PanelTitle>
            <div className="space-y-1.5">
              {sites.map(([l, u]) => (
                <a key={l} href={u} target="_blank" rel="noreferrer"
                  className="focusable flex items-center justify-between rounded-lg border border-ink-700 bg-ink-900 px-3 h-9 text-[12px] text-ink-200 hover:text-ink-100 hover:border-ink-500 transition-colors">
                  {l} <ExternalLink size={11} className="text-ink-500" />
                </a>
              ))}
            </div>
          </Panel>
        </div>
      )}
      {(!armed || !perms.length) && <Empty icon={<UserSearch size={26} />} title="Awaiting a name" sub="permutations generate locally — nothing is queried" />}
    </div>
  );
}

/* ============================= DOUBLE COUNTER ============================= */

function lcs(a: string, b: string): string {
  let best = "";
  const dp: number[][] = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      if (a[i - 1] === b[j - 1]) {
        dp[i][j] = dp[i - 1][j - 1] + 1;
        if (dp[i][j] > best.length) best = a.slice(i - dp[i][j], i);
      }
    }
  }
  return best;
}

export function DoubleCounterView() {
  const [a, setA] = useState("night_raven");
  const [b, setB] = useState("nightraven04");

  const analysis = useMemo(() => {
    const na = a.toLowerCase().trim(), nb = b.toLowerCase().trim();
    if (!na || !nb) return null;
    const sa = na.replace(/[^a-z0-9]/g, ""), sb = nb.replace(/[^a-z0-9]/g, "");
    const dist = levenshtein(sa, sb);
    const sim = Math.round((1 - dist / Math.max(sa.length, sb.length, 1)) * 100);
    const ta = new Set(na.split(/[._\-\s]+|\d+/).filter((x) => x.length > 1));
    const tb = new Set(nb.split(/[._\-\s]+|\d+/).filter((x) => x.length > 1));
    const shared = [...ta].filter((x) => tb.has(x));
    const common = lcs(sa, sb);
    const containment = sa.includes(sb) || sb.includes(sa);
    const score = Math.min(99, Math.round(sim * 0.6 + (shared.length ? 22 : 0) + (common.length >= 4 ? 14 : 0) + (containment ? 12 : 0)));
    return { dist, sim, shared, common, score, containment };
  }, [a, b]);

  const verdict = !analysis ? null : analysis.score >= 75 ? { t: "SAME OPERATOR — LIKELY", tone: "green" as const } : analysis.score >= 45 ? { t: "POSSIBLE ALT", tone: "amber" as const } : { t: "UNRELATED — LIKELY", tone: "red" as const };

  /* Discord snowflake → account creation date (offline bit-decode) */
  const [dcid, setDcid] = useState("");
  const dcAge = useMemo(() => {
    const id = dcid.trim();
    if (!/^\d{17,20}$/.test(id)) return null;
    try {
      const ms = Number((BigInt(id) >> 22n) + 1420070400000n);
      const created = new Date(ms);
      const years = (Date.now() - ms) / 31557600000;
      return {
        date: created.toISOString().slice(0, 10),
        time: created.toISOString().slice(11, 16),
        age: years >= 1 ? `${Math.floor(years)}y` : `${Math.max(1, Math.round(years * 12))}mo`,
      };
    } catch { return null; }
  }, [dcid]);

  return (
    <div>
      <ViewHead title="Double Counter" sub="two names in · same-person chance out · same-operator probability · runs in your browser" />

      <div className="mb-5 rounded-lg border border-ink-700 bg-ink-850/70 px-3.5 py-3 text-[11.5px] text-ink-400 leading-relaxed">
        paste two names — you get one score: how likely they are the same person. nothing leaves your browser.
        the <b className="text-ink-200">official Double Counter record</b> used to live in Doogle — that lookup was permanently shut down on 10 oct 2026 after a breach. details below.
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr] gap-3 items-end mb-5">
        <Field label="selector A"><input value={a} onChange={(e) => setA(e.target.value)} className={cn(inputCls, "font-mono")} spellCheck={false} /></Field>
        <Btn kind="line" className="h-9 mb-0" onClick={() => { setA(b); setB(a); }} title="Swap"><ArrowLeftRight size={13} /></Btn>
        <Field label="selector B"><input value={b} onChange={(e) => setB(e.target.value)} className={cn(inputCls, "font-mono")} spellCheck={false} /></Field>
      </div>

      {analysis && verdict ? (
        <div className="grid grid-cols-1 lg:grid-cols-[280px_1fr] gap-4 anim-fade">
          <Panel className="flex flex-col items-center justify-center py-8">
            <div className="font-disp font-bold text-[56px] leading-none tracking-tight text-ink-100">{analysis.score}<span className="text-[24px] text-ink-400">%</span></div>
            <div className="mt-3"><Tag tone={verdict.tone}>{verdict.t}</Tag></div>
            <div className="w-full mt-6 h-[5px] rounded-full bg-ink-750 overflow-hidden">
              <div className={cn("h-full rounded-full transition-all duration-500", analysis.score >= 75 ? "bg-signal/80" : analysis.score >= 45 ? "bg-amberish/80" : "bg-danger/70")} style={{ width: `${analysis.score}%` }} />
            </div>
          </Panel>
          <Panel>
            <details className="group">
              <summary className="focusable cursor-pointer list-none flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.16em] text-ink-500 hover:text-ink-300">
                <ChevronRight size={11} className="transition-transform group-open:rotate-90" /> how the score is computed
              </summary>
              <div className="mt-3">
                <KV k="edit distance" v={`${analysis.dist} substitutions (normalized core)`} mono />
                <KV k="string similarity" v={`${analysis.sim}%`} mono />
                <KV k="shared tokens" v={analysis.shared.length ? analysis.shared.join(", ") : "none"} mono />
                <KV k="longest common run" v={analysis.common ? `"${analysis.common}" · ${analysis.common.length} chars` : "none"} mono />
                <KV k="containment" v={analysis.containment ? "one handle embeds the other" : "no"} />
                <KV k="digit suffix" v={/\d+$/.test(b) !== /\d+$/.test(a) ? "asymmetric — classic alt pattern" : "symmetric"} />
                <p className="mt-3 text-[11px] text-ink-500 leading-relaxed">Heuristic comparison only. Confirm with cross-platform anchors from a full Search run before treating handles as one identity.</p>
              </div>
            </details>
          </Panel>
        </div>
      ) : (
        <Empty icon={<Split size={26} />} title="Feed two selectors" />
      )}

      <div className="mt-4 grid grid-cols-1 lg:grid-cols-[320px_1fr] gap-4">
        <Panel>
          <PanelTitle>discord id decoder</PanelTitle>
          <Field label="discord user id" hint={dcid.trim() && !dcAge ? "17–20 digit id from Developer Mode → Copy User ID" : undefined}>
            <input value={dcid} onChange={(e) => setDcid(e.target.value)} placeholder="123456789012345678"
              spellCheck={false} className={cn(inputCls, "font-mono text-[12px]", dcid.trim() && !dcAge && "border-danger/50")} />
          </Field>
          {dcAge && (
            <div className="mt-3 anim-fade">
              <KV k="created" v={`${dcAge.date} ${dcAge.time} UTC`} mono />
              <KV k="account age" v={dcAge.age} mono />
              <KV k="snowflake" v={dcid.trim()} mono />
            </div>
          )}
        </Panel>

        <Panel>
          <PanelTitle>double counter, plainly</PanelTitle>
          <KV k="how it links" v="same IP or browser used while verifying = flagged as an alt" />
          <KV k="vpn" v="joining with a VPN gets flagged at the door" />
          <KV k="records kept" v="24 months — 36 if you were detected" />
          <KV k="breach" v="4 oct 2026 — ~28M accounts' ids, ips and locations copied; Doogle closed 6 days later" />
          <KV k="the real record" v="no public lookup remains — the only official access is /privacy in Discord, for your own data" />
          <div className="mt-3 flex flex-wrap gap-2">
            <Btn kind="line" onClick={() => window.open("https://doublecounter.gg/blog/how-to-unverify-double-counter", "_blank", "noreferrer")}>Delete your data (/privacy) ↗</Btn>
            <Btn kind="line" onClick={() => window.open("https://docs.doublecounter.gg/double-counter-en/alt-detections-and-vpn-intrusions", "_blank", "noreferrer")}>How detection works ↗</Btn>
          </div>
          <p className="mt-3 text-[11px] text-ink-500 leading-relaxed">
            Doogle's API keys were revoked with the shutdown — no public query path remains, and none is mirrored here. This tool stays offline: it compares two names and decodes ids.
          </p>
        </Panel>
      </div>
    </div>
  );
}

/* ============================= CRYPTO ============================= */

export function CryptoView() {
  return (
    <div>
      <ViewHead center title="Crypto" sub="chain detection · live balances · explorer hand-offs" />
      <Runner type="crypto" label="addr" placeholder="BTC / ETH / LTC address" examples={["1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa", "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045"]} />
      <div className="mt-4 flex items-center gap-2 font-mono text-[10px] text-ink-600"><Bitcoin size={11} /> balances come from public ledgers — addresses are never contacted</div>
    </div>
  );
}

/* ============================= NETWORK ============================= */

export function NetworkView() {
  const { view, go } = useStore();
  const tab = view === "network:ports" ? "ports" : view === "network:oui" ? "oui" : "subnet";
  return (
    <div>
      <ViewHead title="Network" sub="subnet math · port intel · vendor fingerprints · all offline"
        right={<Seg value={tab} onChange={(v) => go(`network:${v}`)} options={[{ v: "subnet", label: "Subnet" }, { v: "ports", label: "Ports" }, { v: "oui", label: "MAC / OUI" }]} />} />
      {tab === "subnet" && <SubnetTool />}
      {tab === "ports" && <PortsTool />}
      {tab === "oui" && <OuiTool />}
    </div>
  );
}

function SubnetTool() {
  const [ip, setIp] = useState("192.168.1.42");
  const [prefix, setPrefix] = useState(24);
  const info = useMemo(() => calcSubnet(ip.trim(), prefix), [ip, prefix]);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <Panel>
        <PanelTitle>input</PanelTitle>
        <div className="flex gap-2 items-center">
          <input value={ip} onChange={(e) => setIp(e.target.value)} className={cn(inputCls, "font-mono flex-1")} spellCheck={false} />
          <span className="font-mono text-ink-400 text-[15px]">/</span>
          <span className="font-mono text-[15px] text-ink-100 w-7 text-center">{prefix}</span>
        </div>
        <input type="range" min={0} max={32} value={prefix} onChange={(e) => setPrefix(+e.target.value)}
          className="w-full mt-5 accent-[#c9c9c9] cursor-pointer" />
        <div className="flex justify-between font-mono text-[9px] text-ink-500 mt-1"><span>/0</span><span>/8</span><span>/16</span><span>/24</span><span>/32</span></div>
        {/* bit strip */}
        <div className="flex gap-[2px] mt-5">
          {Array.from({ length: 32 }, (_, i) => (
            <div key={i} className={cn("h-4 flex-1 rounded-[4px]", i < prefix ? "bg-signal/60" : "bg-ink-700", (i + 1) % 8 === 0 && "mr-1")} />
          ))}
        </div>
        <div className="flex justify-between font-mono text-[9px] text-ink-500 mt-1.5">
          <span className="text-signal">network bits · {prefix}</span><span>host bits · {32 - prefix}</span>
        </div>
      </Panel>
      <Panel>
        <PanelTitle right={info ? <Tag tone={info.cls.includes("private") ? "amber" : "green"}>{info.cls}</Tag> : undefined}>result</PanelTitle>
        {info ? (
          <>
            <KV k="network" v={info.network} mono />
            <KV k="broadcast" v={info.broadcast} mono />
            <KV k="subnet mask" v={info.mask} mono />
            <KV k="wildcard" v={info.wildcard} mono />
            <KV k="first host" v={info.first} mono />
            <KV k="last host" v={info.last} mono />
            <KV k="usable hosts" v={info.hosts.toLocaleString()} mono />
            <KV k="cidr" v={`${info.network}/${prefix}`} mono />
          </>
        ) : <Empty icon={<NetIcon size={22} />} title="Invalid IPv4" sub="octets must be 0–255" />}
      </Panel>
    </div>
  );
}

function PortsTool() {
  const [q, setQ] = useState("");
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return PORTS;
    return PORTS.filter(([n, svc, note]) => String(n).includes(s) || svc.toLowerCase().includes(s) || note.toLowerCase().includes(s));
  }, [q]);

  return (
    <Panel pad={false}>
      <div className="flex items-center gap-2 px-4 h-12 border-b border-ink-700">
        <Search size={13} className="text-ink-500" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter by port, service or risk…" className="flex-1 bg-transparent text-[13px] placeholder:text-ink-500" />
        <span className="font-mono text-[10px] text-ink-500">{list.length}/{PORTS.length}</span>
      </div>
      <div className="max-h-[440px] overflow-y-auto">
        {list.map(([n, svc, note]) => (
          <div key={n} className="flex items-center gap-4 px-4 py-2.5 border-b border-ink-750 last:border-0 hover:bg-ink-800/60 group">
            <span className="font-mono text-[12.5px] text-ink-100 w-14">{n}</span>
            <Tag tone={note.includes("risk") || note.includes("cleartext") ? "amber" : "dim"} className="w-[110px] justify-center">{svc}</Tag>
            <span className="flex-1 text-[11.5px] text-ink-400">{note}</span>
            <CopyBtn text={String(n)} className="opacity-0 group-hover:opacity-100" />
          </div>
        ))}
        {!list.length && <Empty icon={<Search size={20} />} title="No matching port" />}
      </div>
    </Panel>
  );
}

function OuiTool() {
  const [mac, setMac] = useState("B8:27:EB:12:34:56");
  const clean = mac.toUpperCase().replace(/[^0-9A-F]/g, "");
  const prefix = clean.slice(0, 6);
  const fmtPrefix = prefix.match(/.{2}/g)?.join(":") ?? "";
  const vendor = OUI.find(([p]) => p.replace(/:/g, "") === prefix)?.[1];
  const valid = clean.length >= 6;
  const multicast = valid && (parseInt(clean.slice(0, 2), 16) & 1) === 1;
  const local = valid && (parseInt(clean.slice(0, 2), 16) & 2) === 2;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <Panel>
        <PanelTitle>mac address</PanelTitle>
        <input value={mac} onChange={(e) => setMac(e.target.value)} className={cn(inputCls, "font-mono")} spellCheck={false} placeholder="AA:BB:CC:DD:EE:FF" />
        <div className="mt-4">
          <KV k="oui prefix" v={fmtPrefix || "—"} mono />
          <KV k="vendor" v={valid ? vendor ?? (local ? "locally administered (randomized)" : "not in local OUI sample") : "—"} />
          <KV k="cast" v={valid ? (multicast ? "multicast / group" : "unicast") : "—"} />
          <KV k="administration" v={valid ? (local ? "local — privacy MAC likely" : "universal — burned-in") : "—"} />
        </div>
        {valid && (
          <div className="mt-3 flex flex-wrap gap-1.5">
            {local && <Tag tone="amber">randomized</Tag>}
            {vendor && <Tag tone="green">vendor match</Tag>}
            <a href={`https://maclookup.app/search/result?mac=${encodeURIComponent(mac)}`} target="_blank" rel="noreferrer"
              className="focusable inline-flex items-center gap-1 rounded-lg border border-ink-600 bg-ink-800 px-2 py-1 text-[10.5px] font-mono text-ink-300 hover:text-ink-100">
              full OUI database <ExternalLink size={9} />
            </a>
          </div>
        )}
      </Panel>
      <Panel pad={false}>
        <div className="px-4 h-11 flex items-center border-b border-ink-700">
          <span className="font-mono text-[10.5px] uppercase tracking-[0.16em] text-ink-400">local sample · {OUI.length} prefixes</span>
        </div>
        <div className="max-h-[380px] overflow-y-auto">
          {OUI.map(([p, v]) => (
            <button key={p} onClick={() => setMac(p + ":12:34:56")}
              className={cn("focusable w-full flex items-center gap-4 px-4 py-2 border-b border-ink-750 last:border-0 text-left hover:bg-ink-800/60 cursor-pointer", p === fmtPrefix && "bg-ink-750")}>
              <span className="font-mono text-[11px] text-ink-200">{p}</span>
              <span className="flex-1 text-[11.5px] text-ink-400">{v}</span>
            </button>
          ))}
        </div>
      </Panel>
    </div>
  );
}