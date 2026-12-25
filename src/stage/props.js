import * as THREE from "three";
import { surface, glow, extend } from "./surfaces.js";
import { rooms, town, pane } from "./town.js";
import { settle } from "./ship.js";
import { sleep } from "./driver.js";
import { onStageCopy } from "./copy.js";

// The models from tools/blender, dressed. Each prop gets its own paint because
// the grain has to be scaled to the size of the thing: a scratch on a satellite
// and a scratch on a space station are not the same number of pixels.

const turned = (n) => Array.from({ length: n }, (_, k) => new THREE.Matrix4().makeRotationZ((k * 2 * Math.PI) / n));
const along = (n, step) => Array.from({ length: n }, (_, k) => new THREE.Matrix4().makeTranslation(0, 0, k * step));
const over = [new THREE.Matrix4(), new THREE.Matrix4().makeRotationX(Math.PI)];
const each = (a, b) => a.flatMap((m) => b.map((q) => m.clone().multiply(q)));

// What hides the rest is painted first, so that nothing is worked out for a pixel
// that is going to be painted over: seen from inside, the way through hides the
// hub, and the hub hides the wheel. The ship is before all of them, at 0.
const FIRST = { tunnel: 3, hub: 4, wheel: 5 };
const LAST = { rooms: 0.1, dark: 0.2, ceramic: 0.2, black: 0.4, town: 0.4 };

// What goes round is sent as one slice, and put together again here.
const WHOLE = { gate: turned(6), spin: turned(6), wheel: turned(6), glass: turned(6), hub: each(over, turned(4)), tunnel: each(along(4, -6), turned(2)), frame: turned(2) };

// Every copy gets other numbers for its panels, or one would see the same patch
// six times; a number of exactly a half is meant to stay.
async function whole(g, list, breath) {
  const { position, normal, color } = g.attributes;
  const from = g.index.array;
  const n = position.count;
  const at = new Float32Array(n * 3 * list.length);
  const to = new Float32Array(n * 3 * list.length);
  const mask = new Uint8Array(n * 4 * list.length);
  const index = new Uint32Array(from.length * list.length);
  for (let k = 0; k < list.length; k++) {
    await breath();
    const e = list[k].elements;
    for (let i = 0; i < n; i++) {
      const o = (k * n + i) * 3;
      const x = position.array[i * 3], y = position.array[i * 3 + 1], z = position.array[i * 3 + 2];
      const u = normal.array[i * 3], v = normal.array[i * 3 + 1], w = normal.array[i * 3 + 2];
      at[o] = e[0] * x + e[4] * y + e[8] * z + e[12];
      at[o + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
      at[o + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
      to[o] = e[0] * u + e[4] * v + e[8] * w;
      to[o + 1] = e[1] * u + e[5] * v + e[9] * w;
      to[o + 2] = e[2] * u + e[6] * v + e[10] * w;
      const c = (k * n + i) * 4;
      const dice = Math.round(color.getY(i) * 255);
      mask[c] = Math.round(color.getX(i) * 255);
      mask[c + 1] = dice === 127 || dice === 128 ? dice : (dice + k * 97) % 256;
      mask[c + 2] = Math.round(color.getZ(i) * 255);
      mask[c + 3] = 255;
    }
    for (let i = 0; i < from.length; i++) index[k * from.length + i] = from[i] + k * n;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.BufferAttribute(at, 3));
  out.setAttribute("normal", new THREE.BufferAttribute(to, 3));
  out.setAttribute("color", new THREE.BufferAttribute(mask, 4, true));
  out.setIndex(new THREE.BufferAttribute(index, 1));
  g.dispose();
  return out;
}

// Lines of light run round all of these, and what is next to such a line is lit
// by it. A ring this large is a straight line to anything near it, which makes
// the sum a short one. rings: how far from the middle, how far along the axis,
// how strong, and which of the three colours. period: the rings come again and
// again along the axis.
const MOST = 6;
function spill(m, rings, colours, period = 0) {
  const at = Array.from({ length: MOST }, (_, i) => new THREE.Vector4(...(rings[i] || [0, 0, 0, 0])));
  return extend(m, "spill", {
    uniforms: { uRings: { value: at }, uTints: { value: colours.map((c) => new THREE.Color(c)) }, uRingCount: { value: rings.length }, uPeriod: { value: period } },
    declare: `uniform vec4 uRings[${MOST}]; uniform vec3 uTints[3]; uniform int uRingCount; uniform float uPeriod;`,
    light: /* glsl */ `
      {
        float far = max(length(vLocal.xy), 1e-4);
        vec3 ln = normalize(vLocalN), sum = vec3(0.0);
        vec2 at = vec2(far, uPeriod > 0.0 ? mod(vLocal.z + 0.5 * uPeriod, uPeriod) - 0.5 * uPeriod : vLocal.z), nn = vec2(dot(ln.xy, vLocal.xy / far), ln.z);
        for (int i = 0; i < uRingCount; i++) {
          vec2 d = uRings[i].xy - at;
          float q = dot(d, d);
          sum += uTints[int(uRings[i].w)] * uRings[i].z * max(dot(nn, d), 0.0) / ((q + 0.012) * (1.0 + q * 0.12));
        }
        totalEmissiveRadiance += sum * (0.05 + diffuseColor.rgb) * mAO;
      }
    `,
  });
}

// The frame of a project is lit by the picture in it and by the lamp over it.
function beside(m, colour, on) {
  return extend(m, "beside", {
    uniforms: { uPage: { value: new THREE.Color(colour) }, uOn: on },
    declare: "uniform vec3 uPage; uniform float uOn;",
    light: /* glsl */ `
      {
        vec3 ln = normalize(vLocalN);
        vec3 a = vec3(clamp(vLocal.xy, vec2(-7.3, -3.8), vec2(7.3, 3.8)) - vLocal.xy, -vLocal.z);
        vec3 b = vec3(clamp(vLocal.x, -2.7, 2.7), 5.36, 1.02) - vLocal;
        float page = max(dot(ln, normalize(a)), 0.0) / (0.45 + dot(a, a) * 0.55), lamp = max(dot(ln, normalize(b)), 0.0) / (0.06 + dot(b, b));
        totalEmissiveRadiance += (mix(uPage, vec3(0.9), 0.35) * page + vec3(0.86, 0.94, 1.0) * lamp * 1.1) * uOn * (0.06 + diffuseColor.rgb) * mAO;
      }
    `,
  });
}

// breath: whom to ask for time, as in pace.js
export async function dress(gltf, grain, time, { breath }) {
  gltf.scene.updateMatrixWorld(true);
  const source = gltf.scene.getObjectByName("world") || gltf.scene;
  const parts = {};
  for (const child of [...source.children]) {
    const g = new THREE.Group();
    const meshes = [];
    child.traverse((o) => o.isMesh && meshes.push(o));
    for (const m of meshes) {
      await breath();
      settle(m);
      if (WHOLE[child.name]) m.geometry = await whole(m.geometry, WHOLE[child.name], breath);
      m.userData.slot = m.material.name;
      g.add(m);
    }
    parts[child.name] = g;
  }

  const LIGHTS = [0x00d9ff, 0xff2fb4, 0x4dffcf];
  const station = { as: "station", scale: 0.10, fog: 0.0011, coat: 0.8, white: 0xd9deee };
  const gate = {
    scale: 0.30, detail: 0.42, round: 10, fog: 0.0026, coat: 0.8, white: 0xd9deee, turns: 3,
    rings: [[9.37, 1.06, 0.16, 1], [9.37, -1.06, 0.16, 1], [10.72, 0, 0.10, 0], [8.58, 0.5, 0.14, 0], [8.58, -0.5, 0.14, 0]],
  };
  const recipes = {
    gate,
    spin: { ...gate, turns: 2 },
    wheel: { ...station, detail: 0.32, round: 46, turns: 6, rings: [[43.97, 5.34, 0.30, 0], [43.97, -5.34, 0.30, 0], [47.16, 5.44, 0.34, 1], [47.16, -5.44, 0.34, 1], [50.30, 0, 0.30, 0]] },
    glass: station,
    hub: { ...station, scale: 0.16, detail: 0.5, round: 13, turns: 2, rings: [[8.19, 14.1, 0.40, 0], [8.19, -14.1, 0.40, 0], [15.05, 1.55, 0.26, 0], [15.05, -1.55, 0.26, 0], [7.16, 12.46, 0.4, 1], [7.16, -12.46, 0.4, 1]], tubes: [[8.19, 13.89, 0.07, 0.09], [14.865, 1.55, 0.065, 0.05], [7.16, 12.415, 0.075, 0.05], [6.965, 12.285, 0.03, 0.05]] },
    tunnel: { ...station, scale: 0.22, detail: 0.8, round: 7.2, turns: -1, period: 6, rings: [[7.10, 0.46, 0.55, 1], [7.10, 3.46, 0.55, 0], [7.10, -2.54, 0.55, 0], [7.10, -5.54, 0.55, 1]], tubes: [[7.16, 0.4, 0.075, 0.05], [6.965, 0.27, 0.03, 0.05]], every: 3 },
    frame: { scale: 0.5, fog: 0.0040, coat: 0.8, white: 0xd9deee, on: { value: 1 } },
    hang: { as: "frame", scale: 0.5, fog: 0.0040, coat: 0.8, on: { value: 1 } },
  };
  const shows = {};
  const bin = [];
  // Paint is mixed when something asks for it: not every prop has every slot.
  function set(name, { as = name, scale = 0.4, detail = 0, round = 0, fog = 0, glowGain = 1, pulse = 0.5, coat = 0, white = 0xaeb8d2, lights = LIGHTS, rings = null, period = 0, turns = 0, tubes = null, every, on = null }, show = (shows[as] ||= { value: 1 })) {
    const o = { scale, detail, round, fog, occlusion: 0.9, show };
    const lit = (m) => (rings ? spill(m, rings, lights, period) : on ? beside(m, lights[0], on) : m);
    const shop = {
      hull: () => lit(surface(grain, { ...o, color: white, roughness: 0.42, wear: 0.4, grime: 0.55, clearcoat: coat, clearcoatRoughness: 0.08 })),
      dark: () => lit(surface(grain, { ...o, color: 0x1d2338, roughness: 0.46, metalness: 0.6, wear: 0.8, grime: 0.5 })),
      accent: () => lit(surface(grain, { ...o, color: 0xf01080, roughness: 0.36, wear: 0.4, grime: 0.5, clearcoat: coat, clearcoatRoughness: 0.08 })),
      metal: () => lit(surface(grain, { ...o, color: 0xaab3cc, roughness: 0.32, metalness: 1, wear: 0.2, grime: 0.5, detail: 0 })),
      ceramic: () => lit(surface(grain, { ...o, color: 0x0b0e1c, roughness: 0.20, metalness: 0.2, wear: 0, grime: 0.3, detail: 0, clearcoat: 1, clearcoatRoughness: 0.04 })),
      // metal that has been hot: it keeps the colours
      heat: () => lit(surface(grain, { ...o, color: 0xe0c4dc, roughness: 0.22, metalness: 1, wear: 0, grime: 0.4, detail: 0, iridescence: 1 })),
      black: () => lit(surface(grain, { ...o, color: 0x090b14, roughness: 0.55, metalness: 0.4, wear: 0.2, grime: 0.3, detail: 0 })),
      screen: () => surface(grain, { ...o, color: 0x04060d, roughness: 0.12, metalness: 0.2, wear: 0, grime: 0, detail: 0 }),
      rooms: () => rooms(grain, { ...o, time }),
      town: () => town(grain, { ...o, time }),
      glass: () => pane({ time, show }),
      glowA: () => glow(lights[0], 3.0 * glowGain, { pulse, time, show, turns, tubes, every }),
      glowB: () => glow(lights[1], 3.2 * glowGain, { pulse: pulse * 0.4, time, show, turns, tubes, every }),
      glowC: () => glow(lights[2], 2.6 * glowGain, { pulse, time, show, turns }),
      window: () => glow(0xcfeaff, 1.7 * glowGain, { time, show }),
    };
    const made = {};
    return {
      show,
      paint(slot) {
        if (!made[slot]) bin.push((made[slot] = (shop[slot] || shop.dark)()));
        return made[slot];
      },
    };
  }
  for (const name in recipes) {
    if (!parts[name]) continue;
    const { paint } = set(name, recipes[name]);
    parts[name].children.forEach((m) => {
      m.material = paint(m.userData.slot);
      m.renderOrder = m.userData.slot === "glass" ? 60 : FIRST[name] ? FIRST[name] + (LAST[m.userData.slot] || 0) : 0;
    });
  }

  const pieces = (kind) =>
    Object.keys(parts)
      .filter((n) => n.startsWith(kind))
      .sort()
      .map((n) => parts[n].children[0].geometry);

  return {
    parts,
    rocks: pieces("rock"),
    ice: pieces("ice"),
    chips: pieces("chip"),
    // how much of a thing has come out of the sky, 0 to 1
    show(name, k) {
      shows[name].value = k;
    },
    // alone: this copy has paint of its own, and arrives and leaves by itself, on
    // g.userData.show
    clone(name, alone = false) {
      const g = new THREE.Group();
      const own = alone ? set(name, { ...recipes[name], ...alone }, { value: 1 }) : null;
      if (own) g.userData.show = own.show;
      parts[name].children.forEach((m) => {
        const copy = new THREE.Mesh(m.geometry, own ? own.paint(m.userData.slot) : m.material);
        copy.renderOrder = m.renderOrder;
        g.add(copy);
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

// the size at which it goes into that much room, and no larger than size
export function fit(ctx, text, max, size, weight, family) {
  ctx.font = `${weight} ${size}px ${family}`;
  const wide = ctx.measureText(text).width;
  if (wide <= max) return size;
  const s = Math.max(10, Math.floor((size * max) / wide));
  ctx.font = `${weight} ${s}px ${family}`;
  return s;
}

// A canvas does not wait for a typeface, it takes another one. These are the two
// of the page, with the letters that are going to be needed.
const faces = (text) => document.fonts && Promise.allSettled([`600 20px ${DISPLAY}`, `500 20px ${MONO}`].map((f) => document.fonts.load(f, text)));

// Every sign out there is a picture somebody has to paint. jobs: given the words,
// a list of what there is to paint; it is done one at a time, and all over again
// when the words change.
export function lettering(breath, jobs) {
  let round = 0;
  let first = null;
  const off = onStageCopy((copy) => {
    const mine = ++round;
    const all = (async () => {
      await Promise.race([faces(JSON.stringify(copy)), sleep(3000)]);
      for (const paint of jobs(copy)) {
        await breath();
        if (mine !== round) return;
        paint();
      }
    })();
    first ||= all;
  });
  return {
    done: first,
    off() {
      round++;
      off();
    },
  };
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
