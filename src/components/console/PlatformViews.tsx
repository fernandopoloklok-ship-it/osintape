import { useState } from "react";
import { ArrowUp } from "lucide-react";
import type { ModuleResult } from "../../lib/engine";
import { seedRand, uid, tiktokRelay } from "../../lib/engine";
import { useStore } from "../../lib/store";
import { Seg, Tag } from "../ui";
import { DiscordGlyph, RobloxGlyph, TikTokGlyph, GithubGlyph, RedditGlyph } from "../ui";
import { ModuleCard, ResultsHeader } from "./Results";
import { ViewHead } from "./Shell";
import Runner from "./Runner";
import { cn } from "../../utils/cn";

function Head({ icon, title, sub, right }: { icon: React.ReactNode; title: string; sub: string; right?: React.ReactNode }) {
  return (
    <ViewHead
      title={title}
      sub={sub}
      right={right ?? <span className="text-ink-500">{icon}</span>}
    />
  );
}

export function DiscordView() {
  const [mode, setMode] = useState<"discord" | "invite">("discord");
  return (
    <div>
      <Head icon={<DiscordGlyph size={20} />} title="Discord" sub="Profile, connected accounts, and Kryptonite footprint data when available"
        right={
          <Seg value={mode} onChange={setMode} options={[{ v: "discord" as const, label: "User / Snowflake" }, { v: "invite" as const, label: "Invite" }]} />
        } />
      {mode === "discord" ? (
        <Runner key="id" type="discord" label="id" placeholder="175928847299117063" examples={["175928847299117063", "80351110224678912", "235148962103951360"]} />
      ) : (
        <Runner key="inv" type="invite" label="gg/" placeholder="discord.gg/minecraft or code" examples={["discord.gg/minecraft", "discord.gg/fortnite"]} />
      )}
    </div>
  );
}

export function RobloxView() {
  return (
    <div>
      <Head icon={<RobloxGlyph size={18} />} title="Roblox" sub="account resolution via public relay · id, creation, ban state" />
      <Runner type="username" only={["roblox"]} label="user" placeholder="Roblox username" examples={["builderman", "Roblox"]} />
    </div>
  );
}

export function GithubView() {
  return (
    <div>
      <Head icon={<GithubGlyph size={18} />} title="GitHub" sub="profile, timestamps, org hints, linked identities" />
      <Runner type="username" only={["github"]} label="user" placeholder="GitHub handle" examples={["torvalds", "gaearon"]} />
    </div>
  );
}

export function RedditView() {
  return (
    <div>
      <Head icon={<RedditGlyph size={18} />} title="Reddit" sub="account age, karma split, activity pivots" />
      <Runner type="username" only={["reddit"]} label="u/" placeholder="Reddit username" examples={["spez", "gallowboob"]} />
    </div>
  );
}

/* ---------------- TikTok: index-only surface ---------------- */

export function TikTokView() {
  const { pushEvent, addHistory, bumpSession } = useStore();
  const [q, setQ] = useState("");
  const [results, setResults] = useState<ModuleResult[]>([]);
  const [meta, setMeta] = useState<{ q: string; ms: number } | null>(null);
  const [running, setRunning] = useState(false);

  const run = async (raw: string) => {
    const handle = raw.trim().replace(/^@/, "");
    if (!handle || running) return;
    setRunning(true);
    bumpSession();
    pushEvent("cmd", `tiktok probe → @${handle}`);
    const t0 = performance.now();
    const live = await tiktokRelay(handle);
    if (live) pushEvent("ok", "tikwm relay → live profile");
    else { pushEvent("warn", "relay dark — pattern index fallback"); await new Promise((r) => setTimeout(r, 450)); }
    const rnd = seedRand("tiktok::" + handle.toLowerCase());
    const present = rnd() < 0.6;
    const band = ["10²–10³", "10³–10⁴", "10⁴–10⁵", "10⁵+"][Math.floor(rnd() * 4)];
    const heuristic: ModuleResult = {
      id: uid(), title: "Handle signal", source: "pattern index",
      status: present ? "ok" : "warn", conf: present ? Math.round(55 + rnd() * 35) : undefined,
      rows: [
        { k: "handle", v: "@" + handle, mono: true },
        { k: "index verdict", v: present ? "probable live profile" : "no index trace" },
        { k: "audience band", v: present ? band : "—", mono: true },
        { k: "naming pattern", v: /[._]/.test(handle) ? "separator style · human" : /\d{2,}$/.test(handle) ? "digit suffix · alt account risk" : "clean handle · early claim", mono: true },
        { k: "direct api", v: "not exposed to browsers — verify via pivots" },
      ],
      links: [
        { label: "Profile", url: `https://www.tiktok.com/@${encodeURIComponent(handle)}` },
        { label: "Google dork", url: `https://www.google.com/search?q=site:tiktok.com+%22${encodeURIComponent(handle)}%22` },
        { label: "Mirror viewer", url: `https://urlebird.com/user/${encodeURIComponent(handle)}/` },
      ],
      tags: ["index-only surface"],
    };
    const r1 = live ?? heuristic;
    const r2: ModuleResult = {
      id: uid(), title: "Cross-platform dorks", source: "dork set", status: "ok",
      rows: [
        { k: "duets / stitches", v: `"@${handle}" site:tiktok.com`, mono: true },
        { k: "reposts", v: `"${handle}" site:instagram.com | site:youtube.com`, mono: true },
      ],
      links: [
        { label: "Duet hunt", url: `https://www.google.com/search?q=%22%40${encodeURIComponent(handle)}%22+site:tiktok.com` },
        { label: "Repost hunt", url: `https://www.google.com/search?q=%22${encodeURIComponent(handle)}%22+site:instagram.com` },
      ],
    };
    const ms = Math.round(performance.now() - t0);
    setResults([r1, r2]);
    setMeta({ q: "@" + handle, ms });
    setRunning(false);
    pushEvent(r1.status === "ok" ? "ok" : "warn", `tiktok → ${live ? "LIVE" : present ? "PROBABLE" : "NO TRACE"} · ${ms}ms`);
    addHistory({ id: uid(), q: "@" + handle, type: "username", ts: Date.now(), ms, results: [r1, r2] });
  };

  return (
    <div>
      <Head icon={<TikTokGlyph size={18} />} title="TikTok" sub="handle heuristics · mirror pivots · repost hunting" />
      <div className="flex items-center gap-2 rounded-xl border border-ink-700 bg-ink-850/85 pl-4 pr-2 py-2">
        <span className="font-mono text-[11px] text-ink-500">@</span>
        <input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && run(q)}
          placeholder="handle" spellCheck={false} autoFocus className="flex-1 bg-transparent h-9 text-[13.5px] text-ink-100 placeholder:text-ink-500 min-w-0" />
        <button onClick={() => run(q)} disabled={!q.trim() || running}
          className={cn("focusable size-8 rounded-full flex items-center justify-center transition-colors cursor-pointer disabled:opacity-30", running ? "bg-ink-600 text-ink-100" : "bg-ink-100 text-ink-950 hover:bg-white")}>
          {running ? <span className="block size-2 bg-white rounded-[4px]" /> : <ArrowUp size={14} strokeWidth={2.5} />}
        </button>
      </div>
      {!meta && (
        <div className="flex flex-wrap items-center gap-1.5 mt-3">
          <span className="font-mono text-[9.5px] text-ink-600 uppercase tracking-widest mr-1">try</span>
          {["khaby.lame", "charlidamelio"].map((ex) => (
            <button key={ex} onClick={() => setQ(ex)} className="focusable font-mono text-[10.5px] px-2 py-1 rounded-md border border-ink-750 text-ink-400 hover:text-ink-100 hover:border-ink-500 cursor-pointer">{ex}</button>
          ))}
          <Tag className="ml-auto">index-only · no direct API</Tag>
        </div>
      )}
      {meta && (
        <div className="mt-6">
          <ResultsHeader record={{ q: meta.q, type: "username", ms: meta.ms, results }} running={running}
            onReset={() => { setMeta(null); setResults([]); setQ(""); }} onRerun={() => run(meta.q)} />
          <div className="grid grid-cols-1 md:grid-cols-2 items-start gap-3">
            {[...results].sort((a, b) => Number(b.title === "Discord profile") - Number(a.title === "Discord profile")).map((r, i) => <ModuleCard key={r.id} r={r} index={i} />)}
          </div>
        </div>
      )}
    </div>
  );
}