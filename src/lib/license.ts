export const LICENSE_SESSION_STORAGE_KEY = "intelz_license_session_v1";
const LICENSE_API_URLS = [
  "https://osintape-api.vercel.app/api/license",
  "https://osintape-api-fernandopoloklok-5962s-projects.vercel.app/api/license",
];
const lookupReservations: Array<{ value: string; expiresAt: number }> = [];

export function loadLicenseToken(): string | null {
  try {
    const token = localStorage.getItem(LICENSE_SESSION_STORAGE_KEY);
    return token && token.length <= 2048 ? token : null;
  } catch { return null; }
}

export function saveLicenseToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(LICENSE_SESSION_STORAGE_KEY, token);
    else localStorage.removeItem(LICENSE_SESSION_STORAGE_KEY);
  } catch { /* The current tab can still use the in-memory session. */ }
}

async function callLicenseApi(body: Record<string, unknown>, token?: string): Promise<any> {
  let lastError: unknown;
  for (const endpoint of LICENSE_API_URLS) {
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(body),
        credentials: "omit",
        redirect: "error",
        signal: AbortSignal.timeout(12_000),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(typeof payload?.error === "string" ? payload.error : "License service rejected the request.");
      return payload;
    } catch (error) {
      lastError = error;
      if (error instanceof Error && !["TypeError", "TimeoutError", "AbortError"].includes(error.name)) throw error;
    }
  }
  if (lastError instanceof Error && lastError.name === "TimeoutError") {
    throw new Error("License service timed out. Please retry.");
  }
  throw new Error("Could not reach the license service. Check your connection and retry.");
}

export function licenseAccountId(token: string | null): string | null {
  if (!token || token.length > 2048) return null;
  try {
    const segment = token.split(".")[0];
    const base64 = segment.replace(/-/g, "+").replace(/_/g, "/");
    const payload = JSON.parse(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, "=")));
    if (typeof payload?.accountId === "string" && /^[A-Za-z0-9_-]{20,100}$/.test(payload.accountId)) return payload.accountId;
    if (payload?.tier === "regular" && typeof payload?.quotaId === "string" && /^[A-Za-z0-9_-]{20,100}$/.test(payload.quotaId)) return `legacy-r-${payload.quotaId}`;
    if (payload?.tier === "owner") return "legacy-owner-session-scope";
  } catch { /* token is absent, malformed, or predates account scoping */ }
  return null;
}

export async function signInWithLicenseKey(key: string, owner = false): Promise<{ token: string; expiresAt: number; tier: "regular" | "owner"; accountId: string }> {
  const result = await callLicenseApi({ action: owner ? "login-owner" : "login", key });
  const accountId = licenseAccountId(typeof result?.token === "string" ? result.token : null);
  if (typeof result?.token !== "string" || typeof result?.expiresAt !== "number" || !["regular", "owner"].includes(result?.tier) || !accountId) {
    throw new Error("License service returned an invalid session.");
  }
  return { token: result.token, expiresAt: result.expiresAt, tier: result.tier, accountId };
}

export async function verifyLicenseSession(token: string): Promise<{ valid: boolean; tier?: "regular" | "owner"; accountId?: string }> {
  try {
    const result = await callLicenseApi({ action: "verify" }, token);
    return { valid: result?.ok === true && typeof result?.expiresAt === "number", tier: result?.tier === "owner" ? "owner" : "regular", accountId: licenseAccountId(token) ?? undefined };
  } catch { return { valid: false }; }
}


export async function reserveLicenseLookup(token: string, kind: "general" | "agent"): Promise<void> {
  if (!token || token.length > 2048) throw new Error("A valid license session is required before looking up.");
  const result = await callLicenseApi({ action: "reserve", kind }, token);
  if (result?.ok !== true) throw new Error("The license service could not reserve this lookup.");
  if (typeof result.reservation === "string" && result.reservation.length <= 100) {
    lookupReservations.push({ value: result.reservation, expiresAt: Date.now() + 9 * 60_000 });
    if (lookupReservations.length > 100) lookupReservations.splice(0, lookupReservations.length - 100);
  }
}

export function takeLookupReservation(): string | null {
  while (lookupReservations.length && lookupReservations[0].expiresAt <= Date.now()) lookupReservations.shift();
  return lookupReservations.shift()?.value ?? null;
}
