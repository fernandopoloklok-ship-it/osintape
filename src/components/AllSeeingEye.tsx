import { useEffect, useRef } from "react";
import eyeUrl from "../assets/eye.png";

/**
 * All Seeing Eye — the eye graphic whose pupil is never still.
 * The drawn pupil was cut from eye.png; a DOM pupil + gold catchlight
 * ease toward the cursor, and when the cursor is idle the pupil keeps
 * drifting around the iris on its own.
 */
export default function AllSeeingEye({ size = 300, className, style }: { size?: number; className?: string; style?: React.CSSProperties }) {
  const ref = useRef<HTMLDivElement>(null);
  const pupil = useRef({ x: 0, y: 0 });
  const target = useRef({ x: 0, y: 0 });
  const mouseAt = useRef(0); // last mousemove timestamp
  const raf = useRef<number>(0);

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      const el = ref.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const ix = rect.left + rect.width * 0.5;
      const iy = rect.top + rect.height * 0.45;
      let dx = e.clientX - ix;
      let dy = e.clientY - iy;
      const dist = Math.hypot(dx, dy);
      // clamp to iris radius
      const max = rect.width * 0.11;
      if (dist > max) { dx = dx / dist * max; dy = dy / dist * max; }
      target.current = { x: dx, y: dy };
      mouseAt.current = performance.now();
    };
    const tick = () => {
      const now = performance.now();
      const idle = now - mouseAt.current > 900; // cursor left us
      const rect = ref.current?.getBoundingClientRect();
      const max = rect ? rect.width * 0.11 : size * 0.11;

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

  return (
    <div
      ref={ref}
      data-pupil
      className={className ?? "relative"}
      style={{ width: size, height: size * (280 / 260), ["--px" as string]: "0px", ["--py" as string]: "0px", ...style }}
    >
      {/* pulsing blue aura behind the eye */}
      <div className="pointer-events-none absolute inset-[-16%] rounded-full anim-aura"
        style={{ background: "radial-gradient(circle, rgba(46,95,208,0.3) 0%, rgba(46,95,208,0.1) 45%, transparent 70%)" }} />
      <img
        src={eyeUrl}
        alt="The All Seeing Eye"
        draggable={false}
        className="relative z-10 h-full w-full select-none"
        style={{ filter: "contrast(1.05) saturate(0.9) drop-shadow(0 0 18px rgba(46,95,208,0.4))" }}
      />
      <style>{`
        [data-pupil] .seeing-pupil { transform: translate(calc(var(--px, 0px)), calc(var(--py, 0px))); transition: transform 90ms linear; }
        [data-pupil] .seeing-catchlight { transform: translate(calc(var(--px, 0px) + var(--clx)), calc(var(--py, 0px) + var(--cly))); transition: transform 90ms linear; }
        @keyframes aura { 0%, 100% { opacity: .55; transform: scale(1); } 50% { opacity: 1; transform: scale(1.12); } }
        .anim-aura { animation: aura 4.2s ease-in-out infinite; }
      `}</style>
      <div className="pointer-events-none absolute z-20 seeing-pupil" style={{
        width: size * 0.07,
        height: size * 0.07,
        borderRadius: "50%",
        left: `calc(50% - ${size * 0.035}px)`,
        top: `calc(45% - ${size * 0.035}px)`,
        background: "radial-gradient(circle at 35% 35%, #0a1226 0%, #04060d 55%, #010205 100%)",
        boxShadow: `0 0 ${size * 0.045}px rgba(46,95,208,0.6), inset 0 0 ${size * 0.03}px rgba(217,161,60,0.25)`,
      }} />
      {/* gold iris catchlight that follows too */}
      <div className="pointer-events-none absolute z-20 seeing-catchlight" style={{
        width: size * 0.018,
        height: size * 0.018,
        borderRadius: "50%",
        left: `calc(50% - ${size * 0.009}px)`,
        top: `calc(45% - ${size * 0.009}px)`,
        ["--clx" as string]: `${size * 0.022}px`,
        ["--cly" as string]: `-${size * 0.024}px`,
        background: "rgba(240,220,170,0.85)",
      }} />
    </div>
  );
}
