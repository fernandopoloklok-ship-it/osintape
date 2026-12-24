import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { ArrowRight, KeyRound } from "lucide-react";
import AllSeeingEye from "./AllSeeingEye";
import LiveSignalGlobe from "./LiveSignalGlobe";
import { signInWithLicenseKey, verifyLicenseSession } from "../lib/license";
import { useStore } from "../lib/store";

export default function LicenseGate({ children }: { children: ReactNode }) {
  const { licenseToken, setLicenseToken } = useStore();
  const [state, setState] = useState<"checking" | "locked" | "open">(licenseToken ? "checking" : "locked");
  const [verifiedToken, setVerifiedToken] = useState<string | null>(null);
  const [key, setKey] = useState("");
  const [ownershipKey, setOwnershipKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let current = true;
    if (!licenseToken) {
      setVerifiedToken(null);
      setState("locked");
      return () => { current = false; };
    }
    if (verifiedToken === licenseToken) {
      setState("open");
      return () => { current = false; };
    }
    setVerifiedToken(null);
    setState("checking");
    void verifyLicenseSession(licenseToken).then((valid) => {
      if (!current) return;
      if (valid.valid) {
        setVerifiedToken(licenseToken);
        setState("open");
      } else {
        setLicenseToken(null);
        setState("locked");
      }
    });
    return () => { current = false; };
  }, [licenseToken, verifiedToken, setLicenseToken]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const ownerLogin = !!ownershipKey.trim();
    const submittedKey = ownerLogin ? ownershipKey.trim() : key.trim();
    if (busy || !submittedKey) return;
    setBusy(true);
    setError("");
    try {
      const session = await signInWithLicenseKey(submittedKey, ownerLogin);
      setLicenseToken(session.token);
      setVerifiedToken(session.token);
      setKey("");
      setOwnershipKey("");
      // Start newly authorized sessions on the landing page. An existing
      // session can still honor an intentional #console deep link on reload.
      window.location.hash = "";
      setState("open");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not verify the license key.");
    } finally {
      setBusy(false);
    }
  };

  if (state === "open" && licenseToken && verifiedToken === licenseToken) return children;

  return (
    <main className="relative isolate grid min-h-screen place-items-center overflow-hidden bg-ink-950 px-5 py-10 text-ink-100">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_50%_42%,rgba(220,220,220,.13),transparent_48%),radial-gradient(ellipse_at_50%_100%,rgba(170,170,170,.08),transparent_42%)]" />
      <div aria-hidden="true" className="pointer-events-none absolute left-1/2 top-1/2 z-0 aspect-square w-[min(94vw,760px)] -translate-x-1/2 -translate-y-1/2 opacity-45">
        <LiveSignalGlobe className="size-full" scanning={busy || state === "checking"} />
      </div>
      <section className="relative z-10 w-full max-w-[420px] animate-[intelz-enter_520ms_cubic-bezier(.2,.8,.2,1)_both] rounded-3xl border border-white/[.12] bg-[#101010]/90 p-8 shadow-[0_28px_100px_rgba(0,0,0,.65)] backdrop-blur-xl">
        <div className="mb-6 flex items-center gap-3">
          <AllSeeingEye size={44} className="shrink-0 rounded-xl border border-white/[.10] bg-white/[.03] object-cover" />
          <div className="text-lg font-semibold tracking-tight text-white">Authorize</div>
        </div>
        {state === "checking" ? (
          <p className="py-5 text-center text-sm text-ink-400">Verifying your license session…</p>
        ) : (
          <form onSubmit={submit}>
            <label htmlFor="ownership-key" className="mb-2 block text-[11px] font-medium text-ink-300">Ownership key</label>
            <div className="mb-4 flex h-11 items-center gap-2 rounded-xl border border-white/[.12] bg-black/40 px-3 transition-all focus-within:border-[#a8a8a8]/60 focus-within:shadow-[0_0_0_1px_rgba(168,168,168,0.2),0_0_18px_rgba(168,168,168,0.15)]">
              <KeyRound size={15} className="shrink-0 text-white/45"/>
              <input
                id="ownership-key"
                type="password"
                value={ownershipKey}
                onChange={(event) => setOwnershipKey(event.target.value)}
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                maxLength={256}
                placeholder="Optional owner authorization"
                className="min-w-0 flex-1 bg-transparent text-sm text-white outline-none placeholder:text-white/30"
              />
            </div>
            <label htmlFor="license-key" className="mb-2 block text-[11px] font-medium text-ink-300">License key</label>
            <div className="flex h-11 items-center gap-2 rounded-xl border border-white/[.12] bg-black/40 px-3 transition-all focus-within:border-[#a8a8a8]/60 focus-within:shadow-[0_0_0_1px_rgba(168,168,168,0.2),0_0_18px_rgba(168,168,168,0.15)]">
              <KeyRound size={15} className="shrink-0 text-white/45"/>
              <input
                id="license-key"
                type="password"
                value={key}
                onChange={(event) => setKey(event.target.value)}
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                maxLength={256}
                required={!ownershipKey.trim()}
                placeholder="Enter your license key"
                className="min-w-0 flex-1 bg-transparent text-sm text-white outline-none placeholder:text-white/30"
              />
            </div>
            {error && <p role="alert" className="mt-3 text-[11px] leading-5 text-danger">{error}</p>}
            <button type="submit" disabled={busy || (!key.trim() && !ownershipKey.trim())} className="mt-4 inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-white px-4 text-sm font-semibold text-[#111] transition-colors hover:bg-zinc-200 disabled:cursor-wait disabled:opacity-55">
              {busy ? "Verifying key…" : "Continue"} {!busy && <ArrowRight size={15}/>}
            </button>
          </form>
        )}
      </section>
    </main>
  );
}
