import { useState } from "react";
import { Gamepad2, Bird, MonitorPlay, Play, Send, Cloud, Leaf, Phone, AlertTriangle } from "lucide-react";
import { Seg } from "../ui";
import { DiscordGlyph, RobloxGlyph, TikTokGlyph, GithubGlyph, RedditGlyph } from "../ui";
import { ViewHead } from "./Shell";
import Runner from "./Runner";

function Head({ icon, title, sub, right }: { icon: React.ReactNode; title: string; sub: string; right?: React.ReactNode }) {
  return (
    <ViewHead
      center
      title={title}
      sub={sub}
      glyph={right ? undefined : icon}
      right={right}
    />
  );
}

export function DiscordView() {
  const [mode, setMode] = useState<"discord" | "invite">("discord");
  return (
    <div>
      <Head icon={<DiscordGlyph size={20} />} title="Discord" sub="Public profile · source-labeled corpus records · linked accounts when sources respond"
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
      <Head icon={<RobloxGlyph size={18} />} title="Roblox" sub="account resolution via public relay · id, creation, ban state · InfoSight breach rows" />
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

/* ---------------- TikTok: source-backed profile lookup ---------------- */

export function TikTokView() {
  return (
    <div>
      <Head icon={<TikTokGlyph size={18} />} title="TikTok" sub="Source-backed public profile check · no heuristic account claims" />
      <Runner type="accounts" only={["TikTok"]} label="@" placeholder="TikTok handle or profile URL" examples={["khaby.lame", "charlidamelio"]} />
    </div>
  );
}

/* ---------------- focused rows for the shipped lookups ---------------- */

export function PhoneView() {
  return (
    <div>
      <Head icon={<Phone size={18} />} title="Phone" sub="Number intel · carrier and region parsing · source-labeled exposure rows" />
      <Runner type="phone" label="+63" placeholder="Phone number in international format" examples={["+639171234567", "+14155552671"]} />
    </div>
  );
}

export function FiveMView() {
  /* Retired: the lookup provider's API has no FiveM module. Their published
     catalogue is 20 ids (me…register) and their docs never mention
     fivem/cfx/gta — every FiveM query died on their own quoted
     "unknown module" 400. The proxy keeps its catalogue self-heal
     (api/kryptonite.ts); re-enable this row the day they publish a FiveM id. */
  return (
    <div>
      <Head icon={<Gamepad2 size={18} />} title="FiveM" sub="Not offered by the lookup provider · tool retired" />
      <div className="mx-auto max-w-[720px]">
        <div className="zore-card relative overflow-hidden rounded-2xl border border-ink-700 bg-ink-900 p-5">
          <div className="flex items-start gap-3">
            <AlertTriangle size={16} className="text-amberish mt-0.5 shrink-0" />
            <div className="min-w-0 space-y-3 text-[13px] leading-relaxed text-ink-300">
              <p>
                <span className="text-ink-100 font-medium">FiveM lookups are disabled.</span>{" "}
                The lookup provider&rsquo;s API publishes 20 modules — username, email,
                phone, ip, domain, roblox, minecraft, telegram and more — and none of
                them cover FiveM. Their documentation never mentions fivem, cfx, or gta,
                so every query would come back rejected with their own reason:
                <span className="font-mono text-amberish"> unknown module</span>.
              </p>
              <p className="text-ink-500 text-[12px]">
                Nothing runs from this page, so no lookup quota is spent here. If the
                provider ever adds a FiveM module, this tool re-enables with no further
                change.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function BlueskyView() {
  return (
    <div>
      <Head icon={<Bird size={18} />} title="Bluesky" sub="Public API profile — DID, followers, posts, bio when published" />
      <Runner type="username" only={["Bluesky"]} label="@" placeholder="Bluesky handle" examples={["alice.bsky.social"]} />
    </div>
  );
}

export function TwitchView() {
  return (
    <div>
      <Head icon={<MonitorPlay size={18} />} title="Twitch" sub="Channel page metadata — name, bio, location line when published" />
      <Runner type="username" only={["Twitch"]} label="twitch.tv/" placeholder="Twitch username" examples={["ninja", "shroud"]} />
    </div>
  );
}

export function YoutubeChannelView() {
  return (
    <div>
      <Head icon={<Play size={18} />} title="YouTube channel" sub="Channel page — subscribers, videos, views when published" />
      <Runner type="username" only={["YouTube"]} label="@" placeholder="YouTube channel handle" examples={["MrBeast", "pewdiepie"]} />
    </div>
  );
}

export function TelegramView() {
  return (
    <div>
      <Head icon={<Send size={18} />} title="Telegram" sub="Public t.me page metadata — title and bio when published" />
      <Runner type="username" only={["Telegram"]} label="t/" placeholder="Telegram username or t.me link" examples={["durov", "https://t.me/telegram"]} />
    </div>
  );
}

export function LinktreeView() {
  return (
    <div>
      <Head icon={<Leaf size={18} />} title="Linktree" sub="Public page metadata — display name and bio when published" />
      <Runner type="username" only={["Linktree"]} label="@" placeholder="Linktree username" examples={["linktree"]} />
    </div>
  );
}

export function SoundcloudView() {
  return (
    <div>
      <Head icon={<Cloud size={18} />} title="SoundCloud" sub="Public profile metadata — name, bio, location line when published" />
      <Runner type="username" only={["SoundCloud"]} label="soundcloud.com/" placeholder="SoundCloud username" examples={["soundcloud"]} />
    </div>
  );
}
