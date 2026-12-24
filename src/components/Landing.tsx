import { useEffect, useRef } from "react";
import { ArrowRight } from "lucide-react";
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

  return <canvas ref={ref} className="pointer-events-none absolute inset-0 size-full" aria-hidden="true" />;
}

export default function Landing({ onEnter }: { onEnter: () => void }) {
  const { go } = useStore();
  const enter = () => { go("home"); onEnter(); };

  return (
    <div className="relative flex min-h-screen flex-col overflow-hidden bg-black text-white">
      {/* header */}
      <header className="relative z-20 flex items-center justify-between gap-4 px-5 py-4 sm:px-8">
        <Wordmark className="tracking-[-0.045em]" />
        <button
          type="button"
          onClick={enter}
          className="focusable inline-flex items-center gap-1.5 rounded-md bg-[#a8a8a8] px-3.5 py-2 text-[13px] font-medium text-black transition-colors hover:bg-[#c4c4c4] sm:px-4"
        >
          Workspace <ArrowRight size={14} />
        </button>
      </header>

      {/* hero */}
      <main className="relative flex flex-1 flex-col items-center justify-end overflow-hidden px-6 pb-[9vh] pt-8 text-center">
        <ArcGlow />
        <h1 className="relative z-10 font-serif text-[clamp(2.5rem,6.5vw,5rem)] font-normal leading-[1.04] tracking-tight text-white">
          See through<br />every alias
        </h1>
        <p className="relative z-10 mt-5 max-w-[520px] text-[14px] leading-6 text-white/60">
          Autonomous identity resolution for open-source investigations.
        </p>
        <button
          type="button"
          onClick={enter}
          className="focusable relative z-10 mt-8 inline-flex items-center gap-2 rounded-md bg-[#a8a8a8] px-5 py-2.5 text-[14px] font-medium text-black transition-all hover:bg-[#777777] hover:shadow-[0_0_28px_rgba(168,168,168,0.45)]"
        >
          Inside <ArrowRight size={15} />
        </button>
      </main>

      {/* footer */}
      <footer className="relative z-20 border-t border-white/[0.08] px-5 py-5 sm:px-8">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 sm:flex-row">
          <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-white/40">
            © 2026 OpenAggregate · Public-source research · authorized use only
          </span>
          <nav className="flex items-center gap-5 text-[12px] text-white/55" aria-label="Footer navigation">
            <button type="button" onClick={() => { go("breach"); onEnter(); }} className="transition-colors hover:text-white">Breach lookup</button>
            <a href={REPO} target="_blank" rel="noreferrer" className="transition-colors hover:text-white">About</a>
          </nav>
        </div>
      </footer>
    </div>
  );
}
