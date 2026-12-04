import { readFileSync } from "node:fs";
import { JSDOM, VirtualConsole } from "jsdom";

const rawHtml = readFileSync("dist/index.html", "utf8");
let bundle = "";
const html = rawHtml.replace(/<script type="module"[^>]*>([\s\S]*?)<\/script>/g, (_, code) => { bundle += code + "\n"; return ""; });
const errors = [];
const vc = new VirtualConsole();
vc.on("jsdomError", (e) => {
  const msg = String(e?.message ?? e);
  if (msg.toLowerCase().includes("not implemented")) return; // canvas.getContext etc.
  errors.push("jsdomError: " + msg + (e?.detail ? " :: " + String(e.detail).slice(0, 300) : ""));
});
vc.on("error", (...a) => errors.push("console.error: " + a.map(String).join(" ").slice(0, 400)));

const dom = new JSDOM(html, {
  runScripts: "dangerously",
  pretendToBeVisual: true,
  url: "http://localhost/",
  virtualConsole: vc,
});
const { window } = dom;
const { document } = window;
// in-memory capture vault mock (real stores unreachable from sandbox) + fast-fail elsewhere
const vaultDB = {}; let vaultSeq = 1; let vaultDown = false;
function vresp(status, data){ return { ok: status < 400, status, json: async () => data, text: async () => JSON.stringify(data), headers: { get: () => null } }; }
window.fetch = (url, opts = {}) => {
  const u = String(url); const m = (opts.method || "GET").toUpperCase();
  if (u.startsWith("https://json.extendsclass.com/bin")) {
    if (m === "POST") {
      if (vaultDown) return Promise.reject(new Error("vault down"));
      const id = "bin" + (vaultSeq++); vaultDB[id] = JSON.parse(opts.body || "{}"); return Promise.resolve(vresp(200, { id }));
    }
    const id = u.split("/bin")[1].replace(/^\//, "");
    if (m === "PUT") { vaultDB[id] = JSON.parse(opts.body || "{}"); return Promise.resolve(vresp(200, {})); }
    return Promise.resolve(vresp(200, vaultDB[id] ?? { captures: [] }));
  }
  if (u.includes("japi.rest/discord/v1/user/") && u.endsWith("/connections")) {
    return Promise.resolve(vresp(200, { data: [
      { type: "github", name: "octocat", id: "1", verified: true },
      { type: "steam", name: "gabby", id: "76561197960287930", verified: true },
      { type: "spotify", name: "DJ", id: "abc123", verified: false },
      { type: "twitter", name: "jack", id: "2", verified: true },
      { type: "reddit", name: "spez", id: "3", verified: false },
    ] }));
  }
  return Promise.reject(new Error("offline smoke test"));
};
window.scrollTo = () => {};
window.HTMLElement.prototype.scrollTo = () => {};
try {
  window.eval(bundle);
} catch (e) {
  console.log("BUNDLE EVAL ERROR:", String(e).slice(0, 500));
  process.exit(1);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const text = () => document.body.textContent || "";
const has = (s) => text().includes(s);
const fail = (m) => { console.log("FAIL:", m); process.exitCode = 1; };
const ok = (m) => console.log("ok:", m);

function clickText(sel, label) {
  const els = [...document.querySelectorAll(sel)].filter((e) => (e.textContent || "").trim().includes(label));
  els.sort((a, b) => (a.textContent || "").length - (b.textContent || "").length);
  const el = els[0];
  if (!el) { fail(`cannot find ${sel} "${label}"`); return null; }
  el.dispatchEvent(new window.MouseEvent("click", { bubbles: true, cancelable: true }));
  return el;
}
const clickNav = (label) => clickText("aside .cursor-pointer, aside button", label);
const clickMain = (label) => clickText("main button", label);

await sleep(1200);

// ---- landing ----
has("auth.spy") ? ok("auth.spy wordmark") : fail("auth.spy wordmark missing");
if (has("proxy.dox")) { fail("proxy.dox brand remnants present"); } else { ok("old proxy.dox fully renamed"); }
if (has("proxy.rape")) fail("old proxy.rape brand remnants present"); else ok("old brand fully renamed");
if (has("fuck") || has("fed.gov") || has("extort")) fail("old brand remnants present"); else ok("old brands fully removed");
if (has("no forms")) fail("'no forms' copy present"); else ok("no-forms copy removed");
if (has("every research run saves") || has("Every research run then saves")) fail("persistence pitch present"); else ok("persistence pitch removed");
has("Investigate") ? ok("Investigate CTA present") : fail("Investigate CTA missing");
has("Connect GitHub") ? ok("landing github connect present") : fail("landing github connect missing");
has("Continue with Google") ? fail("google button should be parked until a client id ships") : ok("google button parked (github-only)");
if (has("passive intelligence")) fail("kicker still present"); else ok("kicker removed");
const rf = document.querySelector(".reaper-fallback");
rf && (rf.getAttribute("src")||"").startsWith("data:image") ? ok("soul-reaper texture wired (fallback path)") : fail("reaper fallback img missing");
document.querySelector(".rounded-2xl.border ul") ? fail("rules frame still present") : ok("rules frame removed");
has("Federal Grade OSINT") ? ok("federal grade tagline") : fail("federal grade tagline missing");
if (has("rules of engagement") || has("malicious")) fail("rules still present"); else ok("rules removed");
if (has("60+ sources") || has("20+ modules")) fail("stat line still present"); else ok("stat line removed");
if (has("UTC") || has("v2.1")) fail("clock/version still present"); else ok("clock/version removed");
if (has("public signals only")) fail("old tagline still present");
if (has("zero-contact enforced") || has("nothing leaves this tab")) fail("landing footer strip still present");
if (has("How it works") || has("how it works")) fail("forbidden 'how it works' copy present");
document.querySelector(".ticker-track") ? fail("rolling ticker still present") : ok("no rolling ticker");
document.querySelector(".scanlines") ? fail("scanlines still present") : ok("no scanline overlay");

// ---- enter console: signed-out visitors hit the gate first ----
clickText("button", "Investigate");
await sleep(1400);
has("sign-in required") ? ok("signed-out console gate present") : fail("console gate missing");
has("Connect GitHub") ? ok("gate offers Connect GitHub") : fail("gate connect button missing");
window.localStorage.setItem("proxy_gate_bypass", "1");
window.dispatchEvent(new window.Event("authspy-bypass"));
await sleep(500);
has("What would you like to investigate?") ? ok("console search hero") : fail("console hero missing");
has("Waiting for activity") ? fail("activity rail still present") : ok("activity rail removed");
document.querySelector('button[title="Activity feed"]') ? fail("rail toggle still present") : ok("rail toggle removed");
if (has("New changelog released") || has("New update")) fail("update UI still present"); else ok("update UI removed");
if (has("Join Discord")) fail("Join Discord still present"); else ok("Join Discord removed");
has("Intelligence") && has("Platforms") && has("Tools") ? ok("sidebar sections") : fail("sidebar sections missing");
if (has("every module armed") || has("no quotas") || has("no logs")) fail("access strip remnants present"); else ok("access strips removed");
if (has("Upgrade to Pro") || has("Free tier") || has("credits")) fail("plan/credit remnants present");

// ---- notifications popover ----
const bell = document.querySelector("button[title='Notifications']");
if (bell) {
  bell.dispatchEvent(new window.MouseEvent("click", { bubbles: true }));
  await sleep(200);
  has("Notifications") ? ok("notifications popover") : fail("notifications popover missing");
  document.body.dispatchEvent(new window.MouseEvent("mousedown", { bubbles: true }));
  await sleep(150);
} else fail("bell button missing");

// ---- navigate views ----
const views = [
  ["Agent", "chained pipeline"],
  ["Machine", "fingerprint artifacts"],
  ["Monitor", "passive watchlist"],
  ["Deep Search", "weaponized dork sets"],
  ["Email", "anatomy"],
  ["Domain", "rdap registry"],
  ["Discord", "every connected account"],
  ["Roblox", "public relay"],
  ["TikTok", "handle heuristics"],
  ["GitHub", "profile, timestamps"],
  ["Reddit", "karma split"],
  ["Geolocation", "dark ortho view"],
  ["Person Search", "handle permutations"],
  ["Double Counter", "same-operator probability"],
  ["Grabify", "link intelligence"],
  ["Metadata", "privacy checker"],
  ["Converter", "image converter"],
  ["YouTube", "mp4 / mp3"],
  ["Crypto", "chain detection"],
  ["Network", "subnet math"],
  ["History", "reports"],
];
for (const [label, marker] of views) {
  clickNav(label);
  await sleep(180);
  if (has(marker)) ok(`view ${label}`);
  else fail(`view ${label} — marker "${marker}" not found`);
}

// ---- machine hash tab ----
clickNav("Machine");
await sleep(150);
clickMain("Hash ID");
await sleep(150);
has("MD5") ? ok("hash id candidates") : fail("hash id candidates missing");

// ---- network tabs + subnet interaction ----
clickNav("Network");
await sleep(150);
clickMain("Ports");
await sleep(150);
has("lateral movement") ? ok("ports table") : fail("ports table missing");
clickMain("Subnet");
await sleep(150);
has("192.168.1.0") ? ok("subnet computes network") : fail("subnet math wrong");
has("255.255.255.0") ? ok("subnet mask") : fail("subnet mask wrong");

// ---- double counter live ----
clickNav("Double Counter");
await sleep(150);
has("SAME OPERATOR") || has("POSSIBLE ALT") ? ok("double counter verdict") : fail("double counter verdict missing");

// ---- deep search dorks build on type ----
clickNav("Deep Search");
await sleep(150);
const dsInput = document.querySelector("main input");
if (dsInput) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
  setter.call(dsInput, "ghost04");
  dsInput.dispatchEvent(new window.Event("input", { bubbles: true }));
  await sleep(200);
  has("filetype:pdf") ? ok("dorks generate live") : fail("dorks did not generate");
} else fail("deep search input missing");

// ---- offline discord snowflake (no network needed) ----
clickNav("Discord");
await sleep(150);
const dcInput = document.querySelector("main input");
if (dcInput) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
  setter.call(dcInput, "175928847299117063");
  dcInput.dispatchEvent(new window.Event("input", { bubbles: true }));
  await sleep(100);
  dcInput.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  await sleep(500);
  has("created (UTC)") ? ok("snowflake decodes offline") : fail("snowflake decode missing");
  has("2016-04-30") ? ok("snowflake date correct") : fail("snowflake date wrong: expected 2016-04-30");
  has("Discord profile") ? ok("discord profile module wired") : fail("discord profile module missing");
  has("Connected accounts") ? ok("connected accounts module wired") : fail("connected accounts missing");
  has("5 linked accounts") ? ok("all connected accounts enumerated") : fail("connected accounts count missing");
  (has("GitHub") && has("Steam") && has("Spotify")) ? ok("connected platforms rendered with pivots") : fail("connected platforms missing");
  if (has("Server sightings") || has("Server trace") || has("Live presence") || has("Server tag")) fail("vibecoded server filler still present"); else ok("server filler removed");
  if (has("japi") || has("roproxy")) fail("api names leaked into results"); else ok("no api names in results");

  // ---- invalid discord id: inline validation blocks the run ----
  const setter2 = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
  setter2.call(dcInput, "0");
  dcInput.dispatchEvent(new window.Event("input", { bubbles: true }));
  await sleep(150);
  has("not a valid Discord ID") ? ok("invalid id inline hint shown") : fail("invalid id inline hint missing");
  dcInput.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  await sleep(400);
  has("not a valid Discord snowflake") ? fail("invalid id run was not blocked") : ok("invalid id run blocked");
  has("created (UTC)") ? ok("previous valid results kept after blocked run") : fail("results lost after blocked run");

  // ---- mention paste resolves to the same id ----
  setter2.call(dcInput, "<@175928847299117063>");
  dcInput.dispatchEvent(new window.Event("input", { bubbles: true }));
  await sleep(150);
  has("not a valid Discord ID") ? fail("mention treated as invalid") : ok("mention accepted as valid id");
} else fail("discord input missing");

// ---- history replay ----
clickNav("History");
await sleep(200);
has("torvalds") ? ok("history seeded record") : fail("history seeded record missing");
has("Sign in to sync") ? ok("cloud sign-in card renders") : fail("sign-in card missing");
has("local only") ? ok("topbar sync chip renders") : fail("topbar sync chip missing");
clickText("main button", "torvalds");
await sleep(300);
has("GitHub") && has("Presence sweep") ? ok("history replay renders results") : fail("history replay broken");

// ---- full search run (offline degradation) ----
clickNav("Search");
await sleep(200);
const sInput = document.querySelector("main input");
if (sInput) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
  setter.call(sInput, "ghost04");
  sInput.dispatchEvent(new window.Event("input", { bubbles: true }));
  await sleep(100);
  sInput.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  await sleep(1200);
  has("Presence sweep") ? ok("search sweep module ran") : fail("search sweep missing");
  document.querySelector("[data-portrait]") ? ok("search portrait slot rendered") : fail("search portrait missing");
  has("Search pivots") ? ok("search dork module ran") : fail("search dorks missing");
  has("GitLab") ? ok("gitlab module wired") : fail("gitlab module missing");
  has("Keybase") ? ok("keybase module wired") : fail("keybase module missing");
  has("Minecraft") ? ok("minecraft module wired") : fail("minecraft module missing");
  has("Steam") ? ok("steam module wired") : fail("steam module missing");
} else fail("search input missing");

// ---- email pipeline (offline degradation incl. breach corpus) ----
clickNav("Email");
await sleep(200);
const emInput = document.querySelector("main input");
if (emInput) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
  setter.call(emInput, "ghost@example.com");
  emInput.dispatchEvent(new window.Event("input", { bubbles: true }));
  await sleep(80);
  emInput.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  await sleep(1500);
  has("Address anatomy") ? ok("email anatomy module") : fail("email anatomy missing");
  has("Breach corpus") ? ok("breach corpus module wired") : fail("breach corpus missing");
} else fail("email input missing");

// ---- domain pipeline: certificate ledger ----
clickNav("Domain");
await sleep(200);
const domInput = document.querySelector("main input");
if (domInput) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
  setter.call(domInput, "github.com"); domInput.dispatchEvent(new window.Event("input", { bubbles: true }));
  await sleep(80);
  domInput.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  await sleep(1500);
  has("Certificate ledger") ? ok("certificate ledger module wired") : fail("certificate ledger missing");
  has("Registration") ? ok("registration module wired") : fail("registration missing");
} else fail("domain input missing");

// ---- grabify: ethical gate -> arm vault -> decoy batch -> capture into results ----
clickNav("Grabify");
await sleep(200);
has("Ethical use only") ? ok("grabify ethical gate present") : fail("ethical gate missing");
const armBtn = [...document.querySelectorAll("main button")].find(b => /Create link/.test(b.textContent || ""));
armBtn && armBtn.disabled ? ok("ethical gate blocks arming") : fail("ethical gate not enforced");
const consentBox = document.querySelector("main input[type=checkbox]");
if (consentBox) { consentBox.click(); await sleep(120); }
clickMain("Create link");
await sleep(600);
has("armed") ? ok("capture vault armed") : fail("vault not armed");
clickMain("Batch of 5");
await sleep(250);
has("decoy links · ") ? ok("decoy batch generated") : fail("decoy batch missing");
const decoy = [...document.querySelectorAll("main span")].some(s => /picture\.net|imgshare|photocloud|free-gifts|snapdrop|fileshare|giftbox|imgbox|viewphoto|sharepic|dropfiles|picviewer|claimreward|mediahost|instasnap/.test(s.textContent || ""));
decoy ? ok("decoy cover domains present") : fail("no decoy cover domains");
const mainTxt = document.querySelector("main")?.textContent || "";
mainTxt.includes("#v=") ? ok("links use obfuscated #v fragment") : fail("link fragment still obvious");
mainTxt.includes("#grab=") ? fail("legacy #grab= fragment still generated") : ok("no legacy #grab= in new links");
const maskedBtn = [...document.querySelectorAll("main button")].find(b => /Masked/.test(b.textContent || ""));
maskedBtn ? ok("masked-link action present") : fail("masked action missing");
clickMain("Test on myself");
await sleep(1000);
has("results · 1") ? ok("click capture landed in live results") : fail("capture not in results");

// ---- grabify local mode: vault unreachable → campaign still arms + generates ----
vaultDown = true;
clickMain("Disarm");
await sleep(200);
clickMain("Create link");
await sleep(800);
has("local mode") ? ok("vault-down falls back to local mode") : fail("local mode note missing");
[...document.querySelectorAll("main button")].some(b => /Connect vault/.test(b.textContent || "")) ? ok("vault retry offered in local mode") : fail("connect vault button missing");
clickMain("Batch of 5");
await sleep(250);
has("decoy links · ") ? ok("local mode generates links") : fail("local mode link generation blocked");
clickMain("Test on myself");
await sleep(1000);
has("results · 2") ? ok("local mode captures land in results") : fail("local mode capture missing");

// ---- tiktok relay fallback ----
clickNav("TikTok");
await sleep(200);
const ttInput = document.querySelector("main input");
if (ttInput) {
  const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set;
  setter.call(ttInput, "khaby.lame");
  ttInput.dispatchEvent(new window.Event("input", { bubbles: true }));
  await sleep(80);
  ttInput.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  await sleep(1400);
  has("Handle signal") || has("tikwm relay") ? ok("tiktok probe completes") : fail("tiktok probe broken");
} else fail("tiktok input missing");

// ---- history got the new runs ----
clickNav("History");
await sleep(250);
has("ghost04") ? ok("search run recorded in history") : fail("search run not recorded");

// ---- everything persists to localStorage ----
const persisted = window.localStorage.getItem("proxy_v1") || "";
persisted.includes("ghost04") ? ok("history persisted to localStorage") : fail("history not saved to localStorage");
persisted.includes("torvalds") ? ok("seeded history survived persistence") : fail("seeded history lost on save");
try {
  const parsed = JSON.parse(persisted);
  Array.isArray(parsed.notifs) && parsed.notifs.length ? ok("notifications persisted") : fail("notifications not persisted");
  Array.isArray(parsed.watchlist) && parsed.watchlist.length ? ok("watchlist persisted") : fail("watchlist not persisted");
} catch { fail("persisted state is not valid JSON"); }

// ---- settings & profile removed ----
if (has("Settings")) fail("settings nav still present"); else ok("settings removed");
if (document.querySelector("aside svg.fill-ink-200")) fail("profile identicon still present"); else ok("profile removed");

// ---- capture interstitial (tracking link opened) ----
window.location.hash = "#grab=" + btoa(JSON.stringify({ d: "", w: "", l: "smoke" })).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
window.dispatchEvent(new window.Event("hashchange"));
await sleep(900);
has("Capture dossier") ? ok("capture interstitial renders") : fail("capture interstitial missing");

// ---- errors summary ----
if (errors.length) {
  console.log("\nRUNTIME ERRORS (" + errors.length + "):");
  errors.slice(0, 10).forEach((e) => console.log("  " + e));
  process.exitCode = 1;
} else {
  console.log("\nNo runtime errors captured.");
}
console.log(process.exitCode ? "SMOKE: FAIL" : "SMOKE: PASS");
window.close();