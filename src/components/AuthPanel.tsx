import { useState } from "react";
import { RefreshCw, ShieldCheck } from "lucide-react";
import { timeAgo } from "../lib/engine";
import { useStore } from "../lib/store";
import { humanError, startGitHubOAuth } from "../lib/cloud";
import { GOOGLE_AUTHORIZED_ORIGINS, GOOGLE_CLIENT_ID } from "../lib/auth.config";

/** Google renders only when a Client ID ships in auth.config (parked until then). */
const GG_ON = GOOGLE_CLIENT_ID.trim().length > 0;
import { Btn, GithubGlyph, GoogleGlyph, Panel, Tag } from "./ui";

/* ------------------------------ flow ------------------------------ */

function useAuthFlow(opts: { onSignedIn?: () => void; dest: string }) {
  const { signInGoogle, toast } = useStore();
  const [busy, setBusy] = useState<"gg" | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [ggOpen, setGgOpen] = useState(false);

  const doGoogle = async () => {
    setBusy("gg"); setErr(null);
    try {
      const u = await signInGoogle();
      toast(`Signed in with Google — ${u.login}`, "ok");
      opts.onSignedIn?.();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (/isn't connected/i.test(msg)) setGgOpen(true); // show setup guide, not an error
      else setErr(msg);
    } finally { setBusy(null); }
  };

  /* full-page redirect to GitHub's own authorize page — no forms here */
  const doGitHub = () => {
    setErr(null);
    try { startGitHubOAuth(opts.dest); }
    catch (e) { setErr(e instanceof Error ? e.message : String(e)); }
  };

  return { busy, err, setErr, doGoogle, doGitHub, ggOpen, setGgOpen };
}

/** Shown when Google sign-in isn't connected yet — pure info, zero inputs. */
function GoogleSetupHint() {
  const [copied, setCopied] = useState(false);
  const copy = () => {
    void navigator.clipboard?.writeText(GOOGLE_AUTHORIZED_ORIGINS.join("\n"));
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };
  return (
    <div className="mt-2.5 rounded-lg border border-ink-700 bg-ink-900 p-3.5 text-[11.5px] text-ink-400 leading-relaxed anim-fade">
      <div className="text-ink-200 font-medium mb-1.5">Google sign-in — one-time connection (free, ~2 min)</div>
      <ol className="list-decimal ml-4 space-y-1">
        <li>
          Open <a href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noreferrer"
            className="underline text-ink-300 hover:text-ink-100">Google Cloud → Credentials</a>
          {" "}→ Create credentials → OAuth client ID → <b className="text-ink-300">Web application</b>
        </li>
        <li>
          Add these <b className="text-ink-300">Authorized JavaScript origins</b>:
          <div className="mt-1 font-mono text-[10px] text-ink-500 space-y-0.5">
            {GOOGLE_AUTHORIZED_ORIGINS.map((o) => <div key={o} className="break-all">{o}</div>)}
          </div>
        </li>
        <li>The Client ID ships with the site once — nobody ever types it again.</li>
      </ol>
      <div className="flex gap-2 mt-2.5">
        <Btn kind="line" className="h-7 text-[11px]" onClick={copy}>{copied ? "Copied ✓" : "Copy origins"}</Btn>
        <Btn kind="line" className="h-7 text-[11px]" onClick={() => window.open("https://console.cloud.google.com/apis/credentials", "_blank", "noreferrer")}>
          Open console ↗
        </Btn>
      </div>
    </div>
  );
}

function GoogleBtn({ f, className }: { f: ReturnType<typeof useAuthFlow>; className?: string }) {
  return (
    <Btn kind="line" className={className} disabled={f.busy === "gg"} onClick={() => void f.doGoogle()}>
      <GoogleGlyph size={14} /> {f.busy === "gg" ? "Connecting…" : "Continue with Google"}
    </Btn>
  );
}

function GitHubBtn({ f, className }: { f: ReturnType<typeof useAuthFlow>; className?: string }) {
  return (
    <Btn kind="line" className={className} onClick={f.doGitHub}>
      <GithubGlyph size={14} /> Connect GitHub
    </Btn>
  );
}

function AuthError({ f }: { f: ReturnType<typeof useAuthFlow> }) {
  const { cloud } = useStore();
  const msg = f.err || (cloud.state !== "on" ? cloud.error : null);
  if (!msg) return null;
  return <div className="mt-2 text-[11.5px] text-danger anim-fade">{humanError(msg)}</div>;
}

/* --------------------------- signed-in row --------------------------- */

function SignedInRow() {
  const { cloud, signOut, syncNow, toast } = useStore();
  if (cloud.state !== "on" || !cloud.user) return null;
  const where = cloud.provider === "google" ? "google drive" : "github";
  return (
    <>
      <div className="flex items-center gap-3 flex-wrap">
        {cloud.user.avatar
          ? <img src={cloud.user.avatar} alt="" referrerPolicy="no-referrer"
              className="size-9 rounded-full border border-ink-600 bg-ink-800 shrink-0" />
          : <span className="size-9 rounded-full border border-ink-600 bg-ink-800 grid place-items-center shrink-0 text-ink-300"><ShieldCheck size={15} /></span>}
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-[13px] font-semibold text-ink-100 truncate">{cloud.user.login}</span>
            <Tag tone="green">sqlite · {where}</Tag>
          </div>
          <div className="font-mono text-[10.5px] text-ink-500 mt-0.5">
            research db on {where}{cloud.lastSync ? ` · last sync ${timeAgo(cloud.lastSync)}` : " · not synced yet"}
          </div>
        </div>
        <div className="ml-auto flex gap-2">
          <Btn kind="line" disabled={cloud.syncing} onClick={() => { void syncNow(); toast("Syncing database…", "info"); }}>
            <RefreshCw size={12} className={cloud.syncing ? "animate-spin" : undefined} /> {cloud.syncing ? "Syncing" : "Sync now"}
          </Btn>
          <Btn kind="line" onClick={() => { signOut(); toast("Signed out — history stays on this device", "warn"); }}>Sign out</Btn>
        </div>
      </div>
      {cloud.error && <div className="mt-2.5 text-[11.5px] text-amberish">sync issue: {cloud.error}</div>}
    </>
  );
}

/* ------------------------------ variants ------------------------------ */

/** Full card — used on the History page. */
export function AuthCard() {
  const { cloud } = useStore();
  const f = useAuthFlow({ dest: window.location.hash || "#console" });
  const signedIn = cloud.state === "on" && !!cloud.user;

  return (
    <Panel className="mb-4">
      {signedIn ? <SignedInRow /> : (
        <>
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="min-w-0 flex-1">
              <div className="text-[13px] font-semibold text-ink-100">Sign in to sync your history</div>
              <div className="text-[11.5px] text-ink-400 mt-0.5 leading-relaxed">
                One click — connect GitHub. Every research run then saves into a real SQLite database
                kept in <b className="text-ink-300 font-medium">your</b> GitHub, so it survives cleared
                caches, closed tabs and new machines.
              </div>
            </div>
            <div className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto">
              {GG_ON && <GoogleBtn f={f} />}
              <GitHubBtn f={f} className={GG_ON ? undefined : "w-full sm:w-auto"} />
            </div>
          </div>
          <AuthError f={f} />
          {f.ggOpen && <GoogleSetupHint />}
          <div className="mt-2.5 text-[10.5px] text-ink-500">
            no forms, no tokens to paste — GitHub registers itself on first connect; the database is created
            inside your own account.
          </div>
        </>
      )}
    </Panel>
  );
}

/** Compact block for the landing page — signs in, then walks into the console. */
export function LandingAuth({ onSignedIn }: { onSignedIn: () => void }) {
  const { cloud } = useStore();
  const f = useAuthFlow({ onSignedIn, dest: "#console" });
  const signedIn = cloud.state === "on" && !!cloud.user;

  if (signedIn && cloud.user) {
    return (
      <div className="flex items-center gap-2.5 h-10 px-3.5 rounded-xl border border-ink-700 bg-ink-900/70 backdrop-blur-sm anim-fade max-w-[420px]">
        {cloud.user.avatar
          ? <img src={cloud.user.avatar} alt="" referrerPolicy="no-referrer" className="size-6 rounded-full border border-ink-600" />
          : <span className="text-ink-400"><ShieldCheck size={14} /></span>}
        <span className="text-[12px] text-ink-200 truncate">signed in as <b className="text-ink-100 font-medium">{cloud.user.login}</b></span>
        <Tag tone="green" className="ml-auto shrink-0">synced</Tag>
      </div>
    );
  }

  return (
    <div className="max-w-[460px]">
      <div className="rounded-2xl border border-ink-700 bg-ink-900/85 backdrop-blur-sm p-4 sm:p-5 shadow-[0_18px_50px_-20px_rgba(0,0,0,0.9)]">
        <div className="flex items-baseline justify-between gap-3 mb-3.5">
          <span className="font-disp font-semibold text-[15.5px] tracking-[0.03em] text-ink-100">
            auth<span className="text-blood">.spy</span>
          </span>
          <span className="font-mono text-[9.5px] uppercase tracking-[0.16em] text-ink-500 shrink-0">no forms · no tokens</span>
        </div>

        <div className="flex flex-col sm:flex-row gap-2">
          {GG_ON && <GoogleBtn f={f} className="flex-1 h-12 text-[13.5px]" />}
          <button
            onClick={f.doGitHub}
            className="focusable w-full sm:flex-1 h-12 rounded-xl bg-blood text-ink-100 text-[14px] font-semibold tracking-tight inline-flex items-center justify-center gap-2.5 hover:brightness-110 active:scale-[0.99] transition cursor-pointer"
          >
            <GithubGlyph size={17} /> Connect GitHub
          </button>
        </div>

        <AuthError f={f} />
        {f.ggOpen && <GoogleSetupHint />}

        <p className="mt-3 text-[11.5px] text-ink-500 leading-relaxed">
          one click — every research run saves into a real SQLite database inside your own GitHub account.
          cleared cache, closed tab, new machine: it's all still there.
        </p>
      </div>
    </div>
  );
}
