import { useEffect, useState } from "react";
import { StoreProvider } from "./lib/store";
import Landing from "./components/Landing";
import Console from "./components/console/Console";
import { CaptureScreen } from "./components/console/Grabify";
import { decodeGrab } from "./lib/engine";
import type { GrabPayload } from "./lib/engine";
import federalBadgeUrl from "./assets/federal-badge.svg";

function readGrab(): GrabPayload | null {
  const m = window.location.hash.match(/^#(?:grab|v)=(.+)$/);
  return m ? decodeGrab(m[1]) : null;
}

function Shell() {
  const [screen, setScreen] = useState<"landing" | "console">(() =>
    window.location.hash === "#console" ? "console" : "landing",
  );
  const [wiping, setWiping] = useState(false);

  useEffect(() => {
    const link = document.querySelector<HTMLLinkElement>("link[rel='icon']");
    if (link) link.href = federalBadgeUrl;
  }, []);

  useEffect(() => {
    const fn = () => {
      if (window.location.hash === "#console") setScreen("console");
      else if (window.location.hash === "" || window.location.hash === "#") setScreen("landing");
    };
    window.addEventListener("hashchange", fn);
    return () => window.removeEventListener("hashchange", fn);
  }, []);

  const enter = () => {
    if (wiping) return;
    setWiping(true);
    setTimeout(() => {
      window.location.hash = "#console";
      setScreen("console");
      setTimeout(() => setWiping(false), 420);
    }, 430);
  };

  const exit = () => {
    window.location.hash = "";
    setScreen("landing");
  };

  return (
    <div className="h-full bg-ink-950 text-ink-100">
      {screen === "landing" ? <Landing onEnter={enter} /> : <Console onExit={exit} />}
      {wiping && (
        <div
          className="fixed inset-0 z-[100] bg-[#050506]"
          style={{
            animation: screen === "landing" ? "wipe-up .45s cubic-bezier(.7,0,.3,1) both" : "wipe-away .45s cubic-bezier(.7,0,.3,1) both",
          }}
        >
          <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-[#101014] to-transparent" />
        </div>
      )}
    </div>
  );
}

export default function App() {
  const [grab, setGrab] = useState<GrabPayload | null>(readGrab);

  useEffect(() => {
    const link = document.querySelector<HTMLLinkElement>("link[rel='icon']");
    if (link) link.href = federalBadgeUrl;
    const fn = () => setGrab(readGrab());
    window.addEventListener("hashchange", fn);
    return () => window.removeEventListener("hashchange", fn);
  }, []);

  /* a tracking link opens straight into the capture interstitial */
  if (grab) return <CaptureScreen payload={grab} />;

  return (
    <StoreProvider>
      <Shell />
    </StoreProvider>
  );
}