import { ArrowRight } from "lucide-react";
import { LandingAuth } from "./AuthPanel";

export default function Landing({ onEnter }: { onEnter: () => void }) {
  return (
    <div className="min-h-full bg-ink-950 text-ink-100 flex flex-col">
      <header className="h-14 flex items-center px-6 sm:px-10 border-b border-ink-800">
        <span className="font-disp font-semibold tracking-tight text-sm lowercase">
          party<span className="text-ink-400">.leakz</span>
        </span>
      </header>
      <main className="flex-1 flex flex-col items-center justify-center px-6 py-16 text-center">
        <p className="font-mono text-[10px] uppercase tracking-[0.24em] text-ink-500">Public profile search</p>
        <h1 className="mt-4 font-disp font-bold text-[clamp(2.8rem,8vw,5.4rem)] leading-none tracking-tight">
          party<span className="text-ink-400">.leakz</span>
        </h1>
        <p className="mt-5 max-w-md text-sm leading-relaxed text-ink-400">
          Search public profiles and exposure records. Results are grouped into clear sections, with source and status shown upfront.
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <button
            onClick={onEnter}
            className="focusable group inline-flex items-center gap-2 h-10 px-5 rounded-lg bg-ink-100 text-ink-950 text-sm font-semibold hover:bg-white transition-colors cursor-pointer"
          >
            Open search <ArrowRight size={15} className="transition-transform group-hover:translate-x-1" />
          </button>
          <LandingAuth onSignedIn={onEnter} />
        </div>
      </main>
    </div>
  );
}
