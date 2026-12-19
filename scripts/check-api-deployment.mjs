#!/usr/bin/env node
import { writeFileSync } from "node:fs";
/**
 * check-api-deployment.mjs — verifies the live API deployment is complete.
 *
 * Why this exists: a Vercel deployment replaces the previous one wholesale. A
 * deploy that ships only some of the api/*.ts files silently removes the
 * others, and the frontend then reports a generic network/CORS failure because
 * a 404 HTML page carries no CORS headers. That exact mistake was made twice
 * during development, so it is now a checked invariant rather than a habit.
 *
 * Checks, per endpoint: the route exists, answers with JSON, and carries the
 * CORS header the browser needs.
 *
 *   node scripts/check-api-deployment.mjs [base]
 *
 * Exit code 0 = every endpoint present and healthy; 1 = something is missing.
 * No network access is required from the caller's perspective (it is a plain
 * fetch); this script never sends credentials.
 */

const BASE = process.argv[2] || "https://osintape-api.vercel.app";
const ORIGIN = "https://fernandopoloklok-ship-it.github.io";

/** Each probe must return JSON and the CORS header for the browser origin. */
const PROBES = [
  { name: "bare function health", path: "/api/health", method: "GET", expect: [200] },
  { name: "oauth readiness", path: "/api/oauth", method: "GET", expect: [200] },
  { name: "oauth preflight", path: "/api/oauth", method: "OPTIONS", expect: [200, 204] },
  { name: "license preflight", path: "/api/license", method: "OPTIONS", expect: [200, 204] },
  { name: "license key sign-in gate", path: "/api/license", method: "POST", body: { action: "login", key: "invalid-smoke-key" }, expect: [401] },
  { name: "license session verification gate", path: "/api/license", method: "POST", body: { action: "verify" }, expect: [401] },
  // Analysis tab: licence-gated before anything else, so an unauthenticated
  // POST must answer 401 (never 404 = route missing, never 501 = key check).
  { name: "ai analysis licence gate", path: "/api/ai", method: "POST", body: {}, expect: [401] },
  // Kryptonite documents /me as a key/readiness probe.
  { name: "kryptonite /me readiness", path: "/api/kryptonite?module=me", method: "GET", expect: [200] },
  // Intentionally malformed targets exercise each supported module's request
  // path and validation without spending an upstream lookup.
  { name: "email lookup gate", path: "/api/kryptonite?module=email&q=invalid", method: "GET", expect: [400] },
  { name: "username lookup gate", path: "/api/kryptonite?module=username&q=x", method: "GET", expect: [400] },
  { name: "name lookup gate", path: "/api/kryptonite?module=name&q=x", method: "GET", expect: [400] },
  { name: "footprint lookup gate", path: "/api/kryptonite?module=footprint&q=x", method: "GET", expect: [400] },
  { name: "telegram lookup gate", path: "/api/kryptonite?module=telegram&q=x", method: "GET", expect: [400] },
  { name: "social lookup gate", path: "/api/kryptonite?module=social&q=x", method: "GET", expect: [400] },
  { name: "ip lookup gate", path: "/api/kryptonite?module=ip&q=x", method: "GET", expect: [400] },
  { name: "phone lookup gate", path: "/api/kryptonite?module=phone&q=invalid", method: "GET", expect: [400] },
  { name: "discord lookup gate", path: "/api/kryptonite?module=discord&q=invalid", method: "GET", expect: [400] },
  { name: "roblox lookup gate", path: "/api/kryptonite?module=roblox&q=x", method: "GET", expect: [400] },
  { name: "domain lookup gate", path: "/api/kryptonite?module=domain&q=invalid", method: "GET", expect: [400] },
  { name: "diagnostics", path: "/api/diag?format=json", method: "GET", expect: [200] },
];

let failed = 0;
const compactFailures = [];

for (const probe of PROBES) {
  const url = `${BASE}${probe.path}`;
  try {
    const res = await fetch(url, {
      method: probe.method,
      headers: { Origin: ORIGIN, ...(probe.body ? { "Content-Type": "application/json" } : {}) },
      ...(probe.body ? { body: JSON.stringify(probe.body) } : {}),
      signal: AbortSignal.timeout(20000),
    });
    const ctype = res.headers.get("content-type") || "";
    const acao = res.headers.get("access-control-allow-origin");
    const statusOk = probe.expect.includes(res.status);
    const body = await res.text().catch(() => "");

    const problems = [];
    if (!statusOk) problems.push(`status ${res.status} (expected ${probe.expect.join(" or ")})`);
    if (!ctype.includes("json") && res.status !== 204) problems.push(`content-type "${ctype}" is not JSON — route may be missing`);
    if (!acao && res.status !== 500) problems.push("no Access-Control-Allow-Origin — the browser will block this call");

    if (problems.length) {
      failed++;
      const requestId = res.headers.get("x-vercel-id");
      const errorCode = res.headers.get("x-vercel-error");
      const preview = body.replace(/\s+/g, " ").slice(0, 500);
      compactFailures.push(
        `${probe.name}: HTTP ${res.status}; type=${ctype || "none"}; CORS=${acao || "none"}; ` +
        `Vercel=${errorCode || "none"}; id=${requestId || "none"}; body=${preview.slice(0, 120)}`,
      );
      console.error(`FAIL  ${probe.name.padEnd(20)} ${problems.join("; ")}`);
      if (errorCode || requestId) console.error(`      Vercel error=${errorCode || "none"} request=${requestId || "none"}`);
      if (preview) console.error(`      body: ${preview}`);
    } else {
      console.log(`ok    ${probe.name.padEnd(20)} ${res.status} ${acao || ""}`.trimEnd());
    }
  } catch (e) {
    failed++;
    const reason = e instanceof Error ? e.message : String(e);
    compactFailures.push(`${probe.name}: unreachable: ${reason}`);
    console.error(`FAIL  ${probe.name.padEnd(20)} unreachable: ${reason}`);
  }
}

if (process.env.API_SMOKE_SUMMARY_FILE) {
  const summary = compactFailures[0] || `All ${PROBES.length} endpoint checks passed on ${BASE}.`;
  writeFileSync(process.env.API_SMOKE_SUMMARY_FILE, summary.slice(0, 500), { mode: 0o600 });
}

if (failed) {
  console.error(`\n${failed} endpoint check(s) failed on ${BASE}.`);
  console.error("A deployment replaces all previous functions: ship every api/*.ts file together.");
  process.exit(1);
}
console.log(`\nAll ${PROBES.length} endpoint checks passed on ${BASE}.`);
