import { ArrowRight } from "lucide-react";
import LiquidBackground from "./LiquidBackground";
import { Wordmark, fisLogoUrl, fisBackgroundUrl } from "./ui";
import { useStore } from "../lib/store";
import { LandingAuth } from "./AuthPanel";

export default function Landing({ onEnter }: { onEnter: () => void }) {
  const { motion } = useStore();

  return (
    <div className="relative h-full overflow-hidden grain">
      <LiquidBackground dim={1} motion={motion} />
      {/* the background image, full-bleed */}
      <div className="pointer-events-none fixed inset-0 z-[1]">
        <img src={fisBackgroundUrl} alt="" draggable={false} className="w-full h-full object-cover" />
      </div>
      {/* legibility scrim — keeps text readable over any background */}
      <div className="pointer-events-none fixed inset-0 z-[1]" style={{ background: "linear-gradient(90deg, rgba(5,5,6,0.72) 0%, rgba(5,5,6,0.42) 46%, rgba(5,5,6,0.28) 100%)" }} />
      {/* soft vignette */}
      <div className="pointer-events-none fixed inset-0 z-[1]" style={{ background: "radial-gradient(130% 105% at 42% 42%, transparent 52%, rgba(0,0,0,0.5) 100%)" }} />

      <div className="relative z-10 h-full flex flex-col">
        {/* chrome: wordmark only */}
        <header className="flex items-center px-6 sm:px-10 h-14 anim-fade" style={{ animationDelay: "0.12s" }}>
          <Wordmark />
        </header>

        {/* one quiet block */}
        <main className="flex-1 flex flex-col justify-center px-6 sm:px-14 lg:px-24 -mt-6">
          <div className="max-w-[600px]">
            <img
              src={fisLogoUrl}
              alt="the FIS logo"
              draggable={false}
              className="anim-rise size-[68px] sm:size-[76px] rounded-2xl border border-ink-700 mb-7"
              style={{ animationDelay: "0.18s" }}
            />

            <h1
              className="anim-rise font-disp font-bold tracking-[-0.04em] text-[clamp(2.9rem,8vw,6.75rem)] text-ink-100"
              style={{ animationDelay: "0.3s" }}
            >
              FIS
            </h1>

            <p className="anim-rise mt-4 font-disp font-medium text-[14px] sm:text-[16px] tracking-[0.06em] text-ink-200" style={{ animationDelay: "0.42s" }}>
              Federal Info Station
            </p>

            <div className="anim-rise mt-8" style={{ animationDelay: "0.54s" }}>
              <button
                onClick={onEnter}
                className="focusable group inline-flex items-center gap-2.5 h-11 px-6 rounded-xl bg-ink-100 text-ink-950 text-[13.5px] font-semibold tracking-tight hover:bg-blood hover:text-ink-100 transition-colors cursor-pointer"
              >
                Investigate
                <ArrowRight size={15} className="transition-transform duration-200 group-hover:translate-x-1" />
              </button>
            </div>

            <div className="anim-rise mt-7" style={{ animationDelay: "0.66s" }}>
              <LandingAuth onSignedIn={onEnter} />
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
