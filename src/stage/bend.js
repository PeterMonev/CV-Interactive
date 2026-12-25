import * as THREE from "three";

// What a black hole does to light, worked out once.
//
// A ray that goes past a hole stays in one plane, and what becomes of it there
// depends on a single number: how far from the middle it would have passed had
// there been nothing in the way. So everything that can happen fits in one
// small picture. Across it goes that distance; up, how far round the hole the
// ray has come; and in it is one over its distance from the middle. The scene
// then looks a ray up where it used to follow it for a hundred steps.
//
// Lengths are in units of the hole's own radius.

export const EDGE = 1.5 * Math.sqrt(3); // closer than this, light falls in
export const REACH = 7.4; // how far round is kept: once, and a good half more
export const WIDEST = 24;
const K = 400;
const OUTER = Math.log(1 + K * (WIDEST - EDGE));
const INNER = Math.log(1 + K * EDGE);

// Halves, twice over: a second one holds what the first had to round off, and
// the two add up to a smooth line again.
function halves(n) {
  if (typeof Float16Array === "function") {
    const a = new Float16Array(n);
    return { put: (i, v) => ((a[i] = v), a[i]), bits: new Uint16Array(a.buffer) };
  }
  const bits = new Uint16Array(n);
  return { put: (i, v) => ((bits[i] = THREE.DataUtils.toHalfFloat(v)), THREE.DataUtils.fromHalfFloat(bits[i])), bits };
}

export async function bend(breath, size = 512) {
  const { put, bits } = halves(size * size * 4);
  const h = REACH / size;
  for (let i = 0; i < size; i++) {
    if (i % 8 === 0) await breath();
    const x = ((i + 0.5) / size) * 2 - 1;
    const b = x > 0 ? EDGE + (Math.exp(x * OUTER) - 1) / K : EDGE - (Math.exp(-x * INNER) - 1) / K;
    let u = 0;
    let v = 1 / b;
    let total = x > 0 ? 0 : 14;
    const step = (d) => {
      const k1 = -u + 1.5 * u * u;
      const u2 = u + v * d * 0.5;
      const v2 = v + k1 * d * 0.5;
      const k2 = -u2 + 1.5 * u2 * u2;
      const u3 = u + v2 * d * 0.5;
      const v3 = v + k2 * d * 0.5;
      const k3 = -u3 + 1.5 * u3 * u3;
      const u4 = u + v3 * d;
      const v4 = v + k3 * d;
      const k4 = -u4 + 1.5 * u4 * u4;
      u += ((v + 2 * v2 + 2 * v3 + v4) * d) / 6;
      v += ((k1 + 2 * k2 + 2 * k3 + k4) * d) / 6;
    };
    const column = [];
    let at = h / 2;
    step(at);
    // on past the top of the picture for the few that go round and round
    for (let j = 0; at < 16; j++) {
      if (j < size) column.push(u);
      if (u > 1.3 || u < -0.2) break;
      const [was, slope] = [u, v];
      step(h);
      if (!total && u <= 0) total = at + was / -slope;
      at += h;
    }
    const last = column[column.length - 1];
    for (let j = 0; j < size; j++) {
      const o = (j * size + i) * 4;
      const value = j < column.length ? column[j] : last;
      put(o + 1, value - put(o, value));
      put(o + 3, (total || 14) - put(o + 2, total || 14));
    }
  }
  const t = new THREE.DataTexture(bits, size, size, THREE.RGBAFormat, THREE.HalfFloatType);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

export const BEND = /* glsl */ `
  uniform sampler2D tBend;
  const float EDGE = ${EDGE.toFixed(8)}, WIDEST = ${WIDEST.toFixed(1)};
  // where in the picture a ray is that passes at b
  float bendAt(float b) {
    float e = b - EDGE, half_ = 0.5 / float(textureSize(tBend, 0).x);
    return e > 0.0 ? 0.5 + max(0.5 * log(1.0 + ${K}.0 * min(e, WIDEST - EDGE)) / ${OUTER.toFixed(6)}, half_) : 0.5 - max(0.5 * log(1.0 - ${K}.0 * e) / ${INNER.toFixed(6)}, half_);
  }
  // one over the distance from the middle, once it has come this far round
  float bendTo(float x, float round_) { vec2 v = textureLod(tBend, vec2(x, round_ / ${REACH.toFixed(1)}), 0.0).rg; return v.r + v.g; }
  // how far round it goes altogether
  float bendAll(float x, float b) {
    if (b > WIDEST) return 3.14159265 + 2.0 / b + 2.945243 / (b * b);
    vec2 v = textureLod(tBend, vec2(x, 0.5), 0.0).ba;
    return v.r + v.g;
  }
`;
