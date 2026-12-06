import { ArrowRight } from "lucide-react";
import { Wordmark, seeingEyeLogoUrl } from "./ui";
import { LandingAuth } from "./AuthPanel";
import AllSeeingEye from "./AllSeeingEye";
import LiquidBackground from "./LiquidBackground";

export default function Landing({ onEnter }: { onEnter: () => void }) {

  return (
    <div className="relative h-full overflow-hidden grain">
      {/* animated ink field */}
      <LiquidBackground dim={0.55} motion={true} />
      {/* navy scrim for legibility */}
      <div className="pointer-events-none fixed inset-0 z-[1]" style={{ background: "radial-gradient(130% 105% at 50% 40%, rgba(6,10,20,0.55) 0%, rgba(5,8,15,0.7) 55%, rgba(4,6,13,0.85) 100%)" }} />
      {/* blue glow behind the eye */}
      <div className="pointer-events-none fixed inset-0 z-[1]" style={{ background: "radial-gradient(42% 44% at 50% 46%, rgba(46,95,208,0.18) 0%, transparent 70%)" }} />

      <div className="relative z-10 h-full flex flex-col">
        {/* chrome: logo + wordmark only */}
        <header className="flex items-center justify-between px-6 sm:px-10 h-14 anim-fade" style={{ animationDelay: "0.12s" }}>
          <Wordmark />
          <img src={seeingEyeLogoUrl} alt="Seeing Eye mark" className="size-9 opacity-90" draggable={false} />
        </header>

        {/* the eye */}
        <main className="flex-1 flex flex-col items-center justify-center px-6 -mt-10">
          <AllSeeingEye size={340} className="anim-rise" style={{ animationDelay: "0.2s" }} />

          <div className="text-center anim-rise mt-9" style={{ animationDelay: "0.34s" }}>
            {/* big logo */}
            <img
              src={seeingEyeLogoUrl}
              alt="Seeing Eye"
              draggable={false}
              className="mx-auto w-[150px] sm:w-[180px] mb-6 rounded-2xl border border-ink-700"
              style={{ filter: "drop-shadow(0 0 26px rgba(46,95,208,0.35))" }}
            />
            <h1 className="font-disp font-bold tracking-[-0.04em] text-[clamp(2.6rem,7vw,5.5rem)] text-ink-100">
              Seeing Eye
            </h1>
            <p className="mt-3 font-disp font-medium text-[14px] sm:text-[16px] tracking-[0.08em] text-ink-200">
              All Seeing Eye
            </p>
          </div>

          <div className="anim-rise mt-9 flex flex-wrap items-center justify-center gap-4" style={{ animationDelay: "0.46s" }}>
            <button
              onClick={onEnter}
              className="focusable group inline-flex items-center gap-2.5 h-11 px-6 rounded-xl bg-ink-100 text-ink-950 text-[13.5px] font-semibold tracking-tight hover:bg-blood hover:text-ink-100 transition-colors cursor-pointer"
            >
              Investigate
              <ArrowRight size={15} className="transition-transform duration-200 group-hover:translate-x-1" />
            </button>
          </div>

          <div className="anim-rise mt-8" style={{ animationDelay: "0.58s" }}>
            <LandingAuth onSignedIn={onEnter} />
          </div>
        </main>
      </div>
    </div>
  );
}
