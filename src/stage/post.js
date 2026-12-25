import * as THREE from "three";
import { compiled } from "./driver.js";

// Everything between the scene and the screen.
//
// The scene is drawn once into a multisampled half-float target, so a light can
// be forty times brighter than white and still mean something. The glow is that
// same picture shrunk six times and added back on the way up. There is no
// threshold to tune: bright things glow because they are bright, and a
// photograph on a screen in the scene does not, because it is not.

const VERT = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const DOWN = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D tMap;
  uniform vec2 uTexel, uPart;
  uniform float uFirst;
  vec3 s(vec2 o) { return min(texture2D(tMap, min(vUv * uPart + o * uTexel, uPart - uTexel * 0.5)).rgb, vec3(64.0)); }
  float w(vec3 c) { return 1.0 / (1.0 + max(c.r, max(c.g, c.b))); }
  void main() {
    vec3 a = s(vec2(-2, 2)), b = s(vec2(0, 2)), c = s(vec2(2, 2));
    vec3 d = s(vec2(-2, 0)), e = s(vec2(0, 0)), f = s(vec2(2, 0));
    vec3 g = s(vec2(-2, -2)), h = s(vec2(0, -2)), i = s(vec2(2, -2));
    vec3 j = s(vec2(-1, 1)), k = s(vec2(1, 1)), l = s(vec2(-1, -1)), m = s(vec2(1, -1));
    vec3 q0 = (a + b + d + e) * 0.25, q1 = (b + c + e + f) * 0.25;
    vec3 q2 = (d + e + g + h) * 0.25, q3 = (e + f + h + i) * 0.25, q4 = (j + k + l + m) * 0.25;
    if (uFirst > 0.5) {
      // one bright pixel must not become a flickering ball of light
      float w0 = w(q0) * 0.125, w1 = w(q1) * 0.125, w2 = w(q2) * 0.125, w3 = w(q3) * 0.125, w4 = w(q4) * 0.5;
      gl_FragColor = vec4((q0 * w0 + q1 * w1 + q2 * w2 + q3 * w3 + q4 * w4) / (w0 + w1 + w2 + w3 + w4), 1.0);
    } else {
      gl_FragColor = vec4((q0 + q1 + q2 + q3) * 0.125 + q4 * 0.5, 1.0);
    }
  }
`;

const UP = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D tMap;
  uniform vec2 uTexel;
  uniform float uGain;
  void main() {
    vec3 s = texture2D(tMap, vUv).rgb * 4.0;
    s += (texture2D(tMap, vUv + vec2(uTexel.x, 0.0)).rgb + texture2D(tMap, vUv - vec2(uTexel.x, 0.0)).rgb
        + texture2D(tMap, vUv + vec2(0.0, uTexel.y)).rgb + texture2D(tMap, vUv - vec2(0.0, uTexel.y)).rgb) * 2.0;
    s += texture2D(tMap, vUv + uTexel).rgb + texture2D(tMap, vUv - uTexel).rgb
       + texture2D(tMap, vUv + vec2(uTexel.x, -uTexel.y)).rgb + texture2D(tMap, vUv + vec2(-uTexel.x, uTexel.y)).rgb;
    gl_FragColor = vec4(s / 16.0 * uGain, 1.0);
  }
`;

// Whether the sun is out is asked of the picture itself: a planet, a wing and
// a gate all put it out the same way, and none of them has to be told about it.
const GRADE_VERT = /* glsl */ `
  varying vec2 vUv; varying float vOut;
  uniform sampler2D tScene; uniform vec2 uPart, uSize; uniform vec3 uSun;
  void main() {
    vUv = uv;
    vOut = 0.0;
    if (uSun.z > 0.0) {
      for (int i = 0; i < 13; i++) {
        float a = float(i) * 2.39996, r = 0.0165 * sqrt(float(i) / 13.0);
        vec2 p = uSun.xy + vec2(cos(a) * uSize.y / uSize.x, sin(a)) * r;
        if (p == clamp(p, 0.0, 1.0)) vOut += smoothstep(0.8, 16.0, textureLod(tScene, p * uPart, 0.0).g);
      }
      vOut /= 13.0;
    }
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const GRADE = /* glsl */ `
  varying vec2 vUv; varying float vOut;
  uniform sampler2D tScene, tBloom;
  uniform vec2 uSize, uPart;
  uniform float uBloom, uExposure, uTime, uSpeed, uFade, uVignette, uRim;
  uniform vec4 uScrim;      // direction xy, start, end
  uniform float uScrimAmount;
  uniform vec3 uLift;       // and where at the bottom it lets go: from, to, how much
  uniform vec3 uSun;        // screen xy, strength
  uniform vec3 uSunTint, uFlashTint;
  uniform vec3 uBurst;      // screen xy, age 0..1; nothing when it is 0
  uniform vec2 uTrail[14];  // where the pointer has been, newest first
  uniform vec3 uTrailTint;
  uniform float uTrailOn, uTrailPx;
  uniform vec2 uLeap;       // how closed the light is, which way we are going

  // Khronos neutral: leaves everything below three quarters alone, so a brand
  // colour in the scene is the same colour it is in the stylesheet.
  vec3 neutral(vec3 c) {
    const float start = 0.8 - 0.04, desat = 0.15;
    float x = min(c.r, min(c.g, c.b));
    float off = x < 0.08 ? x - 6.25 * x * x : 0.04;
    c -= off;
    float peak = max(c.r, max(c.g, c.b));
    if (peak < start) return c;
    float d = 1.0 - start;
    float np = 1.0 - d * d / (peak + d - start);
    c *= np / peak;
    float g = 1.0 - 1.0 / (desat * (peak - np) + 1.0);
    return mix(c, vec3(np), g);
  }
  float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  float soft(vec2 p) {
    vec2 i = floor(p), f = p - i;
    f *= f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y);
  }
  // the picture may be smaller than the target it is in
  vec3 seen(vec2 p) { return texture2D(tScene, min(clamp(p, 0.0, 1.0) * uPart, uPart - 0.5 / uSize)).rgb; }

  float hex(vec2 p) { p = abs(p); return max(p.x * 0.866 + p.y * 0.5, p.y); }

  // What a lens does with a sun in it.
  vec3 flare() {
    vec2 asp = vec2(uSize.x / uSize.y, 1.0), d = (vUv - uSun.xy) * asp;
    float r = length(d) + 1e-4;
    vec3 f = uSunTint * (0.0019 / (r * r + 0.0024)) * 0.20;
    // seven blades make fourteen rays, and no two of them are as long
    if (r < 0.62) for (int i = 0; i < 7; i++) {
      float k = float(i), a = k * 0.44879895 + 0.20, len = 6.0 + 13.0 * fract(k * 0.618 + 0.17);
      vec2 q = vec2(cos(a), sin(a));
      float across = abs(d.x * q.y - d.y * q.x), along = abs(dot(d, q));
      f += vec3(1.0, 0.93, 0.98) * exp(-across * 620.0) * (0.022 / (along + 0.022)) * exp(-along * len * vec3(0.80, 1.0, 1.16)) * 1.25;
    }
    // the long one is the front element, and it is always level
    f += vec3(0.62, 0.74, 1.0) * exp(-abs(d.y) * 460.0) * exp(-abs(d.x) * 4.6) * 0.62;
    f += vec3(0.26, 0.42, 1.0) * exp(-abs(d.y) * 70.0) * exp(-abs(d.x) * 3.4) * 0.09;
    // a rainbow round it, broken where the blades are
    vec3 ring = (vec3(r) - vec3(0.318, 0.305, 0.292)) * 62.0;
    if (abs(r - 0.305) < 0.06) f += exp(-ring * ring) * vec3(1.0, 0.62, 1.0) * 0.022 * (0.55 + 0.45 * sin(atan(d.y, d.x) * 7.0 + 1.1));
    // and the same sun again, thrown back by every surface inside
    vec2 axis = (0.5 - uSun.xy) * asp, side = normalize(axis + 1e-5);
    if (abs(d.x * side.y - d.y * side.x) < 0.10) for (int i = 0; i < 6; i++) {
      float k = float(i), at = i == 0 ? -0.34 : 0.30 + 0.31 * k + 0.07 * sin(k * 5.0), s = 0.014 + 0.062 * fract(k * 0.381 + 0.62);
      vec2 p = d - axis * at;
      vec3 e = hex(p) / (s * vec3(1.06, 1.0, 0.94));
      vec3 disc = smoothstep(vec3(1.0), vec3(0.93), e) * (0.28 + 0.72 * e * e * e);
      f += disc * mix(vec3(0.10, 0.62, 1.0), vec3(1.0, 0.18, 0.78), fract(k * 0.61)) * (0.0135 / (0.35 + s * 16.0));
    }
    return f;
  }

  // Between two places on the page: light drawn out into threads. It has to be
  // opaque when it closes, because the scenery is changed behind it.
  vec3 tunnel(vec2 p) {
    float r = length(p) + 1e-3, a = atan(p.y, p.x) * 0.15915494;
    vec3 c = mix(vec3(0.020, 0.012, 0.075), vec3(0.105, 0.020, 0.200), smoothstep(0.05, 0.85, r));
    for (int i = 0; i < 4; i++) {
      float n = 64.0 + 58.0 * float(i), g = a * n + float(i) * 0.37 * n;
      float id = mod(floor(g), n), f = fract(g) - 0.5;
      float h = hash(vec2(id, float(i) * 9.0 + 1.0)), h2 = hash(vec2(id * 1.7, float(i) * 5.0 + 3.0));
      float s = fract((0.16 + 0.10 * h2) / r + uTime * uLeap.y * (1.1 + 1.5 * h) + h2 * 9.0);
      float thread = exp(-f * f * 22.0) * smoothstep(0.0, 0.22, s) * smoothstep(1.0, 0.45, s) * smoothstep(0.30, 0.62, h);
      vec3 tone = h2 < 0.42 ? vec3(0.05, 0.72, 1.0) : (h2 < 0.80 ? vec3(1.0, 0.10, 0.62) : vec3(0.85, 0.80, 1.0));
      c += tone * thread * smoothstep(0.02, 0.42, r) * (1.5 - 0.22 * float(i));
    }
    return c + vec3(0.62, 0.50, 1.0) * (0.020 / (r * r + 0.020)) * 1.1;
  }

  void main() {
    vec2 at = vUv;
    vec2 asp = vec2(uSize.x / uSize.y, 1.0);
    // a wave going out through space, and the picture bending as it passes
    float front = 0.0, off = 0.0;
    vec2 way = vec2(1.0, 0.0);
    if (uBurst.z > 0.0) {
      vec2 d = (vUv - uBurst.xy) * asp;
      float r = length(d) + 1e-4;
      way = d / r;
      // no two sides of it run quite alike
      front = pow(uBurst.z, 0.72) * 2.1 * (1.0 + 0.05 * (soft(way * 2.3 + 7.0) - 0.5));
      off = r - front;
      float x = off / (0.030 + 0.075 * uBurst.z);
      at += way / asp * x * exp(-x * x) * pow(1.0 - uBurst.z, 1.4) * 0.085;
    }
    vec2 c = at - 0.5;
    float r2 = dot(c, c);
    vec3 col;
    // The frame smears outwards when the ship really moves. Standing still is
    // the same sum with nothing in it: two formulas would make every edge near
    // the corners jump each time the page is touched.
    float amt = uSpeed * 0.15 * smoothstep(0.02, 0.42, r2);
    float ca = 0.0050 * r2 + amt * 0.07;
    if (amt > 0.0002) {
      col = vec3(0.0);
      float j = hash(gl_FragCoord.xy + fract(uTime) * 37.0);
      for (int i = 0; i < 8; i++) {
        float k = 1.0 - amt * (float(i) + j) / 8.0;
        col += vec3(seen(0.5 + c * (k + ca)).r, seen(0.5 + c * k).g, seen(0.5 + c * (k - ca)).b);
      }
      col /= 8.0;
    } else col = vec3(seen(at + c * ca).r, seen(at).g, seen(at - c * ca).b);
    // each level was added to the one above it; this is what they add up to
    vec3 glow = texture2D(tBloom, vUv).rgb * GLOW_NORM;
    col = mix(col, glow, uBloom);

    float sun = uSun.z * vOut;
    if (sun > 0.001) col += flare() * sun;

    // darken the side the words are on
    float s = smoothstep(uScrim.z, uScrim.w, dot(vUv, uScrim.xy));
    s = max(s, uLift.z * (1.0 - smoothstep(uLift.x, uLift.y, vUv.y)));
    col *= 1.0 - uScrimAmount * (1.0 - s);

    col *= 1.0 - uVignette * smoothstep(0.10, 0.62, r2);
    if (uLeap.x > 0.0) col = mix(col, tunnel((vUv - 0.5) * asp), smoothstep(0.22, 0.96, uLeap.x));

    // The light the pointer drags behind it. It is a torch and not a sticker:
    // most of it is what the gas and the ship send back.
    if (uTrailOn > 0.0) {
      float g = 0.0;
      for (int i = 0; i < 14; i++) {
        float k = float(i);
        vec2 d = (vUv - uTrail[i]) * asp;
        float R = (210.0 - 11.5 * k) * uTrailPx;
        g += (1.0 - k / 14.0) * exp(-dot(d, d) / (R * R) * 3.4);
      }
      g = (1.0 - exp(-g * 0.6)) * uTrailOn;
      col += uTrailTint * g * (0.085 + 2.0 * min(dot(col, vec3(0.35, 0.45, 0.20)), 0.35));
    }

    // the edge of a gate going past on every side
    col += uFlashTint * uRim * (0.012 + 1.05 * smoothstep(0.12, 0.52, r2));
    if (uBurst.z > 0.0) {
      vec2 d = (vUv - uBurst.xy) * asp;
      float r = length(d), left = 1.0 - uBurst.z;
      float grain = soft(way * 4.0 + 3.0), hair = soft(way * 31.0 + 11.0) * soft(way * 9.0 + 5.0) * 1.3;
      hair *= hair;
      // the edge of it, thin and split into its colours, and what it drags along
      vec3 e = (off - vec3(0.7, 0.0, -0.7) * (0.004 + 0.012 * uBurst.z)) / (0.0032 + 0.012 * uBurst.z);
      col += mix(uFlashTint, vec3(1.0), 0.5) * exp(-e * e) * (0.25 + 1.3 * grain * grain) * pow(left, 1.4) * 1.5;
      float behind = off < 0.0 ? exp(off / (0.05 + 0.20 * uBurst.z)) : 0.0;
      col += uFlashTint * behind * (0.05 + 0.75 * hair) * pow(left, 1.7);
      // the flash it began with: a white point, rays, and the line a lens draws
      float flash = pow(left, 5.0) * smoothstep(0.0, 0.03, uBurst.z);
      vec3 hot = mix(uFlashTint, vec3(1.0), 0.6);
      col += hot * flash * (2.6 / (1.0 + r * r * 420.0) + 0.16 * exp(-r * 5.0));
      col += mix(uFlashTint, vec3(1.0), 0.12) * flash * 2.2 * hair * exp(-r * 4.6);
      col += uFlashTint * flash * exp(-abs(d.y) * 130.0) * exp(-abs(d.x) * 1.9) * 1.1;
    }
    col = neutral(max(col * uExposure * uFade, 0.0));
    col = mix(col * 12.92, 1.055 * pow(max(col, vec3(0.0031308)), vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), col));
    // two dice, one level either way: gradients this dark band without it
    float n = hash(gl_FragCoord.xy + fract(uTime) * 61.0) + hash(gl_FragCoord.xy * 1.7 + fract(uTime) * 113.0) - 1.0;
    col += n * (1.35 / 255.0);
    gl_FragColor = vec4(col, 1.0);
  }
`;

// Multisampling averages before the exposure is applied, so the edge of a lamp
// comes out as a staircase anyway. This looks along what is left of each step
// and slides it over; everything that is not an edge goes through untouched.
const EDGES = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D tMap;
  uniform vec2 uTexel;
  float L(vec2 o) { return sqrt(dot(textureLod(tMap, vUv + o * uTexel, 0.0).rgb, vec3(0.299, 0.587, 0.114))); }
  float A(vec2 p) { return sqrt(dot(textureLod(tMap, p, 0.0).rgb, vec3(0.299, 0.587, 0.114))); }
  void main() {
    vec4 here = textureLod(tMap, vUv, 0.0);
    float c = sqrt(dot(here.rgb, vec3(0.299, 0.587, 0.114)));
    float d = L(vec2(0, -1)), u = L(vec2(0, 1)), l = L(vec2(-1, 0)), r = L(vec2(1, 0));
    float hi = max(c, max(max(d, u), max(l, r))), lo = min(c, min(min(d, u), min(l, r))), range = hi - lo;
    if (range < max(0.045, hi * 0.125)) { gl_FragColor = here; return; }
    float dl = L(vec2(-1, -1)), ur = L(vec2(1, 1)), ul = L(vec2(-1, 1)), dr = L(vec2(1, -1));
    float du = d + u, lr = l + r, lc = dl + ul, dc = dl + dr, rc = dr + ur, uc = ur + ul;
    float eh = abs(-2.0 * l + lc) + abs(-2.0 * c + du) * 2.0 + abs(-2.0 * r + rc);
    float ev = abs(-2.0 * u + uc) + abs(-2.0 * c + lr) * 2.0 + abs(-2.0 * d + dc);
    bool flat_ = eh >= ev;
    float a = flat_ ? d : l, b = flat_ ? u : r;
    float ga = a - c, gb = b - c;
    bool first = abs(ga) >= abs(gb);
    float grad = 0.25 * max(abs(ga), abs(gb));
    float stepLen = flat_ ? uTexel.y : uTexel.x;
    float mean;
    if (first) { stepLen = -stepLen; mean = 0.5 * (a + c); } else mean = 0.5 * (b + c);
    vec2 at = vUv;
    if (flat_) at.y += stepLen * 0.5; else at.x += stepLen * 0.5;
    vec2 off = flat_ ? vec2(uTexel.x, 0.0) : vec2(0.0, uTexel.y);
    vec2 p1 = at - off, p2 = at + off;
    float e1 = A(p1) - mean, e2 = A(p2) - mean;
    bool r1 = abs(e1) >= grad, r2 = abs(e2) >= grad;
    float q = 1.0;
    for (int i = 0; i < 9; i++) {
      if (r1 && r2) break;
      q = i < 3 ? 1.0 : (i < 6 ? 2.0 : 4.0);
      if (!r1) { p1 -= off * q; e1 = A(p1) - mean; r1 = abs(e1) >= grad; }
      if (!r2) { p2 += off * q; e2 = A(p2) - mean; r2 = abs(e2) >= grad; }
    }
    float d1 = flat_ ? vUv.x - p1.x : vUv.y - p1.y, d2 = flat_ ? p2.x - vUv.x : p2.y - vUv.y;
    float shift = 0.5 - min(d1, d2) / (d1 + d2);
    if (((d1 < d2 ? e1 : e2) < 0.0) == (c < mean)) shift = 0.0;
    float s = clamp(abs((2.0 * (du + lr) + lc + rc) / 12.0 - c) / range, 0.0, 1.0);
    s = (3.0 - 2.0 * s) * s * s;
    shift = max(shift, s * s * 0.70);
    vec2 to = vUv;
    if (flat_) to.y += shift * stepLen; else to.x += shift * stepLen;
    gl_FragColor = textureLod(tMap, to, 0.0);
  }
`;

export function createPost(renderer, { samples = 4, levels = 6, edges = true } = {}) {
  const scene = new THREE.Scene();
  const cam = new THREE.Camera();
  const tri = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  tri.frustumCulled = false;
  scene.add(tri);

  const target = new THREE.WebGLRenderTarget(4, 4, {
    type: THREE.HalfFloatType,
    samples,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
  });
  const mips = Array.from(
    { length: levels },
    () => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false })
  );

  const plain = edges ? new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false }) : null;

  const make = (fragmentShader, uniforms, extra = {}) =>
    new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, ...extra });
  const whole = new THREE.Vector2(1, 1);
  const part = new THREE.Vector2(1, 1);
  const down = make(DOWN, { tMap: { value: null }, uTexel: { value: new THREE.Vector2() }, uPart: { value: whole }, uFirst: { value: 0 } });
  const up = make(
    UP,
    { tMap: { value: null }, uTexel: { value: new THREE.Vector2() }, uGain: { value: 1 } },
    { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendEquation: THREE.AddEquation, transparent: true }
  );
  const u = {
    tScene: { value: target.texture },
    tBloom: { value: mips[0].texture },
    uSize: { value: new THREE.Vector2(1, 1) },
    uPart: { value: part },
    uLeap: { value: new THREE.Vector2(0, 1) },
    uBloom: { value: 0.16 },
    uExposure: { value: 1 },
    uTime: { value: 0 },
    uSpeed: { value: 0 },
    uFade: { value: 1 },
    uVignette: { value: 0.55 },
    uBurst: { value: new THREE.Vector3() },
    uTrail: { value: Array.from({ length: 14 }, () => new THREE.Vector2(-9, -9)) },
    uTrailTint: { value: new THREE.Color(0, 0.8, 1) },
    uTrailOn: { value: 0 },
    uTrailPx: { value: 1 / 900 },
    uRim: { value: 0 },
    uFlashTint: { value: new THREE.Color(1, 1, 1) },
    uScrim: { value: new THREE.Vector4(1, 0, 0, 1) },
    uScrimAmount: { value: 0 },
    uLift: { value: new THREE.Vector3(0.10, 0.46, 0) },
    uSun: { value: new THREE.Vector3() },
    uSunTint: { value: new THREE.Color(1, 0.86, 0.95) },
  };
  let sum = 0.62;
  for (let i = levels - 2; i >= 0; i--) sum = 1 + sum * (i === levels - 2 ? 1 : 0.72);
  const grade = make(GRADE.replace("GLOW_NORM", (1 / sum).toFixed(5)), u, { vertexShader: GRADE_VERT });

  const smooth = edges ? make(EDGES, { tMap: { value: plain.texture }, uTexel: { value: new THREE.Vector2() } }) : null;

  const draw = (material, to, clear = false) => {
    tri.material = material;
    renderer.setRenderTarget(to);
    if (clear) renderer.clear();
    renderer.render(scene, cam);
  };

  // How much of the target the scene is drawn into, along each side. Nothing is
  // made anew when this changes and nothing is cleared, so it can change in the
  // middle of anything without a blink.
  let share = 1;
  function setShare(k) {
    share = k;
    const w = Math.max(2, Math.round(target.width * k));
    const h = Math.max(2, Math.round(target.height * k));
    part.set(w / target.width, h / target.height);
    target.viewport.set(0, 0, w, h);
    target.scissor.set(0, 0, w, h);
    target.scissorTest = k < 1;
    return h;
  }

  function setSize(w, h) {
    target.setSize(w, h);
    if (edges) {
      plain.setSize(w, h);
      smooth.uniforms.uTexel.value.set(1 / w, 1 / h);
    }
    u.uSize.value.set(w, h);
    let a = w;
    let b = h;
    for (const m of mips) {
      a = Math.max(2, a >> 1);
      b = Math.max(2, b >> 1);
      m.setSize(a, b);
    }
    return setShare(share);
  }

  // the programs of every pass, ahead of the first frame that needs them
  function build() {
    const all = new THREE.Group();
    [down, up, grade, smooth].forEach((m) => m && all.add(new THREE.Mesh(tri.geometry, m)));
    return compiled(renderer, all, cam);
  }

  // the scene alone, for when only the driver is looking
  function expose(world, camera) {
    renderer.setRenderTarget(target);
    renderer.clear();
    renderer.render(world, camera);
    renderer.setRenderTarget(null);
  }

  function render(world, camera) {
    renderer.setRenderTarget(target);
    renderer.clear();
    renderer.render(world, camera);

    let src = target;
    mips.forEach((m, i) => {
      down.uniforms.tMap.value = src.texture;
      down.uniforms.uTexel.value.set(1 / src.width, 1 / src.height);
      down.uniforms.uFirst.value = i === 0 ? 1 : 0;
      down.uniforms.uPart.value = i === 0 ? part : whole;
      draw(down, m);
      src = m;
    });
    for (let i = mips.length - 1; i > 0; i--) {
      const m = mips[i];
      up.uniforms.tMap.value = m.texture;
      up.uniforms.uTexel.value.set(1 / m.width, 1 / m.height);
      up.uniforms.uGain.value = i === mips.length - 1 ? 0.62 : 0.72;
      draw(up, mips[i - 1]);
    }
    if (!edges) return draw(grade, null);
    draw(grade, plain);
    draw(smooth, null);
  }

  return {
    uniforms: u,
    target,
    setSize,
    setShare,
    build,
    expose,
    render,
    dispose() {
      target.dispose();
      mips.forEach((m) => m.dispose());
      down.dispose();
      up.dispose();
      grade.dispose();
      if (edges) {
        plain.dispose();
        smooth.dispose();
      }
      tri.geometry.dispose();
    },
  };
}
