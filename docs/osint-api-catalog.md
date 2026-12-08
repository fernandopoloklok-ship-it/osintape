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
| Have I Been Pwned | Authorized breach-exposure checks | https://haveibeenpwned.com/API/v3 | Appropriate subscription, privacy controls, no password/credential retrieval |
| OpenCorporates | Public company records and source references | https://api.opencorporates.com/documentation/API-Reference | Verify licensing and account access |
| Wikidata | Public entity identifiers and cited relationships | https://www.wikidata.org/wiki/Wikidata:REST_API | Candidate disambiguation and source citations required |
| OpenAlex | Public scholarly author/work records | https://docs.openalex.org/ | Verify current access rules; author-name matches ambiguous |
| Crossref | DOI/publication metadata | https://www.crossref.org/documentation/retrieve-metadata/rest-api/ | Publication metadata only, not proof of account ownership |
| NVD + FIRST EPSS | CVE descriptions and exploit-probability context | https://nvd.nist.gov/developers and https://www.first.org/epss/api | Enrich known CVEs, never claim an IP is vulnerable based only on score |
| CISA KEV | Known-exploited CVE catalogue | https://www.cisa.gov/known-exploited-vulnerabilities-catalog | Context for a CVE, not confirmation of exposure on a host |

## Quality gates
- Stable, attributable record IDs/URLs; provider name and observed/retrieved dates where supplied.
- Separate a confirmed returned record from a candidate identity, empty response and failed request.
- Timeout, bounded results, shape validation, quota/backoff handling before rollout.
- Never forward authentication tokens through public CORS relays.
- Do not add tools promising private Discord connections, exact personal location from an ID, leaked credentials, or hidden account data.

## Validation status
New InternetDB and RIPEstat modules: production build, TypeScript and mocked success/error/private-IP tests. This environment cannot call these hosts directly, so live browser CORS/data coverage remains unverified. Existing integrations have varying independent test coverage; this document does not certify all of them.
