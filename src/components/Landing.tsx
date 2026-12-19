import { useState, type FormEvent } from "react";
import { ArrowRight, ArrowUpRight, CircleHelp, Database, Globe2, LockKeyhole, Network, Search, Shield, UserRound, Workflow } from "lucide-react";
import { useStore } from "../lib/store";
import LiveSignalGlobe from "./LiveSignalGlobe";

const STARS = [
  [3, 10, 1], [7, 23, 2], [12, 6, 1], [16, 39, 1], [21, 16, 2], [27, 8, 1], [31, 32, 1], [36, 19, 2], [41, 6, 1], [47, 29, 1], [53, 12, 2], [58, 39, 1], [63, 8, 1], [68, 23, 2], [73, 14, 1], [78, 36, 1], [83, 6, 2], [88, 26, 1], [93, 13, 1], [97, 37, 2], [5, 61, 1], [14, 77, 2], [25, 68, 1], [35, 88, 2], [46, 73, 1], [57, 91, 1], [69, 71, 2], [81, 86, 1], [92, 66, 2],
];

const QUICK_FACTS = [
  { icon: Database, label: "Source-attributed", detail: "Results stay tied to their source" },
  { icon: Workflow, label: "Multiple lookup types", detail: "Usernames, email, domain, IP & more" },
  { icon: LockKeyhole, label: "Privacy-aware", detail: "Sensitive checks stay local when possible" },
];

export default function Landing({ onEnter }: { onEnter: () => void }) {
  const { requestSearch, go } = useStore();
  const [query, setQuery] = useState("");

  const openSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const target = query.trim();
    if (!target) {
      go("search");
      onEnter();
      return;
    }
    requestSearch(target);
    onEnter();
  };

  const openAgent = () => {
    go("agent");
    onEnter();
  };

  const navLink = "transition-colors hover:text-white";

  return (
    <div className="oath-inspired-home flex min-h-screen flex-col overflow-hidden text-white">
      <div className="oath-stars" aria-hidden="true">
        {STARS.map(([left, top, size], index) => <i key={index} style={{ left: `${left}%`, top: `${top}%`, width: size, height: size }} />)}
      </div>

      {/* ===== full-width wordmark header, as on the reference landing ===== */}
      <header className="relative z-20 px-4 pt-8 sm:px-8">
        <div className="mx-auto flex max-w-[1160px] flex-col items-center gap-6">
          <a href="#home" aria-label="IntelZ home" className="flex items-center gap-4 text-white sm:gap-5">
            <span className="grid size-12 shrink-0 place-items-center rounded-2xl border border-zinc-200/20 bg-zinc-300/[.08] text-zinc-100 sm:size-14">
              <Shield size={26} />
            </span>
            <span className="font-disp text-[clamp(2.6rem,7vw,4.9rem)] font-semibold leading-none tracking-[-0.045em] text-white">IntelZ</span>
          </a>

          <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-3">
            <nav className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-[12px] text-white/60" aria-label="Main navigation">
              <a href="#home" className={`${navLink} text-white`}>Home</a>
              <button type="button" onClick={() => { go("breach"); onEnter(); }} className={navLink}>Breach lookup</button>
              <button type="button" onClick={openAgent} className={navLink}>Intel Agent</button>
              <button type="button" onClick={() => { go("search"); onEnter(); }} className={navLink}>Research</button>
              <a href="https://github.com/fernandopoloklok-ship-it/osintape" target="_blank" rel="noreferrer" className={navLink}>About</a>
            </nav>
            <span className="hidden h-4 w-px bg-white/10 sm:block" aria-hidden="true" />
            <div className="flex shrink-0 items-center gap-2.5 sm:gap-3">
              <span className="hidden items-center gap-1.5 text-[10.5px] text-white/55 sm:inline-flex"><Globe2 size={13}/> EN</span>
              <button type="button" aria-label="Help" onClick={openAgent} className="hidden size-8 place-items-center rounded-full text-white/60 transition-colors hover:bg-white/[.07] hover:text-white sm:grid"><CircleHelp size={15}/></button>
              <button type="button" onClick={() => { go("search"); onEnter(); }} className="rounded-full bg-white px-5 py-2 text-[11px] font-semibold text-[#121212] shadow-[0_0_0_0_rgba(59,130,246,0)] transition-all hover:scale-[1.03] hover:shadow-[0_0_24px_rgba(59,130,246,0.4)]">Open</button>
            </div>
          </div>
        </div>
      </header>

      {/* ===== centered hero ===== */}
      <main id="home" className="relative z-10 mx-auto flex w-full max-w-[1160px] flex-1 flex-col items-center justify-center px-5 py-10 text-center sm:px-8">
        <section className="flex w-full flex-col items-center" aria-labelledby="hero-title">
          <p className="mb-6 inline-flex items-center rounded-full border border-zinc-200/15 bg-zinc-200/[.045] px-3.5 py-1.5 font-mono text-[9px] uppercase tracking-[.16em] text-zinc-100/80">Public-source intelligence</p>
          <h1 id="hero-title" className="max-w-[820px] text-balance text-[clamp(2.4rem,5.4vw,4.3rem)] font-semibold leading-[1.02] tracking-[-0.055em] text-white">
            Search public data with <span>context.</span>
          </h1>
          <p className="mt-6 max-w-[560px] text-[14px] leading-6 text-[#b3b3b3] sm:text-[15px] sm:leading-7">
            Explore usernames, emails, domains, IPs, and supported identifiers from one clear workspace. Inspect what each enabled source actually returns.
          </p>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
            <button type="button" onClick={() => { document.getElementById("quick-search")?.focus(); }} className="inline-flex h-11 items-center gap-2 rounded-full bg-white px-6 text-[12px] font-semibold text-[#131313] transition-all hover:bg-zinc-100 hover:shadow-[0_0_26px_rgba(59,130,246,0.4)]">Start a search <ArrowRight size={14}/></button>
            <button type="button" onClick={() => { go("breach"); onEnter(); }} className="inline-flex h-11 items-center gap-2 rounded-full border border-white/15 bg-white/[.035] px-6 text-[12px] font-medium text-white/85 transition-colors hover:border-[#3b82f6]/60 hover:bg-white/[.07]">Breach lookup <ArrowUpRight size={13}/></button>
          </div>
        </section>

        <section className="relative z-20 mt-9 w-full max-w-[730px]" aria-label="Search public information">
          <form id="quick-search-form" onSubmit={openSearch} className="oath-search flex min-h-[58px] items-center gap-3 rounded-full border border-white/[.14] bg-[#090909]/90 p-2 pl-5 backdrop-blur-2xl transition-all focus-within:border-[#3b82f6]/60 focus-within:shadow-[0_0_0_1px_rgba(59,130,246,0.22),0_0_28px_rgba(59,130,246,0.2)] sm:min-h-[64px]">
            <Search size={19} className="shrink-0 text-zinc-100/75"/>
            <input id="quick-search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="e.g. username, email, domain, IP address" aria-label="Enter a username, email, domain, IP address, or identifier" className="min-w-0 flex-1 bg-transparent text-[12px] text-white outline-none placeholder:text-white/35 sm:text-[13px]" />
            <button type="submit" className="inline-flex h-10 shrink-0 items-center gap-2 rounded-full bg-white px-4 text-[10px] font-semibold text-[#131313] transition-all hover:bg-zinc-100 sm:h-11 sm:px-6 sm:text-[11px]">Search <ArrowRight size={14}/></button>
          </form>
          <p className="mt-3 text-center text-[9px] text-white/50">60 lookups/day · Intel Agent: 10/day · ownership access is unlimited</p>
          <div className="mt-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 px-2 text-[9px] text-white/45 sm:gap-x-5">
            {QUICK_FACTS.map(({icon: Icon, label}) => <span key={label} className="inline-flex items-center gap-1.5"><Icon size={11} className="text-zinc-200/75"/>{label}</span>)}
          </div>
        </section>

        <figure className="oath-orbit relative mx-auto mt-12 aspect-square w-full max-w-[420px]" aria-label="Illustrative animated globe and query visualization, not live lookup data">
          <div className="oath-orbit-ring oath-orbit-ring-a" aria-hidden="true" />
          <div className="oath-orbit-ring oath-orbit-ring-b" aria-hidden="true" />
          <div className="oath-orbit-ring oath-orbit-ring-c" aria-hidden="true" />
          <LiveSignalGlobe className="absolute inset-[6%] z-[1] h-[88%] w-[88%]" scanning={Boolean(query.trim())} />
          <div className="oath-float-card oath-float-card-top"><span className="grid size-8 place-items-center rounded-full border border-white/10 bg-white/[.06] text-zinc-100"><UserRound size={15}/></span><span><b>Public-source query</b><small>Source-by-source context</small></span></div>
          <div className="oath-float-card oath-float-card-right"><span className="grid size-8 place-items-center rounded-full border border-white/10 bg-white/[.06] text-zinc-100"><Network size={15}/></span><span><b>Signal mapping</b><small>Illustrative relationship map</small></span></div>
          <figcaption className="oath-orbit-caption absolute bottom-[9%] left-1/2 -translate-x-1/2 whitespace-nowrap font-mono text-[8px] uppercase tracking-[.17em] text-white/45">Illustrative visualization · not live result data</figcaption>
        </figure>
      </main>

      {/* ===== footer ===== */}
      <footer className="relative z-20 border-t border-white/[0.08] px-4 py-9 sm:px-8">
        <div className="mx-auto flex max-w-[1160px] flex-col items-center gap-5 text-center">
          <div className="flex items-center gap-2.5 text-white">
            <span className="grid size-8 place-items-center rounded-full border border-zinc-200/20 bg-zinc-300/[.08]"><Shield size={15}/></span>
            <span className="text-[13px] font-semibold tracking-tight">IntelZ</span>
          </div>
          <nav className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-[11.5px] text-white/55" aria-label="Footer navigation">
            <a href="#home" className={navLink}>Home</a>
            <button type="button" onClick={() => { go("breach"); onEnter(); }} className={navLink}>Breach lookup</button>
            <button type="button" onClick={openAgent} className={navLink}>Intel Agent</button>
            <button type="button" onClick={() => { go("search"); onEnter(); }} className={navLink}>Research</button>
            <a href="https://github.com/fernandopoloklok-ship-it/osintape" target="_blank" rel="noreferrer" className={navLink}>About</a>
          </nav>
          <p className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-white/35">Public-source research · authorized use only</p>
          <p className="text-[10.5px] text-white/30">© 2026 IntelZ</p>
        </div>
      </footer>
    </div>
  );
}
