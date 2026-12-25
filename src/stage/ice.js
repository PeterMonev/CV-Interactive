import * as THREE from "three";
import { ONE } from "./bake.js";

// What a ring is made of. From far away it is a sheet with grooves in it; from
// just above it is ice, any amount of it, every piece on an orbit of its own.
//
// Three boxes of grains round the eye, each three times the size of the last
// and as full: what leaves behind comes back in front, so there is always as
// much of it and it never has to be made again. A grain is one point, and the
// roundness, the dents and the side that the sun is on are drawn on it.

const LAYERS = [
  // width, depth, thickness, smallest, largest
  [30, 34, 0.6, 0.012, 0.110],
  [92, 100, 1.1, 0.034, 0.300],
  [280, 320, 1.9, 0.095, 0.560],
];

const VERT = /* glsl */ `
  attribute vec4 aSeed;
  uniform vec3 uEye, uBox, uAround, uSun, uCentre; uniform vec2 uSize; uniform float uTime, uPx, uLevel, uShow, uR;
  uniform sampler2D tBands;
  varying vec4 vTint; varying vec2 vSeed; varying float vPx, vLit;
  void main() {
    vec3 p = aSeed.xyz * uBox;
    // nearer the planet is faster: seen from here, everything slides sideways
    p.x += uTime * (0.10 + 0.22 * aSeed.w);
    float back = uBox.z * 0.06;
    p.x = uEye.x + mod(p.x - uEye.x + uBox.x * 0.5, uBox.x) - uBox.x * 0.5;
    p.z = uEye.z + back - mod(uEye.z + back - p.z, uBox.z);
    float h = fract(aSeed.w * 57.31);
    p.y = uLevel + (aSeed.y + fract(aSeed.y * 31.7) - 1.0) * uBox.y;
    vec4 w = modelMatrix * vec4(p, 1.0);
    vec4 mv = viewMatrix * w;
    float dist = -mv.z;
    // many small ones, few large
    float size = mix(uSize.x, uSize.y, pow(h, 7.0) * 0.9 + h * 0.1);
    vec2 k = vec2((length(w.xz - uCentre.xz) - uAround.x) / (uAround.y - uAround.x), 0.5);
    vec4 band = texture2D(tBands, k);
    // where the ring is thin there are fewer of them, and not fainter ones
    float here = step(fract(aSeed.w * 13.7), smoothstep(0.02, 0.75, band.a));
    // each box is thinned out at its own edge, where the next one takes over
    vec3 off = abs(p - uEye) / uBox;
    float edge = smoothstep(0.94, 0.70, off.z) * smoothstep(0.50, 0.36, off.x);
    float px = 2.0 * size * uPx / max(dist, 0.1);
    vPx = px;
    float seen = here * edge * uShow * smoothstep(0.25, 0.9, px) * smoothstep(0.6, 2.2, dist);
    gl_PointSize = max(px, 1.6);
    vTint = vec4(mix(band.rgb, vec3(0.86, 0.90, 1.0), 0.50 + 0.30 * fract(aSeed.w * 91.3)) * (0.55 + 0.75 * fract(aSeed.w * 7.9)), seen * min(1.0, (px * px) / 2.56));
    vSeed = vec2(fract(aSeed.w * 17.3), fract(aSeed.w * 43.9));
    // the planet's shadow
    float t = dot(uCentre - w.xyz, uSun);
    vLit = t > 0.0 ? smoothstep(uR * 0.98, uR * 1.02, length(w.xyz + uSun * t - uCentre)) : 1.0;
    gl_Position = projectionMatrix * mv;
    if (seen < 0.004) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  }
`;

const FRAG = /* glsl */ `
  varying vec4 vTint; varying vec2 vSeed; varying float vPx, vLit;
  uniform sampler2D tGrain; uniform mat3 uFace; uniform vec3 uSun, uGlow, uFrom; uniform float uTime; uniform int uOne;
  void main() {
    vec2 q = gl_PointCoord * 2.0 - 1.0; q.y = -q.y;
    vec3 n = vec3(0.0, 0.0, 1.0); float a = 1.0, dent = 0.5;
    if (vPx > 2.2) {
      vec4 g = textureLod(tGrain, q * 0.13 + vSeed, 0.0);
      // Broken, not poured: a few straight cuts, each one a face of it.
      float m = 0.0; vec2 to = vec2(0.0);
      for (int i = 0; i < 6 * uOne; i++) {
        vec2 h = fract(vSeed * (37.0 + 11.0 * float(i)) + float(i) * 0.37);
        float t = (float(i) + h.x * 0.8) * 1.0472; vec2 d = vec2(cos(t), sin(t));
        float k = dot(q, d) / (0.52 + 0.44 * h.y);
        if (k > m) { m = k; to = d; }
      }
      m += (g.r - 0.5) * 0.22;
      a = 1.0 - smoothstep(1.0 - 2.4 / vPx, 1.0, max(m, length(q)));
      if (a < 0.02) discard;
      n = normalize(vec3(to * smoothstep(0.15, 0.62, m) * 1.25 + q * 0.35 + (g.gb - 0.5) * 0.9, 0.75));
      dent = g.a * 0.5 + g.r * 0.5;
    }
    vec3 N = uFace * n;
    // light goes some way into ice before it comes out again
    float l = pow(clamp(dot(N, uSun) * 0.66 + 0.34, 0.0, 1.0), 1.6), thin = pow(max(dot(uFace * vec3(0.0, 0.0, -1.0), uSun), 0.0), 3.0);
    if (vPx <= 2.2) l = 0.42;
    // ice lets some of it through, and is lit from the side by the planet
    vec3 c = vTint.rgb * (vec3(1.00, 0.95, 0.90) * (l * (0.62 + 0.76 * dent) + thin * 0.34) * vLit * 2.3 + uGlow * (0.25 + 0.75 * max(dot(N, uFrom), 0.0)) + vec3(0.010, 0.012, 0.032));
    // a face of it catches the sun for a moment as it turns
    float wink = pow(max(sin(uTime * (0.4 + vSeed.x * 1.6) + vSeed.y * 40.0), 0.0), 90.0);
    c += vec3(0.85, 0.94, 1.0) * wink * vLit * 3.0;
    gl_FragColor = vec4(c, a * vTint.a);
  }
`;

export function createIce({ small, clock, grain, bands, inner, outer, radius, level, sun, show }) {
  const group = new THREE.Group();
  const count = small ? [2600, 3200, 3600] : [6500, 9000, 11000];
  const shared = {
    uOne: ONE, uSun: sun, uShow: show, uTime: clock, tGrain: { value: grain }, tBands: { value: bands },
    uEye: { value: new THREE.Vector3() }, uCentre: { value: new THREE.Vector3() }, uAround: { value: new THREE.Vector3(inner, outer, 0) },
    uPx: { value: 1 }, uLevel: { value: level }, uR: { value: radius }, uFace: { value: new THREE.Matrix3() },
    uGlow: { value: new THREE.Vector3(0.30, 0.07, 0.26) }, uFrom: { value: new THREE.Vector3() },
  };
  const bins = [];
  LAYERS.forEach(([w, d, h, lo, hi], i) => {
    const n = count[i];
    const seed = new Float32Array(n * 4);
    for (let k = 0; k < n * 4; k++) seed[k] = Math.random();
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    geo.setAttribute("aSeed", new THREE.BufferAttribute(seed, 4));
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...shared, uBox: { value: new THREE.Vector3(w, h, d) }, uSize: { value: new THREE.Vector2(lo, hi) } },
      vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false,
    });
    const points = new THREE.Points(geo, mat);
    points.frustumCulled = false;
    points.renderOrder = 60 - i; // the far ones first
    group.add(points);
    bins.push(geo, mat);
  });
  const from = new THREE.Vector3();
  return {
    group,
    // eye: in the space the group is in; px: how tall the picture is, in pixels
    update(eye, centre, camera, px) {
      shared.uEye.value.copy(eye);
      shared.uCentre.value.copy(centre);
      shared.uPx.value = px * 0.5 * camera.projectionMatrix.elements[5];
      shared.uFace.value.setFromMatrix4(camera.matrixWorld);
      shared.uFrom.value.copy(centre).sub(camera.getWorldPosition(from)).normalize();
    },
    dispose() {
      bins.forEach((b) => b.dispose());
    },
  };
}
