import { useEffect, useRef, useState } from "react";
import { createLiquid } from "../lib/liquid";
import type { LiquidHandle } from "../lib/liquid";
import reaperUrl from "../assets/reaper.jpg";

export default function LiquidBackground({ dim = 1, motion = true }: { dim?: number; motion?: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const handleRef = useRef<LiquidHandle | null>(null);
  const [fallback, setFallback] = useState(false);

  useEffect(() => {
    if (!canvasRef.current) return;
    const h = createLiquid(canvasRef.current, { dim, motion, figureUrl: reaperUrl });
    handleRef.current = h;
    if (!h.ok) setFallback(true);
    return () => { h.destroy(); handleRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => { handleRef.current?.setDim(dim); }, [dim]);
  useEffect(() => { handleRef.current?.setMotion(motion); }, [motion]);

  return (
    <div className="fixed inset-0 z-0 overflow-hidden" aria-hidden style={{ background: "#050506" }}>
      <canvas ref={canvasRef} className="w-full h-full block" />
      {fallback && (
        <>
          <div className="absolute inset-0" style={{
            background: "radial-gradient(120% 90% at 25% 15%, #0e0d10 0%, #050506 60%), radial-gradient(70% 60% at 75% 85%, #12080a 0%, transparent 60%)",
          }} />
          <img
            src={reaperUrl}
            alt=""
            className={motion ? "reaper-fallback" : "reaper-fallback reaper-static"}
            style={{ opacity: 0.7 * dim }}
          />
        </>
      )}
    </div>
  );
}