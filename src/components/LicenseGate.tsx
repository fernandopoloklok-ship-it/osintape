import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { ArrowRight, KeyRound, ShieldCheck } from "lucide-react";
import { signInWithLicenseKey, verifyLicenseSession } from "../lib/license";
import { useStore } from "../lib/store";

export default function LicenseGate({ children }: { children: ReactNode }) {
  const { licenseToken, setLicenseToken } = useStore();
  const [state, setState] = useState<"checking" | "locked" | "open">(licenseToken ? "checking" : "locked");
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let current = true;
    if (!licenseToken) {
      setState("locked");
      return () => { current = false; };
    }
    setState("checking");
    void verifyLicenseSession(licenseToken).then((valid) => {
      if (!current) return;
      if (valid) {
        setState("open");
        if (!window.location.hash || window.location.hash === "#home") window.location.hash = "#console";
      } else {
        setLicenseToken(null);
        setState("locked");
      }
    });
    return () => { current = false; };
  }, [licenseToken, setLicenseToken]);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy || !key.trim()) return;
    setBusy(true);
    setError("");
    try {
      const session = await signInWithLicenseKey(key.trim());
      setLicenseToken(session.token);
      setKey("");
      setState("open");
      if (!window.location.hash || window.location.hash === "#home") window.location.hash = "#console";
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not verify the license key.");
    } finally {
      setBusy(false);
    }
  };

  if (state === "open") return children;

  return (
    <main className="grid min-h-screen place-items-center bg-ink-950 px-5 py-10 text-ink-100">
      <section className="w-full max-w-[420px] rounded-2xl border border-ink-700 bg-ink-900/85 p-7 shadow-2xl shadow-black/30">
        <div className="mb-6 flex items-center gap-3">
          <span className="grid size-11 place-items-center rounded-xl border border-emerald-300/20 bg-emerald-300/[.08] text-emerald-200"><ShieldCheck size={20}/></span>
          <div>
            <div className="text-lg font-semibold tracking-tight">IntelZ access</div>
            <div className="mt-0.5 text-[11px] text-ink-400">One license key · unlimited lookups</div>
          </div>
        </div>
        {state === "checking" ? (
          <p className="py-5 text-center text-sm text-ink-400">Verifying your license session…</p>
        ) : (
          <form onSubmit={submit}>
            <label htmlFor="license-key" className="mb-2 block text-[11px] font-medium text-ink-300">License key</label>
            <div className="flex h-11 items-center gap-2 rounded-lg border border-ink-650 bg-ink-950 px-3 focus-within:border-emerald-300/50">
              <KeyRound size={15} className="shrink-0 text-ink-500"/>
              <input
                id="license-key"
                type="password"
                value={key}
                onChange={(event) => setKey(event.target.value)}
                autoComplete="off"
                autoCapitalize="off"
                spellCheck={false}
                maxLength={256}
                placeholder="Enter your license key"
                className="min-w-0 flex-1 bg-transparent text-sm text-ink-100 outline-none placeholder:text-ink-600"
                required
              />
            </div>
            {error && <p role="alert" className="mt-3 text-[11px] leading-5 text-danger">{error}</p>}
            <button type="submit" disabled={busy || !key.trim()} className="mt-4 inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-emerald-200 px-4 text-sm font-semibold text-ink-950 transition-colors hover:bg-emerald-100 disabled:cursor-wait disabled:opacity-55">
              {busy ? "Verifying key…" : "Continue"} {!busy && <ArrowRight size={15}/>}
            </button>
            <p className="mt-4 text-center text-[10px] leading-5 text-ink-500">Your key is verified by the service and never stored in this browser.</p>
          </form>
        )}
      </section>
    </main>
  );
}
