import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

type LicenseSession = { sub: "license"; tier: "regular" | "owner"; quotaId?: string; accountId?: string; iat: number; exp: number };

function keyMatches(candidate: unknown, expected: string): boolean {
  if (!expected || typeof candidate !== "string" || candidate.length > 256) return false;
  const left = Buffer.from(candidate, "utf8");
  const right = Buffer.from(expected, "utf8");
  return left.length === right.length && timingSafeEqual(left, right);
}

function licenseKeyMatches(candidate: unknown): boolean {
  return keyMatches(candidate, process.env.LICENSE_KEY || "");
}

function ownerKeyMatches(candidate: unknown): boolean {
  return keyMatches(candidate, process.env.OWNERSHIP_KEY || "");
}

function sign(payload: string, secret: string): string {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

export function issueLicenseSession(now = Date.now(), tier: "regular" | "owner" = "regular", quotaId?: string, accountId?: string): { token: string; expiresAt: number; tier: "regular" | "owner"; accountId: string } | null {
  const secret = process.env.LICENSE_SESSION_SECRET || "";
  if (secret.length < 32) return null;
  const stableQuotaId = tier === "regular" ? quotaId ?? createHmac("sha256", secret).update(`session:${now}:${randomBytes(16).toString("hex")}`).digest("base64url") : undefined;
  const stableAccountId = accountId ?? createHmac("sha256", secret).update(`account:${tier}:${stableQuotaId ?? "legacy-owner"}`).digest("base64url");
  const session: LicenseSession = { sub: "license", tier, ...(stableQuotaId ? { quotaId: stableQuotaId } : {}), accountId: stableAccountId, iat: now, exp: now + SESSION_TTL_MS };
  const payload = Buffer.from(JSON.stringify(session)).toString("base64url");
  return { token: `${payload}.${sign(payload, secret)}`, expiresAt: session.exp, tier, accountId: stableAccountId };
}

export function verifyLicenseToken(token: unknown, now = Date.now()): LicenseSession | null {
  const secret = process.env.LICENSE_SESSION_SECRET || "";
  if (secret.length < 32 || typeof token !== "string" || token.length > 2048) return null;
  const parts = token.split(".");
  if (parts.length !== 2 || !/^[A-Za-z0-9_-]+$/.test(parts[0]) || !/^[A-Za-z0-9_-]+$/.test(parts[1])) return null;
  const expected = Buffer.from(sign(parts[0], secret));
  const supplied = Buffer.from(parts[1]);
  if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) return null;
  try {
    const session = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8")) as LicenseSession;
    if (session.sub !== "license" || (session.tier !== undefined && !["regular", "owner"].includes(session.tier)) || (session.quotaId !== undefined && !/^[A-Za-z0-9_-]{20,100}$/.test(session.quotaId)) || (session.accountId !== undefined && !/^[A-Za-z0-9_-]{20,100}$/.test(session.accountId)) || !Number.isSafeInteger(session.iat) || !Number.isSafeInteger(session.exp)) return null;
    if (session.iat > now + 60_000 || session.exp <= now || session.exp - session.iat > SESSION_TTL_MS) return null;
    const tier = session.tier ?? "regular";
    const quotaId = tier === "regular" ? session.quotaId ?? createHmac("sha256", secret).update(`legacy:${parts[0]}`).digest("base64url") : undefined;
    const accountId = session.accountId ?? createHmac("sha256", secret).update(`account:legacy:${tier}:${quotaId ?? "owner"}`).digest("base64url");
    return { ...session, tier, ...(quotaId ? { quotaId } : {}), accountId };
  } catch { return null; }
}

export function licenseTokenFromRequest(req: any): string | null {
  const authorization = req.headers?.authorization;
  if (typeof authorization !== "string" || authorization.length > 2100) return null;
  const match = /^Bearer\s+([A-Za-z0-9_.-]+)$/i.exec(authorization);
  return match?.[1] ?? null;
}

export function hasValidLicense(req: any): boolean {
  return !!verifyLicenseToken(licenseTokenFromRequest(req));
}

export function authenticateLicenseKey(candidate: unknown): { token: string; expiresAt: number; tier: "regular" | "owner"; accountId: string } | null {
  if (!licenseKeyMatches(candidate)) return null;
  const secret = process.env.LICENSE_SESSION_SECRET || "";
  const quotaId = createHmac("sha256", secret).update(`license:${candidate as string}`).digest("base64url");
  const accountId = createHmac("sha256", secret).update(`account:regular:${candidate as string}`).digest("base64url");
  return issueLicenseSession(Date.now(), "regular", quotaId, accountId);
}

export function authenticateOwnershipKey(candidate: unknown): { token: string; expiresAt: number; tier: "regular" | "owner"; accountId: string } | null {
  if (!ownerKeyMatches(candidate)) return null;
  const secret = process.env.LICENSE_SESSION_SECRET || "";
  const accountId = createHmac("sha256", secret).update(`account:owner:${candidate as string}`).digest("base64url");
  return issueLicenseSession(Date.now(), "owner", undefined, accountId);
}
