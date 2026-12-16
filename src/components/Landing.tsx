import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, ArrowUpRight, Activity, Database, Fingerprint, LockKeyhole, Network, Search, ShieldCheck, ChevronRight, ChevronDown } from "lucide-react";
import type { PointerEvent, ReactNode } from "react";
import { LandingAuth } from "./AuthPanel";
import { Wordmark } from "./ui";
import { useStore } from "../lib/store";

const capabilities = [
  { icon: Network, number: "01", title: "Follow the sources", detail: "Keep each result connected to where it came from. Explore returned records without losing their context.", more: "Select source nodes in the email exposure graph to inspect returned rows and compare the source-specific context." },
  { icon: Database, number: "02", title: "See the whole response", detail: "A visual overview makes source coverage, categories, and partial responses easier to understand.", more: "Separate returned records from reported index counts, and see partial errors or empty responses without treating silence as a clean result." },
  { icon: Fingerprint, number: "03", title: "Check hashes locally", detail: "Password hash-prefix checks run in your browser; the full hash is not sent to the lookup service.", more: "The full password hash remains in the browser; only the prefix required for the source comparison is sent." },
];

const modules = ["Search", "Intel Agent", "Email exposure", "Breach lookup", "Password hash check", "Domain research", "Deep Search", "Discord", "Roblox", "TikTok", "GitHub", "Reddit", "Geolocation", "Person Search", "Double Counter", "Machine tools", "Metadata", "Converter", "YouTube", "Crypto", "Network", "Monitor", "Cases", "History"];
const demos = [
  { id: "map", label: "Source map", title: "A query, connected to context" },
  { id: "records", label: "Returned records", title: "Details stay tied to their source" },
  { id: "local", label: "Local hash check", title: "Sensitive check stays in-browser" },
] as const;
const sampleSources = ["PUBLIC SOURCES", "EMAIL RECORDS", "IDENTIFIERS", "RELATED DATA"];
const moduleViews: Record<string, string> = { Search: "search", "Intel Agent": "agent", "Email exposure": "email", "Breach lookup": "breach", "Password hash check": "breach", "Domain research": "domain", "Deep Search": "deepsearch", Discord: "discord", Roblox: "roblox", TikTok: "tiktok", GitHub: "github", Reddit: "reddit", Geolocation: "geolocation", "Person Search": "person", "Double Counter": "doublecounter", "Machine tools": "machine", Metadata: "metadata", Converter: "converter", YouTube: "youtube", Crypto: "crypto", Network: "network", Monitor: "monitor", Cases: "cases", History: "history" };

function ScrollReveal({ children, className = "", delay = 0 }: { children: ReactNode; className?: string; delay?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!ref.current) return;
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window)) { setVisible(true); return; }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) { setVisible(true); observer.disconnect(); }
    }, { threshold: 0.12, rootMargin: "0px 0px -36px 0px" });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return <div ref={ref} className={`intelz-scroll-reveal ${visible ? "is-visible" : ""} ${className}`} style={{ transitionDelay: `${delay}ms` }}>{children}</div>;
}

export default function Landing({ onEnter }: { onEnter: () => void }) {
  const { go } = useStore();
  const landingRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<HTMLDivElement>(null);
  const [openCapability, setOpenCapability] = useState<string | null>(null);
  const [demo, setDemo] = useState<(typeof demos)[number]["id"]>("map");
  const [activeSource, setActiveSource] = useState(sampleSources[0]);
  const [moduleQuery, setModuleQuery] = useState("");
  useEffect(() => {
    const root = landingRef.current;
    const scene = sceneRef.current;
    if (!root) return;
    const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    let frame = 0;
    const update = () => {
      frame = 0;
      const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
      root.style.setProperty("--landing-progress", String(maxScroll > 0 ? Math.max(0, Math.min(1, window.scrollY / maxScroll)) : 0));
      if (scene && !reduceMotion) {
        const bounds = scene.getBoundingClientRect();
        const centerOffset = (window.innerHeight * 0.5 - (bounds.top + bounds.height * 0.5)) / Math.max(window.innerHeight, 1);
        const drift = Math.max(-1, Math.min(1, centerOffset)) * 13;
        scene.style.setProperty("--scene-drift", `${drift.toFixed(2)}px`);
      }
    };
    const requestUpdate = () => { if (!frame) frame = window.requestAnimationFrame(update); };
    requestUpdate();
    if (reduceMotion) return;
    window.addEventListener("scroll", requestUpdate, { passive: true });
    window.addEventListener("resize", requestUpdate);
    return () => {
      window.removeEventListener("scroll", requestUpdate);
      window.removeEventListener("resize", requestUpdate);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);
  const handleScenePointer = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== "mouse" || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - bounds.left) / Math.max(bounds.width, 1);
    const y = (event.clientY - bounds.top) / Math.max(bounds.height, 1);
    event.currentTarget.style.setProperty("--pointer-x", `${(x * 100).toFixed(1)}%`);
    event.currentTarget.style.setProperty("--pointer-y", `${(y * 100).toFixed(1)}%`);
    event.currentTarget.style.setProperty("--tilt-x", `${((0.5 - y) * 2.2).toFixed(2)}deg`);
    event.currentTarget.style.setProperty("--tilt-y", `${((x - 0.5) * 2.8).toFixed(2)}deg`);
  };
  const resetScenePointer = (event: PointerEvent<HTMLDivElement>) => {
    event.currentTarget.style.setProperty("--pointer-x", "50%");
    event.currentTarget.style.setProperty("--pointer-y", "28%");
    event.currentTarget.style.setProperty("--tilt-x", "0deg");
    event.currentTarget.style.setProperty("--tilt-y", "0deg");
  };
  const filteredModules = useMemo(() => modules.filter((module) => module.toLowerCase().includes(moduleQuery.toLowerCase().trim())), [moduleQuery]);
  return (
    <div ref={landingRef} className="intelz-landing min-h-screen overflow-hidden text-ink-100">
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
              <button onClick={onEnter} className="intelz-control focusable group inline-flex h-11 items-center gap-2 rounded-lg bg-signal px-5 text-xs font-semibold text-[#0d0817] shadow-[0_0_28px_#b89bff2b] transition-all hover:bg-[#e0d2ff] hover:shadow-[0_0_40px_#b89bff55]">
                Explore workspace <ArrowRight size={14} className="transition-transform group-hover:translate-x-0.5" />
              </button>
              <LandingAuth onSignedIn={onEnter} />
            </div>
            <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-2 text-[10px] text-ink-500">
              <span className="inline-flex items-center gap-1.5"><ShieldCheck size={12} className="text-signal/80"/> Source context preserved</span>
              <span className="inline-flex items-center gap-1.5"><LockKeyhole size={12} className="text-signal/80"/> Local hash-prefix check</span>
            </div>
          </div>

          <div ref={sceneRef} onPointerMove={handleScenePointer} onPointerLeave={resetScenePointer} className="intelz-dashboard-scene relative mx-auto w-full max-w-[660px] lg:mr-0" aria-label="Illustration of the IntelZ research workspace">
            <div className="intelz-scene-glow" aria-hidden="true" />
            <div className="intelz-glass-window relative overflow-hidden rounded-2xl border border-white/[.13] bg-[#100c18]/85 shadow-[0_30px_100px_#000b,0_0_80px_#b89bff12] backdrop-blur-2xl">
                <div className="flex items-center justify-between border-b border-white/[.08] px-4 py-3 sm:px-5">
                <div className="flex items-center gap-2"><span className="flex gap-1"><i className="size-1.5 rounded-full bg-white/20"/><i className="size-1.5 rounded-full bg-white/20"/><i className="size-1.5 rounded-full bg-white/20"/></span><span className="ml-2 font-mono text-[9px] tracking-wide text-ink-500">INTELZ / RESEARCH</span></div>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-signal/15 bg-signal/[.06] px-2 py-1 font-mono text-[8px] uppercase tracking-wider text-signal/80"><Activity size={10}/> Preview</span>
              </div>
              <div className="grid min-h-[340px] sm:grid-cols-[minmax(0,1fr)_150px]">
                <div className="relative min-h-[290px] overflow-hidden border-b border-white/[.07] p-4 sm:border-b-0 sm:border-r sm:p-5">
                  <div className="intelz-demo-tabs mb-4 flex gap-1 overflow-x-auto rounded-lg border border-white/[.07] bg-black/20 p-1" role="tablist" aria-label="Interactive product preview">
                    {demos.map((item) => <button key={item.id} type="button" role="tab" aria-selected={demo === item.id} onClick={() => setDemo(item.id)} className={`focusable shrink-0 rounded-md px-2.5 py-1.5 text-[9px] transition-colors ${demo === item.id ? "bg-violet-300/15 text-violet-100 shadow-[inset_0_0_0_1px_#c4b5fd33]" : "text-ink-500 hover:bg-white/[.04] hover:text-ink-200"}`}>{item.label}</button>)}
                  </div>
                  <div className="flex items-center justify-between"><div><p className="text-[11px] font-medium text-ink-200">{demos.find((item) => item.id === demo)?.title}</p><p className="mt-1 text-[9px] text-ink-500">Interactive preview · illustrative sample only</p></div><Network size={14} className="text-signal/65"/></div>
                  <div className="intelz-map-grid absolute inset-x-0 bottom-0 top-[68px] opacity-60" aria-hidden="true" />
                  <svg className="intelz-home-map relative mt-3 h-[240px] w-full" viewBox="0 0 520 250" role="group" aria-label="Interactive illustrative relationship map. Choose a sample node to inspect it.">
                    <defs><radialGradient id="home-halo"><stop stopColor="#b89bff" stopOpacity=".20"/><stop offset="1" stopColor="#b89bff" stopOpacity="0"/></radialGradient><linearGradient id="home-wire"><stop stopColor="#b89bff" stopOpacity=".18"/><stop offset="1" stopColor="#b89bff" stopOpacity=".7"/></linearGradient></defs>
                    <circle cx="255" cy="130" r="78" fill="url(#home-halo)"/>
                    <path className="intelz-home-wire intelz-home-wire-a" d="M255 130 C198 130 192 56 112 56"/><path className="intelz-home-wire intelz-home-wire-b" d="M255 130 C194 130 192 204 112 204"/><path className="intelz-home-wire intelz-home-wire-c" d="M255 130 C330 130 337 78 411 78"/><path className="intelz-home-wire intelz-home-wire-d" d="M255 130 C333 130 340 188 411 188"/>
                    <circle className="intelz-map-pulse" cx="255" cy="130" r="40" fill="none" stroke="#b89bff" strokeOpacity=".28"/><circle cx="255" cy="130" r="29" fill="#171221" stroke="#b89bff" strokeOpacity=".52"/><text x="255" y="135" textAnchor="middle" fill="#efe7ff" fontSize="12" fontFamily="monospace">QUERY</text>
                    {[{x:112,y:56,t:"PUBLIC SOURCES"},{x:112,y:204,t:"EMAIL RECORDS"},{x:411,y:78,t:"IDENTIFIERS"},{x:411,y:188,t:"RELATED DATA"}].map((n)=><g key={n.t} role="button" tabIndex={0} aria-label={`Inspect sample ${n.t.toLowerCase()}`} aria-pressed={activeSource === n.t} onClick={() => setActiveSource(n.t)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setActiveSource(n.t); } }} className="intelz-demo-node"><circle cx={n.x} cy={n.y} r={activeSource === n.t ? 7 : 5} fill="#c4b5fd"/><circle cx={n.x} cy={n.y} r={activeSource === n.t ? 16 : 12} fill="#c4b5fd" fillOpacity={activeSource === n.t ? ".18" : ".08"}/><text x={n.x} y={n.y-15} textAnchor="middle" fill={activeSource === n.t ? "#e9e1ff" : "#aeb9b4"} fontSize="8" fontFamily="monospace" letterSpacing="1">{n.t}</text></g>)}
                  </svg>
                  <div className="absolute bottom-3 left-4 flex items-center gap-2 font-mono text-[8px] uppercase tracking-wider text-ink-500 sm:left-5"><span className="size-1 rounded-full bg-violet-300"/> Sample focus: {activeSource} · not live findings</div>
                </div>
                <div className="grid grid-cols-2 gap-2 p-3 sm:flex sm:flex-col sm:gap-2.5 sm:p-3">
                  {(demo === "map" ? [{icon:Database,label:"Sources",value:"In context"},{icon:Network,label:"Map",value:"Interactive"},{icon:Fingerprint,label:"Hash check",value:"Local"}] : demo === "records" ? [{icon:Database,label:"Selected",value:activeSource.toLowerCase()},{icon:Network,label:"Attribution",value:"Per source"},{icon:ShieldCheck,label:"Result state",value:"Explicit"}] : [{icon:Fingerprint,label:"Hash input",value:"In browser"},{icon:LockKeyhole,label:"Network",value:"Prefix only"},{icon:ShieldCheck,label:"Privacy",value:"No raw hash"}]).map(({icon:Icon,label,value})=><div key={label} className="intelz-mini-glass rounded-xl border border-white/[.08] bg-white/[.025] p-3"><div className="flex items-center justify-between"><span className="text-[9px] text-ink-500">{label}</span><Icon size={12} className="text-signal/70"/></div><div className="mt-3 truncate text-[11px] font-medium capitalize text-ink-200">{value}</div><div className="intelz-load-line mt-3 h-px w-full bg-gradient-to-r from-signal/60 via-signal/15 to-transparent"/></div>)}
                  <div className="col-span-2 flex items-center gap-2 rounded-xl border border-white/[.06] bg-black/20 p-3 sm:col-span-1"><Search size={12} className="text-ink-500"/><span className="font-mono text-[8px] text-ink-600">{demo === "local" ? "Demo only · no input sent" : `Inspect ${activeSource.toLowerCase()}`}</span></div>
                </div>
              </div>
              <div className="flex items-center justify-between border-t border-white/[.07] px-4 py-2.5 font-mono text-[8px] uppercase tracking-wider text-ink-600 sm:px-5"><span>Evidence stays attributable</span><span className="inline-flex items-center gap-1.5"><span className="size-1 rounded-full bg-signal/70"/> Human review</span></div>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-7xl px-5 pb-16 sm:px-8">
          <ScrollReveal className="rounded-xl"><div className="intelz-glass-strip grid overflow-hidden rounded-xl border border-white/[.09] bg-white/[.025] sm:grid-cols-3">
            {[{label:"Research modes",value:"One workspace"},{label:"Evidence",value:"Source-attributed"},{label:"Sensitive checks",value:"Local when possible"}].map((item,index)=><div key={item.label} className={`px-5 py-5 sm:px-7 ${index ? "border-t border-white/[.07] sm:border-l sm:border-t-0" : ""}`}><div className="font-mono text-[9px] uppercase tracking-[.14em] text-ink-500">{item.label}</div><div className="mt-2 text-sm font-medium text-ink-200">{item.value}</div></div>)}
          </div></ScrollReveal>
        </section>

        <section id="capabilities" className="mx-auto max-w-7xl scroll-mt-24 px-5 py-20 sm:px-8 lg:py-28">
          <div className="mb-10 grid gap-5 md:grid-cols-[.75fr_1fr] md:items-end"><div><p className="mb-3 font-mono text-[9px] uppercase tracking-[.2em] text-signal/80">A grounded workflow</p><h2 className="max-w-md text-3xl font-medium leading-tight tracking-[-.04em] text-white sm:text-4xl">Research, with the context left in.</h2></div><p className="max-w-xl text-sm leading-6 text-ink-500 md:justify-self-end">Designed to help you inspect returned information carefully: where it came from, what the index reported, and what it did not return.</p></div>
          <div className="grid gap-3 md:grid-cols-3">{capabilities.map(({icon:Icon,number,title,detail,more},index)=>{
            const isOpen = openCapability === number;
            return <ScrollReveal key={number} delay={index * 110} className="min-w-0"><article className={`intelz-capability glass-card group relative h-full overflow-hidden rounded-2xl border border-white/[.085] bg-gradient-to-br from-white/[.045] to-white/[.012] transition-colors hover:border-signal/25 ${isOpen ? "is-expanded" : ""}`}>
              <button type="button" aria-expanded={isOpen} onClick={() => setOpenCapability(isOpen ? null : number)} className="focusable block h-full w-full p-5 text-left sm:p-6">
                <span className="flex items-center justify-between"><span className="font-mono text-[9px] tracking-[.14em] text-ink-600">{number} / 03</span><span className="grid size-9 place-items-center rounded-xl border border-signal/15 bg-signal/[.06] text-signal shadow-[0_0_26px_#b89bff0a] transition-all group-hover:border-signal/30 group-hover:shadow-[0_0_26px_#b89bff1a]"><Icon size={16}/></span></span>
                <span className="mt-8 block text-base font-medium text-ink-100">{title}</span><span className="mt-2 block max-w-sm text-xs leading-5 text-ink-500">{detail}</span>
                <span className="mt-4 inline-flex items-center gap-1.5 font-mono text-[9px] uppercase tracking-wider text-violet-200/80">{isOpen ? "Close details" : "Explore feature"}<ChevronDown size={12} className={`transition-transform duration-300 ${isOpen ? "rotate-180" : ""}`}/></span>
                <span className={`intelz-capability-extra ${isOpen ? "is-open" : ""}`} aria-hidden={!isOpen}><span className="mt-3 block border-t border-white/[.08] pt-3 text-xs leading-5 text-ink-300">{more}</span></span>
              </button>
            </article></ScrollReveal>;
          })}</div>
        </section>

        <section id="modules" className="intelz-module-section relative border-y border-white/[.07] py-20 sm:py-24">
          <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_0%,#b89bff0a,transparent_58%)]" />
          <div className="relative mx-auto grid max-w-7xl gap-10 px-5 sm:px-8 lg:grid-cols-[.72fr_1fr] lg:items-center">
            <div><p className="mb-3 font-mono text-[9px] uppercase tracking-[.2em] text-signal/80">Explore the workspace</p><h2 className="max-w-sm text-3xl font-medium leading-tight tracking-[-.04em] text-white sm:text-4xl">A set of tools. One considered view.</h2><p className="mt-4 max-w-md text-sm leading-6 text-ink-500">Move between lookup modes and keep source status and response details easy to inspect.</p><button onClick={onEnter} className="intelz-control focusable mt-7 inline-flex items-center gap-2 text-xs font-medium text-signal transition-colors hover:text-white">Open IntelZ <ArrowRight size={13}/></button></div>
            <div>
              <label className="relative mb-3 block"><Search size={13} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-500"/><input value={moduleQuery} onChange={(event) => setModuleQuery(event.target.value)} placeholder="Find a research mode" aria-label="Filter research modes" className="focusable h-10 w-full rounded-xl border border-white/[.09] bg-black/25 pl-9 pr-3 text-xs text-ink-100 placeholder:text-ink-600 transition-colors focus:border-violet-300/40" /></label>
              {filteredModules.length ? <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{filteredModules.map((name,index)=><ScrollReveal key={name} delay={Math.min(index % 6, 5) * 55} className="min-w-0"><button type="button" onClick={() => { go(moduleViews[name] ?? "search"); onEnter(); }} className="intelz-module-tile focusable group flex min-h-[72px] w-full items-center gap-3 rounded-xl border border-white/[.08] bg-white/[.025] px-3 text-left transition-all hover:border-violet-300/25 hover:bg-violet-300/[.05]"><span className="grid size-8 shrink-0 place-items-center rounded-lg border border-white/[.08] bg-black/20 text-ink-400 transition-colors group-hover:border-violet-300/20 group-hover:text-violet-200"><Activity size={14}/></span><span className="flex-1 text-[10px] leading-4 text-ink-300">{name}</span><ChevronRight size={12} className="text-ink-700 transition-transform group-hover:translate-x-0.5 group-hover:text-violet-200"/></button></ScrollReveal>)}</div> : <div className="rounded-xl border border-dashed border-white/10 p-5 text-center text-xs text-ink-500">No research modes match “{moduleQuery}”.</div>}
            </div>
          </div>
        </section>
      </main>

      <footer className="mx-auto flex max-w-7xl flex-col gap-4 px-5 py-8 text-[10px] text-ink-600 sm:flex-row sm:items-center sm:justify-between sm:px-8"><Wordmark/><span>Public sources. Careful interpretation. Human judgment.</span><button onClick={onEnter} className="focusable inline-flex items-center gap-1 text-ink-400 transition-colors hover:text-white">Enter workspace <ArrowUpRight size={12}/></button></footer>
    </div>
  );
}
