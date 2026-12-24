import * as THREE from "three";
import { surface, glow } from "./surfaces.js";
import { NOISE3 } from "./planet.js";
import { ONE } from "./bake.js";
import { clamp, ramp } from "./timeline.js";

// Nose towards -Z, one unit is a hundred millimetres of a ship that does not
// exist. Node names come from tools/blender/ship.py.

const PLUME_VERT = /* glsl */ `
  varying vec3 vP; varying vec3 vN; varying vec3 vV;
  uniform float uLen, uTime;
  void main() {
    vec3 p = position;
    float k = p.z;
    p.xy *= 1.0 + 0.05 * sin(uTime * 37.0 + k * 9.0) * k;
    p.z *= uLen;
    vP = vec3(position.xy, k);
    vN = normalMatrix * vec3(normal.xy, 0.0);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vV = -mv.xyz;
    gl_Position = projectionMatrix * mv;
  }
`;
const PLUME_FRAG = /* glsl */ `
  varying vec3 vP; varying vec3 vN; varying vec3 vV;
  uniform float uTime, uThrust, uLen, uRadius;
  uniform vec3 uCore, uTail;
  uniform sampler2D tGrain;
  void main() {
    float f = abs(dot(normalize(vN), normalize(vV)));
    float k = vP.z;
    float n = texture2D(tGrain, vec2(atan(vP.y, vP.x) * 0.32, k * uLen * 0.10 - uTime * 1.4)).r;
    // a wide cool sheath with a thin hot jet down the middle of it
    float sheath = pow(f, mix(2.0, 3.4, k)) * exp(-k * 3.6) * smoothstep(1.0, 0.45, k) * (0.34 + n * 0.55);
    float jet = pow(f, mix(5.0, 20.0, smoothstep(0.0, 0.45, k))) * exp(-k * 2.4) * smoothstep(1.0, 0.35, k);
    // shock diamonds, spaced by the length the exhaust has to breathe in
    float dia = 0.5 + 0.5 * cos(k * uLen / uRadius * 1.9 - 0.4);
    jet *= 0.55 + 1.35 * dia * dia * exp(-k * 3.0);
    vec3 c = mix(uCore, uTail, smoothstep(0.04, 0.50, k));
    vec3 hot = mix(vec3(1.0), c, smoothstep(0.04, 0.42, k));
    gl_FragColor = vec4((c * sheath + hot * jet * 1.25) * uThrust, 1.0);
  }
`;

const FLARE_FRAG = /* glsl */ `
  varying vec2 vUv;
  uniform vec3 uColor;
  uniform float uGain;
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    float g = exp(-r * r * 11.0) + exp(-r * 6.0) * 0.35;
    g += exp(-abs(p.y) * 42.0) * exp(-abs(p.x) * 3.2) * 0.55;
    gl_FragColor = vec4(uColor * g * smoothstep(1.0, 0.6, r) * uGain, 1.0);
  }
`;

// The reactor: not a lamp but a ball of something that would rather not be one.
const PLASMA_VERT = /* glsl */ `
  varying vec3 vP; varying vec3 vN; varying vec3 vV;
  void main() {
    vP = normalize(position);
    vN = normalMatrix * vP;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vV = -mv.xyz;
    gl_Position = projectionMatrix * mv;
  }
`;
const PLASMA_FRAG = /* glsl */ `
  varying vec3 vP; varying vec3 vN; varying vec3 vV;
  uniform float uTime, uGain;
  ${NOISE3}
  void main() {
    float f = max(dot(normalize(vN), normalize(vV)), 0.0);
    float t = uTime;
    vec3 p = vP * 2.4;
    vec3 w = warp3(p, vec3(0.0, t * 0.35, 0.0), vec3(5.2, -t * 0.30, 1.3), vec3(1.7, 9.2, t * 0.42), 3) - 0.5;
    float r = ridge3(p * 1.15 + w * 2.6 + vec3(0.0, 0.0, t * 0.22), 5);
    float cell = fbm3(p * 2.1 + w * 3.4 - t * 0.28, 4);
    float arc = pow(smoothstep(0.62, 0.98, r), 2.0);
    vec3 c = mix(vec3(0.16, 0.0, 0.22), vec3(0.95, 0.02, 0.42), smoothstep(0.30, 0.66, cell));
    c = mix(c, vec3(1.0, 0.30, 0.66), smoothstep(0.56, 0.80, cell) * 0.8);
    c += vec3(1.0, 0.62, 0.86) * arc * 2.6;
    c += vec3(1.0, 0.75, 0.92) * pow(f, 7.0) * 0.55;
    c += vec3(0.62, 0.12, 1.0) * pow(1.0 - f, 2.6) * 1.7;
    gl_FragColor = vec4(c * uGain, 1.0);
  }
`;

// Quantised attributes carry their scale on the node. Bake it back in, so that
// noise projected in object space is in ship units on every part.
export function settle(mesh) {
  const g = mesh.geometry;
  for (const name of ["position", "normal"]) {
    const a = g.getAttribute(name);
    const out = new Float32Array(a.count * 3);
    for (let i = 0; i < a.count; i++) {
      out[i * 3] = a.getX(i);
      out[i * 3 + 1] = a.getY(i);
      out[i * 3 + 2] = a.getZ(i);
    }
    g.setAttribute(name, new THREE.BufferAttribute(out, 3));
  }
  mesh.updateMatrix();
  g.applyMatrix4(mesh.matrix);
  mesh.position.set(0, 0, 0);
  mesh.quaternion.identity();
  mesh.scale.set(1, 1, 1);
  mesh.updateMatrix();
}

export function createShip(gltf, grain, time, { small }) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const M = {
    hull: surface(grain, { color: 0xb9c2da, roughness: 0.38, clearcoat: small ? 0 : 0.5, clearcoatRoughness: 0.16, wear: 0.75, grime: 0.55, occlusion: 0.62, detail: 1.5 }),
    dark: surface(grain, { color: 0x232a42, roughness: 0.44, metalness: 0.6, wear: 0.9, grime: 0.5, detail: 2.1 }),
    accent: surface(grain, { color: 0xff1487, roughness: 0.34, clearcoat: small ? 0 : 0.7, wear: 0.7, grime: 0.5, occlusion: 0.6, detail: 1.5 }),
    metal: surface(grain, { color: 0xb4bcd4, roughness: 0.30, metalness: 1, wear: 0.2, grime: 0.4 }),
    black: surface(grain, { color: 0x0a0c15, roughness: 0.55, metalness: 0.4, wear: 0.3, grime: 0.3 }),
    glass: surface(grain, { color: 0x060a16, roughness: 0.05, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.02, iridescence: 1, wear: 0, grime: 0, env: 1.5 }),
    decal: surface(grain, { color: 0x0c0f1c, roughness: 0.6, wear: 0, grime: 0 }),
    glowA: glow(0x00d9ff, 3.2, { pulse: 1, time }),
    glowB: glow(0xff2fb4, 3.4, { pulse: 0.3, time }),
    glowC: glow(0x4dffcf, 2.6, { pulse: 0.8, time }),
    engine: glow(0x9beaff, 6, { time }),
    reactor: new THREE.ShaderMaterial({
      vertexShader: PLASMA_VERT, fragmentShader: PLASMA_FRAG,
      uniforms: { uOne: ONE, uTime: time, uGain: { value: 1 } },
    }),
  };

  // light from inside, for when there is an inside
  const ember = new THREE.PointLight(0xff3aa8, 0, 0, 1.7);
  body.add(ember);

  const nodes = {};
  gltf.scene.updateMatrixWorld(true);
  const source = gltf.scene.getObjectByName("ship") || gltf.scene;
  for (const child of [...source.children]) {
    nodes[child.name] = child;
    child.userData.rest = child.position.clone();
    body.add(child);
    const meshes = [];
    child.traverse((o) => o.isMesh && meshes.push(o));
    for (const mesh of meshes) {
      settle(mesh);
      const slot = mesh.material.name;
      mesh.material = M[slot] || M.dark;
      const lit = /glow|engine|reactor|glass/.test(slot);
      mesh.castShadow = !lit && !small;
      mesh.receiveShadow = !lit && !small;
    }
  }

  // --- exhaust ---
  const plumeGeo = new THREE.CylinderGeometry(1, 1, 1, 28, 14, true);
  plumeGeo.rotateX(Math.PI / 2);
  plumeGeo.translate(0, 0, 0.5);
  {
    const p = plumeGeo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const k = p.getZ(i);
      const r = (0.92 + 0.34 * Math.sin(Math.min(1, k * 3.2) * Math.PI * 0.5)) * (1 - 0.72 * Math.pow(k, 1.6));
      p.setX(i, p.getX(i) * r);
      p.setY(i, p.getY(i) * r);
    }
  }
  const flareGeo = new THREE.PlaneGeometry(1, 1);
  const jets = [
    { node: "tail", at: [0, 0, 1.42], r: 0.31, len: 5.6 },
    { node: "left", at: [-2.72, -0.38, 3.08], r: 0.235, len: 4.6 },
    { node: "right", at: [2.72, -0.38, 3.08], r: 0.235, len: 4.6 },
  ].map((j) => {
    const mat = new THREE.ShaderMaterial({
      vertexShader: PLUME_VERT,
      fragmentShader: PLUME_FRAG,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: time, uThrust: { value: 1 }, uLen: { value: 1 }, uRadius: { value: j.r }, tGrain: { value: grain },
        uCore: { value: new THREE.Color(0x35d6ff) }, uTail: { value: new THREE.Color(0xff2fc0) },
      },
    });
    const mesh = new THREE.Mesh(plumeGeo, mat);
    mesh.position.set(...j.at);
    mesh.scale.set(j.r, j.r, 1);
    mesh.renderOrder = 70;
    const flare = new THREE.Mesh(
      flareGeo,
      new THREE.ShaderMaterial({
        vertexShader: /* glsl */ `
          varying vec2 vUv; uniform float uSize;
          void main() {
            vUv = uv;
            vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
            // only the side that looks into the nozzle sees the glare
            vec3 back = normalize(normalMatrix * vec3(0.0, 0.0, 1.0));
            float s = smoothstep(-0.15, 0.75, dot(back, normalize(-mv.xyz)));
            mv.xy += position.xy * uSize * s;
            mv.z += 0.35 * s;
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: FLARE_FRAG,
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        uniforms: { uColor: { value: new THREE.Color(0x6fdcff) }, uGain: { value: 1 }, uSize: { value: j.r * 11 } },
      })
    );
    flare.position.set(...j.at);
    flare.renderOrder = 71;
    const parent = nodes[j.node] || body;
    parent.add(mesh, flare);
    return { ...j, mesh, flare, u: mat.uniforms };
  });

  const e = { nose: [0, 0, -1], tail: [0, 0, 1], top: [0, 1, 0], bottom: [0, -1, 0], left: [-1, 0, 0], right: [1, 0, 0], bus: [0, 0, -1], data: [0, 0, 1] };
  const reach = { nose: 2.5, tail: 2.5, top: 2.1, bottom: 1.9, left: 2.5, right: 2.5, bus: 0.95, data: 0.95 };
  const delay = { nose: 0, tail: 0.04, left: 0.1, right: 0.1, top: 0.16, bottom: 0.2, bus: 0.4, data: 0.44 };

  let thrust = 0.3;
  return {
    root,
    body,
    nodes,
    materials: M,
    jets,
    // 0 closed, 1 fully apart; clear moves the wings out of the way of whoever
    // is looking at the middle
    open(k, clear = 0) {
      for (const name in e) {
        const n = nodes[name];
        if (!n) continue;
        const d = delay[name];
        const t = ramp(k, d * 0.55, 0.55 + d);
        const r = n.userData.rest;
        const side = reach[name] + (e[name][0] ? clear * 6.5 : 0);
        n.position.set(r.x + e[name][0] * side * t, r.y + e[name][1] * reach[name] * t, r.z + e[name][2] * reach[name] * t);
      }
      const turn = ramp(k, 0.3, 1);
      if (nodes.left) nodes.left.rotation.z = turn * 0.16;
      if (nodes.right) nodes.right.rotation.z = -turn * 0.16;
      if (nodes.top) nodes.top.rotation.x = turn * 0.1;
      if (nodes.bottom) nodes.bottom.rotation.x = -turn * 0.08;
    },
    // which layer is being talked about: the others step back into the dark
    focus(weights, k) {
      M.reactor.uniforms.uGain.value = 0.9 + weights.core * 0.9;
      M.glowC.uniforms.uGain.value = 1.8 + weights.data * 2.0;
      ember.intensity = k * (7 + weights.core * 9 - weights.data * 3);
    },
    update(dt, t, want) {
      thrust += (want - thrust) * Math.min(1, dt * (want > thrust ? 5 : 2.4));
      const flick = 0.92 + 0.08 * Math.sin(t * 41) * Math.sin(t * 17.3);
      for (const j of jets) {
        j.u.uLen.value = j.len * (0.16 + thrust * 0.95) * flick;
        j.u.uThrust.value = clamp(0.25 + thrust * 2.6, 0, 7) * flick;
        j.flare.material.uniforms.uGain.value = (0.10 + thrust * 1.15) * flick;
        j.mesh.visible = thrust > 0.01;
      }
      M.engine.uniforms.uGain.value = 1.2 + thrust * 13;
      if (nodes.core) nodes.core.rotation.z = t * 0.22;
      if (nodes.bus) nodes.bus.rotation.z = -t * 0.14;
      if (nodes.data) nodes.data.rotation.z = t * 0.18;
      if (nodes.gima) nodes.gima.rotation.set(t * 0.9, 0, t * 0.31);
      if (nodes.gimb) nodes.gimb.rotation.set(1.1 - t * 0.55, t * 0.27, 0.5);
      if (nodes.gimc) nodes.gimc.rotation.set(0.4, t * 0.62, 1.3 + t * 0.2);
      return thrust;
    },
    dispose() {
      root.traverse((o) => {
        if (o.isMesh) {
          o.geometry.dispose();
          o.material.dispose();
        }
      });
    },
  };
}
