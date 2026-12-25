import * as THREE from "three";
import { AIR, airUniforms, rim } from "./air.js";
import { ONE } from "./bake.js";
import { heaven, HEAVEN } from "./sky.js";
import { pour } from "./pour.js";
import { skyFile } from "./files.js";
import { ramp } from "./timeline.js";

// A world that somebody could have photographed.
//
// What it is made of comes from a picture that goes all the way round, grown
// ahead of time by tools/bake/worlds.js and tools/bake/giants.js. What the light
// does to it is worked out here: the sun is low at the edge of the day and its
// colour says so, a cloud stands above the ground and its shadow lies beside it,
// and there is air in front of everything. Each world brings its own surface().

const VERT = /* glsl */ `
  varying vec2 vUv; varying vec3 vW, vBall;
  void main() {
    vUv = uv; vBall = normal;
    vec4 w = modelMatrix * vec4(position, 1.0);
    vW = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

const HEAD = /* glsl */ `
  varying vec2 vUv; varying vec3 vW, vBall;
  uniform sampler2D tA, tB, tCloud, tGrain;
  uniform vec3 uCentre, uSun, uLens, uDome; uniform mat3 uBack;
  uniform float uR, uShow, uTime, uWake, uDress; uniform int uOne;
  ${AIR}
  ${HEAVEN}
  // the place being looked at: straight up, the way to the eye, the way to the
  // sun, and the way there along the ground
  vec3 N, V, S, Along, East, North; float cosLat, mu, nv, soft;
  // a step over the ground, as a step over the picture of it
  vec2 slide(vec3 d) { return vec2(dot(d, East) / max(cosLat, 0.05) * 0.15915494, dot(d, North) * 0.31830989); }
  vec3 sunlight(float h) { return sunAt(h, mu) * uLens; }
  // what the sky gives to a place that the sun does not see
  vec3 dome() { return uDome * mix(0.12, 1.0, smoothstep(-0.05, 0.35, mu)) * smoothstep(-0.16, 0.10, mu); }
  float night() { return 1.0 - smoothstep(-0.12, 0.09, mu); }
  // The weather: a layer that stands above the ground, so that it slides over
  // it. rgb is what the top of it looks like, a how much of the ground it hides.
  vec4 weather(vec2 drift, float lo, float hi, float deck, vec3 under) {
    vec2 up = vUv + drift + slide((V - N * nv) * (deck / max(nv, 0.16)));
    float fluff = (texture2D(tGrain, up * vec2(46.0, 23.0)).r - 0.5) * 0.50 + (texture2D(tGrain, up * vec2(142.0, 71.0) + 0.37).r - 0.5) * 0.34;
    float c = smoothstep(lo, hi, texture2D(tCloud, up).r);
    c = clamp(c + fluff * soft * smoothstep(0.02, 0.40, c) * (1.0 - c * 0.62), 0.0, 1.0);
    vec2 to = slide(Along * 0.0065);
    float c1 = smoothstep(lo, hi, texture2D(tCloud, up + to).r), c2 = smoothstep(lo, hi, texture2D(tCloud, up + to * 3.1).r);
    // towards the sun or in the lee of something taller
    float relief = clamp(0.66 + (c - c1) * 1.9 + (c - c2) * 0.9, 0.12, 1.6);
    vec3 top = sunlight(1.2) * mix(relief, 1.0, smoothstep(0.2, 0.95, mu) * 0.55) * (0.10 + 0.90 * max(mu, 0.0)) * smoothstep(-0.03, 0.05, mu) * 0.80;
    return vec4(top + dome() * (0.5 + 0.5 * relief) + under * (0.6 + 0.4 * relief), smoothstep(0.0, 0.92, c));
  }
  float shaded(vec2 drift, float lo, float hi, float deck) {
    return smoothstep(lo, hi, texture2D(tCloud, vUv + drift + slide(Along * min(deck / max(mu, 0.10), 0.035))).r) * smoothstep(-0.02, 0.06, mu);
  }
`;

const FOOT = (steps) => /* glsl */ `
  void main() {
    vec3 view = normalize(cameraPosition - vW);
    N = normalize(vBall); V = uBack * view; S = uBack * uSun;
    cosLat = sqrt(max(1.0 - N.y * N.y, 1e-4));
    soft = smoothstep(0.10, 0.35, cosLat);
    East = vec3(N.z, 0.0, -N.x) / cosLat; North = cross(N, East);
    nv = clamp(dot(N, V), 0.0, 1.0); mu = dot(N, S);
    Along = S - N * mu; Along /= max(length(Along), 1e-4);
    vec3 col = surface() * uDress;
    vec3 o = (cameraPosition - uCentre) / uR, d = -view, left;
    vec2 t = ballAt(o, d, 1.0 + aH * AIR_TOP);
    vec3 air = airAlong(o, d, max(t.x, 0.0), length(vW - cameraPosition) / uR, uSun, ${steps}, left);
    gl_FragColor = vec4(arrive(col * left + air, vW - cameraPosition, uShow), 1.0);
  }
`;

const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
blank.needsUpdate = true;

// what is white under this sun, through this air
function lensFor(air, white) {
  return new THREE.Vector3(...[0, 1, 2].map((i) => white * Math.exp((air.aBlue.value.getComponent(i) + air.aMie.value * 1.1 + air.aOzone.value.getComponent(i)) * 1.2)));
}

export function createGlobe(stage, { radius, air, white = 2.3, dome = [0.16, 0.26, 0.46], surface, uniforms = {}, geometry }) {
  const { small, clock, grain } = stage;
  const breath = airUniforms(air);
  const shared = { uOne: ONE, uCentre: { value: new THREE.Vector3() }, uSun: { value: new THREE.Vector3(0, 0, -1) }, uR: { value: radius }, ...breath };
  const thin = { value: 1 };
  const u = {
    ...shared, ...heaven,
    uShow: { value: 1 }, uDress: { value: 0 }, uWake: { value: 1 }, uTime: clock,
    tA: { value: blank }, tB: { value: blank }, tCloud: { value: blank }, tGrain: { value: grain },
    uBack: { value: new THREE.Matrix3() }, uLens: { value: lensFor(breath, white) }, uDome: { value: new THREE.Vector3(...dome) },
    ...uniforms,
  };
  const material = new THREE.ShaderMaterial({ uniforms: u, defines: small ? { LITE: 1 } : {}, vertexShader: VERT, fragmentShader: HEAD + surface + FOOT(small ? 4 : 8) });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.renderOrder = 10; // behind everything there is, so it is painted after it
  // the axis stands still and the world turns on it
  const axis = new THREE.Group();
  axis.add(mesh);
  const halo = rim(radius, { ...shared, uShow: thin }, { steps: small ? 6 : 12, segments: small ? 96 : 160 });
  const group = new THREE.Group();
  group.add(axis, halo);

  const m3 = new THREE.Matrix3();
  let due = 0; // pictures still on their way
  let since = -1;
  return {
    group, axis, mesh, halo, u, thin,
    expect(n) {
      due += n;
    },
    arrived(n = 1) {
      due -= n;
    },
    update(time, sun, seen, scale = 1) {
      // it is night there until the day has been fetched
      if (due <= 0 && since < 0) since = time;
      u.uDress.value = since < 0 ? 0 : ramp(time - since, 0, 0.8);
      u.uShow.value = seen;
      // the far side of the air must not shine through a world that is half there
      thin.value = ramp(seen, 0.25, 1);
      u.uSun.value.copy(sun);
      u.uR.value = radius * scale;
      mesh.updateWorldMatrix(true, false);
      u.uCentre.value.setFromMatrixPosition(mesh.matrixWorld);
      u.uBack.value.copy(m3.setFromMatrix4(mesh.matrixWorld)).transpose().multiplyScalar(1 / scale);
    },
    dispose() {
      material.dispose();
      halo.geometry.dispose();
      halo.material.dispose();
    },
  };
}

// One picture may be worn by several worlds. list: name of the picture, whether
// it is in colour, and who wears it as what.
export async function dressWorlds(renderer, list, { small, breathe, over }) {
  const coming = list.map(([name, colour]) => pour(skyFile(`${name}${small ? "-s" : ""}`), { colour }));
  const kept = [];
  for (let i = 0; i < list.length && !over(); i++) {
    const wearers = list[i][2];
    const t = await coming[i](renderer, { anisotropy: small ? 4 : 8, breathe, over }).catch(() => null);
    if (t) {
      kept.push(t);
      for (const [globe, uniform] of wearers) globe.u[uniform].value = t;
    }
    // without its picture a world is still a dark ball with air round it
    for (const [globe] of wearers) globe.arrived();
  }
  return kept;
}
