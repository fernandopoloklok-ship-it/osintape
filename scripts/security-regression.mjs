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
  const good = await request(origin, valid);
  assert.equal(good.code, 200);
  assert.equal(good.headers['Cache-Control'], 'no-store');
  assert.equal(good.headers['Access-Control-Allow-Origin'], origin);
  const consoleSource = await readFile('src/components/console/Console.tsx', 'utf8');
  assert.ok(!consoleSource.includes('proxy_gate_bypass'));
  assert.ok(!consoleSource.includes('seeing-bypass'));
  const { planModules, DEFAULT_OPTS } = await load('src/lib/engine.ts');
  const mods = planModules('sample', 'username', DEFAULT_OPTS, ['codeberg', 'stackoverflow']);
  assert.equal(mods.length, 2);
  globalThis.fetch = async (url) => ({ ok: true, json: async () => url.includes('codeberg') ? { login: 'sample', full_name: 'Sample' } : { items: [{ display_name: 'sample', user_id: 1, reputation: 12 }, { display_name: 'other', user_id: 2 }] } });
  for (const mod of mods) { const r = await mod.run(); assert.equal(r.status, 'ok'); assert.ok(r.note.includes('not')); }
  globalThis.fetch = async () => ({ ok: false, status: 429 });
  await assert.rejects(mods[1].run(), /429/);
  assert.equal(planModules('sample', 'username', { ...DEFAULT_OPTS, live: false }, ['codeberg', 'stackoverflow']).length, 0);
  console.log('Security and public-source regression checks passed (mocked provider responses).');
} finally {
  globalThis.fetch = originalFetch;
  await Promise.all(temp.map(file => unlink(file)));
}
