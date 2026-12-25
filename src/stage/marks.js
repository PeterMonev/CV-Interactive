import * as THREE from "three";

// Everything that is written on the hull. A machine somebody built has a name,
// a registration, a flag, and small print telling whoever services it what is
// behind which panel. None of it is a picture stuck on afterwards: every mark is
// cut out of the hull's own triangles, so it bends where the hull bends, breaks
// where a panel ends, and lies under the same lacquer.
//
// The sheet it is all printed from is assets/models/marks.webp, a map of distances to
// the nearest edge of a letter, made by tools/bake/marks.js.
const SHEET = 1024;
const CELLS = {
  name: [0, 0, 1024, 140], full: [0, 140, 704, 104], logo: [704, 140, 320, 232], reg: [0, 244, 704, 128], pmv: [0, 372, 420, 160],
  one: [420, 372, 160, 160], two: [580, 372, 160, 160], jack: [740, 372, 160, 160], warn: [900, 372, 124, 124], pilot: [0, 532, 512, 96],
  danger: [512, 532, 512, 96], nostep: [0, 628, 256, 56], rescue: [256, 628, 256, 56], ui: [512, 628, 512, 56], api: [0, 684, 512, 56],
  logic: [512, 684, 512, 56], data: [0, 740, 512, 56], sofia: [0, 796, 512, 56], hatch: [512, 740, 320, 176], vent: [832, 740, 192, 176],
  bars: [0, 852, 512, 40], tank: [0, 892, 512, 84], flag: [512, 916, 192, 108], dot: [704, 916, 108, 108],
};

// what it is painted with: the colour that reads on this hull, the ship's second
// colour, a light grey for the bare carbon, a tube of light, three stripes, and a
// tube of light in the second colour
const INK = 0, SECOND = 1, PALE = 2, LIT = 3, FLAG = 4, NEON = 5;

const AFT = [0, 0, 1], FORE = [0, 0, -1], OUT = [1, 0, 0], UP = [0, 1, 0], DOWN = [0, -1, 0];
const UPPER = [0.5, 0.86, 0], CHEEK = [0.78, 0.62, 0];

// on: which part; at: about where, in ship units; out: which way it faces; along: which way it
// is read; size: across and up. Ones marked `both` are on the other side as well, the right way round.
export const MARKS = [
  // the belly goes past overhead with its owner's name on it
  { cell: "name", on: "bottom", at: [0, -0.45, -0.15], out: DOWN, along: AFT, size: [4.5, 0.62], ink: LIT },
  { cell: "reg", on: "right", at: [1.18, -0.16, 1.75], out: DOWN, along: AFT, size: [1.55, 0.30], ink: PALE, both: true },
  { cell: "bars", on: "right", at: [1.15, -0.08, 3.02], out: DOWN, along: OUT, size: [0.86, 0.075], ink: PALE, both: true },
  // the deck is read from behind and almost edge on, like a word on a road
  { cell: "logo", on: "left", at: [-1.17, 0.12, 1.35], out: UP, along: OUT, size: [0.74, 0.92], ink: INK },
  { cell: "pmv", on: "right", at: [1.19, 0.12, 1.35], out: UP, along: OUT, size: [0.88, 0.76], ink: INK },
  { cell: "nostep", on: "right", at: [1.18, 0.05, 2.72], out: UP, along: OUT, size: [0.46, 0.13], ink: INK, both: true },
  { cell: "bars", on: "right", at: [1.16, 0.02, 3.08], out: UP, along: OUT, size: [0.86, 0.075], ink: SECOND, both: true },
  { cell: "vent", on: "right", at: [0.93, 0.17, -0.02], out: [0.28, 0.96, 0], along: FORE, size: [0.40, 0.26], ink: INK, both: true },
  // fins: the sign from the top of the page, and where all this comes from
  { cell: "logo", on: "right", at: [1.90, 0.98, 2.44], out: [0.95, 0.31, 0], along: FORE, size: [0.50, 0.36], ink: NEON, both: true },
  { cell: "logo", on: "right", at: [1.83, 0.98, 2.44], out: [-0.96, -0.28, 0], along: AFT, size: [0.50, 0.36], ink: NEON, both: true },
  { cell: "flag", on: "right", at: [1.98, 0.69, 2.74], out: [0.95, 0.31, 0], along: FORE, size: [0.25, 0.14], ink: FLAG, both: true },
  { cell: "reg", on: "right", at: [1.98, 0.69, 2.28], out: [0.95, 0.31, 0], along: FORE, size: [0.55, 0.10], ink: PALE, both: true },
  { cell: "flag", on: "right", at: [1.90, 0.69, 2.74], out: [-0.96, -0.28, 0], along: AFT, size: [0.25, 0.14], ink: FLAG, both: true },
  // engines
  { cell: "full", on: "right", at: [2.52, 0.10, -0.12], out: [0.91, 0.42, 0], along: FORE, size: [1.24, 0.183], ink: INK, both: true },
  { cell: "danger", on: "right", at: [2.50, -0.02, -0.98], out: [0.98, 0.18, 0], along: FORE, size: [0.42, 0.079], ink: SECOND, both: true },
  { cell: "danger", on: "right", at: [1.82, -0.02, -0.98], out: [-0.98, 0.18, 0], along: AFT, size: [0.42, 0.079], ink: SECOND, both: true },
  { cell: "one", on: "left", at: [-2.16, 0.30, -0.62], out: UP, along: OUT, size: [0.26, 0.36], ink: INK },
  { cell: "two", on: "right", at: [2.16, 0.30, -0.62], out: UP, along: OUT, size: [0.26, 0.36], ink: INK },
  { cell: "sofia", on: "right", at: [2.49, 0.16, 1.62], out: [0.80, 0.60, 0], along: FORE, size: [0.86, 0.094], ink: INK, both: true },
  // who flies it
  { cell: "pilot", on: "nose", at: [0.32, 0.19, -3.32], out: CHEEK, along: FORE, size: [0.62, 0.116], ink: INK, both: true },
  { cell: "rescue", on: "nose", at: [0.38, 0.22, -2.72], out: CHEEK, along: FORE, size: [0.30, 0.066], ink: SECOND, both: true },
  // and what is behind which panel: the same four things the page takes it apart into
  { cell: "ui", on: "nose", at: [0.40, 0.10, -2.86], out: CHEEK, along: FORE, size: [0.54, 0.059], ink: INK, both: true },
  { cell: "hatch", on: "top", at: [0.47, 0.35, -1.62], out: UPPER, along: FORE, size: [0.60, 0.33], ink: INK, both: true },
  { cell: "api", on: "top", at: [0.52, 0.32, -1.62], out: UPPER, along: FORE, size: [0.48, 0.0525], ink: INK, both: true },
  { cell: "warn", on: "top", at: [0.41, 0.38, -1.62], out: UPPER, along: FORE, size: [0.11, 0.11], ink: SECOND, both: true },
  { cell: "hatch", on: "top", at: [0.47, 0.35, 0.05], out: UPPER, along: FORE, size: [0.60, 0.33], ink: INK, both: true },
  { cell: "logic", on: "top", at: [0.52, 0.32, 0.05], out: UPPER, along: FORE, size: [0.48, 0.0525], ink: INK, both: true },
  { cell: "warn", on: "top", at: [0.41, 0.38, 0.05], out: UPPER, along: FORE, size: [0.11, 0.11], ink: SECOND, both: true },
  { cell: "tank", on: "top", at: [0.46, 0.355, 1.02], out: UPPER, along: FORE, size: [0.58, 0.095], ink: INK, both: true },
  { cell: "jack", on: "top", at: [0.46, 0.355, 0.62], out: UPPER, along: FORE, size: [0.13, 0.13], ink: SECOND, both: true },
  { cell: "hatch", on: "top", at: [0.46, 0.33, 1.90], out: UPPER, along: FORE, size: [0.60, 0.33], ink: INK, both: true },
  { cell: "data", on: "top", at: [0.51, 0.30, 1.90], out: UPPER, along: FORE, size: [0.48, 0.0525], ink: INK, both: true },
  { cell: "warn", on: "top", at: [0.40, 0.36, 1.90], out: UPPER, along: FORE, size: [0.11, 0.11], ink: SECOND, both: true },
];

const SKIN = /^(hull|accent|dark)$/;
const N = 13; // numbers per corner: where on the part, normal, mask, where on the sheet, ink, facing

// Cut a convex piece along s = edge, keeping the side where sign * (s - edge) > 0.
function cut(from, n, k, edge, sign, to) {
  let m = 0;
  for (let i = 0; i < n; i++) {
    const a = i * N;
    const b = ((i + 1) % n) * N;
    const da = sign * (from[a + k] - edge);
    const db = sign * (from[b + k] - edge);
    if (da >= 0) {
      for (let j = 0; j < N; j++) to[m * N + j] = from[a + j];
      m++;
    }
    if (da >= 0 !== db >= 0) {
      const t = da / (da - db);
      for (let j = 0; j < N; j++) to[m * N + j] = from[a + j] + (from[b + j] - from[a + j]) * t;
      m++;
    }
  }
  return m;
}

const vec = (a) => new THREE.Vector3(...a);

// The triangles of a piece by how far along the ship they are, so that a mark
// has to look only at those round it.
const SLICE = 0.5;
function sliced(g) {
  const P = g.attributes.position.array;
  const I = g.index.array;
  const out = new Map();
  for (let i = 0; i < I.length; i += 3) {
    const k = Math.floor(P[I[i] * 3 + 2] / SLICE);
    const list = out.get(k);
    if (list) list.push(i);
    else out.set(k, [i]);
  }
  return out;
}

// nodes: the parts by name. Gives back one mesh for every part that has something on it.
export async function letter(nodes, material, breath) {
  const sides = [];
  for (const m of MARKS) {
    sides.push(m);
    if (m.both) {
      const other = { left: "right", right: "left" }[m.on] || m.on;
      const flip = ([x, y, z]) => [-x, y, z];
      const back = ([x, y, z]) => [x, -y, -z];
      sides.push({ ...m, on: other, at: flip(m.at), out: flip(m.out), along: back(m.along) });
    }
  }
  const made = [];
  const byPart = new Map();
  for (const m of sides) byPart.set(m.on, [...(byPart.get(m.on) || []), m]);
  for (const [name, marks] of byPart) {
    const node = nodes[name];
    if (!node) continue;
    const skins = node.children.filter((c) => c.isMesh && SKIN.test(c.name));
    await breath();
    const slices = skins.map((s) => sliced(s.geometry));
    const pos = [], nor = [], mask = [], at = [], uv = [], ink = [];
    for (const m of marks) {
      await breath();
      const out = vec(m.out).normalize();
      const along = vec(m.along).normalize();
      const up = out.clone().cross(along).normalize();
      const right = up.clone().cross(out);
      const c = vec(m.at).sub(node.position);
      const [w, h] = m.size;
      const reach = Math.hypot(w, h) * 0.5 + 1.2;
      const first = Math.floor((c.z - reach) / SLICE), last = Math.floor((c.z + reach) / SLICE);
      const cell = CELLS[m.cell];
      let A = new Float64Array(12 * N), B = new Float64Array(12 * N);
      for (const [s, skin] of skins.entries()) {
        const g = skin.geometry;
        const P = g.attributes.position.array;
        const Q = g.attributes.normal.array;
        const C = g.attributes.color;
        const I = g.index.array;
        const near = [];
        for (let k = first; k <= last; k++) if (slices[s].has(k)) near.push(...slices[s].get(k));
        for (const i of near) {
          const a = I[i] * 3, b = I[i + 1] * 3, d = I[i + 2] * 3;
          const mx = P[a] - c.x, my = P[a + 1] - c.y, mz = P[a + 2] - c.z;
          if (mx * mx + my * my + mz * mz > reach * reach) continue;
          if ((Q[a] + Q[b] + Q[d]) * out.x + (Q[a + 1] + Q[b + 1] + Q[d + 1]) * out.y + (Q[a + 2] + Q[b + 2] + Q[d + 2]) * out.z < 0.9) continue;
          let far = false;
          for (let k = 0; k < 3; k++) {
            const v = I[i + k], o = v * 3, n = k * N;
            const x = P[o] - c.x, y = P[o + 1] - c.y, z = P[o + 2] - c.z;
            A[n] = P[o]; A[n + 1] = P[o + 1]; A[n + 2] = P[o + 2];
            A[n + 3] = Q[o]; A[n + 4] = Q[o + 1]; A[n + 5] = Q[o + 2];
            A[n + 6] = C.getX(v); A[n + 7] = C.getY(v); A[n + 8] = C.getZ(v);
            A[n + 9] = (x * right.x + y * right.y + z * right.z) / w + 0.5;
            A[n + 10] = (x * up.x + y * up.y + z * up.z) / h + 0.5;
            if (Math.abs(x * out.x + y * out.y + z * out.z) > 0.32) far = true;
          }
          if (far) continue;
          let n = cut(A, 3, 9, 0, 1, B);
          if (n) n = cut(B, n, 9, 1, -1, A);
          if (n) n = cut(A, n, 10, 0, 1, B);
          if (n) n = cut(B, n, 10, 1, -1, A);
          for (let k = 1; k < n - 1; k++) {
            for (const v of [0, k, k + 1]) {
              const o = v * N;
              pos.push(A[o] + A[o + 3] * 0.0022, A[o + 1] + A[o + 4] * 0.0022, A[o + 2] + A[o + 5] * 0.0022);
              nor.push(A[o + 3], A[o + 4], A[o + 5]);
              mask.push(A[o + 6], A[o + 7], A[o + 8]);
              at.push(A[o] + node.position.x, A[o + 1] + node.position.y, A[o + 2] + node.position.z);
              uv.push((cell[0] + A[o + 9] * cell[2]) / SHEET, 1 - (cell[1] + (1 - A[o + 10]) * cell[3]) / SHEET);
              ink.push(m.ink);
            }
          }
        }
      }
    }
    if (!pos.length) continue;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(mask, 3));
    g.setAttribute("aAt", new THREE.Float32BufferAttribute(at, 3));
    g.setAttribute("aSheet", new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute("aInk", new THREE.Float32BufferAttribute(ink, 1));
    const mesh = new THREE.Mesh(g, material);
    mesh.name = "marks";
    mesh.renderOrder = 1;
    mesh.receiveShadow = skins.some((s) => s.receiveShadow);
    node.add(mesh);
    made.push(mesh);
  }
  return made;
}
