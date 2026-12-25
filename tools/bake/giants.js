// Gas giants. The belts are laid down in straight stripes and then the wind is
// let loose: every pixel is followed back through it to where its gas came
// from. Nothing is resampled on the way, so nothing goes soft.
const SPHERE = `
  const float PI = 3.14159265;
  vec3 onBall(vec2 u) { float lo = u.x * 2.0 * PI, la = (u.y - 0.5) * PI; return vec3(-cos(la) * cos(lo), sin(la), cos(la) * sin(lo)); }
  vec2 onMap(vec3 n) { return vec2(atan(n.z, -n.x) / (2.0 * PI), asin(clamp(n.y, -1.0, 1.0)) / PI + 0.5); }
`;
// belts: where the middle of each one is, what colour it has, how restless it is
const BELTS = `
  uniform vec4 uBelt[20]; uniform vec4 uInk[20]; uniform int uBelts;
  vec4 beltAt(float la) { // colour, and restlessness
    for (int i = 0; i < uBelts - 1; i++) if (la < uBelt[i + 1].x) {
      float t = clamp((la - uBelt[i].x) / (uBelt[i + 1].x - uBelt[i].x), 0.0, 1.0);
      float s = smoothstep(0.5 - uBelt[i].w, 0.5 + uBelt[i].w, t);
      return mix(uInk[i], uInk[i + 1], s);
    }
    return uInk[uBelts - 1];
  }
  float jet(float la) { float v = 0.0; for (int i = 0; i < uBelts - 1; i++) { float b = 0.5 * (uBelt[i].x + uBelt[i + 1].x), w = 0.42 * (uBelt[i + 1].x - uBelt[i].x); float x = (la - b) / w; v += uBelt[i].y * exp(-x * x); } return v; }
`;
const WIND = `${NOISE}${SPHERE}${BELTS}
  uniform vec3 uSeed; uniform vec4 uOval[10]; uniform float uStir, uGrain, uTurn[10], uSpeed, uCurl, uWhen;
  void main() {
    vec3 n = onBall(uv); float la = asin(clamp(n.y, -1.0, 1.0));
    vec3 east = normalize(vec3(n.z, 0.0, -n.x) + 1e-6);
    float wild = beltAt(la).a;
    vec3 g = vec3(0.0); float a = 1.0, f = uGrain; mat3 m = mat3(1.0);
    for (int i = 0; i < 6 * uOne; i++) {
      // pulled out sideways: a planet that turns this fast lets nothing stand up
      vec3 q = m * (n * vec3(1.0, 1.7, 1.0) * f) + uSeed + vec3(4.1, 1.7, 2.9) * float(i) + vec3(0.31, 0.17, 0.23) * uWhen * sqrt(f);
      g += a * (gradn(q).yzw * m) * vec3(1.0, 1.7, 1.0);
      m = TURN * m; f *= 1.9; a *= uCurl;
    }
    vec3 v = cross(n, g) * uStir * wild;
    v += east * jet(la) * uSpeed * max(cos(la), 0.0);
    // ovals: they roll between two belts and take in whatever comes near
    for (int i = 0; i < 10 * uOne; i++) {
      if (uOval[i].w <= 0.0) continue;
      vec3 c = uOval[i].xyz, d = n - c; d.y *= 1.75; float r = length(d) / uOval[i].w;
      float k = exp(-r * r * 0.8);
      v *= 1.0 - 0.96 * k;
      v += cross(c, d) * vec3(1.0, 0.57, 1.0) * uTurn[i] * exp(-pow(r, 2.2) * 0.5) * 2.4;
      // the wake: what cannot get past goes to pieces behind it
      float along = dot(n - c, normalize(vec3(c.z, 0.0, -c.x))) / uOval[i].w, up = (n.y - c.y) / uOval[i].w;
      v += cross(n, g) * uStir * 1.3 * smoothstep(0.6, 1.6, -along) * smoothstep(7.0, 2.0, -along) * exp(-up * up * 1.1) * step(0.1, uOval[i].w);
    }
    v -= n * dot(v, n);
    o = vec4(v, wild);
  }`;
const BACK = `${NOISE}${SPHERE}
  uniform sampler2D tWind, tPos; uniform float uSpan; uniform int uFirst;
  void main() {
    vec3 n = uFirst == 1 ? onBall(uv) : normalize(texelFetch(tPos, ivec2(gl_FragCoord.xy), 0).xyz);
    float dt = uSpan / 48.0;
    for (int i = 0; i < 48 * uOne; i++) { vec3 a = normalize(n - texture(tWind, onMap(n)).xyz * dt * 0.5); n = normalize(n - texture(tWind, onMap(a)).xyz * dt); }
    o = vec4(n, 1.0);
  }`;
const PAINT = `${NOISE}${SPHERE}${BELTS}
  uniform sampler2D tNear, tMid, tFar; uniform vec3 uSeed, uCream, uDeep; uniform float uThread, uFine, uTurn[10]; uniform vec4 uOval[10]; uniform vec3 uOvalInk[10];
  void main() {
    ivec2 at = ivec2(gl_FragCoord.xy);
    vec3 n = onBall(uv), a = texelFetch(tNear, at, 0).xyz, b = texelFetch(tMid, at, 0).xyz, c = texelFetch(tFar, at, 0).xyz;
    // where gas has been pulled into threads, one pixel is a long way across
    float wa = max(length(dFdx(a)), length(dFdy(a))), wb = max(length(dFdx(b)), length(dFdy(b))), wc = max(length(dFdx(c)), length(dFdy(c)));
    float la = asin(clamp(c.y, -1.0, 1.0)), lb = asin(clamp(b.y, -1.0, 1.0)), here = asin(clamp(n.y, -1.0, 1.0));
    float wild = beltAt(here).a;
    float slow = fbmw(c * vec3(2.2, 5.0, 2.2) + uSeed, 4, 0.55, wc * 5.0);
    float l0 = mix(la, lb, 0.30) + slow * 0.030, off = 0.030 + 0.030 * wild;
    vec3 col = beltAt(l0).rgb * 0.46 + beltAt(l0 + off).rgb * 0.27 + beltAt(l0 - off).rgb * 0.27;
    // each belt is made of narrower ones
    float s = fbmw(vec3(la * 26.0, 0.0, 0.0) + uSeed, 1, 0.5, wc * 26.0) * 0.8 + fbmw(vec3(la * 70.0, 5.0, 0.0) + uSeed, 1, 0.5, wc * 70.0) * 0.7 + fbmw(vec3(lb * 190.0, 9.0, 0.0) + uSeed, 1, 0.5, wb * 190.0) * 0.5;
    float curl = fbmw(b * vec3(5.0, 12.0, 5.0) + uSeed.zxy, 6, 0.60, wb * 17.0);
    float wisp = fbmw(a * vec3(15.0, 30.0, 15.0) + uSeed.yzx, 7, 0.58, wa * 62.0);
    float rough = 0.25 + 0.75 * wild;
    vec3 dark = mix(col * col * 1.15, uDeep, 0.35), light = mix(col, uCream, 0.62);
    col = mix(col, dark, smoothstep(-0.05, 0.55, curl + s * 0.35) * 0.80 * uThread * rough);
    col = mix(col, light, smoothstep(-0.02, 0.58, -curl * 0.9 + wisp * 0.45 - s * 0.30) * 0.72 * uThread * rough);
    col *= 1.0 + s * 0.16;
    col *= 1.0 + wisp * 0.26 * uFine * (0.35 + 0.65 * rough);
    // the highest cloud stands up into the light, in bursts
    float puff = smoothstep(0.42, 0.80, wisp * 0.8 + slow * 0.5 - curl * 0.4) * smoothstep(0.35, 0.75, wild);
    col = mix(col, uCream, puff * 0.50);
    for (int i = 0; i < 10; i++) {
      if (uOval[i].w <= 0.0) continue;
      vec3 d = n - uOval[i].xyz; d.y *= 1.75; float r = length(d) / uOval[i].w;
      if (r > 2.2) continue;
      // Inside, the gas has been round so often that it has no past left: what
      // is there is a slow spiral, and calm.
      float calm = smoothstep(0.55, 1.25, r), bend = atan(d.y, dot(d, normalize(vec3(n.z, 0.0, -n.x)))) + uTurn[i] * (5.5 * log(r + 0.12));
      float in_ = smoothstep(1.12, 0.74, r + (wisp * 0.10 + curl * 0.06) * calm);
      float arm = fbmw(vec3(cos(bend) * 1.5, sin(bend) * 1.5, r * 3.4 + float(i) * 5.0) + uSeed, 5, 0.56, max(length(dFdx(d)), length(dFdy(d))) / uOval[i].w * 9.0);
      vec3 ink = uOvalInk[i] * (1.0 + arm * 0.62 + sin(r * 15.0 + bend * 0.35) * 0.045 + wisp * 0.14 * calm);
      ink = mix(ink, uDeep, smoothstep(0.35, 0.0, r) * 0.30);
      col = mix(col, ink, in_ * 0.92);
      col = mix(col, uCream, exp(-pow((r - 1.18) * 3.4, 2.0)) * 0.34);
    }
    o = vec4(clamp(col, 0.0, 1.0), 1.0);
  }`;
const rgb1 = (h) => [(h >> 16 & 255) / 255, (h >> 8 & 255) / 255, (h & 255) / 255];
const KINDS = {
  // the one with the rings: cream, rose, cyclamen, violet, and indigo at the ends
  ring: {
    seed: 3, speed: 0.34, stir: 0.070, grain: 3.0, thread: 1, fine: 1, cream: 0xfff1ea, deep: 0x1c0c52,
    belts: [[-90, 0x140f4a, 0.9], [-66, 0x241a78, 1.0], [-54, 0x4b2f9c, 0.8], [-45, 0xa05cc0, 0.45], [-38, 0xdba4cc, 0.45], [-31, 0x7e3a96, 1.0], [-23, 0xf0c9d8, 0.50], [-15.5, 0xbe3a86, 1.0], [-10, 0x6a2680, 1.0], [-3, 0xfbdcd8, 0.40], [4, 0xf3b4c6, 0.50], [9.5, 0xd84592, 1.0], [14.5, 0x74308e, 1.0], [21, 0xeebfd8, 0.45], [28, 0xb04fc4, 0.7], [35, 0x43208c, 0.9], [43, 0xc78ad8, 0.35], [52, 0x3b2590, 0.8], [66, 0x211a74, 1.0], [90, 0x140f4a, 0.9]],
    ovals: [[0.9, -0.40, 0.155, 1, 0xf0448c], [2.75, -0.545, 0.050, 1, 0xfff2f0], [3.05, -0.55, 0.045, 1, 0xfff2f0], [3.33, -0.545, 0.040, 1, 0xfff4f4], [4.5, 0.42, 0.065, -1, 0x5a1c9c], [5.3, 0.225, 0.045, -1, 0x4a1270], [2.0, 0.66, 0.055, -1, 0xe6b8f0], [5.7, -0.76, 0.06, 1, 0xb48cf0]],
  },
  // databases: strata, laid down one on another
  data: {
    seed: 11, speed: 0.26, stir: 0.040, grain: 3.6, thread: 0.8, fine: 0.9, cream: 0xf2fffa, deep: 0x032238,
    belts: [[-90, 0x04283c, 0.8], [-64, 0x07405a, 0.9], [-53, 0x0c6c80, 0.6], [-45, 0x63c8b4, 0.3], [-38, 0x0a4c62, 0.8], [-31, 0xa8ecd2, 0.25], [-25, 0x129088, 0.7], [-18, 0xe2fbee, 0.2], [-12, 0x0b5a6e, 0.9], [-6, 0x36b8a2, 0.5], [0, 0xeafff4, 0.2], [6.5, 0x1aa094, 0.8], [12, 0x083a5c, 0.9], [18, 0x9ae6d0, 0.25], [25, 0x0e7484, 0.7], [31, 0xd4f8e8, 0.2], [38, 0x2c5fa8, 0.7], [47, 0x5fd0c0, 0.3], [60, 0x07405a, 0.9], [90, 0x04283c, 0.8]],
    ovals: [[1.1, 0.36, 0.085, -1, 0x3a2f9c], [3.3, -0.26, 0.055, 1, 0xf4fffa], [3.6, -0.262, 0.045, 1, 0xf4fffa], [5.0, 0.60, 0.05, -1, 0x8a5cf0], [0.2, -0.60, 0.05, 1, 0xd8fff0]],
  },
};
window.go = async ({ kind = "ring", size = 2048, seed = 0, span = 9, n = 1, stir = 0, grain = 0, curl = 0.70, change = 0.35 } = {}) => {
  const K = KINDS[kind], w = size, h = size / 2, sd = seed || K.seed;
  const s3 = [sd * 13.7 % 90, sd * 7.31 % 90, sd * 29.3 % 90], rad = Math.PI / 180;
  const oval = new Float32Array(40), turn = new Float32Array(10), oink = new Float32Array(30), belt = new Float32Array(80), ink = new Float32Array(80);
  K.ovals.forEach(([lo, la, r, t, c], i) => { oval.set([-Math.cos(la) * Math.cos(lo), Math.sin(la), Math.cos(la) * Math.sin(lo), r], i * 4); turn[i] = t; oink.set(rgb1(c), i * 3); });
  K.belts.forEach(([la, c, wild], i) => { const r = Math.abs(Math.sin((i + sd) * 12.9898) * 43758.5453) % 1; belt.set([la * rad, (i % 2 ? 1 : -1) * (0.55 + 0.45 * r), 0, 0.16 + 0.26 * ((r * 7.3) % 1)], i * 4); ink.set([...rgb1(c), wild], i * 4); });
  const U = { uSeed: s3, uOval: { many: 4, data: oval }, uTurn: { many: 1, data: turn }, uOvalInk: { many: 3, data: oink }, uBelt: { many: 4, data: belt }, uInk: { many: 4, data: ink }, uBelts: { int: K.belts.length }, uSpeed: K.speed, uStir: stir || K.stir, uGrain: grain || K.grain, uCurl: curl, uThread: K.thread, uFine: K.fine, uCream: rgb1(K.cream), uDeep: rgb1(K.deep) };
  // the weather changes while the gas is on its way, or it would only go round in rings
  const spans = [span * 0.10, span * 0.30, span * 0.60].map((s) => { const m = Math.max(1, Math.ceil(s / 0.9)); return Array(m).fill(s / m); });
  const winds = [], ww = Math.min(3072, w), blow = B.program(WIND);
  for (const s of spans.flat()) winds.push(await B.draw(blow, { ...U, uWhen: winds.length * change * (s / 0.9) }, ww, ww / 2));
  const back = B.program(BACK), paint = B.program(PAINT), f = { format: "rgba32f", tile: 512 };
  const col = await B.many(n, w, h, async (uJit) => {
    const pos = []; let p = null;
    let k = 0;
    for (const part of spans) {
      for (const sp of part) { const wind = winds[k++]; const q = await B.draw(back, { tWind: wind, tPos: p || wind, uSpan: sp, uFirst: { int: p ? 0 : 1 }, uJit }, w, h, f); if (p && !pos.includes(p)) B.free(p); p = q; }
      pos.push(p);
    }
    const c = await B.draw(paint, { ...U, tNear: pos[0], tMid: pos[1], tFar: pos[2], uJit }, w, h);
    B.free(...pos);
    return c;
  });
  const rgb = (a) => { const g = new Uint8Array(a.length / 4 * 3); for (let i = 0, j = 0; i < a.length; i += 4) { g[j++] = a[i]; g[j++] = a[i + 1]; g[j++] = a[i + 2]; } return g; };
  const flat = await B.draw(`uniform sampler2D t; void main() { o = vec4(texelFetch(t, ivec2(gl_FragCoord.xy), 0).rgb, 1.0); }`, { t: col }, w, h, { format: "rgba8" });
  return [B.parcel("giant-" + kind, rgb(B.read(flat, "byte")), w, h, 3)];
};
