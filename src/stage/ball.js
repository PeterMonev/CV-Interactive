import { BufferAttribute, BufferGeometry, Sphere, Vector3 } from "three";

// The same ball as THREE.SphereGeometry, corner for corner. That one is written
// for one ball now and then: it goes through a list that grows by a number at a
// time, and a planet has twenty-five thousand corners.
export function ball(radius, around, down) {
  const n = (around + 1) * (down + 1);
  const at = new Float32Array(n * 3);
  const out = new Float32Array(n * 3);
  const uv = new Float32Array(n * 2);
  const index = new Uint32Array(around * (down - 1) * 6);
  const cos = new Float64Array(around + 1);
  const sin = new Float64Array(around + 1);
  for (let i = 0; i <= around; i++) {
    cos[i] = Math.cos((i / around) * Math.PI * 2);
    sin[i] = Math.sin((i / around) * Math.PI * 2);
  }
  let k = 0;
  let q = 0;
  for (let j = 0; j <= down; j++) {
    const ring = Math.sin((j / down) * Math.PI);
    const y = Math.cos((j / down) * Math.PI);
    const shift = j === 0 ? 0.5 / around : j === down ? -0.5 / around : 0;
    for (let i = 0; i <= around; i++, k++) {
      const x = -cos[i] * ring;
      const z = sin[i] * ring;
      at[k * 3] = x * radius;
      at[k * 3 + 1] = y * radius;
      at[k * 3 + 2] = z * radius;
      out[k * 3] = x;
      out[k * 3 + 1] = y;
      out[k * 3 + 2] = z;
      uv[k * 2] = i / around + shift;
      uv[k * 2 + 1] = 1 - j / down;
      if (j === down || i === around) continue;
      const b = k;
      const a = k + 1;
      const c = k + around + 1;
      const d = c + 1;
      if (j > 0) {
        index[q++] = a;
        index[q++] = b;
        index[q++] = d;
      }
      if (j < down - 1) {
        index[q++] = b;
        index[q++] = c;
        index[q++] = d;
      }
    }
  }
  const g = new BufferGeometry();
  g.setIndex(new BufferAttribute(index, 1));
  g.setAttribute("position", new BufferAttribute(at, 3));
  g.setAttribute("normal", new BufferAttribute(out, 3));
  g.setAttribute("uv", new BufferAttribute(uv, 2));
  g.boundingSphere = new Sphere(new Vector3(), radius);
  return g;
}
