import { ArrowRight, ArrowUpRight, ShieldCheck } from "lucide-react";
import { LandingAuth } from "./AuthPanel";
import { Wordmark, seeingEyeLogoUrl } from "./ui";

export default function Landing({ onEnter }: { onEnter: () => void }) {
  return (
    <div className="min-h-screen bg-ink-950 text-ink-100">
      <header className="border-b border-ink-800">
        <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between px-5 sm:px-8">
          <Wordmark />
          <button onClick={onEnter} className="focusable inline-flex h-8 items-center gap-2 rounded-lg border border-ink-700 px-3 text-xs text-ink-200 transition-colors hover:border-ink-500 hover:bg-ink-850">
            Enter workspace <ArrowUpRight size={13} />
          </button>
        </div>
      </header>

      <main className="mx-auto grid min-h-[calc(100vh-108px)] max-w-6xl items-center gap-8 px-5 py-12 sm:px-8 lg:grid-cols-[1fr_.9fr] lg:gap-14">
        <section className="intelz-enter order-2 text-center lg:order-1 lg:text-left">
          <p className="font-mono text-[9px] uppercase tracking-[.2em] text-ink-500">IntelZ · Public information research</p>
          <h1 className="mt-5 max-w-xl font-disp text-[clamp(2.8rem,6vw,5rem)] font-medium leading-[1.02] tracking-[-.055em] text-ink-100">
            Look closer.<br />Stay grounded.
          </h1>
          <p className="mx-auto mt-5 max-w-md text-sm leading-6 text-ink-400 lg:mx-0">
            A focused workspace for exploring public information, with source context kept in view.
          </p>
          <div className="mt-8 flex flex-wrap items-center justify-center gap-3 lg:justify-start">
            <button onClick={onEnter} className="focusable inline-flex h-10 items-center gap-2 rounded-lg bg-ink-100 px-4 text-xs font-semibold text-ink-950 transition-colors hover:bg-white">
              Enter workspace <ArrowRight size={14} />
            </button>
            <LandingAuth onSignedIn={onEnter} />
          </div>
          <p className="mt-7 inline-flex items-center justify-center gap-2 text-[10px] text-ink-600 lg:justify-start"><ShieldCheck size={12} /> Public sources. Human judgment.</p>
        </section>

        <div className="intelz-enter order-1 mx-auto w-full max-w-[470px] lg:order-2" aria-label="IntelZ eye emblem">
          <div className="intelz-portrait-shell">
            <div className="intelz-portrait-aura" aria-hidden="true" />
            <div className="intelz-portrait-frame">
              <img className="intelz-portrait-image" src={seeingEyeLogoUrl} alt="A red eye framed by two hands" />
            </div>
            <span className="intelz-portrait-caption">Observe · Verify · Contextualize</span>
          </div>
        </div>
      </main>

      <footer className="border-t border-ink-800 px-5 py-3 text-center font-mono text-[9px] uppercase tracking-[.14em] text-ink-600">
        IntelZ · Source context preserved
      </footer>
    </div>
  );
}
