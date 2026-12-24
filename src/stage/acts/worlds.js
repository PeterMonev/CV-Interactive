import * as THREE from "three";
import { bake } from "../bake.js";
import { heaven, HEAVEN } from "../sky.js";
import { NOISE3, atmosphere } from "../planet.js";
import { sign, MONO } from "../props.js";
import { WORLD_AHEAD, worldStop } from "../route.js";
import { onStageCopy } from "../copy.js";
import { ramp } from "../timeline.js";

// Skills: five worlds, one for each field, and none of them is a sphere with a
// different colour on it. Languages is written over in code, Frontend is all
// surface, Backend is what burns underneath, Databases is laid down in strata,
// and Tools is a machine.

const R = 26;

const VERT = /* glsl */ `
  varying vec2 vUv; varying vec3 vW; varying vec3 vN; varying vec3 vBall;
  void main() {
    vUv = uv; vBall = normal;
    vec4 w = modelMatrix * vec4(position, 1.0);
    vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

const HEAD = /* glsl */ `
  varying vec2 vUv; varying vec3 vW; varying vec3 vN; varying vec3 vBall;
  uniform sampler2D tMap, tWisps, tGrain, tCode;
  uniform vec3 uSun, uTone, uTone2; uniform float uTime, uWake, uShow;
  uniform mat3 uSpin;
  ${HEAVEN}
  float h1(float p) { return fract(sin(p * 91.345) * 47453.5453); }
  float h2(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
`;

const BODY = [
  // 0 — languages: rows of source, each running at its own pace
  /* glsl */ `
    float rows = 46.0;
    float y = vUv.y * rows, row = floor(y), fy = fract(y);
    float lat = (vUv.y - 0.5) * 3.14159;
    float reps = max(1.0, floor(3.4 * cos((row + 0.5) / rows * 3.14159 - 1.5708) + 0.5));
    float dir = h1(row) > 0.5 ? 1.0 : -1.0;
    float x = vUv.x * reps + uTime * dir * (0.004 + 0.010 * h1(row + 3.0));
    float line = mod(row * 7.0 + floor(h1(row) * 40.0), 32.0);
    float code = textureGrad(tCode, vec2(x, (line + fy) / 32.0), vec2(dFdx(vUv.x * reps), dFdx(y) / 32.0), vec2(dFdy(vUv.x * reps), dFdy(y) / 32.0)).r;
    float pole = smoothstep(1.36, 1.0, abs(lat));
    vec3 ink = h1(row + 9.0) > 0.72 ? vec3(0.10, 0.80, 1.0) : (h1(row + 9.0) > 0.46 ? vec3(1.0, 0.22, 0.72) : vec3(0.52, 0.32, 1.0));
    float beam = pow(0.5 + 0.5 * sin(vUv.x * 6.2831 - uTime * 0.35), 24.0);
    vec4 w = texture2D(tWisps, vUv * vec2(4.0, 2.0));
    vec3 base = mix(vec3(0.020, 0.010, 0.060), vec3(0.085, 0.040, 0.21), w.b);
    vec3 col = base * (day * 1.9 + 0.10);
    col += uTone * spec * 0.35;
    col += ink * code * pole * (0.55 + 1.5 * h1(row + 21.0) + beam * 5.0) * (1.15 - day * 0.45) * uWake;
    col += uTone * (1.0 - smoothstep(0.0, 0.05, abs(fy - 0.02))) * 0.02;
  `,
  // 1 — frontend: water, weather, light
  /* glsl */ `
    vec4 m = texture2D(tMap, vUv);
    vec4 w = mix(vec4(0.5), texture2D(tWisps, vUv * vec2(10.0, 5.0)), smoothstep(0.97, 0.80, abs(vP.y)));
    float drift = uTime * 0.0012;
    float cl = texture2D(tMap, vUv + vec2(drift, 0.0)).g + (w.a - 0.5) * 0.14;
    float cloud = smoothstep(0.515, 0.74, cl);
    float sh = smoothstep(0.50, 0.70, texture2D(tMap, vUv + vec2(drift - 0.006, 0.004)).g);
    float land = smoothstep(0.555, 0.575, m.r + (w.b - 0.5) * 0.03);
    float shelf = smoothstep(0.46, 0.56, m.r);
    vec3 sea = mix(vec3(0.004, 0.055, 0.17), vec3(0.02, 0.62, 0.78), shelf * shelf);
    vec3 ground = mix(vec3(0.16, 0.04, 0.30), vec3(0.82, 0.16, 0.52), m.b);
    vec3 c = mix(sea, ground, land);
    vec3 col = c * (day * 1.55 * (1.0 - sh * 0.45 * (1.0 - cloud)) + 0.02);
    float rough = texture2D(tGrain, vUv * vec2(60.0, 30.0) + uTime * 0.004).r;
    col += vec3(0.75, 0.96, 1.0) * pow(max(dot(n, h), 0.0), 90.0) * (1.0 - land) * (1.0 - cloud) * day * (1.4 + rough * 2.6);
    col = mix(col, mix(vec3(0.42, 0.62, 1.0), vec3(0.86, 0.96, 1.0), cloud) * (day * 0.92 + 0.012), cloud * 0.94);
    // aurora round both poles
    float a = abs(vP.y);
    float lon = vUv.x * 6.2831853;
    float bend = sin(lon * 3.0 + uTime * 0.10) * 0.016 + sin(lon * 7.0 - uTime * 0.16) * 0.009 + sin(lon * 13.0 + uTime * 0.22) * 0.004;
    float off = a - 0.885 - bend;
    float fold = 0.55 + 0.45 * sin(lon * 31.0 + sin(lon * 5.0 + uTime * 0.2) * 4.0);
    float veil = exp(-off * off * 9000.0) * 1.5 + exp(-abs(off) * 34.0) * 0.42 * fold;
    col += mix(vec3(0.05, 1.0, 0.70), vec3(0.75, 0.20, 1.0), smoothstep(0.0, 0.05, off)) * veil * (1.0 - day * 0.85) * uWake * 1.5;
  `,
  // 2 — backend: a crust with the work showing through
  /* glsl */ `
    vec2 e = vec2(1.0 / 1024.0, 1.0 / 512.0);
    vec4 m = texture2D(tMap, vUv);
    float hx = texture2D(tMap, vUv + vec2(e.x, 0.0)).r - texture2D(tMap, vUv - vec2(e.x, 0.0)).r;
    float hy = texture2D(tMap, vUv + vec2(0.0, e.y)).r - texture2D(tMap, vUv - vec2(0.0, e.y)).r;
    vec3 T = normalize(uSpin * vec3(vP.z, 0.0, -vP.x) + 1e-5), Bt = cross(n, T);
    vec3 nn = normalize(n + (T * hx - Bt * hy) * 3.4);
    float d2 = max(dot(nn, uSun), 0.0);
    vec4 w = texture2D(tWisps, vUv * vec2(12.0, 6.0));
    vec3 rock = mix(vec3(0.020, 0.010, 0.030), vec3(0.16, 0.065, 0.15), m.r) * (0.6 + w.b * 0.8);
    float flow = texture2D(tMap, vUv + vec2(uTime * 0.0006, 0.0)).b;
    float crack = pow(smoothstep(0.60, 0.98, m.g + (w.b - 0.5) * 0.10), 1.7);
    float pool = smoothstep(0.40, 0.24, m.r);
    float heat = clamp(crack + pool * 0.85, 0.0, 1.0);
    float beat = 0.72 + 0.28 * sin(uTime * 1.3 + flow * 18.0);
    vec3 lava = mix(vec3(0.75, 0.0, 0.30), vec3(1.0, 0.10, 0.52), smoothstep(0.05, 0.5, heat));
    lava = mix(lava, vec3(1.0, 0.62, 0.62), smoothstep(0.55, 1.0, heat));
    vec3 col = rock * (d2 * 2.3 + 0.04);
    col += lava * heat * (1.5 + 3.4 * heat) * beat * uWake;
    col += vec3(1.0, 0.05, 0.42) * smoothstep(0.30, 0.85, m.g) * 0.10 * uWake;
  `,
  // 3 — databases: strata, with the seams lit
  /* glsl */ `
    float lat = asin(clamp(vP.y, -1.0, 1.0));
    vec4 w = texture2D(tWisps, vUv * vec2(3.0, 1.0));
    vec4 g = texture2D(tGrain, vUv * vec2(16.0, 3.0));
    float k = lat / 3.14159 * 34.0;
    float id = floor(k), f = fract(k);
    float wide = h1(id);
    float turn = uTime * (h1(id + 5.0) - 0.5) * 0.045;
    float lip = smoothstep(0.0, 0.09, f) * smoothstep(1.0, 0.86, f);
    vec3 up = normalize(uSpin * vec3(0.0, 1.0, 0.0));
    vec3 nn = normalize(n + up * ((1.0 - smoothstep(0.0, 0.16, f)) * -0.9 + smoothstep(0.80, 1.0, f) * 0.9));
    float d2 = smoothstep(-0.05, 0.95, dot(nn, uSun));
    vec3 a = mix(vec3(0.004, 0.040, 0.070), vec3(0.02, 0.30, 0.31), wide * wide);
    a = mix(a, vec3(0.32, 0.72, 0.70), step(0.86, h1(id + 2.0)) * 0.55);
    a = mix(a, vec3(0.30, 0.03, 0.36), step(0.80, h1(id + 12.0)) * 0.9);
    // records along each layer
    float cx = (vUv.x + turn) * floor(380.0 * max(0.2, cos((id + 0.5) / 34.0 * 3.14159)));
    float cell = floor(cx);
    float rec = step(0.55, h2(vec2(cell, id))) * smoothstep(0.02, 0.16, fract(cx)) * smoothstep(0.98, 0.84, fract(cx)) * step(0.30, f) * step(f, 0.70);
    float px = fwidth(cx);
    rec *= 1.0 - smoothstep(0.35, 0.9, px);
    vec3 col = a * (d2 * 1.75 * mix(0.25, 1.0, lip) + 0.03) * (0.70 + g.r * 0.6);
    col += uTone * spec * 0.35 * lip;
    float live = step(0.90, h2(vec2(cell + floor(uTime * (1.0 + wide * 3.0)), id * 3.0)));
    col += mix(vec3(0.10, 0.95, 0.75), vec3(1.0, 0.25, 0.75), step(0.93, h2(vec2(cell, id + 40.0)))) * rec * (0.10 + live * 2.4) * (1.25 - day * 0.6) * uWake;
    col += vec3(0.10, 1.0, 0.78) * (1.0 - smoothstep(0.0, 0.07, min(f, 1.0 - f))) * (0.12 + 0.88 * step(0.72, wide)) * 0.95 * uWake;
  `,
  // 4 — tools: plate on plate on plate, and somebody on shift
  /* glsl */ `
    vec3 an = abs(vP);
    vec3 face = an.x > an.y && an.x > an.z ? vP.zyx : (an.y > an.z ? vP.xzy : vP);
    vec2 q = face.xy / max(abs(face.z), 1e-3);
    q = atan(q) * 1.2732;
    float fid = (an.x > an.y && an.x > an.z ? 1.0 : (an.y > an.z ? 2.0 : 3.0)) * sign(face.z);
    float shade = 0.0, seam = 0.0, live = 1.0, s = 3.0, lights = 0.0;
    vec2 fw = fwidth(q);
    if (max(fw.x, fw.y) > 0.2) fw = vec2(0.02);
    for (int i = 0; i < 4; i++) {
      vec2 gq = q * s;
      vec2 id = floor(gq), f = fract(gq);
      vec2 d = min(f, 1.0 - f) / s;
      float wd = 0.0075 / (1.0 + float(i));
      float l = max(1.0 - smoothstep(wd, wd + fw.x * 1.5, d.x), 1.0 - smoothstep(wd, wd + fw.y * 1.5, d.y));
      float vis = 1.0 - smoothstep(0.12, 0.5, max(fw.x, fw.y) * s);
      seam = max(seam, l * live * vis);
      shade += (h2(id + fid * 17.0 + float(i) * 5.0) - 0.5) * live * vis / (1.0 + float(i) * 0.4);
      live *= step(0.36, h2(id * 1.3 + fid * 7.0 + float(i) * 11.0));
      s *= 2.0;
    }
    vec2 lq = q * 84.0;
    vec2 lid = floor(lq);
    float lvis = 1.0 - smoothstep(0.25, 0.9, max(fw.x, fw.y) * 84.0);
    float town = smoothstep(0.42, 0.70, texture2D(tWisps, vUv * vec2(3.0, 1.5) + 0.2).b);
    lights = step(0.80, h2(lid + fid * 3.0)) * smoothstep(0.5, 0.2, length(fract(lq) - 0.5)) * lvis + (1.0 - lvis) * 0.10;
    lights *= town;
    // three great wells, sunk into the shell
    float well = 0.0, rim = 0.0;
    for (int i = 0; i < 3; i++) {
      vec3 c = normalize(vec3(sin(float(i) * 2.2 + 0.4), 0.42 * cos(float(i) * 1.7), cos(float(i) * 2.2 + 0.4)));
      float r = acos(clamp(dot(vP, c), -1.0, 1.0));
      well = max(well, smoothstep(0.235, 0.225, r));
      rim = max(rim, exp(-pow((r - 0.232) * 150.0, 2.0)) + exp(-pow((r - 0.150) * 190.0, 2.0)) * 0.7 + exp(-pow((r - 0.075) * 190.0, 2.0)) * 0.5);
    }
    vec3 metal = mix(vec3(0.022, 0.020, 0.040), vec3(0.26, 0.17, 0.17), clamp(0.40 + shade * 0.95, 0.0, 1.0));
    metal = mix(metal, vec3(0.42, 0.13, 0.05), step(0.93, h2(floor(q * 6.0) + fid * 31.0)) * 0.8);
    metal *= mix(1.0, 0.18, well);
    vec3 col = metal * (day * 1.7 + 0.05) * (1.0 - seam * 0.78);
    col += vec3(1.0, 0.72, 0.42) * spec * (0.55 + shade) * 0.9 * (1.0 - seam);
    vec3 lamp = mix(vec3(1.0, 0.55, 0.14), vec3(1.0, 0.16, 0.62), step(0.66, h2(lid * 1.9 + 5.0)));
    col += lamp * lights * 4.2 * (1.06 - day) * uWake;
    col += vec3(1.0, 0.42, 0.12) * seam * town * 0.9 * (1.06 - day) * uWake;
    col += vec3(1.0, 0.36, 0.20) * rim * (1.2 + 0.5 * sin(uTime * 1.6)) * uWake;
    col += vec3(1.0, 0.20, 0.55) * well * 0.10 * uWake;
  `,
];

const FOOT = (i) => /* glsl */ `
  void main() {
    vec3 n = normalize(vN), v = normalize(cameraPosition - vW), vP = normalize(vBall);
    vec3 h = normalize(uSun + v);
    float nl = dot(n, uSun);
    float day = smoothstep(-0.12, 0.85, nl);
    float spec = pow(max(dot(n, h), 0.0), 34.0) * smoothstep(-0.05, 0.2, nl);
    ${BODY[i]}
    float fr = pow(1.0 - max(dot(n, v), 0.0), 3.2);
    col += mix(uTone, uTone2, smoothstep(0.3, -0.5, nl)) * fr * (0.35 + 1.1 * smoothstep(-0.5, 0.6, nl));
    gl_FragColor = vec4(arrive(col, vW - cameraPosition, uShow), 1.0);
  }
`;

const TONES = [
  [0x7a4dff, 0xff3cc0, 0x8b5cf6],
  [0x18c8ff, 0x7a5cff, 0x00e5ff],
  [0xff1f7a, 0xff5a3c, 0xff3ec9],
  [0x1fe6b8, 0x18a0ff, 0x5eead4],
  [0xff9a3c, 0xff2f8c, 0xfbbf24],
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

export function createWorlds(stage) {
  const { renderer, grain, wisps, clock, small } = stage;
  const group = new THREE.Group();
  const bins = [];

  const mapSize = small ? 1024 : 2048;
  const water = bake(renderer, /* glsl */ `
    precision highp float; varying vec2 vUv; ${NOISE3}
    void main() {
      vec3 p = onSphere(vUv);
      vec3 q = p * 1.9 + warp3(p * 2.2, vec3(31.0), vec3(37.0), vec3(43.0), 4) * 1.3;
      vec3 c = p * vec3(2.2, 4.4, 2.2) + 9.0;
      vec3 curl = warp3(c, vec3(1.7), vec3(7.2), vec3(11.9), 5) - 0.5;
      gl_FragColor = vec4(fbm3(q, 8), fbm3(c * 1.2 + curl * 4.2, 8), fbm3(p * 9.0, 6), 1.0);
    }`, mapSize, mapSize / 2, { wrapT: THREE.ClampToEdgeWrapping });
  const crust = bake(renderer, /* glsl */ `
    precision highp float; varying vec2 vUv; ${NOISE3}
    void main() {
      vec3 p = onSphere(vUv);
      vec3 w = warp3(p * 2.6, vec3(3.0), vec3(13.0), vec3(23.0), 5) - 0.5;
      float r = ridge3(p * 2.5 + w * 1.6, 7);
      gl_FragColor = vec4(fbm3(p * 3.0 + w * 1.9, 9), r, fbm3(p * 1.6 + 50.0, 4), 1.0);
    }`, mapSize, mapSize / 2, { wrapT: THREE.ClampToEdgeWrapping });
  bins.push(water, crust);

  // thirty-two lines of the four languages the planet is named for
  const codeSign = sign(small ? 1024 : 2048, small ? 512 : 1024, (ctx, w, h) => {
    const lh = h / 32;
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#fff";
    ctx.textBaseline = "middle";
    ctx.font = `600 ${lh * 0.80}px ${MONO}`;
    for (let i = 0; i < 32; i++) {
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
        ctx.fillText(s, x, (i + 0.52) * lh);
        x += m;
      });
      ctx.restore();
    }
  });
  codeSign.texture.wrapS = codeSign.texture.wrapT = THREE.RepeatWrapping;
  codeSign.texture.colorSpace = THREE.NoColorSpace;

  const sphere = new THREE.SphereGeometry(R, small ? 80 : 128, small ? 40 : 64);
  const sun = { value: new THREE.Vector3(0.6, 0.3, 0.5).normalize() };
  const moonGeo = new THREE.SphereGeometry(0.62, 20, 12);
  const orbitGeo = new THREE.RingGeometry(0.9965, 1.0035, 180, 1);

  const planets = TONES.map(([a, b, tag], i) => {
    const g = new THREE.Group();
    const seen = { value: 1 };
    const uniforms = {
      tMap: { value: i === 2 ? crust.texture : water.texture }, tWisps: { value: wisps }, tGrain: { value: grain }, tCode: { value: codeSign.texture },
      uSun: sun, uTime: clock, uWake: { value: 1 }, uTone: { value: new THREE.Color(a) }, uTone2: { value: new THREE.Color(b) }, uSpin: { value: new THREE.Matrix3() }, uShow: seen, ...heaven,
    };
    const mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: HEAD + FOOT(i), uniforms });
    const mesh = new THREE.Mesh(sphere, mat);
    mesh.rotation.z = [0.24, -0.34, 0.16, -0.30, 0.20][i];
    const airGain = [0.62, 1.15, 0.72, 0.62, 0.42][i];
    const air = atmosphere(R, i === 1 ? 1.7 : 1.15, a, b, airGain, small ? 64 : 96);
    g.add(mesh, air);

    if (i === 3) {
      // platters
      const ringGeo = new THREE.RingGeometry(R * 1.28, R * 2.05, 200, 1);
      const ring = new THREE.Mesh(ringGeo, new THREE.ShaderMaterial({
        side: THREE.DoubleSide, transparent: true, depthWrite: false,
        uniforms: { uTime: clock, uSun: sun, uCentre: air.material.uniforms.uCentre, uShow: seen },
        vertexShader: "varying vec2 vQ; varying vec3 vW; void main() { vQ = position.xy; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }",
        fragmentShader: /* glsl */ `
          varying vec2 vQ; varying vec3 vW; uniform float uTime, uShow; uniform vec3 uSun, uCentre;
          float h2(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
          void main() {
            float r = length(vQ), k = (r - ${(R * 1.28).toFixed(2)}) / ${(R * 0.77).toFixed(2)};
            float a = atan(vQ.y, vQ.x) / 6.2831853 + 0.5;
            float tr = k * 22.0, id = floor(tr), f = fract(tr);
            float fw = fwidth(tr);
            float band = mix(smoothstep(0.0, 0.10, f) * smoothstep(1.0, 0.90, f), 0.8, smoothstep(0.3, 0.9, fw));
            float dens = 0.20 + 0.62 * h2(vec2(id, 3.0));
            if (abs(id - 13.0) < 0.5 || abs(id - 6.0) < 0.5) dens *= 0.06;
            float sp = (0.012 + 0.03 * h2(vec2(id, 9.0)));
            float cx = (a + uTime * sp) * floor(120.0 + 90.0 * k);
            float bit = step(0.62, h2(vec2(floor(cx), id))) * smoothstep(0.05, 0.2, fract(cx)) * smoothstep(0.95, 0.8, fract(cx));
            float read = pow(fract(a * 2.0 - uTime * 0.06 + id * 0.013), 18.0);
            float t = dot(uCentre - vW, uSun);
            float lit = t > 0.0 ? smoothstep(${(R * 0.94).toFixed(2)}, ${(R * 1.05).toFixed(2)}, length(vW + uSun * t - uCentre)) : 1.0;
            vec3 c = mix(vec3(0.10, 0.52, 0.55), vec3(0.62, 0.95, 0.92), h2(vec2(id, 1.0)));
            c = mix(c, vec3(0.70, 0.28, 0.92), step(0.78, h2(vec2(id, 5.0))));
            vec3 e = c * (0.10 + 0.95 * lit) * band + vec3(0.15, 1.0, 0.78) * bit * (0.20 + read * 7.0) * band;
            gl_FragColor = vec4(e, dens * band * smoothstep(0.0, 0.03, k) * smoothstep(1.0, 0.96, k) * uShow);
          }`,
      }));
      ring.rotation.set(-1.32, 0.16, 0);
      ring.renderOrder = 58;
      g.add(ring);
      bins.push(ringGeo, ring.material);
    }

    // the path its technologies keep to
    const orbit = new THREE.Group();
    orbit.rotation.set([0.30, -0.26, 0.22, 0.42, -0.24][i], 0, [0.20, -0.20, -0.30, 0.26, 0.24][i]);
    const line = new THREE.Mesh(orbitGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(tag).multiplyScalar(0.5), transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }));
    line.rotation.x = -Math.PI / 2;
    line.renderOrder = 59;
    orbit.add(line);
    g.add(orbit);
    bins.push(mat, air.geometry, air.material, line.material);
    group.add(g);
    return { g, mesh, air, airGain, orbit, line, uniforms, seen, moons: [], tag, radius: 1 };
  });

  const offCopy = onStageCopy((copy) => {
    if (!copy.worlds) return;
    copy.worlds.forEach((w, i) => {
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
        const board = sign(512, 128, (ctx, cw, ch) => {
          ctx.font = `600 52px ${MONO}`;
          const tw = Math.min(cw - 96, ctx.measureText(name).width);
          const bw = tw + 76;
          const x0 = (cw - bw) / 2;
          ctx.beginPath();
          ctx.roundRect(x0, 18, bw, ch - 36, 46);
          ctx.fillStyle = "rgba(6,9,22,0.84)";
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
        const ball = new THREE.Mesh(moonGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(pl.tag).multiplyScalar(2.6) }));
        const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: board.texture, transparent: true, depthWrite: false }));
        label.center.set(0.5, -0.12);
        label.renderOrder = 66;
        pivot.add(ball, label);
        pl.orbit.add(pivot);
        bins.push(ball.material);
        return { pivot, ball, label, board, half: 0.035 + name.length * 0.0125, a: (k / w.items.length) * Math.PI * 2 };
      });
    });
  });

  const m4 = new THREE.Matrix4();
  const at3 = new THREE.Vector3();
  const tone = new THREE.Color();
  const best = { at: new THREE.Vector3(), radius: 1, tint: [0, 0, 0], rim: [0, 0, 0] };
  return {
    group,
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
    layout(route) {
      const tall = route.tall;
      planets.forEach((p, k) => {
        const [x, y] = route.world(k);
        p.g.position.set(x + (tall ? 0 : 23), y + (tall ? 17.5 : 0.5), worldStop(k) - WORLD_AHEAD);
        p.radius = tall ? 1.18 : 1.38;
        p.g.scale.setScalar(tall ? 0.47 : 0.84);
        p.label = tall ? 1.7 : 1.02;
      });
    },
    update(time, eye, sunDir, camera) {
      const z = eye.z;
      sun.value.copy(sunDir);
      planets.forEach((p, k) => {
        const d = z - (worldStop(k) - WORLD_AHEAD);
        // First a star, then a disc, then a place: the next one is already in the
        // sky while this one is being read about.
        const k3 = ramp(d, 560, 430);
        p.g.visible = d > -60 && k3 > 0.001;
        if (!p.g.visible) return;
        p.seen.value = k3;
        p.air.material.uniforms.uGain.value = p.airGain * ramp(k3, 0.25, 1);
        p.mesh.rotation.y = time * [0.020, 0.030, 0.022, 0.026, 0.024][k] + k;
        p.uniforms.uWake.value = ramp(d, 330, 120);
        m4.makeRotationFromEuler(p.mesh.rotation);
        p.uniforms.uSpin.value.setFromMatrix4(m4);
        p.g.getWorldPosition(p.air.material.uniforms.uCentre.value);
        p.air.material.uniforms.uSun.value.copy(sunDir);
        p.air.material.uniforms.uR.value = R * p.g.scale.x;
        p.air.material.uniforms.uH.value = 1.15 * p.g.scale.x;
        const show = ramp(d, 190, 110) * ramp(d, 8, 34);
        const rad = R * p.radius * (0.82 + 0.18 * ramp(d, 220, 90));
        p.line.scale.setScalar(rad);
        p.line.material.opacity = 0.5 * show;
        p.orbit.visible = show > 0.01;
        p.moons.forEach((m) => {
          const a = m.a + time * 0.055 + (1 - show) * 1.4;
          m.pivot.position.set(Math.cos(a) * rad, 0, Math.sin(a) * rad);
          // near ones may be larger, but not as much larger as they are nearer
          const far = m.pivot.getWorldPosition(at3).distanceTo(eye);
          // a name that would be cut by the edge of the screen is no use
          const edge = ramp(Math.abs(at3.project(camera).x) + m.half / camera.aspect, 1.02, 0.94);
          m.label.material.opacity = show * edge;
          const s = (p.label / p.g.scale.x) * Math.pow(far / 80, 0.62);
          m.label.scale.set(11.6 * s, 2.9 * s, 1);
          m.ball.scale.setScalar(Math.pow(far / 80, 0.5) / p.g.scale.x);
        });
      });
    },
    dispose() {
      offCopy();
      bins.forEach((b) => b.dispose());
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
