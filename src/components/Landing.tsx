import { ArrowRight } from "lucide-react";
import LiquidBackground from "./LiquidBackground";
import { Wordmark, federalBadgeUrl } from "./ui";
import { useStore } from "../lib/store";
import { LandingAuth } from "./AuthPanel";

/* official federal field — deep navy, stars, and the shield emblem behind the hero */
const STARFIELD =
  "radial-gradient(1.5px 1.5px at 12% 22%, #e7e3d730, transparent)," +
  "radial-gradient(1px 1px at 28% 68%, #e7e3d724, transparent)," +
  "radial-gradient(1.5px 1.5px at 44% 14%, #e7e3d726, transparent)," +
  "radial-gradient(1px 1px at 62% 58%, #e7e3d722, transparent)," +
  "radial-gradient(1.5px 1.5px at 78% 26%, #e7e3d728, transparent)," +
  "radial-gradient(1px 1px at 88% 72%, #e7e3d722, transparent)," +
  "radial-gradient(1.5px 1.5px at 8% 82%, #e7e3d720, transparent)," +
  "radial-gradient(1px 1px at 55% 84%, #e7e3d71c, transparent)," +
  "radial-gradient(1.5px 1.5px at 92% 12%, #e7e3d724, transparent)," +
  "radial-gradient(1px 1px at 34% 44%, #e7e3d71e, transparent)";

export default function Landing({ onEnter }: { onEnter: () => void }) {
  const { motion } = useStore();

  return (
    <div className="relative h-full overflow-hidden grain">
      <LiquidBackground dim={1} motion={motion} />
      {/* federal field: deep navy base */}
      <div className="pointer-events-none fixed inset-0 z-[1]" style={{ background: "radial-gradient(135% 100% at 50% -10%, #0e1830 0%, #090d18 42%, #04050a 100%)" }} />
      {/* federal field: stars */}
      <div className="pointer-events-none fixed inset-0 z-[1]" style={{ backgroundImage: STARFIELD }} />
      {/* federal field: the shield emblem, large and faint behind the hero */}
      <img
        src={federalBadgeUrl}
        alt=""
        draggable={false}
        className="pointer-events-none fixed z-[1] left-1/2 top-[46%] w-[min(92vw,620px)] -translate-x-1/2 -translate-y-1/2 opacity-[0.07]"
        style={{ filter: "drop-shadow(0 0 90px rgba(217,161,60,0.14))" }}
      />
      {/* gold horizon glow */}
      <div className="pointer-events-none fixed inset-x-0 top-0 z-[1] h-40" style={{ background: "linear-gradient(to bottom, rgba(217,161,60,0.08), transparent)" }} />
      {/* soft vignette */}
      <div className="pointer-events-none fixed inset-0 z-[1]" style={{ background: "radial-gradient(130% 105% at 42% 42%, transparent 52%, rgba(0,0,0,0.45) 100%)" }} />
      {/* reading scrim */}
      <div className="pointer-events-none fixed inset-0 z-[1]" style={{ background: "linear-gradient(90deg, rgba(5,5,6,0.6) 0%, rgba(5,5,6,0.28) 46%, transparent 72%)" }} />

      <div className="relative z-10 h-full flex flex-col">
        {/* chrome: wordmark only */}
        <header className="flex items-center px-6 sm:px-10 h-14 anim-fade" style={{ animationDelay: "0.12s" }}>
          <Wordmark />
        </header>

        {/* one quiet block */}
        <main className="flex-1 flex flex-col justify-center px-6 sm:px-14 lg:px-24 -mt-6">
          <div className="max-w-[600px]">
            <img
              src={federalBadgeUrl}
              alt="the federal shield"
              draggable={false}
              className="anim-rise size-[68px] sm:size-[76px] rounded-2xl border border-ink-700 mb-7"
              style={{ animationDelay: "0.18s", filter: "drop-shadow(0 0 24px rgba(217,161,60,0.25))" }}
            />

            <h1
              className="anim-rise font-disp font-bold lowercase leading-[0.92] tracking-[-0.04em] text-[clamp(2.9rem,8vw,6.75rem)] text-ink-100"
              style={{ animationDelay: "0.3s" }}
            >
              federal<span className="text-blood">.lol</span>
            </h1>

            <p className="anim-rise mt-4 font-disp font-medium text-[14px] sm:text-[16px] tracking-[0.06em] text-ink-200" style={{ animationDelay: "0.42s" }}>
              Federal Grade OSINT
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
