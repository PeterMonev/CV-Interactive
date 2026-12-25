// The shape that stands in for the pointer, and the one on the button that goes
// back up, are nothing but lines. Each used to ask the browser for a graphics
// context of its own, out of the sixteen there are for all its tabs. A few dozen
// lines can be turned by hand.

const LENS = 1 / Math.tan((25 * Math.PI) / 180);
const AWAY = 3;

// at: the corners, x, y, z one after another; to: which of them are joined
export function octahedron(r) {
  const at = [r, 0, 0, -r, 0, 0, 0, r, 0, 0, -r, 0, 0, 0, r, 0, 0, -r];
  const to = [];
  for (let a = 0; a < 6; a++) for (let b = a + 1; b < 6; b++) if (a >> 1 !== b >> 1) to.push(a, b);
  return { at, to };
}

export function torus(wide, thick, sides, parts) {
  const at = [];
  const to = [];
  for (let j = 0; j < sides; j++) {
    for (let i = 0; i < parts; i++) {
      const u = (i / parts) * Math.PI * 2;
      const v = (j / sides) * Math.PI * 2;
      const r = wide + thick * Math.cos(v);
      at.push(r * Math.cos(u), r * Math.sin(u), thick * Math.sin(v));
      to.push(j * parts + i, j * parts + ((i + 1) % parts), j * parts + i, ((j + 1) % sides) * parts + i);
    }
  }
  return { at, to };
}

// Seen from three units away, turned about the upright axis first.
export function wire(canvas, size, { at, to }) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = (canvas.width = canvas.height = Math.round(size * dpr));
  canvas.style.width = canvas.style.height = `${size}px`;
  const ctx = canvas.getContext("2d");
  const flat = new Float32Array((at.length / 3) * 2);
  return ({ x, y, scale = 1, rgb, alpha }) => {
    if (!ctx) return;
    const [sx, cx, sy, cy] = [Math.sin(x), Math.cos(x), Math.sin(y), Math.cos(y)];
    for (let i = 0; i < at.length / 3; i++) {
      const [a, b, c] = [at[i * 3] * scale, at[i * 3 + 1] * scale, at[i * 3 + 2] * scale];
      const near = c * cy - a * sy;
      const k = ((LENS * w) / 2) / (AWAY - (b * sx + near * cx));
      flat[i * 2] = w / 2 + (a * cy + c * sy) * k;
      flat[i * 2 + 1] = w / 2 - (b * cx - near * sx) * k;
    }
    ctx.clearRect(0, 0, w, w);
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = `rgb(${rgb.map(Math.round).join()})`;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i < to.length; i += 2) {
      ctx.moveTo(flat[to[i] * 2], flat[to[i] * 2 + 1]);
      ctx.lineTo(flat[to[i + 1] * 2], flat[to[i + 1] * 2 + 1]);
    }
    ctx.stroke();
  };
}
