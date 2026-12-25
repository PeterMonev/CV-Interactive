import * as THREE from "three";
import { surface, glow } from "./surfaces.js";
import { lacquer, canopy, lamps, resprays } from "./paint.js";
import { NOISE3 } from "./planet.js";
import { ONE } from "./bake.js";
import { clamp, ramp } from "./timeline.js";
import { letter } from "./marks.js";
import { platters } from "./platters.js";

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
    // the light itself, what the lens makes of it, and the streak
    float g = exp(-r * r * 120.0) * 1.3 + 0.035 / (r * r * 9.0 + 0.09);
    g += exp(-abs(p.y) * 90.0) * exp(-abs(p.x) * 3.4) * 0.40;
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

// the numbers behind an attribute: where they are, how far apart, and what one is worth
const FULL = { Int8Array: 127, Uint8Array: 255, Int16Array: 32767, Uint16Array: 65535 };
function raw(a) {
  const array = a.isInterleavedBufferAttribute ? a.data.array : a.array;
  const [from, step] = a.isInterleavedBufferAttribute ? [a.offset, a.data.stride] : [0, a.itemSize];
  return [array, from, step, a.normalized ? 1 / FULL[array.constructor.name] : 1];
}

// Quantised attributes carry their scale on the node. Bake it back in, so that
// noise projected in object space is in ship units on every part.
export function settle(mesh) {
  const g = mesh.geometry;
  mesh.updateMatrix();
  const e = mesh.matrix.elements;
  const n = g.getAttribute("position").count;
  const at = new Float32Array(n * 3);
  {
    const [a, from, step, k] = raw(g.getAttribute("position"));
    for (let i = 0, j = from, o = 0; i < n; i++, j += step, o += 3) {
      const x = a[j] * k, y = a[j + 1] * k, z = a[j + 2] * k;
      at[o] = e[0] * x + e[4] * y + e[8] * z + e[12];
      at[o + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
      at[o + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
    }
  }
  const to = new Float32Array(n * 3);
  {
    // what is polished comes with finer normals, folded flat by tools/pack.mjs
    const fold = g.getAttribute("_fold");
    const [a, from, step, k] = raw(fold || g.getAttribute("normal"));
    const m = new THREE.Matrix3().getNormalMatrix(mesh.matrix).elements;
    for (let i = 0, j = from, o = 0; i < n; i++, j += step, o += 3) {
      let x, y, z;
      if (fold) {
        x = a[j] / 2047;
        y = a[j + 1] / 2047;
        z = 1 - Math.abs(x) - Math.abs(y);
        if (z < 0) {
          const was = x;
          x = (1 - Math.abs(y)) * (was < 0 ? -1 : 1);
          y = (1 - Math.abs(was)) * (y < 0 ? -1 : 1);
        }
      } else {
        x = a[j] * k;
        y = a[j + 1] * k;
        z = a[j + 2] * k;
      }
      const u = m[0] * x + m[3] * y + m[6] * z, v = m[1] * x + m[4] * y + m[7] * z, w = m[2] * x + m[5] * y + m[8] * z;
      const s = 1 / (Math.sqrt(u * u + v * v + w * w) || 1);
      to[o] = u * s;
      to[o + 1] = v * s;
      to[o + 2] = w * s;
    }
    if (fold) g.deleteAttribute("_fold");
  }
  g.setAttribute("position", new THREE.BufferAttribute(at, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(to, 3));
  g.boundingBox = g.boundingSphere = null;
  mesh.position.set(0, 0, 0);
  mesh.quaternion.identity();
  mesh.scale.set(1, 1, 1);
  mesh.updateMatrix();
}

// Only the right half of the ship is ever downloaded. This is its reflection.
function reflected(g) {
  const out = new THREE.BufferGeometry();
  for (const name in g.attributes) {
    const a = g.attributes[name];
    const n = a.itemSize;
    const v = new a.array.constructor(a.count * n);
    for (let i = 0; i < a.count; i++) {
      for (let k = 0; k < n; k++) v[i * n + k] = a.array[i * n + k];
      if (name !== "color") v[i * n] = -v[i * n];
    }
    out.setAttribute(name, new THREE.BufferAttribute(v, n, a.normalized));
  }
  const from = g.index.array;
  const to = new Uint32Array(from.length);
  for (let i = 0; i < from.length; i += 3) {
    to[i] = from[i];
    to[i + 1] = from[i + 2];
    to[i + 2] = from[i + 1];
  }
  out.setIndex(new THREE.BufferAttribute(to, 1));
  return out;
}

function joined(a, b) {
  const out = new THREE.BufferGeometry();
  for (const name in a.attributes) {
    const p = a.attributes[name];
    const q = b.attributes[name];
    const v = new p.array.constructor(p.array.length + q.array.length);
    v.set(p.array);
    v.set(q.array, p.array.length);
    out.setAttribute(name, new THREE.BufferAttribute(v, p.itemSize, p.normalized));
  }
  const n = a.attributes.position.count;
  const i = a.index.array;
  const j = b.index.array;
  const idx = new Uint32Array(i.length + j.length);
  idx.set(i);
  for (let k = 0; k < j.length; k++) idx[i.length + k] = j[k] + n;
  out.setIndex(new THREE.BufferAttribute(idx, 1));
  return out;
}

const HALVES = /^(nose|tail|top|bottom|frame)$/;
const INSIDE = ["frame", "bus", "core", "data", "gima", "gimb", "gimc"];

// breath: whom to ask for time, as in pace.js
export async function createShip(gltf, grain, time, { small, marks, breath }) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const wave = { value: 0 };
  const M = {
    hull: lacquer(grain, { wave, peel: 0.5 }),
    accent: lacquer(grain, { wave, peel: 0.5 }),
    dark: lacquer(grain, { color: 0x1b1e29, roughness: 0.42, metalness: 0.55, coat: 1, weave: 64, peel: 0.6 }),
    shell: lacquer(grain, { color: 0x596072, roughness: 0.42, metalness: 0.9, coat: 0.2, coatRoughness: 0.3, ribs: 7, peel: 0 }),
    metal: lacquer(grain, { color: 0xc8b8b4, roughness: 0.24, metalness: 1, coat: 0.35, coatRoughness: 0.12, peel: 1.6 }),
    heat: lacquer(grain, { color: 0xffffff, roughness: 0.30, metalness: 1, coat: 0.25, coatRoughness: 0.15, heat: true, peel: 2 }),
    black: surface(grain, { color: 0x07080d, roughness: 0.6, metalness: 0.3, wear: 0, grime: 0.3 }),
    seat: surface(grain, { color: 0xe9d9cf, roughness: 0.62, wear: 0, grime: 0.35, scale: 2.2, bump: 0.02 }),
    glass: canopy(),
    nav: lamps(time),
    ember: glow(0xff1f72, 0.75, { pulse: 0.15, time }),
    glowA: glow(0x00d9ff, 3.2, { pulse: 1, time }),
    glowB: glow(0xff2fb4, 3.4, { pulse: 0.3, time }),
    glowC: glow(0x4dffcf, 2.6, { pulse: 0.8, time }),
    engine: glow(0x9beaff, 6, { time }),
    reactor: new THREE.ShaderMaterial({
      vertexShader: PLASMA_VERT, fragmentShader: PLASMA_FRAG,
      uniforms: { uOne: ONE, uTime: time, uGain: { value: 1 } },
    }),
  };

  if (marks) M.ink = lacquer(grain, { wave, marks, roughness: 0.42, metalness: 0 });
  const paint = resprays({ hull: M.hull, accent: M.accent, ...(marks ? { ink: M.ink } : {}) }, wave, [M.ember, M.glowB].map((m) => m.uniforms.uColor.value));
  paint.set("pearl");

  const nodes = {};
  gltf.scene.updateMatrixWorld(true);
  const source = gltf.scene.getObjectByName("ship") || gltf.scene;
  const hang = (node, geometry, slot) => {
    const mesh = new THREE.Mesh(geometry, M[slot] || M.dark);
    mesh.name = slot;
    const lit = /glow|engine|reactor|glass|nav|ember/.test(slot);
    mesh.castShadow = !lit && !small;
    mesh.receiveShadow = !lit && !small;
    if (slot === "glass") mesh.renderOrder = 2;
    node.add(mesh);
  };
  for (const child of [...source.children]) {
    const { name } = child;
    const node = new THREE.Group();
    node.name = name;
    node.position.copy(child.position);
    node.userData.rest = child.position.clone();
    nodes[name] = node;
    body.add(node);
    const meshes = [];
    child.traverse((o) => o.isMesh && meshes.push(o));
    let twin = null;
    if (name === "right") {
      twin = nodes.left = new THREE.Group();
      twin.name = "left";
      twin.position.set(-node.position.x, node.position.y, node.position.z);
      twin.userData.rest = twin.position.clone();
      body.add(twin);
    }
    for (const mesh of meshes) {
      await breath();
      settle(mesh);
      const g = mesh.geometry;
      const slot = mesh.material.name;
      // where every point is on the whole ship, wherever its part has gone
      const p = g.attributes.position;
      const at = new Float32Array(p.array);
      const o = node.position;
      for (let i = 0; i < at.length; i += 3) {
        at[i] += o.x;
        at[i + 1] += o.y;
        at[i + 2] += o.z;
      }
      g.setAttribute("aAt", new THREE.BufferAttribute(at, 3));
      if (HALVES.test(name)) hang(node, joined(g, reflected(g)), slot);
      else hang(node, g, slot);
      if (twin) hang(twin, reflected(g), slot);
    }
  }

  if (marks) await letter(nodes, M.ink, breath);
  await breath();

  // six discs a quarter of a unit apart, and a face on both sides of each
  if (nodes.data) {
    const at = Array.from({ length: 6 }, (_, k) => 1.18 + k * 0.252 - nodes.data.userData.rest.z);
    nodes.data.add(platters(at.flatMap((z) => [[z - 0.0015, -1], [z + 0.1915, 1]]), { time, gain: M.glowC.uniforms.uGain }));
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
    { node: "tail", at: [0, 0, 1.36], r: 0.25, len: 6.0, mouth: 0.50 },
    { node: "left", at: [-1.44, -0.075, 3.60], r: 0.225, len: 5.0, mouth: 0.42 },
    { node: "right", at: [1.44, -0.075, 3.60], r: 0.225, len: 5.0, mouth: 0.42 },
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
        uniforms: { uColor: { value: new THREE.Color(0x6fdcff) }, uGain: { value: 1 }, uSize: { value: j.r * 13 } },
      })
    );
    flare.position.set(j.at[0], j.at[1], j.at[2] + j.mouth);
    flare.renderOrder = 71;
    const parent = nodes[j.node] || body;
    parent.add(mesh, flare);
    return { ...j, mesh, flare, u: mat.uniforms };
  });

  // how much further a part goes when it is another part's turn
  const step = { nose: 8, bus: 7, core: 6.5, gima: 6.5, gimb: 6.5, gimc: 6.5 };
  const e = { nose: [0, 0, -1], tail: [0, 0, 1], top: [0, 1, 0], bottom: [0, -1, 0], left: [-1, 0, 0], right: [1, 0, 0], bus: [0, 0, -1], data: [0, 0, 1], core: [0, 0, -1], gima: [0, 0, -1], gimb: [0, 0, -1], gimc: [0, 0, -1] };
  const reach = { nose: 2.5, tail: 2.5, top: 2.1, bottom: 1.9, left: 2.5, right: 2.5, bus: 0.95, data: 0.95, core: 0, gima: 0, gimb: 0, gimc: 0 };
  const delay = { nose: 0, tail: 0.04, left: 0.1, right: 0.1, top: 0.16, bottom: 0.2, bus: 0.4, data: 0.44, core: 0, gima: 0, gimb: 0, gimc: 0 };

  let thrust = 0.3;
  return {
    root,
    body,
    nodes,
    materials: M,
    paint,
    jets,
    // 0 closed, 1 fully apart; clear moves the shell out of the way of whoever
    // is looking at the middle, aside sends on what has been looked at: it would
    // only be in front of the next words
    open(k, clear = 0, aside = {}) {
      for (const name in e) {
        const n = nodes[name];
        if (!n) continue;
        const d = delay[name];
        const t = ramp(k, d * 0.55, 0.55 + d);
        const r = n.userData.rest;
        const side = reach[name] + (e[name][2] ? 0 : clear * 6.5);
        n.position.set(r.x + e[name][0] * side * t, r.y + e[name][1] * side * t, r.z + e[name][2] * (reach[name] * t + (aside[name] || 0) * (step[name] || 0)));
      }
      for (const name of INSIDE) if (nodes[name]) nodes[name].visible = k > 0;
      const turn = ramp(k, 0.3, 1);
      if (nodes.left) nodes.left.rotation.z = turn * 0.16;
      if (nodes.right) nodes.right.rotation.z = -turn * 0.16;
      if (nodes.top) nodes.top.rotation.x = turn * 0.1;
      if (nodes.bottom) nodes.bottom.rotation.x = -turn * 0.08;
    },
    // which layer is being talked about: the others step back into the dark.
    // Gives back how much light there is inside, for when there is an inside.
    focus(weights, k) {
      M.reactor.uniforms.uGain.value = 0.9 + weights.core * 0.9;
      M.glowC.uniforms.uGain.value = 1.8 + weights.data * 2.0;
      return k * (7 + weights.core * 9 - weights.data * 3);
    },
    update(dt, t, want) {
      paint.update(dt);
      thrust += (want - thrust) * Math.min(1, dt * (want > thrust ? 5 : 2.4));
      const flick = 0.92 + 0.08 * Math.sin(t * 41) * Math.sin(t * 17.3);
      for (const j of jets) {
        j.u.uLen.value = j.len * (0.16 + thrust * 0.95) * flick;
        j.u.uThrust.value = clamp(0.25 + thrust * 2.6, 0, 7) * flick;
        j.flare.material.uniforms.uGain.value = (0.06 + thrust * 0.62) * flick;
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
