import { useEffect, useState } from "react";
import { useStore } from "../../lib/store";
import LiquidBackground from "../LiquidBackground";
import { Sidebar, Topbar } from "./Shell";
import { humanError, startGitHubOAuth } from "../../lib/cloud";
import { GithubGlyph, Wordmark } from "../ui";
import SearchView from "./SearchView";
import { AgentView, MachineView, MonitorView, DeepSearchView, EmailView, DomainView } from "./IntelligenceViews";
import { DiscordView, RobloxView, TikTokView, GithubView, RedditView } from "./PlatformViews";
import { GeolocationView, PersonView, DoubleCounterView, CryptoView, NetworkView } from "./ToolViews";
import { GrabifyView } from "./Grabify";
import { MetadataView, ConverterView, YouTubeView } from "./MediaViews";
import { HistoryView } from "./HistorySettings";

function ViewRouter() {
  const { view } = useStore();
  if (view === "search") return <SearchView />;
  if (view === "agent") return <AgentView />;
  if (view.startsWith("machine")) return <MachineView />;
  if (view === "monitor") return <MonitorView />;
  if (view === "deepsearch") return <DeepSearchView />;
  if (view === "email") return <EmailView />;
  if (view === "domain") return <DomainView />;
  if (view === "discord") return <DiscordView />;
  if (view === "roblox") return <RobloxView />;
  if (view === "tiktok") return <TikTokView />;
  if (view === "github") return <GithubView />;
  if (view === "reddit") return <RedditView />;
  if (view === "geolocation") return <GeolocationView />;
  if (view === "person") return <PersonView />;
  if (view === "doublecounter") return <DoubleCounterView />;
  if (view === "grabify") return <GrabifyView />;
  if (view === "metadata") return <MetadataView />;
  if (view === "converter") return <ConverterView />;
  if (view === "youtube") return <YouTubeView />;
  if (view === "crypto") return <CryptoView />;
  if (view.startsWith("network")) return <NetworkView />;
  if (view === "history") return <HistoryView />;
  return <SearchView />;
}

/** Signed-out visitors land here — the console is for connected accounts only.
 *  `proxy_gate_bypass` is the smoke-suite escape hatch (see scripts/smoke.mjs). */
function SignInGate() {
  const { cloud } = useStore();
  const connecting = cloud.state === "connecting";
  return (
    <div className="relative h-full overflow-hidden grain anim-fade">
      <LiquidBackground dim={0.55} />
      <div className="pointer-events-none fixed inset-0 z-[1]" style={{ background: "radial-gradient(130% 105% at 50% 40%, transparent 52%, rgba(0,0,0,0.4) 100%)" }} />
      <div className="relative z-10 h-full grid place-items-center px-5">
        <div className="w-full max-w-[420px]">
          <Wordmark className="justify-center mb-6" />
          <div className="rounded-2xl border border-ink-700 bg-ink-900/85 backdrop-blur-sm p-5 shadow-[0_18px_50px_-20px_rgba(0,0,0,0.9)]">
            <div className="text-[13.5px] font-semibold text-ink-100">sign-in required</div>
            <p className="mt-1.5 text-[11.5px] text-ink-400 leading-relaxed">
              the console opens for connected accounts only.
            </p>
            {connecting ? (
              <div className="mt-4 h-12 rounded-xl border border-ink-700 bg-ink-950 grid place-items-center text-[12.5px] text-ink-300">
                restoring session…
              </div>
            ) : (
              <button
                onClick={() => startGitHubOAuth("#console")}
                className="focusable mt-4 w-full h-12 rounded-xl bg-blood text-ink-100 text-[14px] font-semibold tracking-tight inline-flex items-center justify-center gap-2.5 hover:brightness-110 active:scale-[0.99] transition cursor-pointer"
              >
                <GithubGlyph size={17} /> Connect GitHub
              </button>
            )}
            {cloud.error && <div className="mt-2.5 text-[11.5px] text-danger">{humanError(cloud.error)}</div>}
            <button
              onClick={() => { window.location.hash = ""; }}
              className="focusable mt-3.5 text-[11px] text-ink-500 hover:text-ink-200 cursor-pointer underline-offset-2 hover:underline"
            >back to home</button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function Console({ onExit }: { onExit: () => void }) {
  const { view, go, motion, toasts, dismissToast, cloud } = useStore();
  const [drawer, setDrawer] = useState(false);
  const [, tick] = useState(0);

  /* smoke-suite bypass: set proxy_gate_bypass=1, then fire "authspy-bypass" */
  useEffect(() => {
    const bump = () => tick((n) => n + 1);
    window.addEventListener("authspy-bypass", bump);
    return () => window.removeEventListener("authspy-bypass", bump);
  }, []);

  /* global shortcut: jump to search from anywhere */
  useEffect(() => {
    const fn = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "/" || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k")) {
        e.preventDefault();
        if (view !== "search") {
          go("search");
          setTimeout(() => window.dispatchEvent(new Event("ff-focus-search")), 90);
        }
      }
      if (e.key === "Escape") setDrawer(false);
    };
    window.addEventListener("keydown", fn);
    return () => window.removeEventListener("keydown", fn);
  }, [view, go]);

  /* gate runs after every hook — hook order must never depend on auth state */
  let gateBypassed = false;
  try { gateBypassed = localStorage.getItem("proxy_gate_bypass") === "1"; } catch { /* private mode */ }
  if (cloud.state !== "on" && !gateBypassed) return <SignInGate />;

  return (
    <div className="relative h-full overflow-hidden grain anim-fade">
      <LiquidBackground dim={0.55} motion={motion} />
      {/* the void closes in */}
      <div className="pointer-events-none fixed inset-0 z-[1]" style={{ background: "radial-gradient(130% 105% at 50% 40%, transparent 52%, rgba(0,0,0,0.4) 100%)" }} />

      <div className="relative z-10 h-full flex">
        {/* desktop sidebar */}
        <div className="hidden lg:block h-full">
          <Sidebar onExit={onExit} />
        </div>

        {/* mobile drawer */}
        {drawer && (
          <div className="fixed inset-0 z-50 lg:hidden">
            <div className="absolute inset-0 bg-black/70 anim-fade" onClick={() => setDrawer(false)} />
            <div className="absolute left-0 top-0 h-full anim-fade">
              <Sidebar onExit={onExit} onNavigate={() => setDrawer(false)} />
            </div>
          </div>
        )}

        {/* main column */}
        <div className="flex-1 min-w-0 flex flex-col h-full">
          <Topbar onMenu={() => setDrawer(true)} />
          <div className="flex-1 min-h-0 flex">
            <main key={view} className="flex-1 min-w-0 overflow-y-auto px-4 sm:px-6 py-5 anim-fade">
              <ViewRouter />
            </main>
          </div>
        </div>
      </div>

      {/* toasts */}
      <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[90] flex flex-col items-center gap-2 w-full max-w-sm px-4 pointer-events-none">
        {toasts.map((t) => (
          <div key={t.id} className="anim-card pointer-events-auto w-full flex items-center gap-3 rounded-xl border border-ink-600 bg-ink-850/95 backdrop-blur-md px-4 py-2.5 shadow-xl shadow-black/50">
            <span className={
              t.kind === "ok" ? "size-1.5 rounded-full bg-signal shrink-0" :
              t.kind === "warn" ? "size-1.5 rounded-full bg-amberish shrink-0" :
              t.kind === "err" ? "size-1.5 rounded-full bg-ink-300 shrink-0" :
              "size-1.5 rounded-full bg-ink-300 shrink-0"
            } />
            <span className="flex-1 text-[12px] text-ink-100">{t.text}</span>
            {t.undo && (
              <button
                onClick={() => { t.undo?.(); dismissToast(t.id); }}
                className="focusable shrink-0 text-[11px] font-semibold text-signal hover:underline cursor-pointer"
              >Undo</button>
            )}
            <button onClick={() => dismissToast(t.id)} className="focusable shrink-0 text-ink-500 hover:text-ink-200 cursor-pointer text-[11px]">✕</button>
          </div>
        ))}
      </div>
    </div>
  );
}