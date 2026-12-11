/**
 * /api/diag — self-test for the API deployment.
 *
 * When a browser reports "service could not be reached (network, timeout, or
 * CORS)" it is guessing. This function runs inside the deployment and checks
 * the things a browser cannot report:
 *
 *  1. Which API host the *published* frontend actually calls.
 *  2. Whether a browser preflight (OPTIONS) is answered with CORS headers.
 *  3. Whether the real POST exchange reaches GitHub.
 *  4. Whether the page is served in a way that could block it.
 *
 * Target hosts are fixed constants; it takes no input and returns no secrets,
 * so it is not an SSRF surface.
 *
 * GET /api/diag
 */

const SELF = "https://osintape-api.vercel.app";
const LEGACY = "https://authspy.vercel.app";
const PUBLISHED = "https://fernandopoloklok-ship-it.github.io/osintape/";
const BROWSER_ORIGIN = "https://fernandopoloklok-ship-it.github.io";

interface ProbeResult {
  status?: number;
  ok?: boolean;
  contentType?: string | null;
  location?: string | null;
  acao?: string | null;
  acam?: string | null;
  body?: string;
  threw?: string;
}

async function probe(url: string, init: RequestInit): Promise<ProbeResult> {
  try {
    const r = await fetch(url, { ...init, redirect: "manual" });
    let body = "";
    try { body = (await r.text()).slice(0, 300); } catch { /* unreadable */ }
    return {
      status: r.status,
      ok: r.ok,
      contentType: r.headers.get("content-type"),
      location: r.headers.get("location"),
      acao: r.headers.get("access-control-allow-origin"),
      acam: r.headers.get("access-control-allow-methods"),
      body,
    };
  } catch (e) {
    return { threw: e instanceof Error ? `${e.name}: ${e.message}` : String(e) };
  }
}

function jsonPost(url: string, payload: unknown): RequestInit {
  return {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: BROWSER_ORIGIN },
    body: JSON.stringify(payload),
  };
}

function preflight(): RequestInit {
  return {
    method: "OPTIONS",
    headers: {
      Origin: BROWSER_ORIGIN,
      "Access-Control-Request-Method": "POST",
      "Access-Control-Request-Headers": "content-type",
    },
  };
}

const FAKE_EXCHANGE = {
  code: "diag-not-a-real-code",
  redirect_uri: `${BROWSER_ORIGIN}/osintape/`,
  client_id: "Iv1.diag",
  client_secret: "diag",
};

export default async function handler(req: any, res: any) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Access-Control-Allow-Origin", "*");

  if (req.method !== "GET") {
    res.status(405).json({ error: "method not allowed" });
    return;
  }

  // 1. What host does the published frontend ship with?
  let publishedHosts: string[] = [];
  let publishedEndpoints: string[] = [];
  let publishedNote = "";
  try {
    const page = await fetch(`${PUBLISHED}?diag=${Date.now()}`, {
      headers: { "Cache-Control": "no-cache", Pragma: "no-cache" },
      signal: AbortSignal.timeout(15000),
    });
    const html = await page.text();
    publishedHosts = [...new Set(
      (html.match(/https:\/\/[a-z0-9.-]*vercel\.app[^\s"'`\\]*/gi) || [])
        .map((u) => {
          try { return new URL(u).host; } catch { return u; }
        }),
    )].sort();
    publishedNote = `published page ${page.status}, ${html.length} bytes`;
  } catch (e) {
    publishedNote = `published page fetch failed: ${e instanceof Error ? e.message : String(e)}`;
  }

  const publishedUsesSelf = publishedHosts.includes("osintape-api.vercel.app");
  const publishedUsesLegacy = publishedHosts.includes("authspy.vercel.app");

  // 2-3. Browser-shaped probes against both candidate backends.
  const selfPreflight = await probe(`${SELF}/api/oauth`, preflight());
  const selfExchange = await probe(`${SELF}/api/oauth`, jsonPost(`${SELF}/api/oauth`, FAKE_EXCHANGE));
  const legacyPreflight = await probe(`${LEGACY}/api/oauth`, preflight());
  const legacyExchange = await probe(`${LEGACY}/api/oauth`, jsonPost(`${LEGACY}/api/oauth`, FAKE_EXCHANGE));

  const verdict: string[] = [];

  if (publishedUsesSelf) verdict.push("published page calls osintape-api.vercel.app (current backend)");
  else if (publishedUsesLegacy) verdict.push("published page still calls the LEGACY host authspy.vercel.app — stale bundle");
  else if (publishedHosts.length === 0) verdict.push("no vercel.app host found in published page — the bundle may be cached or the fetch was blocked");
  else verdict.push(`published page references: ${publishedHosts.join(", ")}`);

  for (const [name, pf, ex] of [
    ["osintape-api", selfPreflight, selfExchange],
    ["authspy", legacyPreflight, legacyExchange],
  ] as const) {
    if (pf.location) verdict.push(`${name}: preflight redirected to ${String(pf.location).slice(0, 60)} (deployment protection)`);
    else if (pf.threw) verdict.push(`${name}: preflight threw ${pf.threw}`);
    else if (!pf.acao) verdict.push(`${name}: preflight ${pf.status} WITHOUT Access-Control-Allow-Origin — browser blocks`);
    else if (!ex.acao && !ex.location) verdict.push(`${name}: preflight ok but POST has no CORS header — browser reports unreachable`);
  }

  if (publishedUsesSelf && selfPreflight.acao && !selfPreflight.location) {
    verdict.push("both ends are correct: published page targets the backend and the backend answers preflight — a failure is browser-side (stale cached bundle or extension)");
  }

  res.status(200).json({
    ok: true,
    verdict,
    published: {
      url: PUBLISHED,
      note: publishedNote,
      hosts: publishedHosts,
      endpoints: publishedEndpoints,
      oauthEndpoint: publishedEndpoints.filter((e) => e.indexOf("/api/oauth") !== -1)[0] || null,
    },
    self: { preflight: selfPreflight, exchange: selfExchange },
    legacy: { preflight: legacyPreflight, exchange: legacyExchange },
  });
}
