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
 * Hosted separately from GitHub Pages. The /api/oauth backend must allow
 * the frontend origin using OAUTH_ALLOWED_ORIGINS.
 */
export const OAUTH_EXCHANGE_URL = "https://proxy-rape.vercel.app/api/oauth";

/** Authorized origins to register with Google (informational — set on Google's side) */
export const GOOGLE_AUTHORIZED_ORIGINS = [
  "https://proxy-rape.vercel.app",
  "https://fernandopoloklok-ship-it.github.io",
  "http://localhost:5173",
];
