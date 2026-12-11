/**
 * auth.config.ts — the ONE place OAuth apps are configured.
 *
 * These are public identifiers (client ids are born public; the GitHub
 * client secret is only ever used server-side inside /api/oauth on Vercel).
 * Nothing here is ever entered by users in the UI — sign-in is one click.
 *
 * Setup status: NOT YET CONNECTED (values pending registration):
 *  - Google  : console.cloud.google.com → APIs & Services → Credentials
 *              → Create credentials → OAuth client ID (Web application)
 *  - GitHub  : github.com/settings/applications → New OAuth App
 */

/** Google Web OAuth client id, e.g. "1234…-abcd.apps.googleusercontent.com" */
export const GOOGLE_CLIENT_ID = "";

/** GitHub OAuth app client id (the "Client ID" shown after creating the app) */
export const GITHUB_CLIENT_ID = "";

/**
 * Where browser OAuth codes are exchanged for tokens.
 *
 * More than one host can serve the same deployment code, so the first mirror
 * is only a starting point: exchangeGitHubCode() walks the list until one host
 * answers. This exists because a network can fail to resolve or reach a single
 * vercel.app subdomain — a DNS negative cache on a freshly created host, an
 * ISP-level block, or an extension — while the deployment itself is healthy.
 * Every host here must allow this site via OAUTH_ALLOWED_ORIGINS.
 */
export const OAUTH_EXCHANGE_URLS = [
  "https://osintape-api.vercel.app/api/oauth",
  "https://authspy.vercel.app/api/oauth",
];

/** Preferred endpoint; the failover order starts here. */
export const OAUTH_EXCHANGE_URL = OAUTH_EXCHANGE_URLS[0];

/** Authorized origins to register with Google (informational — set on Google's side) */
export const GOOGLE_AUTHORIZED_ORIGINS = [
  "https://authspy.vercel.app",
  "https://fernandopoloklok-ship-it.github.io",
  "http://localhost:5173",
];
