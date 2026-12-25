// The gas the whole trip happens in. A real volume: dust thick enough to throw
// shadows, stars inside it that light it and blow it away, and an eye in the
// middle looking out. Where each star stands was chosen by hand, for the part
// of the page that looks that way.
const T = Math.PI * 2;
// u: how far round, 0..1; lat in degrees; how far away; how bright; how much room it has made; colour of its light
window.STARS = [
  // home, about, layers: .97 .. .73
  { u: 0.915, lat: 9, r: 1.55, power: 1.25, room: 0.44, tint: [0.10, 0.62, 1.0], edge: [1.0, 0.13, 0.62] },
  { u: 0.822, lat: -15, r: 1.35, power: 0.85, room: 0.32, tint: [0.42, 0.24, 1.0], edge: [1.0, 0.10, 0.70] },
  { u: 0.765, lat: 13, r: 1.7, power: 0.95, room: 0.40, tint: [0.16, 0.45, 1.0], edge: [0.85, 0.16, 1.0] },
  // jobs, education: .73 .. .62
  { u: 0.690, lat: -7, r: 1.45, power: 0.95, room: 0.36, tint: [0.75, 0.16, 0.9], edge: [1.0, 0.12, 0.45] },
  { u: 0.622, lat: 15, r: 1.6, power: 0.90, room: 0.38, tint: [0.08, 0.60, 0.95], edge: [0.55, 0.22, 1.0] },
  // certificates, skills: .60 .. .40
  { u: 0.545, lat: 5, r: 1.5, power: 1.15, room: 0.42, tint: [1.0, 0.20, 0.75], edge: [1.0, 0.10, 0.55] },
  { u: 0.462, lat: -13, r: 1.5, power: 0.95, room: 0.40, tint: [0.20, 0.35, 1.0], edge: [1.0, 0.14, 0.72] },
  { u: 0.392, lat: 11, r: 1.6, power: 1.0, room: 0.42, tint: [0.05, 0.66, 0.92], edge: [0.62, 0.20, 1.0] },
  // projects, hologram, contact: .36 .. -.03
  { u: 0.300, lat: -6, r: 1.5, power: 0.95, room: 0.38, tint: [0.45, 0.25, 1.0], edge: [1.0, 0.12, 0.66] },
  { u: 0.205, lat: 14, r: 1.55, power: 1.05, room: 0.42, tint: [0.06, 0.64, 1.0], edge: [0.80, 0.16, 0.95] },
  { u: 0.118, lat: -13, r: 1.5, power: 0.95, room: 0.36, tint: [0.70, 0.16, 1.0], edge: [1.0, 0.11, 0.55] },
  { u: 0.030, lat: 8, r: 1.65, power: 1.0, room: 0.40, tint: [0.12, 0.42, 1.0], edge: [1.0, 0.13, 0.75] },
];
// Seen from the middle, three holes in one cloud looked like a skull. More gas goes there.
window.FILL = [
  { u: 0.8747, lat: 7.6, r: 1.28, size: 0.17, more: 0.62 },
  { u: 0.8490, lat: 8.4, r: 1.25, size: 0.13, more: 0.55 },
  { u: 0.8345, lat: 7.2, r: 1.25, size: 0.16, more: 0.55 },
];
const GAS = `
  uniform sampler3D tN; uniform vec3 uSeed; uniform float uCut, uStep, uFar, uDust;
  uniform vec2 uLat, uTurn; // the band of the sky this picture is of, and how much of the way round
  uniform vec4 uFill[3]; uniform vec3 uMore; uniform vec4 uStar[12]; uniform vec4 uTint[12]; uniform vec3 uEdge[12];
  const mat3 TURN = mat3(0.00, 0.80, 0.60, -0.80, 0.36, -0.48, -0.60, -0.48, 0.64);
  float gn(vec3 p) { return texture(tN, p * 0.125).r; }
  float fbm(vec3 p, int n, float g) { float s = 0.0, a = 1.0; for (int i = 0; i < n * uOne; i++) { s += a * gn(p); p = TURN * p * 2.03 + 3.7; a *= g; } return s; }
  vec3 fbmv(vec3 p, int n) { return vec3(fbm(p, n, 0.5), fbm(p + vec3(3.4, 1.7, 5.9), n, 0.5), fbm(p + vec3(-7.2, 4.1, 2.3), n, 0.5)); }
  float ridge(vec3 p, int n) { float s = 0.0, a = 0.55, w = 1.0; for (int i = 0; i < n * uOne; i++) { float v = 1.0 - min(abs(gn(p)) * 2.1, 1.0); v *= v; s += v * a * w; w = clamp(v * 1.7, 0.0, 1.0); p = TURN * p * 2.11 + 1.9; a *= 0.58; } return s; }
  float rnd(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }

  // above zero is inside a cloud
  float body(vec3 p, int fine, vec3 w) {
    vec3 q = p + w * 0.34;
    float big = fbm(q * 1.25 + uSeed.zxy, 3, 0.5);
    float mid = fbm(q * 3.3 + uSeed.yzx, fine, 0.655);
    float vein = ridge(q * 2.6 + w * 0.9, fine);
    return big * 1.05 + mid * 0.33 + (vein - 0.55) * 0.60;
  }
  // a star clears the space round itself, except in the shadow of what is too thick to move
  float room(vec3 p, vec3 w, out float haze) {
    float d = 0.0; haze = 0.0;
    vec3 pw = p + w * 0.16;
    for (int i = 0; i < 12; i++) {
      vec3 e = pw - uStar[i].xyz; float r = length(e), R = r / uStar[i].w;
      if (R > 2.6) continue;
      vec3 way = e / max(r, 1e-4) + w * 0.22;
      float spoke = fbm(way * 2.4 + uStar[i].xyz * 5.0 + r * 1.3, 5, 0.58);
      float k = exp(-R * R * 1.05);
      d += k * (1.45 - 1.25 * smoothstep(0.00, 0.50, spoke) * smoothstep(0.35, 1.0, R));
      haze += k;
    }
    return d;
  }
  float dust(vec3 p, int fine, out float haze) {
    vec3 w = fbmv(p * 1.05 + uSeed, 3);
    float up = p.y / length(p) + w.y * 0.10;
    // a sea of it below, a ceiling above, and room to fly between them
    float bias = uCut + 0.34 - 0.62 * smoothstep(0.02, -0.40, up) - 0.40 * smoothstep(0.16, 0.50, up);
    float fill = 0.0;
    for (int i = 0; i < 3; i++) { vec3 e = (p - uFill[i].xyz) / uFill[i].w; fill += uMore[i] * exp(-dot(e, e)); }
    return body(p, fine, w) - room(p, w, haze) - bias + fill;
  }
  vec3 look(vec2 at) {
    float th = (mix(uTurn.x, uTurn.y, at.x) - 0.5) * 6.28318531, la = mix(uLat.x, uLat.y, at.y);
    return vec3(cos(la) * cos(th), sin(la), cos(la) * sin(th));
  }
  void main() {
    vec3 dir = look(uv);
    vec3 sum = vec3(0.0), left = vec3(1.0);
    float dice = rnd(gl_FragCoord.xy), r = 0.92 + uStep * dice;
    for (int s = 0; s < 700; s++) {
      if (r > uFar || max(left.r, max(left.g, left.b)) < 0.01) break;
      vec3 p = dir * r;
      float haze, d = dust(p, 7, haze);
      float front = smoothstep(0.92, 1.10, r);
      float thick = smoothstep(0.0, 0.075, d) * front;
      float thin = (0.016 + 0.075 * smoothstep(-0.60, 0.02, d) + 0.050 * haze) * front;
      float rho = thick * uDust + thin;
      // long strides through nothing, short ones up to a wall and into it
      float ds = d > 0.0 ? uStep * 0.32 : uStep * clamp(0.32 - d * 4.0, 0.32, 1.7);
      ds *= 0.8 + 0.4 * fract(dice + float(s) * 0.618);
      // what a thick piece sends back, and what a thin one does
      vec3 wall = vec3(0.016, 0.006, 0.038), mist = vec3(0.010, 0.013, 0.046);
      float kind = fbm(p * 1.55 + 4.4, 3, 0.5), hue = smoothstep(0.02, 0.42, kind), rose = smoothstep(-0.10, -0.42, kind);
      for (int i = 0; i < 12; i++) {
        vec3 e = uStar[i].xyz - p; float q = dot(e, e);
        float flux = uTint[i].w * 0.085 / (q + 0.045);
        if (flux < 0.045) continue;
        float far_ = sqrt(q); vec3 to = e / far_;
        // is there anything in the way
        float shade = 0.0, step_ = 0.016, at = step_ * (0.4 + 0.6 * fract(dice * 7.0 + float(s) * 0.414));
        for (int j = 0; j < 7 * uOne; j++) { if (at > far_) break; float h; float k = dust(p + to * at, 4, h); shade += smoothstep(-0.02, 0.16, k) * step_; at += step_; step_ *= 1.62; }
        float open = exp(-shade * uDust * 2.5);
        // hydrogen burns where the light first strikes the cloud; the dust behind it only scatters
        float skin = exp(-max(d, 0.0) * 7.0);
        // not every cloud is made of the same thing
        vec3 edge = mix(uEdge[i], vec3(0.40, 0.13, 1.0), hue * 0.80);
        edge = mix(edge, vec3(1.0, 0.13, 0.36), rose * 0.35);
        wall += flux * open * (edge * skin * 1.42 + uTint[i].rgb * 0.24);
        mist += flux * open * uTint[i].rgb * 0.80;
      }
      vec3 stop = vec3(0.80, 1.0, 1.22) * rho * 6.5;
      vec3 through = exp(-stop * ds);
      sum += left * (wall * thick * uDust + mist * thin) / max(rho, 1e-5) * (1.0 - through);
      left *= through;
      r += ds;
    }
    // what is behind all of it
    float back = fbm(dir * 2.3 + 1.7, 6, 0.55);
    sum += left * mix(vec3(0.0015, 0.0018, 0.0070), vec3(0.020, 0.008, 0.050), smoothstep(-0.1, 0.75, back));
    o = vec4(sum, left.g);
  }`;
const MEND = `uniform sampler2D t; uniform float uGain, uBite; void main() { vec3 a = vec3(0.0); for (int j = 0; j < 2; j++) for (int i = 0; i < 2; i++) a += texture(t, uv + (vec2(i, j) - 0.5) * 0.5 / uSize).rgb; a *= 0.25 * uGain;
  // deeper where it is already dark, so there is something to read against
  float l = max(a.r, max(a.g, a.b)); a *= pow(clamp(l / 0.22, 0.0, 1.0), uBite);
  o = vec4(pow(clamp(a, 0.0, 1.0), vec3(1.0 / 3.0)), 1.0); }`;
const VEIL = `uniform sampler2D t; void main() { o = vec4(vec3(sqrt(clamp(texture(t, uv).a, 0.0, 1.0))), 1.0); }`;
window.go = async ({ w = 2048, h = 410, lat = 36, over = 1, seed = 3, cut = 0.10, dust = 9, step = 0.016, far = 2.3, gain = 0.42, bite = 0.45, u0 = 0, u1 = 1, lat0 = null, lat1 = null, veil = 0, name = "nebula" } = {}) => {
  const star = new Float32Array(48), tint = new Float32Array(48), edge = new Float32Array(36);
  STARS.forEach((s, i) => { const a = (s.u - 0.5) * T, b = (s.lat * Math.PI) / 180; star.set([Math.cos(b) * Math.cos(a) * s.r, Math.sin(b) * s.r, Math.cos(b) * Math.sin(a) * s.r, s.room], i * 4); tint.set([...s.tint, s.power], i * 4); edge.set(s.edge, i * 3); });
  const noise = B.cube(128, 8, seed), fill = new Float32Array(12);
  FILL.forEach((s, i) => { const a = (s.u - 0.5) * T, b = (s.lat * Math.PI) / 180; fill.set([Math.cos(b) * Math.cos(a) * s.r, Math.sin(b) * s.r, Math.cos(b) * Math.sin(a) * s.r, s.size], i * 4); });
  const raw = await B.draw(GAS, { tN: noise, uSeed: [seed * 1.37, seed * 2.91, seed * 0.73], uCut: cut, uStep: step, uFar: far, uDust: dust, uTurn: [u0, u1], uLat: [((lat0 ?? -lat) * Math.PI) / 180, ((lat1 ?? lat) * Math.PI) / 180], uFill: { many: 4, data: fill }, uMore: FILL.map((s) => s.more), uStar: { many: 4, data: star }, uTint: { many: 4, data: tint }, uEdge: { many: 3, data: edge } }, w * over, h * over, { tile: 128 });
  const out = await B.draw(veil ? VEIL : MEND, { t: raw, uGain: gain, uBite: bite }, w, h, { format: "rgba8" });
  const px = B.read(out, "byte"), rgb = new Uint8Array(w * h * 3);
  for (let i = 0, j = 0; i < px.length; i += 4) { rgb[j++] = px[i]; rgb[j++] = px[i + 1]; rgb[j++] = px[i + 2]; }
  return [B.parcel(name, rgb, w, h, 3)];
};
