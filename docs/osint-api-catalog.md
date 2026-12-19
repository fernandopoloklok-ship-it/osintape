# OSINT API integration shortlist

Research snapshot: 2026-12-06. This is a curated roadmap, not an exhaustive list or a claim that every provider works. Availability, CORS, authentication, terms and quotas must be checked before enabling. Never put private API keys into the frontend bundle. Every enabled lookup discloses the searched indicator to the provider; turn live lookups off to avoid requests.

## Implemented or already present

| Source | Concrete evidence | Reference / limitations |
| --- | --- | --- |
| Shodan InternetDB (new) | Observed ports, hostnames, CPEs, tags, reported CVEs | https://book.shodan.io/developer-apis/internetdb/ — weekly snapshot; CVEs include unverified findings; direct public IPv4 lookup only |
| RIPEstat network-info (new) | Routed prefix and announcing ASNs | https://stat.ripe.net/docs/data-api/api-endpoints/network-info — periodic RIS dumps; public IPv4 supported by this integration |
| RDAP | Domain registration data when published | Existing domain module; redaction is not missing-parser data |
| Google DNS JSON | DNS record answers | Existing DNS module; DNS ownership is not identity attribution |
| crt.sh | Certificate names and issuers | Existing certificate module; issued certificates do not prove current hosting |
| Wayback | Archived snapshots | Existing archive module; captures may be incomplete |
| GitHub, GitLab, Codeberg | Public profiles and published development activity | Existing username modules; handles do not establish same-person matches |
| Stack Exchange | Display-name candidates | Existing module; names are nonunique |
| Dustin profile API | Public Discord connections and extended profile | Existing integration; third-party coverage, not access to private connections |
| Hacker News, Reddit, dev.to, npm, Bluesky | Public profile/activity evidence | Existing modules; quota/CORS/coverage differ |
| Blockstream / chain sources | Public chain activity | Existing crypto module; wallet control/identity not inferred |
| Have I Been Pwned (new) | Breach + paste metadata for an email address: names, dates, data classes, record counts, verification flags | Server-held subscription key via `/api/breach`; HIBP sends no CORS headers and forbids client-side keys. Metadata only — never passwords, hashes or stealer logs. Attribution to haveibeenpwned.com required (CC BY 4.0) |
| Kryptonite (new, server-proxied) | Metadata lookups: email, username, name, footprint, telegram, social, ip, phone, discord, roblox, domain | **Not** a client-side integration. `api/kryptonite.ts` holds `KRYP_API_KEY` server-side (the vendor forbids keys in "frontend code or a public repo"). Proxy allowlists those modules and passes returned records through within transport caps (depth, field count, string length) — credential values are not altered. Discord-ID, domain and Roblox lookups are enabled so every lookup plan surfaces source-labeled breach/credential rows; the password and Minecraft modules are refused — vendor docs describe those as plaintext password search, which this project excludes |
| XposedOrNot (new) | Keyless breach names per email; anonymous password hash-prefix lookup | Free tier is 2 req/s, 25/hour, 100/day per IP per endpoint. Password checked only via first 10 chars of a locally computed SHA3 Keccak-512 — plaintext never transmitted |
| AI analysis (`/api/ai`, new) | Analysis tab: an AI write-up (Summary, Exposure, Candidates, Notable, Next steps) of a finished lookup's own returned records | Server-held `AI_API_KEY` (+ optional `AI_BASE_URL` / `AI_MODEL`, any OpenAI-compatible chat-completions endpoint). Licence-gated like `/api/kryptonite`, burst-metered per session, `maxDuration: 60`. Payload is metadata-only — credential-shaped values are stripped in the browser (`src/lib/ai.ts`) **and** re-redacted server-side; the model never receives passwords, hashes, tokens or cookies. The system prompt treats results as data (prompt-injection guard), forbids invented records, and caps output at 400 words |

## Candidates for subsequent integrations (not enabled)

These links are evaluation starting points, not verified accounts or operational integrations. Do not assume a free tier, keyless access or stable endpoints.

| Provider | Specific value | Official documentation to verify | Integration requirement |
| --- | --- | --- | --- |
| urlscan.io | Existing scan results: page domains, observed IPs, scan timestamps | https://urlscan.io/docs/api/ | Search only; no automatic submission of sensitive URLs; verify access/quota |
| VirusTotal | Reputation/detection summaries and timestamps | https://docs.virustotal.com/reference/overview | Server-held key; public API usage restrictions |
| AbuseIPDB | Report counts, category context, last report | https://docs.abuseipdb.com/ | Server-held key; reports are allegations, not proof |
| AlienVault OTX | Indicator/pulse context | https://otx.alienvault.com/api | Verify current authentication and licensing |
| Censys | Passive host/service observations | https://docs.censys.com/ | Verify current API product/version and subscription |
| SecurityTrails | Historical DNS and related domain records | https://docs.securitytrails.com/ | Server-held key, plan-dependent coverage |
| GreyNoise | Background scanner context for IPs | https://docs.greynoise.io/ | Verify current community/commercial access; not identity evidence |
| OpenCorporates | Public company records and source references | https://api.opencorporates.com/documentation/API-Reference | Verify licensing and account access |
| Wikidata | Public entity identifiers and cited relationships | https://www.wikidata.org/wiki/Wikidata:REST_API | Candidate disambiguation and source citations required |
| OpenAlex | Public scholarly author/work records | https://docs.openalex.org/ | Verify current access rules; author-name matches ambiguous |
| Crossref | DOI/publication metadata | https://www.crossref.org/documentation/retrieve-metadata/rest-api/ | Publication metadata only, not proof of account ownership |
| NVD + FIRST EPSS | CVE descriptions and exploit-probability context | https://nvd.nist.gov/developers and https://www.first.org/epss/api | Enrich known CVEs, never claim an IP is vulnerable based only on score |
| CISA KEV | Known-exploited CVE catalogue | https://www.cisa.gov/known-exploited-vulnerabilities-catalog | Context for a CVE, not confirmation of exposure on a host |

## Breach module policy (2026-12-11)
- Email exposure is metadata only: breach names, dates, data classes, counts, paste sources, verification state.
- Password exposure uses k-anonymity (10-char SHA3-512 prefix, direct request — never a third-party relay).
- The module never retrieves passwords, cookies, session tokens, autofill databases or stealer logs, and offers no "where does this password appear" search. Those are stolen-credential artifacts, not OSINT.
- HIBP keys live only in the `/api/breach` server environment (`HIBP_API_KEY`). The client has no key or proxy configuration controls and browser-supplied keys are ignored.
- **Self-check:** `https://osintape-api.vercel.app/api/diag` runs, from inside the deployment, a browser-shaped preflight and exchange against itself and reports the status line plus CORS headers. It also fetches the published page and reports the exact `api/oauth` URL the shipped bundle calls. Use it instead of guessing when the UI says "could not be reached".
- **Deploying:** a Vercel deployment replaces every previous function, so all `api/*.ts` files must ship together. `npm run check:api` verifies the live deployment still has all four routes with CORS headers; a partial deploy leaves 404 HTML that carries no CORS headers, which the browser reports as a network failure.
- **Deployed endpoint:** `https://osintape-api.vercel.app/api/kryptonite?module=…&q=…` (Vercel project `osintape-api`, `prj_LfKxu6Jis7U0XGSC2D9Uidd9zwFq`). `KRYP_API_KEY`, `BREACH_ALLOWED_ORIGINS` and `OAUTH_ALLOWED_ORIGINS` are set as encrypted env vars on that project; the key exists nowhere else. Verified live against the Telegram module returning records plus `usage.remaining`.
- **Origin policy:** a browser request whose `Origin` is not on the allowlist gets 403 before any upstream call. Header-less callers (curl, uptime probes, server-to-server) are not a CORS surface and pass; the licence key still gates them and no browser that omitted a listed `Origin` can read the response.
- Kryptonite runs only through `/api/kryptonite` with a server-held `KRYP_API_KEY`. There is no browser-key path: a licence is per-person, and the vendor's own docs forbid key exposure. The proxy allowlists the metadata modules (email, username, name, footprint, telegram, social, ip, phone, discord, roblox, domain), refuses password and Minecraft, applies transport caps without altering returned values, and the regression suite fails if the licence key ever appears in the tracked tree or the bundle.
- Breach runs are off with one toggle (`EngineOpts.breach`) and every query is an explicit click — no background lookups.
- **AI policy:** `/api/ai` forwards only the metadata serialization built by `src/lib/ai.ts` (counts, labels, non-secret field values, capped at ~60 KB). Secret-shaped labels/values (`password`, `hash`, `token`, `cookie`, `secret`, `credential`, `session`, `auth`, `api key`) are withheld client-side and again in the route. No licence session → 401 before the key check; no `AI_API_KEY` → honest 501, never a fake empty analysis. `AI_API_KEY` exists only as an encrypted Vercel env var — the bundle contains neither the key nor its name. Changing the credential policy (sending values to the model) requires editing both redaction sites on explicit direction.

## Quality gates
- Stable, attributable record IDs/URLs; provider name and observed/retrieved dates where supplied.
- Separate a confirmed returned record from a candidate identity, empty response and failed request.
- Timeout, bounded results, shape validation, quota/backoff handling before rollout.
- Never forward authentication tokens through public CORS relays.
- Do not add tools promising private Discord connections, exact personal location from an ID, leaked credentials, or hidden account data.

## Validation status
New InternetDB and RIPEstat modules: production build, TypeScript and mocked success/error/private-IP tests. This environment cannot call these hosts directly, so live browser CORS/data coverage remains unverified. Existing integrations have varying independent test coverage; this document does not certify all of them.
