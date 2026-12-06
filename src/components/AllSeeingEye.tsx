import { useEffect, useId, useRef } from "react";

/**
 * All Seeing Eye — the single hero icon of the landing page.
 *
 * Drawn as a clean inline SVG in the site's own palette (deep navy fill,
 * federal-gold stroke, federal-blue rays) so it sits transparently on the
 * liquid background — no stock-photo rectangle, no watermark. The DOM
 * pupil + gold catchlight ease toward the cursor, and when the cursor is
 * idle the pupil keeps drifting around the iris on its own.
 *
 * Geometry (viewBox 280×260): eye centre at (140, 150) ≈ 50% × 57.7%,
 * iris radius 25 units. The pupil overlay and the mouse tracking below
 * are both derived from those numbers — keep them in sync.
 */
const EYE_CY = 150 / 260; // eye centre, as a fraction of the height
const IRIS_R = 25 / 280; // iris radius, as a fraction of the width
const TRI = "M140 14 L256 236 L24 236 Z";
const TRI_INNER = "M140 38 L232 224 L48 224 Z";
const ALMOND = "M54 150 Q140 94 226 150 Q140 206 54 150 Z";

export default function AllSeeingEye({ size = 300, className, style }: { size?: number; className?: string; style?: React.CSSProperties }) {
  const ref = useRef<HTMLDivElement>(null);
  const pupil = useRef({ x: 0, y: 0 });
  const target = useRef({ x: 0, y: 0 });
  const mouseAt = useRef(0); // last mousemove timestamp
  const raf = useRef<number>(0);
  const clipId = useId().replace(/[^a-zA-Z0-9]/g, "");
  const irisId = `${clipId}iris`;

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      const el = ref.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const ix = rect.left + rect.width * 0.5;
      const iy = rect.top + rect.height * EYE_CY;
      let dx = e.clientX - ix;
      let dy = e.clientY - iy;
      const dist = Math.hypot(dx, dy);
      // clamp so the pupil stays inside the iris ring
      const max = rect.width * (IRIS_R - 0.0425);
      if (dist > max) { dx = dx / dist * max; dy = dy / dist * max; }
      target.current = { x: dx, y: dy };
      mouseAt.current = performance.now();
    };
    const tick = () => {
      const now = performance.now();
      const idle = now - mouseAt.current > 900; // cursor left us
      const rect = ref.current?.getBoundingClientRect();
      const max = rect ? rect.width * (IRIS_R - 0.0425) : size * (IRIS_R - 0.0425);

      if (idle) {
        // autonomous drift — slow lissajous wander inside the iris
        const t = now / 1000;
        const r = max * 0.55;
        target.current = {
          x: Math.sin(t * 0.7) * r + Math.sin(t * 1.9) * r * 0.25,
          y: Math.sin(t * 0.47 + 1.3) * r + Math.cos(t * 1.4) * r * 0.25,
        };
      }

      // ease toward target
      const cur = pupil.current;
      const nx = cur.x + (target.current.x - cur.x) * 0.1;
      const ny = cur.y + (target.current.y - cur.y) * 0.1;
      pupil.current = { x: nx, y: ny };
      const el = ref.current;
      if (el) {
        el.style.setProperty("--px", `${nx}px`);
        el.style.setProperty("--py", `${ny}px`);
      }
      raf.current = requestAnimationFrame(tick);
    };
    window.addEventListener("mousemove", onMove);
    raf.current = requestAnimationFrame(tick);
    return () => {
      window.removeEventListener("mousemove", onMove);
      cancelAnimationFrame(raf.current);
    };
  }, [size]);

  /* sunburst rays behind the eye, clipped to the triangle */
  const rays: React.ReactNode[] = [];
  for (let i = 0; i < 36; i++) {
    const a = (i * 10 * Math.PI) / 180;
    const r1 = 38;
    const r2 = i % 2 === 0 ? 122 : 86;
    rays.push(
      <line
        key={i}
        x1={140 + Math.cos(a) * r1} y1={150 + Math.sin(a) * r1}
        x2={140 + Math.cos(a) * r2} y2={150 + Math.sin(a) * r2}
        stroke="#2e5fd0" strokeOpacity={0.3} strokeWidth={2} strokeLinecap="round"
      />,
    );
  }

  const pupilSize = size * 0.085;

  return (
    <div
      ref={ref}
      data-pupil
      className={className ?? "relative"}
      style={{ width: size, height: size * (260 / 280), ["--px" as string]: "0px", ["--py" as string]: "0px", ...style }}
    >
      {/* pulsing blue aura behind the eye */}
      <div className="pointer-events-none absolute inset-[-16%] rounded-full anim-aura"
        style={{ background: "radial-gradient(circle, rgba(46,95,208,0.3) 0%, rgba(46,95,208,0.1) 45%, transparent 70%)" }} />
      <svg
        viewBox="0 0 280 260"
        role="img" aria-label="The All Seeing Eye"
        className="relative z-10 h-full w-full select-none"
        style={{ filter: "drop-shadow(0 0 18px rgba(46,95,208,0.35))" }}
      >
        <defs>
          <clipPath id={clipId}><path d={TRI} /></clipPath>
          <radialGradient id={irisId}>
            <stop offset="0%" stopColor="#04060d" />
            <stop offset="62%" stopColor="#193975" />
            <stop offset="82%" stopColor="#729fd7" />
            <stop offset="100%" stopColor="#102442" />
          </radialGradient>
        </defs>
        {/* Fine registration marks give the emblem an engraved instrument feel. */}
        <g fill="none" stroke="#729fd7" strokeOpacity={0.4} strokeWidth={0.8}>
          <path d="M130 6 H120 V18 M150 6 H160 V18 M14 224 V246 H36 M266 224 V246 H244" />
          <path d="M140 0 V5 M4 236 H12 M268 236 H276 M128 246 H152" />
        </g>
        <path d={TRI} fill="#0a1120" stroke="#d9a13c" strokeWidth={3} strokeLinejoin="round" />
        <g clipPath={`url(#${clipId})`}>
          {rays}
          <path d={TRI_INNER} fill="none" stroke="#d9a13c" strokeOpacity={0.45} strokeWidth={1.5} strokeLinejoin="round" />
        </g>
        {/* gold diamond at the apex */}
        <path d="M140 56 l6 9 -6 9 -6 -9 Z" fill="#d9a13c" />
        {/* the eye */}
        <path d="M84 124 Q140 88 196 124" fill="none" stroke="#8a97ae" strokeOpacity={0.6} strokeWidth={1.5} />
        <path d={ALMOND} fill="rgba(46,95,208,0.14)" stroke="#c9d6ee" strokeWidth={2.5} strokeLinejoin="round" />
        <circle cx={140} cy={150} r={25} fill={`url(#${irisId})`} stroke="#d9a13c" strokeWidth={2} />
        {Array.from({ length: 48 }, (_, i) => {
          const a = i * Math.PI / 24;
          return <line key={`iris-${i}`} x1={140 + Math.cos(a) * 15} y1={150 + Math.sin(a) * 15} x2={140 + Math.cos(a) * 23} y2={150 + Math.sin(a) * 23} stroke={i % 4 === 0 ? "#d9a13c" : "#a3c5ed"} strokeOpacity={0.55} strokeWidth={0.65} />;
        })}
        <path d="M80 181 Q140 215 200 181 M101 194 Q140 214 179 194" fill="none" stroke="#729fd7" strokeOpacity={0.35} strokeWidth={0.8} />
        <circle cx={140} cy={150} r={19} fill="none" stroke="#7d95a8" strokeOpacity={0.7} strokeWidth={1.2} strokeDasharray="2 5" />
      </svg>
      <style>{`
        [data-pupil] .seeing-pupil { transform: translate(calc(var(--px, 0px)), calc(var(--py, 0px))); transition: transform 90ms linear; }
        [data-pupil] .seeing-catchlight { transform: translate(calc(var(--px, 0px) + var(--clx)), calc(var(--py, 0px) + var(--cly))); transition: transform 90ms linear; }
        @keyframes aura { 0%, 100% { opacity: .55; transform: scale(1); } 50% { opacity: 1; transform: scale(1.12); } }
        .anim-aura { animation: aura 4.2s ease-in-out infinite; }
      `}</style>
      <div className="pointer-events-none absolute z-20 seeing-pupil" style={{
        width: pupilSize,
        height: pupilSize,
        borderRadius: "50%",
        left: `calc(50% - ${pupilSize / 2}px)`,
        top: `calc(${(EYE_CY * 100).toFixed(2)}% - ${pupilSize / 2}px)`,
        background: "radial-gradient(circle at 35% 35%, #0a1226 0%, #04060d 55%, #010205 100%)",
        boxShadow: `0 0 ${size * 0.045}px rgba(46,95,208,0.6), inset 0 0 ${size * 0.03}px rgba(217,161,60,0.25)`,
      }} />
      {/* gold iris catchlight that follows too */}
      <div className="pointer-events-none absolute z-20 seeing-catchlight" style={{
        width: size * 0.018,
        height: size * 0.018,
        borderRadius: "50%",
        left: `calc(50% - ${size * 0.009}px)`,
        top: `calc(${(EYE_CY * 100).toFixed(2)}% - ${size * 0.009}px)`,
        ["--clx" as string]: `${size * 0.02}px`,
        ["--cly" as string]: `-${size * 0.022}px`,
        background: "rgba(240,220,170,0.85)",
      }} />
    </div>
  );
}
