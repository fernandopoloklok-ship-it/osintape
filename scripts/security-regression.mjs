import assert from 'node:assert/strict';
import { readFile, writeFile, unlink } from 'node:fs/promises';
import ts from 'typescript';
const temp = [];
const legacyBrowserSettings = new Map([
  ['seeing_eye_hibp_v1', JSON.stringify({ key: 'a'.repeat(32), proxyUrl: 'https://attacker.example/api/breach' })],
  ['seeing_eye_kryp_proxy_v1', JSON.stringify({ proxyUrl: 'https://attacker.example/api/kryptonite' })],
]);
globalThis.localStorage = {
  getItem: key => legacyBrowserSettings.get(key) ?? null,
  removeItem: key => legacyBrowserSettings.delete(key),
  setItem: (key, value) => legacyBrowserSettings.set(key, value),
};
async function load(path, rewrites = []) {
  const file = new URL(`../.security-test-${temp.length}.mjs`, import.meta.url);
  temp.push(file);
  let source = await readFile(path, 'utf8');
  for (const [from, to] of rewrites) source = source.replace(from, to);
  await writeFile(file, ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText);
  return import(file.href);
}

/* breach.ts imports engine.ts (relay helper) and js-sha3. Transpile both to
   temp files first so the extensionless imports resolve from the test dir. */
const SHA3_512_PASSWORD = 'a6818b8188b36c44d17784c5551f63accc5deaf8786f9d0ad1ae3cd8d887cbab4f777286dbb315fb14854c8774dc0d10b5567e4a705536cc2a1d61ec0a16a7a6';
const engineFile = new URL('../.security-test-engine.mjs', import.meta.url);
temp.push(engineFile);
const breachFile = new URL('../.security-test-breach.mjs', import.meta.url);
temp.push(breachFile);
const krypFile = new URL('../.security-test-kryptonite.mjs', import.meta.url);
temp.push(krypFile);
await writeFile(krypFile, ts.transpileModule(
  (await readFile('src/lib/kryptonite.ts', 'utf8')).replace('from "./breach"', `from "${breachFile.href}"`),
  { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } },
).outputText);
await writeFile(engineFile, ts.transpileModule(
  (await readFile('src/lib/engine.ts', 'utf8'))
    .replace('from "./breach"', `from "${breachFile.href}"`)
    .replace('from "./breach.ts"', `from "${breachFile.href}"`)
    .replace('from "./kryptonite"', `from "${krypFile.href}"`)
    .replace('from "./kryptonite.ts"', `from "${krypFile.href}"`),
  { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } },
).outputText);
await writeFile(breachFile, ts.transpileModule(
  (await readFile('src/lib/breach.ts', 'utf8'))
    .replace('from "js-sha3"', `from "data:text/javascript,export const keccak512 = () => '${SHA3_512_PASSWORD}'"`)
    .replace('from "./engine"', `from "${engineFile.href}"`)
    .replace('from "./engine.ts"', `from "${engineFile.href}"`),
  { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } },
).outputText);
const originalFetch = globalThis.fetch;
try {
  const { exchangeGitHubCode } = await load('src/lib/oauth-exchange.ts');
  const { modulesFor, kryptoniteLookup, KRYPTONITE_MODULES, loadKryptoniteProxy, DEFAULT_KRYPTONITE_PROXY } = await import(krypFile.href);
  assert.equal(loadKryptoniteProxy(), DEFAULT_KRYPTONITE_PROXY, 'custom browser proxy settings are ignored');
  assert.equal(legacyBrowserSettings.has('seeing_eye_kryp_proxy_v1'), false, 'legacy custom proxy settings are removed');
  assert.ok(KRYPTONITE_MODULES.some(({ id }) => id === 'email') && !KRYPTONITE_MODULES.some(({ id }) => id === 'discord'),
    'Kryptonite offers its supported metadata modes but never its Discord leak-search module');
  let emailLookupUrl = '';
  globalThis.fetch = async url => {
    emailLookupUrl = String(url);
    return { ok: true, status: 200, json: async () => ({ ok: true, module: 'email', found: false, count: 0, records: [], sources: [] }) };
  };
  const emailTrace = await kryptoniteLookup('https://example.test/api/kryptonite', 'email', 'a@b.co');
  assert.ok(emailLookupUrl.includes('module=email') && emailLookupUrl.includes('q=a%40b.co'), 'explicit email mode reaches the allowlisted email endpoint');
  assert.equal(emailTrace.result.status, 'ok');
  const { routeTraceQuery } = await load('src/lib/trace-routing.ts', [[
    'from "./engine"', `from "${engineFile.href}"`,
  ]]);
  for (const [input, expected, mode] of [
    ['trace email: Researcher@Example.org', 'email', 'auto'],
    ['look up username @northstar', 'social', 'auto'],
    ['Ada Lovelace', 'name', 'auto'],
    ['https://t.me/trace_handle', 'telegram', 'auto'],
    ['8.8.8.8', 'ip', 'auto'],
    ['trace email@example.org', 'footprint', 'footprint'],
    ['trace @northstar', 'username', 'username'],
    ['find this email address: sample@example.org', 'email', 'email'],
  ]) {
    const routed = routeTraceQuery(input, mode);
    assert.equal(routed.module, expected, `${input} routes to the selected supported module`);
  }
  const discordProfileRoute = routeTraceQuery('Discord profile: 1493732069170479196', 'auto');
  assert.equal(discordProfileRoute.module, 'discordProfile', 'valid Discord IDs route only to the public-profile module');
  assert.equal(discordProfileRoute.query, '1493732069170479196');
  assert.equal(routeTraceQuery('1493732069170479196', 'discordProfile').module, 'discordProfile', 'explicit public Discord profile mode accepts a valid ID');
  assert.ok('error' in routeTraceQuery('99999999999999999999', 'auto'), 'invalid Discord snowflakes are rejected');
  globalThis.fetch = async () => ({
    ok: true, status: 200,
    json: async () => ({
      ok: true, module: 'username', found: true, count: 600, records: [],
      sources: [{ name: 'LARGE SOURCE', count: 600, records: [], truncated: 600 }],
    }),
  });
  const withheldRows = await kryptoniteLookup('https://example.test/api/kryptonite', 'username', 'sample');
  assert.equal(withheldRows.groups[0].count, 600);
  assert.equal(withheldRows.groups[0].records.length, 0,
    'reported rows with no returned details remain empty rather than being fabricated');
  assert.deepEqual(modulesFor('footprint'), ['footprint'],
    'footprint remains a single upstream request');
  assert.deepEqual(modulesFor('social'), ['social'],
    'the proxy handles social fan-out once instead of duplicating billed client calls');
  const payload = { code: 'code', redirect_uri: 'https://example.org/', client_id: 'id', client_secret: 'secret' };
  let exchanges = 0;
  globalThis.fetch = async (_url, options) => {
    exchanges++;
    assert.equal(options.redirect, 'error');
    return { ok: false, status: 403, headers: { get: () => 'application/json' }, json: async () => ({ error: 'origin not allowed' }) };
  };
  await assert.rejects(exchangeGitHubCode('https://example.org/api/oauth', payload), /origin/);
  assert.equal(exchanges, 1);

  // Every host unreachable -> a failure that names the network, not the code.
  globalThis.fetch = async () => { throw new Error('network'); };
  await assert.rejects(exchangeGitHubCode(['https://a.example/api/oauth', 'https://b.example/api/oauth'], payload), /Could not reach any/);

  // Failover: an unreachable first host moves to the next one and succeeds.
  let tried = [];
  globalThis.fetch = async (url) => {
    tried.push(String(url));
    if (tried.length === 1) throw new Error('network');
    return { ok: true, status: 200, headers: { get: () => 'application/json' }, json: async () => ({ access_token: 'mirror-token' }) };
  };
  assert.equal(await exchangeGitHubCode(['https://a.example/api/oauth', 'https://b.example/api/oauth'], payload), 'mirror-token');
  assert.deepEqual(tried.map((u) => new URL(u).host), ['a.example', 'b.example']);

  // A host that ANSWERS with an error must not be retried elsewhere: the
  // authorization code is single-use, so a second attempt would burn it and
  // mask the real diagnosis.
  let retriedAfterAnswer = 0;
  globalThis.fetch = async () => {
    retriedAfterAnswer++;
    return { ok: false, status: 502, headers: { get: () => 'application/json' }, json: async () => ({ error: 'bad_verification_code' }) };
  };
  await assert.rejects(exchangeGitHubCode(['https://a.example/api/oauth', 'https://b.example/api/oauth'], payload), /expired or was already used/);
  assert.equal(retriedAfterAnswer, 1, 'a real answer from GitHub must not be retried on a mirror');

  // A non-JSON (HTML) response means a missing route, and is reported as such.
  globalThis.fetch = async () => ({ ok: false, status: 404, headers: { get: () => 'text/html' }, json: async () => ({}) });
  await assert.rejects(exchangeGitHubCode(['https://a.example/api/oauth'], payload), /non-API response|Could not reach/);

  globalThis.fetch = async () => ({ ok: true, headers: { get: () => 'application/json' }, json: async () => ({ access_token: 'test-token' }) });
  assert.equal(await exchangeGitHubCode('https://example.org/api/oauth', payload), 'test-token');
  const { safeExternalUrl } = await load('src/lib/safe-url.ts');
  for (const bad of ['javascript:alert(1)', 'data:text/html,test', '//evil.example', 'https://user:pass@example.org', null]) assert.equal(safeExternalUrl(bad), undefined);
  assert.equal(safeExternalUrl('https://example.org/profile'), 'https://example.org/profile');
  const { default: oauth } = await load('api/oauth.ts');
  const { default: kryptoniteProxy } = await load('api/kryptonite.ts');
  let called = false;
  globalThis.fetch = async () => { called = true; return { json: async () => ({ access_token: 'test' }) }; };
  async function request(origin, body, method = 'POST') {
    const r = { headers: {}, setHeader(k,v) { this.headers[k] = v; }, status(n) { this.code = n; return this; }, json(j) { this.body = j; }, end() {} };
    await oauth({ method, headers: { origin }, body }, r); return r;
  }
  const origin = 'https://fernandopoloklok-ship-it.github.io';
  const valid = { code: 'test-code', redirect_uri: `${origin}/osintape/` };
  assert.equal((await request('https://evil.example', valid)).code, 403);
  assert.equal((await request(origin, { ...valid, redirect_uri: 'https://evil.example/' })).code, 400);
  assert.equal((await request(origin, { ...valid, redirect_uri: `${origin}/other-app/` })).code, 400);
  assert.equal((await request(origin, { ...valid, code: {} })).code, 400);
  assert.equal(called, false);
  // A second allowed deployment origin (the previously used authspy host) is
  // accepted by the gate, but with no OAuth app configured the handler must
  // say so explicitly instead of forwarding placeholder credentials to GitHub.
  const secondOrigin = 'https://authspy.vercel.app';
  assert.equal((await request(secondOrigin, { ...valid, redirect_uri: `${secondOrigin}/` })).code, 501);
  assert.equal(called, false, 'unconfigured exchange must not call GitHub');

  // With browser-supplied app credentials the exchange proceeds; that is the
  // supported path until server-side GITHUB_CLIENT_ID/SECRET are set.
  const good = await request(origin, { ...valid, client_id: 'Iv1.abc123', client_secret: 'shhh' });
  assert.equal(good.code, 200);
  assert.equal(good.headers['Cache-Control'], 'no-store');
  assert.equal(good.headers['Access-Control-Allow-Origin'], origin);
  assert.equal(called, true);

  // Readiness probe reports configuration state without leaking secrets.
  const health = await request(origin, undefined, 'GET');
  assert.equal(health.code, 200);
  assert.equal(health.body.ok, true);
  assert.equal(health.body.server_credentials.client_secret, 'missing');
  assert.equal(JSON.stringify(health.body).includes('__GITHUB'), false);

  /* ---------------- kryptonite proxy ---------------- */
  {
    // Fresh handler state per case; env is process-wide, set explicitly.
    const mkRes = () => {
      const r = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(n) { this.code = n; return this; }, json(j) { this.body = j; }, end() {} };
      return r;
    };
    const call = async (query = {}, opts = {}) => {
      const r = mkRes();
      await kryptoniteProxy({ method: 'GET', headers: { origin }, query, ...opts }, r);
      return r;
    };

    // No key configured → honest 501, never a fake empty result.
    delete process.env.KRYP_API_KEY;
    let upstreamCalls = 0;
    globalThis.fetch = async () => { upstreamCalls++; throw new Error('should not run'); };
    const noKeyRes = await call({ module: 'email', q: 'a@b.co' });
    assert.equal(noKeyRes.code, 501);
    assert.equal(upstreamCalls, 0, 'no upstream call without a server key');

    // Malformed key is rejected as configuration error, not sent upstream.
    process.env.KRYP_API_KEY = 'not-a-kryptonite-key';
    assert.equal((await call({ module: 'email', q: 'a@b.co' })).code, 500);
    assert.equal(upstreamCalls, 0);

    process.env.KRYP_API_KEY = 'KRYP-' + 'TESTFIXTUREONLY'.repeat(2) + 'ABCDEFGHIJ';
    process.env.KRYP_API_BASE = 'https://www.kryptonite.wtf/api/v1';

    // Origin gating before anything else: a *browser* origin that is not on
    // the allowlist is refused.
    const badOrigin = mkRes();
    await kryptoniteProxy({ method: 'GET', headers: { origin: 'https://evil.example' }, query: { module: 'email', q: 'a@b.co' } }, badOrigin);
    assert.equal(badOrigin.code, 403);
    assert.equal(upstreamCalls, 0);

    // Header-less callers (curl, uptime probes, server-to-server) are not a
    // CORS surface: they pass the origin gate, and the key still gates them.
    let headerlessUpstream = 0;
    globalThis.fetch = async () => { headerlessUpstream++; throw new Error('stop'); };
    const headerless = mkRes();
    await kryptoniteProxy({ method: 'GET', headers: {}, query: { module: 'email', q: 'a@b.co' } }, headerless);
    assert.equal(headerless.code, 502, 'header-less call reaches upstream, not 403');
    assert.equal(headerless.headers['Access-Control-Allow-Origin'], undefined,
      'no CORS grant is emitted for a header-less call');
    assert.equal(headerlessUpstream, 1);

    // Credential modules are refused and never forwarded.
    for (const mod of ['password', 'phone', 'domain', 'roblox', 'minecraft']) {
      const r = await call({ module: mod, q: 'example' });
      assert.equal(r.code, 400, `${mod} must be refused by the proxy`);
    }
    assert.equal(upstreamCalls, 0, 'refused modules must not reach Kryptonite');

    // Validation per module — and the rejection must say what to fix, not just
    // "invalid query", which reads like a broken module.
    const badEmail = await call({ module: 'email', q: 'not-an-email' });
    assert.equal(badEmail.code, 400);
    assert.ok(/email address/.test(badEmail.body.error), 'an invalid email explains the shape it needs');
    const badTg = await call({ module: 'telegram', q: 'ab' });
    assert.equal(badTg.code, 400, 'telegram handles are >=5 chars');
    assert.ok(/5-32/.test(badTg.body.error), 'the telegram rejection states the length rule');

    // Handles real users type must be accepted: dots, underscores, a leading @,
    // unicode, and a trailing dot are all legal handle characters.
    for (const handle of ['_sample_', 'user.name', '@user-name', 'naïve', 'user_name', 'a.b-c']) {
      const r = await call({ module: 'username', q: handle });
      assert.notEqual(r.code, 400, `the handle "${handle}" must not be rejected as invalid`);
    }
    // Discord-ID searches are not supported and must never reach the provider.
    const shortId = await call({ module: 'discord', q: '12345' });
    assert.equal(shortId.code, 400);
    assert.match(shortId.body.error, /not enabled/, 'Discord-ID lookups are refused by the allowlist');
    assert.equal(upstreamCalls, 0, 'refused Discord-ID lookups never reach Kryptonite');
    // An out-of-range octet is called out.
    const badIp = await call({ module: 'ip', q: '999.1.1.1' });
    assert.equal(badIp.code, 400);
    assert.ok(/0-255/.test(badIp.body.error), 'an out-of-range IPv4 octet is explained');
    // An unknown module lists what IS enabled instead of a dead end.
    const badMod = await call({ module: 'stealer', q: 'x' });
    assert.equal(badMod.code, 400);
    assert.ok(badMod.body.error.includes('email'), 'the unknown-module error lists the enabled modules');

    // A rejected licence key must name the cause and never echo the secret.
    // authspy runs on a deployment someone else controls, so a full key in a
    // response body would hand over the licence.
    {
      const savedKey = process.env.KRYP_API_KEY;
      const savedBase = process.env.KRYP_API_BASE;
      // Must satisfy the proxy's own shape check (>=28 body chars) or it is
      // rejected as malformed before it ever reaches upstream.
      const KEY = 'KRYP-' + 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
      process.env.KRYP_API_KEY = KEY;
      const savedFetch2 = globalThis.fetch;
      globalThis.fetch = async () => ({ ok: false, status: 401, json: async () => ({ error: 'Invalid API key' }) });
      const rejected = await call({ module: 'me' });
      assert.equal(rejected.code, 401);
      assert.ok(!JSON.stringify(rejected.body).includes(KEY), 'a rejected key must never be echoed in full');
      assert.ok(rejected.body.key_prefix && rejected.body.key_prefix.includes('…'), 'only a masked prefix is reported');
      assert.ok(/expired|rotated|revoked/i.test(rejected.body.error_description ?? ''),
        'a rejected key explains the likely causes');
      assert.ok(/their answer|not a proxy/i.test(rejected.body.error_description ?? ''),
        'a rejected key is not blamed on the proxy');
      globalThis.fetch = savedFetch2;
      process.env.KRYP_API_KEY = savedKey;
      process.env.KRYP_API_BASE = savedBase;
    }

    // An upstream 400 relayed with no help is the "invalid username query"
    // the operator saw. The relay must quote Kryptonite and say what the
    // module accepts, so the message names the fix.
    const savedFetch = globalThis.fetch;
    globalThis.fetch = async () => ({ ok: false, status: 400, json: async () => ({ error: 'invalid query' }) });
    const relayed400 = await call({ module: 'username', q: 'abcdef' });
    assert.equal(relayed400.code, 400);
    assert.ok(/handle of 2-64|letter/i.test(relayed400.body.error),
      'an upstream 400 explains the accepted shape instead of being relayed bare');
    assert.ok(!/^invalid query$/.test(relayed400.body.error), 'the bare upstream string is not the whole message');

    // Our own give-up must not be attributed to Kryptonite: a 504 with no
    // upstream body means this proxy hit its own attempt cap after retrying.
    globalThis.fetch = async () => ({ ok: false, status: 504, json: async () => ({}) });
    const gaveUp = await call({ module: 'username', q: 'abcdef' });
    assert.equal(gaveUp.code, 504);
    assert.ok(/did not finish in time/i.test(gaveUp.body.error ?? ''), 'a proxy give-up says so');
    assert.ok(/280s/.test(gaveUp.body.error_description ?? ''),
      'the timeout names the deadline actually enforced');
    globalThis.fetch = savedFetch;

    // Happy path: key is a header, never a query param; response is scrubbed.
    let seenUrl = '', seenHeaders = {}, seenInit = {};
    globalThis.fetch = async (url, init) => {
      seenUrl = String(url);
      seenHeaders = init?.headers ?? {};
      seenInit = init ?? {};
      return {
        ok: true, status: 200,
        json: async () => ({
          ok: true, module: 'email', found: true, count: 1,
          records: [{ email: 'a@b.co', username: 'john', password: 'hunter2', cookie: 'session=abc', token: 'eyJ', nested: { hash: 'deadbeef', city: 'Manila' } }],
          usage: { plan: 'lifetime', limit: 5000, used: 1, remaining: 4999, day: '2026-12-11' },
        }),
      };
    };
    const okRes = await call({ module: 'email', q: 'A@B.co', creds: '0' });
    assert.equal(okRes.code, 200);
    assert.equal(seenUrl, 'https://www.kryptonite.wtf/api/v1/email?q=A%40B.co', 'email uses the dedicated GET endpoint');
    assert.equal(seenInit.method, undefined, 'lookups use GET');
    assert.equal(seenInit.body, undefined);
    assert.ok(!seenUrl.includes('KRYP-'), 'licence key must never appear in a URL');
    assert.equal(seenHeaders['X-API-Key'], process.env.KRYP_API_KEY, 'key travels as a header');
    const blob = JSON.stringify(okRes.body).toLowerCase();
    for (const secret of ['hunter2', 'session=abc', 'eyj', 'deadbeef']) {
      assert.ok(!blob.includes(secret), `credential field ${secret} must be stripped`);
    }
    assert.ok(blob.includes('manila'), 'harmless fields survive the scrub');
    assert.equal(okRes.body.usage.remaining, 4999);

    // Module-specific objects and a per-corpus breakdown must survive: dropping
    // them is what made a response with hits render as "no results".
    globalThis.fetch = async () => ({
      ok: true, status: 200,
      json: async () => ({
        ok: true, module: 'username', found: true, count: 2,
        records: [
          { source: { name: 'Stealer Logs' }, machine: 'DESKTOP-K7', password: 'hunter2' },
          { source: { name: 'Telegram Scrape' }, username: 'durov' },
        ],
        platforms: [{ site: 'github', url: 'https://github.com/durov' }],
      }),
    });
    const rich = await call({ module: 'username', q: 'durov', creds: '0' });
    assert.equal(rich.code, 200);
    assert.ok(Array.isArray(rich.body.sources) && rich.body.sources.length === 2,
      'records are grouped into one entry per corpus');
    assert.ok(rich.body.sources.some((g) => g.name === 'Stealer Logs'),
      'the stealer corpus is named, not flattened away');
    assert.ok(rich.body.extra && rich.body.extra.platforms,
      'module-specific objects are forwarded instead of being dropped');
    assert.ok(!JSON.stringify(rich.body).toLowerCase().includes('hunter2'),
      'non-records objects are scrubbed too');

    // A fan-out must not call the same endpoint twice (each call is billed).
    let fanoutUrls = [];
    globalThis.fetch = async (url) => {
      fanoutUrls.push(String(url));
      return { ok: true, status: 200, json: async () => ({ ok: true, module: 'username', found: false, count: 0, records: [] }) };
    };
    const fan = await call({ module: 'social', q: 'durov' });
    assert.equal(fan.code, 200);
    assert.equal(new Set(fanoutUrls).size, fanoutUrls.length, 'fan-out must dedupe identical upstream paths');

    // A successful social fan-out must not hide a failed branch. Retry the
    // transient branch quickly in this mocked test and confirm the final
    // response carries partial-error metadata alongside the good results.
    const savedPartialTimer = globalThis.setTimeout;
    globalThis.setTimeout = (callback) => { queueMicrotask(callback); return 0; };
    globalThis.fetch = async (url) => String(url).includes('/telegram?')
      ? ({ ok: false, status: 503, json: async () => ({ error: 'temporary' }) })
      : ({ ok: true, status: 200, json: async () => ({ ok: true, module: 'username', found: true, count: 1, records: [{ source: 'profile index', username: 'durov' }] }) });
    const partial = await call({ module: 'social', q: 'durov' });
    assert.equal(partial.code, 200);
    assert.ok(Array.isArray(partial.body.partial_errors) && partial.body.partial_errors.length > 0,
      'partial social success names the failed branches instead of implying completeness');
    globalThis.setTimeout = savedPartialTimer;

    // A stealer-log row is mostly a password plus an identity. Stripping the
    // password silently left it looking like an ordinary contact record, so an
    // operator could not tell a credential hit from a marketing entry. The
    // value must never leave the server, but the fact that it was there must.
    globalThis.fetch = async () => ({
      ok: true, status: 200,
      json: async () => ({
        ok: true, module: 'email', found: true, count: 1,
        records: [{ source: 'Stealer Logs', password: 'hunter2', email: 'a@b.co', collected: '2024-05-26' }],
      }),
    });
    const stealRes = await call({ module: 'email', q: 'a@b.co', creds: '0' });
    assert.equal(stealRes.code, 200);
    const row = stealRes.body.records[0];
    assert.ok(!JSON.stringify(row).includes('hunter2'), 'the password value must not be transmitted');
    assert.deepEqual(row.redacted, ['password'], 'the record must admit a credential was withheld');
    assert.equal(row.email, 'a@b.co', 'the rest of the row survives');
    assert.equal(row.collected, '2024-05-26', 'including the collection date');

    // Every returned credential is visible by default. Concealment is only
    // enabled by an explicit creds=0 request from the optional UI switch.
    globalThis.fetch = async () => ({
      ok: true, status: 200,
      json: async () => ({
        ok: true, module: 'email', found: true, count: 1,
        records: [{ source: 'Stealer Logs', password: 'hunter2', email: 'a@b.co' }],
      }),
    });
    const defaultCreds = await call({ module: 'email', q: 'a@b.co' });
    assert.equal(defaultCreds.body.records[0].password, 'hunter2',
      'credential fields are returned by default');
    assert.equal(defaultCreds.body.records[0].redacted, undefined,
      'default full rows carry no redacted marker');
    const concealed = await call({ module: 'email', q: 'a@b.co', creds: '0' });
    assert.ok(!JSON.stringify(concealed.body).includes('hunter2'),
      'an explicit conceal request withholds credential values');
    assert.deepEqual(concealed.body.records[0].redacted, ['password'],
      'concealment marks the withheld field rather than silently dropping it');

    // A corpus can return many credential rows under one source. The proxy
    // contract must retain every row, rather than presenting only the first
    // while the count claims more were found.
    const credentialRows = Array.from({ length: 19 }, (_, i) => ({
      source: 'Stealer Logs', email: `person${i}@example.test`, password: `password-${i}`,
    }));
    globalThis.fetch = async () => ({
      ok: true, status: 200,
      json: async () => ({ ok: true, module: 'email', found: true, count: 19, records: credentialRows }),
    });
    const manyCreds = await call({ module: 'email', q: 'a@b.co', creds: '1' });
    assert.equal(manyCreds.body.sources.length, 1, 'the rows remain grouped under their source corpus');
    assert.equal(manyCreds.body.sources[0].count, 19, 'the reported corpus count is accurate');
    assert.equal(manyCreds.body.sources[0].records.length, 19, 'all credential rows are transmitted');
    assert.equal(manyCreds.body.records[18].password, 'password-18', 'the last credential is not silently dropped');

    // A 503 from upstream is transient per their docs; the proxy must retry
    // rather than hand the operator a timeout on the first attempt. Skip real
    // backoff waits in this deterministic mocked regression.
    const savedRetryTimer = globalThis.setTimeout;
    globalThis.setTimeout = (callback) => { queueMicrotask(callback); return 0; };
    let attempts = 0;
    globalThis.fetch = async () => {
      attempts++;
      if (attempts < 4) return { ok: false, status: 503, json: async () => ({ ok: false, error: 'Search timed out' }) };
      return { ok: true, status: 200, json: async () => ({ ok: true, module: 'email', found: true, count: 1, records: [{ email: 'a@b.co', source_name: 'Adobe 2013', source: 'Adobe 2013' }] }) };
    };
    const retried = await call({ module: 'email', q: 'a@b.co' });
    assert.equal(retried.code, 200, '503 is retried, not surfaced');
    assert.equal(attempts, 4, 'slow lookups get up to four attempts');

    attempts = 0;
    globalThis.fetch = async () => {
      attempts++;
      return { ok: false, status: 503, json: async () => ({ ok: false, error: 'Search timed out' }) };
    };
    const exhausted = await call({ module: 'email', q: 'a@b.co' });
    assert.equal(exhausted.code, 504, 'exhausted upstream 503s are reported as an upstream timeout');
    assert.equal(attempts, 4, 'all four bounded attempts are used before surfacing failure');
    assert.equal(exhausted.body.attempts, 4, 'response reports actual attempts');
    assert.match(exhausted.body.error_description, /temporarily unavailable.*HTTP 503.*after 4 attempts/i,
      'the operator sees a concise upstream-availability error after retries');
    assert.match(exhausted.body.error_description, /key was not rejected/i,
      'an upstream timeout is not misreported as a rejected key');
    globalThis.setTimeout = savedRetryTimer;

    // The ip module answers { found: true, count: 0, records: [] } and puts its
    // hits inside `ip.leaks`. Reporting that verbatim as count 0 is the
    // "shows no leaks" bug at one level deeper, so the proxy must lift those
    // rows into `sources` and correct the count.
    globalThis.fetch = async () => ({
      ok: true, status: 200,
      json: async () => ({
        ok: true, module: 'ip', found: true, count: 0, records: [],
        ip: {
          geo: { city: 'Brisbane', isp: 'Cloudflare' },
          leaks: [
            { source: 'NULLED CH 44K HACKING 052020', email: 'a@x.com', password: 'hunter2' },
            { source: 'NULLED CH 44K HACKING 052020', email: 'b@x.com' },
            { source: 'CUTOUT PRO 20M TECH 022024', full_name: 'Taebeom Yeo' },
          ],
        },
      }),
    });
    const ipRes = await call({ module: 'ip', q: '1.1.1.1', creds: '0' });
    assert.equal(ipRes.code, 200);
    assert.ok(ipRes.body.count > 0, 'nested leak rows must not be reported as count 0');
    assert.ok(ipRes.body.sources.some((g) => g.name === 'NULLED CH 44K HACKING 052020' && g.count === 2),
      'nested leaks are grouped by their own corpus name');
    assert.ok(!JSON.stringify(ipRes.body).toLowerCase().includes('hunter2'),
      'nested rows are scrubbed like top-level ones');

    // An oversized nested list is truncated so one query cannot ship megabytes.
    const many = Array.from({ length: 900 }, (_, i) => ({ source: 'HUGE CORPUS', email: `u${i}@x.com` }));
    globalThis.fetch = async () => ({
      ok: true, status: 200,
      json: async () => ({ ok: true, module: 'ip', found: true, count: 0, records: [], ip: { leaks: many } }),
    });
    const bigRes = await call({ module: 'ip', q: '1.1.1.1', creds: '0' });
    assert.ok(JSON.stringify(bigRes.body).length < 200_000,
      'a huge nested list is capped instead of forwarded whole');
    assert.equal(bigRes.body.sources[0].count, 900,
      'the corpus count still reports the true size even when rows are capped');
    assert.equal(bigRes.body.sources[0].records.length, 600,
      'expanded nested source cap returns more rows while staying bounded');
    assert.equal(bigRes.body.sources[0].truncated, 300,
      'nested source truncation is explicitly disclosed, never silent');
    assert.equal(bigRes.body.extra.ip.leaks_truncated, 300,
      'the nested passthrough array also carries a JSON-visible truncation count');

    // The expanded response budget is shared across sources, with every omitted
    // row disclosed on both the per-source and flat compatibility payloads.
    const multiSourceRows = Array.from({ length: 3000 }, (_, i) => ({
      source_name: `SOURCE ${Math.floor(i / 500) + 1}`, email: `u${i}@x.com`,
    }));
    globalThis.fetch = async () => ({
      ok: true, status: 200,
      json: async () => ({ ok: true, module: 'email', found: true, count: 2000, records: multiSourceRows }),
    });
    const budgetRes = await call({ module: 'email', q: 'a@b.co', creds: '0' });
    assert.equal(budgetRes.body.sources.reduce((sum, source) => sum + source.records.length, 0), 2000,
      'the source breakdown honors the expanded shared row budget');
    assert.equal(budgetRes.body.sources.reduce((sum, source) => sum + (source.truncated ?? 0), 0), 1000,
      'every source row omitted by the shared budget is disclosed');
    assert.equal(budgetRes.body.records.length, 2000, 'the flat result also returns the expanded budget');
    assert.equal(budgetRes.body.records_truncated, 1000, 'the flat result discloses its omitted rows');

    // Upstream error codes map to honest proxy responses, not raw text.
    globalThis.fetch = async () => ({ ok: false, status: 401, json: async () => ({ error: 'Invalid API key' }) });
    assert.equal((await call({ module: 'email', q: 'a@b.co' })).code, 401);
    globalThis.fetch = async () => ({ ok: false, status: 429, json: async () => ({}) });
    assert.equal((await call({ module: 'email', q: 'a@b.co' })).code, 429);
    globalThis.fetch = async () => { throw new Error('ENOTFOUND secrets.example'); };
    const downRes = await call({ module: 'email', q: 'a@b.co' });
    assert.equal(downRes.code, 502);
    assert.ok(!JSON.stringify(downRes.body).includes('ENOTFOUND'), 'raw upstream errors are suppressed');

    delete process.env.KRYP_API_KEY;
    delete process.env.KRYP_API_BASE;
  }

  // No real licence value belongs in a public repository. Scan tracked source
  // for any key-shaped literal rather than embedding the historical key here.
  const { execSync } = await import('node:child_process');
  const root = new URL('..', import.meta.url).pathname;
  const trackedPaths = execSync('git ls-files -z', { cwd: root }).toString().split('\0').filter(Boolean);
  const keyPattern = new RegExp(['KRYP-', '[A-Z0-9]{28,64}'].join(''), 'i');
  const keyFiles = [];
  for (const path of trackedPaths) {
    const source = await readFile(new URL(`../${path}`, import.meta.url), 'utf8').catch(() => '');
    if (keyPattern.test(source)) keyFiles.push(path);
  }
  assert.deepEqual(keyFiles, [], 'no Kryptonite licence-shaped value may be committed in tracked files');
  const krypClient = await readFile('src/lib/kryptonite.ts', 'utf8');
  assert.ok(!/KRYP-[A-Z0-9]{10,}/.test(krypClient), 'no licence key hardcoded in the client module');
  assert.ok(krypClient.includes('api/kryptonite') || krypClient.includes('/api/'), 'client goes through the proxy');
  const kyProx = await readFile('api/kryptonite.ts', 'utf8');
  assert.ok(kyProx.includes('process.env.KRYP_API_KEY'), 'proxy reads the key from the environment');
  assert.ok(!/KRYP-[A-Z0-9]{10,}/.test(kyProx.replace(/KRYP-\[A-Z0-9\]/, '')), 'no licence key literal in the proxy');

  const consoleSource = await readFile('src/components/console/Console.tsx', 'utf8');
  assert.ok(!consoleSource.includes('proxy_gate_bypass'));
  assert.ok(!consoleSource.includes('seeing-bypass'));
  const { planModules, DEFAULT_OPTS, extractConnections, relayedJson, discordBadgeLabels, isPublicLookupIPv4 } = await import(engineFile.href);
  for (const [query, type] of [
    ['a@b.co', 'email'], ['sample', 'username'], ['8.8.8.8', 'ip'],
    ['123456789012345678', 'discord'],
  ]) {
    assert.ok(!planModules(query, type, DEFAULT_OPTS).some((m) => /kryptonite/i.test(m.name)),
      `${type} lookup does not automatically call Kryptonite`);
  }
  assert.ok(KRYPTONITE_MODULES.some(({ id }) => id === 'email') && !KRYPTONITE_MODULES.some(({ id }) => id === 'discord'),
    'Discord public profiles remain separate from Kryptonite lookup modules');
  globalThis.fetch = originalFetch;
  delete globalThis.localStorage;
  const mods = planModules('sample', 'username', DEFAULT_OPTS, ['codeberg', 'stackoverflow']);
  assert.equal(mods.length, 2);
  globalThis.fetch = async (url) => ({ ok: true, json: async () => url.includes('codeberg') ? { login: 'sample', full_name: 'Sample' } : { items: [{ display_name: 'sample', user_id: 1, reputation: 12 }, { display_name: 'other', user_id: 2 }] } });
  for (const mod of mods) { const r = await mod.run(); assert.equal(r.status, 'ok'); assert.ok(r.note.includes('not')); }
  globalThis.fetch = async () => ({ ok: false, status: 429 });
  await assert.rejects(mods[1].run(), /429/);
  assert.equal(planModules('sample', 'username', { ...DEFAULT_OPTS, live: false }, ['codeberg', 'stackoverflow']).length, 0);
  assert.deepEqual(discordBadgeLabels({ badges: [{ id: 'premium', description: 'Nitro' }, { name: 'Server Booster' }] }), ['Nitro', 'Server Booster']);
  assert.deepEqual(discordBadgeLabels({ public_flags: (1 << 22) | (1 << 9) }), ['Early Supporter', 'Active Developer']);
  assert.deepEqual(discordBadgeLabels({ badges: ['Active Developer'], public_flags: 1 << 22 }), ['Active Developer']);
  assert.deepEqual(discordBadgeLabels({ badges: [{ icon: 'x' }, null], public_flags: 'bad' }), []);
  assert.deepEqual(discordBadgeLabels({ user: { badges: [{ description: 'Nitro' }] } }), ['Nitro']);
  const spotify = { type: 'spotify', id: 'public-profile-id', name: 'Sample', verified: true };
  assert.deepEqual(extractConnections({ data: { user: { connected_accounts: [spotify] } } }), [spotify]);
  assert.deepEqual(extractConnections({ connections: [], data: { profile: { connections: [spotify] } } }), [spotify]);
  assert.equal(extractConnections({ data: { activities: [{ type: 2, name: 'Spotify' }] } }), null);
  assert.equal(extractConnections({ connections: [{ unexpected: 'shape' }] }), null);
  const discord = planModules('1493732069170479196', 'discord', DEFAULT_OPTS, ['connected accounts'])[0];
  const seen = [];
  globalThis.fetch = async (url) => {
    seen.push(String(url));
    return { ok: true, json: async () => String(url).endsWith('/connections') ? { connections: [] } : { data: { connections: [{ type: 'github', name: 'sample', id: '12', verified: true }] } } };
  };
  const linked = await discord.run();
  assert.equal(linked.status, 'ok');
  assert.ok(linked.rows.some(r => r.v.includes('sample')));
  assert.ok(seen.includes('https://japi.rest/discord/v1/user/1493732069170479196'), 'empty dedicated endpoint must not stop profile check');
  globalThis.fetch = async (url) => {
    if (!String(url).includes('japi.rest')) throw new Error('offline');
    return { ok: true, json: async () => ({ connections: [] }) };
  };
  const empty = await discord.run();
  assert.equal(empty.status, 'warn');
  assert.ok(empty.rows.some(r => r.v === 'No public linked accounts returned'));
  assert.ok(empty.note.includes('Not a'));
  // A fast empty relay must not beat a slower populated response.
  globalThis.fetch = async url => ({ ok: true, text: async () => String(url).includes('codetabs') ? JSON.stringify({ connections: [spotify] }) : JSON.stringify({ connections: [] }) });
  const recovered = await relayedJson('https://example.org/connections', 1000, true, value => (extractConnections(value)?.length ?? 0) > 0);
  assert.deepEqual(extractConnections(recovered), [spotify]);
  // The HTML fallback must accept a genuine page containing connection links.
  globalThis.fetch = async url => {
    if (String(url).startsWith('https://japi.rest')) return { ok: true, json: async () => ({ data: { username: 'sample' } }) };
    return { ok: true, text: async () => String(url).includes('discord.dog') ? '<html><h2>Connections</h2><a href="https://open.spotify.com/user/test-public">Spotify</a><section></html>' : '{}' };
  };
  const htmlLinked = await discord.run();
  assert.equal(htmlLinked.status, 'ok');
  assert.ok(htmlLinked.links.some(l => l.url === 'https://open.spotify.com/user/test-public'));
  // New source alone supplies Spotify; legacy APIs may omit all connections.
  globalThis.fetch = async url => {
    if (String(url).startsWith('https://dcdn.dstn.to/')) return { ok: true, json: async () => ({ user: { id: '1493732069170479196', username: 'sample', banner: 'test-hash' }, user_profile: { bio: 'Public bio' }, badges: [{ description: 'Nitro', id: 'premium' }], connected_accounts: [spotify] }) };
    if (String(url).startsWith('https://japi.rest/')) return { ok: true, json: async () => ({ data: { username: 'sample' } }) };
    throw new Error('offline');
  };
  const dustinLinks = await discord.run();
  assert.equal(dustinLinks.status, 'ok');
  assert.ok(dustinLinks.rows.some(r => r.k === 'Spotify'));
  assert.deepEqual(dustinLinks.accounts, [{ platform: 'Spotify', name: 'Sample', url: 'https://open.spotify.com/user/public-profile-id' }]);
  assert.ok(dustinLinks.note.includes('Dustin profile API'));
  const profileMod = planModules('1493732069170479196', 'discord', DEFAULT_OPTS, ['discord profile'])[0];
  const richProfile = await profileMod.run();
  assert.equal(richProfile.status, 'ok');
  assert.ok(richProfile.images.some(img => img.label === 'banner'));
  assert.ok(richProfile.rows.some(row => row.k === 'bio'));
  assert.ok(richProfile.rows.some(row => row.k === 'badges' && row.v === 'Nitro'));
  globalThis.fetch = async () => { throw new Error('offline'); };
  const unavailable = await planModules('1182354088252411907', 'discord', DEFAULT_OPTS, ['connected accounts'])[0].run();
  assert.equal(unavailable.status, 'warn');
  assert.ok(unavailable.list.some(item => item.a === 'Dustin profile API' && item.b.includes('Unavailable')));
  for (const ip of ['127.0.0.1', '10.0.0.1', '169.254.169.254', '100.64.0.1', '192.0.2.1', '203.0.113.1', '999.1.1.1', '::1']) assert.equal(isPublicLookupIPv4(ip), false);
  assert.equal(isPublicLookupIPv4('8.8.8.8'), true);
  let passiveCalls = 0;
  globalThis.fetch = async url => {
    passiveCalls++;
    return { ok: true, json: async () => String(url).includes('internetdb') ? { ip: '8.8.8.8', ports: [53, -1, 99999], hostnames: ['dns.google'], cpes: [], tags: [], vulns: ['CVE-2024-1234', 'not-a-cve'] } : { status: 'ok', data: { prefix: '8.8.8.0/24', asns: ['15169'] } } };
  };
  const passive = planModules('8.8.8.8', 'ip', DEFAULT_OPTS, ['observed services', 'routing ownership']);
  assert.equal(passive.length, 2);
  const services = await passive[0].run();
  assert.equal(services.rows[0].v, '53');
  assert.equal(services.list.length, 1);
  assert.equal((await passive[1].run()).rows[2].v, 'AS15169');
  const calls = passiveCalls;
  for (const mod of planModules('127.0.0.1', 'ip', DEFAULT_OPTS, ['observed services', 'routing ownership'])) assert.equal((await mod.run()).status, 'warn');
  assert.equal(passiveCalls, calls);
  globalThis.fetch = async () => ({ ok: false, status: 404 });
  assert.equal((await passive[0].run()).status, 'warn');
  globalThis.fetch = async () => ({ ok: false, status: 429 });
  await assert.rejects(passive[0].run(), /429/);
  let attempts = 0;
  globalThis.fetch = async url => {
    if (String(url).startsWith('https://dcdn.dstn.to/')) {
      attempts++;
      if (attempts === 1) return { ok: false, status: 503 };
      return { ok: true, json: async () => ({ user: { id: '1182354088252411907', username: 'sample' }, connected_accounts: [spotify] }) };
    }
    throw new Error('offline');
  };
  const recoveredProfile = await planModules('1182354088252411907', 'discord', DEFAULT_OPTS, ['connected accounts'])[0].run();
  assert.equal(recoveredProfile.status, 'ok');
  assert.equal(attempts, 2);
  attempts = 0;
  globalThis.fetch = async url => {
    if (String(url).startsWith('https://dcdn.dstn.to/')) { attempts++; return { ok: false, status: 429 }; }
    throw new Error('offline');
  };
  await planModules('1182354088252411907', 'discord', DEFAULT_OPTS, ['connected accounts'])[0].run();
  assert.equal(attempts, 1, 'rate limits must not be retried');

  /* ---------------- breach module ---------------- */
  const {
    passwordPrefix, passwordCheck, xonEmailCheck, hibpBreachCheck,
  } = await import(breachFile.href);
  assert.equal(legacyBrowserSettings.has('seeing_eye_hibp_v1'), false, 'legacy browser-stored HIBP keys and proxy URLs are removed');
  assert.equal(passwordPrefix('password'), 'a6818b8188', 'only the 10-char SHA3-512 prefix is transmitted');

  // XposedOrNot keyless: direct fetch first, read relays only if it fails.
  const xonResponse = (body) => ({ ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) });
  let directCalls = 0;
  globalThis.fetch = async (url) => {
    directCalls++;
    assert.ok(String(url).startsWith('https://api.xposedornot.com/v1/check-email/'), 'direct first, no relay');
    return xonResponse({ breaches: [['Adobe', 'LinkedIn']], email: 'a@b.co', status: 'success' });
  };
  const xonHit = await xonEmailCheck('a@b.co');
  assert.equal(directCalls, 1, 'a working direct response must not fan out to relays');
  assert.equal(xonHit.status, 'warn');
  assert.ok(xonHit.rows.some(r => r.k === 'breach count' && r.v === '2'));
  globalThis.fetch = async () => xonResponse({ Error: 'Not found', email: null });
  assert.equal((await xonEmailCheck('clean@b.co')).status, 'ok');
  globalThis.fetch = async () => xonResponse({ breaches: [[1, null]] });
  const junk = await xonEmailCheck('junk-shape@b.co');
  assert.equal(junk.status, 'ok', 'non-string breach names are dropped, not rendered');
  assert.ok(!junk.rows.some(r => r.v === '0'), 'no junk breach name is rendered');
  // Direct path blocked (CORS-style failure) → relay fallback still resolves.
  globalThis.fetch = async (url) => {
    if (String(url).startsWith('https://api.xposedornot.com/')) throw new TypeError('Failed to fetch');
    return { ok: true, text: async () => JSON.stringify({ breaches: [['Relayed']] }) };
  };
  const relayedXon = await xonEmailCheck('relayed@b.co');
  assert.equal(relayedXon.status, 'warn');
  assert.ok(relayedXon.list.some(item => item.a === 'Relayed'));

  // Password exposure: only the 10-char hash prefix ever leaves the device.
  let passwordUrls = [];
  globalThis.fetch = async url => {
    passwordUrls.push(String(url));
    return { ok: true, status: 200, json: async () => ({ SearchPassAnon: { anon: 'a6818b8188', count: '11999477' } }), text: async () => '' };
  };
  const pwned = await passwordCheck('password');
  assert.equal(pwned.status, 'warn');
  assert.ok(pwned.rows.some(r => r.k === 'seen in breaches' && r.v.includes('11,999,477')));
  const plaintextLeak = passwordUrls.find(u => /[?&/=]password$|\/anonymous\/password|q=password\b/.test(u));
  assert.equal(plaintextLeak, undefined, 'no plaintext password in any request URL');
  // Hashed-prefix k-anonymity outranks CORS relays: the anon endpoint is
  // called directly, and the full-length hash never appears in any URL.
  assert.ok(passwordUrls.every(u => u === 'https://passwords.xposedornot.com/api/v1/pass/anon/a6818b8188'), 'exactly one direct request carrying only the 10-char prefix');
  assert.ok(passwordUrls.every(u => !u.includes('11999477')), 'no plaintext hashes leak');
  globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ SearchPassAnon: { count: 0 } }), text: async () => '' });
  assert.equal((await passwordCheck('zz-unique-phrase')).status, 'ok');
  assert.equal((await passwordCheck('a')).status, 'err');

  // HIBP uses a fixed trusted endpoint, and browser requests carry no credentials.
  let proxyUrl = '', proxyHeaders = {};
  globalThis.fetch = async (url, init) => {
    proxyUrl = String(url);
    proxyHeaders = init?.headers ?? {};
    return {
      ok: true, status: 200, json: async () => ({
        breaches: [
          { Name: 'Adobe', Title: 'Adobe', BreachDate: '2013-10-04', PwnCount: 152000000, DataClasses: ['Emails', 'Passwords'], IsVerified: true, IsSensitive: false },
          { Name: 'Old', BreachDate: '2011-01-01', PwnCount: 10, DataClasses: ['Emails'], IsVerified: false },
        ],
        pastes: [{ Source: 'Pastebin', Id: 'x' }],
      }),
    };
  };
  const hibpHit = await hibpBreachCheck('A@B.co');
  assert.equal(hibpHit.status, 'warn');
  assert.equal(proxyUrl, 'https://osintape-api.vercel.app/api/breach?email=a%40b.co', 'email is lowercased and URL-encoded to the fixed trusted API endpoint');
  assert.equal(Object.keys(proxyHeaders).some(k => k.toLowerCase() === 'x-hibp-key'), false, 'browser never supplies HIBP credentials');
  assert.ok(!proxyUrl.toLowerCase().includes('key='), 'no key appears in the URL');
  assert.ok(hibpHit.rows.some(r => r.k === 'breaches' && r.v === '2'));
  assert.ok(hibpHit.rows.some(r => r.k === 'pastes' && r.v === '1'));
  assert.ok(hibpHit.rows.some(r => r.k === 'unverified' && r.v === '1 not yet confirmed'));
  assert.equal(hibpHit.list.length, 2);
  assert.ok(hibpHit.list[0].a.startsWith('Adobe'), 'most recent breach listed first');
  assert.ok(hibpHit.list[0].b.includes('152M records'), `expected record count, got: ${hibpHit.list[0].b}`);
  assert.ok(hibpHit.note.includes('haveibeenpwned.com'), 'HIBP attribution required by its CC BY licence');
  globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ breaches: [], pastes: [] }) });
  assert.equal((await hibpBreachCheck('a@b.co')).status, 'ok');
  globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ breaches: [{ noName: true }], pastes: [{}, null] }) });
  const shapeless = await hibpBreachCheck('a@b.co');
  assert.equal(shapeless.status, 'warn', 'a paste row still counts as exposure');
  assert.ok(!shapeless.list.some(item => typeof item.a !== 'string'), 'malformed breach entries never render');
  globalThis.fetch = async () => ({ ok: false, status: 501, json: async () => ({}) });
  const noKey = await hibpBreachCheck('a@b.co');
  assert.equal(noKey.status, 'err');
  assert.ok(noKey.rows[0].v.includes('not configured'));
  globalThis.fetch = async () => { throw new Error('dns'); };
  const down = await hibpBreachCheck('a@b.co');
  assert.equal(down.status, 'err');
  assert.ok(down.rows[0].v.includes('unavailable'));

  // Engine wiring: breach modules ride along on email lookups and can be turned off.
  const emailMods = planModules('a@b.co', 'email', DEFAULT_OPTS).map(m => m.name);
  assert.ok(emailMods.includes('breach: hibp') && emailMods.includes('breach: xposedornot'));
  const noBreach = planModules('a@b.co', 'email', { ...DEFAULT_OPTS, breach: false }).map(m => m.name);
  assert.ok(!noBreach.includes('breach: hibp') && !noBreach.includes('breach: xposedornot'));
  globalThis.fetch = async () => ({ ok: false, status: 404 });
  const emailRun = await planModules('a@b.co', 'email', DEFAULT_OPTS, ['breach: hibp'])[0].run();
  assert.equal(emailRun.title, 'Breach — Have I Been Pwned');
  const corpusNames = Array.from({ length: 12 }, (_, i) => `Corpus ${i + 1}`);
  globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({ breaches: corpusNames }) });
  const corpusJob = planModules('a@b.co', 'email', DEFAULT_OPTS, ['breach corpus']).find((job) => job.name === 'breach corpus');
  const corpusResult = await corpusJob.run();
  assert.equal(corpusResult.list.length, 12, 'all returned corpus entries reach the section card');
  assert.equal(corpusResult.list[11].a, 'Corpus 12', 'the final returned corpus is not dropped');

  // The module must never grow a credential/stealer-log surface. Code only —
  // the header comments explain the exclusion and would trip a raw grep.
  const codeOnly = (source) => source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '').toLowerCase();
  const breachModuleCode = codeOnly(await readFile('src/lib/breach.ts', 'utf8'));
  for (const forbidden of ['stealer', 'cookie', 'dehashed', 'password?q=', 'autofill', 'credentials: "include"'])
    assert.ok(!breachModuleCode.includes(forbidden), `breach module must not reference ${forbidden}`);
  const proxyCode = codeOnly(await readFile('api/breach.ts', 'utf8'));
  // "password" is legitimate as a data-class *label* in HIBP metadata. What
  // must never happen is returning a credential *value*, so the assertions
  // below target the request/response shapes rather than the bare word.
  for (const forbidden of ['stealer', 'cookie', 'autofill', 'passwords?q=', 'hibp-api-key:', '[a-z]password:'])
    assert.ok(!proxyCode.includes(forbidden), `breach proxy must not reference ${forbidden}`);

  const memory = new Map();
  globalThis.localStorage = { getItem: k => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, v) };
  const { loadCases, saveCases } = await load('src/lib/cases.ts');
  assert.deepEqual(loadCases(), []);
  const caseFile = { id: 'c1', title: 'Test', subject: 'sample', status: 'open', created: 1, updated: 1, details: 'Source: public profile', notes: 'Unverified lead', reports: [] };
  saveCases([caseFile]);
  assert.deepEqual(loadCases(), [caseFile]);
  memory.set('seeing_eye_cases_v1', '{invalid');
  assert.deepEqual(loadCases(), []);
  saveCases([]);
  assert.deepEqual(loadCases(), []);
  /* ---------------- breach proxy: multi-source envelope ---------------- */
  {
    const { default: breachProxy } = await load('api/breach.ts');
    const mkRes = () => {
      const r = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(n) { this.code = n; return this; }, json(j) { this.body = j; }, end() {} };
      return r;
    };
    const call = (query, headers = {}) => {
      const r = mkRes();
      return breachProxy({ method: 'GET', headers, query }, r).then(() => r);
    };

    const saved = globalThis.fetch;
    // XposedOrNot answers with its real nested-list shape.
    globalThis.fetch = async (url) => {
      const u = String(url);
      if (u.includes('xposedornot.com')) {
        return { ok: true, status: 200, json: async () => ({ breaches: [['Adobe', 'LinkedIn']], status: 'success' }) };
      }
      return { ok: true, status: 200, json: async () => [] };
    };

    // No HIBP key must NOT be a hard failure: the keyless corpus still answers,
    // and the missing key is reported as a configuration state.
    delete process.env.HIBP_API_KEY;
    const noKey = await call({ email: 'a@b.co' }, { 'x-hibp-key': 'a'.repeat(32) });
    assert.equal(noKey.code, 200, 'a missing HIBP key must not fail the whole lookup');
    assert.equal(noKey.body.ok, true, 'the keyless source still makes the lookup useful');
    const byId = Object.fromEntries(noKey.body.sources.map(s => [s.id, s]));
    assert.equal(byId.hibp.status, 'unavailable', 'a missing server key is unavailable even when a browser supplies one');
    assert.ok(/server/i.test(byId.hibp.how ?? ''), 'the unavailable source explains configuration is server-side');
    assert.equal(byId.xon.status, 'ok');
    assert.deepEqual(byId.xon.breaches, ['Adobe', 'LinkedIn'], 'the keyless corpus is flattened from nested lists');

    // With a key, both sources answer.
    process.env.HIBP_API_KEY = 'a'.repeat(32);
    const keyed = await call({ email: 'a@b.co' });
    const k = Object.fromEntries(keyed.body.sources.map(s => [s.id, s]));
    assert.equal(k.hibp.status, 'ok');
    assert.equal(k.xon.status, 'ok');
    assert.ok(Array.isArray(keyed.body.breaches), 'flat HIBP fields survive for older bundles');

    // One dead provider must not blank the other.
    globalThis.fetch = async (url) => {
      if (String(url).includes('xposedornot.com')) return { ok: false, status: 500, json: async () => ({}) };
      return { ok: true, status: 200, json: async () => [] };
    };
    const oneDown = await call({ email: 'a@b.co' });
    assert.equal(oneDown.code, 200);
    const d = Object.fromEntries(oneDown.body.sources.map(s => [s.id, s]));
    assert.equal(d.hibp.status, 'ok', 'HIBP still answers when the keyless source is down');
    assert.equal(d.xon.status, 'error');
    assert.ok(/responded 500/.test(d.xon.reason), 'the dead source names why');

    assert.equal((await call({ email: 'not-an-email' })).code, 400, 'a bad email is still rejected');
    globalThis.fetch = saved;
  }

  /* ---------------- credential visibility ---------------- */
  {
    // Rows must not be silently dropped in render: the card has to know the
    // real size and say so. This is the "doesn't show all the credentials" bug.
    const view = await readFile('src/components/console/BreachView.tsx', 'utf8');
    const breachClient = await readFile('src/lib/breach.ts', 'utf8');
    assert.ok(!/proxy url|HIBP api key|Advanced source settings|SettingsPanel/.test(view), 'proxy/key configuration controls are absent');
    assert.ok(!/HIBPConfig|loadHIBPConfig|saveHIBPConfig|X-HIBP-Key|localStorage.*hibp/i.test(breachClient), 'browser has no HIBP key/config flow');
    assert.ok(/KRYPTONITE_MODULES\.map/.test(view), 'Tracer visibly offers every supported lookup mode');
    assert.ok(/function GraphDisclosure/.test(view) && /aria-expanded={open}/.test(view), 'lookup graphs are accessible and openable');
    assert.ok(/function ExpandableGraphRecord/.test(view) && /setSelectedSource/.test(view), 'Tracer graph source nodes open individual returned rows');
    assert.ok(view.includes('source={active.label}'), 'email graph bars open their returned row details');
    assert.ok(/publicDiscordProfileLookup/.test(view) && /planModules\(id, "discord"/.test(view), 'Discord trace uses the existing public-profile module instead of Kryptonite leak search');
    assert.ok(/traceModuleLabel \|\| "Tracer"/.test(view) && /Email exposure lookup graph/.test(view) && /Password exposure lookup graph/.test(view), 'Tracer, email, and password results each expose a graph');
    assert.ok(/const GREETINGS = \[/.test(view) && /pick\(GREETINGS\)/.test(view), 'Tracer uses varied conversational greetings');
    assert.ok(/openCorpora\[key\] !== false/.test(view), 'all returned corpus rows are expanded by default');
    assert.ok(/useState\(true\)/.test(view), 'returned credential fields are visible by default');
    assert.ok(!/g\.records\.slice\(0, 8\)/.test(view), 'corpus rows must not be hard-capped at 8');
    assert.ok(/show all \$\{g\.records\.length\} rows/.test(view), 'a capped corpus offers the remaining rows');
    assert.ok(/not included in this response/.test(view), 'a corpus larger than the returned sample is disclosed');
    assert.ok(/show credential fields|include credentials/i.test(view), 'the credential visibility control is labeled clearly');
    assert.ok(/visible by default/.test(view), 'the UI says returned credentials are visible by default');

    const results = await readFile('src/components/console/Results.tsx', 'utf8');
    assert.ok(/renderRows\(r\.rows\)/.test(results), 'every returned module field is rendered without a collapsed details panel');
    assert.ok(/r\.list\.map\(/.test(results), 'every returned record is rendered in its section');
    assert.ok(!/r\.list\.slice\(0,\s*[36]\)/.test(results), 'result record lists are not capped to a preview');
    assert.ok(!/More details/.test(results), 'credential records do not require opening a details disclosure');
    assert.ok(/Discord evidence/.test(results), 'Discord results use a dedicated evidence-first card');
    assert.ok(/organizeResults/.test(results), 'shared result ordering keeps primary evidence ahead of search pivots');
    for (const file of ['Runner.tsx', 'SearchView.tsx', 'PlatformViews.tsx', 'IntelligenceViews.tsx']) {
      const view = await readFile(`src/components/console/${file}`, 'utf8');
      assert.ok(/organizeResults\(results\)/.test(view), `${file} uses the organized result order`);
    }

    const proxy = await readFile('api/kryptonite.ts', 'utf8');
    assert.ok(/truncated: recs\.length - ROWS_PER_SOURCE/.test(proxy), 'the proxy states how many rows it trimmed');
    assert.ok(/MAX_TOTAL_ROWS/.test(proxy), 'the flat records array has an explicit budget');
  }

  console.log('Security and public-source regression checks passed (mocked provider responses).');
} finally {
  globalThis.fetch = originalFetch;
  await Promise.all(temp.map(file => unlink(file)));
}
