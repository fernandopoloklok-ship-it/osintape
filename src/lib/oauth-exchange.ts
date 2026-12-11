interface ExchangeRequest { code: string; redirect_uri: string; client_id: string; client_secret: string }

/** Host shown to the user so a failure names the backend it tried. */
function hostOf(endpoint: string): string {
  try { return new URL(endpoint).host; } catch { return endpoint; }
}

/** Send credentials only to the configured exchange—not guessed legacy hosts. */
export async function exchangeGitHubCode(endpoint: string, request: ExchangeRequest): Promise<string> {
  const host = hostOf(endpoint);
  let res: Response;
  try {
    res = await fetch(endpoint, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(request), signal: AbortSignal.timeout(12000),
      redirect: "error", cache: "no-store", credentials: "omit",
    });
  } catch {
    // A network error and a CORS rejection are indistinguishable here, and a
    // 404/500 HTML page also lands in this branch because it carries no CORS
    // headers. Name the host so the user can check the right thing.
    throw new Error(
      `Could not complete the GitHub sign-in exchange with ${host}. ` +
      `The backend did not answer with CORS headers — it may be down, ` +
      `intercepted by deployment protection, or blocked by this network ` +
      `(extensions that block *.vercel.app cause this too). ` +
      `Open https://${host}/api/diag in a tab to see what the server reports.`,
    );
  }
  if (!(res.headers.get("content-type") || "").includes("json")) {
    throw new Error(
      `${host} returned a non-API response (HTTP ${res.status}). ` +
      `That usually means the /api/oauth function is missing from the deployment. ` +
      `Check https://${host}/api/diag`,
    );
  }
  let parsed: { access_token?: unknown; error?: unknown; error_description?: unknown };
  try { parsed = await res.json(); }
  catch { throw new Error(`GitHub sign-in service returned invalid JSON from ${host}.`); }
  if (res.ok && typeof parsed?.access_token === "string" && parsed.access_token) return parsed.access_token;
  const code = typeof parsed?.error === "string" ? parsed.error : "";
  if (res.status === 403 || code === "origin not allowed") throw new Error(`GitHub sign-in service rejected this website's origin. Add this site's exact origin to OAUTH_ALLOWED_ORIGINS on ${host}.`);
  if (code === "bad_verification_code") throw new Error("GitHub authorization code expired or was already used. Click Connect GitHub to start again.");
  if (code === "incorrect_client_credentials") throw new Error("GitHub rejected the app credentials. The OAuth app configuration needs checking.");
  if (code === "oauth_not_configured") throw new Error("No GitHub OAuth app is configured on the backend, and none was supplied by this browser. Click Connect GitHub to register one.");
  if (code === "redirect_uri_mismatch" || code === "invalid redirect_uri") throw new Error("GitHub sign-in callback URL does not match the configured deployment.");
  const detail = typeof parsed?.error_description === "string" ? ` — ${parsed.error_description}` : "";
  throw new Error(`GitHub sign-in exchange failed on ${host} (HTTP ${res.status})${detail}.`);
}
