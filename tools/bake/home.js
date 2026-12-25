// The visible side of the home world, looked at from straight above.
const PATCH = `
  const float SPAN = 1.117; // sixty-four degrees to the edge
  vec3 onBall(vec2 q) { float r = length(q); float a = r * SPAN; return vec3(r > 1e-6 ? q / r * sin(a) : vec2(0.0), cos(a)); }
`;
const LAND = `${NOISE}${PATCH}
  uniform vec3 uSeed;
  void main() {
    vec2 q = uv * 2.0 - 1.0;
    vec3 n = onBall(q);
    vec3 p = n * 1.7 + uSeed;
    vec3 w = fbmv(p * 1.3, 6) * 0.55;
    float cont = fbm(p + w, 13, 0.53);
    // drowned valleys and strings of islands along the edges
    float rough = fbm(n * 9.0 + uSeed.zxy + w * 1.7, 11, 0.56);
    float h = cont + rough * 0.16 * (1.0 - smoothstep(0.0, 0.5, abs(cont)));
    float up = ridge(n * 5.2 + w * 1.4 + uSeed.yzx, 10);
    float belt = smoothstep(0.02, 0.42, h) * smoothstep(-0.25, 0.35, fbm(n * 2.3 + uSeed.zyx, 4));
    float height = h + up * belt * 0.55;
    o = vec4(h, height, up, belt);
  }`;

// Weather. Every point is followed back along the wind to where its air was an
// hour, a day and a week ago; what was a soft patch then is a mile-long thread
// by now. Nothing is ever resampled, so nothing goes soft.
const WIND = `
  uniform vec3 uSeed; uniform vec4 uLow[6]; uniform float uSpin[6], uGust;
  // the wind is the slope of a pressure map, turned by a right angle
  vec3 wind(vec3 n, float t) {
    vec3 g = vec3(0.0);
    float a = 1.0, f = 2.1;
    mat3 m = mat3(1.0);
    for (int i = 0; i < 6 * uOne; i++) { g += a * (gradn(m * n * f + uSeed + vec3(4.1, 1.7, 2.9) * float(i) + vec3(0.0, 0.0, t * 0.12 * sqrt(f))).yzw * m); m = TURN * m; f *= 1.97; a *= 0.72; }
    vec3 v = cross(n, g) * uGust;
    // trade winds: neighbouring belts blow opposite ways
    v += cross(vec3(0.31, 0.93, 0.18), n) * sin(dot(n, vec3(0.31, 0.93, 0.18)) * 9.0) * 0.16;
    // a hurricane keeps the rest of the weather out
    for (int i = 0; i < 6 * uOne; i++) if (uLow[i].w > 0.0) { float x = length(n - uLow[i].xyz) / uLow[i].w; v *= 1.0 - 0.92 * exp(-x * x * 1.1); }
    for (int i = 0; i < 6 * uOne; i++) {
      vec3 c = uLow[i].xyz, d = n - c; float r = length(d), R = uLow[i].w;
      if (R <= 0.0) continue;
      // the middle turns as one piece and the rest falls behind: two turns in a week
      // are the arms of a hurricane, a hundred are the grooves of a record
      float x = r / R;
      float k = uSpin[i] * 2.6 / (1.0 + pow(x * 2.4, 1.7)) * exp(-x * x * 0.30);
      v += cross(c, d) * k;
      v += -d * exp(-x * x * 0.9) * 0.10; // and in
    }
    return v;
  }
`;
const BACK = `${NOISE}${PATCH}${WIND}
  uniform float uFrom, uSpan; uniform sampler2D tPos;
  void main() {
    vec3 n = uFrom > 0.0 ? texture(tPos, uv).xyz : onBall(uv * 2.0 - 1.0);
    float dt = uSpan / 24.0;
    for (int i = 0; i < 24 * uOne; i++) { float t = uFrom + (float(i) + 0.5) * dt; vec3 a = normalize(n - wind(n, t) * dt * 0.5); n = normalize(n - wind(a, t) * dt); }
    o = vec4(n, 1.0);
  }`;
const CLOUD = `${NOISE}${PATCH}
  uniform vec3 uSeed; uniform sampler2D tHour, tDay, tWeek; uniform vec4 uLow[6];
  void main() {
    vec3 n = onBall(uv * 2.0 - 1.0), h = texture(tHour, uv).xyz, d = texture(tDay, uv).xyz, w = texture(tWeek, uv).xyz;
    // where the air has been pulled into threads, a pixel is a long way across
    float wh = max(length(dFdx(h)), length(dFdy(h))), wd = max(length(dFdx(d)), length(dFdy(d))), ww = max(length(dFdx(w)), length(dFdy(w)));
    // where the weather is, and where it is not
    float big = fbmw(w * 2.2 + uSeed.yxz, 3, 0.5, ww * 2.2) * 1.1 + 0.45 * fbm(n * 1.9 + uSeed.zxy, 3);
    float mid = fbmw(w * 6.0 + 9.0, 4, 0.55, ww * 6.0);
    float fine = fbmw(d * 17.0 + 3.0, 6, 0.60, wd * 17.0);
    float lows = 0.0, eye = 0.0, arms = 0.0;
    for (int i = 0; i < 6; i++) {
      if (uLow[i].w <= 0.0) continue;
      vec3 e = n - uLow[i].xyz; float r = length(e) / uLow[i].w;
      // where this air was a week ago says which arm it belongs to
      vec3 e0 = w - uLow[i].xyz; vec3 ax = normalize(cross(uLow[i].xyz, vec3(0.31, 0.93, 0.18))), ay = cross(uLow[i].xyz, ax);
      float a0 = atan(dot(e0, ay), dot(e0, ax));
      float arm = 0.5 + 0.5 * cos(a0 * 2.0 + mid * 2.2 + r * 1.5);
      float near_ = exp(-r * r * 1.5);
      lows += exp(-r * r * 7.0) * 0.85 + near_ * (arm * 0.95 - 0.28);
      eye += exp(-pow(r * (15.0 + 5.0 * fine), 4.0));
    }
    float sys = big * (1.0 - 0.7 * clamp(lows, 0.0, 1.0)) + mid * 0.55 + lows * (0.85 + mid * 0.7) - 0.10;
    // a front is sharp on the side it is moving to and frays on the other
    float thick = smoothstep(0.10, 0.62, sys + fine * 0.20);
    float veil = smoothstep(-0.25, 0.65, sys + fine * 0.34) * 0.36;
    float knots = smoothstep(0.05, 0.80, fbmw(h * 30.0 + 11.0, 6, 0.60, wh * 30.0) * 0.9 + sys * 0.75);
    // cauliflower: fields of small cumulus, closed cells and open ones
    float field = fbm(d * 3.6 + uSeed * 0.5, 4);
    vec3 q = n * 96.0 + (h - n) * 40.0 + fbmv(n * 60.0, 4) * 1.5;
    vec2 c1 = cells(q);
    float puff = fbm(n * 190.0 + 5.0, 5, 0.6);
    float cell = smoothstep(0.02, 0.62, c1.y - c1.x + puff * 0.40);
    float deck = cell * smoothstep(0.10, 0.52, field + fine * 0.30) * smoothstep(0.35, -0.10, sys) * (0.75 + puff * 0.6);
    float pop = smoothstep(0.30, 0.72, fbmw(h * 48.0 + 3.0, 6, 0.58, wh * 48.0) + 0.5 * fbm(h * 11.0, 4) + sys * 0.25) * smoothstep(0.30, -0.35, field) * smoothstep(-0.75, -0.05, sys);
    float t = thick * (0.72 + 0.55 * knots) + veil + deck * 0.50 + pop * 0.62;
    t *= 1.0 - clamp(eye, 0.0, 1.0) * 0.9;
    t = 1.0 - exp(-max(t, 0.0) * 1.35);
    o = vec4(t, clamp(thick * (0.40 + 0.60 * knots) + pop * 0.35 + deck * 0.18, 0.0, 1.0), veil, deck);
  }`;
async function weather(size, seed) {
  const r = (k) => { const x = Math.sin((seed * 91.7 + k) * 127.1) * 43758.5453; return x - Math.floor(x); };
  const low = new Float32Array(24), spin = new Float32Array(6);
  const lows = window.LOWS ? window.LOWS.concat(Array.from({ length: 6 - window.LOWS.length }, () => [0.9, 0.9, 0, 0])) : Array.from({ length: 6 }, (_, i) => [r(i) * 1.5 - 0.75, r(i + 20) * 1.5 - 0.75, 0.10 + 0.14 * r(i + 40), r(i + 60) < 0.8 ? 1 : -0.6]);
  lows.forEach(([x, y, R, k], i) => { const q = Math.hypot(x, y), a = q * 1.117; low.set([(x / q) * Math.sin(a), (y / q) * Math.sin(a), Math.cos(a), R], i * 4); spin[i] = k; });
  const u = { uGust: window.GUST || 0.13, uSeed: [seed * 3.1, seed * 5.3, seed * 1.9], uLow: { many: 4, data: low }, uSpin: { many: 1, data: spin } };
  const half = Math.min(size, 1536); // smooth between, so half is enough
  const hour = await B.draw(BACK, { ...u, uFrom: 0, uSpan: 0.35 }, half, half, { format: "rgba32f", wrapS: "clamp" });
  const day = await B.draw(BACK, { ...u, uFrom: 0.35, uSpan: 1.0, tPos: hour }, half, half, { format: "rgba32f", wrapS: "clamp" });
  let week = day;
  for (let i = 0; i < 3; i++) { const next = await B.draw(BACK, { ...u, uFrom: 1.35 + i * 1.3, uSpan: 1.3, tPos: week }, half, half, { format: "rgba32f", wrapS: "clamp" }); if (week !== day) B.free(week); week = next; }
  const cloud = await B.draw(CLOUD, { ...u, tHour: hour, tDay: day, tWeek: week }, size, size);
  B.free(hour, day, week);
  return cloud;
}
// Streets. A city starts from a crossing and grows the way they do: a few long
// roads out, shorter ones off those, lanes off these, and nothing in the sea.
const LIVE = `${NOISE}${PATCH}
  uniform sampler2D tLand; uniform vec3 uSeed;
  void main() {
    vec3 n = onBall(uv * 2.0 - 1.0); vec4 l = texture(tLand, uv);
    float shore = exp(-pow(max(l.x, 0.0) / 0.055, 1.2));
    float easy = 1.0 - smoothstep(0.30, 0.72, l.y);
    float land = smoothstep(0.0, 0.004, l.x);
    float where_ = smoothstep(-0.32, 0.42, fbm(n * 2.7 + uSeed.yzx * 1.7, 5));
    float some = smoothstep(-0.30, 0.50, fbm(n * 11.0 + uSeed.zxy, 5));
    o = vec4(land * (0.10 + 0.90 * shore) * easy * (0.06 + 0.94 * where_) * (0.15 + 0.85 * some), l.x, l.y, where_);
  }`;
function streets(live, N, L, seed) {
  let a = (seed * 0x9e3779b9) >>> 0;
  const rnd = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(6.2831853 * rnd());
  const out = new Float32Array(L * L), soft = new Float32Array(L * L);
  const k = N / L;
  const get = (x, y, c) => { const i = Math.min(N - 1, Math.max(0, (x * k) | 0)), j = Math.min(N - 1, Math.max(0, (y * k) | 0)); return live[(j * N + i) * 4 + c]; };
  const dry = (x, y) => get(x, y, 1) > 0.0015;
  const dot = (x, y, v, to = out) => { x -= 0.5; y -= 0.5; const i = Math.floor(x), j = Math.floor(y); if (i < 0 || j < 0 || i >= L - 1 || j >= L - 1) return; const fx = x - i, fy = y - j, q = j * L + i; to[q] += v * (1 - fx) * (1 - fy); to[q + 1] += v * fx * (1 - fy); to[q + L] += v * (1 - fx) * fy; to[q + L + 1] += v * fx * fy; };
  const inside = (x, y) => (x / L * 2 - 1) ** 2 + (y / L * 2 - 1) ** 2 < 1;
  const U = L / 3072;
  const cities = [];
  const near = (x, y, r) => cities.some((c) => (c.x - x) ** 2 + (c.y - y) ** 2 < (r + c.r * 0.9) ** 2);
  const settle = (count, size, gap, power) => {
    let made = 0;
    for (let tries = 0; tries < count * 900 && made < count; tries++) {
      const x = rnd() * L, y = rnd() * L;
      if (!inside(x, y)) continue;
      const h = get(x, y, 0);
      if (rnd() > Math.pow(h, power) * 1.6) continue;
      const r = size() * U;
      if (near(x, y, gap * r + 2)) continue;
      cities.push({ x, y, r, h, tone: rnd() });
      made++;
    }
  };
  settle(16, () => 46 + rnd() * 34, 1.5, 1.1);
  settle(70, () => 20 + rnd() * 18, 1.0, 1.0);
  settle(360, () => 8 + rnd() * 9, 0.8, 0.9);
  const big = cities.length;
  settle(2600, () => 1.6 + rnd() * rnd() * 5, 0.5, 0.75);
  const walk = (x, y, dir, len, v, r0, cx, cy, depth, bend) => {
    let turn = 0;
    for (let i = 0; i < len; i++) {
      turn += gauss() * bend; turn *= 0.94;
      dir += turn;
      x += Math.cos(dir); y += Math.sin(dir);
      if (!dry(x, y)) return;
      const d = Math.hypot(x - cx, y - cy) / r0;
      const hill = 1 - Math.min(1, Math.max(0, (get(x, y, 2) - 0.45) * 3));
      const w = v * Math.exp(-d * 1.55) * hill;
      if (w < 0.006) return;
      if (rnd() < 0.82) dot(x + gauss() * 0.22, y + gauss() * 0.22, w * (0.35 + rnd() * rnd() * 1.6));
      if (rnd() < 0.10 * w) dot(x + gauss() * 2.4, y + gauss() * 2.4, w * 2.6);
      if (depth < 3 && rnd() < [0.30, 0.20, 0.12][depth]) walk(x, y, dir + (rnd() < 0.5 ? 1 : -1) * (1.5708 + gauss() * 0.16), (r0 * [0.95, 0.40, 0.18][depth]) * (0.35 + rnd()) * Math.exp(-d * 0.5), v * [0.62, 0.66, 0.7][depth], r0, cx, cy, depth + 1, 0.004);
    }
  };
  for (let i = 0; i < cities.length; i++) {
    const c = cities[i], r = c.r;
    const v = 0.5 + 0.5 * Math.min(1, r / (30 * U));
    if (r < 6 * U) { const n = 2 + r * r * 1.4; for (let q = 0; q < n; q++) { const x = c.x + gauss() * r * 0.42, y = c.y + gauss() * r * 0.42; if (dry(x, y)) dot(x, y, (0.18 + rnd() * rnd() * 0.9) * Math.min(1, 0.4 + r * 0.12)); } continue; }
    const roads = 5 + Math.floor(rnd() * 5), first = rnd() * 6.283;
    for (let q = 0; q < roads; q++) walk(c.x + gauss() * r * 0.05, c.y + gauss() * r * 0.05, first + (q / roads) * 6.283 + gauss() * 0.22, r * 2.6, v, r, c.x, c.y, 0, 0.010);
    // a ring road or two
    for (const R of r > 24 * U ? [0.42, 0.85] : [0.6]) { const n = R * r * 6.283; for (let q = 0; q < n; q++) { const A = q / (R * r), w = 1 + 0.10 * Math.sin(A * 3 + first) + 0.06 * Math.sin(A * 5 + first * 2); const x = c.x + Math.cos(A) * R * r * w, y = c.y + Math.sin(A) * R * r * w; if (dry(x, y) && rnd() < 0.8) dot(x, y, v * Math.exp(-R * 1.3) * (0.4 + rnd() * 0.8)); } }
    // and the middle, where there is no gap between two lamps
    const n = r * r * 0.9; for (let q = 0; q < n; q++) { const x = c.x + gauss() * r * 0.20, y = c.y + gauss() * r * 0.20; if (dry(x, y)) dot(x, y, 0.12 * v * (0.4 + rnd())); }
  }
  // roads from town to town: seen only because somebody put lamps along them
  const D = 210 * U;
  for (let i = 0; i < Math.min(cities.length, big + 700); i++) {
    const c = cities[i];
    const to = cities.slice(0, i < big ? big : cities.length).map((q, j) => [(q.x - c.x) ** 2 + (q.y - c.y) ** 2, j]).filter(([d, j]) => j !== i && d < D * D).sort((p, q) => p[0] - q[0]).slice(0, i < 86 ? 5 : i < big ? 3 : 1);
    for (const [d2, j] of to) {
      const q = cities[j], d = Math.sqrt(d2), n = Math.ceil(d), wob = gauss() * d * 0.07, wob2 = gauss() * d * 0.03, nx = -(q.y - c.y) / d, ny = (q.x - c.x) / d;
      const pts = []; let wet = 0;
      for (let m = 0; m <= n; m++) { const t = m / n, w = Math.sin(t * 3.1416) * wob + Math.sin(t * 6.283) * wob2; const x = c.x + (q.x - c.x) * t + nx * w, y = c.y + (q.y - c.y) * t + ny * w; if (!dry(x, y)) wet++; pts.push([x, y]); }
      if (wet > n * 0.04 + 1) continue;
      const v = i < big && j < big ? 0.15 : 0.07;
      for (const [x, y] of pts) { if (rnd() < 0.78) dot(x, y, v * (0.35 + rnd() * rnd() * 2.0)); if (rnd() < 0.022) for (let m = 0; m < 6; m++) dot(x + gauss() * 1.7, y + gauss() * 1.7, 0.28 * rnd()); }
    }
  }
  // fishing boats and platforms
  for (let i = 0; i < 260; i++) { const x = rnd() * L, y = rnd() * L; const h = get(x, y, 1); if (inside(x, y) && h < -0.004 && h > -0.14 && rnd() < 0.5) dot(x, y, 0.25 + rnd() * 0.5); }
  void soft;
  return { out, cities };
}
async function lights(land, size, seed) {
  const N = land.w;
  const live = await B.draw(LIVE, { tLand: land, uSeed: [seed * 4.1, seed * 2.3, seed * 6.7] }, N, N);
  const got = streets(B.read(live), N, size, seed);
  B.free(live);
  return got;
}
// Three grey pictures, one above the other: clouds, lamps, ground. Grey because
// a picture format is careful with brightness and careless with colour.
window.LOWS = [[0.385, -0.42, 0.23, 1], [-0.20, 0.16, 0.26, 1], [0.42, 0.30, 0.20, -1]];
window.go = async ({ size = 2048, seed = 5, sky = 2, gust = 0.09, over = 2, fine = 3072, only = "" } = {}) => {
  window.GUST = gust;
  const s3 = [seed * 13.7 % 90, seed * 7.31 % 90, seed * 29.3 % 90];
  const grey = async (code, t, w = size) => B.read(await B.draw(`uniform sampler2D t; void main() { vec4 a = vec4(0.0); for (int j = 0; j < 3; j++) for (int i = 0; i < 3; i++) a += texture(t, uv + (vec2(i, j) - 1.0) / 3.0 / uSize); a /= 9.0; float v; ${code} o = vec4(vec3(v), 1.0); }`, { t }, w, w, { format: "rgba8" }), "byte");
  const one = (rgba) => { const g = new Uint8Array(rgba.length / 4); for (let i = 0; i < g.length; i++) g[i] = rgba[i * 4]; return g; };
  const all = [];
  if (!only || only === "cloud") {
    const cloud = await weather(size * over, sky);
    all.push(B.parcel(only ? "sky-" + sky : "home-cloud", one(await grey("v = a.x;", cloud)), size, size, 1));
  }
  if (!only || only === "land") {
    const land = await B.draw(LAND, { uSeed: s3 }, fine, fine, { format: "rgba32f", wrapS: "clamp" });
    const { out, cities } = await lights(land, fine, seed);
    const lamps = B.texture(fine, fine, "r32f", out, { wrapS: "clamp" });
    all.push(B.parcel("home-lamps", one(await grey("v = sqrt(1.0 - exp(-a.x * 1.25));", lamps, fine)), fine, fine, 1));
    all.push(B.parcel("home-land", one(await grey("v = a.x < 0.0 ? 0.40 * exp(a.x * 5.0) : 0.50 + 0.50 * min(a.y * 0.9, 1.0);", land)), size, size, 1));
  }
  return all;
};
