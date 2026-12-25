import * as THREE from "three";
import { heaven, HEAVEN } from "./sky.js";
import { around } from "./paint.js";

// The faces of the discs in the data core.
//
// A disc that remembers things is cut with grooves no wider than a wave of light,
// and those do two things to a lamp: they draw it out into a fan from the middle
// to the rim, and they take it apart into its colours. On top of that is what it
// remembers: tracks of light, and an arm that goes round and reads them.

const INSIDE = 0.104;
const OUTSIDE = 0.3485;
const AROUND = 72;

const VERT = /* glsl */ `
  attribute vec3 aFace; // which way it looks, which one it is, and whether anything is in front of it
  varying vec3 vN, vB, vW; varying vec2 vP, vFace;
  void main() {
    mat3 m = mat3(modelMatrix);
    vP = position.xy; vFace = aFace.yz;
    vN = m * vec3(0.0, 0.0, aFace.x);
    vB = m * vec3(position.xy, 0.0);
    vec4 w = modelMatrix * vec4(position, 1.0);
    vW = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

const FRAG = /* glsl */ `
  varying vec3 vN, vB, vW; varying vec2 vP, vFace;
  uniform float uTime, uGain; uniform vec3 aBallSun; uniform vec4 aLamp;
  ${HEAVEN}
  float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  vec3 fan(vec3 l, vec3 v, vec3 b, vec3 t, float r) {
    vec3 h = l + v;
    float w = dot(t, h), u = abs(dot(b, h));
    float k = 0.5 + 0.5 * cos(6.2831853 * (u * 1.55 + r * 3.4));
    vec3 film = mix(vec3(0.02, 0.62, 1.0), vec3(1.0, 0.10, 0.66), k) + vec3(0.30, 0.10, 0.55) * (1.0 - abs(k * 2.0 - 1.0));
    return film * (exp(-w * w * 30.0) + 0.13 * exp(-w * w * 3.0)) + vec3(0.9, 0.95, 1.0) * exp(-w * w * 420.0) * 0.55;
  }
  void main() {
    float r = length(vP), px = fwidth(r);
    vec3 v = normalize(cameraPosition - vW), n = normalize(vN), b = normalize(vB), t = cross(n, b);

    // steel: what it mirrors is smeared the same way the lamps are
    vec3 c = vec3(0.0);
    for (int i = 0; i < 5; i++) {
      float s = float(i) - 2.0;
      c += heaven(reflect(-v, normalize(n + b * s * 0.17))) * (0.26 - 0.03 * abs(s));
    }
    c = c * vec3(0.62, 0.70, 0.92) + vec3(0.006, 0.008, 0.018);
    c += fan(vec3(-0.42, 0.71, 0.57), v, b, t, r) * 0.80 + fan(aBallSun, v, b, t, r) * 0.50 + fan(aLamp.xyz, v, b, t, r) * aLamp.w * 0.35;

    // nine tracks with a gap between them, and grooves for as long as there are pixels for them
    float z = (r - 0.118) / 0.0252, i = floor(z), f = fract(z);
    float fine = 1.0 - smoothstep(0.12, 0.45, px * 560.0);
    c *= 1.0 + 0.13 * fine * cos(r * 3518.6);
    c *= 0.74 + 0.52 * hash(vec2(i, vFace.x + 3.0));
    c *= 0.22 + 0.78 * smoothstep(0.0009, 0.0009 + px * 1.3, min(f, 1.0 - f) * 0.0252);

    // what is on them
    float on = step(0.0, z) * step(z, 9.0);
    float a = atan(vP.y, vP.x) * 0.15915494, h = hash(vec2(i, vFace.x));
    float many = 6.0 + floor(h * 13.0), q = (a + uTime * (0.010 + 0.026 * h) * (mod(i, 2.0) * 2.0 - 1.0)) * many;
    float cell = mod(floor(q), many), e = fract(q), edge = px / (r * 6.2831853) * many + 1e-4;
    on *= step(0.52, hash(vec2(cell, i * 7.0 + vFace.x))) * smoothstep(0.08, 0.08 + edge, e) * smoothstep(0.82 + edge, 0.82, e);
    on *= 1.0 - smoothstep(0.0034, 0.0034 + px * 1.2, abs(f - 0.5) * 0.0252);
    float arm = fract(a - uTime * 0.14 + vFace.x * 0.21);
    vec3 tone = mix(vec3(0.075, 1.0, 0.62), vec3(1.0, 0.06, 0.52), step(0.84, hash(vec2(cell * 3.0 + 1.0, i + vFace.x * 5.0))));
    c = mix(c, tone * uGain * (0.20 + 1.5 * pow(arm, 7.0)), on);
    c += vec3(0.075, 1.0, 0.62) * uGain * (0.10 * pow(arm, 26.0) + 0.75 * (1.0 - smoothstep(0.0012, 0.0012 + px * 1.3, abs(r - 0.1115))));

    // between two of them it gets dark quickly
    c *= mix(smoothstep(0.17, 0.36, r) * 0.8, 1.0, vFace.y);
    gl_FragColor = vec4(c, 1.0);
  }
`;

// at: for every face how far along the axis it is, and which way it looks.
export function platters(at, { time, gain }) {
  const n = at.length;
  const p = new Float32Array(n * (AROUND + 1) * 6);
  const face = new Float32Array(p.length);
  const index = [];
  at.forEach(([z, side], i) => {
    const from = i * (AROUND + 1) * 2;
    const open = i === 0 || i === n - 1 ? 1 : 0;
    for (let k = 0; k <= AROUND; k++) {
      const a = (k / AROUND) * Math.PI * 2;
      [INSIDE, OUTSIDE].forEach((r, j) => {
        const o = (from + k * 2 + j) * 3;
        p.set([Math.cos(a) * r, Math.sin(a) * r, z], o);
        face.set([side, i, open], o);
      });
      if (k === AROUND) continue;
      const q = from + k * 2;
      if (side > 0) index.push(q, q + 1, q + 3, q, q + 3, q + 2);
      else index.push(q, q + 3, q + 1, q, q + 2, q + 3);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(p, 3));
  g.setAttribute("aFace", new THREE.BufferAttribute(face, 3));
  g.setIndex(index);
  return new THREE.Mesh(
    g,
    new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG,
      uniforms: { ...heaven, uTime: time, uGain: gain, aBallSun: around.aBallSun, aLamp: around.aLamp },
    })
  );
}
