import assert from 'node:assert/strict';
import { readFile, writeFile, unlink } from 'node:fs/promises';
import ts from 'typescript';
const temp = [];
const quotaModuleFile = new URL('../.security-test-lookup-quota.mjs', import.meta.url);
temp.push(quotaModuleFile);
await writeFile(quotaModuleFile, ts.transpileModule(await readFile('src/lib/lookup-quota.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText);
const authConfigFile = new URL('../.security-test-auth-config.mjs', import.meta.url);
temp.push(authConfigFile);
await writeFile(authConfigFile, ts.transpileModule(await readFile('src/lib/auth.config.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText);
const apiSecurityFile = new URL('../.security-test-api-security.mjs', import.meta.url);
temp.push(apiSecurityFile);
const apiSecuritySource = (await readFile('api/_security.ts', 'utf8'))
  .replace('from "../src/lib/lookup-quota.js"', `from "${quotaModuleFile.href}"`);
await writeFile(apiSecurityFile, ts.transpileModule(apiSecuritySource, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText);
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
  const krypHosts = [];
  globalThis.fetch = async url => {
    const host = new URL(String(url)).host;
    krypHosts.push(host);
    if (host === 'osintape-api.vercel.app') throw new TypeError('Failed to fetch');
    return { ok: true, status: 200, json: async () => ({ ok: true, module: 'email', found: false, count: 0, records: [], sources: [] }) };
  };
  const mirrorTrace = await kryptoniteLookup(DEFAULT_KRYPTONITE_PROXY, 'email', 'a@b.co');
  assert.deepEqual(krypHosts, ['osintape-api.vercel.app', 'osintape-api-fernandopoloklok-5962s-projects.vercel.app'], 'network failure on the branded API host retries through its stable production project alias');
  assert.equal(mirrorTrace.result.status, 'ok', 'a working API alias rescues an unreachable primary host');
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
  const { OAUTH_EXCHANGE_URLS } = await load('src/lib/auth.config.ts');
  assert.deepEqual(OAUTH_EXCHANGE_URLS, [
    'https://osintape-api.vercel.app/api/oauth',
    'https://osintape-api-fernandopoloklok-5962s-projects.vercel.app/api/oauth',
  ], 'GitHub OAuth failover stays on the two hostnames of the owned production project');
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
  const apiGuardImport = `from "${apiSecurityFile.href}"`;
  const authConfigImport = `from "${authConfigFile.href}"`;
  const { ACCOUNT_SIGN_IN_ENABLED } = await import(authConfigFile.href);
  assert.equal(ACCOUNT_SIGN_IN_ENABLED, false, 'account sign-in is centrally disabled while the temporary freeze is active');
  const { default: oauth } = await load('api/oauth.ts', [
    ['from "./_security.js"', apiGuardImport],
    ['from "../src/lib/auth.config.js"', authConfigImport],
  ]);
  const { default: kryptoniteProxy } = await load('api/kryptonite.ts', [['from "./_security.js"', apiGuardImport]]);
  let called = false;
  globalThis.fetch = async () => { called = true; return { json: async () => ({ access_token: 'test' }) }; };
  let requestId = 0;
  async function request(origin, body, method = 'POST') {
    const r = { headers: {}, setHeader(k,v) { this.headers[k] = v; }, status(n) { this.code = n; return this; }, json(j) { this.body = j; }, end() {} };
    await oauth({ method, headers: { origin, 'x-real-ip': `test-${++requestId}` }, body }, r); return r;
  }
  const origin = 'https://fernandopoloklok-ship-it.github.io';
  const valid = { code: 'test-code', redirect_uri: `${origin}/osintape/` };
  assert.equal((await request('https://evil.example', valid)).code, 403);
  const denied = await request(origin, { ...valid, client_id: 'Iv1.abc123', client_secret: 'shhh' });
  assert.equal(denied.code, 503, 'OAuth code exchange is disabled during the account freeze');
  assert.equal(denied.body.error, 'sign_in_disabled');
  assert.equal(denied.headers['Access-Control-Allow-Origin'], origin);
  // The stable project hostname remains recognized, but signup/login stays off.
  const secondOrigin = 'https://osintape-api-fernandopoloklok-5962s-projects.vercel.app';
  assert.equal((await request(secondOrigin, { ...valid, redirect_uri: `${secondOrigin}/` })).code, 503);
  assert.equal((await request(origin, valid, 'OPTIONS')).code, 204, 'CORS preflight stays available while sign-in is paused');
  assert.equal(called, false, 'disabled OAuth never forwards a code or credentials to GitHub');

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
    let proxyRequestNumber = 0;
    const call = async (query = {}, opts = {}) => {
      const r = mkRes();
      await kryptoniteProxy({ method: 'GET', headers: { origin, 'x-real-ip': `proxy-test-${++proxyRequestNumber}` }, query, ...opts }, r);
      return r;
    };

    const originalBreachOrigins = process.env.BREACH_ALLOWED_ORIGINS;
    process.env.BREACH_ALLOWED_ORIGINS = 'https://custom.example';
    const preflight = await call({}, { method: 'OPTIONS' });
    assert.equal(preflight.code, 204, 'the shipped GitHub Pages origin remains allowed when a custom origin is configured');
    assert.equal(preflight.headers['Access-Control-Allow-Origin'], origin);
    if (originalBreachOrigins === undefined) delete process.env.BREACH_ALLOWED_ORIGINS;
    else process.env.BREACH_ALLOWED_ORIGINS = originalBreachOrigins;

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
    assert.ok(!blob.includes('manila'), 'free email preview omits nonessential record details');
    assert.ok(blob.includes('hun****') && blob.includes('*@b.co'), 'essential identifiers survive only in partially masked form');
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
    assert.ok(!JSON.stringify(row).includes('hunter2'), 'the full password must not be transmitted');
    assert.equal(row.password, 'hun****', 'the free preview retains only the first half of the password');
    assert.ok(row.redacted.includes('password'), 'credential fields are marked as partially redacted');
    assert.ok(row.masked_fields.includes('email'), 'account identifiers carry separate masking metadata');
    assert.equal(row.email, '*@b.co', 'email local-part is partially masked');
    assert.equal(row.collected, '2024-05-26', 'non-sensitive context survives the minimal row projection');

    // Client-supplied creds=1 must never bypass server-side free-preview masking.
    globalThis.fetch = async () => ({
      ok: true, status: 200,
      json: async () => ({
        ok: true, module: 'email', found: true, count: 1,
        records: [{ source: 'Stealer Logs', password: 'hunter2', email: 'a@b.co' }],
      }),
    });
    const defaultCreds = await call({ module: 'email', q: 'a@b.co' });
    const forceFull = await call({ module: 'email', q: 'a@b.co', creds: '1' });
    assert.equal(defaultCreds.body.records[0].password, 'hun****', 'default email results are half-redacted');
    assert.equal(forceFull.body.records[0].password, 'hun****', 'a client cannot override the redaction policy with creds=1');
    assert.ok(!JSON.stringify(forceFull.body).includes('hunter2'), 'raw credentials never appear in a free email response');

    // Free email breach preview caps rows per source while preserving the full
    // source count and exposing that the returned rows are a limited sample.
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
    assert.equal(manyCreds.body.sources[0].records.length, 2, 'free email lookup returns at most two rows per source');
    assert.equal(manyCreds.body.sources[0].truncated, 17, 'the omitted row count is disclosed');
    assert.equal(manyCreds.body.records.length, 6, 'the top-level record list is capped at six records total');
    assert.equal(manyCreds.body.records[0].password, 'passw*****', 'returned password values retain only half their characters');

    const multiCorpus = Array.from({ length: 20 }, (_, i) => ({
      source_name: `Corpus ${Math.floor(i / 5) + 1}`, email: `person${i}@example.test`,
      username: `person-${i}`, password: `secret-value-${i}`, full_name: `Full Person ${i}`,
    }));
    globalThis.fetch = async () => ({ ok: true, status: 200,
      json: async () => ({ ok: true, module: 'email', found: true, count: 20, records: multiCorpus }),
    });
    const minimalBreaches = await call({ module: 'email', q: 'person@example.test', creds: '1' });
    assert.equal(minimalBreaches.body.sources.length, 3, 'free email preview returns at most three source groups');
    assert.equal(minimalBreaches.body.sources_omitted, 1, 'omitted source groups are disclosed');
    assert.ok(minimalBreaches.body.sources.every((source) => source.records.length <= 2), 'every source returns no more than two rows');
    assert.ok(!JSON.stringify(minimalBreaches.body).includes('Full Person'), 'nonessential profile detail is omitted from the minimal preview');
    assert.ok(!JSON.stringify(minimalBreaches.body).includes('secret-value'), 'no full secret can escape the free preview');

    // The anonymous home preview can be repeated; it still returns only one
    // minimized, partially-redacted source row per response.
    globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({
      ok: true, module: 'email', found: true, count: 3,
      records: [
        { source_name: 'Guest corpus A', email: 'alice@example.test', password: 'supersecret1', full_name: 'Alice Example' },
        { source_name: 'Guest corpus B', email: 'bob@example.test', password: 'anothersecret2', full_name: 'Bob Example' },
      ],
    }) });
    const guestIp = 'guest-once-regression';
    const guestOptions = { headers: { origin, 'x-real-ip': guestIp } };
    const guestPreview = await call({ module: 'email', q: 'alice@example.test', guest: '1' }, guestOptions);
    assert.equal(guestPreview.code, 200);
    assert.equal(guestPreview.body.sources.length, 1, 'guest preview returns one source only');
    assert.equal(guestPreview.body.sources[0].records.length, 1, 'guest preview returns one row only');
    assert.equal(guestPreview.body.records.length, 1, 'top-level guest records are also capped to one');
    assert.ok(!JSON.stringify(guestPreview.body).includes('supersecret1'), 'guest results are redacted server-side');
    const repeatedGuestPreview = await call({ module: 'email', q: 'bob@example.test', guest: '1' }, guestOptions);
    assert.equal(repeatedGuestPreview.code, 200, 'anonymous email previews can be repeated without a one-time quota');
    assert.equal(repeatedGuestPreview.body.records.length, 1, 'repeat previews retain the small-response privacy cap');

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
      json: async () => ({ ok: true, module: 'username', found: true, count: 2000, records: multiSourceRows }),
    });
    const budgetRes = await call({ module: 'username', q: 'research-user', creds: '0' });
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
  assert.ok(!/SignInGate|sign-in required/.test(consoleSource), 'anonymous visitors can enter the console without an account');
  const authPanelSource = await readFile('src/components/AuthPanel.tsx', 'utf8');
  assert.ok(/ACCOUNT_SIGN_IN_ENABLED/.test(authPanelSource) && /Account sign-in temporarily paused/.test(authPanelSource), 'account sign-in controls are replaced with a temporary pause notice');
  const authConfigSource = await readFile('src/lib/auth.config.ts', 'utf8');
  assert.ok(/ACCOUNT_SIGN_IN_ENABLED = false/.test(authConfigSource), 'the central switch pauses GitHub and Google account sign-in');
  const { planModules, DEFAULT_OPTS, extractConnections, relayedJson, discordBadgeLabels, isPublicLookupIPv4 } = await import(engineFile.href);
  const { agentConversationReply, extractAgentTarget, isAgentConfirmation, isAmbiguousBareUsername } = await load('src/lib/agent-language.ts', [
    ['from "./engine"', `from "${engineFile.href}"`],
  ]);
  const { DAILY_LOOKUP_LIMIT_ENABLED, FREE_DAILY_LOOKUP_LIMIT, PRO_DAILY_LOOKUP_LIMIT, DAILY_LOOKUP_LIMIT, PRO_GITHUB_LOGINS, getDailyLookupLimit, isProLookupUser, isUnlimitedLookupUser, reserveDailyLookup } = await import(quotaModuleFile.href);
  assert.equal(DAILY_LOOKUP_LIMIT_ENABLED, false, 'daily quotas are disabled for all plans');
  assert.equal(FREE_DAILY_LOOKUP_LIMIT, 10, 'legacy free tier limit remains defined but disabled');
  assert.equal(PRO_DAILY_LOOKUP_LIMIT, 60, 'legacy Pro tier limit remains defined but disabled');
  assert.equal(DAILY_LOOKUP_LIMIT, PRO_DAILY_LOOKUP_LIMIT, 'usage storage supports the highest plan limit');
  assert.ok(isUnlimitedLookupUser('github', 'FERNANDOPOLOKLOK'), 'the owner bypass is case-insensitive');
  assert.equal(isUnlimitedLookupUser('google', 'fernandopoloklok'), false, 'the owner bypass requires GitHub identity');
  assert.equal(getDailyLookupLimit(null, null), 10, 'legacy anonymous tier limit remains defined');
  for (const login of ['necroworkss', 'fernandopoloklok-ship-it']) {
    assert.equal(isProLookupUser('github', login), true, `${login} is allowlisted for Pro`);
    assert.equal(getDailyLookupLimit('github', login), 60, `${login} retains the legacy Pro tier mapping`);
  }
  assert.equal(isProLookupUser('github', 'protest'), false, 'other GitHub logins are free unless explicitly allowlisted');
  PRO_GITHUB_LOGINS.add('protest');
  assert.equal(isProLookupUser('github', 'PROTEST'), true, 'Pro allowlist matching is case-insensitive');
  assert.equal(getDailyLookupLimit('github', 'protest'), 60, 'allowlisted Pro users retain the legacy tier mapping');
  assert.equal(getDailyLookupLimit('google', 'protest'), 10, 'Pro access requires GitHub identity');
  const day = new Date('2026-12-11T12:00:00Z');
  const tenthFreeLookup = reserveDailyLookup({ day: '2026-12-11', used: 9 }, day, FREE_DAILY_LOOKUP_LIMIT);
  assert.equal(tenthFreeLookup.allowed, true);
  assert.equal(tenthFreeLookup.usage.used, 10);
  assert.equal(reserveDailyLookup(tenthFreeLookup.usage, day, FREE_DAILY_LOOKUP_LIMIT).allowed, false, 'free lookup 11 is blocked');
  const sixtiethProLookup = reserveDailyLookup({ day: '2026-12-11', used: 59 }, day, PRO_DAILY_LOOKUP_LIMIT);
  assert.equal(sixtiethProLookup.allowed, true);
  assert.equal(sixtiethProLookup.usage.used, 60);
  assert.equal(reserveDailyLookup(sixtiethProLookup.usage, day, PRO_DAILY_LOOKUP_LIMIT).allowed, false, 'Pro lookup 61 is blocked');
  assert.equal(reserveDailyLookup(tenthFreeLookup.usage, new Date('2026-12-12T00:00:00Z'), FREE_DAILY_LOOKUP_LIMIT).usage.used, 1, 'plan quotas reset at UTC midnight');
  const guard = await load('api/_security.ts', [['from "../src/lib/lookup-quota.js"', `from "${quotaModuleFile.href}"`]]);
  const guardNow = 1_800_000_000_000;
  assert.equal(guard.checkWindow('regression:burst', 2, 60_000, guardNow).allowed, true);
  assert.equal(guard.checkWindow('regression:burst', 2, 60_000, guardNow + 1).allowed, true);
  assert.equal(guard.checkWindow('regression:burst', 2, 60_000, guardNow + 2).allowed, false, 'the server burst limiter blocks excess requests');
  assert.equal(guard.checkWindow('regression:burst', 2, 60_000, guardNow + 60_001).allowed, true, 'expired server rate buckets reset');
  const guardFetch = globalThis.fetch;
  try {
    globalThis.fetch = async (url, options) => {
      assert.equal(String(url), 'https://api.github.com/user');
      assert.equal(options.headers.Authorization, 'Bearer verified-token');
      return { ok: true, json: async () => ({ login: 'fernandopoloklok', id: 42 }) };
    };
    assert.deepEqual(await guard.verifiedGitHubLogin({ headers: { authorization: 'Bearer verified-token' } }), { login: 'fernandopoloklok', id: 42 }, 'owner status comes from GitHub token verification');
    assert.equal(await guard.verifiedGitHubLogin({ headers: { login: 'fernandopoloklok' } }), null, 'a client-supplied username alone never authenticates an owner');
  } finally { globalThis.fetch = guardFetch; }
  const redisUrlBeforePlanTests = process.env.UPSTASH_REDIS_REST_URL;
  const redisTokenBeforePlanTests = process.env.UPSTASH_REDIS_REST_TOKEN;
  const fetchBeforePlanTests = globalThis.fetch;
  try {
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    let requestNo = 0;
    globalThis.fetch = async (_url, options) => {
      const token = options.headers.Authorization;
      if (token === 'Bearer free-token') return { ok: true, json: async () => ({ login: 'free-regression', id: 71001 }) };
      if (token === 'Bearer pro-token') return { ok: true, json: async () => ({ login: 'protest', id: 71002 }) };
      if (token === 'Bearer owner-token') return { ok: true, json: async () => ({ login: 'fernandopoloklok', id: 42 }) };
      return { ok: false, json: async () => ({}) };
    };
    const callLookup = async (token) => {
      const response = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(n) { this.statusCode = n; return this; }, json(body) { this.body = body; } };
      const allowed = await guard.allowLookup({ headers: { authorization: `Bearer ${token}`, 'x-real-ip': `plan-test-${++requestNo}` } }, response);
      return { allowed, response };
    };
    for (let i = 0; i < 70; i++) {
      const result = await callLookup('free-token');
      assert.equal(result.allowed.allowed, true, `anonymous/free daily lookup ${i + 1} is allowed`);
      assert.equal(result.response.headers['X-RateLimit-Daily-Limit'], 'unlimited');
    }
    for (let i = 0; i < 70; i++) {
      const result = await callLookup('pro-token');
      assert.equal(result.allowed.allowed, true, `Pro daily lookup ${i + 1} is allowed`);
      assert.equal(result.response.headers['X-RateLimit-Daily-Limit'], 'unlimited');
    }
    const ownerLookup = await callLookup('owner-token');
    assert.equal(ownerLookup.allowed.allowed, true, 'the owner has unlimited daily server lookups');
    assert.equal(ownerLookup.response.headers['X-RateLimit-Daily-Limit'], 'unlimited');
  } finally {
    globalThis.fetch = fetchBeforePlanTests;
    if (redisUrlBeforePlanTests === undefined) delete process.env.UPSTASH_REDIS_REST_URL; else process.env.UPSTASH_REDIS_REST_URL = redisUrlBeforePlanTests;
    if (redisTokenBeforePlanTests === undefined) delete process.env.UPSTASH_REDIS_REST_TOKEN; else process.env.UPSTASH_REDIS_REST_TOKEN = redisTokenBeforePlanTests;
  }
  const redisUrlBefore = process.env.UPSTASH_REDIS_REST_URL;
  const redisTokenBefore = process.env.UPSTASH_REDIS_REST_TOKEN;
  const fetchBeforeRedis = globalThis.fetch;
  try {
    process.env.UPSTASH_REDIS_REST_URL = 'https://regression.upstash.io';
    process.env.UPSTASH_REDIS_REST_TOKEN = 'test-token';
    globalThis.fetch = async (url, options) => {
      assert.equal(String(url), 'https://regression.upstash.io');
      assert.equal(options.method, 'POST');
      assert.ok(String(options.body).includes('EVAL'), 'shared counters use one atomic Redis operation');
      return { ok: true, json: async () => ({ result: [1, 59, 60] }) };
    };
    const sharedResponse = { setHeader(k, v) { this[k] = v; }, status(n) { this.statusCode = n; return this; }, json(v) { this.body = v; } };
    assert.equal(await guard.allowRequest({ headers: { 'x-real-ip': '198.51.100.24' } }, sharedResponse, 'regression', 60, 60_000), true);
    assert.equal(sharedResponse['X-RateLimit-Storage'], 'shared');
    globalThis.fetch = async () => ({ ok: false, json: async () => ({}) });
    const failedStore = { setHeader() {}, status(n) { this.statusCode = n; return this; }, json(v) { this.body = v; } };
    assert.equal(await guard.allowRequest({ headers: { 'x-real-ip': '198.51.100.25' } }, failedStore, 'regression', 60, 60_000), false);
    assert.equal(failedStore.statusCode, 503, 'configured distributed limiter fails closed when storage is unavailable');
  } finally {
    globalThis.fetch = fetchBeforeRedis;
    if (redisUrlBefore === undefined) delete process.env.UPSTASH_REDIS_REST_URL; else process.env.UPSTASH_REDIS_REST_URL = redisUrlBefore;
    if (redisTokenBefore === undefined) delete process.env.UPSTASH_REDIS_REST_TOKEN; else process.env.UPSTASH_REDIS_REST_TOKEN = redisTokenBefore;
  }
  const guardSource = await readFile('api/_security.ts', 'utf8');
  assert.ok(/x-real-ip/.test(guardSource) && /api\.github\.com\/user/.test(guardSource) && /kryptonite:day/.test(guardSource), 'server-side guards key by edge address or verified GitHub ID');
  const mediaApi = await readFile('api/media.ts', 'utf8');
  assert.ok(/isAllowedYouTubeUrl/.test(mediaApi) && /isAllowedStreamUrl/.test(mediaApi) && /redirect: "error"/.test(mediaApi) && /allowRequest\(req, res, "media"/.test(mediaApi), 'media proxy validates YouTube and stream hosts, blocks redirects, and rate-limits');
  assert.ok(agentConversationReply('Nothing') && extractAgentTarget('Nothing') === null,
    'casual “Nothing” is answered as conversation and never interpreted as a username');
  assert.equal(isAmbiguousBareUsername('Nothing'), false);
  assert.equal(isAmbiguousBareUsername('torvalds'), true,
    'an unknown bare word asks before spending a username lookup');
  assert.equal(isAmbiguousBareUsername('@torvalds'), false,
    'an explicit @handle may go directly to username lookup');
  assert.equal(extractAgentTarget('look up username: torvalds'), 'torvalds',
    'natural-language username commands extract their identifier');
  assert.equal(extractAgentTarget('Hey, could you please search for the username @northstar on GitHub?'), '@northstar',
    'polite conversational wrappers and platform qualifiers do not contaminate the extracted handle');
  assert.ok(agentConversationReply('THANK YOU SO MUCH!') && agentConversationReply('how are you today?'),
    'the local conversation matcher normalizes casing, punctuation, and common phrase variants');
  for (const [phrase, notEnglish] of [
    ['Hola', 'Hey!'], ['Nada', 'No problem'], ['Gracias', 'You’re welcome'],
    ['Kumusta', 'Hey!'], ['Wala muna', 'No problem'], ['Salamat', 'You’re welcome'],
    ['Bonjour', 'Hey!'], ['Rien', 'No problem'], ['Danke', 'You’re welcome'],
    ['こんにちは', 'Hey!'], ['何もない', 'No problem'],
  ]) {
    const answer = agentConversationReply(phrase);
    assert.ok(answer && !answer.startsWith(notEnglish), `${phrase} receives a response in its detected language`);
  }
  assert.equal(extractAgentTarget('busca usuario: chatgpt23'), 'chatgpt23', 'Spanish lookup phrasing extracts the target');
  assert.equal(extractAgentTarget('hanapin ang username: northstar'), 'northstar', 'Filipino lookup phrasing extracts the target');
  assert.equal(extractAgentTarget('cherche le nom d’utilisateur: northstar'), 'northstar', 'French lookup phrasing extracts the target');
  assert.equal(extractAgentTarget('Suche Benutzername: northstar'), 'northstar', 'German lookup phrasing extracts the target');
  assert.equal(extractAgentTarget('torvaldsを検索して'), 'torvalds', 'Japanese lookup phrasing extracts the target');
  assert.equal(isAmbiguousBareUsername('torvaldsを検索して'), false, 'Japanese explicit search phrasing bypasses bare-handle confirmation');
  assert.equal(isAgentConfirmation('sí'), 'yes');
  assert.equal(isAgentConfirmation('hindi'), 'no');
  assert.equal(isAgentConfirmation('はい'), 'yes');
  const usernamePlan = planModules('sample', 'username', DEFAULT_OPTS);
  assert.deepEqual(usernamePlan.map((module) => module.name), ['Kryptonite · Username'],
    'username lookups call Kryptonite only, with no platform probes, web pivots, or presence sweep');
  for (const [query, type] of [
    ['8.8.8.8', 'ip'], ['123456789012345678', 'discord'],
  ]) {
    assert.ok(!planModules(query, type, DEFAULT_OPTS).some((m) => /kryptonite/i.test(m.name)),
      `${type} lookup does not automatically call Kryptonite`);
  }
  const usernameOnly = planModules('sample', 'username', DEFAULT_OPTS, ['github', 'dorks']);
  assert.equal(usernameOnly.length, 0, 'username mode cannot enable non-Kryptonite modules through a source filter');
  const plannedEmailSources = planModules('a@b.co', 'email', DEFAULT_OPTS).map((m) => m.name);
  assert.ok(plannedEmailSources.some((name) => /kryptonite/i.test(name)), 'email Tracer includes Kryptonite');
  assert.ok(!plannedEmailSources.some((name) => /hibp|xposedornot/i.test(name)), 'email lookups do not query HIBP or XposedOrNot');
  assert.ok(KRYPTONITE_MODULES.some(({ id }) => id === 'email') && !KRYPTONITE_MODULES.some(({ id }) => id === 'discord'),
    'Discord public profiles remain separate from Kryptonite lookup modules');
  globalThis.fetch = originalFetch;
  delete globalThis.localStorage;
  assert.equal(planModules('sample', 'username', { ...DEFAULT_OPTS, live: false }).length, 0,
    'username source respects the live-check setting');
  let usernameRequest = '';
  globalThis.fetch = async (url) => {
    usernameRequest = String(url);
    return { ok: true, status: 200, json: async () => ({
      ok: true, module: 'username', found: true, count: 1,
      records: [{ source: 'Leak corpus', username: 'sample', email: 'sample@example.org' }],
      profile: { username: 'sample', display_name: 'Sample profile' },
    }) };
  };
  const usernameResult = await usernamePlan[0].run();
  assert.ok(usernameRequest.includes('module=username') && usernameRequest.includes('q=sample'),
    'username lookup makes a single request to the Kryptonite username module');
  assert.equal(usernameResult.title, 'Kryptonite · Username');
  assert.equal(usernameResult.source, 'Kryptonite');
  assert.equal(usernameResult.list.length, 0, 'username evidence avoids dumping raw JSON strings into the generic list renderer');
  const leakEvidence = usernameResult.kryptoniteEvidence.groups.find((group) => group.name === 'Leak corpus');
  assert.ok(leakEvidence?.records[0].fields.some((field) => field.label === 'Email' && field.value === 'sample@example.org'),
    'Kryptonite leak/corpus records are rendered as readable fields');
  assert.deepEqual(leakEvidence?.records[0].fields.map((field) => field.label).slice(0, 2), ['Username', 'Email'],
    'record fields are normalized, deduplicated, and sorted for scanning');
  assert.ok(usernameResult.kryptoniteEvidence.profiles.some((profile) => profile.fields.some((field) => field.value === 'Sample profile')),
    'Kryptonite profile objects are rendered as structured profile details');
  globalThis.fetch = originalFetch;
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
  globalThis.localStorage = { getItem: key => legacyBrowserSettings.get(key) ?? null, removeItem: key => legacyBrowserSettings.delete(key) };
  const { passwordPrefix, passwordCheck } = await import(breachFile.href);
  assert.equal(legacyBrowserSettings.has('seeing_eye_hibp_v1'), false, 'legacy browser-stored HIBP keys and proxy URLs are removed');
  assert.equal(passwordPrefix('password'), 'a6818b8188', 'only the 10-char SHA3-512 prefix is transmitted');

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

  // Email source wiring: Kryptonite remains enabled, legacy email breach checks are absent.
  const emailMods = planModules('a@b.co', 'email', DEFAULT_OPTS).map(m => m.name);
  assert.ok(emailMods.some(name => /kryptonite/i.test(name)));
  assert.ok(!emailMods.some(name => /hibp|xposedornot/i.test(name)));
  const noBreach = planModules('a@b.co', 'email', { ...DEFAULT_OPTS, breach: false }).map(m => m.name);
  assert.ok(!noBreach.some(name => /kryptonite|hibp|xposedornot/i.test(name)));

  // The module must never grow a credential/stealer-log surface. Code only —
  // the header comments explain the exclusion and would trip a raw grep.
  const codeOnly = (source) => source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '').toLowerCase();
  const breachModuleCode = codeOnly(await readFile('src/lib/breach.ts', 'utf8'));
  for (const forbidden of ['stealer', 'cookie', 'dehashed', 'password?q=', 'autofill', 'credentials: "include"'])
    assert.ok(!breachModuleCode.includes(forbidden), `breach module must not reference ${forbidden}`);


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
  /* ---------------- credential visibility ---------------- */
  {
    // Rows must not be silently dropped in render: the card has to know the
    // real size and say so. This is the "doesn't show all the credentials" bug.
    const view = await readFile('src/components/console/BreachView.tsx', 'utf8');
    const breachClient = await readFile('src/lib/breach.ts', 'utf8');
    assert.ok(!/proxy url|HIBP api key|Advanced source settings|SettingsPanel/.test(view), 'proxy/key configuration controls are absent');
    assert.ok(!/HIBPConfig|loadHIBPConfig|saveHIBPConfig|X-HIBP-Key|hibpBreachCheck|xonEmailCheck/i.test(breachClient), 'email breach-check client code is absent');
    assert.ok(/KRYPTONITE_MODULES\.map/.test(view), 'Tracer visibly offers every supported lookup mode');
    assert.ok(/function GraphDisclosure/.test(view) && /aria-expanded={open}/.test(view), 'lookup graphs are accessible and openable');
    assert.ok(/setResults\(\[kryptoniteCard\]\)/.test(view), 'email results are committed to visible result state instead of leaving the panel blank');
    assert.ok(/setResults\(\[failed\]\)/.test(view) && /EmailScanStatus seconds=\{emailElapsed\}/.test(view), 'email errors stay visible and pending checks show live status');
    const emailDashboard = await readFile('src/components/console/EmailExposureDashboard.tsx', 'utf8');
    assert.ok(/EmailExposureDashboard/.test(view) && /role="group"/.test(emailDashboard) && /aria-pressed=\{selectedNode\}/.test(emailDashboard), 'email results use an accessible, interactive source relationship graph');
    assert.ok(/animate-\[intelz-bar-grow/.test(emailDashboard) && /Filter returned fields/.test(emailDashboard), 'email source bars animate and graph records are searchable');
    const ui = await readFile('src/components/ui.tsx', 'utf8');
    const styles = await readFile('src/index.css', 'utf8');
    assert.ok(/intelz-panel/.test(ui) && /intelz-control/.test(ui) && /\.anim-card/.test(styles) && /prefers-reduced-motion/.test(styles), 'shared UI motion stays consistent and honors reduced-motion preferences');
    const landing = await readFile('src/components/Landing.tsx', 'utf8');
    assert.ok(/oath-inspired-home/.test(landing) && /oath-orbit/.test(landing) && /oath-search/.test(landing) && /requestSearch\(target\)/.test(landing), 'the landing page uses the compact starfield hero and functional quick-search layout');
    assert.ok(/Breach lookup/.test(landing) && /go\("breach"\)/.test(landing) && !/bg-emerald-300|animate-ping|shadow-\[0_0_12px/.test(landing), 'home links directly to breach lookup and has no glowing status indicators');
    assert.ok(/lookupUsage\.unlimited/.test(landing) && /reserveLookup\(\)/.test(await readFile('src/components/console/SearchView.tsx', 'utf8')), 'home advertises unlimited daily usage while lookup surfaces use the shared reservation hook');
    assert.ok(/Try a free redacted email lookup/.test(landing) && !/guestPreviewUsed/.test(landing) && /guestPreview/.test(landing) && /guest", "1"/.test(landing), 'home offers repeatable anonymous email previews with minimized results');
    assert.ok(landing.includes(String.raw`if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(target))`), 'landing preview validates email addresses with whitespace-aware regex escapes');
    assert.ok(/onSubmit=\{openSearch\}/.test(landing) && /void runGuestPreview\(\)/.test(landing) && /Email preview/.test(landing), 'submitting an email from the landing search keeps the visitor on the home page');
    assert.ok(/if \(!responseReceived\)/.test(landing) && !/GUEST_PREVIEW_STORAGE_KEY|intelz_guest_email_preview_v2|one-time preview/i.test(landing), 'preview failures remain retryable and no one-use marker remains');
    assert.ok(/<form className="flex flex-col gap-2 sm:flex-row" onSubmit=/.test(view) && /<Btn type="submit" kind="solid"/.test(view) && !/onClick=\{runEmail\}/.test(view), 'email exposure check is a real submit button and works on click or Enter');
    const dropdownStyles = await readFile('src/index.css', 'utf8');
    const graphParts = await readFile('src/components/console/ExposureGraphParts.tsx', 'utf8');
    assert.ok(/@keyframes intelz-dropdown-in/.test(dropdownStyles) && /prefers-reduced-motion: reduce/.test(dropdownStyles) && /intelz-dropdown-in/.test(view) && /intelz-dropdown-in/.test(graphParts), 'credential detail dropdowns animate down and honor reduced-motion preferences');
    assert.ok(!/Using Kryptonite|Querying Kryptonite|Searching Kryptonite|Kryptonite email query/i.test(view + landing), 'user-facing lookup UI avoids prohibited provider progress wording');
    const guestProxy = await readFile('api/kryptonite.ts', 'utf8');
    assert.ok(/new Set\(\[/.test(guestProxy) && /process\.env\.BREACH_ALLOWED_ORIGINS/.test(guestProxy) && /allowedOrigins\.has\(origin\)/.test(guestProxy), 'deployment origins extend rather than override the known app origins');
    const apiDiagnostics = await readFile('api/diag.ts', 'utf8');
    assert.ok(/kryptonitePreflight/.test(apiDiagnostics) && /module=password&q=diag/.test(apiDiagnostics) && /expectedOrigin: BROWSER_ORIGIN/.test(apiDiagnostics), 'API diagnostic checks Kryptonite route presence and the published origin CORS path without making a provider lookup');
    assert.ok(/const MIRROR = "https:\/\/osintape-api-fernandopoloklok-5962s-projects\.vercel\.app"/.test(apiDiagnostics) && /mirrorPreflight/.test(apiDiagnostics) && !/authspy\.vercel\.app/.test(apiDiagnostics), 'sign-in diagnostics probe the owned stable fallback instead of a third-party service');
    const deploymentSmoke = await readFile('scripts/check-api-deployment.mjs', 'utf8');
    assert.ok(!/removed legacy email breach endpoint/.test(deploymentSmoke), 'production smoke only checks supported API routes, not an intentionally removed endpoint');
    assert.ok(/kryptonite \/me readiness/.test(deploymentSmoke), 'production smoke verifies the quota-free upstream credential readiness endpoint');
    for (const module of ['email', 'username', 'name', 'footprint', 'telegram', 'social', 'ip']) {
      assert.ok(new RegExp(`${module} lookup gate`).test(deploymentSmoke), `production smoke validates the ${module} lookup route without calling the provider`);
    }
    for (const file of ['api/diag.ts', 'api/kryptonite.ts', 'api/media.ts', 'api/oauth.ts']) {
      const source = await readFile(file, 'utf8');
      assert.ok(/from "\.\/_security\.js"/.test(source), `${file} uses Node-ESM-resolvable shared API imports`);
    }
    assert.ok(/guestPreview \? 1/.test(guestProxy) && !/allowGuestPreview/.test(guestProxy), 'guest preview requests may repeat and each response stays minimized');
    assert.ok(/reserveLookup\(\)/.test(await readFile('src/components/console/Runner.tsx', 'utf8')) && /reserveLookup\(\)/.test(view), 'main search and breach requests pass through the unlimited reservation hook');
    assert.ok(!/Research modes|A grounded workflow|Find a research mode|intelz-capability-extra/.test(landing), 'removed home-page feature cards and module directory do not return');
    const searchHome = await readFile('src/components/console/SearchView.tsx', 'utf8');
    assert.ok(/function HomeScrollReveal/.test(searchHome) && /HOME_FEATURES\.map/.test(searchHome) && /intelz-home-feature/.test(searchHome) && /go\(view\)/.test(searchHome), 'signed-in Search home includes scroll-revealed, expandable feature links');
    const agentView = await readFile('src/components/console/IntelligenceViews.tsx', 'utf8');
    const agentOnly = agentView.slice(agentView.indexOf('export function AgentView()'), agentView.indexOf('export function MachineView()'));
    const agentLanguage = await readFile('src/lib/agent-language.ts', 'utf8');
    assert.ok(/reserveLookup\(\)/.test(agentOnly) && !/reserveAgentLookup\(\)/.test(agentOnly), 'Intel Agent draws from the same plan-wide daily quota as other lookup surfaces');
    assert.ok(/lookupUsage\.unlimited/.test(agentOnly), 'Intel Agent displays unlimited daily usage');
    const lookupQuotaSource = await readFile('src/lib/lookup-quota.ts', 'utf8');
    assert.ok(/DAILY_LOOKUP_LIMIT_ENABLED = false/.test(lookupQuotaSource) && /FREE_DAILY_LOOKUP_LIMIT = 10/.test(lookupQuotaSource) && /PRO_DAILY_LOOKUP_LIMIT = 60/.test(lookupQuotaSource) && /PRO_GITHUB_LOGINS/.test(lookupQuotaSource), 'daily app quotas are disabled while preserving existing plan definitions');
    const securitySource = await readFile('api/_security.ts', 'utf8');
    assert.ok(/DAILY_LOOKUP_LIMIT_ENABLED/.test(securitySource) && /X-RateLimit-Daily-Limit/.test(securitySource) && /consume\(key, dailyLimit, untilUtcReset\)/.test(securitySource), 'server advertises unlimited daily lookups while retaining the enabled-quota implementation');
    assert.ok(/extractAgentTarget\(lookupText\)/.test(agentView) && /runLookup\(targetQuery/.test(agentView) && /intelz-typing-dots/.test(agentView) && /aria-busy=\{running \|\| responding\}/.test(agentView), 'Intel Agent accepts natural lookup phrasing and exposes accessible progress grounded in actual source checks');
    assert.ok(/export function extractAgentTarget/.test(agentLanguage) && /export function agentConversationReply/.test(agentLanguage) && /Thinking…/.test(agentView) && /agentThinkingText\(/.test(agentView) && /agentLookupThinking\(/.test(agentView), 'conversational and lookup turns expose a longer, localized composing state');
    assert.ok(/isAmbiguousBareUsername\(query\)/.test(agentView) && /Search username/.test(agentView) && /No, just chatting/.test(agentView) && /nothing\|nothing else/.test(agentLanguage), 'a bare word is confirmed before lookup and “Nothing” is treated conversationally');
    assert.ok(/agentConversationReply\(query\)/.test(agentView) && /I don’t invent results/.test(agentLanguage), 'small-talk replies stay grounded and do not claim genuine AI reasoning');
    assert.ok(/Recent lookups/.test(searchHome) && /setReplay\(record\)/.test(searchHome), 'Search home can replay real recent lookups instead of relying only on promotional panels');
    assert.ok(/function ExpandableGraphRecord/.test(view) && /setSelectedSource/.test(view), 'Tracer graph source nodes open individual returned rows');
    assert.ok(/<ExpandableGraphRecord/.test(await readFile('src/components/console/EmailExposureDashboard.tsx', 'utf8')), 'selected email graph nodes reveal returned row details');
    assert.ok(/publicDiscordProfileLookup/.test(view) && /planModules\(id, "discord"/.test(view), 'Discord trace uses the existing public-profile module instead of Kryptonite leak search');
    assert.ok(/traceModuleLabel \|\| "Intel Agent"/.test(view) && /EmailExposureDashboard/.test(view) && /Password exposure lookup graph/.test(view), 'Intel Agent, email, and password results each expose a graph');
    assert.ok(/const GREETINGS = \[/.test(view) && /pick\(GREETINGS\)/.test(view), 'Tracer uses varied conversational greetings');
    assert.ok(/openCorpora\[key\] !== false/.test(view), 'all returned corpus rows are expanded by default');
    assert.ok(/const krypCreds = false/.test(view), 'the free preview cannot locally enable full credentials');
    assert.ok(/Breach lookup/.test(view) && /up to 3 source groups, 2 rows each/.test(view), 'the breach lookup tab advertises its minimal free result cap');
    assert.ok(/partially redacted/.test(view) && !/Show credential fields/.test(view), 'the UI describes permanent partial masking and has no full-credential toggle');
    assert.ok(!/g\.records\.slice\(0, 8\)/.test(view), 'UI does not add an unrelated silent row cap');
    assert.ok(/not included in this response/.test(view), 'a corpus larger than the returned sample is disclosed');

    const results = await readFile('src/components/console/Results.tsx', 'utf8');
    assert.ok(/renderRows\(r\.rows\)/.test(results), 'every returned module field is rendered without a collapsed details panel');
    assert.ok(/r\.list\.map\(/.test(results), 'every returned record is rendered in its section');
    assert.ok(!/r\.list\.slice\(0,\s*[36]\)/.test(results), 'result record lists are not capped to a preview');
    assert.ok(!/More details/.test(results), 'credential records do not require opening a details disclosure');
    assert.ok(/Discord evidence/.test(results), 'Discord results use a dedicated evidence-first card');
    assert.ok(/KryptoniteUsernameCard/.test(results) && /Profile details/.test(results) && /Leak & corpus records/.test(results), 'username results use readable profile and source-grouped record cards instead of raw JSON dumps');
    assert.ok(/group\.records\.map/.test(results) && /group\.count > group\.returned/.test(results), 'all returned source rows are rendered and unreturned counts are disclosed');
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
