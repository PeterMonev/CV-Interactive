import * as THREE from "three";
import { bake } from "./bake.js";

// Noise in three dimensions, sampled on the sphere itself, so there is no seam
// and nothing pinches at the poles.
export const NOISE3 = /* glsl */ `
  uniform int uOne;
  float h31(vec3 p) { p = fract(p * 0.3183099 + vec3(0.1, 0.17, 0.13)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float vn3(vec3 x) {
    vec3 i = floor(x), f = fract(x);
    f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  const mat3 M3 = mat3(0.00, 0.80, 0.60, -0.80, 0.36, -0.48, -0.60, -0.48, 0.64);
  float fbm3(vec3 p, int oct) {
    float s = 0.0, a = 0.5, n = 0.0;
    for (int i = 0; i < oct * uOne; i++) { s += a * vn3(p); n += a; p = M3 * p * 2.03; a *= 0.52; }
    return s / n;
  }
  float ridge3(vec3 p, int oct) {
    float s = 0.0, a = 0.5, n = 0.0;
    for (int i = 0; i < oct * uOne; i++) { float v = 1.0 - abs(vn3(p) * 2.0 - 1.0); s += a * v * v; n += a; p = M3 * p * 2.07; a *= 0.5; }
    return s / n;
  }
  // three at once, each looked up somewhere else
  vec3 warp3(vec3 p, vec3 a, vec3 b, vec3 c, int oct) {
    vec3 w = vec3(0.0);
    for (int k = 0; k < 3 * uOne; k++) {
      vec3 o = k == 0 ? a : (k == 1 ? b : c);
      w += fbm3(p + o, oct) * vec3(k == 0, k == 1, k == 2);
    }
    return w;
  }
  vec3 onSphere(vec2 uv) {
    float a = uv.x * 6.2831853, b = (uv.y - 0.5) * 3.14159265;
    return vec3(-cos(a) * cos(b), sin(b), sin(a) * cos(b));
  }
`;

const VERT = /* glsl */ `
  varying vec2 vUv; varying vec3 vW; varying vec3 vN;
  void main() {
    vUv = uv;
    vec4 w = modelMatrix * vec4(position, 1.0);
    vW = w.xyz;
    vN = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

// The shell of air. Brightness comes from how close the line of sight passes to
// the ground, which is what makes the edge glow and the middle stay clear.
const AIR_FRAG = /* glsl */ `
  varying vec3 vW;
  uniform vec3 uCentre, uSun, uDay, uDusk;
  uniform float uR, uH, uGain, uForward;
  void main() {
    vec3 ray = normalize(vW - cameraPosition);
    vec3 oc = uCentre - cameraPosition;
    float along = dot(oc, ray);
    vec3 close = cameraPosition + ray * along - uCentre;
    float d = length(close);
    float alt = max(d - uR, 0.0) / uH;
    vec3 n = close / d;
    float sun = dot(n, uSun);
    float lit = smoothstep(-0.42, 0.55, sun);
    float a = exp(-alt * 5.2) * 0.62 + exp(-alt * 1.7) * 0.34 + exp(-alt * 22.0) * 0.8;
    a *= smoothstep(1.0, 0.55, alt / 3.2);
    float mu = max(dot(ray, uSun), 0.0);
    float fwd = pow(mu, 26.0) * 5.0 + pow(mu, 5.0) * 0.8;
    vec3 c = mix(uDusk, uDay, smoothstep(-0.25, 0.40, sun));
    vec3 e = c * a * (lit * 1.0 + 0.02) + mix(uDusk, vec3(1.0, 0.86, 0.95), 0.45) * a * fwd * uForward * smoothstep(-0.5, 0.1, sun);
    gl_FragColor = vec4(e * uGain, 1.0);
  }
`;

export function atmosphere(radius, height, day, dusk, gain, segments = 96) {
  const m = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: AIR_FRAG,
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uCentre: { value: new THREE.Vector3() },
      uSun: { value: new THREE.Vector3(0, 0, -1) },
      uDay: { value: new THREE.Color(day) },
      uDusk: { value: new THREE.Color(dusk) },
      uR: { value: radius },
      uH: { value: height },
      uGain: { value: gain },
      uForward: { value: 1 },
    },
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius + height * 3.4, segments, segments >> 1), m);
  mesh.renderOrder = 55;
  return mesh;
}

// --- the world the trip starts from ---------------------------------------

export function createHomeWorld(renderer, grain, { small }) {
  const R = 150;
  const w = small ? 1024 : 2048;
  // r: land, g: cloud, b: where people live, a: detail
  const map = bake(
    renderer,
    /* glsl */ `
      precision highp float;
      varying vec2 vUv;
      ${NOISE3}
      void main() {
        vec3 p = onSphere(vUv);
        vec3 q = p * 2.1 + warp3(p * 2.4, vec3(4.0), vec3(9.0), vec3(14.0), 4) * 1.1;
        float land = fbm3(q, 8);
        vec3 c = p * vec3(2.6, 4.6, 2.6) + 20.0;
        vec3 curl = warp3(c, vec3(1.7), vec3(7.2), vec3(11.9), 5) - 0.5;
        float cloud = fbm3(c * 1.15 + curl * 3.4, 8);
        float live = fbm3(p * 7.0 + 40.0, 5) * 0.6 + fbm3(p * 24.0 + 60.0, 4) * 0.4;
        gl_FragColor = vec4(land, cloud, live, ridge3(p * 14.0, 5));
      }
    `,
    w,
    w / 2,
    { wrapT: THREE.ClampToEdgeWrapping }
  );

  const group = new THREE.Group();
  const u = {
    tMap: { value: map.texture },
    tGrain: { value: grain },
    uSun: { value: new THREE.Vector3(0, 0, -1) },
    uTime: { value: 0 },
    uWake: { value: 0 },
  };
  const ground = new THREE.Mesh(
    new THREE.SphereGeometry(R, small ? 128 : 220, small ? 64 : 110),
    new THREE.ShaderMaterial({
      uniforms: u,
      vertexShader: VERT,
      fragmentShader: /* glsl */ `
        varying vec2 vUv; varying vec3 vW; varying vec3 vN;
        uniform sampler2D tMap, tGrain;
        uniform vec3 uSun;
        uniform float uTime, uWake;
        void main() {
          vec3 n = normalize(vN);
          vec3 v = normalize(cameraPosition - vW);
          vec4 m = texture2D(tMap, vUv);
          vec2 cuv = vUv + vec2(uTime * 0.00022, 0.0);
          float cloudBase = texture2D(tMap, cuv).g;
          vec2 g = vUv * vec2(2.0, 1.0);
          float d1 = texture2D(tGrain, g * 9.0).r, d2 = texture2D(tGrain, g * 31.0).r;
          float cloud = smoothstep(0.50, 0.72, cloudBase + (d1 - 0.5) * 0.16 + (d2 - 0.5) * 0.10);
          float land = smoothstep(0.500, 0.530, m.r + (d1 - 0.5) * 0.05 + (d2 - 0.5) * 0.02);

          float nl = dot(n, uSun);
          float day = smoothstep(-0.10, 0.28, nl);
          float graze = 1.0 - max(dot(n, v), 0.0);

          vec3 sea = vec3(0.004, 0.016, 0.050);
          vec3 soil = mix(vec3(0.022, 0.020, 0.052), vec3(0.060, 0.040, 0.095), m.a) * (0.7 + d2 * 0.6);
          vec3 c = mix(sea, soil, land);
          vec3 h = normalize(uSun + v);
          float spec = pow(max(dot(n, h), 0.0), 70.0) * (1.0 - land) * (1.0 - cloud);
          vec3 lit = c * day * 3.2 + vec3(1.0, 0.82, 0.92) * spec * day * 1.6;
          lit = mix(lit, vec3(0.62, 0.72, 0.98) * (day * 1.15 + 0.004), cloud * 0.86);
          // cloud tops catch the last light after the ground has lost it
          lit += vec3(1.0, 0.30, 0.62) * cloud * smoothstep(-0.20, -0.02, nl) * smoothstep(0.22, 0.02, nl) * 0.30;

          // the night side: streets, and streets between streets
          float night = 1.0 - smoothstep(-0.16, 0.10, nl);
          float dens = smoothstep(0.50, 0.70, m.b) * land;
          float coast = smoothstep(0.500, 0.520, m.r) * smoothstep(0.575, 0.53, m.r);
          dens = clamp(dens + coast * 0.42, 0.0, 1.0);
          float big = smoothstep(0.045, 0.0, texture2D(tGrain, g * 11.0).a);
          float mid = smoothstep(0.09, 0.0, texture2D(tGrain, g * 37.0 + 0.3).a);
          float fin = smoothstep(0.16, 0.0, texture2D(tGrain, g * 96.0 + 0.7).a);
          float spark = pow(texture2D(tGrain, g * 70.0).g, 9.0) * 90.0;
          float haloed = smoothstep(0.52, 0.80, texture2D(tGrain, g * 14.0 + 0.5).r);
          float net = big * 0.16 * smoothstep(0.1, 0.5, dens) + mid * dens * 0.75 + fin * dens * dens * 1.5 + spark * dens * haloed * 1.1 + dens * dens * haloed * 0.22;
          vec3 tone = mix(vec3(0.02, 0.72, 1.0), vec3(1.0, 0.10, 0.58), smoothstep(0.42, 0.60, texture2D(tGrain, g * 2.3 + 0.13).r));
          tone = mix(tone, vec3(1.0, 0.86, 0.92), dens * dens * 0.45);
          float pulse = 0.72 + 0.28 * sin(uTime * 0.8 + m.b * 60.0);
          vec3 city = tone * net * (dens * 0.95 + 0.05) * night * pulse * uWake * 3.4 * (1.0 - cloud * 0.86);
          // what the nebula lends the dark side
          vec3 moon = mix(vec3(0.010, 0.013, 0.040), vec3(0.050, 0.046, 0.115), cloud) * (0.6 + m.a * 0.5) * night;

          vec3 col = lit + city + moon * uWake;
          // looking along the ground there is more air in the way
          vec3 haze = mix(vec3(0.85, 0.10, 0.50), vec3(0.04, 0.46, 1.0), smoothstep(-0.22, 0.30, nl));
          col = mix(col, haze * smoothstep(-0.30, 0.42, nl) * 0.95, pow(graze, 3.2) * 0.90);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
  );
  const air = atmosphere(R, 3.2, 0x1ea8ff, 0xff2a8c, 1.5, small ? 96 : 180);
  group.add(ground, air);

  // Requests in flight between cities.
  const arcs = [];
  const arcMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uTime: u.uTime, uWake: u.uWake, uSun: u.uSun },
    vertexShader: /* glsl */ `
      attribute vec3 aTone; attribute float aSeed;
      varying float vK; varying vec3 vT; varying float vSeed; varying vec3 vN;
      void main() { vK = uv.x; vT = aTone; vSeed = aSeed; vN = normalize(mat3(modelMatrix) * position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: /* glsl */ `
      varying float vK; varying vec3 vT; varying float vSeed; varying vec3 vN;
      uniform float uTime, uWake; uniform vec3 uSun;
      void main() {
        float w = fract(vK - uTime * (0.10 + 0.12 * vSeed) + vSeed * 7.0);
        float p = pow(w, 9.0) * 3.4 + 0.10;
        float night = 1.0 - smoothstep(-0.1, 0.35, dot(vN, uSun));
        gl_FragColor = vec4(vT * p * sin(vK * 3.14159) * uWake * night, 1.0);
      }
    `,
  });
  const rnd = (s) => {
    const x = Math.sin(s * 127.1) * 43758.5453;
    return x - Math.floor(x);
  };
  const tones = [new THREE.Color(0x15d8ff), new THREE.Color(0xff3cc0), new THREE.Color(0x9a6bff)];
  // the slice of the globe that faces the opening shot
  const face = new THREE.Vector3(-0.22, 0.86, 0.46).normalize();
  const side = new THREE.Vector3().crossVectors(face, new THREE.Vector3(0, 1, 0.3)).normalize();
  const upv = new THREE.Vector3().crossVectors(side, face);
  const place = (a, r) =>
    new THREE.Vector3().copy(face).addScaledVector(side, Math.cos(a) * r).addScaledVector(upv, Math.sin(a) * r).normalize();
  for (let i = 0; i < (small ? 16 : 30); i++) {
    const a = place(rnd(i + 1) * 6.283, 0.12 + rnd(i + 31) * 0.62);
    const b = place(rnd(i + 61) * 6.283, 0.12 + rnd(i + 91) * 0.62);
    const ang = a.angleTo(b);
    if (ang < 0.12) continue;
    const pts = [];
    for (let k = 0; k <= 28; k++) {
      const t = k / 28;
      const s = Math.sin(ang);
      const p = a.clone().multiplyScalar(Math.sin((1 - t) * ang) / s).addScaledVector(b, Math.sin(t * ang) / s);
      p.multiplyScalar(R * (1.001 + Math.sin(Math.PI * t) * ang * 0.13));
      pts.push(p);
    }
    const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.085, 4, false);
    const c = tones[i % 3];
    const nV = g.attributes.position.count;
    const tone = new Float32Array(nV * 3);
    const seed = new Float32Array(nV).fill(rnd(i + 200));
    for (let k = 0; k < nV; k++) tone.set([c.r, c.g, c.b], k * 3);
    g.setAttribute("aTone", new THREE.BufferAttribute(tone, 3));
    g.setAttribute("aSeed", new THREE.BufferAttribute(seed, 1));
    const mesh = new THREE.Mesh(g, arcMat);
    mesh.renderOrder = 56;
    arcs.push(mesh);
    group.add(mesh);
  }

  return {
    group,
    radius: R,
    update(time, sun, wake) {
      u.uTime.value = time;
      u.uSun.value.copy(sun);
      u.uWake.value = wake;
      air.material.uniforms.uSun.value.copy(sun);
      group.getWorldPosition(air.material.uniforms.uCentre.value);
    },
    dispose() {
      map.dispose();
      ground.geometry.dispose();
      ground.material.dispose();
      air.geometry.dispose();
      air.material.dispose();
      arcs.forEach((a) => a.geometry.dispose());
      arcMat.dispose();
    },
  };
}
