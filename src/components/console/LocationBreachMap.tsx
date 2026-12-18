import { useEffect, useMemo, useRef, useState } from "react";
import { circleMarker, layerGroup, latLngBounds, map as createMap, tileLayer } from "leaflet";
import type { LayerGroup, Map as LeafletMap } from "leaflet";
import "leaflet/dist/leaflet.css";
import { feature } from "topojson-client";
import worldTopology from "world-atlas/countries-110m.json";
import type { KryptoniteLookupResult } from "../../lib/kryptonite";

/**
 * Location breach map: plots the places Kryptonite returned inside breach
 * records and profile objects (location strings, country fields, raw
 * latitude/longitude pairs — including nested profile/geo objects) above the
 * source relationship graph. The primary view is a moveable Leaflet map
 * (drag to pan, scroll/pinch to zoom) on official OpenStreetMap tiles — no
 * API key or account ever required — darkened via CSS to match the UI, with
 * the bundled SVG world map as an offline fallback when tiles cannot load.
 * Country-level markers land on centroids; records that carry coordinates
 * are plotted exactly.
 */

const MAP_W = 760;
const MAP_H = 380;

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
  bb: [13.2, -59.5], barbados: [13.2, -59.5],
  bs: [25.0, -77.4], bahamas: [25.0, -77.4],
  pr: [18.2, -66.5], "puerto rico": [18.2, -66.5],
  // Europe
  is: [64.9, -19.0], iceland: [64.9, -19.0],
  gb: [55.4, -3.4], "united kingdom": [55.4, -3.4], uk: [55.4, -3.4], england: [55.4, -3.4], britain: [55.4, -3.4],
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
  lb: [33.9, 35.9], lebanon: [33.9, 35.9],
  sy: [34.8, 39.0], syria: [34.8, 39.0],
  ye: [15.6, 48.5], yemen: [15.6, 48.5],
  au: [-25.3, 133.8], australia: [-25.3, 133.8],
  nz: [-40.9, 174.9], "new zealand": [-40.9, 174.9],
  pg: [-6.3, 143.9], "papua new guinea": [-6.3, 143.9],
  fj: [-17.7, 178.1], fiji: [-17.7, 178.1],
  sb: [-9.6, 160.2], "solomon islands": [-9.6, 160.2],
  // Africa & Middle East
  eg: [26.8, 30.8], egypt: [26.8, 30.8],
  ly: [26.3, 17.2], libya: [26.3, 17.2],
  tn: [33.9, 9.6], tunisia: [33.9, 9.6],
  dz: [28.0, 2.6], algeria: [28.0, 2.6],
  ma: [31.8, -7.1], morocco: [31.8, -7.1],
  eh: [24.2, -12.9], "western sahara": [24.2, -12.9],
  mr: [21.0, -10.9], mauritania: [21.0, -10.9],
  ml: [17.6, -4.0], mali: [17.6, -4.0],
  ne: [17.6, 8.1], niger: [17.6, 8.1],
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
  sz: [-26.5, 31.5], eswatini: [-26.5, 31.5], "swaziland": [-26.5, 31.5],
  ls: [-29.6, 28.2], lesotho: [-29.6, 28.2],
  ao: [-11.2, 17.9], angola: [-11.2, 17.9],
};

const LAT_KEY = /^(?:lat|latitude)$/i;
const LNG_KEY = /^(?:l(?:ng|on)|longitude)$/i;
const PLACE_KEY = /^(?:location|city|country|country_?(?:code|name)|cc|place|region|state|nation|address)$/i;
/** Keys whose string value may label a marker even when it does not resolve to a country. */
const LABEL_KEY = /^(?:location|city|place|region|state|address)$/i;

function lookupPlace(text: string): { code: string; lat: number; lng: number } | null {
  const trimmed = text.trim();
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
  return null;
}

function numberish(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) return Number(value);
  return null;
}

/** One marker per record: exact coordinates when present, else a country hit.
 * Walks nested objects and arrays (profile blocks, geo objects, address
 * lists) up to four levels deep so field-name variants are still found. */
function recordLocation(record: unknown, depth = 0): { lat: number; lng: number; place: string } | null {
  if (!record || typeof record !== "object" || Array.isArray(record)) return null;
  const entries = Object.entries(record as Record<string, unknown>);
  let lat: number | null = null;
  let lng: number | null = null;
  let place = "";
  for (const [key, value] of entries) {
    if (lat === null && LAT_KEY.test(key)) lat = numberish(value);
    if (lng === null && LNG_KEY.test(key)) lng = numberish(value);
    if (!place && PLACE_KEY.test(key) && typeof value === "string" && value.trim()) {
      const resolved = lookupPlace(value);
      if (resolved) place = value.trim();
      else if (LABEL_KEY.test(key) && value.trim().length <= 60) {
        // City-style strings still label a coordinate pair when one exists.
        place = value.trim();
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
        if (!place && nested.place) place = nested.place;
      }
    }
  }
  if (lat !== null && lng !== null && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
    return { lat, lng, place };
  }
  if (place) {
    const resolved = lookupPlace(place);
    if (resolved) return { lat: resolved.lat, lng: resolved.lng, place };
  }
  return null;
}

/** Collect located records from every corpus and profile the lookup returned. */
export function extractBreachLocations(data: KryptoniteLookupResult | null): BreachMarker[] {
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

function buildWorldPath(): string {
  const topology = worldTopology as unknown as { objects: Record<string, unknown> };
  const collection = feature(topology as never, topology.objects.countries as never) as unknown as {
    features: Array<{ geometry: { type: string; coordinates: unknown } | null }>;
  };
  const parts: string[] = [];
  const ringPath = (ring: Array<[number, number]>) => {
    let d = "";
    ring.forEach(([lng, lat], index) => {
      const x = ((lng + 180) / 360) * MAP_W;
      const y = ((90 - lat) / 180) * MAP_H;
      d += `${index === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`;
    });
    return `${d}Z`;
  };
  for (const item of collection.features ?? []) {
    const geometry = item.geometry;
    if (!geometry) continue;
    const polygons = geometry.type === "Polygon"
      ? [geometry.coordinates]
      : geometry.type === "MultiPolygon" ? geometry.coordinates : [];
    for (const polygon of polygons as Array<Array<Array<[number, number]>>>) {
      for (const ring of polygon) parts.push(ringPath(ring));
    }
  }
  return parts.join(" ");
}

/** DOM popup content built with textContent — record strings never become HTML. */
function buildPopup(marker: BreachMarker): HTMLElement {
  const root = document.createElement("div");
  const title = document.createElement("div");
  title.style.fontWeight = "600";
  title.textContent = marker.label || `${marker.lat.toFixed(2)}, ${marker.lng.toFixed(2)}`;
  const detail = document.createElement("div");
  detail.style.opacity = "0.75";
  detail.textContent = `${marker.count} located record${marker.count === 1 ? "" : "s"}`;
  root.append(title, detail);
  return root;
}

function StaticWorldMap({ locations }: { locations: BreachMarker[] }) {
  const worldPath = useMemo(buildWorldPath, []);
  const maxCount = Math.max(1, ...locations.map((marker) => marker.count));
  return (
    <div className="overflow-x-auto rounded-xl border border-ink-700">
      <svg viewBox={`0 0 ${MAP_W} ${MAP_H}`} role="img" aria-label="World map of locations found in returned breach records"
        className="w-full min-w-[560px]" preserveAspectRatio="xMidYMid meet">
        <rect width={MAP_W} height={MAP_H} fill="#0a0a0a" />
        <path d={worldPath} fill="#1b1b1b" stroke="#2e2e2e" strokeWidth={0.6} fillRule="evenodd" />
        {locations.map((marker) => {
          const x = ((marker.lng + 180) / 360) * MAP_W;
          const y = ((90 - marker.lat) / 180) * MAP_H;
          const radius = 4 + (marker.count / maxCount) * 6;
          return (
            <g key={marker.key}>
              <circle cx={x} cy={y} r={radius} fill="#8cbfff" fillOpacity={0.28} stroke="#8cbfff" strokeWidth={1.2} />
              <circle cx={x} cy={y} r={1.8} fill="#e7f2ff" />
              <title>{marker.label ? `${marker.label} — ` : ""}{marker.count} located record{marker.count === 1 ? "" : "s"}</title>
            </g>
          );
        })}
        {!locations.length && (
          <text x={MAP_W / 2} y={MAP_H / 2} textAnchor="middle" fill="#6b6b6b" fontSize="12">
            No location fields in returned records
          </text>
        )}
      </svg>
    </div>
  );
}

const WORLD_VIEW: [number, number] = [24, 0];
const TILE_URL = "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png";
const TILE_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>';

function markerRadius(count: number, maxCount: number): number {
  return 5 + (count / maxCount) * 6;
}

export default function LocationBreachMap({ locations }: { locations: BreachMarker[] }) {
  const holderRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const layerRef = useRef<LayerGroup | null>(null);
  const [tilesFailed, setTilesFailed] = useState(false);

  /* Create the moveable map once; tear it down on unmount or tile failure. */
  useEffect(() => {
    if (tilesFailed) return;
    const holder = holderRef.current;
    if (!holder || mapRef.current) return;
    let map: LeafletMap;
    try {
      map = createMap(holder, {
        zoomControl: false,
        attributionControl: true,
        scrollWheelZoom: true,
        minZoom: 1,
        maxZoom: 18,
        worldCopyJump: true,
      });
    } catch {
      setTilesFailed(true);
      return;
    }
    map.setView(WORLD_VIEW, 1, { animate: false });
    const tiles = tileLayer(TILE_URL, { attribution: TILE_ATTRIBUTION, subdomains: "abcd", maxZoom: 18 });
    let loaded = false;
    let failed = 0;
    tiles.on("tileload", () => { loaded = true; });
    tiles.on("tileerror", () => {
      if (loaded) return;
      failed += 1;
      if (failed >= 4) setTilesFailed(true);
    });
    tiles.addTo(map);
    layerRef.current = layerGroup().addTo(map);
    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
  }, [tilesFailed]);

  /* Draw markers and frame them whenever the located data changes. */
  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();
    if (!locations.length) {
      map.setView(WORLD_VIEW, 1, { animate: false });
      return;
    }
    const maxCount = Math.max(1, ...locations.map((marker) => marker.count));
    const points = locations.map((marker): [number, number] => [marker.lat, marker.lng]);
    for (const marker of locations) {
      circleMarker([marker.lat, marker.lng], {
        radius: markerRadius(marker.count, maxCount),
        color: "#8cbfff",
        weight: 1.5,
        fillColor: "#8cbfff",
        fillOpacity: 0.35,
      }).bindPopup(buildPopup(marker)).addTo(layer);
    }
    map.fitBounds(latLngBounds(points), { padding: [40, 40], maxZoom: 6, animate: false });
  }, [locations, tilesFailed]);

  const fitMarkers = () => {
    const map = mapRef.current;
    if (!map) return;
    if (!locations.length) {
      map.setView(WORLD_VIEW, 1);
      return;
    }
    const points = locations.map((marker): [number, number] => [marker.lat, marker.lng]);
    map.fitBounds(latLngBounds(points), { padding: [40, 40], maxZoom: 6 });
  };

  if (tilesFailed) return <StaticWorldMap locations={locations} />;

  const controlClass =
    "focusable grid size-8 place-items-center rounded-md border border-white/10 bg-black/75 font-mono text-[13px] leading-none text-zinc-300 backdrop-blur transition-colors hover:border-white/30 hover:text-white";

  return (
    <div className="relative overflow-hidden rounded-xl border border-ink-700 bg-[#0a0a0a]">
      <div
        ref={holderRef}
        className="leaflet-host h-[320px] w-full sm:h-[420px]"
        role="application"
        aria-label="Moveable map of locations found in returned breach records — drag to pan, scroll to zoom"
      />
      {!locations.length && (
        <p className="pointer-events-none absolute inset-0 grid place-items-center px-4 text-center text-xs text-ink-500">
          No location fields in returned records
        </p>
      )}
      <div className="absolute right-2 top-2 z-[1100] flex flex-col gap-1">
        <button type="button" onClick={fitMarkers} title="Fit all markers" aria-label="Fit all markers"
          className={`${controlClass} w-auto px-2 text-[9px] uppercase tracking-wider`}>Fit</button>
        <button type="button" onClick={() => mapRef.current?.zoomIn()} title="Zoom in" aria-label="Zoom in"
          className={controlClass}>+</button>
        <button type="button" onClick={() => mapRef.current?.zoomOut()} title="Zoom out" aria-label="Zoom out"
          className={controlClass}>−</button>
      </div>
    </div>
  );
}
