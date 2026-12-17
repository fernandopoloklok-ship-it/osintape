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

/** Temporary account freeze: anonymous app access remains available. */
export const ACCOUNT_SIGN_IN_ENABLED = false;

/** Google Web OAuth client id, e.g. "1234…-abcd.apps.googleusercontent.com" */
export const GOOGLE_CLIENT_ID = "";

/** GitHub OAuth app client id (the "Client ID" shown after creating the app) */
export const GITHUB_CLIENT_ID = "";

/**
 * Where browser OAuth codes are exchanged for tokens.
 *
 * The stable project deployment hostname is a fallback if the branded alias
 * cannot be resolved or reached from a user's network. Both point to this
 * project's production deployment; do not route sign-in through third-party
 * Vercel projects.
 */
export const OAUTH_EXCHANGE_URLS = [
  "https://osintape-api.vercel.app/api/oauth",
  "https://osintape-api-fernandopoloklok-5962s-projects.vercel.app/api/oauth",
];

/** Preferred endpoint; the failover order starts here. */
export const OAUTH_EXCHANGE_URL = OAUTH_EXCHANGE_URLS[0];

/** Authorized origins to register with Google (informational — set on Google's side) */
export const GOOGLE_AUTHORIZED_ORIGINS = [
  "https://fernandopoloklok-ship-it.github.io",
  "http://localhost:5173",
];
