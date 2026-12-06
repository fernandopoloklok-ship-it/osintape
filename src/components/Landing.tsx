import { ArrowRight } from "lucide-react";
import { Wordmark, aseLogoUrl, aseBackgroundUrl } from "./ui";
import { LandingAuth } from "./AuthPanel";

export default function Landing({ onEnter }: { onEnter: () => void }) {

  return (
    <div className="relative h-full overflow-hidden grain">
      {/* the ASE background, full-bleed — tone-mapped into the theme */}
      <div className="pointer-events-none fixed inset-0 z-[1]">
        <img
          src={aseBackgroundUrl}
          alt=""
          draggable={false}
          className="ase-scene w-full h-full object-cover"
          style={{ filter: "brightness(0.78) contrast(1.06) saturate(1.12)" }}
        />
      </div>
      {/* theme-blue legibility scrim — keeps text readable over the scene */}
      <div className="pointer-events-none fixed inset-0 z-[1]" style={{ background: "linear-gradient(90deg, rgba(4,6,13,0.82) 0%, rgba(6,10,20,0.52) 46%, rgba(8,12,24,0.34) 100%)" }} />
      {/* soft vignette */}
      <div className="pointer-events-none fixed inset-0 z-[1]" style={{ background: "radial-gradient(130% 105% at 42% 42%, transparent 52%, rgba(2,4,10,0.6) 100%)" }} />

      <div className="relative z-10 h-full flex flex-col">
        {/* chrome: wordmark only */}
        <header className="flex items-center px-6 sm:px-10 h-14 anim-fade" style={{ animationDelay: "0.12s" }}>
          <Wordmark />
        </header>

        {/* one quiet block */}
        <main className="flex-1 flex flex-col justify-center px-6 sm:px-14 lg:px-24 -mt-6">
          <div className="max-w-[600px]">
            <img
              src={aseLogoUrl}
              alt="the ASE logo"
              draggable={false}
              className="anim-rise size-[68px] sm:size-[76px] rounded-2xl border border-ink-700 mb-7"
              style={{ animationDelay: "0.18s", filter: "drop-shadow(0 0 22px rgba(46,95,208,0.35))" }}
            />

            <h1
              className="anim-rise font-disp font-bold tracking-[-0.04em] text-[clamp(2.9rem,8vw,6.75rem)] text-ink-100"
              style={{ animationDelay: "0.3s" }}
            >
              ASE
            </h1>

            <p className="anim-rise mt-4 font-disp font-medium text-[14px] sm:text-[16px] tracking-[0.06em] text-ink-200" style={{ animationDelay: "0.42s" }}>
              All Seeing Eye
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
