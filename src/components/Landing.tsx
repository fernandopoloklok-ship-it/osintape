import { useEffect, useState, type FormEvent } from "react";
import { ArrowRight, ArrowUpRight, CircleHelp, Database, Globe2, LockKeyhole, Network, Search, Shield, Sparkles, UserRound, Workflow } from "lucide-react";
import { useStore } from "../lib/store";
import { loadKryptoniteProxy } from "../lib/kryptonite";

const STARS = [
  [3, 10, 1], [7, 23, 2], [12, 6, 1], [16, 39, 1], [21, 16, 2], [27, 8, 1], [31, 32, 1], [36, 19, 2], [41, 6, 1], [47, 29, 1], [53, 12, 2], [58, 39, 1], [63, 8, 1], [68, 23, 2], [73, 14, 1], [78, 36, 1], [83, 6, 2], [88, 26, 1], [93, 13, 1], [97, 37, 2], [5, 61, 1], [14, 77, 2], [25, 68, 1], [35, 88, 2], [46, 73, 1], [57, 91, 1], [69, 71, 2], [81, 86, 1], [92, 66, 2],
];

const QUICK_FACTS = [
  { icon: Database, label: "Source-attributed", detail: "Results stay tied to their source" },
  { icon: Workflow, label: "Multiple lookup types", detail: "Usernames, email, domain, IP & more" },
  { icon: LockKeyhole, label: "Privacy-aware", detail: "Sensitive checks stay local when possible" },
];

const GUEST_PREVIEW_STORAGE_KEY = "intelz_guest_email_preview_v2";

export default function Landing({ onEnter }: { onEnter: () => void }) {
  const { requestSearch, go, lookupUsage } = useStore();
  const [query, setQuery] = useState("");
  const [guestPreviewUsed, setGuestPreviewUsed] = useState<boolean | null>(null);
  const [guestPreviewBusy, setGuestPreviewBusy] = useState(false);
  const [guestPreviewError, setGuestPreviewError] = useState("");
  const [guestPreview, setGuestPreview] = useState<{ sources?: Array<{ name: string; count: number; records: unknown[] }>; count?: number } | null>(null);

  useEffect(() => {
    try { setGuestPreviewUsed(localStorage.getItem(GUEST_PREVIEW_STORAGE_KEY) === "used"); }
    catch { setGuestPreviewUsed(false); }
  }, []);

  const runGuestPreview = async () => {
    if (guestPreviewBusy || guestPreviewUsed !== false) return;
    const target = query.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(target)) {
      setGuestPreviewError("Enter a valid email address for the one-time preview.");
      return;
    }
    setGuestPreviewError("");
    setGuestPreview(null);
    setGuestPreviewBusy(true);
    setGuestPreviewUsed(true);
    try { localStorage.setItem(GUEST_PREVIEW_STORAGE_KEY, "used"); } catch { /* server also limits by network */ }
    let responseReceived = false;
    try {
      const url = new URL(loadKryptoniteProxy());
      url.searchParams.set("module", "email");
      url.searchParams.set("q", target);
      url.searchParams.set("guest", "1");
      const response = await fetch(url.toString(), {
        credentials: "omit",
        redirect: "error",
        signal: AbortSignal.timeout(290_000),
      });
      responseReceived = true;
      const payload = await response.json().catch(() => null) as any;
      if (!response.ok) {
        if (response.status === 501 || response.status === 503) {
          setGuestPreviewUsed(false);
          try { localStorage.removeItem(GUEST_PREVIEW_STORAGE_KEY); } catch { /* ignore */ }
        }
        if (response.status === 429) throw new Error("This network has already used its one anonymous preview.");
        throw new Error(response.status === 501 || response.status === 503
          ? "The preview service is temporarily unavailable. Your one-time preview was not used."
          : "The one-time preview could not be completed.");
      }
      setGuestPreview(payload);
    } catch (error) {
      if (!responseReceived) {
        // A browser-level network/CORS/protection failure never reached the
        // preview handler; don't strand the visitor behind the local one-use
        // marker. The API still enforces its own one-use counter if it did run.
        setGuestPreviewUsed(false);
        try { localStorage.removeItem(GUEST_PREVIEW_STORAGE_KEY); } catch { /* ignore */ }
        setGuestPreviewError("The preview service could not be reached. Check that its public access is enabled, then retry.");
      } else {
        setGuestPreviewError(error instanceof Error ? error.message : "The preview could not be completed.");
      }
    } finally {
      setGuestPreviewBusy(false);
    }
  };

  const openSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const target = query.trim();
    if (target && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(target)) {
      void runGuestPreview();
      return;
    }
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

  return (
    <div className="oath-inspired-home min-h-screen overflow-hidden text-white">
      <div className="oath-stars" aria-hidden="true">
        {STARS.map(([left, top, size], index) => <i key={index} style={{ left: `${left}%`, top: `${top}%`, width: size, height: size, animationDelay: `${(index % 7) * -0.7}s` }} />)}
      </div>
      <header className="relative z-20 px-4 pt-4 sm:px-8">
        <div className="oath-nav mx-auto flex h-[58px] max-w-[1080px] items-center justify-between rounded-full border border-white/[.11] bg-[#090909]/75 px-3 backdrop-blur-xl sm:px-4">
          <a href="#home" aria-label="IntelZ home" className="flex shrink-0 items-center gap-2.5 rounded-full px-1 text-white"><span className="grid size-8 place-items-center rounded-full border border-zinc-200/20 bg-zinc-300/[.08] text-zinc-100"><Shield size={17}/></span><span className="text-[13px] font-semibold tracking-tight">IntelZ</span></a>
          <nav className="hidden items-center gap-7 text-[11px] text-white/65 md:flex" aria-label="Main navigation">
            <a href="#home" className="text-white transition-colors hover:text-white">Home</a>
            <button type="button" onClick={() => { go("breach"); onEnter(); }} className="transition-colors hover:text-white">Breach lookup</button>
            <button type="button" onClick={openAgent} className="transition-colors hover:text-white">Intel Agent</button>
            <button type="button" onClick={() => { go("search"); onEnter(); }} className="transition-colors hover:text-white">Research</button>
            <a href="https://github.com/fernandopoloklok-ship-it/osintape" target="_blank" rel="noreferrer" className="transition-colors hover:text-white">About</a>
          </nav>
          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            <span className="hidden items-center gap-1.5 text-[10px] text-white/55 sm:inline-flex"><Globe2 size={13}/> EN</span>
            <button type="button" aria-label="Help" onClick={openAgent} className="hidden size-8 place-items-center rounded-full text-white/60 transition-colors hover:bg-white/[.07] hover:text-white sm:grid"><CircleHelp size={15}/></button>
            <button type="button" onClick={() => { go("search"); onEnter(); }} className="hidden px-1 text-[11px] text-white/75 transition-colors hover:text-white sm:block">Log in</button>
            <button type="button" onClick={() => { go("search"); onEnter(); }} className="rounded-full bg-white px-4 py-2 text-[10px] font-semibold text-[#121212] transition-transform hover:scale-[1.03]">Open</button>
          </div>
        </div>
      </header>

      <main id="home" className="relative z-10 mx-auto flex min-h-[calc(100svh-78px)] max-w-[1160px] flex-col justify-center px-5 py-6 sm:px-8 lg:py-5">
        <section className="grid items-center gap-3 lg:grid-cols-[.92fr_1.08fr] lg:gap-4" aria-labelledby="hero-title">
          <div className="relative z-10 py-5 lg:py-0">
            <p className="mb-5 inline-flex items-center rounded-full border border-zinc-200/15 bg-zinc-200/[.045] px-3 py-1.5 font-mono text-[9px] uppercase tracking-[.16em] text-zinc-100/80">Public-source intelligence</p>
            <h1 id="hero-title" className="max-w-[570px] text-balance text-[clamp(2.65rem,5.6vw,4.6rem)] font-semibold leading-[.99] tracking-[-.065em] text-white">Search public data<br className="hidden sm:block"/> with <span className="oath-title-glow">context.</span></h1>
            <p className="mt-6 max-w-[480px] text-[14px] leading-6 text-[#b3b3b3] sm:text-[15px] sm:leading-7">Explore usernames, emails, domains, IPs, and supported identifiers from one clear workspace. Inspect what each enabled source actually returns.</p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <button type="button" onClick={() => { document.getElementById("quick-search")?.focus(); }} className="inline-flex h-10 items-center gap-2 rounded-full bg-white px-5 text-[11px] font-semibold text-[#131313] transition-all hover:bg-zinc-100">Start a search <ArrowRight size={14}/></button>
              <button type="button" onClick={() => { go("breach"); onEnter(); }} className="inline-flex h-10 items-center gap-2 rounded-full border border-white/15 bg-white/[.035] px-5 text-[11px] font-medium text-white/85 transition-colors hover:border-zinc-200/35 hover:bg-white/[.07]">Breach lookup <ArrowUpRight size={13}/></button>
            </div>
          </div>

          <div className="oath-orbit relative mx-auto aspect-square w-full max-w-[470px]" aria-label="Illustrative network visualization, not live lookup data">
            <div className="oath-orbit-halo" aria-hidden="true"/>
            <div className="oath-orbit-ring oath-orbit-ring-a" aria-hidden="true"/><div className="oath-orbit-ring oath-orbit-ring-b" aria-hidden="true"/><div className="oath-orbit-ring oath-orbit-ring-c" aria-hidden="true"/>
            <svg className="absolute inset-0 m-auto h-[84%] w-[84%] overflow-visible" viewBox="0 0 420 420" fill="none" aria-hidden="true">
              <path d="M82 131C122 120 131 119 169 167M321 91C289 113 277 135 251 166M68 284C111 274 133 255 168 233M337 291C299 275 284 259 251 235" stroke="url(#orbit-line)" strokeWidth="1" strokeDasharray="3 7"/>
              <path d="M210 85C252 85 287 103 311 132M335 207C335 251 312 285 278 308M210 335C167 335 133 316 109 287M85 210C85 167 107 134 142 110" stroke="#b6b6b6" strokeOpacity=".24" strokeWidth=".8"/>
              <defs><linearGradient id="orbit-line"><stop stopColor="#cacaca" stopOpacity="0"/><stop offset=".5" stopColor="#cacaca" stopOpacity=".8"/><stop offset="1" stopColor="#bdbdbd" stopOpacity=".1"/></linearGradient><linearGradient id="shield-fill" x1="158" y1="119" x2="263" y2="303" gradientUnits="userSpaceOnUse"><stop stopColor="#ededed"/><stop offset="1" stopColor="#868686"/></linearGradient></defs>
              <path d="M210 113l68 27v57c0 53-28 91-68 112-40-21-68-59-68-112v-57l68-27z" fill="url(#shield-fill)" fillOpacity=".13" stroke="#d5d5d5" strokeOpacity=".76" strokeWidth="1.4"/>
              <path d="M210 132l49 19v46c0 41-19 69-49 87-30-18-49-46-49-87v-46l49-19z" stroke="#cacaca" strokeOpacity=".38"/>
              <path d="M210 154v97m-24-71h48m-48 47h48" stroke="#e9e9e9" strokeOpacity=".75" strokeWidth="3" strokeLinecap="round"/>
              <circle cx="186" cy="180" r="6" fill="#a8a8a8"/><circle cx="234" cy="180" r="6" fill="#a8a8a8"/><circle cx="186" cy="227" r="6" fill="#bdbdbd"/><circle cx="234" cy="227" r="6" fill="#bdbdbd"/>
              {[{x:82,y:131,c:"#cacaca"},{x:321,y:91,c:"#bdbdbd"},{x:68,y:284,c:"#cacaca"},{x:337,y:291,c:"#bdbdbd"},{x:210,y:69,c:"#cacaca"}].map((point, index)=><g key={index}><circle cx={point.x} cy={point.y} r="17" fill={point.c} fillOpacity=".07"/><circle cx={point.x} cy={point.y} r="5" fill={point.c}/><circle cx={point.x} cy={point.y} r="2" fill="white"/></g>)}
            </svg>
            <div className="oath-float-card oath-float-card-top"><span className="grid size-8 place-items-center rounded-full border border-white/10 bg-white/[.06] text-zinc-100"><UserRound size={15}/></span><span><b>Profile checks</b><small>Source-by-source context</small></span></div>
            <div className="oath-float-card oath-float-card-right"><span className="grid size-8 place-items-center rounded-full border border-white/10 bg-white/[.06] text-zinc-100"><Network size={15}/></span><span><b>Connected signals</b><small>Illustrative relationship map</small></span></div>
            <div className="oath-orbit-caption absolute bottom-[9%] left-1/2 -translate-x-1/2 whitespace-nowrap font-mono text-[8px] uppercase tracking-[.17em] text-white/35">Public information · careful review</div>
          </div>
        </section>

        <section className="relative z-20 mx-auto mt-1 w-full max-w-[730px]" aria-label="Search public information">
          <form id="quick-search-form" onSubmit={openSearch} className="oath-search flex min-h-[58px] items-center gap-3 rounded-full border border-white/[.14] bg-[#090909]/90 p-2 pl-4 backdrop-blur-2xl sm:min-h-[64px] sm:pl-5">
            <Search size={19} className="shrink-0 text-zinc-100/75"/>
            <input id="quick-search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="e.g. username, email, domain, IP address" aria-label="Enter a username, email, domain, IP address, or identifier" className="min-w-0 flex-1 bg-transparent text-[12px] text-white outline-none placeholder:text-white/35 sm:text-[13px]" />
            <button type="submit" className="inline-flex h-10 shrink-0 items-center gap-2 rounded-full bg-white px-4 text-[10px] font-semibold text-[#131313] transition-all hover:bg-zinc-100 sm:h-11 sm:px-6 sm:text-[11px]">{/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(query.trim()) ? "Email preview" : "Search"} <ArrowRight size={14}/></button>
          </form>
          <div className="mt-3 flex flex-col items-center gap-2 text-center">
            <p className="text-[9px] text-white/50">No login · one email preview per network · one source and one row max · credentials are partially redacted</p>
            <button type="button" onClick={runGuestPreview} disabled={guestPreviewBusy || guestPreviewUsed !== false} className="rounded-full border border-white/20 bg-white/[.06] px-4 py-2 text-[10px] font-medium text-white/85 transition-colors hover:bg-white/[.12] disabled:cursor-not-allowed disabled:opacity-45">
              {guestPreviewBusy ? "Checking preview…" : guestPreviewUsed ? "One-time preview used" : "Try one free redacted email lookup"}
            </button>
          </div>
          {(guestPreviewBusy || guestPreviewError || guestPreview) && <div className="mx-auto mt-3 w-full max-w-[640px] rounded-2xl border border-white/15 bg-[#101010]/90 p-4 text-left" aria-live="polite" aria-busy={guestPreviewBusy}>
            {guestPreviewBusy && <p className="text-[11px] text-white/75">Requesting a limited email result from the source. This can take a little while.</p>}
            {guestPreviewError && <p className="text-[11px] text-white/80">{guestPreviewError}</p>}
            {guestPreview && <>
              <p className="text-[10px] font-semibold text-white">One-time preview · no IntelZ history saved</p>
              {guestPreview.sources?.length ? guestPreview.sources.map((source, index) => {
                const row = source.records[0] && typeof source.records[0] === "object" ? source.records[0] as Record<string, unknown> : null;
                return <div key={`${source.name}-${index}`} className="mt-3 border-t border-white/10 pt-3">
                  <p className="font-mono text-[9px] uppercase tracking-wider text-white/65">{source.name} · {source.count.toLocaleString()} source match{source.count === 1 ? "" : "es"}</p>
                  {row && <dl className="mt-2 grid gap-1.5 sm:grid-cols-2">{Object.entries(row).filter(([key, value]) => !["source", "source_name"].includes(key) && value !== null && value !== undefined && value !== "").slice(0, 6).map(([key, value]) => <div key={key} className="min-w-0"><dt className="font-mono text-[8px] uppercase text-white/40">{key.replace(/[_-]+/g, " ")}</dt><dd className="break-all text-[10px] text-white/80">{Array.isArray(value) ? value.join(", ") : typeof value === "object" ? "[redacted]" : String(value).slice(0, 120)}</dd></div>)}</dl>}
                </div>;
              }) : <p className="mt-2 text-[10px] text-white/60">No matching source records were returned.</p>}
              <p className="mt-3 text-[8px] text-white/40">This is a small source-provided sample, not identity confirmation. Sensitive values are masked before delivery.</p>
            </>}
          </div>}
          <div className="mt-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 px-2 text-[9px] text-white/45 sm:gap-x-5">
            {QUICK_FACTS.map(({icon: Icon, label}) => <span key={label} className="inline-flex items-center gap-1.5"><Icon size={11} className="text-zinc-200/75"/>{label}</span>)}
          </div>
          <div className="mt-2 flex items-center justify-center gap-2 text-[9px] text-white/55"><Sparkles size={11} className="text-zinc-200/75"/> No account required <span className="text-white/20">·</span> Evidence-first results</div>
          <p className="mt-1 text-center font-mono text-[8px] text-white/40">{lookupUsage.unlimited ? "Unlimited owner lookups" : `${lookupUsage.remaining} of ${lookupUsage.limit} ${lookupUsage.plan} lookups left today · resets at 00:00 UTC`}</p>
        </section>

      </main>

      <div className="pointer-events-none fixed bottom-0 left-0 right-0 z-0 h-[13vh] oath-bottom-glow" aria-hidden="true"/>
    </div>
  );
}
