import { useEffect, useRef } from "react";

 type Point = readonly [number, number]; // longitude, latitude

const LAND: Point[][] = [
  [[-168, 72], [-142, 70], [-125, 58], [-112, 50], [-95, 49], [-82, 26], [-98, 14], [-111, 29], [-128, 48], [-150, 58]],
  [[-81, 12], [-65, 8], [-49, -3], [-53, -21], [-68, -56], [-77, -31]],
  [[-11, 71], [26, 72], [45, 61], [67, 65], [94, 58], [128, 52], [153, 59], [145, 43], [122, 28], [108, 7], [80, 7], [64, 24], [46, 34], [34, 45], [18, 38], [4, 48]],
  [[-18, 36], [7, 38], [34, 31], [50, 11], [41, -12], [30, -34], [16, -35], [4, -16], [-4, 5], [-16, 16]],
  [[112, -11], [132, -10], [153, -25], [146, -40], [116, -35]],
  [[-53, 60], [-36, 82], [-20, 77], [-24, 61]],
  [[47, -13], [51, -17], [49, -25], [44, -22]],
];

function contains(lon: number, lat: number, polygon: Point[]) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [xi, yi] = polygon[i];
    const [xj, yj] = polygon[j];
    if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

const DOTS = (() => {
  const points: Array<{ lon: number; lat: number; land: boolean }> = [];
  for (let lat = -78; lat <= 78; lat += 5.5) {
    for (let lon = -180; lon < 180; lon += 5.5) {
      points.push({ lon, lat, land: LAND.some((polygon) => contains(lon, lat, polygon)) });
    }
  }
  return points;
})();

const NODES: Point[] = [[-122, 47], [-74, 41], [-1, 52], [103, 1], [139, 36]];

function project(lon: number, lat: number, rotation: number, cx: number, cy: number, radius: number) {
  const longitude = ((lon + rotation) * Math.PI) / 180;
  const latitude = (lat * Math.PI) / 180;
  const depth = Math.cos(latitude) * Math.cos(longitude);
  return {
    x: cx + radius * Math.cos(latitude) * Math.sin(longitude),
    y: cy - radius * Math.sin(latitude),
    depth,
  };
}

/** Decorative, explicitly illustrative globe; it never represents live source or visitor locations. */
export default function LiveSignalGlobe({ className = "", scanning = false }: { className?: string; scanning?: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d", { alpha: true });
    if (!canvas || !context) return;

    const motionPreference = window.matchMedia("(prefers-reduced-motion: reduce)");
    let reducedMotion = motionPreference.matches;
    let frame = 0;
    let width = 0;
    let height = 0;
    let dpr = 1;
    let lastTime = 0;

    const resize = () => {
      const bounds = canvas.getBoundingClientRect();
      width = Math.max(1, bounds.width);
      height = Math.max(1, bounds.height);
      dpr = Math.min(window.devicePixelRatio || 1, 1.75);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (reducedMotion) draw(lastTime);
    };

    const draw = (time: number) => {
      lastTime = time;
      if (!width || !height) return;
      context.clearRect(0, 0, width, height);

      const cx = width / 2;
      const cy = height / 2;
      const radius = Math.min(width, height) * 0.425;
      const seconds = reducedMotion ? 0 : time / 1000;
      const rotation = seconds * (scanning ? 10 : 5);
      const sweep = seconds * (scanning ? 32 : 18) - 160;

      const aura = context.createRadialGradient(cx, cy, radius * 0.35, cx, cy, radius * 1.35);
      aura.addColorStop(0, "rgba(62, 130, 220, .10)");
      aura.addColorStop(0.58, "rgba(30, 70, 120, .035)");
      aura.addColorStop(1, "rgba(0, 0, 0, 0)");
      context.fillStyle = aura;
      context.fillRect(0, 0, width, height);

      const sphere = context.createRadialGradient(cx - radius * 0.38, cy - radius * 0.42, radius * 0.05, cx, cy, radius * 1.12);
      sphere.addColorStop(0, "rgba(14, 20, 30, .8)");
      sphere.addColorStop(0.72, "rgba(4, 7, 12, .94)");
      sphere.addColorStop(1, "rgba(1, 2, 5, .98)");
      context.beginPath();
      context.arc(cx, cy, radius, 0, Math.PI * 2);
      context.fillStyle = sphere;
      context.fill();
      context.save();
      context.beginPath();
      context.arc(cx, cy, radius - 0.5, 0, Math.PI * 2);
      context.clip();

      // Subtle projected graticule: enough structure to read as a globe without implying data points.
      context.lineWidth = 0.55;
      context.strokeStyle = "rgba(160, 180, 205, .10)";
      for (const latitude of [-60, -30, 0, 30, 60]) {
        context.beginPath();
        let drawing = false;
        for (let lon = -180; lon <= 180; lon += 3) {
          const point = project(lon, latitude, rotation, cx, cy, radius);
          if (point.depth > 0) {
            if (!drawing) context.moveTo(point.x, point.y);
            else context.lineTo(point.x, point.y);
            drawing = true;
          } else drawing = false;
        }
        context.stroke();
      }
      for (let meridian = -150; meridian < 180; meridian += 30) {
        context.beginPath();
        let drawing = false;
        for (let lat = -87; lat <= 87; lat += 3) {
          const point = project(meridian, lat, rotation, cx, cy, radius);
          if (point.depth > 0) {
            if (!drawing) context.moveTo(point.x, point.y);
            else context.lineTo(point.x, point.y);
            drawing = true;
          } else drawing = false;
        }
        context.stroke();
      }

      for (const dot of DOTS) {
        const point = project(dot.lon, dot.lat, rotation, cx, cy, radius);
        if (point.depth < 0.015) continue;
        const separation = Math.abs((((dot.lon + rotation - sweep + 540) % 360) + 360) % 360 - 180);
        const scanGlow = Math.max(0, 1 - separation / 16) * (scanning ? 1 : 0.7);
        const landAlpha = dot.land ? 0.34 + point.depth * 0.34 : 0.08 + point.depth * 0.08;
        const alpha = Math.min(0.92, landAlpha + scanGlow * 0.52);
        context.beginPath();
        context.arc(point.x, point.y, dot.land ? 0.65 + point.depth * 0.45 + scanGlow * 0.45 : 0.42 + point.depth * 0.18, 0, Math.PI * 2);
        context.fillStyle = scanGlow > 0.12 ? `rgba(83, 161, 255, ${alpha})` : `rgba(182, 198, 219, ${alpha})`;
        context.fill();
      }

      // Quiet illustrative arcs and pulsing nodes, not a representation of real lookups.
      const visibleNodes = NODES.map(([lon, lat], index) => ({ ...project(lon, lat, rotation, cx, cy, radius), index })).filter((node) => node.depth > 0.15);
      context.lineWidth = 0.8;
      for (let i = 0; i < visibleNodes.length; i++) {
        for (let j = i + 1; j < visibleNodes.length; j++) {
          const a = visibleNodes[i];
          const b = visibleNodes[j];
          if ((a.index + b.index) % 2 !== 0) continue;
          context.beginPath();
          context.moveTo(a.x, a.y);
          context.quadraticCurveTo((a.x + b.x) / 2, Math.min(a.y, b.y) - radius * 0.1, b.x, b.y);
          context.strokeStyle = `rgba(75, 150, 245, ${0.08 + (scanning ? 0.08 : 0)})`;
          context.setLineDash([2, 5]);
          context.stroke();
        }
      }
      context.setLineDash([]);
      for (const node of visibleNodes) {
        const pulse = reducedMotion ? 0 : (Math.sin(seconds * 2.2 + node.index * 1.7) + 1) / 2;
        context.beginPath();
        context.arc(node.x, node.y, 2.2 + pulse * 1.7, 0, Math.PI * 2);
        context.fillStyle = `rgba(87, 164, 255, ${0.55 + pulse * 0.4})`;
        context.shadowColor = "rgba(73, 151, 255, .8)";
        context.shadowBlur = 8 + pulse * 8;
        context.fill();
        context.shadowBlur = 0;
        if (pulse > 0.72) {
          context.beginPath();
          context.arc(node.x, node.y, 5 + pulse * 5, 0, Math.PI * 2);
          context.strokeStyle = `rgba(87, 164, 255, ${(pulse - 0.65) * 0.35})`;
          context.lineWidth = 0.8;
          context.stroke();
        }
      }
      context.restore();

      context.beginPath();
      context.arc(cx, cy, radius, 0, Math.PI * 2);
      context.strokeStyle = "rgba(180, 195, 215, .24)";
      context.lineWidth = 1;
      context.stroke();

      // Outer orbit ring for depth, with a restrained animated sweep highlight.
      context.save();
      context.translate(cx, cy);
      context.rotate(-0.32);
      context.beginPath();
      context.ellipse(0, 0, radius * 1.17, radius * 0.33, 0, 0, Math.PI * 2);
      context.strokeStyle = "rgba(150, 178, 210, .13)";
      context.lineWidth = 0.8;
      context.stroke();
      if (!reducedMotion) {
        const angle = (seconds * (scanning ? 1.25 : 0.55)) % (Math.PI * 2);
        const x = Math.cos(angle) * radius * 1.17;
        const y = Math.sin(angle) * radius * 0.33;
        context.beginPath();
        context.arc(x, y, 2, 0, Math.PI * 2);
        context.fillStyle = "rgba(103, 174, 255, .95)";
        context.shadowColor = "rgba(73, 151, 255, .8)";
        context.shadowBlur = 10;
        context.fill();
        context.shadowBlur = 0;
      }
      context.restore();

      if (!reducedMotion) frame = window.requestAnimationFrame(draw);
    };

    const onMotionChange = (event: MediaQueryListEvent) => {
      reducedMotion = event.matches;
      if (frame) window.cancelAnimationFrame(frame);
      draw(lastTime);
    };
    motionPreference.addEventListener("change", onMotionChange);
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    resize();
    if (!reducedMotion) frame = window.requestAnimationFrame(draw);

    return () => {
      observer.disconnect();
      motionPreference.removeEventListener("change", onMotionChange);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [scanning]);

  return <canvas ref={canvasRef} aria-hidden="true" className={className} />;
}
