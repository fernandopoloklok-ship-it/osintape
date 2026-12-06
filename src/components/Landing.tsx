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
            <h1 className="font-disp font-bold tracking-[-0.04em] text-[clamp(2.2rem,6vw,3.8rem)] leading-none text-ink-100">
              Seeing Eye
            </h1>
            <p className="mt-3 font-mono text-[10.5px] sm:text-[11px] uppercase tracking-[0.28em] text-ink-400">
              Open-source intelligence console
            </p>
            <p className="mt-4 mx-auto max-w-[440px] text-[13.5px] leading-relaxed text-ink-300">
              Trace usernames, accounts and domains across the open web — in one place.
            </p>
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
