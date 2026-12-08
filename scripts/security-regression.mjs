import assert from 'node:assert/strict';
import { readFile, writeFile, unlink } from 'node:fs/promises';
import ts from 'typescript';
const temp = [];
async function load(path) {
  const file = new URL(`../.security-test-${temp.length}.mjs`, import.meta.url);
  temp.push(file);
  await writeFile(file, ts.transpileModule(await readFile(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText);
  return import(file.href);
}
const originalFetch = globalThis.fetch;
try {
  const { exchangeGitHubCode } = await load('src/lib/oauth-exchange.ts');
  const payload = { code: 'code', redirect_uri: 'https://example.org/', client_id: 'id', client_secret: 'secret' };
  let exchanges = 0;
  globalThis.fetch = async (_url, options) => {
    exchanges++;
    assert.equal(options.redirect, 'error');
    return { ok: false, status: 403, headers: { get: () => 'application/json' }, json: async () => ({ error: 'origin not allowed' }) };
  };
  await assert.rejects(exchangeGitHubCode('https://example.org/api/oauth', payload), /origin/);
  assert.equal(exchanges, 1);
  globalThis.fetch = async () => { throw new Error('network'); };
  await assert.rejects(exchangeGitHubCode('https://example.org/api/oauth', payload), /CORS/);
  globalThis.fetch = async () => ({ ok: true, headers: { get: () => 'application/json' }, json: async () => ({ access_token: 'test-token' }) });
  assert.equal(await exchangeGitHubCode('https://example.org/api/oauth', payload), 'test-token');
  const { safeExternalUrl } = await load('src/lib/safe-url.ts');
  for (const bad of ['javascript:alert(1)', 'data:text/html,test', '//evil.example', 'https://user:pass@example.org', null]) assert.equal(safeExternalUrl(bad), undefined);
  assert.equal(safeExternalUrl('https://example.org/profile'), 'https://example.org/profile');
  const { default: oauth } = await load('api/oauth.ts');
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
  const deployedOrigin = 'https://authspy.vercel.app';
  assert.equal((await request(deployedOrigin, { ...valid, redirect_uri: `${deployedOrigin}/` })).code, 200);
  const good = await request(origin, valid);
  assert.equal(good.code, 200);
  assert.equal(good.headers['Cache-Control'], 'no-store');
  assert.equal(good.headers['Access-Control-Allow-Origin'], origin);
  const consoleSource = await readFile('src/components/console/Console.tsx', 'utf8');
  assert.ok(!consoleSource.includes('proxy_gate_bypass'));
  assert.ok(!consoleSource.includes('seeing-bypass'));
  const { planModules, DEFAULT_OPTS, extractConnections, relayedJson, discordBadgeLabels, isPublicLookupIPv4 } = await load('src/lib/engine.ts');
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
  console.log('Security and public-source regression checks passed (mocked provider responses).');
} finally {
  globalThis.fetch = originalFetch;
  await Promise.all(temp.map(file => unlink(file)));
}
