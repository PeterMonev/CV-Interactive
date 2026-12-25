import * as THREE from "three";
import { createGlobe, dressWorlds } from "../globe.js";
import { ball } from "../ball.js";
import { sign, lettering, MONO } from "../props.js";
import { WORLD_AHEAD, worldStop } from "../route.js";
import { ramp } from "../timeline.js";

// Skills: five worlds, one for each field, and none of them is a sphere with a
// different colour on it. The cities of Languages are written in code, Frontend
// is all surface, Backend is what burns underneath, Databases is laid down in
// strata, and Tools is one machine from pole to pole.

const R = 26;

const HASH = /* glsl */ `
  float h1(float p) { return fract(sin(p * 91.345) * 47453.5453); }
  float h2(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
`;

// 0 — languages: by night it can be seen what the towns are made of
const SPEECH = /* glsl */ `
  uniform sampler2D tCode;
  ${HASH}
  float landAt(vec2 at) { return texture2D(tA, vec2(at.x + 0.37, 1.0 - at.y)).r; }
  vec3 surface() {
    vec4 g1 = texture2D(tGrain, vUv * vec2(46.0, 23.0));
    float g2 = texture2D(tGrain, vUv * vec2(142.0, 71.0) + 0.37).g;
    float raw = landAt(vUv);
    float dry = smoothstep(0.112, 0.140, raw + (g2 - 0.5) * 0.02 * soft);
    float slope = clamp(1.0 + (raw - landAt(vUv + slide(Along * 0.004))) * 8.0, 0.35, 1.7);

    float rows = 42.0, y = vUv.y * rows, row = floor(y), fy = y - row;
    float reps = max(1.0, floor(3.1 * cos((row + 0.5) / rows * 3.14159 - 1.5708) + 0.5));
    float x = vUv.x * reps + h1(row + 7.0) + uTime * (h1(row) > 0.5 ? 1.0 : -1.0) * (0.0012 + 0.0030 * h1(row + 3.0));
    float line = mod(row * 7.0 + floor(h1(row) * 40.0), 32.0);
    vec2 at = vec2(x, (line + fy) / 32.0), dx = vec2(dFdx(vUv.x) * reps, dFdx(y) / 32.0), dy = vec2(dFdy(vUv.x) * reps, dFdy(y) / 32.0);
    vec3 code = textureGrad(tCode, at, dx, dy).rgb, haze = textureGrad(tCode, at, dx * 7.0, dy * 7.0).rgb;
    code *= code;
    // some of the land is all lamps and some of it is still asleep
    float busy = dry * (0.30 + 0.70 * smoothstep(0.36, 0.60, texture2D(tGrain, vUv * vec2(3.0, 1.5) + 0.13).r)) * smoothstep(0.16, 0.42, cosLat);
    float dark = night() * uWake;
    vec3 lamps = (code * (1.15 + 1.5 * g2) * 1.75 + haze * haze * 0.70 + vec3(1.0, 0.62, 0.72) * smoothstep(0.60, 0.80, g2) * smoothstep(0.45, 0.62, g1.r) * 0.16) * busy * dark;

    vec3 sea = mix(vec3(0.0035, 0.0065, 0.0340), vec3(0.012, 0.034, 0.090), smoothstep(0.03, 0.12, raw));
    vec3 soil = mix(vec3(0.120, 0.070, 0.190), vec3(0.460, 0.330, 0.480), smoothstep(0.14, 0.62, raw + (g1.r - 0.5) * 0.26 * soft));
    // by day the streets are lines cut into the plain
    soil *= 1.0 - 0.42 * max(code.r, max(code.g, code.b));
    vec2 drift = vec2(uTime * 0.0005 + 0.11, 0.0);
    vec3 lit = mix(sea, soil * slope, dry) * (sunlight(0.0) * max(mu, 0.0) * (1.0 - 0.72 * shaded(drift, 0.40, 0.92, 0.010)) + dome());
    vec3 h = normalize(S + V);
    lit += sunlight(0.0) * (pow(max(dot(N, h), 0.0), 500.0) * 0.9 + pow(max(dot(N, h), 0.0), 70.0) * 0.10) * (1.0 - dry) * (0.5 + g1.g) * smoothstep(-0.02, 0.05, mu);
    vec3 col = lit + lamps + mix(vec3(0.0016, 0.0026, 0.0130), vec3(0.0170, 0.0115, 0.0360) * (0.35 + raw + g1.r * 0.4) * slope, dry);
    vec4 w = weather(drift, 0.40, 0.92, 0.010, (haze * busy * 0.75 + vec3(0.046, 0.042, 0.110)) * dark);
    return mix(col, w.rgb, w.a * 0.84);
  }
`;

// 1 — frontend: water, weather, light
const GLASS = /* glsl */ `
  vec3 surface() {
    vec4 g1 = texture2D(tGrain, vUv * vec2(46.0, 23.0));
    float g2 = texture2D(tGrain, vUv * vec2(142.0, 71.0) + 0.37).g;
    float raw = texture2D(tA, vUv).r;
    float dry = smoothstep(0.44, 0.50, raw + (g2 - 0.5) * 0.02 * soft), hill = max(raw - 0.5, 0.0) * 2.0;
    float slope = clamp(1.0 + (raw - texture2D(tA, vUv + slide(Along * 0.0030)).r) * 15.0, 0.25, 1.85);
    vec3 sea = mix(vec3(0.0010, 0.0120, 0.0700), vec3(0.0020, 0.0800, 0.2300), smoothstep(0.03, 0.22, raw));
    float shoal = smoothstep(0.17, 0.43, raw);
    sea = mix(sea, vec3(0.006, 0.470, 0.500), shoal * shoal * (0.75 + 0.5 * g1.r));
    sea = mix(sea, vec3(0.330, 0.760, 0.660), smoothstep(0.385, 0.45, raw) * 0.75);
    vec3 wood = mix(vec3(0.090, 0.006, 0.070), vec3(0.560, 0.060, 0.260), smoothstep(0.28, 0.72, g1.r * 0.45 + g2 * 0.25 + texture2D(tGrain, vUv * vec2(9.0, 4.5)).r * 0.30));
    vec3 soil = mix(vec3(0.800, 0.640, 0.500), wood, smoothstep(0.015, 0.085, hill + (g1.r - 0.5) * 0.10 * soft));
    soil = mix(soil, vec3(0.360, 0.215, 0.300), smoothstep(0.24, 0.50, hill + (g1.r - 0.5) * 0.20 * soft));
    soil = mix(soil, vec3(0.880, 0.900, 0.960), smoothstep(0.66, 0.84, hill + (g2 - 0.5) * 0.12));
    vec2 drift = vec2(uTime * 0.0006 + 0.52, 0.0);
    float under = shaded(drift, 0.34, 0.94, 0.010);
    vec3 col = mix(sea, soil * slope, dry) * (sunlight(0.0) * max(mu, 0.0) * (1.0 - 0.70 * under) + dome());
    // the sun lies on open water, in as many pieces as there are waves
    float nh = max(dot(N, normalize(S + V)), 0.0);
    col += sunlight(0.0) * (pow(nh, 1500.0) * 0.8 * (0.4 + 1.2 * g2) + pow(nh, 160.0) * 0.17 * (0.3 + 1.4 * g2) + pow(nh, 24.0) * 0.045) * (1.0 - dry) * (1.0 - under) * smoothstep(-0.02, 0.05, mu);
    col += mix(vec3(0.0010, 0.0030, 0.0105), vec3(0.0060, 0.0040, 0.0110), dry);
    vec4 w = weather(drift, 0.34, 0.94, 0.010, vec3(0.010, 0.015, 0.032) * night());
    col = mix(col, w.rgb, w.a * 0.95);
    // Aurora: an oval round the pole, hung in folds from sixty miles up.
    float dark = 1.0 - smoothstep(-0.18, 0.16, mu);
    if (dark > 0.0) {
      vec3 M = normalize(vec3(0.16, 0.97, -0.18)), X = normalize(cross(M, vec3(0.0, 0.0, 1.0))), Y = cross(M, X), glow = vec3(0.0);
      for (int i = 0; i < 5 * uOne; i++) {
        float k = float(i) / 4.0;
        vec3 p = normalize(N + (V - N * nv) * (0.010 + 0.042 * k) / max(nv, 0.12));
        float q = abs(dot(p, M)), lon = atan(dot(p, X), dot(p, Y)) * 0.15915494;
        float bend = (textureLod(tGrain, vec2(lon * 2.0, uTime * 0.003), 3.0).r - 0.5) * 0.12 + (textureLod(tGrain, vec2(lon * 6.0, 0.4 + uTime * 0.005), 2.0).r - 0.5) * 0.035;
        float off = (q - 0.905 - bend) * 46.0;
        float fold = textureLod(tGrain, vec2(lon * 34.0, 0.7 + uTime * 0.012), 1.0).r;
        glow += mix(vec3(0.03, 1.00, 0.52), vec3(0.80, 0.10, 0.90), k * k) * (exp(-off * off) + exp(-abs(off) * 0.55) * 0.16) * (0.25 + 1.5 * smoothstep(0.35, 0.75, fold)) * (1.0 - 0.55 * k);
      }
      col += glow * dark * uWake * 0.26;
    }
    return col;
  }
`;

// 2 — backend: a crust with the work showing through
const FORGE = /* glsl */ `
  float highAt(vec2 at) { return texture2D(tB, at).r; }
  vec3 surface() {
    vec4 g1 = texture2D(tGrain, vUv * vec2(46.0, 23.0));
    float g2 = texture2D(tGrain, vUv * vec2(142.0, 71.0) + 0.37).g;
    float h = highAt(vUv);
    vec2 e = vec2(1.0 / 2048.0, 1.0 / 1024.0);
    float hx = highAt(vUv + vec2(e.x, 0.0)) - highAt(vUv - vec2(e.x, 0.0)), hy = highAt(vUv + vec2(0.0, e.y)) - highAt(vUv - vec2(0.0, e.y));
    vec3 lean = normalize(N - (East * hx / max(cosLat, 0.2) + North * hy) * 7.5 + ((g1.rgb - 0.5) * 0.10 + (g2 - 0.5) * 0.10) * soft);
    float face = max(dot(lean, S), 0.0) * smoothstep(-0.03, 0.05, mu);
    // Low light and high mountains: whatever stands between this place and the
    // sun. The ground is thirty times as rough as it would be.
    float far_ = length(S - N * mu), climb = mu / max(far_, 1e-3), open = 1.0;
    for (int i = 1; i <= HOPS * uOne; i++) {
      float l = 0.0030 * float(i) * (0.6 + 0.4 * float(i));
      open = min(open, 1.0 - smoothstep(0.0, 0.05, highAt(vUv + slide(Along * l)) - h - l * max(climb, 0.0) / 0.040));
    }
    float heat = texture2D(tA, vUv).r, near_ = texture2D(tA, vUv, 3.0).r, wide = texture2D(tA, vUv, 5.4).r;
    vec3 rock = mix(vec3(0.030, 0.021, 0.034), vec3(0.310, 0.200, 0.235), smoothstep(0.28, 0.72, h + (g1.r - 0.5) * 0.20 * soft));
    rock *= 0.70 + 0.60 * g2;
    rock = mix(rock, vec3(0.020, 0.012, 0.018), smoothstep(0.05, 0.45, near_)); // burnt round the edges
    vec3 col = rock * (sunlight(0.0) * face * open + dome());
    // it breathes: what comes up here went down somewhere else
    float beat = 0.82 + 0.18 * sin(uTime * 0.9 + texture2D(tGrain, vUv * vec2(2.0, 1.0)).r * 26.0);
    float hot = clamp(heat * (0.72 + 0.56 * g2) * beat, 0.0, 1.0);
    vec3 fire = mix(vec3(0.30, 0.000, 0.055), vec3(1.00, 0.050, 0.200), smoothstep(0.06, 0.42, hot));
    fire = mix(fire, vec3(1.00, 0.360, 0.220), smoothstep(0.36, 0.72, hot));
    fire = mix(fire, vec3(1.00, 0.860, 0.620), smoothstep(0.70, 1.00, hot));
    col += fire * hot * (0.55 + 4.6 * hot * hot) * uWake;
    col += (vec3(1.00, 0.060, 0.190) * near_ * near_ * 0.55 + vec3(0.90, 0.030, 0.200) * wide * wide * 0.40) * (0.35 + rock * 3.0) * uWake;
    // ash, black from above and red from below
    vec2 drift = vec2(uTime * 0.0009 + 0.31, 0.0);
    vec4 w = weather(drift, 0.55, 1.05, 0.012, vec3(0.0));
    vec3 ash = w.rgb * vec3(0.150, 0.115, 0.130) + vec3(0.85, 0.035, 0.120) * (near_ * 0.10 + wide * 0.16) * uWake + vec3(0.0030, 0.0018, 0.0040);
    return mix(col, ash, w.a * 0.86);
  }
`;

// 3 — databases: strata, laid down one on another, and platters round them
const GROOVES = /* glsl */ `
  float n1(float p) { float i = floor(p), f = fract(p); return mix(h1(i), h1(i + 1.0), f * f * (3.0 - 2.0 * f)); }
  // how much there is at this distance; px is how much of it one pixel covers
  float iceAt(float k, float px) {
    float a = 0.20 + 0.80 * smoothstep(0.12, 0.78, n1(k * 15.0 + 3.0));
    a += (n1(k * 63.0 + 11.0) - 0.5) * 0.62 * smoothstep(0.0120, 0.0040, px) + (n1(k * 250.0 + 5.0) - 0.5) * 0.52 * smoothstep(0.0032, 0.0010, px) + (n1(k * 960.0) - 0.5) * 0.40 * smoothstep(0.0009, 0.0003, px);
    a *= smoothstep(0.0, 0.010, abs(k - 0.640) - 0.026) * smoothstep(0.0, 0.005, abs(k - 0.262) - 0.007) * smoothstep(0.0, 0.004, abs(k - 0.866) - 0.006);
    return clamp(a, 0.0, 1.0) * smoothstep(0.0, 0.020, k) * smoothstep(1.0, 0.985, k);
  }
`;
const RING_IN = 1.26;
const RING_OUT = 1.98;
const STRATA = /* glsl */ `
  ${HASH}
  ${GROOVES}
  vec3 surface() {
    vec2 at = vUv + vec2(uTime * 0.0004, 0.0);
    vec3 c = texture2D(tA, at).rgb;
    float g = texture2D(tGrain, vUv * vec2(90.0, 45.0)).r, l = dot(c, vec3(0.3, 0.5, 0.2));
    // the white belts stand higher than the dark ones, and near the edge of the day it shows
    float l1 = dot(texture2D(tA, at + slide(Along * 0.0045)).rgb, vec3(0.3, 0.5, 0.2)), l2 = dot(texture2D(tA, at + slide(Along * 0.013)).rgb, vec3(0.3, 0.5, 0.2));
    float relief = clamp(1.0 + (l - l1) * 1.9 + (l - l2) * 0.7, 0.35, 1.7);
    c = mix(vec3(l), c, 1.22);
    c = max(c, 0.0) * (0.92 + 0.16 * g);
    // the platters' own shadow, lying across the clouds
    float t = -N.y / (abs(S.y) < 1e-3 ? 1e-3 : S.y);
    float r = length((N + S * t).xz), k = (r - ${RING_IN.toFixed(3)}) / ${(RING_OUT - RING_IN).toFixed(3)};
    float shade = t > 0.0 && k > 0.0 && k < 1.0 ? iceAt(k, 0.006) : 0.0;
    float day = pow(max(mu, 0.0), 0.85) * smoothstep(-0.02, 0.06, mu);
    vec3 col = c * (sunlight(0.6) * day * mix(relief, 1.0, smoothstep(0.35, 1.0, mu) * 0.6) * (1.0 - shade * 0.86) * 0.80 + dome() * 0.55);
    // light from the platters on the side that has no sun
    col += c * vec3(0.10, 0.30, 0.34) * 0.10 * night() * smoothstep(0.0, 0.5, N.y * sign(S.y));
    // Every layer keeps its own records, and after dark they can be seen going
    // round: rows of them, each at the speed of its belt.
    float dark = night() * uWake, px = fwidth(vUv.x) * 560.0;
    if (dark > 0.0) {
      float y = vUv.y * 150.0, id = floor(y), f = fract(y), turn = uTime * (h1(id + 5.0) - 0.5) * 0.030;
      float cx = (vUv.x + turn) * floor(560.0 * max(0.15, cos((id + 0.5) / 150.0 * 3.14159 - 1.5708))), cell = floor(cx), q = fract(cx);
      float full = step(0.62, h2(vec2(floor(cell / 7.0), id))) * step(0.72, h1(id * 1.7));
      float rec = full * step(0.30, h2(vec2(cell, id))) * smoothstep(0.02, 0.18, q) * smoothstep(0.98, 0.80, q) * smoothstep(0.18, 0.34, f) * smoothstep(0.82, 0.66, f);
      rec = mix(rec, full * 0.30, smoothstep(0.35, 1.0, px));
      vec3 ink = h1(id + 31.0) > 0.68 ? vec3(1.0, 0.22, 0.75) : (h1(id + 31.0) > 0.30 ? vec3(0.12, 1.0, 0.76) : vec3(0.30, 0.72, 1.0));
      col += ink * rec * (0.35 + 1.9 * step(0.86, h2(vec2(cell + floor(uTime * 0.7 + h1(cell) * 3.0), id)))) * dark * smoothstep(0.2, 0.5, cosLat);
    }
    return col;
  }
`;

// 4 — tools: a planet that has been built, and somebody on shift
const WORKS = /* glsl */ `
  float lampsAt(vec2 at, float blur) { return -log(1.0 - min(texture2D(tA, at, blur).r, 0.985)); }
  vec3 surface() {
    vec4 g1 = texture2D(tGrain, vUv * vec2(46.0, 23.0));
    float g2 = texture2D(tGrain, vUv * vec2(142.0, 71.0) + 0.37).g;
    float roof = texture2D(tB, vUv).r;
    float edge = clamp(1.0 + (roof - texture2D(tB, vUv + slide(Along * 0.0022)).r) * 4.2, 0.30, 1.9);
    float street = lampsAt(vUv, 0.0), haze = lampsAt(vUv, 2.6), wide = lampsAt(vUv, 4.8);
    vec3 metal = mix(vec3(0.016, 0.019, 0.034), vec3(0.400, 0.400, 0.470), smoothstep(0.30, 0.82, roof + (g1.r - 0.5) * 0.14 * soft));
    // copper where the big machines are
    metal = mix(metal, metal * vec3(1.55, 0.86, 0.62), smoothstep(0.52, 0.64, texture2D(tGrain, vUv * vec2(4.0, 2.0) + 0.57).r) * 0.8);
    metal *= 0.82 + 0.36 * g2;
    vec3 sun = sunlight(0.0) * smoothstep(-0.03, 0.05, mu);
    vec3 col = metal * edge * (sun * max(mu, 0.0) + dome());
    // roofs are not water, but they are not grass either
    float nh = max(dot(N, normalize(S + V)), 0.0);
    col += sun * (pow(nh, 18.0) * 0.20 + pow(nh, 240.0) * 0.60) * smoothstep(0.30, 0.80, roof) * edge * (0.4 + g1.g);
    float dark = mix(0.10, 1.0, night()) * uWake;
    // what is built in one of the big yards goes out to all the others: a ring of
    // light that runs from the middle and wakes every street it crosses
    vec3 yard[5];
    yard[0] = vec3(-0.609, 0.792, -0.045); yard[1] = vec3(0.946, -0.311, 0.097); yard[2] = vec3(-0.734, -0.675, 0.072); yard[3] = vec3(0.378, -0.871, 0.313); yard[4] = vec3(0.088, 0.811, -0.578);
    float wave = 0.0, heart = 0.0;
    for (int i = 0; i < 5 * uOne; i++) {
      float a = acos(clamp(dot(N, yard[i]), -1.0, 1.0)), t = fract(uTime * 0.085 + float(i) * 0.37);
      float q = (a - t * 1.25) * 26.0;
      wave += exp(-q * q) * (1.0 - t) * smoothstep(0.0, 0.08, t);
      heart += exp(-a * a * 160.0);
    }
    // mostly white, some of it cyclamen, the odd one still sodium
    float kind = texture2D(tGrain, vUv * vec2(5.0, 2.5) + 0.21).r;
    vec3 tone = mix(vec3(1.00, 0.17, 0.62), vec3(1.00, 0.74, 0.50), smoothstep(0.34, 0.48, kind));
    tone = mix(tone, vec3(0.42, 0.80, 1.00), smoothstep(0.56, 0.68, kind));
    vec3 lamps = tone * (1.0 - exp(-street * 1.35)) * 1.65 + mix(tone, vec3(1.0, 0.95, 0.90), 0.8) * max(street - 0.95, 0.0) * 0.75 + tone * (haze * 0.20 + wide * 0.26);
    lamps *= 0.62 + 0.55 * g2;
    col += lamps * dark * (1.0 + wave * 2.8) + vec3(1.0, 0.35, 0.72) * (wave * 0.045 + heart * 0.16) * dark;
    return col + vec3(0.0030, 0.0026, 0.0070);
  }
`;

// sun: from which side the light comes there, yaw and pitch. They are light
// years apart, whatever the page says, so each one has its own.
const KINDS = [
  { tag: 0x8b5cf6, sun: [52, 16], tilt: [0.10, 0.22], turn: 0.62, surface: SPEECH, air: { height: 0.0052, blue: [0.110, 0.070, 0.300], ozone: [0.004, 0.090, 0.004], dust: 0.024, power: 1.7, night: [0.0032, 0.0024, 0.0085] }, dome: [0.09, 0.09, 0.21], white: 1.45 },
  { tag: 0x00e5ff, sun: [-116, 24], tilt: [0.18, -0.30], turn: 0.30, surface: GLASS, air: { height: 0.0056, blue: [0.040, 0.130, 0.320], ozone: [0.010, 0.060, 0.004], dust: 0.008, power: 0.80, night: [0.0014, 0.0050, 0.0066] }, dome: [0.05, 0.10, 0.18], white: 1.30 },
  { tag: 0xff3ec9, sun: [-40, 16], tilt: [0.06, 0.16], turn: 0.05, surface: FORGE, air: { height: 0.0060, blue: [0.260, 0.050, 0.130], ozone: [0.000, 0.100, 0.050], dust: 0.022, power: 1.15, night: [0.0085, 0.0010, 0.0036] }, dome: [0.09, 0.03, 0.06], white: 1.60 },
  { tag: 0x5eead4, sun: [-94, 36], tilt: [0.34, -0.30], turn: 0.55, surface: STRATA, air: { height: 0.0060, blue: [0.030, 0.165, 0.190], ozone: [0.060, 0.010, 0.004], dust: 0.008, power: 0.70, night: [0.0010, 0.0052, 0.0050] }, dome: [0.02, 0.08, 0.09], white: 1.22 },
  { tag: 0xfbbf24, sun: [-42, 18], tilt: [0.12, 0.20], turn: 0.86, surface: WORKS, air: { height: 0.0048, blue: [0.085, 0.050, 0.170], ozone: [0.000, 0.040, 0.002], dust: 0.010, power: 1.05, night: [0.0050, 0.0020, 0.0060] }, dome: [0.07, 0.07, 0.13], white: 1.45 },
];

const SOURCE = [
  "const app = express();", "public class SongService : ISongService", "useEffect(() => { load(); }, []);", "$request->validate(['email' => 'required']);",
  "await db.SaveChangesAsync();", "Route::get('/orders', [OrderController::class, 'index']);", "type Props = { title: string; live?: boolean };",
  "return songs.Where(s => s.BandId == id).ToList();", "export default function App() {", "foreach ($items as $item) { $total += $item->price; }",
  "interface Rehearsal { id: number; startsAt: Date }", "[HttpPost(\"rehearsals\")]", "const [state, setState] = useState(null);", "public async Task<IActionResult> Details(int id)",
  "function debounce(fn, ms) { let t; return (...a) => {} }", "Schema::create('orders', function (Blueprint $table) {", "builder.Services.AddScoped<IBandService, BandService>();",
  "router.post('/login', async (req, res) => {", "enum Status { Draft, Sent, Done }", "namespace App\\Http\\Controllers;", "var builder = WebApplication.CreateBuilder(args);",
  "if (!ModelState.IsValid) return View(model);", "document.querySelector('#root')", "public function up(): void", "import { useMemo } from 'react';", "record SetlistItem(int Position, string Title);",
  "module.exports = router;", "try { await next(); } catch (err) { next(err); }", "$user = User::findOrFail($id);", "app.MapHub<NotificationHub>(\"/notify\");",
  "type Id<T> = T extends { id: infer U } ? U : never;", "echo json_encode($payload);",
];

// The way an editor would show it: what a word is, is what colour it has.
const WORDS = /^(const|let|var|function|return|export|default|public|class|async|await|foreach|as|interface|type|enum|namespace|if|import|from|record|try|catch|new|void|string|int|number|boolean|never|infer|extends|echo|null)$/;
function highlight(ctx, text, x, y) {
  for (const m of text.matchAll(/("[^"]*"|'[^']*')|(\$?[A-Za-z_]\w*)|(\d+)|(\s+)|([^\sA-Za-z0-9_"'$]+|.)/g)) {
    const s = m[0];
    const next = text[m.index + s.length];
    if (m[1]) ctx.fillStyle = "#6ff5d8";
    else if (m[2]) ctx.fillStyle = WORDS.test(s) ? "#ff4fce" : next === "(" ? "#5fdcff" : s[0] === "$" ? "#ffb7e6" : /^[A-Z]/.test(s) ? "#b9a2ff" : "#f2f5ff";
    else if (m[3]) ctx.fillStyle = "#ffd9a0";
    else ctx.fillStyle = "#97a4e0";
    if (!m[4]) ctx.fillText(s, x, y);
    x += ctx.measureText(s).width;
  }
}

export async function createWorlds(stage, props, breath) {
  const { small, clock } = stage;
  const group = new THREE.Group();
  const bins = [];

  // thirty-two lines of the four languages the planet is named for
  const codeSign = sign(small ? 1024 : 2048, small ? 512 : 1024, () => {});
  {
    const { width: w, height: h } = codeSign.canvas;
    const ctx = codeSign.canvas.getContext("2d");
    const lh = h / 32;
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, w, h);
    ctx.textBaseline = "middle";
    ctx.font = `600 ${lh * 0.76}px ${MONO}`;
    for (let i = 0; i < 32; i++) {
      if (i % 4 === 0) await breath();
      let x = 0;
      let k = i;
      const parts = [];
      while (x < w) {
        const s = `${SOURCE[k % SOURCE.length]}   `;
        const m = ctx.measureText(s).width;
        parts.push([s, m]);
        x += m;
        k += 11;
      }
      const squeeze = w / x; // the line has to meet itself round the back
      ctx.save();
      ctx.scale(squeeze, 1);
      x = 0;
      parts.forEach(([s, m]) => {
        highlight(ctx, s, x, (i + 0.52) * lh);
        x += m;
      });
      ctx.restore();
    }
  }
  codeSign.texture.wrapS = codeSign.texture.wrapT = THREE.RepeatWrapping;
  codeSign.texture.colorSpace = THREE.NoColorSpace;

  const sphere = ball(R, small ? 96 : 160, small ? 48 : 80);
  const moonGeo = ball(0.5, 24, 16);
  const orbitGeo = new THREE.RingGeometry(0.9965, 1.0035, 180, 1);

  const planets = [];
  for (const [i, kind] of KINDS.entries()) {
    await breath();
    const globe = createGlobe(stage, {
      radius: R, air: kind.air, white: kind.white, dome: kind.dome, geometry: sphere,
      surface: kind.surface.replace(/HOPS/g, small ? "3" : "6"),
      uniforms: i === 0 ? { tCode: { value: codeSign.texture } } : {},
    });
    const g = globe.group;
    globe.axis.rotation.set(kind.tilt[0], 0, kind.tilt[1]);

    let ring = null;
    if (i === 3) {
      const geo = new THREE.RingGeometry(R * RING_IN, R * RING_OUT, small ? 160 : 256, 1);
      geo.rotateX(-Math.PI / 2);
      ring = new THREE.Mesh(geo, new THREE.ShaderMaterial({
        side: THREE.DoubleSide, transparent: true, depthWrite: false,
        uniforms: { uTime: clock, uSun: globe.u.uSun, uCentre: globe.u.uCentre, uR: globe.u.uR, uShow: globe.u.uShow, uDress: globe.u.uDress, uUp: { value: new THREE.Vector3(0, 1, 0) } },
        vertexShader: "varying vec2 vQ; varying vec3 vW; void main() { vQ = position.xz; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }",
        fragmentShader: /* glsl */ `
          varying vec2 vQ; varying vec3 vW; uniform float uTime, uShow, uR, uDress; uniform vec3 uSun, uCentre, uUp;
          ${HASH}
          ${GROOVES}
          void main() {
            float r = length(vQ) / ${R.toFixed(1)}, k = (r - ${RING_IN.toFixed(3)}) / ${(RING_OUT - RING_IN).toFixed(3)};
            float px = length(vec2(dFdx(k), dFdy(k))), a = iceAt(k, px);
            vec3 d = normalize(vW - cameraPosition);
            // lit from this side, or shining through from the other
            float up = dot(uSun, uUp), same = step(0.0, -dot(d, uUp) * up), mu = dot(d, uSun);
            float face = mix(exp(-a * 2.0) * a * 2.4, 0.34 + 0.76 * a, same) * (0.55 + 0.45 * sqrt(abs(up)));
            face *= 1.0 + pow(max(mu, 0.0), 6.0) * 1.8 + pow(max(-mu, 0.0), 24.0) * 0.8;
            // the world stands between part of it and the light
            float t = dot(uCentre - vW, uSun), miss = length(vW + uSun * t - uCentre) / uR;
            float lit = t > 0.0 ? smoothstep(0.985, 1.025, miss) : 1.0;
            vec3 c = mix(vec3(0.30, 0.62, 0.62), vec3(0.86, 0.98, 0.94), n1(k * 27.0 + 9.0));
            c = mix(c, vec3(0.62, 0.36, 0.86), smoothstep(0.62, 0.86, n1(k * 9.0 + 21.0)) * 0.75);
            vec3 e = c * face * lit * 1.25 + c * vec3(0.010, 0.030, 0.034);
            // tracks, and what has been written on them
            float tr = k * 34.0, id = floor(tr), f = fract(tr), an = atan(vQ.y, vQ.x) / 6.2831853 + 0.5;
            float cx = (an + uTime * (0.002 + 0.006 * h1(id + 9.0))) * floor(260.0 + 220.0 * k), wide = fwidth(vQ.x) + fwidth(vQ.y);
            float bit = step(0.70, h2(vec2(floor(cx), id))) * smoothstep(0.05, 0.22, fract(cx)) * smoothstep(0.95, 0.78, fract(cx)) * smoothstep(0.30, 0.42, f) * smoothstep(0.70, 0.58, f) * step(0.55, h1(id + 2.0));
            float head = pow(fract(an - uTime * 0.045 + h1(id) * 0.02), 26.0);
            e += mix(vec3(0.15, 1.0, 0.78), vec3(1.0, 0.25, 0.75), step(0.8, h1(id + 4.0))) * bit * (0.10 + head * 5.0) * smoothstep(0.35, 0.12, wide) * a;
            gl_FragColor = vec4(e * uDress, clamp(a * 1.05, 0.0, 0.94) * uShow);
          }`,
      }));
      ring.renderOrder = 58;
      globe.axis.add(ring);
      bins.push(geo, ring.material);
    }

    // the path its technologies keep to
    const orbit = new THREE.Group();
    orbit.rotation.set([0.30, -0.26, 0.22, 0.34, -0.24][i], 0, [0.20, -0.20, -0.30, -0.30, 0.24][i]);
    const line = new THREE.Mesh(orbitGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(kind.tag).multiplyScalar(0.5), transparent: true, opacity: 0.5, side: THREE.DoubleSide, forceSinglePass: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    line.rotation.x = -Math.PI / 2;
    line.renderOrder = 59;
    orbit.add(line);
    g.add(orbit);
    bins.push(line.material);
    group.add(g);
    const [yaw, lift] = kind.sun.map((a) => (a * Math.PI) / 180);
    const day = new THREE.Vector3(Math.sin(yaw) * Math.cos(lift), Math.sin(lift), -Math.cos(yaw) * Math.cos(lift));
    planets.push({ g, globe, ring, orbit, line, day, moons: [], tag: kind.tag, turn: kind.turn, radius: 1 });
  }

  // a small thing somebody put there: lit by the sun, with a lamp round its middle
  const buoy = (hex, day) => new THREE.ShaderMaterial({
    uniforms: { uSun: { value: day }, uTone: { value: new THREE.Color(hex) } },
    vertexShader: "varying vec3 vN, vV; varying float vY; void main() { vN = normalize(mat3(modelMatrix) * normal); vY = normal.y; vec4 w = modelMatrix * vec4(position, 1.0); vV = cameraPosition - w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }",
    fragmentShader: /* glsl */ `
      varying vec3 vN, vV; varying float vY; uniform vec3 uSun, uTone;
      void main() {
        vec3 n = normalize(vN), v = normalize(vV);
        float l = max(dot(n, uSun), 0.0), nv = max(dot(n, v), 0.0), y = abs(vY);
        // dark metal, turned on a lathe; the lamp is in the groove round the middle
        float groove = smoothstep(0.13, 0.09, y), lip = smoothstep(0.05, 0.0, abs(y - 0.17)) + smoothstep(0.03, 0.0, abs(y - 0.62)) * 0.6;
        vec3 metal = mix(vec3(0.16, 0.17, 0.22), vec3(0.62, 0.64, 0.72), lip) * (0.10 + 1.5 * l) + vec3(1.0) * pow(max(dot(n, normalize(uSun + v)), 0.0), 60.0) * 1.6;
        metal += uTone * (pow(1.0 - nv, 2.5) * 1.1 + exp(-y * 5.0) * 0.35);
        gl_FragColor = vec4(mix(metal, uTone * 5.5 + 0.6, groove), 1.0);
      }`,
  });

  const words = lettering(breath, ({ worlds = [] }) =>
    worlds.map((w, i) => () => {
      const pl = planets[i];
      if (!pl || pl.names === w.items.join()) return;
      pl.names = w.items.join();
      pl.moons.forEach((m) => {
        pl.orbit.remove(m.pivot);
        m.board.texture.dispose();
        m.label.material.dispose();
      });
      const hex = `#${new THREE.Color(pl.tag).getHexString()}`;
      pl.moons = w.items.map((name, k) => {
        let part = 1;
        const board = sign(512, 128, (ctx, cw, ch) => {
          ctx.font = `600 52px ${MONO}`;
          const tw = Math.min(cw - 96, ctx.measureText(name).width);
          const bw = tw + 76;
          part = bw / cw;
          const x0 = (cw - bw) / 2;
          ctx.beginPath();
          ctx.roundRect(x0, 18, bw, ch - 36, 46);
          ctx.fillStyle = "rgba(6,9,22,0.97)"; // what is under it is brighter than any screen
          ctx.fill();
          ctx.lineWidth = 3;
          ctx.strokeStyle = hex;
          ctx.stroke();
          ctx.fillStyle = "#f3f6ff";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(name, cw / 2, ch / 2 + 3, cw - 96);
        });
        const pivot = new THREE.Group();
        const lamp = new THREE.Mesh(moonGeo, buoy(pl.tag, pl.day));
        // whether a name can be seen is decided by hand: a name cut in two by the
        // edge of a planet is worse than none
        const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: board.texture, transparent: true, depthWrite: false, depthTest: false }));
        label.center.set(0.5, -0.12);
        label.renderOrder = 66;
        pivot.add(lamp, label);
        pl.orbit.add(pivot);
        bins.push(lamp.material);
        return { pivot, lamp, label, board, part, a: (k / w.items.length) * Math.PI * 2, x: 0, y: 0, w: 0, h: 0, far: 0, want: 0, on: 0 };
      });
    })
  );
  await words.done;

  const at3 = new THREE.Vector3();
  const ray = new THREE.Vector3();
  const tone = new THREE.Color();
  const best = { at: new THREE.Vector3(), radius: 1, tint: [0, 0, 0], rim: [0, 0, 0] };
  let textEdge = -2; // where the words on the page end, across the screen
  let topEdge = 1; // and where the bar at the top of it ends
  let before = 0;
  let worn = [];
  return {
    group,
    dressed: false,
    // the one that would be seen in the side of something polished
    nearest(from) {
      let near = 1e9;
      let hit = null;
      for (const p of planets) {
        if (!p.g.visible) continue;
        const d = p.g.position.distanceTo(from);
        if (d < near) {
          near = d;
          hit = p;
        }
      }
      if (!hit) return null;
      best.at.copy(hit.g.position);
      best.radius = R * hit.g.scale.x;
      const c = tone.set(hit.tag);
      best.tint = [c.r * 0.42, c.g * 0.42, c.b * 0.42];
      best.rim = [c.r * 1.1, c.g * 1.1, c.b * 1.1];
      return best;
    },
    async fetch(renderer, breathe, over) {
      const [speech, glass, forge, strata, works] = planets.map((p) => p.globe);
      const list = [
        ["isles", false, [[speech, "tA"], [glass, "tA"]]],
        ["weather", false, [[speech, "tCloud"], [glass, "tCloud"], [forge, "tCloud"]]],
        ["heat", false, [[forge, "tA"]]],
        ["crust", false, [[forge, "tB"]]],
        ["strata", true, [[strata, "tA"]]],
        ["town", false, [[works, "tA"]]],
        ["roofs", false, [[works, "tB"]]],
      ];
      list.forEach(([, , who]) => who.forEach(([g]) => g.expect(1)));
      worn = await dressWorlds(renderer, list, { small, breathe, over });
      if (over()) worn.forEach((t) => t.dispose());
      this.dressed = true;
    },
    layout(route) {
      const tall = route.tall;
      planets.forEach((p, k) => {
        const [x, y] = route.world(k);
        p.g.position.set(x + (tall ? 0 : 23), y + (tall ? 17.5 : 0.5), worldStop(k) - WORLD_AHEAD);
        p.radius = tall ? 1.18 : 1.38;
        p.g.scale.setScalar(tall ? 0.47 : 0.84);
        p.label = tall ? 1.42 : 1.02;
        // On a phone it hangs overhead: lean its equator down to where the eye
        // is, or all anybody sees is the pole.
        p.globe.axis.rotation.x = KINDS[k].tilt[0] + (tall ? 0.52 : 0);
      });
      topEdge = 1 - 144 / Math.max(stage.height, 1);
      const w = stage.width;
      const text = Math.min(w, 1400) * 0.88;
      textEdge = tall ? -2 : (((w - text) / 2 + Math.min(520, text * 0.44)) / w) * 2 - 1;
    },
    update(time, eye, camera) {
      const z = eye.z;
      const dt = Math.min(Math.max(time - before, 0), 0.1);
      before = time;
      planets.forEach((p, k) => {
        const d = z - (worldStop(k) - WORLD_AHEAD);
        // First a star, then a disc, then a place: the next one is already in the
        // sky while this one is being read about.
        // The first of them would pass in front of the giant all the while, as a hole
        // in it, so it waits until the last certificates.
        const k3 = k ? ramp(d, 560, 430) : ramp(d, 356, 268);
        p.g.visible = d > -60 && k3 > 0.001;
        if (!p.g.visible) return;
        const size = p.g.scale.x;
        // its best side is towards the reader, and it turns no further than that
        p.globe.mesh.rotation.y = p.turn * Math.PI * 2 + 0.22 * Math.sin(time * 0.021 + k);
        p.globe.u.uWake.value = ramp(d, 420, 190);
        p.globe.update(time, p.day, k3, size);
        if (p.ring) p.ring.material.uniforms.uUp.value.set(0, 1, 0).transformDirection(p.ring.matrixWorld);
        const show = ramp(d, 190, 110) * ramp(d, 8, 34);
        const rad = R * p.radius * (0.82 + 0.18 * ramp(d, 220, 90));
        p.line.scale.setScalar(rad);
        p.line.material.opacity = 0.5 * show;
        p.orbit.visible = show > 0.01;
        if (!p.orbit.visible) return;
        p.orbit.updateWorldMatrix(true, false);
        const body = p.globe.u.uCentre.value;
        p.moons.forEach((m) => {
          const a = m.a + time * 0.055 + (1 - show) * 1.4;
          m.pivot.position.set(Math.cos(a) * rad, 0, Math.sin(a) * rad);
          at3.copy(m.pivot.position).applyMatrix4(p.orbit.matrixWorld);
          // near ones may be larger, but not as much larger as they are nearer
          m.far = at3.distanceTo(eye);
          // behind the planet?
          ray.copy(at3).sub(eye).divideScalar(m.far);
          const mid = at3.copy(body).sub(eye).dot(ray);
          const miss = Math.sqrt(Math.max(at3.lengthSq() - mid * mid, 0)) / (R * size);
          const hidden = m.far > mid ? 1 - ramp(miss, 0.99, 1.08) : 0;
          const s = (p.label / size) * Math.pow(m.far / 80, 0.62);
          m.label.scale.set(11.6 * s, 2.9 * s, 1);
          m.lamp.scale.setScalar(Math.pow(m.far / 80, 0.5) / size);
          // the plate on the screen: its middle, and half of each side
          m.pivot.getWorldPosition(at3).project(camera);
          const px = camera.projectionMatrix.elements;
          m.w = (5.8 * s * size * m.part * px[0]) / m.far;
          m.h = (1.05 * s * size * px[5]) / m.far;
          m.x = at3.x;
          m.y = at3.y + (1.8 * s * size * px[5]) / m.far;
          // a name that would be cut by the edge of the screen is no use, and one
          // that lies on the words of the page is worse
          m.want = (1 - hidden) * ramp(Math.abs(m.x) + m.w, 1.02, 0.97) * ramp(m.x - m.w, textEdge, textEdge + 0.05) * ramp(m.y + m.h, topEdge, topEdge - 0.05);
        });
        // of two names in the same place the nearer one is read
        p.moons.forEach((m) => {
          for (const o of p.moons) {
            if (o === m || o.far >= m.far || o.want < 0.3) continue;
            const over = Math.min(ramp(Math.abs(o.x - m.x), (o.w + m.w) * 1.10, (o.w + m.w) * 0.92), ramp(Math.abs(o.y - m.y), (o.h + m.h) * 1.25, (o.h + m.h) * 1.0));
            m.want *= 1 - over;
          }
          m.on += (m.want - m.on) * (dt ? 1 - Math.exp(-dt * 9) : 1);
          m.label.material.opacity = show * m.on;
        });
      });
    },
    dispose() {
      words.off();
      bins.forEach((b) => b.dispose());
      worn.forEach((t) => t.dispose());
      planets.forEach((p) => p.globe.dispose());
      codeSign.texture.dispose();
      sphere.dispose();
      moonGeo.dispose();
      orbitGeo.dispose();
      planets.forEach((p) => p.moons.forEach((m) => {
        m.board.texture.dispose();
        m.label.material.dispose();
      }));
    },
  };
}
