// Hero landscape: a WebGL2 rice field under a cloudy sky, with the traced
// mountains on the horizon and the Animo logo as the sun. Layout (horizon
// height, lens shift, field of view, sun position) comes from the hero's CSS.
import { X0, X1, HORIZON, farTop, nearTop, treeTop } from './horizon-data.js';
import { paintHills, paintTreeline, paintPalm, makeNoise } from './hero-paint.js';

const CAM_H = 1.4;
const TAN_REF = Math.tan((34.5 * Math.PI) / 180); // half the reference photo's field of view
const PX_PER_RAD = 640 / TAN_REF;
const HAZE = [0.9, 0.886, 0.832];
const FADE = [15, 27];
const D_FAR = 900;
const D_NEAR = 560;
const D_TREE = 150;
const LOGO_ASPECT = 228 / 186;

const FIELD = `
vec3 fieldColor(vec2 xz){
  float n1 = NOISE(xz * 0.011 + vec2(0.13, 0.71)).r;
  float n2 = NOISE(xz * 0.043 + vec2(0.52, 0.29)).g;
  float n3 = NOISE(xz * 0.15 + vec2(0.3, 0.9)).b;
  vec3 c = mix(vec3(0.27, 0.41, 0.14), vec3(0.4, 0.51, 0.18), n2);
  c = mix(c, vec3(0.66, 0.6, 0.28), smoothstep(0.55, 0.82, n1) * 0.45);
  return c * (0.9 + 0.2 * n3);
}
// Cloud shadows: soft patches, about 80 m across, sweeping over the land with the wind.
float cloudShade(vec2 xz, float t){
  float s = NOISE(xz * 0.0032 - vec2(t * 0.014, t * 0.005)).r;
  return 1.0 - smoothstep(0.48, 0.72, s) * 0.22;
}`;

// Drawn last of the opaque layers, on the far plane, so it is only shaded
// where the field, palms and ground left sky showing.
const SKY_VS = `#version 300 es
out vec2 vNdc;
void main(){
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vNdc = p * 2.0 - 1.0;
  gl_Position = vec4(vNdc, 1.0, 1.0);
}`;

const SKY_FS = `#version 300 es
precision highp float;
in vec2 vNdc;
out vec4 o;
uniform vec3 uRight, uUp, uFwd, uSun, uSunPx, uHaze;
uniform vec4 uProj;
uniform float uTime;
uniform sampler2D uNoise, uLogo;

float hash(vec2 p){
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

void main(){
  vec3 dv = vec3((vNdc.x + uProj.z) / uProj.x, (vNdc.y + uProj.w) / uProj.y, 1.0);
  vec3 dir = normalize(uRight * dv.x + uUp * dv.y + uFwd * dv.z);
  float el = dir.y;
  vec2 lp = (gl_FragCoord.xy - uSunPx.xy) / uSunPx.z;
  float rr = length(lp * vec2(0.85, 1.0));

  vec3 zen = vec3(0.6, 0.7, 0.78);
  vec3 col = mix(uHaze, zen, pow(clamp(el * 2.2, 0.0, 1.0), 0.6));
  col += vec3(1.0, 0.93, 0.78) * exp(-rr * 0.5) * 0.1;
  col += vec3(1.0, 0.96, 0.84) * exp(-rr * rr * 3.0) * 0.32;

  // The logo, painted as a sun: luminous face, Animo-green hat and features.
  // Only pixels near the sun can touch it (the logo and its halo end at rr = 1).
  vec2 luv = vec2(lp.x / ${LOGO_ASPECT.toFixed(4)} + 0.5, 0.5 - lp.y);
  vec2 gx = dFdx(luv), gy = dFdy(luv);
  float A = 0.0;
  if (rr < 1.0) {
    float inside = step(0.0, luv.x) * step(luv.x, 1.0) * step(0.0, luv.y) * step(luv.y, 1.0);
    vec4 L = textureGrad(uLogo, luv, gx, gy);
    A = smoothstep(0.3, 0.7, L.a) * inside;
    vec3 lrgb = L.rgb / max(L.a, 0.001);
    float white = smoothstep(0.55, 0.85, dot(lrgb, vec3(0.333)));
    vec3 lc = mix(vec3(0.15, 0.52, 0.18), vec3(1.0, 0.99, 0.93), white);
    float halo = textureLod(uLogo, luv, 4.0).a * (1.0 - smoothstep(0.55, 1.0, rr));
    col += vec3(0.96, 1.0, 0.86) * halo * 0.35;
    col = mix(col, lc, A);
  }

  // Clouds on a plane overhead, lit from the sun's side.
  float ee = max(el, 0.015);
  // Clouds drift with the wind and slowly change shape as they go.
  vec2 drift = vec2(uTime * 0.011, uTime * 0.0035);
  vec2 cp = dir.xz / ee * 0.2 + drift;
  vec2 w = vec2(texture(uNoise, cp * 0.35 + vec2(uTime * 0.0025, 0.0)).g, texture(uNoise, cp * 0.35 + vec2(0.37, 0.71 - uTime * 0.002)).b) - 0.5;
  vec2 q = cp + w * 0.12;
  float detail = texture(uNoise, q * 3.1 + vec2(uTime * 0.006, uTime * 0.0015)).g;
  float n = texture(uNoise, q).r * 0.62 + detail * 0.38;
  float near = exp(-rr * 0.45);
  float cov = 0.39 + near * 0.14;
  float d = smoothstep(cov, cov + 0.3, n);
  vec2 sunCp = uSun.xz / max(uSun.y, 0.05) * 0.2 + drift;
  vec2 toS = normalize(sunCp - cp + 1e-4);
  float nL = texture(uNoise, q + toS * 0.03).r * 0.62 + detail * 0.38;
  float lit = clamp(0.55 + (n - nL) * 3.5, 0.0, 1.0);
  lit = mix(lit, 1.0, near * 0.5);
  vec3 cc = mix(vec3(0.63, 0.68, 0.72), vec3(0.99, 0.975, 0.94), lit);
  cc *= mix(1.0, 0.86, smoothstep(0.5, 1.0, d) * (1.0 - lit));
  float rim = smoothstep(0.02, 0.4, d) * (1.0 - smoothstep(0.4, 0.85, d));
  cc += vec3(1.0, 0.92, 0.72) * rim * near * 0.55;
  float hf = smoothstep(0.0, 0.12, el);
  cc = mix(uHaze * 1.02, cc, hf * 0.8 + 0.2);
  d *= mix(0.55, 1.0, hf);
  float veil = mix(0.3, 1.0, smoothstep(0.55, 1.6, rr));
  col = mix(col, cc, d * veil);

  col += vec3(1.0, 0.95, 0.8) * (exp(-rr * rr * 2.2) * 0.28 + exp(-rr * 1.3) * 0.16) * (1.0 - d * 0.4) * (1.0 - A * 0.75);
  col += (hash(gl_FragCoord.xy) - 0.5) / 255.0;
  o = vec4(col, 1.0);
}`;

const CARD_VS = `#version 300 es
layout(location=0) in vec3 aP;
layout(location=1) in vec2 aUV;
uniform mat4 uVP;
out vec2 vUV;
void main(){ vUV = aUV; gl_Position = uVP * vec4(aP, 1.0); }`;

const CARD_FS = `#version 300 es
precision highp float;
in vec2 vUV;
out vec4 o;
uniform sampler2D uTex, uNoise;
uniform vec3 uHaze;
uniform vec4 uShadow; // noise scale across the card, height/width, shadow strength, leaf rustle
uniform float uAmt, uTime;
void main(){
  vec2 uv = vUV;
  // Leaves rustle: a tiny sideways shimmer that rides on passing gusts.
  float gust = texture(uNoise, vec2(uv.x * uShadow.x * 3.0 - uTime * 0.05, 0.3)).g;
  uv.x += sin(uTime * 2.1 + uv.x * 2600.0 + uv.y * 90.0) * uShadow.w * (0.4 + gust);
  vec4 c = texture(uTex, uv);
  float s = texture(uNoise, vec2(uv.x * uShadow.x, uv.y * uShadow.x * uShadow.y + 0.37) - vec2(uTime * 0.014, 0.0)).r;
  c.rgb *= 1.0 - smoothstep(0.48, 0.72, s) * uShadow.z;
  c.rgb = mix(c.rgb, uHaze * c.a, uAmt);
  o = c;
}`;

const PALM_VS = `#version 300 es
layout(location=0) in vec2 aG;
uniform mat4 uVP;
uniform vec3 uBase;
uniform vec2 uSize, uCrown;
uniform float uTime, uPhase;
out vec2 vUV;
void main(){
  vec2 g = aG;
  float gust = sin(uTime * 0.9 + uPhase) * 0.5 + sin(uTime * 2.3 + uPhase * 1.7) * 0.25 + 0.25;
  vec2 loc = vec2((g.x - 0.5) * uSize.x, g.y * uSize.y);
  vec2 c = vec2((uCrown.x - 0.5) * uSize.x, uCrown.y * uSize.y);
  vec2 d = loc - c;
  float a = atan(d.y, d.x);
  // Each frond waves on its own, most at the tips; the wind pushes them all downwind.
  float frond = smoothstep(0.03, 0.35, length(d) / uSize.y)
    * max(smoothstep(uCrown.y - 0.06, uCrown.y + 0.04, g.y), smoothstep(0.07, 0.18, abs(g.x - uCrown.x)));
  float ang = (sin(uTime * 1.6 + a * 3.0 + uPhase) * 0.07 + sin(uTime * 3.1 + a * 7.0 + uPhase * 2.0) * 0.025 - gust * 0.06) * frond;
  d = vec2(d.x * cos(ang) - d.y * sin(ang), d.x * sin(ang) + d.y * cos(ang));
  loc = c + d;
  // The whole tree leans and recovers.
  loc.x += (0.3 + gust * 0.7) * 0.05 * uSize.y * pow(g.y, 2.2);
  vUV = vec2(g.x, 1.0 - g.y);
  gl_Position = uVP * vec4(uBase + vec3(loc, 0.0), 1.0);
}`;

const PALM_FS = `#version 300 es
precision mediump float;
in vec2 vUV;
out vec4 o;
uniform sampler2D uTex;
uniform vec3 uHaze;
uniform float uAmt;
void main(){
  vec4 c = texture(uTex, vUV);
  if (c.a < 0.02) discard;
  vec3 rgb = mix(c.rgb / c.a, uHaze, uAmt);
  o = vec4(rgb, c.a);
}`;

const GROUND_VS = `#version 300 es
layout(location=0) in vec2 aP;
uniform mat4 uVP;
out vec3 vW;
void main(){ vW = vec3(aP.x, 0.0, aP.y); gl_Position = uVP * vec4(vW, 1.0); }`;

const GROUND_FS = `#version 300 es
precision highp float;
in vec3 vW;
out vec4 o;
uniform sampler2D uNoise;
uniform vec3 uCam, uHaze;
uniform vec2 uFade;
uniform float uTime;
#define NOISE(p) texture(uNoise, p)
${FIELD}
void main(){
  float dist = length(vW.xz - uCam.xz);
  vec3 c = fieldColor(vW.xz) * cloudShade(vW.xz, uTime);
  c = mix(c * 0.38, c, smoothstep(uFade.x * 0.5, uFade.y, dist));
  c = mix(c, vec3(0.72, 0.66, 0.36), smoothstep(85.0, 145.0, dist) * 0.55);
  c = mix(c, uHaze, 1.0 - exp(-dist / 650.0));
  o = vec4(c, 1.0);
}`;

// Wind and cloud shade for each rice hill, worked out once per hill per frame
// (transform feedback) instead of in every one of its vertices.
const WIND_VS = `#version 300 es
precision highp float;
layout(location=0) in vec4 aI;
uniform sampler2D uNoise;
uniform vec2 uWind;
uniform float uTime;
out vec3 vWind;
#define NOISE(p) textureLod(uNoise, p, 0.0)
${FIELD}
void main(){
  vec2 b = aI.xy;
  float g = NOISE(b * 0.03 - uWind * uTime * 0.11).r;
  float g2 = NOISE(b * 0.09 - uWind * uTime * 0.2 + vec2(0.4, 0.1)).b;
  vWind = vec3(smoothstep(0.32, 0.72, g), g2, cloudShade(b, uTime));
  gl_Position = vec4(0.0, 0.0, 0.0, 1.0);
}`;

const WIND_FS = `#version 300 es
precision mediump float;
out vec4 o;
void main(){ o = vec4(0.0); }`;

const RICE_VS = `#version 300 es
precision highp float;
layout(location=0) in vec4 aV;
layout(location=1) in vec4 aI;
layout(location=2) in vec4 aS; // field colour under the hill, patchiness (fixed)
layout(location=3) in vec3 aW; // gust, ripple, cloud shade (from the wind pass)
uniform mat4 uVP;
uniform vec3 uCam, uSun, uHaze;
uniform vec2 uWind, uFade;
uniform float uTime, uWidth;
out vec3 vCol;
float h1(float n){ return fract(sin(n) * 43758.5453); }
void main(){
  float blade = aV.x, t = aV.y, side = aV.z, kind = aV.w;
  float seed = aI.z, sc = aI.w;
  float r1 = h1(seed * 17.3 + blade * 3.17);
  float r2 = h1(seed * 7.1 + blade * 11.9 + 1.3);
  float r3 = h1(seed * 3.7 + blade * 5.3 + 2.9);
  float az = blade * 2.39996 + seed * 6.2831 + r1 * 0.6;
  vec2 dh = vec2(cos(az), sin(az));
  vec3 D = vec3(dh.x, 0.0, dh.y);
  vec3 U = vec3(0.0, 1.0, 0.0);
  vec3 P1, P2;
  float w;
  if (kind < 0.5) {
    float L = sc * (0.62 + r2 * 0.38);
    float lean = 0.1 + r1 * 0.38;
    float curl = 0.18 + r3 * 0.42;
    P1 = U * L * 0.62 + D * L * lean * 0.55;
    P2 = U * L * (0.92 - curl * 0.55) + D * L * (lean + curl * 0.75);
    w = 0.0105 * sc * pow(1.0 - t, 0.65) * (0.55 + 0.45 * smoothstep(0.0, 0.18, t));
  } else {
    float L = sc * (0.86 + r2 * 0.22);
    P1 = U * L * 1.12 + D * L * (0.05 + r1 * 0.18);
    P2 = U * L * (0.74 + r3 * 0.1) + D * L * (0.3 + r3 * 0.12);
    float head = smoothstep(0.5, 0.6, t);
    w = mix(0.003, 0.0115 * pow(sin(3.14159 * clamp((t - 0.5) * 2.0, 0.0, 1.0)), 0.5), head) * sc;
  }
  vec3 p = 2.0 * (1.0 - t) * t * P1 + t * t * P2;
  p += vec3(-dh.y, 0.0, dh.x) * side * w * uWidth;
  vec3 base = vec3(aI.x, 0.0, aI.y);
  vec3 wp = base + p;

  // Wind: gusts roll across the field in waves, and every leaf flutters on its own.
  float gust = aW.x;
  float g2 = aW.y;
  float hN = clamp(p.y / sc, 0.0, 1.2);
  float flutter = sin(uTime * (2.0 + r2 * 1.2) + seed * 6.28 + blade * 1.7) * 0.5 + 0.5;
  float bend = 0.06 + gust * 0.34 + g2 * 0.08 + flutter * 0.05 * (1.0 + gust);
  vec2 off = uWind * bend * hN * hN * sc;
  off += vec2(-dh.y, dh.x) * sin(uTime * (2.6 + r1 * 1.5) + seed * 11.0 + blade * 2.3) * 0.03 * (0.5 + gust) * t * t * sc;
  wp.xz += off;
  wp.y -= dot(off, off) * 0.6;
  if (kind > 0.5) {
    // Heavy grain heads bob as they sway.
    wp.y -= (sin(uTime * 2.2 + seed * 12.0 + blade) * 0.5 + 0.5) * 0.03 * smoothstep(0.55, 1.0, t) * (0.6 + gust) * sc;
  }

  float patchy = aS.w;
  vec3 c;
  if (kind < 0.5) {
    c = mix(vec3(0.2, 0.38, 0.11), vec3(0.37, 0.53, 0.16), r2 * 0.7 + patchy * 0.3);
    c = mix(c, vec3(0.62, 0.6, 0.27), smoothstep(0.75, 1.0, t) * (0.12 + patchy * 0.3));
  } else {
    vec3 grain = mix(vec3(0.47, 0.54, 0.21), vec3(0.78, 0.65, 0.3), smoothstep(0.5, 0.9, patchy) * 0.85 + r3 * 0.12);
    c = mix(vec3(0.36, 0.5, 0.16), grain, smoothstep(0.5, 0.65, t));
  }
  c *= mix(0.32, 1.0, smoothstep(0.0, 0.75, hN)) * (0.92 + r3 * 0.16);
  c *= (1.0 + gust * 0.2) * aW.z;
  vec3 V = normalize(wp - uCam);
  c += vec3(1.0, 0.84, 0.46) * pow(max(dot(V, uSun), 0.0), 3.0) * 0.15 * smoothstep(0.4, 1.0, hN);
  float dist = length(wp.xz - uCam.xz);
  c = mix(c, aS.rgb, smoothstep(uFade.x, uFade.y, dist));
  c = mix(c, uHaze, 1.0 - exp(-dist / 650.0));
  vCol = c;
  gl_Position = uVP * vec4(wp, 1.0);
}`;

const RICE_FS = `#version 300 es
precision mediump float;
in vec3 vCol;
out vec4 o;
void main(){ o = vec4(vCol, 1.0); }`;

// ---------- device class and quality steps ----------
// Pixel budget (device pixels in the canvas) per device class, and the quality
// step it starts on. The frame-time governor below corrects a wrong guess.
const TIERS = {
  high: { budget: 4.2e6, level: 0 },
  mid: { budget: 2.4e6, level: 0 },
  low: { budget: 1.2e6, level: 2 },
  still: { budget: 1.6e6, level: 0 }, // software rendering: one still frame
};

// Steps the governor walks down, in order, while frames keep running late:
// a little less resolution first, then sparser rice, then 30 fps.
const LEVELS = [
  { scale: 1, density: 0, fps: 60 },
  { scale: 0.88, density: 0, fps: 60 },
  { scale: 0.88, density: 1, fps: 60 },
  { scale: 0.76, density: 1, fps: 60 },
  { scale: 0.76, density: 2, fps: 60 },
  { scale: 0.76, density: 2, fps: 30 },
  { scale: 0.64, density: 2, fps: 30 },
];

// Rice per density step: [leaves, panicles, segments] per hill, and hill spacing in metres.
const DENSITY = [
  { near: [10, 3, 6], nearSp: 0.2, far: [5, 2, 3], farSp: 0.26 },
  { near: [9, 3, 5], nearSp: 0.22, far: [5, 2, 3], farSp: 0.3 },
  { near: [8, 2, 4], nearSp: 0.25, far: [4, 2, 2], farSp: 0.34 },
];

const TEX_SIZES = [2048, 3072, 4096, 6144, 8192];
const GOVERN = true; // frame pacing and the quality governor

function deviceTier(gl) {
  let gpu = String(gl.getParameter(gl.RENDERER) || '');
  if (/^webkit webgl$/i.test(gpu)) {
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    if (dbg) gpu = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || gpu);
  }
  gpu = gpu.toLowerCase();
  if (/swiftshader|llvmpipe|softpipe|software|basic render/.test(gpu)) return 'still';
  const cores = navigator.hardwareConcurrency || 4;
  const mem = navigator.deviceMemory || 8;
  const touch = matchMedia('(pointer: coarse)').matches;
  const weakMobileGpu = /mali-t|mali-g[35]\d\b|adreno[^0-9]*([1-5]\d\d|6[01]\d)\b|powervr|sgx/.test(gpu);
  if (mem <= 2 || cores <= 2 || (touch && weakMobileGpu)) return 'low';
  if (touch || mem <= 4 || cores <= 4 || /intel|mali|adreno|powervr/.test(gpu)) return 'mid';
  return 'high';
}

// The display's frame interval, measured while the scene is still loading
// (so our own drawing can't slow it down).
function cadence(ms = 400) {
  return new Promise((resolve) => {
    const d = [];
    let last = 0;
    let t0 = 0;
    const step = (now) => {
      if (!t0) t0 = now;
      if (last) d.push(now - last);
      last = now;
      if (now - t0 < ms || d.length < 8) requestAnimationFrame(step);
      else {
        d.sort((a, b) => a - b);
        resolve(d[Math.floor(d.length * 0.25)]);
      }
    };
    requestAnimationFrame(step);
  });
}

// ---------- small math helpers ----------
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]);
  return [a[0] / l, a[1] / l, a[2] / l];
};
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
function mulInto(o, a, b) {
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++) {
      let s = 0;
      for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k];
      o[c * 4 + r] = s;
    }
  return o;
}
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Bilinear lookup in the noise texture, the way the GPU samples it (REPEAT, LINEAR, level 0).
function noiseSampler({ data, w: size }) {
  const m = size - 1;
  return (u, v, ch) => {
    const x = u * size - 0.5;
    const y = v * size - 0.5;
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = x - x0;
    const fy = y - y0;
    const xa = x0 & m;
    const xb = (x0 + 1) & m;
    const ya = (y0 & m) * size;
    const yb = ((y0 + 1) & m) * size;
    const a = data[(ya + xa) * 4 + ch];
    const b = data[(ya + xb) * 4 + ch];
    const c = data[(yb + xa) * 4 + ch];
    const d = data[(yb + xb) * 4 + ch];
    const top = a + (b - a) * fx;
    return (top + (c + (d - c) * fx - top) * fy) / 255;
  };
}

// What never changes for a rice hill: the field colour beneath it (which it
// fades into with distance) and its patchiness. Mirrors fieldColor() in FIELD.
function fieldAttrs(inst, S) {
  const n = inst.length / 4;
  const out = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const x = inst[i * 4];
    const z = inst[i * 4 + 1];
    const n1 = S(x * 0.011 + 0.13, z * 0.011 + 0.71, 0);
    const n2 = S(x * 0.043 + 0.52, z * 0.043 + 0.29, 1);
    const n3 = S(x * 0.15 + 0.3, z * 0.15 + 0.9, 2);
    const k = smooth(0.55, 0.82, n1) * 0.45;
    const lift = 0.9 + 0.2 * n3;
    const r = 0.27 + 0.13 * n2;
    const g = 0.41 + 0.1 * n2;
    const b = 0.14 + 0.04 * n2;
    out[i * 4] = (r + (0.66 - r) * k) * lift;
    out[i * 4 + 1] = (g + (0.6 - g) * k) * lift;
    out[i * 4 + 2] = (b + (0.28 - b) * k) * lift;
    out[i * 4 + 3] = S(x * 0.02 + 7.3, z * 0.02 + 1.1, 1);
  }
  return out;
}

// ---------- GL helpers ----------
// Compile every program up front and let the driver build them in parallel;
// nothing is checked (which would make the page wait) until all are done.
async function programs(gl, defs) {
  const list = Object.entries(defs).map(([name, [vs, fs, varyings]]) => {
    const p = gl.createProgram();
    const sh = [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].map(([type, src]) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      gl.attachShader(p, s);
      return s;
    });
    if (varyings) gl.transformFeedbackVaryings(p, varyings, gl.INTERLEAVED_ATTRIBS);
    gl.linkProgram(p);
    return { name, p, sh };
  });
  const par = gl.getExtension('KHR_parallel_shader_compile');
  if (par) {
    while (!list.every(({ p }) => gl.getProgramParameter(p, par.COMPLETION_STATUS_KHR))) {
      if (gl.isContextLost()) throw new Error('WebGL context lost');
      await new Promise((r) => setTimeout(r, 16));
    }
  }
  const out = {};
  for (const { name, p, sh } of list) {
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      throw new Error(sh.map((s) => gl.getShaderInfoLog(s)).join('\n') + gl.getProgramInfoLog(p));
    }
    for (const s of sh) {
      gl.detachShader(p, s);
      gl.deleteShader(s);
    }
    const u = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const uname = gl.getActiveUniform(p, i).name;
      u[uname] = gl.getUniformLocation(p, uname);
    }
    out[name] = { p, u };
  }
  return out;
}

// src: an image or canvas (premultiplied on upload), or raw RGBA bytes
// { data, w, h } already in the form the shaders expect.
function texture(gl, src, { wrap = gl.CLAMP_TO_EDGE, aniso = null } = {}) {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  if (src.data) {
    const bytes = src.data instanceof Uint8Array ? src.data : new Uint8Array(src.data.buffer, src.data.byteOffset, src.data.byteLength);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, src.w, src.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
  } else {
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
  }
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 8);
  gl.generateMipmap(gl.TEXTURE_2D);
  return t;
}

function buffer(gl, target, data) {
  const b = gl.createBuffer();
  gl.bindBuffer(target, b);
  gl.bufferData(target, data, gl.STATIC_DRAW);
  return b;
}

function quadVao(gl, corners) {
  // corners: top-left, top-right, bottom-right, bottom-left
  const v = [];
  const uv = [[0, 0], [1, 0], [1, 1], [0, 1]];
  corners.forEach((c, i) => v.push(c[0], c[1], c[2], uv[i][0], uv[i][1]));
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  buffer(gl, gl.ARRAY_BUFFER, new Float32Array(v));
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, 12);
  buffer(gl, gl.ELEMENT_ARRAY_BUFFER, new Uint16Array([0, 1, 2, 0, 2, 3]));
  gl.bindVertexArray(null);
  return vao;
}

// A panorama layer at distance D, mapped so it lines up exactly as in the photo.
function panoCard(gl, D, yTop, yBottom) {
  const m = (D * TAN_REF) / 640;
  const xl = (X0 - 640) * m;
  const xr = (X1 - 640) * m;
  const yt = CAM_H + (HORIZON - yTop) * m;
  const yb = CAM_H + (HORIZON - yBottom) * m;
  return quadVao(gl, [[xl, yt, -D], [xr, yt, -D], [xr, yb, -D], [xl, yb, -D]]);
}

// Cloud-shadow and leaf-rustle settings for a panorama layer at distance D,
// scaled so shadows match the field's (noise units per metre) and rustle is in photo pixels.
function cardShadow(D, layer, strength, rustlePx) {
  const m = (D * TAN_REF) / 640;
  const w = (X1 - X0) * m;
  const h = (layer.yBottom - layer.yTop) * m;
  return [w * 0.0032, h / w, strength, rustlePx / (X1 - X0)];
}

// One rice hill: leaves and drooping panicles as ribbons, shaped in the vertex shader.
function clump(nLeaf, nPan, seg) {
  const v = [];
  const idx = [];
  let base = 0;
  const add = (blade, kind, s) => {
    for (let i = 0; i <= s; i++) v.push(blade, i / s, -1, kind, blade, i / s, 1, kind);
    for (let i = 0; i < s; i++) {
      const a = base + i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    base += (s + 1) * 2;
  };
  for (let b = 0; b < nLeaf; b++) add(b, 0, seg);
  for (let b = 0; b < nPan; b++) add(b + nLeaf, 1, seg + 3);
  return { v: new Float32Array(v), idx: new Uint16Array(idx) };
}

// Instanced rice: shared hill geometry plus, per hill, its placement (1), fixed
// colour inputs (2) and this frame's wind (3). A second VAO feeds the wind pass.
function riceMesh(gl, [nLeaf, nPan, seg], width) {
  const g = clump(nLeaf, nPan, seg);
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  buffer(gl, gl.ARRAY_BUFFER, g.v);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
  buffer(gl, gl.ELEMENT_ARRAY_BUFFER, g.idx);
  const inst = gl.createBuffer();
  const stat = gl.createBuffer();
  const wind = gl.createBuffer();
  for (const [loc, buf, size] of [[1, inst, 4], [2, stat, 4], [3, wind, 3]]) {
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(loc, 1);
  }
  gl.bindVertexArray(null);
  const tfVao = gl.createVertexArray();
  gl.bindVertexArray(tfVao);
  gl.bindBuffer(gl.ARRAY_BUFFER, inst);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
  gl.bindVertexArray(null);
  gl.bindBuffer(gl.ARRAY_BUFFER, null);
  return { vao, tfVao, inst, stat, wind, count: g.idx.length, n: 0, width };
}

function plant(seed, zMin, zMax, sp, tanL, tanR) {
  const r = rng(seed);
  const out = [];
  for (let z = zMin; z < zMax; z += sp) {
    const xa = z * tanL - 1.4;
    const xb = z * tanR + 1.4;
    for (let x = Math.floor(xa / sp) * sp; x <= xb; x += sp) {
      out.push(x + (r() - 0.5) * sp * 0.6, -(z + (r() - 0.5) * sp * 0.8), r(), 0.9 + r() * 0.22);
    }
  }
  return new Float32Array(out);
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

// ---------- painted layers ----------
const PALM_A = { seed: 3, trunk: 0.5, lean: 0.03, bow: -0.02, base: 22, top: 15, fronds: 13, spread: 0.3, droop: 0.9, len: 0.36, leaf: 0.075 };
const PALM_B = { seed: 9, trunk: 0.34, lean: -0.05, bow: 0.03, base: 26, top: 18, fronds: 15, spread: 0.12, droop: 1.5, len: 0.42, leaf: 0.085 };

// Paint off the main thread when the browser can, so the page stays responsive
// on slow phones; the worker hands back premultiplied pixels.
function paintInWorker(maxW) {
  return new Promise((resolve, reject) => {
    if (typeof OffscreenCanvas === 'undefined' || typeof Worker === 'undefined') {
      reject(new Error('no OffscreenCanvas'));
      return;
    }
    let worker;
    try {
      worker = new Worker(new URL('./hero-paint.worker.js', import.meta.url), { type: 'module' });
    } catch (e) {
      reject(e);
      return;
    }
    const finish = (fn, value) => {
      worker.terminate();
      fn(value);
    };
    worker.onmessage = ({ data }) => (data && data.ok ? finish(resolve, data) : finish(reject, new Error(data && data.error)));
    worker.onerror = (e) => {
      e.preventDefault();
      finish(reject, new Error('paint worker failed'));
    };
    worker.onmessageerror = () => finish(reject, new Error('paint worker message failed'));
    worker.postMessage({ maxW, palms: [PALM_A, PALM_B] });
  });
}

const breathe = () => new Promise((r) => setTimeout(r, 0));

// Fallback: paint on the page, in steps, yielding between them.
async function paintOnPage(maxW) {
  await breathe();
  const hills = paintHills(maxW);
  await breathe();
  const trees = paintTreeline(maxW);
  await breathe();
  const palms = [paintPalm(PALM_A), paintPalm(PALM_B)];
  await breathe();
  const noise = makeNoise();
  return {
    far: hills.far,
    near: hills.near,
    trees: trees.cv,
    palms,
    noise: { data: noise.data, w: noise.size, h: noise.size },
    hills: { yTop: hills.yTop, yBottom: hills.yBottom },
    treeline: { yTop: trees.yTop, yBottom: trees.yBottom },
  };
}

export async function start(hero) {
  const cv = hero.querySelector('canvas');
  const sunEl = hero.querySelector('.sun');
  const gl = cv.getContext('webgl2', { antialias: true, alpha: false, stencil: false, powerPreference: 'default' });
  if (!gl) return false;

  const tierName = deviceTier(gl);
  const tier = TIERS[tierName];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const finePointer = matchMedia('(hover: hover) and (pointer: fine)');

  // Canvas resolution: the screen's, up to 1.75x, within the device's pixel budget.
  const baseDpr = (w, h) => {
    const dev = window.devicePixelRatio || 1;
    return Math.max(Math.min(dev, 1), Math.min(dev, 1.75, Math.sqrt(tier.budget / Math.max(1, w * h))));
  };

  // Panorama textures just big enough to stay sharp on this screen.
  const rect0 = hero.getBoundingClientRect();
  const hfov0 = parseFloat(getComputedStyle(hero).getPropertyValue('--hfov')) || 58;
  const visRef0 = (1280 * Math.tan((hfov0 * Math.PI) / 360)) / TAN_REF;
  const need = ((X1 - X0) * Math.max(rect0.width, 360) * baseDpr(rect0.width, rect0.height)) / visRef0;
  const maxTex = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), TEX_SIZES.find((s) => s >= need * 1.15) || 8192);

  // Paint, load the logo, compile shaders and time the display all at once.
  const art = paintInWorker(maxTex).catch(() => paintOnPage(maxTex));
  const logoImg = loadImage('/img/icon-green.png');
  const frameMs = cadence();
  const P = await programs(gl, {
    sky: [SKY_VS, SKY_FS],
    card: [CARD_VS, CARD_FS],
    palm: [PALM_VS, PALM_FS],
    ground: [GROUND_VS, GROUND_FS],
    rice: [RICE_VS, RICE_FS],
    wind: [WIND_VS, WIND_FS, ['vWind']],
  });
  const A = await art;
  const logo = await logoImg;
  const period = await frameMs;
  if (gl.isContextLost()) return false;

  // Upload one texture per task, so no single step holds up the page.
  const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
  const tex = {};
  for (const [name, src, opts] of [
    ['noise', A.noise, { wrap: gl.REPEAT, aniso }],
    ['logo', logo],
    ['far', A.far],
    ['near', A.near],
    ['trees', A.trees],
    ['palmA', A.palms[0]],
    ['palmB', A.palms[1]],
  ]) {
    tex[name] = texture(gl, src, opts);
    await breathe();
  }
  if (gl.isContextLost()) return false;
  const sampleNoise = noiseSampler(A.noise);

  const emptyVao = gl.createVertexArray();
  const cards = [
    { vao: panoCard(gl, D_FAR, A.hills.yTop, A.hills.yBottom), tex: tex.far, haze: 0.42, shadow: cardShadow(D_FAR, A.hills, 0.12, 0) },
    { vao: panoCard(gl, D_NEAR, A.hills.yTop, A.hills.yBottom), tex: tex.near, haze: 0.24, shadow: cardShadow(D_NEAR, A.hills, 0.18, 0) },
    { vao: panoCard(gl, D_TREE, A.treeline.yTop, A.treeline.yBottom), tex: tex.trees, haze: 0.13, shadow: cardShadow(D_TREE, A.treeline, 0.2, 0.35) },
  ];

  // Palms placed where they stand in the photo: base pixel -> distance and offset.
  const palmAt = (px, py, h) => {
    const d = CAM_H / ((py - HORIZON) / PX_PER_RAD);
    return { base: [((px - 640) / PX_PER_RAD) * d, 0, -d], size: [h * 0.8, h] };
  };
  const palms = [
    { ...palmAt(100, 490, 3.1), tex: tex.palmB, phase: 1.7, haze: 0.05, crown: [0.5 + PALM_B.lean, PALM_B.trunk] },
    { ...palmAt(765, 476, 4.2), tex: tex.palmA, phase: 0.2, haze: 0.07, crown: [0.5 + PALM_A.lean, PALM_A.trunk] },
  ];
  const grid = [];
  const gIdx = [];
  const GX = 20;
  const GY = 26;
  for (let j = 0; j <= GY; j++) for (let i = 0; i <= GX; i++) grid.push(i / GX, j / GY);
  for (let j = 0; j < GY; j++)
    for (let i = 0; i < GX; i++) {
      const a = j * (GX + 1) + i;
      gIdx.push(a, a + 1, a + GX + 1, a + 1, a + GX + 2, a + GX + 1);
    }
  const palmVao = gl.createVertexArray();
  gl.bindVertexArray(palmVao);
  buffer(gl, gl.ARRAY_BUFFER, new Float32Array(grid));
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  buffer(gl, gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(gIdx));
  gl.bindVertexArray(null);

  const groundVao = gl.createVertexArray();
  gl.bindVertexArray(groundVao);
  buffer(gl, gl.ARRAY_BUFFER, new Float32Array([-600, 0, 600, 0, 600, -D_TREE - 2, -600, -D_TREE - 2]));
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  buffer(gl, gl.ELEMENT_ARRAY_BUFFER, new Uint16Array([0, 1, 2, 0, 2, 3]));
  gl.bindVertexArray(null);

  // Rice meshes for each density step, built when first needed.
  const meshCache = [];
  const meshesFor = (d) => meshCache[d] || (meshCache[d] = { near: riceMesh(gl, DENSITY[d].near, 1.0), far: riceMesh(gl, DENSITY[d].far, 1.45) });
  function setPlants(mesh, data) {
    mesh.n = data.length / 4;
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.inst);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.stat);
    gl.bufferData(gl.ARRAY_BUFFER, fieldAttrs(data, sampleNoise), gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.wind);
    gl.bufferData(gl.ARRAY_BUFFER, Math.max(1, mesh.n) * 12, gl.DYNAMIC_COPY);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
  }

  // ---------- layout & camera ----------
  const L = { w: 1, h: 1, dpr: 1, hz: 0.64, sx: 0, hfov: 58, P: new Float32Array(16), sunDir: [0, 0.3, -1], sunH: 100, plantKey: '' };
  const wind = norm([1, 0, 0.35]);
  let level = Math.min(LEVELS.length - 1, tier.level);
  let rice = meshesFor(LEVELS[level].density);
  let heroH = rect0.height;

  // Lower the horizon until the hills behind each line of copy sit clear of it.
  function fitHorizon(rect, tanH) {
    const cs = getComputedStyle(hero);
    let hz = (parseFloat(cs.getPropertyValue('--hz-min')) || 64) / 100;
    const visRef = (1280 * tanH) / TAN_REF;
    const pxPerRef = rect.width / visRef;
    for (const el of hero.querySelectorAll('.copy h1, .copy p, .copy .btn')) {
      const b = el.getBoundingClientRect();
      let rise = 0;
      for (let x = b.left; x <= b.right; x += 6) {
        const rx = 640 + ((x - rect.left) / rect.width - 0.5 - L.sx) * visRef;
        rise = Math.max(rise, HORIZON - Math.min(nearTop(rx), farTop(rx), treeTop(rx)));
      }
      hz = Math.max(hz, (b.bottom - rect.top + rise * pxPerRef + 18) / rect.height);
    }
    hz = Math.min(hz, 0.8);
    hero.style.setProperty('--hz', (hz * 100).toFixed(2));
    // On narrow screens the sun sits between the copy and the hills: keep it clear of both.
    const s = sunEl.getBoundingClientRect();
    const last = hero.querySelector('.copy .cta').getBoundingClientRect();
    if (s.left < last.right && s.top < last.bottom + 12) {
      hz = Math.min(0.8, hz + (last.bottom + 12 - s.top) / rect.height);
      hero.style.setProperty('--hz', (hz * 100).toFixed(2));
    }
    return hz;
  }

  function readLayout() {
    const cs = getComputedStyle(hero);
    L.sx = parseFloat(cs.getPropertyValue('--sx')) || 0;
    L.hfov = parseFloat(cs.getPropertyValue('--hfov')) || 58;
    const rect = hero.getBoundingClientRect();
    heroH = rect.height;
    const tanH = Math.tan((L.hfov * Math.PI) / 360);
    L.hz = fitHorizon(rect, tanH);
    const lv = LEVELS[level];
    L.dpr = baseDpr(rect.width, rect.height) * lv.scale;
    L.w = Math.max(1, Math.round(rect.width * L.dpr));
    L.h = Math.max(1, Math.round(rect.height * L.dpr));
    // Setting a canvas size clears it, even to the same value: only when it changes.
    if (cv.width !== L.w) cv.width = L.w;
    if (cv.height !== L.h) cv.height = L.h;
    const aspect = L.w / L.h;
    const tanV = tanH / aspect;
    const near = 0.1;
    const far = 2500;
    const p = L.P;
    p.fill(0);
    p[0] = 1 / tanH;
    p[5] = 1 / tanV;
    p[8] = -2 * L.sx;
    p[9] = 2 * L.hz - 1;
    p[10] = (far + near) / (near - far);
    p[11] = -1;
    p[14] = (2 * far * near) / (near - far);

    // Sun: aim the logo at the anchor element, as seen from the resting camera.
    const s = sunEl.getBoundingClientRect();
    const ax = ((s.left + s.width / 2 - rect.left) / rect.width) * 2 - 1;
    const ay = 1 - ((s.top + s.height / 2 - rect.top) / rect.height) * 2;
    const vx = (ax + p[8]) / p[0];
    const vy = (ay + p[9]) / p[5];
    L.sunDir = norm([vx, vy, -1]);
    L.sunH = s.height * L.dpr;

    // Plant only what the camera can see (plus room for parallax).
    rice = meshesFor(lv.density);
    const tanL = (-1 + p[8]) / p[0] - 0.08;
    const tanR = (1 + p[8]) / p[0] + 0.08;
    const key = `${lv.density}|${tanL.toFixed(2)}|${tanR.toFixed(2)}`;
    if (key !== L.plantKey) {
      L.plantKey = key;
      const D = DENSITY[lv.density];
      setPlants(rice.near, plant(1, 1.1, 10, D.nearSp, tanL, tanR));
      setPlants(rice.far, plant(2, 10, 30, D.farSp, tanL, tanR));
    }
  }

  // ---------- input ----------
  const look = { x: 0, y: 0, tx: 0, ty: 0 };
  let scrollP = 0;
  const onPointer = (e) => {
    if (e.pointerType !== 'mouse') return;
    look.tx = (e.clientX / window.innerWidth) * 2 - 1;
    look.ty = (e.clientY / window.innerHeight) * 2 - 1;
  };
  const onScroll = () => {
    scrollP = Math.min(1, Math.max(0, window.scrollY / Math.max(1, heroH)));
  };
  window.addEventListener('pointermove', onPointer, { passive: true });
  window.addEventListener('scroll', onScroll, { passive: true });

  // ---------- draw ----------
  const TARGET = [0, CAM_H, -40];
  const UP = [0, 1, 0];
  const V = new Float32Array(16);
  const VP = new Float32Array(16);
  const eye = [0, CAM_H, 0];
  const sunPx = [0, 0, 0];
  let time = 18;

  function draw() {
    eye[0] = look.x * 0.12;
    eye[1] = CAM_H - look.y * 0.05 + scrollP * 0.35;
    const f = norm(sub(TARGET, eye));
    const r = norm(cross(f, UP));
    const u = cross(r, f);
    V[0] = r[0]; V[1] = u[0]; V[2] = -f[0]; V[3] = 0;
    V[4] = r[1]; V[5] = u[1]; V[6] = -f[1]; V[7] = 0;
    V[8] = r[2]; V[9] = u[2]; V[10] = -f[2]; V[11] = 0;
    V[12] = -dot(r, eye); V[13] = -dot(u, eye); V[14] = dot(f, eye); V[15] = 1;
    mulInto(VP, L.P, V);
    const p = L.P;

    // Sun on screen, in device pixels.
    const sd = L.sunDir;
    const sf = dot(sd, f);
    sunPx[0] = (((p[0] * dot(sd, r)) / sf - p[8]) * 0.5 + 0.5) * L.w;
    sunPx[1] = (((p[5] * dot(sd, u)) / sf - p[9]) * 0.5 + 0.5) * L.h;
    sunPx[2] = L.sunH;

    gl.viewport(0, 0, L.w, L.h);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.clearColor(HAZE[0], HAZE[1], HAZE[2], 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, tex.noise);

    // Wind and cloud shade for every rice hill, once per frame.
    gl.useProgram(P.wind.p);
    let U = P.wind.u;
    gl.uniform1i(U.uNoise, 0);
    gl.uniform2f(U.uWind, wind[0], wind[2]);
    gl.uniform1f(U.uTime, time);
    gl.enable(gl.RASTERIZER_DISCARD);
    for (const m of [rice.near, rice.far]) {
      if (!m.n) continue;
      gl.bindVertexArray(m.tfVao);
      gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, m.wind);
      gl.beginTransformFeedback(gl.POINTS);
      gl.drawArrays(gl.POINTS, 0, m.n);
      gl.endTransformFeedback();
    }
    gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, null);
    gl.disable(gl.RASTERIZER_DISCARD);

    // Opaque layers nearest first, so pixels hidden behind rice are never shaded.
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LESS);

    // Rice.
    gl.useProgram(P.rice.p);
    U = P.rice.u;
    gl.uniformMatrix4fv(U.uVP, false, VP);
    gl.uniform3fv(U.uCam, eye);
    gl.uniform3fv(U.uSun, sd);
    gl.uniform3fv(U.uHaze, HAZE);
    gl.uniform2f(U.uWind, wind[0], wind[2]);
    gl.uniform2fv(U.uFade, FADE);
    gl.uniform1f(U.uTime, time);
    for (const m of [rice.near, rice.far]) {
      if (!m.n) continue;
      gl.uniform1f(U.uWidth, m.width);
      gl.bindVertexArray(m.vao);
      gl.drawElementsInstanced(gl.TRIANGLES, m.count, gl.UNSIGNED_SHORT, 0, m.n);
    }

    // Palms.
    gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    gl.useProgram(P.palm.p);
    U = P.palm.u;
    gl.uniformMatrix4fv(U.uVP, false, VP);
    gl.uniform3fv(U.uHaze, HAZE);
    gl.uniform1f(U.uTime, time);
    gl.uniform1i(U.uTex, 0);
    gl.bindVertexArray(palmVao);
    for (const pm of palms) {
      gl.bindTexture(gl.TEXTURE_2D, pm.tex);
      gl.uniform3fv(U.uBase, pm.base);
      gl.uniform2fv(U.uSize, pm.size);
      gl.uniform2fv(U.uCrown, pm.crown);
      gl.uniform1f(U.uPhase, pm.phase);
      gl.uniform1f(U.uAmt, pm.haze);
      gl.drawElements(gl.TRIANGLES, gIdx.length, gl.UNSIGNED_SHORT, 0);
    }
    gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);

    // Field.
    gl.useProgram(P.ground.p);
    U = P.ground.u;
    gl.uniformMatrix4fv(U.uVP, false, VP);
    gl.uniform3fv(U.uCam, eye);
    gl.uniform3fv(U.uHaze, HAZE);
    gl.uniform2fv(U.uFade, FADE);
    gl.uniform1f(U.uTime, time);
    gl.bindTexture(gl.TEXTURE_2D, tex.noise);
    gl.uniform1i(U.uNoise, 0);
    gl.bindVertexArray(groundVao);
    gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);

    // Sky, on the far plane: only where nothing nearer was drawn.
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(false);
    gl.useProgram(P.sky.p);
    U = P.sky.u;
    gl.uniform3fv(U.uRight, r);
    gl.uniform3fv(U.uUp, u);
    gl.uniform3fv(U.uFwd, f);
    gl.uniform3fv(U.uSun, sd);
    gl.uniform3fv(U.uSunPx, sunPx);
    gl.uniform3fv(U.uHaze, HAZE);
    gl.uniform4f(U.uProj, p[0], p[5], p[8], p[9]);
    gl.uniform1f(U.uTime, time);
    gl.uniform1i(U.uNoise, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, tex.logo);
    gl.uniform1i(U.uLogo, 1);
    gl.bindVertexArray(emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // Hills and tree line, far to near, blended over the sky and behind the field.
    gl.depthFunc(gl.LESS);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(P.card.p);
    U = P.card.u;
    gl.uniformMatrix4fv(U.uVP, false, VP);
    gl.uniform3fv(U.uHaze, HAZE);
    gl.uniform1f(U.uTime, time);
    gl.uniform1i(U.uTex, 0);
    gl.uniform1i(U.uNoise, 1);
    gl.bindTexture(gl.TEXTURE_2D, tex.noise);
    gl.activeTexture(gl.TEXTURE0);
    for (const c of cards) {
      gl.bindTexture(gl.TEXTURE_2D, c.tex);
      gl.uniform1f(U.uAmt, c.haze);
      gl.uniform4fv(U.uShadow, c.shadow);
      gl.bindVertexArray(c.vao);
      gl.drawElements(gl.TRIANGLES, 6, gl.UNSIGNED_SHORT, 0);
    }
    gl.disable(gl.BLEND);
    gl.depthMask(true);
    gl.bindVertexArray(null);
  }

  // ---------- loop ----------
  // Drawing is paced to about 60 fps (30 on the lowest steps) whatever the
  // display's refresh rate. If frames keep arriving late, the governor steps
  // the quality down; if even the last step is too much, the scene holds still.
  const still = tierName === 'still';
  let running = false;
  let visible = true;
  let raf = 0;
  let lost = false;
  let frozen = false;
  let relayout = false;
  let lastDraw = 0;
  let warm = 0;
  let ema = 0;
  let strain = 0;
  let settle = 0;

  function govern(ft, target, now) {
    // Ignore stalls (tab switches, busy page) and the first frames while the GPU warms up.
    if (ft > 250 || ++warm < 15) return;
    ema = ema ? ema + (ft - ema) * 0.1 : ft;
    strain = ema > target * 1.25 ? strain + ft : 0;
    if (strain < 900 || now < settle) return;
    const ratio = ema / target;
    strain = 0;
    warm = 0;
    ema = 0;
    settle = now + 1000;
    if (level === LEVELS.length - 1) {
      frozen = true;
      pause();
      return;
    }
    level = Math.min(LEVELS.length - 1, level + (ratio > 2.2 ? 2 : 1));
    relayout = true;
  }

  function tick(now) {
    raf = 0;
    if (!running) return;
    raf = requestAnimationFrame(tick);
    const target = Math.max(1000 / LEVELS[level].fps, period);
    const since = lastDraw ? now - lastDraw : target;
    if (GOVERN && since < target - period * 0.6) return;
    lastDraw = now;
    time += Math.min(0.1, since / 1000);
    if (!finePointer.matches) {
      look.tx = Math.sin(time * 0.11) * 0.6;
      look.ty = Math.sin(time * 0.083) * 0.3;
    }
    const k = 1 - Math.exp(-Math.min(0.1, since / 1000) * 2.2);
    look.x += (look.tx - look.x) * k;
    look.y += (look.ty - look.y) * k;
    if (relayout) {
      relayout = false;
      readLayout();
    }
    draw();
    if (GOVERN) govern(since, target, now);
  }
  // Still frames (reduced motion, software rendering, or a device that could
  // not keep up) are drawn again only when the layout changes.
  let shown = '';
  function drawStill() {
    const key = `${L.w}x${L.h}|${L.hz}|${L.sx}|${L.hfov}|${level}`;
    if (key === shown) return;
    shown = key;
    draw();
  }
  function play() {
    if (lost) return;
    if (reduced.matches || still || frozen) {
      pause();
      drawStill();
      return;
    }
    if (running || !visible || document.hidden) return;
    running = true;
    lastDraw = 0;
    warm = 0;
    ema = 0;
    strain = 0;
    raf = requestAnimationFrame(tick);
  }
  function pause() {
    running = false;
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  }

  readLayout();
  drawStill();
  hero.classList.add('is-live');

  let resizeTimer = 0;
  new ResizeObserver(() => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (lost) return;
      readLayout();
      if (running) draw();
      else drawStill();
    }, 60);
  }).observe(hero);
  new IntersectionObserver((en) => {
    visible = en[0].isIntersecting;
    if (visible) play();
    else pause();
  }).observe(hero);
  document.addEventListener('visibilitychange', () => (document.hidden ? pause() : play()));
  reduced.addEventListener('change', () => {
    pause();
    play();
  });
  cv.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    lost = true;
    pause();
    hero.classList.remove('is-live');
  });
  play();
  return true;
}
