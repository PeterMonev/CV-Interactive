import * as THREE from "three";
import { bake, NOISE_LIB } from "../bake.js";
import { bend, BEND } from "../bend.js";
import { heaven, HEAVEN } from "../sky.js";

// Contact: a black hole, because it is the one place in the sky everything
// ends up at.
//
// This is not a picture of one. For every pixel the ray of light that ends
// there is looked up in what bend.js knows of curved space, and that says where
// it went through the disc of gas on its way: the ring over the top is the far
// side of the disc, seen because its light was bent round to us, and the thin
// one inside it is the underside.

const IN = 2.55; // where gas can no longer hold on
const OUT = 14;
const BANDS = 8; // the disc turns in as many steps, the inner ones faster

// The gas, unrolled: round the hole across, outwards up.
// r: threads, g: clumps of them, b: lanes of dust, a: the finest threads
const GAS = /* glsl */ `
  varying vec2 vUv;
  ${NOISE_LIB}
  void main() {
    // what is further out falls behind, and is drawn out into a spiral
    vec2 p = vec2(vUv.x + vUv.y * 0.62, vUv.y);
    float sway = fbm(p * vec2(5.0, 6.0), vec2(5.0, 512.0), 4) - 0.5;
    float curl = fbm(p * vec2(17.0, 21.0) + 3.1, vec2(17.0, 512.0), 3) - 0.5;
    float y = p.y + sway * 0.085 + curl * 0.014;
    float threads = ridged(vec2(p.x * 4.0, y * 38.0), vec2(4.0, 512.0), 4);
    float fine = ridged(vec2(p.x * 9.0 + 0.3, y * 104.0 + 7.0), vec2(9.0, 1024.0), 3);
    float clumps = fbm(vec2(p.x * 11.0, y * 13.0 + 2.0), vec2(11.0, 512.0), 5);
    float lanes = ridged(vec2(p.x * 3.0 + 0.5, (p.y + sway * 0.16) * 11.0 + 4.0), vec2(3.0, 512.0), 5);
    gl_FragColor = vec4(threads, clumps, lanes, fine);
  }
`;

const VERT = /* glsl */ `
  varying vec3 vRay;
  varying vec2 vAt;
  void main() {
    vAt = position.xy * 0.5 + 0.5;
    vec4 v = inverse(projectionMatrix) * vec4(position.xy, 1.0, 1.0);
    vRay = transpose(mat3(viewMatrix)) * v.xyz;
    gl_Position = vec4(position.xy, 1.0, 1.0);
  }
`;

const FRAG = /* glsl */ `
  varying vec3 vRay;
  varying vec2 vAt;
  uniform vec4 uWords;
  uniform float uWordsOn;
  uniform sampler2D tGas;
  uniform vec3 uEye, uAxis;
  uniform float uPhase[${BANDS + 1}], uCharge, uShow, uDim;
  ${HEAVEN}
  ${BEND}
  const float TAU = 6.28318531, PI = 3.14159265;

  vec3 dice3(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
  // stars have to be bent as well, so they are worked out here
  vec3 pins(vec3 d, float n, float few, float size, float wide) {
    vec3 cell = floor(d * n), h = dice3(cell);
    if (h.x > few) return vec3(0.0);
    vec3 at = normalize(cell + 0.25 + 0.5 * dice3(cell + 17.0));
    float r = max(size, wide * 0.8), far = length(d - at) / r;
    return mix(vec3(0.62, 0.80, 1.0), vec3(1.0, 0.72, 0.92), h.z) * exp(-far * far) * (0.35 + 5.0 * h.y * h.y * h.y * h.y) * (size * size) / (r * r);
  }

  // from what is barely warm to what is white with it
  vec3 heat(float x) {
    vec3 c = mix(vec3(0.035, 0.012, 0.22), vec3(0.20, 0.045, 1.0), smoothstep(0.0, 0.34, x));
    c = mix(c, vec3(1.0, 0.060, 0.56), smoothstep(0.26, 0.60, x));
    c = mix(c, vec3(1.0, 0.50, 0.80), smoothstep(0.60, 0.86, x));
    return mix(c, vec3(1.0, 0.93, 0.98), smoothstep(0.84, 1.10, x));
  }
  float outwards(float u) { return log(1.0 / (max(u, 0.02) * ${IN.toFixed(2)})) / ${Math.log(OUT / IN).toFixed(6)}; }

  // Rings that turn each at a speed of their own, every one fading into the
  // next. Halfway two patterns lie over each other and would cancel out, so
  // what they have in common is kept and the rest is made louder.
  vec4 gas(float round_, float s, vec2 gx, vec2 gy) {
    float k = clamp(s, 0.0, 0.9999) * ${BANDS}.0;
    int i = int(k);
    float f = smoothstep(0.0, 1.0, fract(k));
    vec4 a = textureGrad(tGas, vec2(round_ - uPhase[i], s), gx, gy);
    vec4 b = textureGrad(tGas, vec2(round_ - uPhase[i + 1] + 0.37, s), gx, gy);
    const vec4 mean = vec4(0.42, 0.5, 0.42, 0.5);
    return mean + (mix(a, b, f) - mean) / sqrt(f * f + (1.0 - f) * (1.0 - f));
  }

  // One sheet of the disc: how much light it adds, and how much it lets by.
  void sheet(float u, vec2 q, float high, float swirl, vec2 gx, vec2 gy, inout vec3 col, inout float left) {
    float s = outwards(u);
    if (u <= 0.0 || u > 0.7 || s >= 1.0) return;
    vec4 g = gas(atan(q.y, q.x) / TAU + high * 0.21, s + high * 0.045, gx, gy);
    float out_ = min(1.0 - s, 1.0);
    float thread = smoothstep(0.14, 0.78, g.r) * 0.62 + smoothstep(0.18, 0.80, g.a) * 0.38, clump = smoothstep(0.28, 0.72, g.g);
    // thick where the gas is bunched up, thin where it is not
    float puff = exp(-high * high * (3.4 - 2.6 * clump));
    // no edge sharper than a pixel
    float px = max(abs(gx.y), abs(gy.y));
    float body = smoothstep(-px, 0.045 + px * 1.5, s) * smoothstep(0.0, 0.55, out_);
    float dens = body * puff * (0.04 + thread * (0.30 + 1.3 * clump)) * mix(0.55, 1.0, out_);
    s = max(s, 0.0);
    float dust = smoothstep(0.50, 0.80, g.b) * smoothstep(0.06, 0.30, s);
    // What comes towards us is brighter and bluer than what goes away, by as
    // much as Einstein says and then a good deal less, or half would be dark.
    float v = min(u, ${(1 / IN).toFixed(4)});
    float shift = sqrt(1.0 - 1.5 * v) / (1.0 + sqrt(0.5 * v * v * v) * swirl);
    float x = 0.14 + 0.92 * pow(out_, 1.5) + 0.34 * (thread - 0.5) * (0.4 + out_) + 0.20 * log2(shift) + 0.10 * uCharge;
    vec3 light = heat(x) * (0.42 + 1.9 * x * max(x, 0.0)) * (0.55 + 0.75 * thread) * pow(shift, 0.8) * (1.0 - 0.80 * dust);
    float cover = 1.0 - exp(-(dens * 2.1 + dust * body * puff * 1.4));
    col += light * (cover * left * uDim * (1.0 + 1.3 * uCharge));
    left *= 1.0 - cover;
  }

  void main() {
    vec3 d = normalize(vRay);
    float far = length(uEye);
    vec3 c = uEye / far;                 // from the hole to us
    float cs = -dot(d, c);
    vec3 side = d + c * cs;
    float sn = length(side);
    vec3 t = side / max(sn, 1e-5);       // the way the ray goes round it
    float b = far * sn, psi = atan(sn, cs);
    float x = bendAt(b);
    bool ahead = cs > 0.0, falls = ahead && b < EDGE;

    // what is behind it, from wherever the light really came
    float sweep = mix(PI - psi, bendAll(x, b) - psi, smoothstep(0.0, 0.25, cs));
    vec3 from = falls ? d : c * cos(sweep) + t * sin(sweep);
    vec3 sky = heaven(from);
    vec3 turned = hTurn * from;
    float wide = length(fwidth(from));
    // none behind the words, and few behind a cloud
    float clear = 1.0 - uWordsOn * (1.0 - smoothstep(uWords.z, uWords.w, dot(vAt, uWords.xy)));
    clear *= 1.0 - 0.75 * smoothstep(0.02, 0.22, max(sky.r, max(sky.g, sky.b)));
    sky += (pins(turned, 70.0, 0.030, 0.0011, wide) + pins(turned, 31.0, 0.05, 0.0017, wide) * 1.6) * clear;

    // where the ray crosses the plane of the disc, the first time round
    float ac = dot(uAxis, c), at = dot(uAxis, t), lean = sqrt(ac * ac + at * at);
    float first = atan(-ac, at);
    if (first < 0.0) first += PI;
    vec3 ex = normalize(cross(uAxis, vec3(0.13, 0.0, 1.0))), ey = cross(uAxis, ex);
    vec3 e = c * cos(first) + t * sin(first);
    vec2 q = vec2(dot(e, ex), dot(e, ey));
    float u0 = bendTo(x, psi + first), u1 = bendTo(x, psi + first + PI);
    // how fast the gas goes by from one pixel to the next, seam or no seam
    vec2 qx = dFdx(q), qy = dFdy(q);
    float ax = (q.x * qx.y - q.y * qx.x) / TAU, ay = (q.x * qy.y - q.y * qy.x) / TAU;
    float s0 = outwards(u0), s1 = outwards(u1);
    vec2 gx0 = vec2(ax, dFdx(s0)), gy0 = vec2(ay, dFdy(s0)), gx1 = vec2(ax, dFdx(s1)), gy1 = vec2(ay, dFdy(s1));
    float px = max(fwidth(b), 1e-5);

    vec3 col = vec3(0.0);
    float left = 1.0;
    if (ahead && b < WIDEST) {
      float swirl = b * dot(cross(c, t), uAxis);
      if (s0 > -0.12 && s0 < 1.12) {
        for (int i = 0; i < SHEETS; i++) {
          float high = 1.0 - 2.0 * float(i) / float(SHEETS - 1);
          float slip = asin(clamp(high * 0.045 / lean, -0.9, 0.9)) * (ac > 0.0 ? -1.0 : 1.0);
          float at_ = first + slip;
          vec3 h = c * cos(at_) + t * sin(at_);
          sheet(bendTo(x, psi + at_), vec2(dot(h, ex), dot(h, ey)), high, swirl, gx0, gy0, col, left);
        }
      }
      sheet(u1, -q, 0.0, swirl, gx1, gy1, col, left);
      // light that has been all the way round, more than once: a hair's breadth
      float hair = max(0.012, px * 0.75), off = (b - EDGE - 0.012) / hair;
      float bright = 1.0 / (1.0 + 0.105 * swirl);
      col += heat(0.72 + 0.10 * bright) * exp(-off * off) * (0.012 / hair) * 2.6 * bright * bright * left * uDim * (1.0 + uCharge);
      // the glow all this has in the thin gas round it, but not in the hole
      if (!falls) col += mix(vec3(0.20, 0.045, 1.0), vec3(1.0, 0.060, 0.56), 0.5) * exp(-(b - EDGE) * 0.21) * 0.085 * uDim * (1.0 + uCharge * 2.0) * left;
    }
    if (!falls) col += sky * left;
    gl_FragColor = vec4(col, uShow);
  }
`;

export async function createHole(stage, props, breath) {
  const { renderer, small } = stage;
  const gas = bake(renderer, GAS, small ? 1024 : 2048, small ? 256 : 512, { wrapT: THREE.ClampToEdgeWrapping });
  const phase = new Float32Array(BANDS + 1);
  const uniforms = {
    ...heaven, ...stage.sky.hush,
    tBend: { value: await bend(breath) }, tGas: { value: gas.texture },
    uEye: { value: new THREE.Vector3(0, 0, 30) }, uAxis: { value: new THREE.Vector3(0.2, 0.97, 0.1).normalize() },
    uPhase: { value: phase }, uCharge: { value: 0 }, uShow: { value: 1 }, uDim: { value: 1 },
  };
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG.replaceAll("SHEETS", small ? "3" : "5"), uniforms, depthWrite: false, transparent: true })
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = 52;
  mesh.visible = false;
  return {
    mesh,
    uniforms,
    // the gas goes round as it would: at a third of the way in, five times as fast
    update(dt) {
      for (let i = 0; i <= BANDS; i++) {
        const r = IN * (OUT / IN) ** (i / BANDS);
        phase[i] = (phase[i] + dt * 0.105 * (IN / r) ** 1.5 * (1 + uniforms.uCharge.value * 1.6)) % 1;
      }
    },
    dispose() {
      uniforms.tBend.value.dispose();
      gas.dispose();
      mesh.geometry.dispose();
      mesh.material.dispose();
    },
  };
}
