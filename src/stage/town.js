import * as THREE from "three";
import { surface, extend } from "./surfaces.js";
import { heaven, HEAVEN } from "./sky.js";

// Where people live: the rooms behind the windows of the station, the town
// inside its wheel, and the glass over the town.
//
// A room is not a model and not a picture. Every pixel of a window looks along
// its own ray into a box, and finds out by itself whether it sees the ceiling,
// the far wall or somebody standing in between, so a room turns as you go by.

const CELL = [192, 384];
const CELLS = 8;

// What stands in the rooms, as cut-outs: red where there is something, green
// where it gives light of its own.
function folk() {
  const [w, h] = CELL;
  const canvas = document.createElement("canvas");
  canvas.width = w * CELLS;
  canvas.height = h;
  const c = canvas.getContext("2d");
  c.fillStyle = "#000";
  c.fillRect(0, 0, canvas.width, h);
  c.lineCap = c.lineJoin = "round";
  const lit = (a) => `rgb(255,${a},0)`;
  c.fillStyle = c.strokeStyle = lit(0);
  const line = (width, ...p) => {
    c.lineWidth = width;
    c.beginPath();
    c.moveTo(p[0], p[1]);
    if (p.length === 6) c.quadraticCurveTo(p[2], p[3], p[4], p[5]);
    else for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]);
    c.stroke();
  };
  const shape = (p) => {
    c.beginPath();
    c.moveTo(p[0], p[1]);
    for (let i = 2; i < p.length; i += 4) c.quadraticCurveTo(p[i], p[i + 1], p[i + 2], p[i + 3]);
    c.closePath();
    c.fill();
  };
  // x: the middle, s: how tall in pixels; a, b: where the hands are, from the middle and from the floor
  const person = (x, s, a, b, { skirt = 0, hair = 0, turn = 0, sits = 0 } = {}) => {
    const y = h - 6 + sits * s;
    const at = (px, py) => [x + px * s, y - py * s];
    c.beginPath();
    c.ellipse(...at(turn, 0.925), 0.047 * s, 0.064 * s, turn * 4, 0, 6.3);
    c.fill();
    if (hair) shape([...at(-0.055 + turn, 0.93), ...at(turn, 1.04), ...at(0.055 + turn, 0.93), ...at(0.075 + turn, 0.84), ...at(0.05, 0.80), ...at(0, 0.83), ...at(-0.055, 0.80), ...at(-0.08 + turn, 0.86), ...at(-0.055 + turn, 0.93)]);
    line(0.05 * s, ...at(turn * 0.8, 0.90), ...at(0, 0.80));
    shape([
      ...at(-0.03, 0.845), ...at(0, 0.83), ...at(0.03, 0.845), ...at(0.125, 0.825), ...at(0.125, 0.76), ...at(0.10, 0.66), ...at(0.078, 0.60),
      ...at(0.085, 0.53), ...at(0.095 + skirt * 0.03, 0.46), ...at(0, 0.44), ...at(-0.095 - skirt * 0.03, 0.46), ...at(-0.085, 0.53), ...at(-0.078, 0.60),
      ...at(-0.10, 0.66), ...at(-0.125, 0.76), ...at(-0.125, 0.825), ...at(-0.03, 0.845),
    ]);
    if (skirt) shape([...at(-0.085, 0.58), ...at(-0.10, 0.42), ...at(-0.135, 0.27), ...at(0, 0.24), ...at(0.135, 0.27), ...at(0.10, 0.42), ...at(0.085, 0.58), ...at(0, 0.56), ...at(-0.085, 0.58)]);
    for (const side of [-1, 1]) {
      const [hx, hy] = side < 0 ? a : b;
      line(0.046 * s, ...at(side * 0.108, 0.795), ...at((side * 0.108 + hx) / 2 + side * 0.055, (0.795 + hy) / 2 - 0.01), ...at(hx, hy));
      line((skirt ? 0.040 : 0.068) * s, ...at(side * 0.045, 0.47), ...at(side * 0.058, 0.24), ...at(side * 0.052, 0.035));
      line(0.040 * s, ...at(side * 0.052, 0.018), ...at(side * 0.080, 0.014));
    }
  };
  const cell = (i, draw) => {
    c.save();
    c.beginPath();
    c.rect(i * w, 0, w, h);
    c.clip();
    c.translate(i * w, 0);
    draw();
    c.restore();
  };
  const tall = h * 0.62;
  cell(0, () => person(w * 0.5, tall, [-0.15, 0.44], [0.15, 0.44]));
  cell(1, () => person(w * 0.48, tall * 0.94, [-0.06, 0.60], [0.10, 0.60], { skirt: 1, hair: 1, turn: 0.012 }));
  cell(2, () => {
    person(w * 0.36, tall, [-0.14, 0.45], [0.165, 0.43]);
    person(w * 0.70, tall * 0.64, [-0.20, 0.66], [0.13, 0.43], { hair: 1 });
  });
  cell(3, () => person(w * 0.42, tall * 1.01, [-0.13, 0.44], [0.27, 0.86], { turn: 0.014 }));
  cell(4, () => {
    // something green
    shape([w * 0.36, h - 6, w * 0.34, h - 40, w * 0.33, h - 78, w * 0.5, h - 84, w * 0.67, h - 78, w * 0.66, h - 40, w * 0.64, h - 6, w * 0.5, h - 2, w * 0.36, h - 6]);
    for (let i = 0; i < 11; i++) {
      const a = -1.35 + (i / 10) * 2.7;
      const l = 120 + 46 * Math.sin(i * 2.4);
      const x = w * 0.5 + Math.sin(a) * l * 0.66;
      const y = h - 82 - Math.cos(a * 0.8) * l;
      shape([w * 0.5, h - 80, w * 0.5 + Math.sin(a) * l * 0.18 - 13, h - 82 - l * 0.62, x, y, w * 0.5 + Math.sin(a) * l * 0.40 + 15, h - 82 - l * 0.50, w * 0.5, h - 80]);
    }
  });
  cell(5, () => {
    // somebody at a desk, and what they are looking at
    person(w * 0.30, tall, [0.10, 0.52], [0.20, 0.53], { sits: 0.22, turn: 0.012 });
    c.fillRect(w * 0.40, h - 96, w * 0.58, 8);
    c.fillRect(w * 0.90, h - 92, 8, 92);
    c.fillRect(w * 0.44, h - 92, 6, 92);
    c.fillRect(w * 0.70, h - 116, 7, 24);
    c.fillStyle = lit(230);
    c.fillRect(w * 0.545, h - 176, w * 0.37, 62);
    c.fillStyle = lit(60);
    for (let i = 0; i < 6; i++) c.fillRect(w * 0.57, h - 168 + i * 8, w * (0.12 + 0.18 * ((i * 0.618) % 1)), 3);
  });
  cell(6, () => {
    // shelves
    c.fillRect(w * 0.16, h - 262, w * 0.68, 262);
    c.fillStyle = "#000";
    for (let i = 0; i < 4; i++) c.fillRect(w * 0.20, h - 252 + i * 62, w * 0.60, 50);
    for (let i = 0; i < 4; i++)
      for (let x = w * 0.21; x < w * 0.78; ) {
        const b = 6 + ((x * 7.3 + i * 31) % 11);
        const t = 20 + ((x * 3.1 + i * 17) % 26);
        c.fillStyle = (x * 13 + i * 5) % 9 < 1.6 ? lit(200) : lit(0);
        if ((x * 5 + i * 3) % 7 > 1.3) c.fillRect(x, h - 202 + i * 62 - t, b - 1.5, t);
        x += b;
      }
  });
  cell(7, () => {
    // a chair and a lamp to read by
    shape([w * 0.12, h - 6, w * 0.08, h - 70, w * 0.12, h - 104, w * 0.16, h - 118, w * 0.24, h - 112, w * 0.27, h - 152, w * 0.36, h - 158, w * 0.52, h - 160, w * 0.56, h - 150, w * 0.60, h - 110, w * 0.62, h - 110, w * 0.70, h - 108, w * 0.70, h - 90, w * 0.72, h - 40, w * 0.68, h - 6, w * 0.4, h - 2, w * 0.12, h - 6]);
    line(5, w * 0.84, h - 6, w * 0.84, h - 214);
    line(14, w * 0.76, h - 6, w * 0.92, h - 6);
    c.fillStyle = lit(255);
    shape([w * 0.76, h - 256, w * 0.84, h - 262, w * 0.92, h - 256, w * 0.96, h - 230, w * 0.99, h - 208, w * 0.84, h - 202, w * 0.70, h - 208, w * 0.73, h - 230, w * 0.76, h - 256]);
  });
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.NoColorSpace;
  t.anisotropy = 4;
  return t;
}

const DICE = /* glsl */ `
  float dice(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
  // how much an angle changes from one pixel to the next: asked of the place,
  // because the angle itself jumps by a turn somewhere
  float swing(vec2 p) { vec2 a = dFdx(p), b = dFdy(p); return (abs(p.x * a.y - p.y * a.x) + abs(p.x * b.y - p.y * b.x)) / max(dot(p, p), 1e-4); }
`;

export function rooms(grain, options) {
  const people = folk();
  const m = extend(surface(grain, { color: 0x05070f, roughness: 0.05, metalness: 0, wear: 0, grime: 0, env: 1.1, ...options, detail: 0 }), "rooms", {
    uniforms: { tFolk: { value: people } },
    vertexDeclare: "varying vec3 vRay;",
    vertex: "vRay = transpose(mat3(modelMatrix)) * vSeen;",
    declare: /* glsl */ `
      varying vec3 vRay; uniform sampler2D tFolk;
      ${DICE}
      // somebody or something, cut out, z of the way in
      vec2 cutout(vec3 o, vec3 r, float z, float near, vec3 s, vec3 id, float lod, float chance) {
        float t = z / r.z;
        if (t > near) return vec2(0.0);
        vec2 q = o.xy + r.xy * t;
        float slots = max(1.0, floor(s.x / (0.5 * s.y) + 0.2));
        float x = q.x * slots, k = floor(x), g = dice(id + vec3(k, z * 9.0, 3.0));
        if (g > chance) return vec2(0.0);
        float u = fract(x), n = floor(fract(g * 91.7) * 8.0);
        if (fract(g * 37.3) > 0.5) u = 1.0 - u;
        u = (u - 0.5) * (s.x / slots) / (0.5 * s.y) + 0.5;
        if (u < 0.0 || u > 1.0) return vec2(0.0);
        return textureLod(tFolk, vec2((n + u) / 8.0, q.y), lod).rg;
      }
      // p: where on the pane, in rooms; w: how many rooms a pixel is; d: which way
      // one looks, along, up and in; s: how large a room is
      vec3 indoors(vec2 p, vec2 w, vec3 d, vec3 s, float kind) {
        vec3 id = vec3(floor(p), kind);
        vec2 f = fract(p);
        float seed = dice(id + 0.5), mood = dice(id.yxz + 7.3), px = max(w.x, w.y);
        vec3 tone = mood < 0.44 ? vec3(0.74, 0.88, 1.0) : mood < 0.68 ? vec3(0.42, 0.72, 1.0) : mood < 0.85 ? vec3(1.0, 0.46, 0.86) : vec3(1.0, 0.84, 0.72);
        float on = seed < 0.24 ? 0.05 : 0.55 + 0.6 * fract(seed * 17.0);
        vec3 c = tone * on * 0.40;
        float fine = 1.0 - smoothstep(0.09, 0.30, px);
        if (fine > 0.0) {
          vec3 r = d / s; r.z = max(r.z, 1e-3); r.xy += vec2(1e-5);
          vec3 o = vec3(f, 0.0), t = (step(vec3(0.0), r) - o) / r;
          float near = min(t.x, min(t.y, t.z));
          vec3 h = o + r * near, in_;
          // two tubes along the ceiling; the floor is polished enough to show them again
          #define TUBES(q) (smoothstep(0.075, 0.035, abs(abs((q).x - 0.5) - 0.26)) * smoothstep(0.46, 0.43, abs((q).z - 0.5)))
          float down = 1.0 - h.y;
          float fall = 1.0 / (0.55 + 1.6 * down * down + 0.8 * h.z * h.z);
          if (near == t.y) {
            if (r.y > 0.0) in_ = tone * (0.30 + 3.4 * TUBES(h));
            else {
              vec3 k = h + vec3(r.x, 0.0, r.z) / max(-r.y, 1e-3);
              in_ = tone * (0.16 * fall + 0.55 * TUBES(k));
            }
          } else if (near == t.z) {
            // the far wall: a door on some, a picture or a screen on others
            float g = fract(seed * 53.0);
            vec2 q = abs(h.xy - vec2(0.24 + 0.5 * g, g < 0.45 ? 0.34 : 0.56)) - (g < 0.45 ? vec2(0.10 * s.y / s.x * 1.6, 0.34) : vec2(0.17, 0.15));
            float in_it = smoothstep(0.012, 0.0, max(q.x, q.y)), rim = smoothstep(0.03, 0.012, max(q.x, q.y)) - in_it;
            in_ = tone * 0.62 * fall * mix(0.9, 1.1, step(0.5, fract(h.x * 4.0)));
            vec3 on_wall = g < 0.45 ? tone * 0.10 : (g < 0.72 ? vec3(0.10, 0.65, 0.95) : vec3(0.95, 0.14, 0.62)) * (0.55 + 0.45 * step(0.5, fract(h.y * 17.0 + floor(h.x * 23.0) * 0.37)));
            in_ = mix(in_, on_wall, in_it) + tone * rim * 0.5;
          } else in_ = tone * 0.50 * fall * mix(0.82, 1.0, step(0.06, fract(h.z * 3.0))) + tone * 0.6 * smoothstep(0.02, 0.0, abs(h.y - 0.12));
          float lod = max(0.0, log2(px * 384.0));
          vec2 far_ = cutout(o, r, 0.66, near, s, id, lod, 0.42);
          in_ = mix(in_, tone * 0.07 + tone * far_.g * 1.7, far_.r);
          vec2 close_ = cutout(o, r, 0.10, near, s, id + 11.0, lod, 0.50);
          in_ = mix(in_, tone * 0.018 + tone * close_.g * 1.7, close_.r);
          c = mix(c, in_ * on, fine);
        }
        // far away a window is not a window any more, only so much light
        c = mix(vec3(0.24, 0.26, 0.34), c, 1.0 - smoothstep(0.35, 0.95, px));
        // the posts between them
        float post = smoothstep(0.022 + w.x, 0.022, min(f.x, 1.0 - f.x)) * (1.0 - smoothstep(0.1, 0.4, w.x));
        return c * (1.0 - post * 0.92);
      }
    `,
    light: /* glsl */ `
      {
        float r = length(vLocal.xy), a = atan(vLocal.y, vLocal.x), da = swing(vLocal.xy);
        vec3 er = vec3(vLocal.xy / r, 0.0), et = vec3(-er.y, er.x, 0.0), d = normalize(vRay), look, size;
        vec2 p, w; float kind;
        if (r < 9.0) {
          // the galleries of the way through: up is up
          float up = vLocal.x > 0.0 ? 1.0 : -1.0, b = asin(clamp(er.y, -1.0, 1.0));
          p = vec2(vLocal.z / 3.0, b * 2.5464791 + 0.5); w = vec2(fwidth(vLocal.z) / 3.0, da * 2.5464791);
          look = vec3(d.z, dot(d, et) * up, dot(d, er)); size = vec3(3.0, 2.9, 3.6); kind = up * 3.0 + 4.0;
        } else if (r < 13.5) {
          float s = sign(vLocal.z);
          p = vec2(a * 5.7295780, (abs(vLocal.z) - 7.3) / 1.7); w = vec2(da * 5.7295780, fwidth(vLocal.z) / 1.7);
          look = vec3(dot(d, et), d.z * s, -dot(d, er)); size = vec3(2.24, 1.7, 3.0); kind = 9.0 + s;
        } else if (r < 43.0) {
          float s = vLocalN.z > 0.0 ? 1.0 : -1.0, k = floor(a * 0.95492966), c = (k + 0.5) * 1.0471976;
          float x = dot(vLocal.xy, vec2(-sin(c), cos(c)));
          p = vec2(x / 0.62 + 0.5, -r / 0.875); w = vec2(fwidth(x) / 0.62, fwidth(r) / 0.875);
          look = vec3(dot(d, et), -dot(d, er), -s * d.z); size = vec3(0.62, 0.875, 1.4); kind = 13.0 + s * 2.0 + k * 5.0;
        } else {
          float s = vLocal.z > 0.0 ? 1.0 : -1.0;
          p = vec2(a * 22.918312, (46.88 - r) / 0.8533); w = vec2(da * 22.918312, fwidth(r) / 0.8533);
          look = vec3(dot(d, et), -dot(d, er), -s * d.z); size = vec3(1.99, 0.8533, 2.6); kind = 60.0 + s;
        }
        totalEmissiveRadiance += indoors(p, w, look, size, kind);
      }
    `,
  });
  m.addEventListener("dispose", () => people.dispose());
  return m;
}

// The town. A house is a box with a random number; what stands on it is decided
// here: which windows are lit, what is on the roof, and the traffic.
export function town(grain, options) {
  return extend(surface(grain, { color: 0x1a2036, roughness: 0.5, metalness: 0.2, wear: 0, grime: 0.8, ...options, detail: 0 }), "town", {
    declare: DICE,
    light: /* glsl */ `
      {
        float r = length(vLocal.xy), a = atan(vLocal.y, vLocal.x), da = swing(vLocal.xy), up = 43.7 - r;
        vec3 n = normalize(vLocalN); vec2 er = vLocal.xy / r;
        float in_ = -dot(n.xy, er);
        vec3 glow_ = vec3(0.0);
        if (in_ < 0.6) {
          bool side = abs(n.z) < 0.7;
          vec2 q = vec2(side ? vLocal.z : a * 43.0, up), w = vec2(side ? fwidth(vLocal.z) : da * 43.0, fwidth(r));
          vec2 g = q / vec2(0.145, 0.20), wg = w / vec2(0.145, 0.20), id = floor(g), f = abs(fract(g) - 0.5);
          float seed = dice(vec3(id, vMask.g * 97.0 + n.z * 3.0));
          float px = max(wg.x, wg.y), pane = smoothstep(0.30 + wg.x, 0.30, f.x) * smoothstep(0.33 + wg.y, 0.33, f.y);
          float on = mix(step(0.40, seed) * pane * (0.5 + 0.9 * fract(seed * 13.0)), 0.24, smoothstep(0.35, 1.0, px));
          float mood = fract(vMask.g * 7.7);
          glow_ = on * (mood < 0.55 ? vec3(0.62, 0.84, 1.0) : mood < 0.82 ? vec3(1.0, 0.42, 0.82) : vec3(1.0, 0.82, 0.66)) * 1.5;
        } else if (up < 0.1) {
          // streets, and what drives along them
          float z = abs(vLocal.z), wz = fwidth(vLocal.z), wa = da * 43.0, along = a * 43.0, way = vLocal.z > 0.0 ? 1.0 : -1.0;
          for (int i = 0; i < 2; i++) {
            float at = i == 0 ? 1.23 : 2.02, m = abs(z - at);
            float lane = smoothstep(0.035 + wz, 0.035, abs(m - 0.13));
            float drop = fract(along * 0.5 + 0.3), lamps = smoothstep(0.10 + wa * 0.5, 0.10, abs(drop - 0.5));
            glow_ += vec3(0.30, 0.66, 1.0) * lane * lamps * 1.3;
            // sixty in all, and they go round once and meet their own tail
            float dir = i == 0 ? way : -way, k = a * 9.5492966 * dir - uClock * (0.10 + 0.05 * float(i));
            float who = dice(vec3(floor(k), at * 9.0, way)), x = fract(k);
            float car = smoothstep(0.07 + wz, 0.02, m) * step(0.35, who) * smoothstep(0.90, 0.97, x) * smoothstep(1.0, 0.985, x);
            glow_ += (who > 0.68 ? vec3(1.0, 0.16, 0.55) : vec3(1.0, 0.94, 0.90)) * car * 5.0;
          }
        } else {
          // roofs: a garden, a lamp, or nothing
          float g = fract(vMask.g * 23.0);
          glow_ = (g < 0.30 ? vec3(0.05, 0.42, 0.24) : g < 0.48 ? vec3(0.80, 0.08, 0.42) : vec3(0.0)) * 0.35;
        }
        totalEmissiveRadiance += glow_;
      }
    `,
  });
}

// The glass over the town: nearly nothing where you look through it, the whole
// sky where you look along it.
export function pane({ show = { value: 1 }, time }) {
  return new THREE.ShaderMaterial({
    uniforms: { uShow: show, uTime: time, ...heaven },
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: /* glsl */ `
      varying vec3 vSeen, vN;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vSeen = transpose(mat3(viewMatrix)) * mv.xyz; vN = mat3(modelMatrix) * normal;
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vSeen, vN; uniform float uShow, uTime;
      ${HEAVEN}
      void main() {
        vec3 v = normalize(vSeen), n = normalize(vN);
        if (dot(v, n) > 0.0) n = -n;
        float c = clamp(-dot(v, n), 0.0, 1.0), f = 0.05 + 0.95 * pow(1.0 - c, 5.0);
        vec3 r = reflect(v, n);
        vec3 sky = heaven(r) * 1.6 + vec3(0.30, 0.55, 1.0) * 0.05;
        // one soft light a long way up, so that the curve of it can be seen
        float hot = pow(max(dot(r, normalize(vec3(-0.35, 0.72, 0.60))), 0.0), 90.0);
        gl_FragColor = vec4((sky * f + vec3(0.85, 0.93, 1.0) * hot * 1.4) * uShow, f * 0.92 * uShow);
      }
    `,
  });
}
