import { useEffect, useRef, useState } from "react";
import * as faceapi from "@vladmandic/face-api";
import { ScanFace, Upload, X } from "lucide-react";
import { useStore } from "../../lib/store";
import { Btn, Empty, Panel, PanelTitle, Tag } from "../ui";
import { ViewHead } from "./Shell";
import { cn } from "../../utils/cn";

/* Face Match: two photos in, one verdict out. Everything — detection,
   landmarks and the 128-d descriptor — runs in this tab; no image is ever
   uploaded, so the compare works with the network switched off. */

const MODELS_BASE = "/face-models";
let modelsPromise: Promise<void> | null = null;
function loadModels(): Promise<void> {
  if (!modelsPromise) {
    modelsPromise = (async () => {
      await Promise.all([
        faceapi.nets.tinyFaceDetector.loadFromUri(MODELS_BASE),
        faceapi.nets.faceLandmark68Net.loadFromUri(MODELS_BASE),
        faceapi.nets.faceRecognitionNet.loadFromUri(MODELS_BASE),
      ]);
      // headless / GPU-less environments fall back to the CPU backend
      const tfBackend = faceapi.tf as unknown as { setBackend(name: string): Promise<boolean> };
      const ok = await tfBackend.setBackend("webgl").catch(() => false);
      if (!ok) await tfBackend.setBackend("cpu").catch(() => {});
    })();
    modelsPromise.catch(() => { modelsPromise = null; });
  }
  return modelsPromise;
}

interface Slot {
  file: File;
  url: string;
  faces: number;
  descriptor: Float32Array | null;
}

async function describeFile(file: File): Promise<Slot> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("image failed to decode"));
      el.src = url;
    });
    const detections = await faceapi
      .detectAllFaces(img, new faceapi.TinyFaceDetectorOptions({ inputSize: 416, scoreThreshold: 0.5 }))
      .withFaceLandmarks()
      .withFaceDescriptors();
    const best = detections.length
      ? detections.reduce((a, b) => (b.detection.score > a.detection.score ? b : a))
      : null;
    return { file, url, faces: detections.length, descriptor: best ? best.descriptor : null };
  } catch (err) {
    URL.revokeObjectURL(url);
    throw err;
  }
}

type Verdict = { label: string; tone: "green" | "amber" | "red"; distance: number; similarity: number };

function judge(distance: number): Verdict {
  const similarity = Math.max(0, Math.min(1, 1 - distance));
  if (distance <= 0.45) return { label: "Likely match", tone: "green", distance, similarity };
  if (distance <= 0.6) return { label: "Inconclusive", tone: "amber", distance, similarity };
  return { label: "No match", tone: "red", distance, similarity };
}

function SlotCard({
  side, slot, busy, onPick, onClear, modelReady,
}: {
  side: "A" | "B";
  slot: Slot | null;
  busy: boolean;
  modelReady: boolean;
  onPick: (f: File) => void;
  onClear: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <div className="anim-card flex min-h-[240px] flex-col rounded-xl border border-ink-700 bg-ink-850 p-4">
      <div className="flex items-center justify-between">
        <span className="font-mono text-[10.5px] uppercase tracking-[0.18em] text-ink-400">photo {side}</span>
        {slot && (
          <button type="button" onClick={onClear} title="Clear" className="focusable rounded-md p-1 text-ink-500 hover:text-blood cursor-pointer">
            <X size={13} />
          </button>
        )}
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => { const f = e.target.files?.[0]; if (f) onPick(f); e.target.value = ""; }}
      />
      {slot ? (
        <>
          <img src={slot.url} alt={`photo ${side}`} className="mt-3 min-h-0 flex-1 rounded-lg object-contain" />
          <div className="mt-3 flex items-center gap-2">
            <span className="min-w-0 flex-1 truncate text-[11.5px] text-ink-400">{slot.file.name}</span>
            <Tag tone={slot.descriptor ? "green" : "red"}>{slot.descriptor ? `${slot.faces} face${slot.faces === 1 ? "" : "s"}` : "no face"}</Tag>
          </div>
        </>
      ) : (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={!modelReady || busy}
          className="focusable mt-3 flex flex-1 cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-ink-650 text-ink-500 transition-colors hover:border-ink-500 hover:text-ink-300 disabled:cursor-wait disabled:opacity-60"
        >
          <Upload size={20} />
          <span className="text-[12px]">{busy ? "analyzing…" : modelReady ? "choose an image" : "loading model…"}</span>
        </button>
      )}
      {slot && (
        <Btn kind="line" className="mt-2" onClick={() => inputRef.current?.click()}>Replace</Btn>
      )}
    </div>
  );
}

export function FaceMatchView() {
  const { toast, pushEvent } = useStore();
  const [modelReady, setModelReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [a, setA] = useState<Slot | null>(null);
  const [b, setB] = useState<Slot | null>(null);
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);

  // warm the models as soon as the view opens
  useEffect(() => {
    if (modelReady) return;
    let cancelled = false;
    loadModels()
      .then(() => { if (!cancelled) { setModelReady(true); pushEvent("ok", "face models ready — local compare armed"); } })
      .catch(() => { if (!cancelled) { toast("Face models failed to load from /face-models", "err"); pushEvent("err", "face model load refused"); } });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modelReady]);

  const pick = async (side: "A" | "B", f: File) => {
    setVerdict(null);
    setBusy(true);
    pushEvent("cmd", `face analyze photo ${side} · ${f.name}`);
    try {
      const slot = await describeFile(f);
      if (side === "A") { a && URL.revokeObjectURL(a.url); setA(slot); }
      else { b && URL.revokeObjectURL(b.url); setB(slot); }
      pushEvent(slot.descriptor ? "ok" : "warn", `photo ${side}: ${slot.descriptor ? "1 face embedded" : "no face detected"}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setLastError(`photo ${side}: ${msg}`);
      toast("Could not read that image", "err");
      pushEvent("err", `photo ${side} failed · ${msg}`);
    }
    setBusy(false);
  };

  const compare = () => {
    if (!a?.descriptor || !b?.descriptor) return;
    const distance = faceapi.euclideanDistance(a.descriptor, b.descriptor);
    const v = judge(distance);
    setVerdict(v);
    pushEvent(v.tone === "green" ? "ok" : "warn", `face compare → ${v.label} (${distance.toFixed(3)})`);
  };

  const ready = !!a?.descriptor && !!b?.descriptor;

  return (
    <div>
      <ViewHead
        title="Face Match"
        sub="local descriptor compare · photos never leave this device"
        right={<Tag tone={modelReady ? "green" : "amber"}>{modelReady ? "model ready" : "loading model…"}</Tag>}
      />

      <div className="grid gap-3 md:grid-cols-2">
        <SlotCard side="A" slot={a} busy={busy} modelReady={modelReady} onPick={(f) => void pick("A", f)} onClear={() => { setVerdict(null); setA(null); }} />
        <SlotCard side="B" slot={b} busy={busy} modelReady={modelReady} onPick={(f) => void pick("B", f)} onClear={() => { setVerdict(null); setB(null); }} />
      </div>

      <div className="mt-4 flex items-center gap-3">
        <Btn kind="solid" className="px-6" onClick={compare} disabled={!ready || busy}>
          <ScanFace size={14} /> Compare faces
        </Btn>
        {a && !a.descriptor && <span className="text-[11.5px] text-blood">photo A has no detectable face</span>}
        {b && !b.descriptor && <span className="text-[11.5px] text-blood">photo B has no detectable face</span>}
        {lastError && <span className="text-[11.5px] text-blood">{lastError}</span>}
      </div>

      {!verdict ? (
        <div className="mt-4">
          <Empty
            icon={<ScanFace size={26} />}
            title="No comparison yet"
            sub="load two photos, then compare — 128-d descriptors, cosine-style distance, all in this tab"
          />
        </div>
      ) : (
        <Panel className={cn("mt-4", verdict.tone === "green" && "border-signal/30", verdict.tone === "amber" && "border-amberish/30", verdict.tone === "red" && "border-blood/30")}>
          <PanelTitle right={<Tag tone={verdict.tone}>{verdict.label}</Tag>}>verdict</PanelTitle>
          <div className="flex flex-wrap items-end gap-8">
            <div>
              <div className="font-disp text-[34px] font-semibold leading-none text-white">{(verdict.similarity * 100).toFixed(1)}%</div>
              <div className="mt-1.5 text-[11px] text-ink-500">descriptor similarity</div>
            </div>
            <div>
              <div className="font-mono text-[22px] font-semibold leading-none text-ink-200">{verdict.distance.toFixed(4)}</div>
              <div className="mt-1.5 text-[11px] text-ink-500">euclidean distance</div>
            </div>
            <div className="min-w-0 flex-1 text-[11.5px] leading-relaxed text-ink-500">
              ≤ 0.45 reads as likely match · 0.45–0.60 inconclusive · &gt; 0.60 no match. Distance is between 128-d face
              descriptors from the same detector used for both photos.
            </div>
          </div>
        </Panel>
      )}
    </div>
  );
}
