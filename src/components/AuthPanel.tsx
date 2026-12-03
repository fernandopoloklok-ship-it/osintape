import { useState } from "react";
import { RefreshCw, ShieldCheck } from "lucide-react";
import { timeAgo } from "../lib/engine";
import { useStore } from "../lib/store";
import { hasGoogleClientId, setGoogleClientId } from "../lib/cloud";
import { Btn, GithubGlyph, GoogleGlyph, Panel, Tag, inputCls } from "./ui";
import { cn } from "../utils/cn";

/* ------------------------------ shared bits ------------------------------ */

function useAuthFlow(onSignedIn?: () => void) {
  const { signInGitHub, signInGoogle, toast } = useStore();
  const [pat, setPat] = useState("");
  const [patOpen, setPatOpen] = useState(false);
  const [gidOpen, setGidOpen] = useState(false);
  const [gid, setGid] = useState("");
  const [busy, setBusy] = useState<"gh" | "gg" | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const fail = (e: unknown) => setErr(e instanceof Error ? e.message : String(e));

  const doGitHub = async () => {
    setBusy("gh"); setErr(null);
    try {
      const u = await signInGitHub(pat);
      setPat(""); setPatOpen(false);
      toast(`Signed in as ${u.login} — GitHub database connected`, "ok");
      onSignedIn?.();
    } catch (e) { fail(e); } finally { setBusy(null); }
  };

  const doGoogle = async () => {
    setBusy("gg"); setErr(null);
    if (!hasGoogleClientId()) { setGidOpen(true); setBusy(null); return; }
    try {
      const u = await signInGoogle();
      toast(`Signed in with Google — ${u.login}`, "ok");
      onSignedIn?.();
    } catch (e) { fail(e); } finally { setBusy(null); }
  };

  const saveGid = () => {
    if (!gid.trim()) return;
    setGoogleClientId(gid);
    setGid(""); setGidOpen(false);
    void doGoogle();
  };

  return {
    pat, setPat, patOpen, setPatOpen, gidOpen, setGidOpen, gid, setGid,
    busy, err, setErr, doGitHub, doGoogle, saveGid,
  };
}

function GoogleClientIdBox({ f }: { f: ReturnType<typeof useAuthFlow> }) {
  if (!f.gidOpen) return null;
  return (
    <div className="mt-2 rounded-lg border border-ink-700 bg-ink-900 p-3 anim-fade">
      <div className="text-[11.5px] text-ink-300 mb-1.5">
        Google Client ID <span className="text-ink-500">— one-time setup, stays in this browser</span>
      </div>
      <div className="flex gap-2">
        <input
          value={f.gid} onChange={(e) => f.setGid(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") f.saveGid(); }}
          placeholder="1234567890-xxxx.apps.googleusercontent.com"
          className={cn(inputCls, "font-mono text-[12px]")}
        />
        <Btn kind="line" disabled={!f.gid.trim()} onClick={f.saveGid}>Save</Btn>
      </div>
      <div className="mt-2 text-[10.5px] text-ink-500 leading-relaxed">
        Free · about a minute:{" "}
        <a href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noreferrer"
          className="underline text-ink-400 hover:text-ink-200">Google Cloud → Credentials</a>{" "}
        → Create credentials → OAuth client ID (Web application) → paste it above and add this exact
        Authorized JavaScript origin:
        <code className="block mt-1 font-mono text-[10px] text-ink-400 bg-ink-850 rounded px-1.5 py-1 break-all">
          {window.location.origin}
        </code>
      </div>
    </div>
  );
}

function GitHubPatBox({ f }: { f: ReturnType<typeof useAuthFlow> }) {
  if (!f.patOpen) return null;
  return (
    <div className="mt-2 flex gap-2 anim-fade">
      <input
        type="password" value={f.pat} onChange={(e) => f.setPat(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter" && f.pat.trim() && !f.busy) void f.doGitHub(); }}
        placeholder="GitHub token · gist scope"
        className={cn(inputCls, "font-mono")}
      />
      <Btn kind="solid" disabled={f.busy === "gh" || !f.pat.trim()} onClick={() => void f.doGitHub()}>
        {f.busy === "gh" ? "Connecting…" : "Connect"}
      </Btn>
    </div>
  );
}

function GoogleBtn({ f, className }: { f: ReturnType<typeof useAuthFlow>; className?: string }) {
  return (
    <Btn kind="line" className={cn("justify-center", className)} disabled={f.busy === "gg"} onClick={() => void f.doGoogle()}>
      <GoogleGlyph size={14} /> {f.busy === "gg" ? "Connecting…" : "Continue with Google"}
    </Btn>
  );
}

function GitHubBtn({ f, className }: { f: ReturnType<typeof useAuthFlow>; className?: string }) {
  return (
    <Btn kind="line" className={cn("justify-center", className)}
      onClick={() => { f.setErr(null); f.setPatOpen((v) => !v); }}>
      <GithubGlyph size={14} /> Continue with GitHub
    </Btn>
  );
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
  const f = useAuthFlow();
  const signedIn = cloud.state === "on" && !!cloud.user;

  return (
    <Panel className="mb-4">
      {signedIn ? <SignedInRow /> : (
        <>
          <div className="flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="min-w-0 flex-1">
              <div className="text-[13px] font-semibold text-ink-100">Sign in to sync your history</div>
              <div className="text-[11.5px] text-ink-400 mt-0.5 leading-relaxed">
                Every research run saves into a real SQLite database kept in <b className="text-ink-300 font-medium">your</b> Google Drive
                or <b className="text-ink-300 font-medium">your</b> GitHub — close the tab, clear the cache, new machine:
                sign back in and it is all still here.
              </div>
            </div>
            <div className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto">
              <GoogleBtn f={f} />
              <GitHubBtn f={f} />
            </div>
          </div>
          <GoogleClientIdBox f={f} />
          <GitHubPatBox f={f} />
          {f.err && <div className="mt-2 text-[11.5px] text-danger">{f.err}</div>}
          <div className="mt-2.5 text-[10.5px] text-ink-500">
            tokens stay in this browser only — no server of ours. GitHub needs a classic token with{" "}
            <span className="text-ink-400">gist</span> scope:{" "}
            <a href="https://github.com/settings/tokens/new?scopes=gist&description=osintape" target="_blank" rel="noreferrer"
              className="underline text-ink-400 hover:text-ink-200">create one →</a>
          </div>
        </>
      )}
    </Panel>
  );
}

/** Compact block for the landing page — signs in, then walks into the console. */
export function LandingAuth({ onSignedIn }: { onSignedIn: () => void }) {
  const { cloud } = useStore();
  const f = useAuthFlow(onSignedIn);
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
    <div className="max-w-[420px]">
      <div className="flex items-center gap-3 mb-2.5">
        <span className="h-px flex-1 bg-ink-800" />
        <span className="font-mono text-[9.5px] uppercase tracking-[0.2em] text-ink-500">sign up — keep every report</span>
        <span className="h-px flex-1 bg-ink-800" />
      </div>
      <div className="flex flex-col sm:flex-row gap-2">
        <GoogleBtn f={f} className="flex-1" />
        <GitHubBtn f={f} className="flex-1" />
      </div>
      <GoogleClientIdBox f={f} />
      <GitHubPatBox f={f} />
      {f.err && <div className="mt-2 text-[11.5px] text-danger anim-fade">{f.err}</div>}
      <p className="mt-2.5 text-[10.5px] text-ink-600 leading-relaxed">
        optional — research stays saved on this device either way. signed in, it follows you everywhere.
      </p>
    </div>
  );
}
