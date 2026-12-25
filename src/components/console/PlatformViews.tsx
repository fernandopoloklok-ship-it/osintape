import { useState } from "react";
import { Phone } from "lucide-react";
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

export function DiscordRobloxView() {
  return (
    <div>
      <Head icon={<DiscordGlyph size={20} />} title="Discord to Roblox" sub="Follows only an explicit Roblox link returned by a public Discord profile source · no username guessing" />
      <Runner type="discord" only={["Discord → Roblox"]} label="id" placeholder="Discord user ID" examples={["175928847299117063", "80351110224678912"]} />
    </div>
  );
}

export function RobloxView() {
  return (
    <div>
      <Head icon={<RobloxGlyph size={18} />} title="Roblox" sub="account resolution via public relay · id, creation, ban state · ArchiveHunt breach rows" />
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

/* The retired platform rows (FiveM, Twitch, Bluesky, YouTube channel,
   Telegram, Linktree, SoundCloud) are gone: the provider publishes no API
   for them, so their pages would only ever answer "unavailable". */
