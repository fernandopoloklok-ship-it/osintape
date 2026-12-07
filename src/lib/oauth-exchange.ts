interface ExchangeRequest { code: string; redirect_uri: string; client_id: string; client_secret: string }

/** Send credentials only to the configured exchange—not guessed legacy hosts. */
export async function exchangeGitHubCode(endpoint: string, request: ExchangeRequest): Promise<string> {
  let res: Response;
  try {
    res = await fetch(endpoint, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request), signal: AbortSignal.timeout(12000),
      redirect: "error", cache: "no-store", credentials: "omit",
    });
  } catch {
    throw new Error("GitHub sign-in service could not be reached (network, timeout, or CORS). The exchange backend needs checking; GitHub Pages cannot run it.");
  }
  if (!(res.headers.get("content-type") || "").includes("json")) {
    throw new Error(`GitHub sign-in service returned a non-API response (HTTP ${res.status}). Check the deployed /api/oauth function.`);
  }
  let parsed: { access_token?: unknown; error?: unknown; error_description?: unknown };
  try { parsed = await res.json(); }
  catch { throw new Error("GitHub sign-in service returned invalid JSON."); }
  if (res.ok && typeof parsed?.access_token === "string" && parsed.access_token) return parsed.access_token;
  const code = typeof parsed?.error === "string" ? parsed.error : "";
  if (res.status === 403 || code === "origin not allowed") throw new Error("GitHub sign-in service rejected this website's origin. Add this site's exact origin to OAUTH_ALLOWED_ORIGINS on the exchange backend.");
  if (code === "bad_verification_code") throw new Error("GitHub authorization code expired or was already used. Click Connect GitHub to start again.");
  if (code === "incorrect_client_credentials") throw new Error("GitHub rejected the app credentials. The OAuth app configuration needs checking.");
  if (code === "redirect_uri_mismatch" || code === "invalid redirect_uri") throw new Error("GitHub sign-in callback URL does not match the configured deployment.");
  throw new Error(`GitHub sign-in exchange failed (HTTP ${res.status}). Check the exchange backend logs, then start sign-in again.`);
}
