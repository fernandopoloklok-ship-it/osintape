/**
 * /api/diag — status page and self-test for this API deployment.
 *
 * When the app says "sign-in could not be reached" it is guessing. This
 * endpoint answers the questions a browser cannot: is the route present, does
 * a preflight come back with CORS headers, does the exchange reach GitHub, and
 * which endpoint does the published bundle actually call.
 *
 * A human opening this in a browser gets a readable page that additionally
 * runs the same probes from *their* network — which is the only way to tell a
 * broken deployment from a blocked browser. `?format=json` returns raw JSON
 * for scripting.
 *
 * Targets are fixed constants, it takes no input and returns no secrets, so it
 * is not an SSRF surface.
 *
 * GET /api/diag                  -> HTML status page
 * GET /api/diag?format=json      -> JSON
 */

import { allowRequest } from "./_security.js";

const SELF = "https://osintape-api.vercel.app";
const LEGACY = "https://authspy.vercel.app";
const PUBLISHED = "https://fernandopoloklok-ship-it.github.io/osintape/";
const BROWSER_ORIGIN = "https://fernandopoloklok-ship-it.github.io";
/** Bumped whenever this file changes, so the live page proves which build it is. */
const BUILD = "diag-10";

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

function jsonPost(_url: string, payload: unknown): RequestInit {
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

function esc(s: unknown): string {
  return String(s).replace(/[&<>"']/g, (c) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string
  ));
}

/** One row of the results table. `tone` drives the colour. */
function row(label: string, value: string, tone: "good" | "bad" | "warn" | "info", detail?: string): string {
  return `<tr class="t-${tone}">
    <th>${esc(label)}</th>
    <td><span class="pill">${esc(value)}</span>${detail ? `<div class="detail">${esc(detail)}</div>` : ""}</td>
  </tr>`;
}

export default async function handler(req: any, res: any) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Access-Control-Allow-Origin", "*");

  if (req.method !== "GET") {
    res.status(405).json({ error: "method not allowed" });
    return;
  }
  if (!await allowRequest(req, res, "diag", 10, 60_000)) return;

  // What does the published bundle actually ship?
  let publishedHosts: string[] = [];
  let publishedEndpoints: string[] = [];
  let publishedNote = "";
  try {
    const page = await fetch(`${PUBLISHED}?diag=${Date.now()}`, {
      headers: { "Cache-Control": "no-cache", Pragma: "no-cache" },
      signal: AbortSignal.timeout(15000),
    });
    const html = await page.text();
    const found = html.match(/https:\/\/[a-z0-9.-]*vercel\.app[^\s"'`\\]*/gi) || [];
    const hosts: string[] = [];
    for (const u of found) {
      try {
        const h = new URL(u).host;
        if (hosts.indexOf(h) === -1) hosts.push(h);
      } catch { /* ignore */ }
    }
    publishedHosts = hosts.sort();
    const endpointMatches = html.match(/https:\/\/[a-z0-9.-]*vercel\.app\/api\/(?:oauth|kryptonite|breach)/gi) || [];
    const uniq: string[] = [];
    for (const e of endpointMatches) if (uniq.indexOf(e) === -1) uniq.push(e);
    publishedEndpoints = uniq.sort();
    publishedNote = `${page.status}, ${html.length.toLocaleString()} bytes`;
  } catch (e) {
    publishedNote = `fetch failed: ${e instanceof Error ? e.message : String(e)}`;
  }

  const publishedUsesSelf = publishedHosts.indexOf("osintape-api.vercel.app") !== -1;

  const selfPreflight = await probe(`${SELF}/api/oauth`, preflight());
  const selfExchange = await probe(`${SELF}/api/oauth`, jsonPost(`${SELF}/api/oauth`, FAKE_EXCHANGE));
  const legacyPreflight = await probe(`${LEGACY}/api/oauth`, preflight());
  const legacyExchange = await probe(`${LEGACY}/api/oauth`, jsonPost(`${LEGACY}/api/oauth`, FAKE_EXCHANGE));

  // Probe Kryptonite's route without contacting the provider: `password` is
  // intentionally unsupported and must be rejected by the proxy as JSON 400.
  // Sending the real app Origin exercises the CORS gate and avoids consuming a
  // provider lookup or revealing any provider data.
  const kryptonitePreflight = await probe(`${SELF}/api/kryptonite`, {
    method: "OPTIONS",
    headers: {
      Origin: BROWSER_ORIGIN,
      "Access-Control-Request-Method": "GET",
      "Access-Control-Request-Headers": "authorization",
    },
  });
  const kryptoniteGate = await probe(`${SELF}/api/kryptonite?module=password&q=diag`, {
    headers: { Origin: BROWSER_ORIGIN, Accept: "application/json" },
  });

  // A host is "healthy" when its preflight carries the CORS header and was not
  // redirected; an exchange that returns JSON means the route exists and ran.
  const hostState = (pf: ProbeResult, ex: ProbeResult) => {
    if (pf.location) return { tone: "bad" as const, text: "blocked by login redirect" };
    if (pf.threw) return { tone: "bad" as const, text: `unreachable (${pf.threw.split(":")[0]})` };
    if (!pf.acao) return { tone: "bad" as const, text: `preflight ${pf.status}, no CORS header` };
    if (!ex.threw && (ex.contentType || "").includes("json")) return { tone: "good" as const, text: "answering with CORS" };
    return { tone: "warn" as const, text: "preflight ok, exchange odd" };
  };

  const selfState = hostState(selfPreflight, selfExchange);
  const legacyState = hostState(legacyPreflight, legacyExchange);

  const krypPreflightOk = kryptonitePreflight.status === 204 &&
    kryptonitePreflight.acao === BROWSER_ORIGIN &&
    (kryptonitePreflight.acam || "").includes("GET");
  const krypGateJson = (kryptoniteGate.contentType || "").includes("json");
  const krypGateOk = kryptoniteGate.status === 400 && krypGateJson &&
    kryptoniteGate.acao === BROWSER_ORIGIN && /not enabled/.test(kryptoniteGate.body || "");

  const verdict: string[] = [];
  verdict.push(
    publishedUsesSelf
      ? "The published page knows about this sign-in service."
      : publishedHosts.length === 0
        ? "Could not read the published page — the bundle may be cached or the fetch was blocked."
        : `The published page references ${publishedHosts.join(", ")}.`,
  );
  if (selfState.tone === "good" && legacyState.tone === "good") {
    verdict.push("Both sign-in services answer with CORS headers from the server's own network.");
  }
  verdict.push(krypGateOk
    ? "Kryptonite route exists, returns JSON, and allows the published app origin; the probe was rejected before any provider lookup."
    : `Kryptonite proxy check failed: preflight ${kryptonitePreflight.status ?? "unreachable"} (CORS ${kryptonitePreflight.acao || "missing"}); route probe ${kryptoniteGate.status ?? "unreachable"} (${kryptoniteGate.contentType || kryptoniteGate.threw || "no response"}).`);

  const oauthEndpoint = publishedEndpoints.filter((e) => e.indexOf("/api/oauth") !== -1);

  const payload = {
    ok: true,
    build: BUILD,
    verdict,
    published: { url: PUBLISHED, note: publishedNote, hosts: publishedHosts, endpoints: publishedEndpoints, oauthEndpoints: oauthEndpoint },
    self: { preflight: selfPreflight, exchange: selfExchange },
    legacy: { preflight: legacyPreflight, exchange: legacyExchange },
    kryptonite: {
      expectedOrigin: BROWSER_ORIGIN,
      preflight: kryptonitePreflight,
      routeProbe: kryptoniteGate,
      ok: krypPreflightOk && krypGateOk,
    },
  };

  const wantsJson =
    String(req.query?.format || "").toLowerCase() === "json" ||
    String(req.headers?.accept || "").includes("application/json");

  if (wantsJson) {
    res.status(200).json(payload);
    return;
  }

  const rows = [
    row("This service", selfState.text, selfState.tone,
      `preflight ${selfPreflight.status ?? "—"} · exchange ${selfExchange.status ?? "—"}`),
    row("Kryptonite API", krypGateOk ? "answering with CORS" : "check failed", krypGateOk ? "good" : "bad",
      `preflight ${kryptonitePreflight.status ?? "—"} · route ${kryptoniteGate.status ?? "—"} · CORS ${kryptoniteGate.acao || "missing"} · ${kryptoniteGate.body || kryptoniteGate.threw || "no response"}`),
    row("Sign-in service", "primary", "info", SELF),
    row("Fallback service", legacyState.text, legacyState.tone, LEGACY),
    row("Published page", publishedNote.startsWith("fetch failed") ? publishedNote : "reachable", publishedNote.startsWith("fetch failed") ? "warn" : "good", publishedNote),
    row("Sign-in endpoint(s) shipped", String(oauthEndpoint.length), oauthEndpoint.length ? "good" : "warn",
      oauthEndpoint.join("  ·  ") || "none found"),
  ].join("");

  const html = `<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>API status · Seeing Eye</title>
<style>
  :root { color-scheme: dark; }
  * { box-sizing: border-box; }
  body { margin: 0; padding: 2.5rem 1.25rem; background: #0b0d10; color: #e7e9ee;
    font: 15px/1.6 ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; }
  main { max-width: 60rem; margin: 0 auto; }
  h1 { font-size: 1.4rem; margin: 0 0 .35rem; letter-spacing: -.01em; }
  h2 { font-size: .78rem; text-transform: uppercase; letter-spacing: .1em; color: #9aa3b2;
    margin: 2.25rem 0 .75rem; font-weight: 600; }
  .lede { color: #9aa3b2; margin: 0 0 1.75rem; }
  table { width: 100%; border-collapse: collapse; background: #11141a; border-radius: .6rem; overflow: hidden; }
  tr + tr th, tr + tr td { border-top: 1px solid #1c212b; }
  th { text-align: left; font-weight: 500; color: #b9c0cc; padding: .8rem 1rem; width: 14rem; vertical-align: top; }
  td { padding: .8rem 1rem; }
  .pill { display: inline-block; padding: .12rem .55rem; border-radius: 99px; font-size: .8rem; font-weight: 600; }
  .t-good .pill { background: #10331f; color: #4ade80; }
  .t-bad  .pill { background: #3a1216; color: #f87171; }
  .t-warn .pill { background: #35280d; color: #fbbf24; }
  .t-info .pill { background: #12233a; color: #60a5fa; }
  .detail { color: #7d8697; font-size: .8rem; margin-top: .3rem; word-break: break-all; font-family: ui-monospace, monospace; }
  ul { margin: 0; padding-left: 1.15rem; } li { margin: .3rem 0; }
  .live { background: #11141a; border-radius: .6rem; padding: 1rem 1.15rem; }
  .live p { margin: 0 0 .5rem; color: #9aa3b2; }
  #probe li { font-family: ui-monospace, monospace; font-size: .82rem; }
  .ok { color: #4ade80; } .no { color: #f87171; } .meh { color: #fbbf24; }
  footer { margin-top: 2.5rem; color: #5d6675; font-size: .78rem; }
  a { color: #60a5fa; }
</style>
</head><body><main>
<h1>API status</h1>
<p class="lede">Build <code>${BUILD}</code>. Server-side checks run from this deployment. The live test below runs from <em>your</em> browser — that is the one that matches what the app experiences.</p>

<h2>Server checks</h2>
<table>${rows}</table>

<h2>Live test from your browser</h2>
<div class="live">
  <p id="live-note">Running… if nothing replaces this line, this page's script did not run.</p>
  <ul id="probe"><li>waiting</li></ul>
</div>

<h2>What this means</h2>
<ul>${verdict.map((v) => `<li>${esc(v)}</li>`).join("")}</ul>

<footer>Build ${BUILD} · Raw JSON: <a href="?format=json">?format=json</a> · <a href="${esc(PUBLISHED)}">back to the app</a></footer>
</main>
<script>
(async () => {
  const out = document.getElementById('probe');
  const add = (mark, cls, text) => {
    const li = document.createElement('li');
    li.innerHTML = '<span class="' + cls + '">' + mark + '</span> ' + text;
    out.appendChild(li);
  };
  const t0 = performance.now();
  try {
    // Same-origin no-cors-free fetch: proves the host is reachable from here.
    const r = await fetch('/api/oauth?ping=' + Date.now(), { cache: 'no-store' });
    const ms = Math.round(performance.now() - t0);
    const body = await r.text();
    add('OK', 'ok', 'GET /api/oauth → HTTP ' + r.status + ' in ' + ms + 'ms');
    if (body.trim().startsWith('{')) add('OK', 'ok', 'response is JSON, so the function is present');
    else add('WARN', 'meh', 'response is not JSON — this may be a login page or an error page');
  } catch (e) {
    out.innerHTML = '';
    add('FAIL', 'no', 'Could not reach this host from this browser: ' + (e && e.message ? e.message : e));
    add('HINT', 'meh', 'Try a private window, then a mobile hotspot. If those work, an extension or your DNS is blocking *.vercel.app.');
    return;
  }
  // Note: JS cannot set the Origin header. Browsers treat it as forbidden and
  // substitute this page's own origin. So a preflight fired from
  // here tests the diag origin, which the gate rejects on purpose; that says
  // nothing about the app. The server-side table above already did the
  // app-origin preflight for real. What this page *can* prove is reachability
  // from your network, which is exactly what a script cannot see for you.
  const note = document.getElementById('live-note');
  if (note) note.textContent = 'Reachability from your network (the CORS check for the app origin is in the table above, run server-side).';
  try {
    const r = await fetch('/api/oauth', {
      method: 'OPTIONS',
      headers: {
        'Access-Control-Request-Method': 'POST',
        'Access-Control-Request-Headers': 'content-type',
      },
    });
    // Echoing whatever origin came back is the useful fact here: it should be
    // this page's origin, which is expected to be refused.
    const acao = r.headers.get('access-control-allow-origin');
    add(r.status === 403 || r.status === 204 || r.status === 200 ? 'OK' : 'WARN',
      r.status === 403 ? 'ok' : 'meh',
      'OPTIONS reached the host from here → HTTP ' + r.status + ' (one of 200/204/403 means the function answered)');
    if (acao) add('OK', 'ok', 'CORS header present: ' + acao);
    else add('OK', 'ok', 'no CORS header for this origin — expected, the gate only allows the app origin');
  } catch (e) {
    add('FAIL', 'no', 'OPTIONS failed: ' + (e && e.message ? e.message : e));
  }
  try {
    const r = await fetch('/api/kryptonite?module=password&q=diag', { cache: 'no-store' });
    const type = r.headers.get('content-type') || '';
    const body = await r.text();
    if (r.status === 400 && type.includes('json') && body.includes('not enabled')) {
      add('OK', 'ok', 'GET /api/kryptonite → HTTP 400 JSON; the live route answered and rejected the deliberately unsupported test module.');
    } else {
      add('WARN', 'meh', 'GET /api/kryptonite → HTTP ' + r.status + ' · ' + type + ' · ' + body.slice(0, 180));
    }
  } catch (e) {
    add('FAIL', 'no', 'Kryptonite route fetch failed from this browser: ' + (e && e.message ? e.message : e));
  }
})();
</script>
</body></html>`;

  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.status(200).send(html);
}
