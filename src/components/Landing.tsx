import { useEffect, useState } from "react";
import { ArrowRight } from "lucide-react";
import { LandingAuth } from "./AuthPanel";
import AllSeeingEye from "./AllSeeingEye";
import LiquidBackground from "./LiquidBackground";

/** Hero eye sized to the viewport so the whole landing always fits on screen. */
function useHeroEyeSize() {
  const calc = () =>
    Math.round(Math.min(300, Math.max(168, Math.min(window.innerWidth * 0.44, window.innerHeight * 0.36))));
  const [size, setSize] = useState(calc);
  useEffect(() => {
    const fn = () => setSize(calc());
    window.addEventListener("resize", fn);
    return () => window.removeEventListener("resize", fn);
  }, []);
  return size;
}

export default function Landing({ onEnter }: { onEnter: () => void }) {
  const eyeSize = useHeroEyeSize();

  return (
    <div className="relative h-full overflow-y-auto grain">
      {/* animated ink field */}
      <LiquidBackground dim={0.9} motion={true} />
      {/* navy scrim for legibility */}
      <div className="pointer-events-none fixed inset-0 z-[1]" style={{ background: "radial-gradient(130% 105% at 50% 40%, rgba(6,10,20,0.5) 0%, rgba(5,8,15,0.72) 55%, rgba(4,6,13,0.88) 100%)" }} />
      {/* blue glow behind the eye */}
      <div className="pointer-events-none fixed inset-0 z-[1]" style={{ background: "radial-gradient(42% 44% at 50% 46%, rgba(46,95,208,0.2) 0%, transparent 70%)" }} />

      <div className="relative z-10 min-h-full flex flex-col">
        {/* chrome: text wordmark only — the hero eye below is the one icon on this page */}
        <header className="flex items-center justify-between px-6 sm:px-10 h-14 anim-fade" style={{ animationDelay: "0.12s" }}>
          <span className="font-disp font-semibold uppercase tracking-[0.22em] text-[12px] text-ink-100">
            Seeing Eye
          </span>
          <span className="hidden sm:block font-mono text-[10px] uppercase tracking-[0.18em] text-ink-500">
            OSINT Console
          </span>
        </header>

        <main className="flex-1 flex flex-col items-center justify-center px-6 py-8 text-center">
          {/* the one icon */}
          <AllSeeingEye size={eyeSize} className="anim-rise" style={{ animationDelay: "0.2s" }} />

          <div className="anim-rise mt-6" style={{ animationDelay: "0.34s" }}>
            <h1 aria-label="Seeing Eye" className="seeing-wordmark font-disp font-bold text-[clamp(2.8rem,8vw,5.4rem)] leading-none">
              <span className="seeing-wordmark-first">Seeing</span>{" "}
              <span className="seeing-wordmark-eye">Eye<span aria-hidden="true" className="seeing-wordmark-dot" /></span>
            </h1>
            <div aria-hidden="true" className="mt-5 flex items-center justify-center gap-3">
              <span className="h-px w-12 bg-gradient-to-r from-transparent to-blood/60" />
              <span className="size-1 rotate-45 bg-amberish/80" />
              <span className="h-px w-12 bg-gradient-to-l from-transparent to-blood/60" />
            </div>
          </div>

          {/* primary + sign-in, one row, one button style: solid bone / dark outline */}
          <div className="anim-rise mt-8 flex flex-wrap items-center justify-center gap-2.5" style={{ animationDelay: "0.46s" }}>
            <button
              onClick={onEnter}
              className="focusable group inline-flex items-center gap-2.5 h-11 px-6 rounded-lg bg-ink-100 text-ink-950 text-[13.5px] font-semibold tracking-tight hover:bg-blood hover:text-ink-100 transition-colors cursor-pointer"
            >
              Investigate
              <ArrowRight size={15} className="transition-transform duration-200 group-hover:translate-x-1" />
            </button>
            <LandingAuth onSignedIn={onEnter} />
          </div>
        </main>
      </div>
    </div>
  );
}
