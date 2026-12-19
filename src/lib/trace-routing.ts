import type { IntelZModule } from "./kryptonite";
import { extractDiscordId, looksPhone } from "./engine";

export type TraceMode = "auto" | IntelZModule | "discordProfile";
export type TraceRoute = { module: IntelZModule | "discordProfile"; query: string; label: string } | { error: string };

const LABELS: Record<IntelZModule, string> = {
  email: "Email",
  username: "Username",
  name: "Full name",
  footprint: "Footprint",
  telegram: "Telegram",
  ip: "IPv4 address",
  social: "Social profiles",
  phone: "Phone",
  discord: "Discord",
  roblox: "Roblox",
  fivem: "FiveM",
  domain: "Domain",
  password: "Password",
};

export function cleanTraceRequest(input: string): string {
  return input.trim()
    .replace(/^(?:(?:hey|hello|hi)[, ]+)?(?:(?:can|could|would) you\s+)?(?:please\s+)?(?:trace|look\s*up|search(?:\s+for)?|investigate|find|check)\s+/i, "")
    .replace(/^(?:(?:an?|my|the)\s+)?(?:discord(?: user)?(?: id| profile)?|user id|email address|email|user name|username|handle|full name|name|ip address|ipv4|ip|phone(?: number)?|telegram(?: username| account)?|footprint|social(?: profile)?)\s*(?::|=|\s+(?:is\s+)?)\s*/i, "")
    .trim();
}

export function routeTraceQuery(input: string, selected: TraceMode = "auto"): TraceRoute {
  const query = cleanTraceRequest(input);
  const email = query.match(/[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+/i)?.[0];
  const labelFor = (module: IntelZModule) => LABELS[module];
  const discordId = extractDiscordId(query);
  const discordRoute = (id: string) => ({ module: "discordProfile" as const, query: id, label: "Discord public profile" });

  if (selected === "discordProfile") {
    if (!discordId) return { error: "Enter a valid Discord user ID, mention, or profile URL for a public-profile lookup." };
    return discordRoute(discordId);
  }
  if (selected !== "auto") {
    if (selected === "email") {
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return { error: "That doesn’t look like a valid email address. Check it and try again." };
      return { module: selected, query: email.toLowerCase(), label: labelFor(selected) };
    }
    const telegram = query.match(/^(?:https?:\/\/)?(?:www\.)?t\.me\/([a-z0-9_]{5,32})\/?$/i);
    const normalized = selected === "telegram" && telegram ? telegram[1] : query.replace(/^@/, "");
    if (!normalized) return { error: `Add a value for the ${labelFor(selected).toLowerCase()} lookup.` };
    return { module: selected, query: normalized, label: labelFor(selected) };
  }

  if (discordId) return discordRoute(discordId);
  if (/^\d{15,25}$/.test(query) || /^<@!?\d{15,25}>$/.test(query) || /discord(?:app)?\.com\/users?\/\d{15,25}/i.test(query)) {
    return { error: "That doesn’t look like a valid Discord snowflake. Use a current Discord user ID, mention, or profile URL." };
  }
  if (email) return { module: "email", query: email.toLowerCase(), label: labelFor("email") };
  if (/^(?:\d{1,3}\.){3}\d{1,3}$/.test(query)) return { module: "ip", query, label: labelFor("ip") };
  if (looksPhone(query)) return { module: "phone", query, label: labelFor("phone") };
  const telegram = query.match(/^(?:https?:\/\/)?(?:www\.)?t\.me\/([a-z0-9_]{5,32})\/?$/i);
  if (telegram) return { module: "telegram", query: telegram[1], label: labelFor("telegram") };
  // FiveM server identifiers and Cfx.re profile links are their own shape —
  // route them to the FiveM module instead of failing the generic matcher.
  if (/^(?:fivem|license2?|steam|xbl|live|ip|psn):[A-Za-z0-9._:\-]{4,120}$/i.test(query)
    || /^(?:https?:\/\/)?(?:www\.)?(?:cfx\.re|forum\.cfx\.re|keymaster\.fivem\.net)\/\S+/i.test(query)) {
    return { module: "fivem", query, label: labelFor("fivem") };
  }
  if (/^[\p{L}\p{M}][\p{L}\p{M}'’.-]*(?:\s+[\p{L}\p{M}][\p{L}\p{M}'’.-]*){1,5}$/u.test(query)) {
    return { module: "name", query, label: labelFor("name") };
  }
  if (/^@?[a-z0-9_.-]{2,64}$/i.test(query)) return { module: "social", query: query.replace(/^@/, ""), label: labelFor("social") };
  return { error: "I couldn’t match that to a supported identifier. Choose a lookup mode, or try an email, username, full name, phone number, Telegram link, or IPv4 address." };
}
