interface ExchangeRequest { code: string; redirect_uri: string; client_id: string; client_secret: string }

/** Host shown to the user so a failure names the sign-in service it tried. */
function hostOf(endpoint: string): string {
  try { return new URL(endpoint).host; } catch { return endpoint; }
}

type Outcome =
  | { ok: true; token: string }
  /** unreachable: the request never produced an HTTP response (network/CORS/DNS). */
  | { ok: false; unreachable: boolean; message: string };

/**
 * One attempt against one host.
 *
 * "Unreachable" is deliberately separated from "the host answered with an
 * error": only the former is worth retrying on a different mirror. A host that
 * replies "bad_verification_code" has spoken, and retrying elsewhere would burn
 * the one-time code.
 */
async function attempt(endpoint: string, request: ExchangeRequest): Promise<Outcome> {
  const host = hostOf(endpoint);
  let res: Response;
  try {
    res = await fetch(endpoint, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request), signal: AbortSignal.timeout(12000),
      redirect: "error", cache: "no-store", credentials: "omit",
    });
  } catch {
    // A network error, a CORS rejection and an error page with no CORS headers
    // all land here and are indistinguishable to the browser.
    return { ok: false, unreachable: true, message: `${host} did not answer` };
  }

  const contentType = res.headers.get("content-type") || "";
  if (!contentType.includes("json")) {
    // HTML here means the route is missing or something intercepted the call.
    return { ok: false, unreachable: res.status >= 500, message: `${host} returned a non-API response (HTTP ${res.status})` };
  }

  let parsed: { access_token?: unknown; error?: unknown; error_description?: unknown };
  try { parsed = await res.json(); }
  catch { return { ok: false, unreachable: false, message: `${host} returned invalid JSON` }; }

  if (res.ok && typeof parsed?.access_token === "string" && parsed.access_token) {
    return { ok: true, token: parsed.access_token };
  }

  const code = typeof parsed?.error === "string" ? parsed.error : "";
  const detail = typeof parsed?.error_description === "string" ? parsed.error_description : "";
  const suffix = detail ? ` — ${detail}` : "";

  if (code === "bad_verification_code") return { ok: false, unreachable: false, message: "GitHub authorization code expired or was already used. Click Connect GitHub to start again." };
  if (code === "incorrect_client_credentials") return { ok: false, unreachable: false, message: "GitHub rejected the app credentials. The OAuth app configuration needs checking." };
  if (code === "oauth_not_configured") return { ok: false, unreachable: false, message: "No GitHub sign-in app is configured for this service, and none was supplied by this browser. Click Connect GitHub to register one." };
  if (code === "sign_in_disabled") return { ok: false, unreachable: false, message: "Account sign-in is temporarily disabled." };
  if (code === "redirect_uri_mismatch" || code === "invalid redirect_uri") return { ok: false, unreachable: false, message: "GitHub sign-in callback URL does not match the configured deployment." };
  if (res.status === 403 || code === "origin not allowed") return { ok: false, unreachable: false, message: `GitHub sign-in service rejected this website's origin on ${host}. Add this site's exact origin to OAUTH_ALLOWED_ORIGINS.` };

  return { ok: false, unreachable: res.status >= 500, message: `${host} failed (HTTP ${res.status})${suffix}` };
}

/**
 * Exchange a GitHub ?code for an access token, trying each endpoint in order.
 *
 * Falls back to the next host only when the previous one was unreachable, so a
 * real answer from GitHub (an expired code, bad credentials) is reported
 * immediately instead of being retried and double-spent.
 */
export async function exchangeGitHubCode(endpoint: string | string[], request: ExchangeRequest): Promise<string> {
  const endpoints = Array.isArray(endpoint) ? endpoint : [endpoint];
  const failures: string[] = [];

  for (const url of endpoints) {
    const outcome = await attempt(url, request);
    if (outcome.ok) return outcome.token;
    failures.push(outcome.message);
    if (!outcome.unreachable) {
      // The host answered; retrying elsewhere would repeat the same error or
      // consume the authorization code a second time.
      throw new Error(outcome.message);
    }
  }

  throw new Error(
    `Could not reach any GitHub sign-in service (tried ${endpoints.length}). ${failures.join("; ")}. ` +
    `That points at this browser's network rather than the deployment: ` +
    `a DNS negative cache for a new subdomain, an ISP-level block, or an extension blocking *.vercel.app. ` +
    `Open https://${hostOf(endpoints[0])}/api/diag to see what the server reports, ` +
    `or try a private window or mobile hotspot.`,
  );
}
