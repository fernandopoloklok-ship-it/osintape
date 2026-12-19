import { useEffect, useMemo, useRef, useState } from "react";
import { circleMarker, layerGroup, latLngBounds, map as createMap, tileLayer } from "leaflet";
import type { LayerGroup, Map as LeafletMap } from "leaflet";
import "leaflet/dist/leaflet.css";
import { feature } from "topojson-client";
import worldTopology from "world-atlas/countries-110m.json";
import type { BreachMarker } from "../../lib/breach-locations";

export { extractBreachLocations } from "../../lib/breach-locations";
export type { BreachMarker };

/**
 * Location breach map: a moveable Leaflet map (drag to pan, scroll/pinch to
 * zoom) on official OpenStreetMap tiles — no API key or account ever required
 * — darkened per tile via CSS to match the UI, with the bundled SVG world map
 * as an offline fallback when tiles cannot load. Markers come from
 * `extractBreachLocations` (lib/breach-locations), which resolves country
 * names, ISO codes and coordinate pairs inside returned breach records.
 */

const MAP_W = 760;
const MAP_H = 380;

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
/* Official OpenStreetMap tiles — free, no API key, no account. */
const TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const TILE_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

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
    const tiles = tileLayer(TILE_URL, { attribution: TILE_ATTRIBUTION, maxZoom: 19 });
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
