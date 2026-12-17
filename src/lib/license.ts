const LICENSE_TOKEN_KEY = "intelz_license_session_v1";
const LICENSE_API_URLS = [
  "https://osintape-api.vercel.app/api/license",
  "https://osintape-api-fernandopoloklok-5962s-projects.vercel.app/api/license",
];
const lookupReservations: Array<{ value: string; expiresAt: number }> = [];

export function loadLicenseToken(): string | null {
  try {
    const token = localStorage.getItem(LICENSE_TOKEN_KEY);
    return token && token.length <= 2048 ? token : null;
  } catch { return null; }
}

export function saveLicenseToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(LICENSE_TOKEN_KEY, token);
    else localStorage.removeItem(LICENSE_TOKEN_KEY);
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

export async function signInWithLicenseKey(key: string, owner = false): Promise<{ token: string; expiresAt: number; tier: "regular" | "owner" }> {
  const result = await callLicenseApi({ action: owner ? "login-owner" : "login", key });
  if (typeof result?.token !== "string" || typeof result?.expiresAt !== "number" || !["regular", "owner"].includes(result?.tier)) {
    throw new Error("License service returned an invalid session.");
  }
  return { token: result.token, expiresAt: result.expiresAt, tier: result.tier };
}

export async function verifyLicenseSession(token: string): Promise<{ valid: boolean; tier?: "regular" | "owner" }> {
  try {
    const result = await callLicenseApi({ action: "verify" }, token);
    return { valid: result?.ok === true && typeof result?.expiresAt === "number", tier: result?.tier === "owner" ? "owner" : "regular" };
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
