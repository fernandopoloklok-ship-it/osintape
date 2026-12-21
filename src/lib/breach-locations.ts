import type { IntelZLookupResult } from "./kryptonite";

/**
 * Location extraction for the breach map: the places ArchiveHunt returned inside
 * breach records and profile objects (location strings, country fields —
 * spelled as names, ISO-2 codes or ISO-3 codes — coordinate pairs, and raw
 * latitude/longitude numbers, including nested profile/geo objects) resolved
 * offline against bundled centroids. Country-level markers land on
 * centroids; records that carry coordinates are plotted exactly.
 */

export type BreachMarker = {
  key: string;
  lat: number;
  lng: number;
  count: number;
  label: string;
};

/** ISO-2 code → [lat, lng] centroid, also keyed by lowercase country name. */
const PLACES: Record<string, [number, number]> = {
  // Americas
  us: [39.8, -98.6], "united states": [39.8, -98.6], "united states of america": [39.8, -98.6], usa: [39.8, -98.6],
  ca: [56.1, -106.3], canada: [56.1, -106.3],
  mx: [23.6, -102.5], mexico: [23.6, -102.5],
  br: [-14.2, -51.9], brazil: [-14.2, -51.9], brasil: [-14.2, -51.9],
  ar: [-38.4, -63.6], argentina: [-38.4, -63.6],
  cl: [-35.7, -71.5], chile: [-35.7, -71.5],
  co: [4.6, -74.3], colombia: [4.6, -74.3],
  pe: [-9.2, -75.0], peru: [-9.2, -75.0],
  ve: [6.4, -66.6], venezuela: [6.4, -66.6],
  ec: [-1.8, -78.2], ecuador: [-1.8, -78.2],
  uy: [-32.5, -55.8], uruguay: [-32.5, -55.8],
  py: [-23.4, -58.4], paraguay: [-23.4, -58.4],
  bo: [-16.3, -63.6], bolivia: [-16.3, -63.6],
  gy: [4.9, -58.9], guyana: [4.9, -58.9],
  sr: [3.9, -56.0], suriname: [3.9, -56.0],
  gt: [15.8, -90.2], guatemala: [15.8, -90.2],
  hn: [15.2, -86.2], honduras: [15.2, -86.2],
  ni: [12.9, -85.2], nicaragua: [12.9, -85.2],
  cr: [9.7, -83.8], "costa rica": [9.7, -83.8],
  pa: [8.5, -80.8], panama: [8.5, -80.8],
  cu: [21.5, -77.8], cuba: [21.5, -77.8],
  do: [18.7, -70.2], "dominican republic": [18.7, -70.2],
  ht: [19.0, -72.3], haiti: [19.0, -72.3],
  jm: [18.1, -77.3], jamaica: [18.1, -77.3],
  tt: [10.7, -61.2], "trinidad and tobago": [10.7, -61.2],
  bb: [13.4, -59.6], barbados: [13.4, -59.6],
  bs: [25.0, -77.4], bahamas: [25.0, -77.4],
  pr: [18.2, -66.5], "puerto rico": [18.2, -66.5],
  vi: [18.3, -64.9], "us virgin islands": [18.3, -64.9], "u.s. virgin islands": [18.3, -64.9], "virgin islands": [18.3, -64.9],
  gu: [13.4, 144.8], guam: [13.4, 144.8],
  as: [-14.3, -170.7], "american samoa": [-14.3, -170.7],
  // Europe
  is: [64.9, -19.0], iceland: [64.9, -19.0],
  gb: [55.4, -3.4], "united kingdom": [55.4, -3.4], uk: [55.4, -3.4], england: [55.4, -3.4], britain: [55.4, -3.4],
  scotland: [56.5, -4.2], wales: [52.0, -3.7],
  ie: [53.4, -8.2], ireland: [53.4, -8.2],
  fr: [46.2, 2.2], france: [46.2, 2.2],
  de: [51.2, 10.4], germany: [51.2, 10.4], deutschland: [51.2, 10.4],
  es: [40.5, -3.7], spain: [40.5, -3.7], españa: [40.5, -3.7],
  pt: [39.4, -8.2], portugal: [39.4, -8.2],
  it: [41.9, 12.6], italy: [41.9, 12.6], italia: [41.9, 12.6],
  nl: [52.1, 5.3], netherlands: [52.1, 5.3], holland: [52.1, 5.3],
  be: [50.5, 4.5], belgium: [50.5, 4.5],
  lu: [49.8, 6.1], luxembourg: [49.8, 6.1],
  ch: [46.8, 8.2], switzerland: [46.8, 8.2], schweiz: [46.8, 8.2], suisse: [46.8, 8.2],
  at: [47.6, 14.6], austria: [47.6, 14.6],
  se: [60.1, 18.6], sweden: [60.1, 18.6],
  no: [60.5, 8.5], norway: [60.5, 8.5],
  fi: [61.9, 25.7], finland: [61.9, 25.7],
  dk: [56.3, 9.5], denmark: [56.3, 9.5],
  pl: [51.9, 19.1], poland: [51.9, 19.1],
  cz: [49.8, 15.5], czechia: [49.8, 15.5], "czech republic": [49.8, 15.5],
  sk: [48.7, 19.7], slovakia: [48.7, 19.7],
  hu: [47.2, 19.5], hungary: [47.2, 19.5],
  ro: [45.9, 25.0], romania: [45.9, 25.0],
  bg: [42.7, 25.5], bulgaria: [42.7, 25.5],
  gr: [39.1, 21.8], greece: [39.1, 21.8],
  tr: [38.9, 35.2], turkey: [38.9, 35.2], türkiye: [38.9, 35.2],
  ua: [48.4, 31.2], ukraine: [48.4, 31.2],
  by: [53.7, 27.95], belarus: [53.7, 27.95],
  md: [47.4, 28.4], moldova: [47.4, 28.4],
  lt: [55.2, 23.9], lithuania: [55.2, 23.9],
  lv: [56.9, 24.6], latvia: [56.9, 24.6],
  ee: [58.6, 25.0], estonia: [58.6, 25.0],
  ru: [61.5, 105.3], russia: [61.5, 105.3], "russian federation": [61.5, 105.3],
  rs: [44.0, 21.0], serbia: [44.0, 21.0],
  hr: [45.1, 15.2], croatia: [45.1, 15.2],
  ba: [43.9, 17.7], "bosnia and herzegovina": [43.9, 17.7],
  si: [46.2, 14.8], slovenia: [46.2, 14.8],
  al: [41.2, 20.2], albania: [41.2, 20.2],
  mk: [41.6, 21.7], "north macedonia": [41.6, 21.7],
  me: [42.7, 19.4], montenegro: [42.7, 19.4],
  xk: [42.6, 20.9], kosovo: [42.6, 20.9],
  cy: [35.1, 33.4], cyprus: [35.1, 33.4],
  mt: [35.9, 14.4], malta: [35.9, 14.4],
  fo: [62.0, -6.9], "faroe islands": [62.0, -6.9],
  im: [54.2, -4.5], "isle of man": [54.2, -4.5],
  je: [49.2, -2.1], jersey: [49.2, -2.1],
  gg: [49.45, -2.58], guernsey: [49.45, -2.58],
  gi: [36.14, -5.35], gibraltar: [36.14, -5.35],
  ax: [60.2, 19.9], "åland islands": [60.2, 19.9], "aland islands": [60.2, 19.9],
  // Asia & Oceania
  ge: [42.3, 43.4], georgia: [42.3, 43.4],
  am: [40.1, 45.0], armenia: [40.1, 45.0],
  az: [40.1, 47.6], azerbaijan: [40.1, 47.6],
  kz: [48.0, 66.9], kazakhstan: [48.0, 66.9],
  uz: [41.4, 64.6], uzbekistan: [41.4, 64.6],
  tm: [38.9, 59.6], turkmenistan: [38.9, 59.6],
  kg: [41.2, 74.8], kyrgyzstan: [41.2, 74.8],
  tj: [38.9, 71.3], tajikistan: [38.9, 71.3],
  cn: [35.9, 104.2], china: [35.9, 104.2], prc: [35.9, 104.2],
  in: [20.6, 79.0], india: [20.6, 79.0],
  jp: [36.2, 138.3], japan: [36.2, 138.3],
  kr: [35.9, 127.8], "south korea": [35.9, 127.8], korea: [35.9, 127.8],
  kp: [40.3, 127.5], "north korea": [40.3, 127.5],
  tw: [23.7, 121.0], taiwan: [23.7, 121.0],
  mn: [46.9, 103.8], mongolia: [46.9, 103.8],
  hk: [22.3, 114.2], "hong kong": [22.3, 114.2],
  mo: [22.2, 113.5], macau: [22.2, 113.5], macao: [22.2, 113.5],
  sg: [1.35, 103.8], singapore: [1.35, 103.8],
  my: [4.2, 101.98], malaysia: [4.2, 101.98],
  th: [15.9, 100.99], thailand: [15.9, 100.99],
  vn: [14.1, 108.3], vietnam: [14.1, 108.3],
  id: [-0.8, 113.9], indonesia: [-0.8, 113.9],
  ph: [12.9, 121.8], philippines: [12.9, 121.8], pilipinas: [12.9, 121.8],
  bn: [4.5, 114.7], brunei: [4.5, 114.7],
  kh: [12.6, 104.9], cambodia: [12.6, 104.9],
  la: [19.9, 102.5], laos: [19.9, 102.5],
  mm: [21.9, 95.96], myanmar: [21.9, 95.96], burma: [21.9, 95.96],
  bd: [23.7, 90.4], bangladesh: [23.7, 90.4],
  lk: [7.9, 80.8], "sri lanka": [7.9, 80.8],
  np: [28.4, 84.1], nepal: [28.4, 84.1],
  pk: [30.4, 69.3], pakistan: [30.4, 69.3],
  af: [33.9, 67.7], afghanistan: [33.9, 67.7],
  ir: [32.4, 53.7], iran: [32.4, 53.7],
  iq: [33.2, 43.7], iraq: [33.2, 43.7],
  sa: [23.9, 45.1], "saudi arabia": [23.9, 45.1],
  ae: [23.4, 53.8], "united arab emirates": [23.4, 53.8], uae: [23.4, 53.8],
  qa: [25.4, 51.2], qatar: [25.4, 51.2],
  kw: [29.3, 47.5], kuwait: [29.3, 47.5],
  om: [21.5, 55.9], oman: [21.5, 55.9],
  jo: [30.6, 36.2], jordan: [30.6, 36.2],
  il: [31.0, 34.9], israel: [31.0, 34.9],
  ps: [31.9, 35.2], palestine: [31.9, 35.2],
  lb: [33.9, 35.9], lebanon: [33.9, 35.9],
  sy: [34.8, 39.0], syria: [34.8, 39.0],
  ye: [15.6, 48.3], yemen: [15.6, 48.3],
  au: [-25.3, 133.8], australia: [-25.3, 133.8],
  nz: [-40.9, 174.9], "new zealand": [-40.9, 174.9],
  pg: [-6.3, 143.9], "papua new guinea": [-6.3, 143.9],
  fj: [-17.7, 178.1], fiji: [-17.7, 178.1],
  sb: [-9.6, 160.2], "solomon islands": [-9.6, 160.2],
  nc: [-20.9, 165.6], "new caledonia": [-20.9, 165.6],
  pf: [-17.7, -149.4], "french polynesia": [-17.7, -149.4],
  // Africa & Middle East
  eg: [26.8, 30.8], egypt: [26.8, 30.8],
  ly: [26.3, 17.2], libya: [26.3, 17.2],
  tn: [33.9, 9.6], tunisia: [33.9, 9.6],
  dz: [28.0, 2.6], algeria: [28.0, 2.6],
  ma: [31.8, -7.1], morocco: [31.8, -7.1],
  eh: [24.2, -12.9], "western sahara": [24.2, -12.9],
  mr: [21.0, -10.9], mauritania: [21.0, -10.9],
  ml: [17.6, -4.0], mali: [17.6, -4.0],
  ne: [17.8, 8.1], niger: [17.8, 8.1],
  td: [15.5, 18.7], chad: [15.5, 18.7],
  sd: [12.9, 30.2], sudan: [12.9, 30.2],
  ss: [6.9, 31.3], "south sudan": [6.9, 31.3],
  et: [9.1, 40.5], ethiopia: [9.1, 40.5],
  er: [15.2, 39.8], eritrea: [15.2, 39.8],
  dj: [11.8, 42.6], djibouti: [11.8, 42.6],
  so: [5.2, 46.2], somalia: [5.2, 46.2],
  ke: [-0.02, 37.9], kenya: [-0.02, 37.9],
  ug: [1.4, 32.3], uganda: [1.4, 32.3],
  tz: [-6.4, 34.9], tanzania: [-6.4, 34.9],
  rw: [-1.9, 29.9], rwanda: [-1.9, 29.9],
  bi: [-3.4, 29.9], burundi: [-3.4, 29.9],
  cd: [-4.0, 21.8], "democratic republic of the congo": [-4.0, 21.8], congo: [-4.0, 21.8],
  cg: [-0.2, 15.6], "republic of the congo": [-0.2, 15.6],
  ga: [0.8, 11.6], gabon: [0.8, 11.6],
  gq: [1.6, 10.3], "equatorial guinea": [1.6, 10.3],
  cm: [7.4, 12.4], cameroon: [7.4, 12.4],
  ng: [9.1, 8.7], nigeria: [9.1, 8.7],
  bj: [9.3, 2.3], benin: [9.3, 2.3],
  tg: [8.6, 0.8], togo: [8.6, 0.8],
  gh: [7.9, -1.0], ghana: [7.9, -1.0],
  ci: [7.5, -5.5], "cote d'ivoire": [7.5, -5.5], "côte d'ivoire": [7.5, -5.5],
  lr: [6.4, -9.4], liberia: [6.4, -9.4],
  sl: [8.5, -11.8], "sierra leone": [8.5, -11.8],
  gn: [9.9, -9.7], guinea: [9.9, -9.7],
  gw: [11.8, -15.2], "guinea-bissau": [11.8, -15.2],
  cv: [16.0, -24.0], "cape verde": [16.0, -24.0],
  za: [-30.6, 22.9], "south africa": [-30.6, 22.9],
  na: [-22.9, 18.5], namibia: [-22.9, 18.5],
  bw: [-22.3, 24.7], botswana: [-22.3, 24.7],
  zw: [-19.0, 29.2], zimbabwe: [-19.0, 29.2],
  zm: [-13.1, 27.8], zambia: [-13.1, 27.8],
  mw: [-13.3, 34.3], malawi: [-13.3, 34.3],
  mz: [-18.7, 35.5], mozambique: [-18.7, 35.5],
  mg: [-18.8, 46.9], madagascar: [-18.8, 46.9],
  mu: [-20.3, 57.6], mauritius: [-20.3, 57.6],
  sz: [-26.5, 31.5], eswatini: [-26.5, 31.5], swaziland: [-26.5, 31.5],
  ls: [-29.6, 28.2], lesotho: [-29.6, 28.2],
  ao: [-11.2, 17.9], angola: [-11.2, 17.9],
  re: [-21.1, 55.5], réunion: [-21.1, 55.5], reunion: [-21.1, 55.5],
  yt: [-12.8, 45.2], mayotte: [-12.8, 45.2],
};

/** ISO-3166-1 alpha-3 → ISO-2, for breach rows that spell the country long-form. */
const ISO3: Record<string, string> = {
  USA: "US", GBR: "GB", CAN: "CA", AUS: "AU", DEU: "DE", FRA: "FR", IND: "IN", CHN: "CN", JPN: "JP", KOR: "KR",
  RUS: "RU", BRA: "BR", MEX: "MX", ESP: "ES", ITA: "IT", NLD: "NL", SWE: "SE", NOR: "NO", DNK: "DK", FIN: "FI",
  POL: "PL", TUR: "TR", UKR: "UA", ZAF: "ZA", NGA: "NG", EGY: "EG", ARE: "AE", SAU: "SA", PAK: "PK", IDN: "ID",
  THA: "TH", VNM: "VN", PHL: "PH", MYS: "MY", SGP: "SG", HKG: "HK", TWN: "TW", IRL: "IE", CHE: "CH", AUT: "AT",
  BEL: "BE", GRC: "GR", ISR: "IL", ARG: "AR", CHL: "CL", COL: "CO", PER: "PE", VEN: "VE", NZL: "NZ", BGD: "BD",
  LKA: "LK", NPL: "NP", KAZ: "KZ", ROU: "RO", CZE: "CZ", HUN: "HU", BGR: "BG", HRV: "HR", SRB: "RS", SVK: "SK",
  SVN: "SI", LTU: "LT", LVA: "LV", EST: "EE", ISL: "IS", LUX: "LU", MLT: "MT", CYP: "CY", QAT: "QA", KWT: "KW",
  OMN: "OM", JOR: "JO", LBN: "LB", IRQ: "IQ", IRN: "IR", MAR: "MA", DZA: "DZ", TUN: "TN", KEN: "KE", GHA: "GH",
  TZA: "TZ", UGA: "UG", ETH: "ET", ZMB: "ZM", ZWE: "ZW", BWA: "BW", NAM: "NA", MOZ: "MZ", AGO: "AO", CMR: "CM",
  CIV: "CI", SEN: "SN", MLI: "ML", BFA: "BF", NER: "NE", TCD: "TD", SDN: "SD", SSD: "SS", COD: "CD", COG: "CG",
  GAB: "GA", GNQ: "GQ", BDI: "BI", RWA: "RW", MMR: "MM", KHM: "KH", LAO: "LA", MNG: "MN", PRK: "KP", BRN: "BN",
  PNG: "PG", FJI: "FJ", SLB: "SB", VUT: "VU", WSM: "WS", TON: "TO", KIR: "KI", NRU: "NR", PLW: "PW", FSM: "FM",
  MHL: "MH", GUM: "GU", PRI: "PR", VIR: "VI", GRL: "GL", BMU: "BM", CYM: "KY", VGB: "VG", AIA: "AI", MSR: "MS",
  GIB: "GI", JEY: "JE", GGY: "GG", IMN: "IM", FRO: "FO", PSE: "PS",
};

const LAT_KEY = /^(?:lat|latitude)$/i;
const LNG_KEY = /^(?:l(?:ng|on|ong)|longitude)$/i;
/** Country fields in every spelling breach dumps use — name, ISO-2, ISO-3. */
const PLACE_KEY = /^(?:location|city|country(?:[\s_\-]?(?:code|name))?|iso[\s_\-]?country(?:[\s_\-]?code)?|cc|place|region|state|nation|address|ip[\s_\-]?(?:country|city|location)|nationality)$/i;
/** Keys whose string value may label a marker even when it does not resolve to a country. */
const LABEL_KEY = /^(?:location|city|place|region|state|address)$/i;
/** "coords" / "coordinates" / "lat,lng" string pairs inside otherwise free-form records. */
const COORD_PAIR_KEY = /^(?:coords?|coordinates|lat[\s_\-]?lng|geo[\s_\-]?coords?)$/i;
const COORD_PAIR = /^\s*(-?\d{1,3}(?:\.\d+)?)\s*[,; ]\s*(-?\d{1,3}(?:\.\d+)?)\s*$/;

function lookupPlace(text: string): { code: string; lat: number; lng: number } | null {
  // "U.S." / "P.H." style spellings collapse to their bare letter pair.
  const trimmed = text.trim().replace(/\s+/g, " ").replace(/\./g, "");
  if (!trimmed) return null;
  // "Berlin, DE" / "Springfield, US" — trailing ISO-2 after a comma.
  const suffixed = trimmed.match(/,\s*([A-Za-z]{2})\s*$/)?.[1];
  if (suffixed) {
    const pair = PLACES[suffixed.toLowerCase()];
    if (pair) return { code: suffixed.toUpperCase(), lat: pair[0], lng: pair[1] };
  }
  if (/^[A-Za-z]{2}$/.test(trimmed)) {
    const pair = PLACES[trimmed.toLowerCase()];
    if (pair) return { code: trimmed.toUpperCase(), lat: pair[0], lng: pair[1] };
  }
  const named = PLACES[trimmed.toLowerCase()];
  if (named) return { code: trimmed.toLowerCase(), lat: named[0], lng: named[1] };
  // ISO-3 country codes ("PHL", "DEU") resolve through their ISO-2 pair.
  const iso2 = ISO3[trimmed.toUpperCase()];
  const isoPair = iso2 ? PLACES[iso2.toLowerCase()] : undefined;
  if (isoPair) return { code: iso2, lat: isoPair[0], lng: isoPair[1] };
  return null;
}

function numberish(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) return Number(value);
  return null;
}

/** One marker per record: exact coordinates when present, else a country hit.
 *  Walks nested objects and arrays (profile blocks, geo objects, address
 *  lists) up to four levels deep so field-name variants are still found. */
function recordLocation(record: unknown, depth = 0): { lat: number; lng: number; place: string } | null {
  if (!record || typeof record !== "object" || Array.isArray(record)) return null;
  const entries = Object.entries(record as Record<string, unknown>);
  let lat: number | null = null;
  let lng: number | null = null;
  /* `resolvable` drives the coordinate lookup (country-style values only);
     `label` is what the marker shows — a city wins over its country. */
  let resolvable = "";
  let label = "";
  for (const [key, value] of entries) {
    if (lat === null && LAT_KEY.test(key)) lat = numberish(value);
    if (lng === null && LNG_KEY.test(key)) lng = numberish(value);
    if (lat === null && lng === null && COORD_PAIR_KEY.test(key) && typeof value === "string") {
      const pair = value.match(COORD_PAIR);
      if (pair) {
        const a = Number(pair[1]);
        const b = Number(pair[2]);
        if (Math.abs(a) <= 90 && Math.abs(b) <= 180) { lat = a; lng = b; }
      }
    }
    if (PLACE_KEY.test(key) && typeof value === "string" && value.trim()) {
      const resolved = lookupPlace(value);
      if (resolved) {
        // A resolvable country always wins — an unresolvable city label must
        // never block it ("city: Paris, country: France" still plots).
        if (!resolvable) resolvable = value.trim();
        if (!label) label = value.trim();
      } else if (LABEL_KEY.test(key) && value.trim().length <= 60 && !label) {
        // City-style strings still label a coordinate pair when one exists.
        label = value.trim();
      }
    }
    if (depth < 4) {
      const children = Array.isArray(value) ? value : value && typeof value === "object" ? [value] : [];
      for (const child of children) {
        if (!child || typeof child !== "object" || Array.isArray(child)) continue;
        const nested = recordLocation(child, depth + 1);
        if (!nested) continue;
        if (lat === null) lat = nested.lat;
        if (lng === null) lng = nested.lng;
        if (!label && nested.place) label = nested.place;
      }
    }
  }
  if (lat !== null && lng !== null && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
    return { lat, lng, place: label || resolvable };
  }
  if (resolvable) {
    const resolved = lookupPlace(resolvable);
    if (resolved) return { lat: resolved.lat, lng: resolved.lng, place: label || resolvable };
  }
  return null;
}

/** Collect located records from every corpus and profile the lookup returned. */
export function extractBreachLocations(data: IntelZLookupResult | null): BreachMarker[] {
  if (!data) return [];
  const buckets = new Map<string, BreachMarker>();
  const add = (hit: { lat: number; lng: number; place: string }) => {
    const key = `${hit.lat.toFixed(2)},${hit.lng.toFixed(2)}`;
    const existing = buckets.get(key);
    if (existing) {
      existing.count += 1;
      if (!existing.label && hit.place) existing.label = hit.place;
    } else {
      buckets.set(key, { key, lat: hit.lat, lng: hit.lng, count: 1, label: hit.place });
    }
  };
  const visit = (value: unknown) => {
    if (Array.isArray(value)) { for (const item of value) visit(item); return; }
    if (!value || typeof value !== "object") return;
    const hit = recordLocation(value);
    if (hit) add(hit);
  };
  for (const group of data.groups ?? []) visit(group.records);
  for (const extra of data.extras ?? []) visit(extra.value);
  return [...buckets.values()].sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
}
