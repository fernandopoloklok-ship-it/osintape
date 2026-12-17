/** Daily caps are currently paused; keep the tier constants for easy restoration. */
export const DAILY_LOOKUP_LIMIT_ENABLED = false;
export const FREE_DAILY_LOOKUP_LIMIT = 10;
export const PRO_DAILY_LOOKUP_LIMIT = 60;
/** Maximum retained usage value; individual plans may enforce a lower cap. */
export const DAILY_LOOKUP_LIMIT = PRO_DAILY_LOOKUP_LIMIT;
export const UNLIMITED_GITHUB_LOGINS = new Set(["fernandopoloklok"]);
/** Add paid Pro GitHub logins here; no billing/subscription integration exists yet. */
export const PRO_GITHUB_LOGINS = new Set<string>(["necroworkss", "fernandopoloklok-ship-it"]);

export interface DailyLookupUsage { day: string; used: number }

export function utcDay(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

export function normalizeDailyUsage(value: unknown, date = new Date(), max = DAILY_LOOKUP_LIMIT): DailyLookupUsage {
  const today = utcDay(date);
  if (!value || typeof value !== "object") return { day: today, used: 0 };
  const stored = value as Partial<DailyLookupUsage>;
  if (stored.day !== today || !Number.isFinite(stored.used)) return { day: today, used: 0 };
  return { day: today, used: Math.max(0, Math.min(max, Math.floor(stored.used as number))) };
}

export function reserveDailyLookup(value: unknown, date = new Date(), limit = DAILY_LOOKUP_LIMIT): { allowed: boolean; usage: DailyLookupUsage } {
  const usage = normalizeDailyUsage(value, date);
  if (usage.used >= limit) return { allowed: false, usage };
  return { allowed: true, usage: { ...usage, used: usage.used + 1 } };
}

export function isUnlimitedLookupUser(provider: string | null | undefined, login: string | null | undefined): boolean {
  return provider?.toLowerCase() === "github" && !!login && UNLIMITED_GITHUB_LOGINS.has(login.trim().toLowerCase());
}

export function isProLookupUser(provider: string | null | undefined, login: string | null | undefined): boolean {
  return provider?.toLowerCase() === "github" && !!login && PRO_GITHUB_LOGINS.has(login.trim().toLowerCase());
}

export function getDailyLookupLimit(provider: string | null | undefined, login: string | null | undefined): number {
  return isProLookupUser(provider, login) ? PRO_DAILY_LOOKUP_LIMIT : FREE_DAILY_LOOKUP_LIMIT;
}
