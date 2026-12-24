import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { ArrowRight, Bot, Search, ShieldAlert } from "lucide-react";
import { useStore } from "../lib/store";
import { Wordmark } from "./ui";

const REPO = "https://github.com/fernandopoloklok-ship-it/osintape";

/* Reference-style backdrop: a grayscale horizon arc drawn into a 1/7-resolution
   buffer and scaled up with smoothing disabled, so the bloom reads as a grid
   of pixels instead of a smooth gradient. The ring is alive: the crown
   breathes, a specular highlight sweeps along the band, and each pass
   shimmers slightly — all at buffer resolution, so the frame stays cheap. */
function ArcGlow() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;

    const draw = (time: number) => {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (!w || !h) return;
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== h) canvas.height = h;

      const t = time / 1000;
      const scale = 7;
      const lw = Math.ceil(w / scale);
      const lh = Math.ceil(h / scale);
      const buf = document.createElement("canvas");
      buf.width = lw;
      buf.height = lh;
      const g = buf.getContext("2d");
      if (!g) return;

      // horizon ring: center below the canvas, luminous band across the top.
      // Transparent buffer so the page black shows through and the pixel grid
      // can be clipped to the glow only.
      const cx = lw / 2;
      const cy = lh * 1.15;
      const r = lh * 1.0;
      const passes: Array<[number, string]> = [
        [lh * 0.05, "245,245,245"],
        [lh * 0.08, "226,226,226"],
        [lh * 0.12, "196,196,196"],
        [lh * 0.17, "167,167,167"],
        [lh * 0.23, "168,168,168"],
        [lh * 0.3, "109,109,109"],
      ];
      const baseAlpha = [1, 0.92, 0.8, 0.6, 0.42, 0.24];
      passes.forEach(([width, rgb], i) => {
        // ±6% shimmer, phase-shifted per pass so the band ripples gently
        const shimmer = 1 + 0.06 * Math.sin(t * 1.4 + i * 0.9);
        g.strokeStyle = `rgba(${rgb},${Math.min(1, baseAlpha[i] * shimmer).toFixed(3)})`;
        g.lineWidth = width;
        g.beginPath();
        g.arc(cx, cy, r, 0, Math.PI * 2);
        g.stroke();
      });

      // crown hotspot — breathes between 0.36 and 0.58 on a slow sine
      const crownAlpha = 0.47 + 0.11 * Math.sin(t * 0.9);
      const crownR = lh * (0.32 + 0.015 * Math.sin(t * 0.7 + 1.2));
      const crown = g.createRadialGradient(lw / 2, lh * 0.13, 0, lw / 2, lh * 0.13, crownR);
      crown.addColorStop(0, `rgba(240,240,240,${crownAlpha.toFixed(3)})`);
      crown.addColorStop(0.5, `rgba(196,196,196,${(crownAlpha * 0.3).toFixed(3)})`);
      crown.addColorStop(1, "rgba(0,0,0,0)");
      g.globalCompositeOperation = "lighter";
      g.fillStyle = crown;
      g.fillRect(0, 0, lw, lh);

      // specular sweep: a bright segment travelling around the ring
      const sweep = (t * 0.22) % 1;
      const a0 = Math.PI * (1 + sweep * 0.9) - Math.PI * 0.45;
      const grad = g.createLinearGradient(0, 0, lw, 0);
      grad.addColorStop(0, "rgba(255,255,255,0)");
      grad.addColorStop(0.5, "rgba(255,255,255,0.5)");
      grad.addColorStop(1, "rgba(255,255,255,0)");
      g.strokeStyle = grad;
      g.globalAlpha = 0.55;
      g.lineWidth = lh * 0.06;
      g.beginPath();
      g.arc(cx, cy, r, a0, a0 + Math.PI * 0.5);
      g.stroke();
      g.globalAlpha = 1;
      g.globalCompositeOperation = "source-over";

      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(buf, 0, 0, w, h);

      // faint grid between the pixels — only where the glow painted
      ctx.globalCompositeOperation = "source-atop";
      ctx.strokeStyle = "rgba(255,255,255,0.05)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = scale; x < w; x += scale) { ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, h); }
      for (let y = scale; y < h; y += scale) { ctx.moveTo(0, y + 0.5); ctx.lineTo(w, y + 0.5); }
      ctx.stroke();
      ctx.globalCompositeOperation = "source-over";
    };

    const onResize = () => draw(reduced ? 0 : performance.now());
    window.addEventListener("resize", onResize);
    if (reduced) {
      draw(0);
      return () => window.removeEventListener("resize", onResize);
    }
    const loop = (time: number) => {
      draw(time);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
    };
  }, []);

  return <canvas ref={ref} className="oa-arc-glow pointer-events-none absolute inset-0 size-full" aria-hidden="true" />;
}

const LANDING_SHORTCUTS = [
  { label: "Search", detail: "Find public profiles", view: "search", icon: Search },
  { label: "Intel Agent", detail: "Ask across sources", view: "agent", icon: Bot },
  { label: "Breach lookup", detail: "Review exposure", view: "breach", icon: ShieldAlert },
] as const;

export default function Landing({ onEnter }: { onEnter: () => void }) {
  const { go } = useStore();
  const [leaving, setLeaving] = useState(false);
  const leavingRef = useRef(false);
  const timerRef = useRef<number | null>(null);
  const sceneRef = useRef<HTMLDivElement>(null);

  useEffect(() => () => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
  }, []);

  const enter = (destination = "home") => {
    if (leavingRef.current) return;
    leavingRef.current = true;
    go(destination);
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      onEnter();
      return;
    }
    setLeaving(true);
    timerRef.current = window.setTimeout(onEnter, 420);
  };

  const trackPointer = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "touch" || !sceneRef.current) return;
    const bounds = sceneRef.current.getBoundingClientRect();
    const x = Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width));
    const y = Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height));
    sceneRef.current.style.setProperty("--oa-pointer-x", `${(x * 100).toFixed(1)}%`);
    sceneRef.current.style.setProperty("--oa-pointer-y", `${(y * 100).toFixed(1)}%`);
    sceneRef.current.style.setProperty("--oa-drift-x", `${((x - 0.5) * 14).toFixed(1)}px`);
    sceneRef.current.style.setProperty("--oa-drift-y", `${((y - 0.5) * 10).toFixed(1)}px`);
  };

  const resetPointer = () => {
    if (!sceneRef.current) return;
    sceneRef.current.style.setProperty("--oa-pointer-x", "50%");
    sceneRef.current.style.setProperty("--oa-pointer-y", "42%");
    sceneRef.current.style.setProperty("--oa-drift-x", "0px");
    sceneRef.current.style.setProperty("--oa-drift-y", "0px");
  };

  return (
    <div ref={sceneRef} onPointerMove={trackPointer} onPointerLeave={resetPointer} className={`oa-landing-scene relative flex min-h-screen flex-col overflow-hidden bg-black text-white${leaving ? " is-leaving" : ""}`}>
      {/* header */}
      <header className="oa-landing-header relative z-20 flex items-center justify-between gap-4 px-5 py-4 sm:px-8">
        <Wordmark className="tracking-[-0.045em]" />
        <button
          type="button"
          onClick={() => enter()}
          disabled={leaving}
          className="oa-landing-nav-cta focusable group inline-flex items-center gap-1.5 rounded-md bg-[#a8a8a8] px-3.5 py-2 text-[13px] font-medium text-black transition-colors hover:bg-[#c4c4c4] disabled:pointer-events-none sm:px-4"
        >
          Workspace <ArrowRight size={14} className="oa-arrow-nudge" />
        </button>
      </header>

      {/* hero */}
      <main className="oa-landing-hero relative flex flex-1 flex-col items-center justify-end overflow-hidden px-6 pb-[6vh] pt-8 text-center">
        <ArcGlow />
        <h1 className="relative z-10 font-serif text-[clamp(2.5rem,6.5vw,5rem)] font-normal leading-[1.04] tracking-tight text-white">
          See through<br />every alias
        </h1>
        <p className="relative z-10 mt-5 max-w-[520px] text-[14px] leading-6 text-white/60">
          Autonomous identity resolution for open-source investigations.
        </p>
        <button
          type="button"
          onClick={() => enter()}
          disabled={leaving}
          className="oa-hero-cta focusable group relative z-10 mt-8 inline-flex items-center gap-2 rounded-md bg-[#a8a8a8] px-5 py-2.5 text-[14px] font-medium text-black transition-all hover:bg-[#c4c4c4] disabled:pointer-events-none"
        >
          Enter workspace <ArrowRight size={15} className="oa-arrow-nudge" />
        </button>
        <div className="oa-landing-shortcuts relative z-10 mt-8 grid w-full max-w-[660px] grid-cols-1 gap-2.5 sm:grid-cols-3" aria-label="Explore research tools">
          {LANDING_SHORTCUTS.map(({ label, detail, view, icon: Icon }) => (
            <button
              key={view}
              type="button"
              onClick={() => enter(view)}
              disabled={leaving}
              className="oa-landing-shortcut focusable group flex min-h-[62px] items-center gap-3 rounded-xl border border-white/[.09] bg-white/[.025] px-4 py-3 text-left transition-colors hover:border-white/[.2] hover:bg-white/[.06] disabled:pointer-events-none"
            >
              <span className="grid size-9 shrink-0 place-items-center rounded-lg border border-white/[.09] bg-white/[.04] text-ink-200 transition-colors group-hover:border-white/[.18] group-hover:bg-white/[.08]">
                <Icon size={15} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[12px] font-medium text-ink-100">{label}</span>
                <span className="mt-0.5 block text-[10px] text-ink-500">{detail}</span>
              </span>
              <ArrowRight size={13} className="oa-shortcut-arrow shrink-0 text-ink-500 transition-colors group-hover:text-white" />
            </button>
          ))}
        </div>
      </main>

      {/* footer */}
      <footer className="oa-landing-footer relative z-20 border-t border-white/[0.08] px-5 py-5 sm:px-8">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 sm:flex-row">
          <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-white/40">
            © 2026 OpenAggregate · Public-source research · authorized use only
          </span>
          <nav className="flex items-center gap-5 text-[12px] text-white/55" aria-label="Footer navigation">
            <button type="button" onClick={() => enter("breach")} disabled={leaving} className="transition-colors hover:text-white disabled:pointer-events-none">Breach lookup</button>
            <a href={REPO} target="_blank" rel="noreferrer" className="transition-colors hover:text-white">About</a>
          </nav>
        </div>
      </footer>
    </div>
  );
}
