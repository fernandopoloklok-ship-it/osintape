/* THE ERASURE ENGINE — liquid black ink + the Collector.
   A stippled reaper materializes from noise, holds while its grains seethe,
   then is erased into oblivion bottom-up behind a bleeding ember edge.
   The pointer is the hand of god: it scorches the figure away locally. */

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
uniform sampler2D u_fig;
uniform float u_hasFig;
uniform vec2 u_figRes;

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
  /* ---------- still black field — barely breathing, never rolling ---------- */
  float t = u_t * 0.006;
  float f = fbm(p * 1.15 + vec2(t, -t * 0.6));
  vec3 col = mix(vec3(0.012, 0.012, 0.015), vec3(0.034, 0.033, 0.038), smoothstep(0.22, 0.95, f));
  col += (1.0 - smoothstep(0.2, 0.9, f)) * vec3(0.010, 0.0018, 0.0026);

  /* ---------- the Collector ---------- */
  if (u_hasFig > 0.5) {
    float cycle = 17.0;
    float ct = mod(u_t, cycle) / cycle;

    float halfH = 0.47 * (1.0 + 0.012 * sin(u_t * 0.23));
    float halfW = halfH * (u_figRes.x / u_figRes.y);
    vec2 center = vec2(aspect * 0.665, 0.505 + sin(u_t * 0.11) * 0.008);
    center += (u_mouse - 0.5) * vec2(0.025, 0.016);
    vec2 fuv = (p - center) / vec2(halfW, halfH) * 0.5 + 0.5;

    if (fuv.x > 0.001 && fuv.x < 0.999 && fuv.y > 0.001 && fuv.y < 0.999) {
      vec2 gp = floor(fuv * u_figRes * 0.5);
      float fig = texture2D(u_fig, fuv).r;
      fig = smoothstep(0.16, 0.62, fig);

      /* seething stipple while present */
      fig *= 0.80 + 0.38 * hash(gp + floor(u_t * 21.0) * 7.31);

      float n = fbm(fuv * 5.5 + vec2(0.0, u_t * 0.03));

      /* phase gates */
      float appear = smoothstep(0.0, 0.16, ct);
      float gate = smoothstep(n - 0.14, n + 0.03, appear * 1.18);
      float e = clamp((ct - 0.52) / 0.36, 0.0, 1.0);
      float level = mix(-0.18, 1.28, e * e * (3.0 - 2.0 * e));
      float mask = smoothstep(level, level + 0.11, fuv.y + (n - 0.5) * 0.34);

      /* the hand of god — cursor scorches a hole */
      vec2 fp = fuv; fp.x *= u_figRes.x / u_figRes.y;
      vec2 mw = u_mouse; mw.x *= aspect;
      vec2 mp = vec2((mw - center).x / (2.0 * halfW) + 0.5, (mw.y - center.y) / (2.0 * halfH) + 0.5);
      mp.x *= u_figRes.x / u_figRes.y;
      float mdF = length(fp - mp);
      float hole = exp(-mdF * mdF * 70.0) * 0.95 * step(0.02, appear);

      float vis = fig * gate * mask * (1.0 - hole);

      /* ember edge along the erasure front + around the scorch */
      float front = fig * gate * mask * (1.0 - mask) * 4.0;
      float rim = fig * gate * hole * (1.0 - hole) * 4.0;
      float ember = clamp(front + rim, 0.0, 1.0);
      ember *= 0.65 + 0.35 * hash(gp * 1.7 + floor(u_t * 30.0));

      /* bone dust rising off the wound */
      float dustEnv = sin(3.14159 * e);
      float spark = step(0.986, hash(gp + floor(u_t * 24.0) * 3.7));
      float dustZone = smoothstep(level + 0.5, level + 0.05, fuv.y) * (1.0 - mask);
      float holeDust = spark * hole * 0.8;
      float dust = (spark * dustZone * dustEnv + holeDust) * gate;

      vec3 bone = vec3(0.86, 0.83, 0.76);
      vec3 blood = vec3(0.72, 0.10, 0.09);
      col += bone * vis * 0.72;
      col += blood * ember * 0.85;
      col += bone * dust * 0.5;
      /* faint red aura while the figure holds */
      float aura = smoothstep(0.75, 0.0, length((fuv - 0.5) * vec2(1.4, 1.0)));
      col += blood * aura * 0.028 * gate * mask;
    }
  }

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
  opts?: { dim?: number; motion?: boolean; figureUrl?: string },
): LiquidHandle {
  const gl = canvas.getContext("webgl", { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: "low-power" });
  let destroyed = false;
  let raf = 0;
  let dim = opts?.dim ?? 1;
  let motion = opts?.motion ?? true;
  const mouse = { x: 0.62, y: 0.5, tx: 0.62, ty: 0.5 };
  // when motion is off, freeze mid-presence (ct ≈ 0.32 of the 17s cycle)
  let start = performance.now() - (motion ? 0 : 5400);
  let frozenAt = motion ? 0 : 5.4;
  let hasFig = 0;
  let figW = 1, figH = 1;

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
    // shader failed on this driver — hand over to the CSS erasure fallback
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
  const uFig = gl.getUniformLocation(prog, "u_fig");
  const uHasFig = gl.getUniformLocation(prog, "u_hasFig");
  const uFigRes = gl.getUniformLocation(prog, "u_figRes");

  const tex = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, 1, 1, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, new Uint8Array([0]));
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.uniform1i(uFig, 0);

  if (opts?.figureUrl) {
    const img = new Image();
    img.onload = () => {
      if (destroyed || !gl) return;
      figW = img.naturalWidth; figH = img.naturalHeight;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, gl.LUMINANCE, gl.UNSIGNED_BYTE, img);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
      hasFig = 1;
    };
    img.src = opts.figureUrl;
  }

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
    gl.uniform1f(uHasFig, hasFig);
    gl.uniform2f(uFigRes, figW, figH);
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
      if (!on && motion) frozenAt = 5.4; // settle into presence, not mid-erasure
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