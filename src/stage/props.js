import * as THREE from "three";
import { surface, glow } from "./surfaces.js";
import { settle } from "./ship.js";

// The models from tools/blender/world.py, dressed. Each prop gets its own paint
// because the grain has to be scaled to the size of the thing: a scratch on a
// satellite and a scratch on a space station are not the same number of pixels.

export function dress(gltf, grain, time, { small }) {
  gltf.scene.updateMatrixWorld(true);
  const source = gltf.scene.getObjectByName("world") || gltf.scene;
  const parts = {};
  for (const child of [...source.children]) {
    const g = new THREE.Group();
    const meshes = [];
    child.traverse((o) => o.isMesh && meshes.push(o));
    for (const m of meshes) {
      settle(m);
      g.add(m);
    }
    parts[child.name] = g;
  }

  const recipes = {
    gate: { scale: 0.30, detail: 0.8, fog: 0.0026, glowGain: 1.15 },
    station: { scale: 0.10, detail: 0.32, fog: 0.0011 },
    sat: { scale: 0.6, detail: 1.8, fog: 0.0042 },
    frame: { scale: 0.4, detail: 1.2, fog: 0.0040 },
  };
  const sets = {};
  const bin = [];
  const keep = (m) => {
    bin.push(m);
    return m;
  };
  function set(name, { scale, detail, fog, glowGain = 1, pulse = 0.5 }) {
    const show = { value: 1 };
    const o = { scale, detail, fog, occlusion: 0.9, show };
    const paint = {
      hull: keep(surface(grain, { ...o, color: 0xaeb8d2, roughness: 0.42, wear: 0.6, grime: 0.6 })),
      dark: keep(surface(grain, { ...o, color: 0x1d2338, roughness: 0.46, metalness: 0.6, wear: 0.8, grime: 0.5 })),
      accent: keep(surface(grain, { ...o, color: 0xf01080, roughness: 0.36, wear: 0.6, grime: 0.6 })),
      metal: keep(surface(grain, { ...o, color: 0xaab3cc, roughness: 0.32, metalness: 1, wear: 0.2, grime: 0.5, detail: 0 })),
      black: keep(surface(grain, { ...o, color: 0x090b14, roughness: 0.55, metalness: 0.4, wear: 0.2, grime: 0.3, detail: 0 })),
      solar: keep(surface(grain, { ...o, color: 0x0a1c66, roughness: 0.18, metalness: 0.75, wear: 0, grime: 0.3, detail: detail * 1.4, env: 1.6 })),
      screen: keep(surface(grain, { ...o, color: 0x04060d, roughness: 0.12, metalness: 0.2, wear: 0, grime: 0, detail: 0 })),
      glowA: keep(glow(0x00d9ff, 3.0 * glowGain, { pulse, time, show })),
      glowB: keep(glow(0xff2fb4, 3.2 * glowGain, { pulse: pulse * 0.4, time, show })),
      glowC: keep(glow(0x4dffcf, 2.6 * glowGain, { pulse, time, show })),
      window: keep(glow(0xcfeaff, 1.7 * glowGain, { time, show })),
    };
    return { paint, show };
  }
  for (const name in recipes) sets[name] = set(name, recipes[name]);

  const uses = { gate: "gate", spin: "gate", wheel: "station", tunnel: "station", sat: "sat", wing: "sat", frame: "frame" };
  for (const name in uses) {
    const p = parts[name];
    if (!p) continue;
    const { paint } = sets[uses[name]];
    p.children.forEach((m) => {
      m.userData.slot = m.material.name;
      m.material = paint[m.material.name] || paint.dark;
    });
  }

  const rocks = Object.keys(parts)
    .filter((n) => n.startsWith("rock"))
    .sort()
    .map((n) => parts[n].children[0].geometry);

  return {
    parts,
    rocks,
    // how much of a thing has come out of the sky, 0 to 1
    show(name, k) {
      sets[name].show.value = k;
    },
    // alone: this copy arrives and leaves by itself, on g.userData.show
    clone(name, alone = false) {
      const g = new THREE.Group();
      const own = alone ? set(uses[name], recipes[uses[name]]) : null;
      if (own) g.userData.show = own.show;
      parts[name].children.forEach((m) => {
        g.add(new THREE.Mesh(m.geometry, own ? own.paint[m.userData.slot] || own.paint.dark : m.material));
      });
      return g;
    },
    dispose() {
      Object.values(parts).forEach((p) => p.children.forEach((m) => m.geometry.dispose()));
      bin.forEach((m) => m.dispose());
    },
  };
}

// --- lettering -------------------------------------------------------------

export const MONO = "'JetBrains Mono', ui-monospace, monospace";
export const DISPLAY = "'Space Grotesk', system-ui, sans-serif";

// A sign drawn on a canvas. draw(ctx, w, h) is called again whenever the words
// change, so switching the language does not rebuild anything.
export function sign(w, h, draw) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  const paint = () => {
    ctx.clearRect(0, 0, w, h);
    draw(ctx, w, h);
    texture.needsUpdate = true;
  };
  paint();
  return { texture, paint, canvas };
}

export function fit(ctx, text, max, size, weight, family) {
  let s = size;
  do {
    ctx.font = `${weight} ${s}px ${family}`;
    if (ctx.measureText(text).width <= max) break;
    s -= 1;
  } while (s > 10);
  return s;
}

export function wrap(ctx, text, max) {
  const out = [];
  let line = "";
  for (const word of text.split(" ")) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > max) {
      out.push(line);
      line = word;
    } else line = next;
  }
  if (line) out.push(line);
  return out;
}

// The small stuff. Nobody will ever look at one of these twice, so they are
// made here instead of being sent down the wire.
export function pebbles() {
  return [0, 1, 2].map((k) => {
    const g = new THREE.IcosahedronGeometry(1, 2);
    const p = g.attributes.position;
    const col = new Float32Array(p.count * 3);
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const n = Math.sin(v.x * 3.1 + k * 2) * Math.cos(v.y * 2.7 - k) + Math.sin(v.z * 4.3 + v.x * 2 + k);
      v.multiplyScalar(0.80 + 0.16 * n);
      v.y *= 0.8;
      p.setXYZ(i, v.x, v.y, v.z);
      col.set([0.8 + 0.1 * n, 0.5, 0.2], i * 3);
    }
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    g.deleteAttribute("uv");
    g.computeVertexNormals();
    return g;
  });
}

// Rocks scattered once and drawn as one call per shape; each one turns on its
// own axis in the vertex shader.
export function scatter(geometries, material, count, place) {
  const group = new THREE.Group();
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();
  const lists = geometries.map(() => []);
  for (let i = 0; i < count; i++) {
    const r = place(i, p);
    if (!r) continue;
    e.set(Math.random() * 6.28, Math.random() * 6.28, Math.random() * 6.28);
    q.setFromEuler(e);
    s.setScalar(r);
    m4.compose(p, q, s);
    lists[i % geometries.length].push(m4.clone());
  }
  lists.forEach((list, k) => {
    if (!list.length) return;
    const g = geometries[k].clone();
    const spin = new Float32Array(list.length * 4);
    for (let i = 0; i < list.length; i++) {
      p.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
      const size = new THREE.Vector3().setFromMatrixColumn(list[i], 0).length();
      spin.set([p.x, p.y, p.z, (0.04 + Math.random() * 0.20) / Math.max(0.6, Math.sqrt(size))], i * 4);
    }
    g.setAttribute("aSpin", new THREE.InstancedBufferAttribute(spin, 4));
    const mesh = new THREE.InstancedMesh(g, material, list.length);
    list.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.frustumCulled = false;
    group.add(mesh);
  });
  group.userData.dispose = () => group.children.forEach((m) => m.geometry.dispose());
  return group;
}
