# Focused security review — 2026-12-11 (follow-up to 2026-12-06)

## Patched
- Removed production localStorage/event console gate bypass. Access now requires a restored provider session and user. This is UI gating, not server authorization: never put private data or credentials into a static build.
- Result-card links and remote image URLs reject non-HTTP(S) schemes and embedded credentials.
- OAuth exchange endpoint rejects missing/unapproved origins, binds callback origin and Pages path, validates input types/lengths, disables response caching, times out upstream requests and suppresses raw exception details.
- Pending OAuth requests expire after ten minutes; invalid/future timestamps are rejected. Random state matching remains required.

## Breach module (2026-12-11)
- Email lookups can run HIBP (breach + paste metadata) and XposedOrNot (keyless breach names) as separate modules; one toggle (`EngineOpts.breach`) removes them entirely.
- HIBP requests use a fixed trusted `/api/breach` API endpoint. Only the server-side `HIBP_API_KEY` is accepted; browser-supplied keys are ignored. The endpoint validates the requesting origin and email, returns degraded keyless-source results if HIBP is not configured, and never echoes upstream exception text.
- The password check hashes locally with SHA3 Keccak-512 and sends only the 10-character prefix to `passwords.xposedornot.com` directly — no CORS relay sees even the truncated hash, and no plaintext password appears in any request.
- The password-search, phone leak-row, domain leak-origin and Roblox/Minecraft enrichment modules remain excluded. The app does, however, show credential fields included in records returned by its allowed lookups by default, as requested; the operator can explicitly conceal them. Treat responses as sensitive.
- Kryptonite is integrated through a server-side allowlist proxy (`api/kryptonite.ts`); the vendor key is read from `KRYP_API_KEY`, sent only in the upstream header, and never shipped to the browser. The proxy allows email, username, name, footprint, telegram, Discord/social and IP metadata lookups; it validates query shapes and maps upstream errors without exposing raw exception text.
- The proxy and client mark per-source row caps with explicit counts, including nested IP leak arrays. Social fan-out is issued once from the browser and reports failed upstream branches rather than presenting a partial response as complete. Automated coverage uses mocked provider responses; it does not prove the vendor is live.
- `scripts/security-regression.mjs` checks no upstream call without a server key, malformed keys rejected locally, origin gating, refused modules, key-only-in-header handling, default credential visibility plus explicit concealment, nested source truncation disclosure, partial fan-out errors and raw exception suppression. It scans tracked files for key-shaped literals without embedding a real key in the test.

## Validation
- `npm run security:regression`: mocked HTTP/provider responses only.
- `npm run typecheck` and `npm run build`.
- `npm audit --omit=dev --audit-level=moderate`: zero production dependency advisories reported at review time; this is not an application-level security guarantee.

## Deployment and limits
GitHub Pages deploys only the static client. Changes to API handlers must also be deployed to the separately hosted Vercel backend before they protect its live endpoint. Configure `OAUTH_ALLOWED_ORIGINS` as a comma-separated list of exact trusted origins; include preview/local origins explicitly only when needed. GitHub Pages callback is restricted to `/osintape/`.

CORS is browser-origin defense, not API authentication or a rate limiter. The Kryptonite proxy currently has no durable per-user authentication: a public caller can invoke the shared-key relay, consume the deployment's vendor quota, and request sensitive response rows. Static client code cannot safely supply a server-trusted secret. Use durable backend authentication and platform rate/abuse controls before treating the shared proxy as private. The public media converter also needs platform-level abuse controls.

The existing manifest-registration design stores app secrets/tokens in browser storage. An XSS or compromised third-party script could access them. A durable solution needs a server-managed OAuth app, encrypted server-side sessions and HttpOnly/Secure/SameSite cookies, replacing the browser-managed manifest flow. That architecture migration is not claimed as completed here.

A follow-up review found a licence-shaped value hard-coded (assembled from string fragments) in an older regression script. It has been removed from the current source tree and the test now scans generically, but removing it from the current tree does not erase prior public Git history. Treat it as compromised until confirmed otherwise: revoke/rotate it with Kryptonite, update `KRYP_API_KEY` in Vercel, and consider repository history remediation. No replacement key was requested or recorded here. Do not claim this exposure is closed until rotation is verified.

No exploit testing of third-party infrastructure was performed. No live Kryptonite lookup was made in this change; mocked tests cannot establish live service health, live key validity, or query coverage. A name match is not proof of identity.

The legacy `scripts/smoke.mjs` predates the static eye and relies on the removed bypass; it is not valid for authenticated UI tests. Use provider-session mocks in an isolated test harness instead of adding production bypasses again.

## Additional profile source
The client now queries `https://dcdn.dstn.to/profile/{id}` for public extended profiles and connections. Integration reference: https://github.com/nichtlegacy/discord-presence-api/blob/main/src/lib/dcdn.ts . Only the entered Discord ID is sent; no Discord/GitHub credentials are forwarded. Direct requests have an eight-second timeout, response shape/user-ID validation, no persistent response cache, and no relay fallback for this source. Availability/CORS and live data coverage remain unverified from this environment. Tests mock a Spotify connection from this source while legacy providers return none, plus banner/bio enrichment and unavailable-source diagnostics.
