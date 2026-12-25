// The other worlds, all the way round: islands, weather, a crust with fire
// under it, and a city with no edge. Run together with home.js, for its wind.
const GLOBE = `
  const float PI = 3.14159265;
  vec3 onGlobe(vec2 u) { float lo = u.x * 2.0 * PI, la = (u.y - 0.5) * PI; return vec3(-cos(la) * cos(lo), sin(la), cos(la) * sin(lo)); }
`;
// home.js looks down at a cap; the same weather, wrapped round the whole ball
const ALL_ROUND = `${GLOBE}
  vec3 onBall(vec2 q) { return onGlobe(q * 0.5 + 0.5); }
`;
const ISLES = `${NOISE}${GLOBE}
  uniform vec3 uSeed;
  void main() {
    vec3 n = onGlobe(uv);
    vec3 p = n * 1.55 + uSeed, w = fbmv(p * 1.35, 6) * 0.62;
    float land = fbm(p + w, 12, 0.55);
    // chains of islands where one plate goes under another
    float arc = ridge(n * 2.6 + w * 0.8 + uSeed.zxy, 7);
    float h = land * 0.95 + (arc - 0.62) * 0.42 - 0.16;
    h += fbm(n * 13.0 + w + uSeed.yzx, 9, 0.58) * 0.13;
    float up = ridge(n * 6.4 + w * 1.3 + uSeed.yzx, 10);
    float belt = smoothstep(0.03, 0.40, h);
    float height = h + up * belt * 0.55;
    // atolls: a ring of sand round something that sank a long time ago
    vec3 q = n * 15.0 + fbmv(n * 5.0, 3) * 0.6, c = floor(q);
    for (int k = -1; k <= 1; k++) for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec3 g = c + vec3(i, j, k), r = rnd3(g + 7.0);
      if (r.x > 0.17) continue;
      float R = 0.10 + 0.20 * r.y, d = length(g + 0.25 + 0.5 * rnd3(g) - q);
      d += fbm(n * 60.0 + r * 9.0, 5, 0.6) * 0.055;
      float rim = exp(-pow((d - R) / (0.030 + 0.03 * r.z), 2.0));
      float in_ = smoothstep(R * 1.7, R * 0.7, d);
      float open = smoothstep(-0.35, 0.1, fbm(n * 34.0 + r * 31.0, 3));
      if (h < 0.0) { h = max(h, mix(h, -0.055 + rim * open * 0.085, max(in_, rim))); height = h; }
    }
    float v = h < 0.0 ? 0.40 * exp(h * 5.0) : 0.50 + 0.50 * min(height * 0.9, 1.0);
    o = vec4(vec3(v), 1.0);
  }`;
const CRUST = `${NOISE}${GLOBE}
  uniform vec3 uSeed;
  // the gap between two plates, and which of them this is
  vec3 plates(vec3 x) { vec3 p = floor(x), f = fract(x); float a = 9.0, b = 9.0; vec3 id = vec3(0.0); for (int k = -1; k <= 1; k++) for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec3 g = vec3(i, j, k); float d = length(g + rnd3(p + g) - f); if (d < a) { b = a; a = d; id = p + g; } else if (d < b) b = d; } return vec3(b - a, a, rnd3(id + 40.0).x); }
  void main() {
    vec3 n = onGlobe(uv);
    vec3 w = fbmv(n * 2.3 + uSeed, 6), w2 = fbmv(n * 9.0 + uSeed.zxy, 6);
    vec3 A = plates(n * 2.6 + w * 0.55 + w2 * 0.11 + uSeed), B = plates(n * 6.8 + w * 0.7 + w2 * 0.26 + uSeed.yzx), C = plates(n * 19.0 + w2 * 0.9 + uSeed.zxy);
    float D = plates(n * 52.0 + w2 * 1.6 + fbmv(n * 40.0, 4) * 0.5).x;
    float land = fbm(n * 1.9 + w * 0.7 + uSeed.yzx, 11, 0.55);
    float up = ridge(n * 4.4 + w * 0.9 + uSeed, 11);
    float crag = ridge(n * 15.0 + w2 * 0.7 + uSeed.zxy, 9);
    float awake = smoothstep(-0.30, 0.40, fbm(n * 1.7 + uSeed.zxy * 1.3, 4));
    float h = land * 0.34 + up * 0.34 * smoothstep(-0.25, 0.35, land) + (A.z - 0.5) * 0.10 + (B.z - 0.5) * 0.05;
    // a crack is wide where it is hot and heals from the ends
    float ends = smoothstep(-0.45, 0.25, fbm(n * 5.0 + uSeed * 1.7, 5));
    float wa = 0.060 * ends + 0.004, wb = 0.055 * ends * awake + 0.002, wc = 0.075 * awake * awake * ends + 0.001;
    float ca = smoothstep(wa, wa * 0.10, A.x), cb = smoothstep(wb, wb * 0.12, B.x) * awake, cc = smoothstep(wc, wc * 0.15, C.x) * awake;
    float fine = smoothstep(0.10, 0.02, D) * awake * awake * smoothstep(-0.1, 0.3, fbm(n * 11.0 + 3.0, 4));
    // seas of it, with a skin that keeps breaking
    float sea = smoothstep(-0.115, -0.165, h - 0.04 * fbm(n * 17.0, 6, 0.6));
    vec2 s1 = cells(n * 46.0 + w2 * 2.4), s2 = cells(n * 120.0 + w2 * 5.0);
    float skin = smoothstep(0.16, 0.0, s1.y - s1.x) * 0.95 + smoothstep(0.20, 0.0, s2.y - s2.x) * 0.38 + smoothstep(0.1, 0.65, fbm(n * 21.0 + w * 3.0, 7, 0.58)) * 0.55;
    float shore = exp(-pow((h + 0.128) * 26.0, 2.0)) * smoothstep(0.0, 0.3, awake);
    float heat = max(max(ca, cb * 0.86), max(cc * 0.62, fine * 0.42));
    heat *= 0.70 + 0.55 * fbm(n * 30.0 + 5.0, 6, 0.6);
    heat = mix(heat, 0.16 + 0.84 * clamp(skin, 0.0, 1.0), sea);
    heat = max(heat, shore * 0.75);
    // rivers off the mountains
    float run = smoothstep(0.955, 0.995, 1.0 - abs(fbm(n * 8.5 + w * 1.6 + uSeed, 7, 0.52)) * 1.35) * smoothstep(0.02, 0.20, h) * awake;
    heat = max(heat, run * 0.72);
    float lift = h * 0.95 + 0.06 * smoothstep(0.30, 0.06, A.x) - 0.10 * ca - 0.06 * cb - 0.03 * cc + (crag - 0.55) * 0.16 * (0.45 + 0.55 * smoothstep(-0.1, 0.3, land)) + fbm(n * 34.0 + w2, 8, 0.62) * 0.045 + (C.z - 0.5) * 0.022;
    lift = mix(lift, -0.165 + 0.012 * skin, sea);
    o = vec4(clamp(heat, 0.0, 1.0), clamp(0.40 + lift * 0.95, 0.0, 1.0), sea, 1.0);
  }`;
const TOWN = `${NOISE}${GLOBE}
  uniform vec4 uHub[40]; uniform vec4 uRoad[90]; uniform vec4 uRoad2[90]; uniform int uHubs, uRoads; uniform vec3 uSeed;
  vec3 cube(vec3 n, out float side) { vec3 a = abs(n), f = a.x > a.y && a.x > a.z ? n.zyx : (a.y > a.z ? n.xzy : n); side = (a.x > a.y && a.x > a.z ? 1.0 : (a.y > a.z ? 2.0 : 3.0)) * sign(f.z); return vec3(atan(f.xy / abs(f.z)) * 1.2732395, side); }
  float hash(vec2 p, float k) { return rnd3(vec3(p, k)).x; }
  void main() {
    vec3 n = onGlobe(uv); float side; vec3 c = cube(n, side); vec2 q = c.xy;
    float px = 3.0 / uSize.x;
    float dens = smoothstep(-0.28, 0.45, fbm(n * 2.2 + uSeed, 6, 0.55));
    float wild = smoothstep(0.02, 0.12, fbm(n * 1.6 + uSeed.zxy, 7, 0.55) + 0.24); // what has been left dark
    float light = 0.0, plate = 0.0, near_ = 0.0;
    // blocks inside blocks: some are one roof, some are divided again
    float s = 9.0, live = 1.0, amp = 0.09;
    vec2 own = vec2(0.0);
    for (int i = 0; i < 7 * uOne; i++) {
      vec2 g = q * s, id = floor(g), f = fract(g), d = min(f, 1.0 - f) / s;
      float r = hash(id, side * 17.0 + float(i) * 5.0 + 90.0), gap = min(d.x, d.y);
      plate += (r - 0.5) * live * amp;
      float street = smoothstep(px * 1.6, px * 0.3, gap) * live, sprawl = smoothstep(-0.25, 0.40, fbm(n * (9.0 + float(i) * 6.0) + uSeed.yzx * (1.0 + float(i) * 0.3), 4));
      light += street * (0.95 - float(i) * 0.09) * (0.15 + 0.85 * dens) * (0.10 + 0.90 * sprawl) * step(0.25, hash(id, side * 3.0 + float(i) + 300.0));
      plate -= street * 0.10;
      // windows on one roof out of a few
      if (i > 3) light += live * step(0.80, hash(id, side * 7.0 + float(i) + 500.0)) * (0.25 + 0.75 * hash(id, 3.0)) * dens * sprawl * (i > 5 ? 0.9 : 0.5) * smoothstep(0.02, 0.2, f.x) * smoothstep(0.02, 0.2, f.y);
      live *= step(0.26 - float(i) * 0.02, hash(id * 1.3, side * 11.0 + float(i) + 700.0));
      s *= 2.0; amp = i == 0 ? 0.16 : (i == 1 ? 0.22 : amp * 0.80);
    }
    light *= wild;
    // the hubs: everything round them is laid out from the middle
    float round_ = 0.0;
    for (int i = 0; i < uHubs; i++) {
      vec3 h = uHub[i].xyz; float R = uHub[i].w; float a = acos(clamp(dot(n, h), -1.0, 1.0)) / R;
      if (a > 1.35) continue;
      vec3 x = normalize(cross(h, vec3(0.13, 0.98, 0.17))), y = cross(h, x); float an = atan(dot(n, y), dot(n, x));
      float w = px * 1.1 / R;
      float in_ = smoothstep(1.04, 0.98, a);
      light *= 1.0 - in_ * 0.72; plate = mix(plate, 0.0, in_ * 0.8);
      float rings = 0.0; for (int k = 1; k < 8; k++) { float r = float(k) / 7.0; rings += smoothstep(w * 2.0, w * 0.4, abs(a - r)) * (k == 7 ? 1.5 : (k == 4 ? 1.1 : 0.55)); }
      float ns = 8.0 + floor(uHub[i].w * 60.0), sp = abs(fract(an / 6.2831853 * ns) - 0.5) * 6.2831853 / ns * a;
      float spokes = smoothstep(w * 1.8, w * 0.3, 3.14159265 / ns * a - sp) * smoothstep(0.06, 0.12, a);
      float cell = floor(a * 7.0), sector = floor(an / 6.2831853 * ns * (1.0 + step(3.0, cell)) + 100.0);
      float roof = rnd3(vec3(cell, sector, float(i))).x;
      float win = step(0.50, rnd3(vec3(floor(an / 6.2831853 * ns * 24.0) + 500.0, floor(a * 7.0 * 9.0), float(i))).x) * step(0.35, roof);
      light += in_ * (rings * 0.9 + spokes * 0.75 + win * (0.75 - 0.45 * a) + exp(-a * a * 26.0) * 1.6);
      plate += in_ * ((roof - 0.5) * 0.35 + 0.18 * (1.0 - a)) - (rings * 0.10 + spokes * 0.08) * in_;
      light += exp(-pow((a - 1.0) * 9.0, 2.0)) * 0.10;
      round_ = max(round_, in_);
    }
    // and from hub to hub, the shortest way
    for (int i = 0; i < uRoads; i++) {
      vec3 a = uRoad[i].xyz, b = uRoad2[i].xyz, m = normalize(cross(a, b)); float d = abs(asin(clamp(dot(n, m), -1.0, 1.0)));
      if (d > px * 7.0) continue;
      if (dot(cross(a, n), m) < 0.0 || dot(cross(n, b), m) < 0.0) continue;
      float t = acos(clamp(dot(a, n), -1.0, 1.0)), beads = 0.55 + 0.45 * step(0.35, fract(t * 90.0));
      light += (smoothstep(px * 1.9, px * 0.4, d) * 1.35 * beads + exp(-d * d / (px * px * 9.0)) * 0.26) * uRoad[i].w * (1.0 - round_ * 0.8);
      plate -= smoothstep(px * 4.0, px * 1.0, d) * 0.12 * (1.0 - round_);
    }
    o = vec4(1.0 - exp(-light * 1.05), clamp(0.5 + plate * 0.9, 0.0, 1.0), dens * wild, 1.0);
  }`;
const rng = (seed) => { let a = (seed * 0x9e3779b9) >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const pick3 = (rnd) => { const z = rnd() * 2 - 1, f = rnd() * 6.2831853, r = Math.sqrt(1 - z * z); return [r * Math.cos(f), z, r * Math.sin(f)]; };
const ang = (a, b) => Math.acos(Math.min(1, Math.max(-1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])));
window.go = async ({ kind = "isles", size = 2048, seed = 0, n = 4 } = {}) => {
  const w = size, h = w / 2, sd = seed || { isles: 4, sky: 6, crust: 7, town: 5 }[kind];
  const uSeed = [sd * 13.7 % 90, sd * 7.31 % 90, sd * 29.3 % 90], out = [];
  let t;
  const one_ = (code, U = {}) => { const p = B.program(code); return B.many(n, w, h, (uJit) => B.draw(p, { uSeed, ...U, uJit }, w, h)); };
  if (kind === "isles") t = await one_(ISLES);
  if (kind === "crust") t = await one_(CRUST);
  if (kind === "sky") {
    const r = rng(sd), low = new Float32Array(24), spin = new Float32Array(6);
    const at = []; while (at.length < 6) { const p = pick3(r); if (Math.abs(p[1]) < 0.75 && Math.abs(p[1]) > 0.18 && at.every((q) => ang(p, q) > 0.9)) at.push(p); }
    at.forEach((p, i) => { low.set([...p, 0.16 + 0.16 * r()], i * 4); spin[i] = p[1] > 0 ? 1 : -1; });
    const swap = (s) => s.replace(PATCH, ALL_ROUND);
    const U = { uGust: 0.10, uSeed, uLow: { many: 4, data: low }, uSpin: { many: 1, data: spin } };
    const hw = Math.min(w, 3072), hh = hw / 2, f = { format: "rgba32f" };
    const hour = await B.draw(swap(BACK), { ...U, uFrom: 0, uSpan: 0.35 }, hw, hh, f), day = await B.draw(swap(BACK), { ...U, uFrom: 0.35, uSpan: 1.0, tPos: hour }, hw, hh, f);
    let week = day; for (let i = 0; i < 3; i++) week = await B.draw(swap(BACK), { ...U, uFrom: 1.35 + i * 1.3, uSpan: 1.3, tPos: week }, hw, hh, f);
    t = await one_(swap(CLOUD), { ...U, tHour: hour, tDay: day, tWeek: week });
  }
  if (kind === "town") {
    const r = rng(sd), hubs = [], hub = new Float32Array(160), ra = new Float32Array(360), rb = new Float32Array(360);
    for (let k = 0; k < 9000 && hubs.length < 34; k++) { const R = hubs.length < 5 ? 0.20 - hubs.length * 0.012 : hubs.length < 14 ? 0.085 + r() * 0.03 : 0.035 + r() * 0.025, p = pick3(r); if (Math.abs(p[1]) < 0.93 && hubs.every((q) => ang(p, q.p) > (R + q.R) * 1.25 + 0.03)) hubs.push({ p, R }); }
    hubs.forEach((q, i) => hub.set([...q.p, q.R], i * 4));
    const roads = [], has = new Set();
    hubs.forEach((q, i) => hubs.map((o, j) => [ang(q.p, o.p), j]).filter(([d, j]) => j !== i && d < 1.5).sort((a, b) => a[0] - b[0]).slice(0, i < 5 ? 5 : i < 14 ? 3 : 2).forEach(([, j]) => { const k = Math.min(i, j) + "_" + Math.max(i, j); if (!has.has(k) && roads.length < 90) { has.add(k); roads.push([i, j]); } }));
    roads.forEach(([i, j], k) => { ra.set([...hubs[i].p, i < 5 || j < 5 ? 1 : 0.62], k * 4); rb.set([...hubs[j].p, 0], k * 4); });
    t = await one_(TOWN, { uHub: { many: 4, data: hub }, uRoad: { many: 4, data: ra }, uRoad2: { many: 4, data: rb }, uHubs: { int: hubs.length }, uRoads: { int: roads.length } }, w, h);
  }
  // a few pixels of the big one to each of the small one
  const one = (a, k) => { const g = new Uint8Array(a.length / 4); for (let i = 0; i < g.length; i++) g[i] = a[i * 4 + k]; return g; };
  const flat = B.read(await B.draw(`uniform sampler2D t; void main() { o = vec4(texelFetch(t, ivec2(gl_FragCoord.xy), 0).rgb, 1.0); }`, { t }, size, size / 2, { format: "rgba8" }), "byte");
  if (kind === "crust") { out.push(B.parcel("world-heat", one(flat, 0), size, size / 2, 1), B.parcel("world-crust", one(flat, 1), size, size / 2, 1)); }
  else if (kind === "town") { out.push(B.parcel("world-town", one(flat, 0), size, size / 2, 1), B.parcel("world-roofs", one(flat, 1), size, size / 2, 1)); }
  else out.push(B.parcel("world-" + kind, one(flat, 0), size, size / 2, 1));
  return out;
};
