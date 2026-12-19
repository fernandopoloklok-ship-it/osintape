import { useEffect, useState } from "react";
import { StoreProvider } from "./lib/store";
import Landing from "./components/Landing";
import Console from "./components/console/Console";
import { CaptureScreen } from "./components/console/Grabify";
import { decodeGrab } from "./lib/engine";
import type { GrabPayload } from "./lib/engine";
import LicenseGate from "./components/LicenseGate";
import CursorLight from "./components/CursorLight";

function readGrab(): GrabPayload | null {
  const m = window.location.hash.match(/^#(?:grab|v)=(.+)$/);
  return m ? decodeGrab(m[1]) : null;
}

function Shell() {
  const [screen, setScreen] = useState<"landing" | "console">(() =>
    window.location.hash === "#console" ? "console" : "landing",
  );
  useEffect(() => {
    const fn = () => {
      if (window.location.hash === "#console") setScreen("console");
      else if (window.location.hash === "" || window.location.hash === "#") setScreen("landing");
    };
    window.addEventListener("hashchange", fn);
    return () => window.removeEventListener("hashchange", fn);
  }, []);

  const enter = () => {
    window.location.hash = "#console";
    setScreen("console");
  };

  const exit = () => {
    window.location.hash = "";
    setScreen("landing");
  };

  return (
    <div className="relative h-full bg-ink-950 text-ink-100">
      <CursorLight />
      {screen === "landing" ? <Landing onEnter={enter} /> : <Console onExit={exit} />}
    </div>
  );
}

export default function App() {
  const [grab, setGrab] = useState<GrabPayload | null>(readGrab);

  useEffect(() => {
    const fn = () => setGrab(readGrab());
    window.addEventListener("hashchange", fn);
    return () => window.removeEventListener("hashchange", fn);
  }, []);

  /* a tracking link opens straight into the capture interstitial */
  if (grab) return <CaptureScreen payload={grab} />;

  return (
    <StoreProvider>
      <LicenseGate><Shell /></LicenseGate>
    </StoreProvider>
  );
}