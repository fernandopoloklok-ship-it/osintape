import { createHmac, timingSafeEqual } from "node:crypto";

const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

type LicenseSession = { sub: "license"; iat: number; exp: number };

function licenseKeyMatches(candidate: unknown): boolean {
  const expected = process.env.LICENSE_KEY || "";
  if (!expected || typeof candidate !== "string" || candidate.length > 256) return false;
  const left = Buffer.from(candidate, "utf8");
  const right = Buffer.from(expected, "utf8");
  return left.length === right.length && timingSafeEqual(left, right);
}

function sign(payload: string, secret: string): string {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

export function issueLicenseSession(now = Date.now()): { token: string; expiresAt: number } | null {
  const secret = process.env.LICENSE_SESSION_SECRET || "";
  if (secret.length < 32) return null;
  const session: LicenseSession = { sub: "license", iat: now, exp: now + SESSION_TTL_MS };
  const payload = Buffer.from(JSON.stringify(session)).toString("base64url");
  return { token: `${payload}.${sign(payload, secret)}`, expiresAt: session.exp };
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
    if (session.sub !== "license" || !Number.isSafeInteger(session.iat) || !Number.isSafeInteger(session.exp)) return null;
    if (session.iat > now + 60_000 || session.exp <= now || session.exp - session.iat > SESSION_TTL_MS) return null;
    return session;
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

export function authenticateLicenseKey(candidate: unknown): { token: string; expiresAt: number } | null {
  if (!licenseKeyMatches(candidate)) return null;
  return issueLicenseSession();
}
