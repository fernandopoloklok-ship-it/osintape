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
  { name: "fivem lookup gate", path: "/api/kryptonite?module=fivem&q=!!!", method: "GET", expect: [400] },
  { name: "domain lookup gate", path: "/api/kryptonite?module=domain&q=invalid", method: "GET", expect: [400] },
  { name: "diagnostics", path: "/api/diag?format=json", method: "GET", expect: [200] },
];

/**
 * Informational probes: the provider's own keyless discovery surface. These
 * never fail the suite — they print what the vendor publishes (module
 * catalogue, docs) so a module-id mismatch like FiveM's "unknown module" is
 * diagnosable from a workflow log instead of a broken lookup in the app.
 */
const INFO_PROBES = [
  { name: "vendor modules list", url: "https://www.kryptonite.wtf/api/v1/modules" },
  { name: "vendor api root", url: "https://www.kryptonite.wtf/api/v1/" },
  { name: "vendor openapi", url: "https://www.kryptonite.wtf/api/v1/openapi.json" },
  { name: "vendor docs", url: "https://www.kryptonite.wtf/api/v1/docs" },
  { name: "vendor docs site", url: "https://www.kryptonite.wtf/docs", accept: "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8" },
  { name: "vendor swagger", url: "https://www.kryptonite.wtf/api/v1/swagger.json" },
  { name: "vendor me", url: "https://www.kryptonite.wtf/api/v1/me" },
];

let failed = 0;
const compactFailures = [];
/** Captured diagnostics published back as commit statuses (logs are not
 *  readable from every network; statuses ride the api.github.com surface). */
let meModules = null;
let meBodyPreview = null;
let vendorPreview = null;
let catalogueError = null;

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
      if (probe.path.includes("module=modules")) catalogueError = `HTTP ${res.status}; body=${preview.slice(0, 90)}`;
      console.error(`FAIL  ${probe.name.padEnd(20)} ${problems.join("; ")}`);
      if (errorCode || requestId) console.error(`      Vercel error=${errorCode || "none"} request=${requestId || "none"}`);
      if (preview) console.error(`      body: ${preview}`);
    } else {
      console.log(`ok    ${probe.name.padEnd(20)} ${res.status} ${acao || ""}`.trimEnd());
      // The /me readiness probe is where the provider's module catalogue (if
      // published) comes back — print it so workflow logs answer "what module
      // ids does the upstream actually accept?" directly.
      if ((probe.path.includes("module=me") || probe.path.includes("module=modules")) && body) {
        try {
          const parsed = JSON.parse(body);
          if (Array.isArray(parsed.modules) && parsed.modules.length) {
            meModules = parsed.modules.map(String);
            console.log(`      upstream modules: ${meModules.join(", ")}`);
          } else {
            meBodyPreview = body.replace(/\s+/g, " ").slice(0, 400);
            console.log(`      /me body: ${meBodyPreview}`);
          }
        } catch { meBodyPreview = body.replace(/\s+/g, " ").slice(0, 400); console.log(`      /me body: ${meBodyPreview}`); }
      }
    }
  } catch (e) {
    failed++;
    const reason = e instanceof Error ? e.message : String(e);
    compactFailures.push(`${probe.name}: unreachable: ${reason}`);
    console.error(`FAIL  ${probe.name.padEnd(20)} unreachable: ${reason}`);
  }
}

/* Keyless vendor discovery — informational only, never affects exit code. */
const vendorLines = [];
let vendorRootPreview = null;
let docsBody = "";
for (const probe of INFO_PROBES) {
  try {
    const res = await fetch(probe.url, { signal: AbortSignal.timeout(12000), headers: { Accept: probe.accept || "application/json" } });
    const body = await res.text().catch(() => "");
    const line = `${probe.name}: ${res.status} ${body.replace(/\s+/g, " ").slice(0, 300)}`;
    vendorLines.push(line);
    console.log(`info  ${probe.name.padEnd(20)} ${res.status} ${body.replace(/\s+/g, " ").slice(0, 400)}`);
    // The API root answers 200 keyless and is where a published module
    // catalogue would live — harvest any module-shaped list from it.
    if (probe.name === "vendor api root" && res.ok) {
      try {
        const j = JSON.parse(body);
        const pick = (arr) => arr
          .map((x) => typeof x === "string" ? x : x && typeof x === "object" ? String(x.id ?? x.name ?? x.path ?? x.module ?? "") : "")
          .filter((s) => /^[A-Za-z0-9 _./:-]{1,80}$/.test(s));
        for (const k of ["modules", "endpoints", "routes", "services", "tools", "available_modules"]) {
          if (Array.isArray(j?.[k]) && j[k].length >= 3) { const n = pick(j[k]); if (n.length >= 3) { meModules = n; break; } }
        }
        if (!meModules) {
          for (const v of Object.values(j ?? {})) {
            if (Array.isArray(v) && v.length >= 3 && v.length <= 100) {
              const n = pick(v);
              if (n.length >= 3 && n.length >= Math.ceil(v.length * 0.6)) { meModules = n; break; }
            }
          }
        }
        vendorRootPreview = JSON.stringify(j).replace(/\s+/g, " ").slice(0, 140);
      } catch { /* root is not JSON */ }
    }
    // The docs page the root advertises — endpoint ids live in its markup.
    if (probe.name === "vendor docs site" && res.ok) {
      docsBody = body;
      const ids = [...new Set([
        ...(body.match(/\/api\/v1\/([a-z][a-z0-9-]{1,30})/g) || []),
        ...(body.match(/["'`]\/([a-z][a-z0-9-]{1,30})["'`]/g) || []),
      ]
        .map((s) => (s.match(/([a-z][a-z0-9-]{1,30})["'`]?$/) || [])[1] || "")
        .filter((s) => s && !["api", "v1", "docs", "index", "static", "assets", "src", "href"].includes(s)))];
      if (ids.length >= 3) {
        meModules = ids;
        console.log(`      docs endpoint ids: ${ids.join(", ")}`);
      }
    }
  } catch (e) {
    vendorLines.push(`${probe.name}: unreachable: ${e instanceof Error ? e.message : String(e)}`);
    console.log(`info  ${probe.name.padEnd(20)} unreachable: ${e instanceof Error ? e.message : String(e)}`);
  }
}
vendorPreview = (meModules ? `module ids: ${meModules.slice(0, 14).join(", ")}`
  : vendorRootPreview ? `root body: ${vendorRootPreview}`
  : vendorLines.join(" | ")).slice(0, 140);

if (process.env.API_SMOKE_SUMMARY_FILE) {
  const fivemish = meModules ? meModules.find((m) => /five|cfx|gta|roleplay|altv|ragemp|redm|citizen|rockstar/i.test(m)) : undefined;
  const summary = compactFailures[0]
    || (meModules
      ? `upstream modules: ${meModules.join(", ")} — FiveM id: ${fivemish || "ABSENT"}`
      : null)
    || (meBodyPreview ? `me body: ${meBodyPreview}` : null)
    || `All ${PROBES.length} endpoint checks passed on ${BASE}.`;
  writeFileSync(process.env.API_SMOKE_SUMMARY_FILE, summary.slice(0, 500), { mode: 0o600 });

  // Side-channel files the workflow publishes as commit statuses.
  const write = (path, text) => {
    if (path && text) writeFileSync(path, text.slice(0, 140), { mode: 0o600 });
  };
  if (process.env.API_SMOKE_MODULES_FILE) {
    write(process.env.API_SMOKE_MODULES_FILE,
      meModules ? `ids(${meModules.length}): ${meModules.slice(0, 11).join(", ")}`
        : catalogueError ? `catalogue probe failed: ${catalogueError}`
        : meBodyPreview ? `no modules list in /me — body: ${meBodyPreview}` : "/me gave no module data");
  }
  if (process.env.API_SMOKE_MODULES_EXTRA_FILE && meModules && meModules.length > 11) {
    write(process.env.API_SMOKE_MODULES_EXTRA_FILE, meModules.slice(11, 27).join(", "));
  }
  if (process.env.API_SMOKE_FIVEM_FILE) {
    const fivemish = meModules ? meModules.find((m) => /five|cfx|gta|roleplay|altv|ragemp|redm|citizen|rockstar/i.test(m)) : undefined;
    let fivemText;
    if (fivemish) fivemText = `upstream FiveM module: ${fivemish}`;
    else if (docsBody) {
      const flat = docsBody.replace(/\s+/g, " ");
      const snips = (flat.match(/.{0,55}(?:fivem|cfx|gta|roleplay|altv|ragemp|redm).{0,55}/gi) || []).slice(0, 2).join(" … ");
      fivemText = snips ? `docs FiveM context: ${snips}` : `no five/cfx/gta name in ${meModules ? meModules.length : 0} ids`;
    } else fivemText = meModules ? "no five/cfx/gta name in upstream list" : "no module list published by /me";
    write(process.env.API_SMOKE_FIVEM_FILE, fivemText);
  }
  if (process.env.API_SMOKE_VENDOR_FILE) {
    write(process.env.API_SMOKE_VENDOR_FILE, vendorPreview || "vendor discovery gave nothing");
  }
}

if (failed) {
  console.error(`\n${failed} endpoint check(s) failed on ${BASE}.`);
  console.error("A deployment replaces all previous functions: ship every api/*.ts file together.");
  process.exit(1);
}
console.log(`\nAll ${PROBES.length} endpoint checks passed on ${BASE}.`);
