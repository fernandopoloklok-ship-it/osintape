import { useEffect, useRef } from "react";
import { ArrowRight } from "lucide-react";
import { useStore } from "../lib/store";
import { Wordmark } from "./ui";

const REPO = "https://github.com/fernandopoloklok-ship-it/osintape";

/* Reference-style backdrop: a violet horizon arc drawn into a 1/7-resolution
   buffer and scaled up with smoothing disabled, so the bloom reads as a grid
   of pixels instead of a smooth gradient. */
function ArcGlow() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const draw = () => {
      const canvas = ref.current;
      if (!canvas) return;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (!w || !h) return;
      if (canvas.width !== w) canvas.width = w;
      if (canvas.height !== h) canvas.height = h;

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
        [lh * 0.05, "rgba(245,242,255,1)"],
        [lh * 0.08, "rgba(226,220,255,0.92)"],
        [lh * 0.12, "rgba(196,181,253,0.8)"],
        [lh * 0.17, "rgba(167,139,250,0.6)"],
        [lh * 0.23, "rgba(139,92,246,0.42)"],
        [lh * 0.3, "rgba(109,40,217,0.24)"],
      ];
      for (const [width, color] of passes) {
        g.strokeStyle = color;
        g.lineWidth = width;
        g.beginPath();
        g.arc(cx, cy, r, 0, Math.PI * 2);
        g.stroke();
      }

      // brighten the crown of the arc — radius tied to buffer height so the
      // hotspot stays on the band instead of washing the headline zone
      const crown = g.createRadialGradient(lw / 2, lh * 0.13, 0, lw / 2, lh * 0.13, lh * 0.32);
      crown.addColorStop(0, "rgba(240,236,255,0.5)");
      crown.addColorStop(0.5, "rgba(196,181,253,0.15)");
      crown.addColorStop(1, "rgba(0,0,0,0)");
      g.globalCompositeOperation = "lighter";
      g.fillStyle = crown;
      g.fillRect(0, 0, lw, lh);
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

    draw();
    window.addEventListener("resize", draw);
    return () => window.removeEventListener("resize", draw);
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
        <div className="flex items-center gap-2.5">
          <a
            href={`${REPO}/issues`}
            target="_blank"
            rel="noreferrer"
            className="focusable rounded-md border border-white/15 px-3.5 py-2 text-[13px] text-white/85 transition-colors hover:border-white/30 hover:bg-white/[.06] sm:px-4"
          >
            Contact
          </a>
          <button
            type="button"
            onClick={enter}
            className="focusable inline-flex items-center gap-1.5 rounded-md bg-[#8b5cf6] px-3.5 py-2 text-[13px] font-medium text-white transition-colors hover:bg-[#7c3aed] sm:px-4"
          >
            Workspace <ArrowRight size={14} />
          </button>
        </div>
      </header>

      {/* hero */}
      <main className="relative flex flex-1 flex-col items-center justify-end overflow-hidden px-6 pb-[9vh] pt-8 text-center">
        <ArcGlow />
        <h1 className="relative z-10 font-serif text-[clamp(2.5rem,6.5vw,5rem)] font-normal leading-[1.04] tracking-tight text-white">
          Find anyone<br />behind any account
        </h1>
        <p className="relative z-10 mt-5 max-w-[520px] text-[14px] leading-6 text-white/60">
          Autonomous identity resolution for open-source investigations.
        </p>
        <button
          type="button"
          onClick={enter}
          className="focusable relative z-10 mt-8 inline-flex items-center gap-2 rounded-md bg-[#8b5cf6] px-5 py-2.5 text-[14px] font-medium text-white transition-all hover:bg-[#7c3aed] hover:shadow-[0_0_28px_rgba(139,92,246,0.45)]"
        >
          Access workspace <ArrowRight size={15} />
        </button>
        <p className="relative z-10 mt-4 font-mono text-[10px] text-white/40">
          60 lookups/day · Intel Agent: 10/day · ownership access is unlimited
        </p>
      </main>

      {/* footer */}
      <footer className="relative z-20 border-t border-white/[0.08] px-5 py-5 sm:px-8">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-3 sm:flex-row">
          <span className="font-mono text-[10px] uppercase tracking-[0.16em] text-white/40">
            © 2026 InfoSight · Public-source research · authorized use only
          </span>
          <nav className="flex items-center gap-5 text-[12px] text-white/55" aria-label="Footer navigation">
            <button type="button" onClick={() => { go("breach"); onEnter(); }} className="transition-colors hover:text-white">Breach lookup</button>
            <a href={REPO} target="_blank" rel="noreferrer" className="transition-colors hover:text-white">About</a>
            <a href={`${REPO}/issues`} target="_blank" rel="noreferrer" className="transition-colors hover:text-white">Contact</a>
          </nav>
        </div>
      </footer>
    </div>
  );
}
