/* THE INK FIELD — liquid black ink, no figure.
   A stippled ink field breathes over a still dark ground. The pointer
   drifts the grain; no Collector, no reaper. */

const VERT = `
attribute vec2 a;
void main(){ gl_Position = vec4(a, 0.0, 1.0); }
`;

const FRAG = `
precision highp float;
uniform vec2 u_res;
uniform float u_t;
uniform vec2 u_mouse;
uniform float u_dim;

float hash(vec2 p){
  p = fract(p * vec2(233.34, 851.73));
  p += dot(p, p + 23.45);
  return fract(p.x * p.y);
}
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p){
  float v = 0.0; float amp = 0.55;
  mat2 rot = mat2(0.8, -0.6, 0.6, 0.8);
  for(int i = 0; i < 5; i++){
    v += amp * noise(p);
    p = rot * p * 2.02 + vec2(3.1, 1.7);
    amp *= 0.5;
  }
  return v;
}

void main(){
  vec2 uv = gl_FragCoord.xy / u_res.xy;
  float aspect = u_res.x / u_res.y;
  vec2 p = uv; p.x *= aspect;
  /* ---------- still dark field — barely breathing, never rolling ---------- */
  float t = u_t * 0.006;
  float f = fbm(p * 1.15 + vec2(t, -t * 0.6));
  vec3 col = mix(vec3(0.008, 0.010, 0.016), vec3(0.020, 0.028, 0.044), smoothstep(0.22, 0.95, f));
  col += (1.0 - smoothstep(0.2, 0.9, f)) * vec3(0.004, 0.009, 0.018);

  /* soft vignette */
  float vig = smoothstep(1.55, 0.35, length(uv - 0.5) * 1.9);
  col *= mix(0.58, 1.0, vig);

  col *= u_dim;
  gl_FragColor = vec4(col, 1.0);
}
`;

export interface LiquidHandle {
  ok: boolean;
  setDim(v: number): void;
  setMotion(on: boolean): void;
  destroy(): void;
}

export function createLiquid(
  canvas: HTMLCanvasElement,
  opts?: { dim?: number; motion?: boolean },
): LiquidHandle {
  const gl = canvas.getContext("webgl", { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: "low-power" });
  let destroyed = false;
  let raf = 0;
  let dim = opts?.dim ?? 1;
  let motion = opts?.motion ?? true;
  const mouse = { x: 0.62, y: 0.5, tx: 0.62, ty: 0.5 };
  // when motion is off, freeze the field mid-breath
  let start = performance.now() - (motion ? 0 : 5400);
  let frozenAt = motion ? 0 : 5.4;

  if (!gl) {
    canvas.style.display = "none";
    return { ok: false, setDim() {}, setMotion() {}, destroy() {} };
  }

  function compile(type: number, src: string) {
    const s = gl!.createShader(type)!;
    gl!.shaderSource(s, src);
    gl!.compileShader(s);
    return s;
  }
  const prog = gl.createProgram()!;
  const vs = compile(gl.VERTEX_SHADER, VERT);
  const fs = compile(gl.FRAGMENT_SHADER, FRAG);
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getShaderParameter(vs, gl.COMPILE_STATUS) || !gl.getShaderParameter(fs, gl.COMPILE_STATUS) || !gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    // shader failed on this driver — hand over to the CSS fallback
    canvas.style.display = "none";
    return { ok: false, setDim() {}, setMotion() {}, destroy() {} };
  }
  gl.useProgram(prog);

  const buf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, "a");
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);

  const uRes = gl.getUniformLocation(prog, "u_res");
  const uT = gl.getUniformLocation(prog, "u_t");
  const uMouse = gl.getUniformLocation(prog, "u_mouse");
  const uDim = gl.getUniformLocation(prog, "u_dim");

  const DPR = Math.min(window.devicePixelRatio || 1, 1.4);
  function resize() {
    if (!gl) return;
    const w = Math.max(1, Math.floor(canvas.clientWidth * DPR * 0.75));
    const h = Math.max(1, Math.floor(canvas.clientHeight * DPR * 0.75));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w; canvas.height = h;
      gl.viewport(0, 0, w, h);
    }
  }

  function onPointer(e: PointerEvent) {
    mouse.tx = e.clientX / window.innerWidth;
    mouse.ty = 1 - e.clientY / window.innerHeight;
  }
  window.addEventListener("pointermove", onPointer, { passive: true });
  window.addEventListener("resize", resize);

  function frame(now: number) {
    if (destroyed || !gl) return;
    resize();
    mouse.x += (mouse.tx - mouse.x) * 0.045;
    mouse.y += (mouse.ty - mouse.y) * 0.045;
    const t = motion ? (now - start) / 1000 : frozenAt;
    if (motion) frozenAt = t;
    gl.uniform2f(uRes, canvas.width, canvas.height);
    gl.uniform1f(uT, t);
    gl.uniform2f(uMouse, mouse.x, mouse.y);
    gl.uniform1f(uDim, dim);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    raf = requestAnimationFrame(frame);
  }

  function onVis() {
    cancelAnimationFrame(raf);
    if (!document.hidden) {
      start = performance.now() - frozenAt * 1000;
      raf = requestAnimationFrame(frame);
    }
  }
  document.addEventListener("visibilitychange", onVis);
  raf = requestAnimationFrame(frame);

  return {
    ok: true,
    setDim(v: number) { dim = v; },
    setMotion(on: boolean) {
      if (on && !motion) start = performance.now() - frozenAt * 1000;
      if (!on && motion) frozenAt = 5.4; // settle into the field, not mid-shift
      motion = on;
    },
    destroy() {
      destroyed = true;
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", onPointer);
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", onVis);
      // context intentionally kept alive for StrictMode remounts on the same canvas
    },
  };
}
