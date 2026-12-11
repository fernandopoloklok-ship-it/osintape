# Focused security review — 2026-12-06

## Patched
- Removed production localStorage/event console gate bypass. Access now requires a restored provider session and user. This is UI gating, not server authorization: never put private data or credentials into a static build.
- Result-card links and remote image URLs reject non-HTTP(S) schemes and embedded credentials.
- OAuth exchange endpoint rejects missing/unapproved origins, binds callback origin and Pages path, validates input types/lengths, disables response caching, times out upstream requests and suppresses raw exception details.
- Pending OAuth requests expire after ten minutes; invalid/future timestamps are rejected. Random state matching remains required.

## Breach module (2026-12-11)
- Email lookups can run HIBP (breach + paste metadata) and XposedOrNot (keyless breach names) as separate modules; one toggle (`EngineOpts.breach`) removes them entirely.
- HIBP requests are proxied through `api/breach.ts`. The endpoint validates the requesting origin, accepts only GET with a valid email, times out upstream at 10s, returns `501` when no key is configured and never echoes upstream exception text. `HIBP_API_KEY` stays in the deployment environment; a browser-entered key is sent only as an `X-HIBP-Key` header to the proxy the operator configured (https-only, rejected otherwise).
- The password check hashes locally with SHA3 Keccak-512 and sends only the 10-character prefix to `passwords.xposedornot.com` directly — no CORS relay sees even the truncated hash, and no plaintext password appears in any request.
- Stolen-credential retrieval (cookies, tokens, autofill, stealer logs) and "where does this password appear" search are excluded by design and asserted absent in `scripts/security-regression.mjs` (code-only scan, so explanatory comments do not mask a regression).
- Kryptonite is integrated **only** through a server-side allowlist proxy (`api/kryptonite.ts`), never with a bundled key. The vendor states the `KRYP-` licence key must be "sent in headers only" and never placed in "frontend code, or a public repo", and that one licence covers one person — a static site cannot satisfy that, so `KRYP_API_KEY` lives in the deployment environment and no browser-key path exists.
- The Kryptonite proxy allowlists `email`, `username`, `name`, `footprint` and `telegram`, rejects every other module with `400` before any upstream call, validates each query shape, maps `401/403/429/5xx` to honest responses without raw upstream text, and strips `password|pass|pwd|hash|cookie|token|session|auth|secret|autofill` keys from records as defence in depth. A record whose credential field was withheld carries `redacted: ["password"]` instead — the value never leaves the server, but the operator can tell a stealer-log hit from an ordinary contact record, which a silent strip made impossible.
- `scripts/security-regression.mjs` asserts: no upstream call without a server key, malformed keys rejected locally, origin gating, credential modules refused, the key sent only as a header and never in a URL, credential fields stripped from responses, raw upstream errors suppressed, and — via `git grep` plus a `dist/` scan — that the live licence key appears nowhere in the tracked tree or the built bundle.
- Kryptonite password search (`GET /api/v1/password`), phone "leak rows", domain "leak-origin search" and Roblox "leak enrichment" remain excluded as credential/leaked-data classes under the quality gates.

## Validation
- `node scripts/security-regression.mjs`: URL-scheme filtering, OAuth rejected/accepted requests, no production bypass hooks, new source selection, candidate handling, rate-limit failure and live-disabled mode. Provider responses are mocked.
- `npx tsc --noEmit` and `npm run build`.
- `npm audit` and `npm audit --omit=dev`: zero reported advisories at review time, not a guarantee of security.

## Deployment and limits
GitHub Pages deploys only the static client. Changes to `api/oauth.ts` must also be deployed to the separately hosted Vercel backend before they protect its live exchange endpoint. Configure `OAUTH_ALLOWED_ORIGINS` as a comma-separated list of exact trusted origins (no trailing slash); include preview/local origins explicitly only when needed. GitHub Pages callback is restricted to `/osintape/`.

CORS is browser-origin defense, not API authentication or a rate limiter. Configure platform abuse controls/rate limits on OAuth and the resource-intensive media converter. No backend deployment credentials/configuration are present in this checkout.

The existing manifest-registration design stores app secrets/tokens in browser storage. An XSS or compromised third-party script could access them. A durable solution needs a server-managed OAuth app, encrypted server-side sessions and HttpOnly/Secure/SameSite cookies, replacing the browser-managed manifest flow. That architecture migration is not claimed as completed here.

No exploit testing of third-party infrastructure was performed. No live calls to Codeberg/Stack Exchange were possible in this environment's network allowlist; test those integrations after deployment. New modules use official public endpoints with timeouts and no relay fallback. A name match is not proof of identity.

The legacy `scripts/smoke.mjs` predates the static eye and relies on the removed bypass; it is not valid for authenticated UI tests. Use provider-session mocks in an isolated test harness instead of adding production bypasses again.

## Additional profile source
The client now queries `https://dcdn.dstn.to/profile/{id}` for public extended profiles and connections. Integration reference: https://github.com/nichtlegacy/discord-presence-api/blob/main/src/lib/dcdn.ts . Only the entered Discord ID is sent; no Discord/GitHub credentials are forwarded. Direct requests have an eight-second timeout, response shape/user-ID validation, no persistent response cache, and no relay fallback for this source. Availability/CORS and live data coverage remain unverified from this environment. Tests mock a Spotify connection from this source while legacy providers return none, plus banner/bio enrichment and unavailable-source diagnostics.
