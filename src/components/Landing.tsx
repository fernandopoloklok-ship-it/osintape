import { ArrowRight, ArrowUpRight, Activity, Database, Fingerprint, LockKeyhole, Network, Search, ShieldCheck, Sparkles } from "lucide-react";
import { LandingAuth } from "./AuthPanel";
import { Wordmark } from "./ui";

const capabilities = [
  { icon: Network, number: "01", title: "Follow the sources", detail: "Keep each result connected to where it came from. Explore returned records without losing their context." },
  { icon: Database, number: "02", title: "See the whole response", detail: "A visual overview makes source coverage, categories, and partial responses easier to understand." },
  { icon: Fingerprint, number: "03", title: "Check hashes locally", detail: "Password hash-prefix checks run in your browser; the full hash is not sent to the lookup service." },
];

const modules = ["Email exposure", "Password hash check", "Username search", "Domain research", "IP lookup", "Public profiles"];

export default function Landing({ onEnter }: { onEnter: () => void }) {
  return (
    <div className="intelz-landing min-h-screen overflow-hidden text-ink-100">
      <header className="intelz-glass-nav sticky top-0 z-30 border-b border-white/[.07]">
        <div className="mx-auto flex h-[68px] max-w-7xl items-center justify-between px-5 sm:px-8">
          <Wordmark />
          <nav className="hidden items-center gap-7 text-[12px] text-ink-400 sm:flex" aria-label="Main navigation">
            <a href="#capabilities" className="transition-colors hover:text-white">Capabilities</a>
            <a href="#modules" className="transition-colors hover:text-white">Research modes</a>
          </nav>
          <button onClick={onEnter} className="intelz-control focusable inline-flex h-9 items-center gap-2 rounded-lg border border-white/15 bg-white/[.04] px-3.5 text-xs text-ink-100 shadow-[0_0_22px_#91d5b00a] transition-all hover:border-signal/40 hover:bg-signal/[.08]">
            Open workspace <ArrowUpRight size={13} />
          </button>
        </div>
      </header>

      <main>
        <section className="intelz-home-hero relative mx-auto grid min-h-[660px] max-w-7xl items-center gap-12 px-5 py-20 sm:px-8 lg:grid-cols-[.88fr_1.12fr] lg:gap-16 lg:py-24">
          <div className="relative z-10">
            <p className="mb-6 inline-flex items-center gap-2 rounded-full border border-signal/20 bg-signal/[.06] px-3 py-1.5 font-mono text-[9px] uppercase tracking-[.17em] text-signal/90">
              <span className="relative flex size-1.5"><span className="absolute inline-flex size-full animate-ping rounded-full bg-signal opacity-40"/><span className="relative inline-flex size-1.5 rounded-full bg-signal"/></span>
              Public information research
            </p>
            <h1 className="max-w-[620px] text-balance font-disp text-[clamp(3.2rem,7vw,6.3rem)] font-medium leading-[.98] tracking-[-.065em] text-white">
              Clarity in a <span className="intelz-glow-text">complex</span> signal.
            </h1>
            <p className="mt-7 max-w-lg text-[15px] leading-7 text-ink-400 sm:text-base">
              Explore public information with source context in view. Bring an identifier; get a structured, inspectable picture of what the enabled sources returned.
            </p>
            <div className="mt-9 flex flex-wrap items-center gap-3">
              <button onClick={onEnter} className="intelz-control focusable group inline-flex h-11 items-center gap-2 rounded-lg bg-signal px-5 text-xs font-semibold text-[#07110c] shadow-[0_0_28px_#94d7b72b] transition-all hover:bg-[#b4efd1] hover:shadow-[0_0_40px_#94d7b755]">
                Explore workspace <ArrowRight size={14} className="transition-transform group-hover:translate-x-0.5" />
              </button>
              <LandingAuth onSignedIn={onEnter} />
            </div>
            <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-2 text-[10px] text-ink-500">
              <span className="inline-flex items-center gap-1.5"><ShieldCheck size={12} className="text-signal/80"/> Source context preserved</span>
              <span className="inline-flex items-center gap-1.5"><LockKeyhole size={12} className="text-signal/80"/> Local hash-prefix check</span>
            </div>
          </div>

          <div className="intelz-dashboard-scene relative mx-auto w-full max-w-[660px] lg:mr-0" aria-label="Illustration of the IntelZ research workspace">
            <div className="intelz-scene-glow" aria-hidden="true" />
            <div className="intelz-glass-window relative overflow-hidden rounded-2xl border border-white/[.13] bg-[#0b0f10]/85 shadow-[0_30px_100px_#000b,0_0_80px_#82d6b10e] backdrop-blur-2xl">
              <div className="flex items-center justify-between border-b border-white/[.08] px-4 py-3 sm:px-5">
                <div className="flex items-center gap-2"><span className="flex gap-1"><i className="size-1.5 rounded-full bg-white/20"/><i className="size-1.5 rounded-full bg-white/20"/><i className="size-1.5 rounded-full bg-white/20"/></span><span className="ml-2 font-mono text-[9px] tracking-wide text-ink-500">INTELZ / RESEARCH</span></div>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-signal/15 bg-signal/[.06] px-2 py-1 font-mono text-[8px] uppercase tracking-wider text-signal/80"><Activity size={10}/> Ready</span>
              </div>
              <div className="grid min-h-[340px] sm:grid-cols-[minmax(0,1fr)_150px]">
                <div className="relative min-h-[290px] overflow-hidden border-b border-white/[.07] p-4 sm:border-b-0 sm:border-r sm:p-5">
                  <div className="flex items-center justify-between"><div><p className="text-[11px] font-medium text-ink-200">Source relationship map</p><p className="mt-1 text-[9px] text-ink-500">Illustrative view · sample data</p></div><Network size={14} className="text-signal/65"/></div>
                  <div className="intelz-map-grid absolute inset-x-0 bottom-0 top-[68px] opacity-60" aria-hidden="true" />
                  <svg className="intelz-home-map relative mt-3 h-[240px] w-full" viewBox="0 0 520 250" role="img" aria-label="Illustrative relationship map with a central query connected to three example source nodes">
                    <defs><radialGradient id="home-halo"><stop stopColor="#94d7b7" stopOpacity=".20"/><stop offset="1" stopColor="#94d7b7" stopOpacity="0"/></radialGradient><linearGradient id="home-wire"><stop stopColor="#94d7b7" stopOpacity=".18"/><stop offset="1" stopColor="#94d7b7" stopOpacity=".7"/></linearGradient></defs>
                    <circle cx="255" cy="130" r="78" fill="url(#home-halo)"/>
                    <path className="intelz-home-wire intelz-home-wire-a" d="M255 130 C198 130 192 56 112 56"/><path className="intelz-home-wire intelz-home-wire-b" d="M255 130 C194 130 192 204 112 204"/><path className="intelz-home-wire intelz-home-wire-c" d="M255 130 C330 130 337 78 411 78"/><path className="intelz-home-wire intelz-home-wire-d" d="M255 130 C333 130 340 188 411 188"/>
                    <circle className="intelz-map-pulse" cx="255" cy="130" r="40" fill="none" stroke="#94d7b7" strokeOpacity=".28"/><circle cx="255" cy="130" r="29" fill="#111a18" stroke="#94d7b7" strokeOpacity=".52"/><text x="255" y="135" textAnchor="middle" fill="#d8f5e6" fontSize="12" fontFamily="monospace">QUERY</text>
                    {[{x:112,y:56,t:"PUBLIC SOURCES"},{x:112,y:204,t:"EMAIL RECORDS"},{x:411,y:78,t:"IDENTIFIERS"},{x:411,y:188,t:"RELATED DATA"}].map((n)=><g key={n.t}><circle className="intelz-map-node" cx={n.x} cy={n.y} r="5" fill="#94d7b7"/><circle cx={n.x} cy={n.y} r="12" fill="#94d7b7" fillOpacity=".09"/><text x={n.x} y={n.y-15} textAnchor="middle" fill="#aeb9b4" fontSize="8" fontFamily="monospace" letterSpacing="1">{n.t}</text></g>)}
                  </svg>
                  <div className="absolute bottom-3 left-4 flex items-center gap-2 font-mono text-[8px] uppercase tracking-wider text-ink-600 sm:left-5"><span className="size-1 rounded-full bg-signal"/> Relationships are illustrative, not live findings</div>
                </div>
                <div className="grid grid-cols-2 gap-2 p-3 sm:flex sm:flex-col sm:gap-2.5 sm:p-3">
                  {[{icon:Database,label:"Sources",value:"In context"},{icon:Network,label:"Map",value:"Interactive"},{icon:Fingerprint,label:"Hash check",value:"Local"}].map(({icon:Icon,label,value})=><div key={label} className="intelz-mini-glass rounded-xl border border-white/[.08] bg-white/[.025] p-3"><div className="flex items-center justify-between"><span className="text-[9px] text-ink-500">{label}</span><Icon size={12} className="text-signal/70"/></div><div className="mt-3 text-[11px] font-medium text-ink-200">{value}</div><div className="intelz-load-line mt-3 h-px w-full bg-gradient-to-r from-signal/60 via-signal/15 to-transparent"/></div>)}
                  <div className="col-span-2 flex items-center gap-2 rounded-xl border border-white/[.06] bg-black/20 p-3 sm:col-span-1"><Search size={12} className="text-ink-500"/><span className="font-mono text-[8px] text-ink-600">Inspect returned details</span></div>
                </div>
              </div>
              <div className="flex items-center justify-between border-t border-white/[.07] px-4 py-2.5 font-mono text-[8px] uppercase tracking-wider text-ink-600 sm:px-5"><span>Evidence stays attributable</span><span className="inline-flex items-center gap-1.5"><span className="size-1 rounded-full bg-signal/70"/> Human review</span></div>
            </div>
            <div className="intelz-float-note absolute -bottom-5 -left-3 hidden items-center gap-2 rounded-xl border border-white/[.12] bg-[#101615]/85 px-3 py-2.5 text-[9px] text-ink-300 shadow-xl backdrop-blur-xl sm:flex"><Sparkles size={12} className="text-signal"/> Coverage at a glance</div>
            <div className="intelz-float-note intelz-float-note--right absolute -right-3 top-10 hidden items-center gap-2 rounded-xl border border-white/[.12] bg-[#101615]/85 px-3 py-2.5 text-[9px] text-ink-300 shadow-xl backdrop-blur-xl sm:flex"><ShieldCheck size={12} className="text-signal"/> Context, not assumptions</div>
          </div>
        </section>

        <section className="mx-auto max-w-7xl px-5 pb-16 sm:px-8">
          <div className="intelz-glass-strip grid overflow-hidden rounded-xl border border-white/[.09] bg-white/[.025] sm:grid-cols-3">
            {[{label:"Research modes",value:"One workspace"},{label:"Evidence",value:"Source-attributed"},{label:"Sensitive checks",value:"Local when possible"}].map((item,index)=><div key={item.label} className={`px-5 py-5 sm:px-7 ${index ? "border-t border-white/[.07] sm:border-l sm:border-t-0" : ""}`}><div className="font-mono text-[9px] uppercase tracking-[.14em] text-ink-500">{item.label}</div><div className="mt-2 text-sm font-medium text-ink-200">{item.value}</div></div>)}
          </div>
        </section>

        <section id="capabilities" className="mx-auto max-w-7xl scroll-mt-24 px-5 py-20 sm:px-8 lg:py-28">
          <div className="mb-10 grid gap-5 md:grid-cols-[.75fr_1fr] md:items-end"><div><p className="mb-3 font-mono text-[9px] uppercase tracking-[.2em] text-signal/80">A grounded workflow</p><h2 className="max-w-md text-3xl font-medium leading-tight tracking-[-.04em] text-white sm:text-4xl">Research, with the context left in.</h2></div><p className="max-w-xl text-sm leading-6 text-ink-500 md:justify-self-end">Designed to help you inspect returned information carefully: where it came from, what the index reported, and what it did not return.</p></div>
          <div className="grid gap-3 md:grid-cols-3">{capabilities.map(({icon:Icon,number,title,detail})=><article key={number} className="intelz-capability glass-card group relative overflow-hidden rounded-2xl border border-white/[.085] bg-gradient-to-br from-white/[.045] to-white/[.012] p-5 transition-colors hover:border-signal/25 sm:p-6"><div className="flex items-center justify-between"><span className="font-mono text-[9px] tracking-[.14em] text-ink-600">{number} / 03</span><span className="grid size-9 place-items-center rounded-xl border border-signal/15 bg-signal/[.06] text-signal shadow-[0_0_26px_#94d7b70a] transition-all group-hover:border-signal/30 group-hover:shadow-[0_0_26px_#94d7b71a]"><Icon size={16}/></span></div><h3 className="mt-8 text-base font-medium text-ink-100">{title}</h3><p className="mt-2 max-w-sm text-xs leading-5 text-ink-500">{detail}</p></article>)}</div>
        </section>

        <section id="modules" className="intelz-module-section relative border-y border-white/[.07] py-20 sm:py-24">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_0%,#94d7b70a,transparent_58%)]" />
          <div className="relative mx-auto grid max-w-7xl gap-10 px-5 sm:px-8 lg:grid-cols-[.72fr_1fr] lg:items-center">
            <div><p className="mb-3 font-mono text-[9px] uppercase tracking-[.2em] text-signal/80">Explore the workspace</p><h2 className="max-w-sm text-3xl font-medium leading-tight tracking-[-.04em] text-white sm:text-4xl">A set of tools. One considered view.</h2><p className="mt-4 max-w-md text-sm leading-6 text-ink-500">Move between lookup modes and keep source status and response details easy to inspect.</p><button onClick={onEnter} className="intelz-control focusable mt-7 inline-flex items-center gap-2 text-xs font-medium text-signal transition-colors hover:text-white">Open IntelZ <ArrowRight size={13}/></button></div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{modules.map((name,index)=><div key={name} style={{animationDelay:`${index*55}ms`}} className="intelz-module-tile group flex min-h-[82px] items-center gap-3 rounded-xl border border-white/[.08] bg-white/[.025] px-3 transition-all hover:border-signal/25 hover:bg-signal/[.04]"><span className="grid size-8 shrink-0 place-items-center rounded-lg border border-white/[.08] bg-black/20 text-ink-400 transition-colors group-hover:border-signal/20 group-hover:text-signal"><Activity size={14}/></span><span className="text-[10px] leading-4 text-ink-300">{name}</span></div>)}</div>
          </div>
        </section>
      </main>

      <footer className="mx-auto flex max-w-7xl flex-col gap-4 px-5 py-8 text-[10px] text-ink-600 sm:flex-row sm:items-center sm:justify-between sm:px-8"><Wordmark/><span>Public sources. Careful interpretation. Human judgment.</span><button onClick={onEnter} className="focusable inline-flex items-center gap-1 text-ink-400 transition-colors hover:text-white">Enter workspace <ArrowUpRight size={12}/></button></footer>
    </div>
  );
}
