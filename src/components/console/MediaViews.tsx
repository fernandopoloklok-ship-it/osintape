import { useCallback, useRef, useState } from "react";
import { FileSearch, ShieldCheck, ShieldAlert, Download, ImageDown, Clapperboard, Upload, RefreshCw } from "lucide-react";
import exifr from "exifr";
import { md5 } from "js-md5";
import { useStore } from "../../lib/store";
import { relayedJson } from "../../lib/engine";
import { Btn, Empty, Field, KV, Panel, PanelTitle, Seg, Tag, inputCls } from "../ui";
import { ViewHead } from "./Shell";
import { cn } from "../../utils/cn";

/* ============================= metadata extractor / checker ============================= */

function fmtVal(v: unknown): string | null {
  if (v == null || v === "") return null;
  if (v instanceof Date) return isNaN(v.getTime()) ? null : v.toISOString().replace("T", " ").slice(0, 19);
  if (ArrayBuffer.isView(v)) {
    const arr = Array.from(v as unknown as ArrayLike<number>);
    return arr.length > 48 ? `<${(v as ArrayBufferView).byteLength} bytes>` : arr.join(", ");
  }
  if (typeof v === "object") {
    try {
      const s = JSON.stringify(v);
      return s.length > 140 ? s.slice(0, 140) + "…" : s;
    } catch { return null; }
  }
  if (typeof v === "number" && !Number.isFinite(v)) return String(v);
  return String(v);
}

function flattenMeta(obj: Record<string, unknown>, prefix = "", out: Array<[string, string]> = [], depth = 0): Array<[string, string]> {
  for (const [k, raw] of Object.entries(obj)) {
    if (raw == null || typeof raw === "function") continue;
    const key = prefix ? `${prefix}.${k}` : k;
    if (raw instanceof Date || typeof raw !== "object" || ArrayBuffer.isView(raw)) {
      const s = fmtVal(raw);
      if (s) out.push([key, s]);
    } else if (depth < 2 && !Array.isArray(raw)) {
      flattenMeta(raw as Record<string, unknown>, key, out, depth + 1);
    } else {
      const s = fmtVal(raw);
      if (s) out.push([key, s]);
    }
    if (out.length >= 60) break;
  }
  return out;
}

interface FileReport {
  name: string;
  size: string;
  type: string;
  modified: string;
  sha256: string;
  md5sum: string;
  rows: Array<[string, string]>;
  verdicts: Array<{ tone: "red" | "amber" | "green" | "blue"; text: string }>;
  image: boolean;
}

async function hashOf(buf: ArrayBuffer): Promise<{ sha256: string; md5sum: string }> {
  let sha256 = "—";
  try {
    const d = await crypto.subtle.digest("SHA-256", buf);
    sha256 = Array.from(new Uint8Array(d)).map((b) => b.toString(16).padStart(2, "0")).join("");
  } catch { /* insecure context */ }
  let md5sum = "—";
  try { md5sum = md5(new Uint8Array(buf)); } catch { /* too large */ }
  return { sha256, md5sum };
}

export function MetadataView() {
  const { toast, pushEvent, bumpSession } = useStore();
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<FileReport | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const scan = async (f: File) => {
    if (busy) return;
    setBusy(true);
    bumpSession();
    pushEvent("cmd", `metadata scan · ${f.name}`);
    try {
      const buf = await f.arrayBuffer();
      const { sha256, md5sum } = await hashOf(buf);
      const isImage = f.type.startsWith("image/");
      let rows: Array<[string, string]> = [];
      const verdicts: FileReport["verdicts"] = [];

      if (isImage) {
        try {
          const meta = await exifr.parse(f, { translateKeys: true, exif: true, gps: true, xmp: true, iptc: true }) ?? {};
          rows = flattenMeta(meta as Record<string, unknown>);
        } catch { /* no exif */ }
        const joined = rows.map(([k]) => k).join(" ");
        if (/gps|latitude|longitude/i.test(joined)) {
          verdicts.push({ tone: "red", text: "GPS geotags embedded — exact location exposed" });
        }
        if (/\bmake\b|\bmodel\b|serial|lens/i.test(joined)) {
          verdicts.push({ tone: "amber", text: "device / camera identifiers exposed" });
        }
        if (/software|artist|author|copyright|owner/i.test(joined)) {
          verdicts.push({ tone: "blue", text: "software or author trail present" });
        }
        if (!rows.length) verdicts.push({ tone: "green", text: "no embedded EXIF metadata found" });
        else if (!verdicts.some((v) => v.tone === "red")) verdicts.push({ tone: "green", text: "no geolocation in metadata" });
        setPreview(URL.createObjectURL(f));
      } else {
        verdicts.push({ tone: "blue", text: "binary file — integrity hashes computed, no image EXIF" });
        rows = [];
      }

      setReport({
        name: f.name,
        size: `${(f.size / 1024).toFixed(1)} KB`,
        type: f.type || "unknown",
        modified: new Date(f.lastModified).toISOString().replace("T", " ").slice(0, 19),
        sha256, md5sum, rows, verdicts, image: isImage,
      });
      pushEvent("ok", `metadata scan complete · ${rows.length} tags`);
    } catch (e) {
      toast("Could not read that file", "err");
      pushEvent("err", "metadata scan failed");
    }
    setBusy(false);
  };

  const strip = async () => {
    if (!report || !report.image) return;
    try {
      const input = inputRef.current?.files?.[0];
      if (!input) return;
      const bmp = await createImageBitmap(input);
      const canvas = document.createElement("canvas");
      canvas.width = bmp.width; canvas.height = bmp.height;
      canvas.getContext("2d")!.drawImage(bmp, 0, 0);
      bmp.close();
      const type = input.type === "image/png" ? "image/png" : "image/jpeg";
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, type, 0.95));
      if (!blob) throw new Error("encode");
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `clean-${input.name.replace(/\.\w+$/, "")}.${type === "image/png" ? "png" : "jpg"}`;
      a.click();
      URL.revokeObjectURL(a.href);
      toast("Metadata stripped — clean copy downloaded", "ok");
      pushEvent("ok", "metadata stripped via re-encode");
    } catch {
      toast("Strip failed — unsupported image", "err");
    }
  };

  return (
    <div>
      <ViewHead title="Metadata" sub="file metadata · exif · privacy checker" />

      <Panel>
        <PanelTitle right={busy ? <Tag tone="blue">scanning…</Tag> : report ? <Tag tone="green">scanned</Tag> : undefined}>source file</PanelTitle>
        <div
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files?.[0]; if (f) scan(f); }}
          className="focusable rounded-lg border border-dashed border-ink-600 hover:border-ink-400 bg-ink-900/60 px-4 py-6 flex flex-col items-center gap-2 cursor-pointer transition-colors"
        >
          <Upload size={18} className="text-ink-400" />
          <span className="text-[12.5px] text-ink-200">drop a file here or click to select</span>
          <span className="font-mono text-[10px] text-ink-500">images · pdf · audio · any binary</span>
          <input ref={inputRef} type="file" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) scan(f); }} />
        </div>
      </Panel>

      {report && (
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-4 mt-4">
          <Panel>
            <PanelTitle right={<span className="font-mono text-[10px] text-ink-500">{report.rows.length} tags</span>}>embedded metadata</PanelTitle>
            {report.rows.length ? (
              <div className="max-h-[420px] overflow-y-auto pr-1">
                {report.rows.map(([k, v], i) => <KV key={k + i} k={k} v={v} mono />)}
              </div>
            ) : (
              <Empty icon={<FileSearch size={22} />} title="No metadata tags" sub="clean file — nothing embedded to leak" />
            )}
          </Panel>

          <div className="space-y-4">
            <Panel>
              <PanelTitle>checker</PanelTitle>
              <div className="space-y-2">
                {report.verdicts.map((v, i) => (
                  <div key={i} className={cn(
                    "flex items-start gap-2.5 rounded-lg border px-3 py-2.5",
                    v.tone === "red" && "border-blood/40 bg-blood/5",
                    v.tone === "amber" && "border-amberish/30 bg-amberish/5",
                    v.tone === "green" && "border-signal/25 bg-signal/5",
                    v.tone === "blue" && "border-cyanyl/25 bg-cyanyl/5",
                  )}>
                    {v.tone === "green" ? <ShieldCheck size={14} className="text-signal shrink-0 mt-0.5" />
                      : v.tone === "red" ? <ShieldAlert size={14} className="text-blood shrink-0 mt-0.5" />
                      : <ShieldAlert size={14} className="text-ink-400 shrink-0 mt-0.5" />}
                    <span className="text-[12px] text-ink-200 leading-snug">{v.text}</span>
                  </div>
                ))}
              </div>
              {report.image && (
                <Btn kind="line" className="mt-3 w-full" onClick={strip}>
                  <RefreshCw size={13} /> Strip metadata → clean copy
                </Btn>
              )}
            </Panel>

            <Panel>
              <PanelTitle>file</PanelTitle>
              <KV k="name" v={report.name} mono />
              <KV k="size" v={report.size} mono />
              <KV k="type" v={report.type} mono />
              <KV k="modified" v={report.modified} mono />
              <KV k="sha-256" v={report.sha256} mono />
              <KV k="md5" v={report.md5sum} mono />
            </Panel>

            {preview && report.image && (
              <Panel>
                <PanelTitle>preview</PanelTitle>
                <img src={preview} alt="preview" className="w-full max-h-[180px] object-contain rounded-lg bg-ink-950" />
              </Panel>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/* ============================= image converter ============================= */

type Fmt = "png" | "jpeg" | "webp";
const MIME: Record<Fmt, string> = { png: "image/png", jpeg: "image/jpeg", webp: "image/webp" };

export function ConverterView() {
  const { toast, pushEvent, bumpSession } = useStore();
  const [fmt, setFmt] = useState<Fmt>("png");
  const [quality, setQuality] = useState(90);
  const [busy, setBusy] = useState(false);
  const [orig, setOrig] = useState<{ name: string; size: number; url: string } | null>(null);
  const [out, setOut] = useState<{ url: string; size: number; name: string } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<File | null>(null);

  const convert = useCallback(async (f: File, target: Fmt, q: number) => {
    if (!f.type.startsWith("image/")) { toast("Converter accepts images only", "err"); return; }
    setBusy(true);
    bumpSession();
    pushEvent("cmd", `convert ${f.name} → ${target}`);
    try {
      const bmp = await createImageBitmap(f);
      const canvas = document.createElement("canvas");
      canvas.width = bmp.width; canvas.height = bmp.height;
      canvas.getContext("2d")!.drawImage(bmp, 0, 0);
      bmp.close();
      const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, MIME[target], target === "png" ? undefined : q / 100));
      if (!blob) throw new Error("encode");
      const base = f.name.replace(/\.\w+$/, "") || "image";
      setOrig({ name: f.name, size: f.size, url: URL.createObjectURL(f) });
      setOut({ url: URL.createObjectURL(blob), size: blob.size, name: `${base}.${target === "jpeg" ? "jpg" : target}` });
      pushEvent("ok", `converted · ${(blob.size / 1024).toFixed(1)} KB`);
    } catch {
      toast("Could not decode that image", "err");
      pushEvent("err", "conversion failed");
    }
    setBusy(false);
  }, [toast, pushEvent, bumpSession]);

  const onFile = (f: File) => { fileRef.current = f; setOut(null); void convert(f, fmt, quality); };
  const reconvert = (nextFmt?: Fmt, nextQ?: number) => {
    const f = fileRef.current;
    if (f) void convert(f, nextFmt ?? fmt, nextQ ?? quality);
  };

  const delta = orig && out ? Math.round(((out.size - orig.size) / orig.size) * 100) : null;

  return (
    <div>
      <ViewHead title="Converter" sub="image converter · webp → png / jpg" />

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_340px] gap-4">
        <Panel>
          <PanelTitle right={busy ? <Tag tone="blue">converting…</Tag> : out ? <Tag tone="green">done</Tag> : undefined}>convert</PanelTitle>
          <div
            onClick={() => inputRef.current?.click()}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files?.[0]; if (f) onFile(f); }}
            className="focusable rounded-lg border border-dashed border-ink-600 hover:border-ink-400 bg-ink-900/60 px-4 py-7 flex flex-col items-center gap-2 cursor-pointer transition-colors"
          >
            <ImageDown size={18} className="text-ink-400" />
            <span className="text-[12.5px] text-ink-200">drop an image or click to select</span>
            <span className="font-mono text-[10px] text-ink-500">webp · png · jpg · gif · bmp · avif</span>
            <input ref={inputRef} type="file" accept="image/*" className="hidden"
              onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(f); e.target.value = ""; }} />
          </div>

          <div className="flex flex-wrap items-end gap-4 mt-4">
            <div>
              <div className="font-mono text-[10.5px] uppercase tracking-[0.16em] text-ink-400 mb-1.5">output format</div>
              <Seg value={fmt} onChange={(v) => { setFmt(v); reconvert(v); }} options={[
                { v: "png" as Fmt, label: "PNG" }, { v: "jpeg" as Fmt, label: "JPG" }, { v: "webp" as Fmt, label: "WEBP" },
              ]} />
            </div>
            {fmt !== "png" && (
              <div className="min-w-[180px]">
                <div className="flex items-baseline justify-between mb-1.5">
                  <span className="font-mono text-[10.5px] uppercase tracking-[0.16em] text-ink-400">quality</span>
                  <span className="font-mono text-[10.5px] text-ink-300">{quality}%</span>
                </div>
                <input type="range" min={40} max={100} value={quality}
                  onChange={(e) => setQuality(+e.target.value)}
                  onPointerUp={() => reconvert()}
                  onKeyUp={() => reconvert()}
                  className="w-full accent-[#4b4b4b] cursor-pointer" />
              </div>
            )}
          </div>

          {(orig || out) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-4">
              {orig && (
                <div className="rounded-lg border border-ink-700 bg-ink-900/60 p-3">
                  <div className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-ink-500 mb-2">original</div>
                  <img src={orig.url} alt="original" className="w-full h-[140px] object-contain rounded-md bg-ink-950" />
                  <div className="mt-2 font-mono text-[10.5px] text-ink-400 truncate">{orig.name}</div>
                  <div className="font-mono text-[10.5px] text-ink-300">{(orig.size / 1024).toFixed(1)} KB</div>
                </div>
              )}
              {out && (
                <div className="rounded-lg border border-signal/25 bg-signal/[0.03] p-3">
                  <div className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-signal-dim mb-2">converted {delta != null && <span className={cn(delta <= 0 ? "text-signal" : "text-amberish")}>{delta > 0 ? "+" : ""}{delta}%</span>}</div>
                  <img src={out.url} alt="converted" className="w-full h-[140px] object-contain rounded-md bg-ink-950" />
                  <div className="mt-2 font-mono text-[10.5px] text-ink-400 truncate">{out.name}</div>
                  <div className="flex items-center justify-between mt-1">
                    <span className="font-mono text-[10.5px] text-ink-300">{(out.size / 1024).toFixed(1)} KB</span>
                    <a href={out.url} download={out.name}
                      className="focusable inline-flex items-center gap-1.5 h-7 px-3 rounded-lg bg-ink-100 text-ink-950 text-[11.5px] font-semibold hover:bg-white transition-colors">
                      <Download size={12} /> Save
                    </a>
                  </div>
                </div>
              )}
            </div>
          )}
        </Panel>

        <Panel>
          <PanelTitle>supported routes</PanelTitle>
          <div className="space-y-1.5">
            {["webp → png / jpg", "png → jpg / webp", "jpg → png / webp", "gif / bmp / avif → any", "re-encode strips metadata"].map((r) => (
              <div key={r} className="flex items-center gap-2.5 font-mono text-[11px] text-ink-300">
                <span className="size-1 bg-ink-400 shrink-0" />{r}
              </div>
            ))}
          </div>
          <div className="mt-3 pt-3 border-t border-dotted border-ink-700 font-mono text-[10px] text-ink-500 leading-relaxed">
            everything runs in your browser — no file ever leaves this device.
          </div>
        </Panel>
      </div>
    </div>
  );
}

/* ============================= youtube → mp4 / mp3 ============================= */

function extractYouTubeId(raw: string): string | null {
  const q = raw.trim();
  const patterns = [
    /(?:youtube\.com\/watch\?(?:.*&)?v=|youtube\.com\/shorts\/|youtube\.com\/live\/|youtube\.com\/embed\/|music\.youtube\.com\/watch\?(?:.*&)?v=)([\w-]{11})/,
    /youtu\.be\/([\w-]{11})/,
  ];
  for (const p of patterns) { const m = q.match(p); if (m) return m[1]; }
  if (/^[\w-]{11}$/.test(q)) return q;
  return null;
}

/* Community cobalt backends (the official api.cobalt.tools is bot-walled) */
const COBALT = [
  "https://cobalt-api.meowing.de",
  "https://yuuri-c.meowing.de",
  "https://cobalt-backend.canine.tools",
  "https://capi.3kh0.net",
  "https://lime.clxxped.lol",
  "https://melon.clxxped.lol",
  "https://cobalt-api.lamps-dev.dev",
  "https://api.cobalt.rpkiinval.id",
  "https://cobaltapi.kittycat.boo",
  "https://cobaltapi.squair.xyz",
  "https://kitty.tame.gg",
  "https://rue-cobalt.xenon.zone",
  "https://cobaltapi.cjs.nz",
  "https://api.qwkuns.me",
  "https://downloadapi.stuff.solutions",
  "https://cobalt-api.kwiatekmiki.com",
];
/* Piped backends — verified current + live list below */
const PIPED = [
  "https://api.piped.private.coffee",
  "https://pipedapi.ducks.party",
  "https://pipedapi.adminforge.de",
];
/* Invidious — live-verified first, then the stable public nodes */
const INVIDIOUS = [
  "https://yt.chocolatemoo53.com",
  "https://invidious.ritoge.com",
  "https://iv.catgirl.cloud",
  "https://inv.nadeko.net",
  "https://yewtu.be",
  "https://invidious.nerdvpn.de",
  "https://iv.melmac.space",
  "https://invidious.f5.si",
];

/* live instance directories (GitHub raw, CORS-open) — refreshed every 15 min */
let liveCache: { at: number; piped: string[]; inv: string[] } | null = null;
function getTimeout(ms: number): [AbortSignal, () => void] {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), ms);
  return [ctl.signal, () => clearTimeout(t)];
}
async function liveLists(): Promise<{ piped: string[]; inv: string[] }> {
  if (liveCache && Date.now() - liveCache.at < 15 * 60e3) return liveCache;
  const out = { piped: [] as string[], inv: [] as string[] };
  const [sig1, done1] = getTimeout(6000);
  const [sig2, done2] = getTimeout(6000);
  await Promise.allSettled([
    fetch("https://raw.githubusercontent.com/jayxdcode/piped-instances/main/public/minimal.json", { signal: sig1 })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: any) => {
        for (const it of j?.instances ?? []) {
          if (it?.isLatest && typeof it.api_url === "string") out.piped.push(String(it.api_url));
        }
      }).catch(() => {}),
    fetch("https://raw.githubusercontent.com/train233kei/invidious-watch/main/instances.json", { signal: sig2 })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: any) => {
        for (const u of j?.endpoints?.video?.working_instances ?? []) {
          if (typeof u === "string") out.inv.push(String(u));
        }
      }).catch(() => {}),
  ]);
  done1(); done2();
  liveCache = { at: Date.now(), ...out };
  return liveCache;
}
function dedupe(hosts: string[]): string[] {
  return [...new Set(hosts.map((h) => h.replace(/\/+$/, "")))];
}

async function firstUrl(jobs: Array<() => Promise<string | null>>): Promise<string | null> {
  return new Promise((resolve) => {
    let left = jobs.length;
    let done = false;
    if (!left) { resolve(null); return; }
    for (const job of jobs) {
      job().then((v) => { if (v && !done) { done = true; resolve(v); } })
        .catch(() => {})
        .finally(() => { left -= 1; if (!left && !done) resolve(null); });
    }
  });
}

async function cobaltTry(base: string, url: string, mode: "mp4" | "mp3"): Promise<string | null> {
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 9000);
    const r = await fetch(base, {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({
        url, downloadMode: mode === "mp3" ? "audio" : "auto",
        audioFormat: "mp3", audioBitrate: "320", videoQuality: "1080", alwaysProxy: false,
      }),
      signal: ctl.signal,
    });
    clearTimeout(t);
    if (!r.ok) return null;
    const j = await r.json();
    if ((j?.status === "tunnel" || j?.status === "redirect") && typeof j.url === "string") return j.url;
    return null;
  } catch { return null; }
}

function pickPiped(j: any, mode: "mp4" | "mp3"): string | null {
  if (mode === "mp4") {
    const vids = (j?.videoStreams ?? []).filter((s: any) => s?.url);
    if (!vids.length) return null;
    const muxed = vids.filter((s: any) => s.videoOnly === false);
    const pool = muxed.length ? muxed : vids;
    pool.sort((a: any, b: any) => (Number(b.height) || 0) - (Number(a.height) || 0));
    return String(pool[0].url);
  }
  const aud = (j?.audioStreams ?? []).filter((s: any) => s?.url);
  if (!aud.length) return null;
  aud.sort((a: any, b: any) => (Number(b.bitrate) || 0) - (Number(a.bitrate) || 0));
  return String(aud[0].url);
}

async function pipedTry(base: string, id: string, mode: "mp4" | "mp3"): Promise<string | null> {
  /* direct first (fastest) — a CORS or network miss falls through to the
     read-relay chain, which fetches server-side and is CORS-proof */
  try {
    const [sig, done] = getTimeout(9000);
    const r = await fetch(`${base}/streams/${id}`, { signal: sig });
    done();
    if (r.ok) {
      const hit = pickPiped(await r.json(), mode);
      if (hit) return hit;
    }
  } catch { /* blocked or CORS-restricted — relay below */ }
  try {
    return pickPiped(await relayedJson(`${base}/streams/${id}`, 9000), mode);
  } catch { return null; }
}

function pickInvidious(j: any, mode: "mp4" | "mp3"): string | null {
  if (mode === "mp4") {
    const streams = (j?.formatStreams ?? []).filter((s: any) => s?.container === "mp4" && s.url);
    if (!streams.length) return null;
    streams.sort((a: any, b: any) => (Number(b.height) || 0) - (Number(a.height) || 0));
    return String(streams[0].url);
  }
  const audio = (j?.adaptiveFormats ?? []).filter((s: any) => s?.url && String(s.type ?? "").startsWith("audio/"));
  if (!audio.length) return null;
  const m4a = audio.find((s: any) => String(s.type).includes("audio/mp4")) ?? audio[0];
  return String(m4a.url);
}

async function invidiousTry(base: string, id: string, mode: "mp4" | "mp3"): Promise<string | null> {
  /* direct first, then the read relays — many invidious nodes omit CORS
     headers, which is exactly what the relay chain exists to solve */
  try {
    const [sig, done] = getTimeout(9000);
    const r = await fetch(`${base}/api/v1/videos/${id}`, { signal: sig });
    done();
    if (r.ok) {
      const hit = pickInvidious(await r.json(), mode);
      if (hit) return hit;
    }
  } catch { /* CORS or network — relay below */ }
  try {
    return pickInvidious(await relayedJson(`${base}/api/v1/videos/${id}`, 9000), mode);
  } catch { return null; }
}

/* ArchiveHunt converter — the /api/media function on the same Vercel
   deployment that hosts sign-in. Tried before every community source. */
const SELF_HOSTED = [
  ...(typeof location !== "undefined" && /\.vercel\.app$/.test(location.hostname)
    ? [`${location.origin}/api/media`]
    : []),
  "https://proxy-rape.vercel.app/api/media",
];

interface SelfHit { url: string; note: string }

async function selfHostedTry(watch: string, mode: "mp4" | "mp3"): Promise<{ hit: SelfHit | null; err: string | null }> {
  let definitive: string | null = null;
  let attempted = 0;
  for (const base of SELF_HOSTED) {
    attempted += 1;
    try {
      const [sig, done] = getTimeout(mode === "mp4" ? 52000 : 15000);
      const r = await fetch(base, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ url: watch, mode }),
        signal: sig,
      });
      done();
      const ct = r.headers.get("content-type") || "";
      const disposition = r.headers.get("content-disposition") || "";
      if (r.ok && (ct.includes("video/") || disposition.includes("attachment"))) {
        /* remux path — the function responded with the finished .mp4 itself */
        const blob = await r.blob();
        if (blob.size > 1024) {
          return { hit: { url: URL.createObjectURL(blob), note: "mp4 · remuxed by ArchiveHunt converter" }, err: null };
        }
      }
      const isJson = ct.includes("json");
      if (isJson) {
        const j = await r.json();
        if (j?.url) {
          const note = mode === "mp4"
            ? `mp4${j.quality ? ` · ${j.quality}` : ""} via ArchiveHunt converter`
            : `${j.container === "mp4" ? "m4a" : j.container === "webm" ? "webm audio" : "audio"} via ArchiveHunt converter`;
          return { hit: { url: String(j.url), note }, err: null };
        }
        /* reachable function answered — carry its honest reason through */
        if (j?.error) definitive = String(j.error);
        else if (!r.ok) definitive = `converter responded HTTP ${r.status}`;
      } else if (!r.ok) {
        definitive = `converter responded HTTP ${r.status}`; // function crash / platform error page
      }
      /* ok + HTML = SPA fallback page, try the next candidate */
    } catch { /* dead host or network — next candidate */ }
  }
  if (!definitive && attempted) definitive = "converter unreachable — the deploy may still be rolling out";
  return { hit: null, err: definitive };
}

/** Save a media URL as a real file — fetch to blob, then a download click.
 *  Cross-origin sources that block the fetch fall back to a normal tab. */
async function autoSave(url: string, filename: string): Promise<boolean> {
  try {
    const r = await fetch(url);
    if (!r.ok) throw new Error("bad status");
    const blob = await r.blob();
    if (blob.size < 1024) throw new Error("empty body");
    const href = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = href;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(href), 60000);
    return true;
  } catch { return false; }
}

function saveName(id: string, mode: "mp4" | "mp3", note: string): string {
  if (mode === "mp4") return `intelz-${id}.mp4`;
  if (/mp3/.test(note)) return `intelz-${id}.mp3`;
  if (/webm/.test(note)) return `intelz-${id}.webm`;
  return `intelz-${id}.m4a`;
}

export function YouTubeView() {
  const { toast, pushEvent, bumpSession, reserveLookup } = useStore();
  const [url, setUrl] = useState("");
  const [mode, setMode] = useState<"mp4" | "mp3">("mp4");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ url: string; source: string; note: string } | null>(null);
  const [failed, setFailed] = useState(false);
  const [failDetail, setFailDetail] = useState<string | null>(null);

  const id = extractYouTubeId(url);

  const fetch_ = async () => {
    if (busy) return;
    if (!id) { setFailed(true); return; }
    if (!(await reserveLookup())) return;
    setBusy(true); setFailed(false); setFailDetail(null); setResult(null);
    bumpSession();
    pushEvent("cmd", `youtube ${mode} · ${id}`);
    const watch = `https://www.youtube.com/watch?v=${id}`;

    // live directories load in parallel with the converter call — zero added latency
    const listsP = liveLists();

    // tier 1 — ArchiveHunt converter (no community instances in the path)
    const self = await selfHostedTry(watch, mode);
    let hit = self.hit?.url ?? null;
    let source = "ArchiveHunt";
    let note = self.hit?.note ?? "";

    if (!hit) {
      hit = await firstUrl(COBALT.map((base) => () => cobaltTry(base, watch, mode)));
      source = "cobalt";
      note = mode === "mp3" ? "mp3 · 320kbps via cobalt" : "mp4 · h264 via cobalt";
    }

    if (!hit) {
      const lists = await listsP;
      hit = await firstUrl(dedupe([...lists.piped, ...PIPED]).map((base) => () => pipedTry(base, id, mode)));
      source = "piped";
      note = mode === "mp3" ? "audio stream via piped — cobalt instances refused" : "mp4 via piped — cobalt instances refused";
    }

    if (!hit) {
      const lists = await listsP;
      hit = await firstUrl(dedupe([...lists.inv, ...INVIDIOUS]).map((base) => () => invidiousTry(base, id, mode)));
      source = "invidious";
      note = mode === "mp3" ? "audio stream (m4a) via invidious — cobalt + piped refused" : "mp4 via invidious — cobalt + piped refused";
    }

    if (hit) {
      setResult({ url: hit, source, note });
      pushEvent("ok", `media link resolved · ${source}`);
      if (mode === "mp3") {
        /* audio saves straight to disk — small and CORS-friendly */
        const filename = saveName(id, mode, note);
        void autoSave(hit, filename).then((ok) => {
          toast(ok ? `Download started · ${filename}` : "Direct save blocked — opened in a new tab instead",
                ok ? "ok" : "warn");
        });
      } else {
        /* mp4 opens a tab — the user downloads manually from the player */
        window.open(hit, "_blank", "noreferrer");
        toast("Opened in a new tab — use the player's download to save the MP4", "ok");
      }
    } else {
      setFailDetail(self.err);
      setFailed(true);
      pushEvent("err", "all media sources refused");
    }
    setBusy(false);
  };

  return (
    <div>
      <ViewHead title="YouTube" sub="youtube → mp4 / mp3" />

      <div>
        <Panel>
          <PanelTitle right={busy ? <Tag tone="blue">fetching…</Tag> : result ? <Tag tone="green">ready</Tag> : undefined}>fetch media</PanelTitle>
          <div className="flex flex-wrap items-end gap-3">
            <div className="flex-1 min-w-[240px]">
              <Field label="youtube link" hint={url && !id ? "invalid link" : undefined}>
                <input value={url} onChange={(e) => { setUrl(e.target.value); setFailed(false); setFailDetail(null); }} spellCheck={false}
                  placeholder="https://youtube.com/watch?v=… or youtu.be/…"
                  className={cn(inputCls, "font-mono text-[12px]", url && !id && "border-danger/50")} />
              </Field>
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="font-mono text-[10.5px] uppercase tracking-[0.16em] text-ink-400">format</span>
              <Seg value={mode} onChange={setMode} options={[{ v: "mp4" as const, label: "MP4" }, { v: "mp3" as const, label: "MP3" }]} />
            </div>
            <Btn kind="solid" onClick={fetch_} disabled={busy || !url.trim()}>
              <Clapperboard size={13} /> {busy ? "Working…" : "Fetch"}
            </Btn>
          </div>

          {failed && (
            <div className="mt-4 rounded-lg border border-blood/40 bg-blood/5 px-3.5 py-3">
              <div className="text-[12.5px] text-ink-100 font-medium">
                {id ? "All media sources refused" : "That doesn't look like a YouTube link"}
              </div>
              <div className="font-mono text-[10.5px] text-ink-400 mt-1">
                {id
                  ? (failDetail
                    ? `ArchiveHunt converter: ${failDetail} — community cobalt / piped / invidious refused too`
                    : "cobalt, piped and invidious all refused — public instances rotate fast, retry in a minute or try another network")
                  : "paste a watch, youtu.be, shorts or music link"}
              </div>
            </div>
          )}

          {result && (
            <div className="mt-4 rounded-lg border border-signal/25 bg-signal/[0.03] px-3.5 py-3 anim-fade">
              <div className="flex items-center gap-2 mb-2">
                <Tag tone="green">{result.source}</Tag>
                <span className="font-mono text-[11px] text-ink-300">{result.note}</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Btn kind="solid" onClick={async () => {
                  if (mode === "mp4") {
                    window.open(result.url, "_blank", "noreferrer");
                    toast("Opened in a new tab — use the player's download to save", "ok");
                    return;
                  }
                  const filename = saveName(id ?? "video", mode, result.note);
                  const ok = await autoSave(result.url, filename);
                  toast(ok ? `Download started · ${filename}` : "Direct save blocked — opened in a new tab instead",
                        ok ? "ok" : "warn");
                  if (!ok) window.open(result.url, "_blank", "noreferrer");
                }}>
                  <Download size={13} /> {mode === "mp4" ? "Open MP4" : "Save MP3"}
                </Btn>
                <Btn kind="line" onClick={() => navigator.clipboard?.writeText(result.url).then(() => toast("Link copied", "ok"))}>Copy link</Btn>
              </div>
              <div className="font-mono text-[9.5px] text-ink-600 mt-2 break-all">{result.url.slice(0, 120)}…</div>
            </div>
          )}
        </Panel>
      </div>
    </div>
  );
}
