export const DAILY_LOOKUP_LIMIT = 60;
export const DAILY_AGENT_LOOKUP_LIMIT = 10;
export const UNLIMITED_GITHUB_LOGINS = new Set(["fernandopoloklok"]);

export interface DailyLookupUsage { day: string; used: number }

export function utcDay(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

export function normalizeDailyUsage(value: unknown, date = new Date(), limit = DAILY_LOOKUP_LIMIT): DailyLookupUsage {
  const today = utcDay(date);
  if (!value || typeof value !== "object") return { day: today, used: 0 };
  const stored = value as Partial<DailyLookupUsage>;
  if (stored.day !== today || !Number.isFinite(stored.used)) return { day: today, used: 0 };
  return { day: today, used: Math.max(0, Math.min(limit, Math.floor(stored.used as number))) };
}

export function reserveDailyLookup(value: unknown, date = new Date(), limit = DAILY_LOOKUP_LIMIT): { allowed: boolean; usage: DailyLookupUsage } {
  const usage = normalizeDailyUsage(value, date, limit);
  if (usage.used >= limit) return { allowed: false, usage };
  return { allowed: true, usage: { ...usage, used: usage.used + 1 } };
}

export function isUnlimitedLookupUser(provider: string | null | undefined, login: string | null | undefined): boolean {
  return provider?.toLowerCase() === "github" && !!login && UNLIMITED_GITHUB_LOGINS.has(login.trim().toLowerCase());
}
