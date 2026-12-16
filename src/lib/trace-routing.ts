import type { KryptoniteModule } from "./kryptonite";

export type TraceMode = "auto" | KryptoniteModule;
export type TraceRoute = { module: KryptoniteModule; query: string; label: string } | { error: string };

const LABELS: Record<KryptoniteModule, string> = {
  email: "Email",
  username: "Username",
  name: "Full name",
  footprint: "Footprint",
  telegram: "Telegram",
  ip: "IPv4 address",
  social: "Social profiles",
};

export function cleanTraceRequest(input: string): string {
  return input.trim()
    .replace(/^(?:(?:hey|hello|hi)[, ]+)?(?:(?:can|could|would) you\s+)?(?:please\s+)?(?:trace|look\s*up|search(?:\s+for)?|investigate|find|check)\s+/i, "")
    .replace(/^(?:(?:an?|my|the)\s+)?(?:email address|email|user name|username|handle|full name|name|ip address|ipv4|ip|telegram(?: username| account)?|footprint|social(?: profile)?)\s*(?::|=|\s+(?:is\s+)?)\s*/i, "")
    .trim();
}

export function routeTraceQuery(input: string, selected: TraceMode = "auto"): TraceRoute {
  const query = cleanTraceRequest(input);
  const email = query.match(/[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+/i)?.[0];
  const labelFor = (module: KryptoniteModule) => LABELS[module];

  if (/^\d{15,25}$/.test(query) || /^<@!?\d{15,25}>$/.test(query) || /discord(?:app)?\.com\/users?\/\d{15,25}/i.test(query)) {
    return { error: "Discord IDs aren’t an enabled lookup mode here. Choose one of the supported modes instead." };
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

  if (email) return { module: "email", query: email.toLowerCase(), label: labelFor("email") };
  if (/^(?:\d{1,3}\.){3}\d{1,3}$/.test(query)) return { module: "ip", query, label: labelFor("ip") };
  const telegram = query.match(/^(?:https?:\/\/)?(?:www\.)?t\.me\/([a-z0-9_]{5,32})\/?$/i);
  if (telegram) return { module: "telegram", query: telegram[1], label: labelFor("telegram") };
  if (/^[\p{L}\p{M}][\p{L}\p{M}'’.-]*(?:\s+[\p{L}\p{M}][\p{L}\p{M}'’.-]*){1,5}$/u.test(query)) {
    return { module: "name", query, label: labelFor("name") };
  }
  if (/^@?[a-z0-9_.-]{2,64}$/i.test(query)) return { module: "social", query: query.replace(/^@/, ""), label: labelFor("social") };
  return { error: "I couldn’t match that to a supported identifier. Choose a lookup mode, or try an email, username, full name, Telegram link, or IPv4 address." };
}
