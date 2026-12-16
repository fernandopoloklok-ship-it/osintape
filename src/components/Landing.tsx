import { ArrowRight, ArrowUpRight, Bot, Check, CircleDot, Database, ShieldCheck, Sparkles } from "lucide-react";
import { LandingAuth } from "./AuthPanel";
import { Wordmark } from "./ui";

const routes = ["Email", "Username", "Social", "Telegram", "Full name", "Footprint", "IPv4"];

function TracerPreview() {
  return (
    <div className="relative mx-auto w-full max-w-[490px]">
      <div aria-hidden="true" className="absolute -inset-8 rounded-[36px] bg-blood/10 blur-3xl" />
      <section className="relative overflow-hidden rounded-[24px] border border-ink-700 bg-ink-900/95 shadow-[0_28px_90px_rgba(0,0,0,.45)]">
        <header className="flex items-center gap-3 border-b border-ink-800 px-5 py-4">
          <div className="grid size-9 place-items-center rounded-xl bg-blood/15 text-blood"><Bot size={18} /></div>
          <div className="min-w-0 flex-1">
            <h2 className="text-sm font-semibold text-ink-100">Tracer</h2>
            <p className="text-xs text-ink-400">Conversational lookup assistant</p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-signal/20 bg-signal/5 px-2.5 py-1 font-mono text-[9px] text-signal"><span className="size-1.5 rounded-full bg-signal" /> READY</span>
        </header>
        <div className="space-y-4 p-5">
          <div className="flex gap-3">
            <div className="grid size-8 shrink-0 place-items-center rounded-xl bg-blood/10 text-blood"><Sparkles size={15} /></div>
            <p className="max-w-[88%] rounded-2xl rounded-tl-sm border border-ink-750 bg-ink-850 px-4 py-3 text-[13px] leading-relaxed text-ink-200">
              Hey — what public identifier should we trace? Choose a lookup or let me route it.
            </p>
          </div>
          <div className="rounded-2xl border border-ink-750 bg-ink-950/80 p-3.5">
            <div className="mb-2 flex items-center justify-between font-mono text-[9px] uppercase tracking-[.16em] text-ink-500"><span>Available modes</span><span>7</span></div>
            <div className="flex flex-wrap gap-1.5">
              {routes.map((route) => <span key={route} className="rounded-lg border border-ink-700 bg-ink-850 px-2.5 py-1.5 text-[10px] text-ink-300">{route}</span>)}
            </div>
          </div>
          <div className="flex items-center gap-2 rounded-xl border border-ink-750 bg-ink-950 px-3.5 py-3 text-xs text-ink-500">
            <span className="flex-1">Ask Tracer or enter an identifier…</span><ArrowRight size={14} className="text-blood" />
          </div>
          <p className="text-center text-[9px] text-ink-600">Interface preview · no lookup is run here</p>
        </div>
      </section>
    </div>
  );
}

export default function Landing({ onEnter }: { onEnter: () => void }) {
  return (
    <div className="relative min-h-screen overflow-hidden bg-ink-950 text-ink-100">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 opacity-70" style={{ background: "radial-gradient(ellipse at 76% 10%, rgba(112,94,224,.17), transparent 34%), radial-gradient(ellipse at 8% 52%, rgba(58,190,180,.08), transparent 34%)" }} />
      <header className="relative z-10 border-b border-ink-800/80">
        <div className="mx-auto flex h-[68px] max-w-7xl items-center justify-between gap-4 px-5 sm:px-8 lg:px-10">
          <Wordmark />
          <div className="flex items-center gap-3">
            <a href="#scope" className="hidden text-sm text-ink-400 hover:text-ink-100 sm:block">Scope</a>
            <button onClick={onEnter} className="focusable inline-flex h-10 items-center gap-2 rounded-xl border border-ink-700 bg-ink-850/80 px-4 text-sm font-semibold text-ink-100 hover:border-blood/50 hover:bg-ink-800">
              Open IntelZ <ArrowUpRight size={15} className="text-blood" />
            </button>
          </div>
        </div>
      </header>

      <main className="relative z-10">
        <section className="mx-auto grid min-h-[calc(100vh-150px)] max-w-7xl items-center gap-12 px-5 py-14 sm:px-8 lg:grid-cols-[.9fr_1.1fr] lg:gap-10 lg:px-10 lg:py-20">
          <div className="max-w-xl">
            <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-blood/25 bg-blood/5 px-3.5 py-1.5 font-mono text-[9px] uppercase tracking-[.16em] text-blood">
              <CircleDot size={11} /> Public-source intelligence
            </div>
            <h1 className="font-disp text-[clamp(3.2rem,7vw,6rem)] font-bold leading-[.97] tracking-[-.065em] text-ink-100">
              Trace the signal.<br /><span className="bg-gradient-to-r from-blood via-viol to-cyanyl bg-clip-text text-transparent">Keep the context.</span>
            </h1>
            <p className="mt-6 max-w-lg text-sm leading-6 text-ink-300 sm:text-base sm:leading-7">
              One focused workspace for source-led lookups. Ask Tracer naturally, inspect every returned row, and verify matches before drawing conclusions.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <button onClick={onEnter} className="focusable group inline-flex h-11 items-center gap-2 rounded-xl bg-blood px-5 text-sm font-semibold text-white shadow-[0_8px_28px_rgba(120,101,232,.22)] hover:bg-blood-deep">
                Start tracing <ArrowRight size={15} className="transition-transform group-hover:translate-x-1" />
              </button>
              <LandingAuth onSignedIn={onEnter} />
            </div>
            <div className="mt-7 flex flex-wrap gap-x-5 gap-y-2 text-[11px] text-ink-500">
              <span className="inline-flex items-center gap-1.5"><Check size={12} className="text-signal" /> All returned rows</span>
              <span className="inline-flex items-center gap-1.5"><Check size={12} className="text-signal" /> Clear source labels</span>
              <span className="inline-flex items-center gap-1.5"><Check size={12} className="text-signal" /> No identity assumptions</span>
            </div>
          </div>
          <TracerPreview />
        </section>

        <section id="scope" className="border-t border-ink-800 bg-ink-900/70">
          <div className="mx-auto flex max-w-7xl flex-col gap-4 px-5 py-7 sm:px-8 md:flex-row md:items-center md:justify-between lg:px-10">
            <div className="flex flex-wrap items-center gap-2 text-xs text-ink-400">
              <Database size={14} className="mr-1 text-cyanyl" />
              {routes.map((route) => <span key={route} className="rounded-lg border border-ink-800 bg-ink-850/80 px-2.5 py-1.5">{route}</span>)}
            </div>
            <div className="inline-flex items-center gap-2 text-[11px] text-ink-500"><ShieldCheck size={14} className="text-signal" />
              Matches are leads, not proof of identity.
            </div>
          </div>
        </section>
      </main>
      <footer className="relative z-10 border-t border-ink-800 px-5 py-4 text-center text-[10px] text-ink-600">IntelZ · Public-source research, clearly presented.</footer>
    </div>
  );
}
