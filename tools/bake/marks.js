// The sheet of lettering for the hull, kept as distances to the nearest edge
// instead of as a picture: a letter thirty pixels high stays razor sharp however
// close the camera comes. The letters are the site's own, so this one is drawn
// with the site open. The same squares are listed in src/stage/marks.js.
const G = "'Space Grotesk'";
const J = "'JetBrains Mono'";
const SIZE = 1024;
const FINE = 8; // drawn this many times larger, to measure in
const SPREAD = 8; // pixels from the edge to where it is all in or all out

// capitals set exactly between y and y + h, squeezed only if they would not fit
function words(c, s, x, y, w, h, font, weight, space = 0) {
  c.save();
  c.font = `${weight} 100px ${font}`;
  c.letterSpacing = `${space * 100}px`;
  const k = h / c.measureText("H").actualBoundingBoxAscent;
  const wide = (c.measureText(s).width - space * 100) * k;
  const squeeze = Math.min(1, w / wide);
  c.translate(x + (w - wide * squeeze) / 2, y + h);
  c.scale(k * squeeze, k);
  c.fillText(s, 0, 0);
  c.restore();
}
const line = (s, font = J, weight = 700, space = 0.05, dx = 12, dy = 16) => (c, w, h) => words(c, s, dx, dy, w - 2 * dx, h - 2 * dy, font, weight, space);
const shape = (c, points, how = "fill") => {
  c.beginPath();
  points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  if (how !== "line") c.closePath();
  c[how === "fill" ? "fill" : "stroke"]();
};
const disc = (c, x, y, r) => { c.beginPath(); c.arc(x, y, r, 0, 7); c.fill(); };

const CELLS = {
  name: [0, 0, 1024, 140, line("PETER MONEV", G, 700, 0.03, 14, 20)],
  full: [0, 140, 704, 104, line("FULL-STACK", G)],
  logo: [704, 140, 320, 232, (c) => { c.lineWidth = 34; shape(c, [[40, 46], [136, 116], [40, 186]], "line"); c.fillRect(160, 164, 130, 34); }],
  reg: [0, 244, 704, 128, line("LZ-PMV", G, 700, 0.06, 14, 18)],
  pmv: [0, 372, 420, 160, line("PMV", G, 700, 0.05, 14, 18)],
  one: [420, 372, 160, 160, line("01", G, 700, 0.02, 10, 22)],
  two: [580, 372, 160, 160, line("02", G, 700, 0.02, 10, 22)],
  jack: [740, 372, 160, 160, (c) => {
    c.lineWidth = 11;
    c.beginPath();
    c.arc(80, 80, 54, 0, 7);
    c.stroke();
    for (const from of [0, Math.PI]) { c.beginPath(); c.moveTo(80, 80); c.arc(80, 80, 38, from, from + Math.PI / 2); c.closePath(); c.fill(); }
  }],
  warn: [900, 372, 124, 124, (c) => { c.lineWidth = 11; c.lineJoin = "round"; shape(c, [[62, 20], [108, 102], [16, 102]], "stroke"); c.fillRect(57, 46, 10, 30); c.fillRect(57, 82, 10, 10); }],
  pilot: [0, 532, 512, 96, (c, w) => { words(c, "PETER MONEV", 12, 14, w - 24, 36, G, 700, 0.06); words(c, "FULL-STACK DEVELOPER", 12, 62, w - 24, 19, J, 700, 0.10); }],
  danger: [512, 532, 512, 96, (c, w) => {
    words(c, "DANGER", 120, 14, w - 240, 38, G, 700, 0.10);
    words(c, "JET INTAKE", 120, 64, w - 240, 18, J, 700, 0.12);
    for (const at of [0, w]) shape(c, [[14, 80], [58, 14], [102, 80]].map(([x, y]) => [Math.abs(at - x), y]));
  }],
  nostep: [0, 628, 256, 56, (c, w) => { words(c, "NO STEP", 34, 16, w - 68, 24, J, 700, 0.08); c.fillRect(10, 12, 8, 32); c.fillRect(w - 18, 12, 8, 32); }],
  rescue: [256, 628, 256, 56, (c) => { words(c, "RESCUE", 12, 16, 150, 24, J, 700, 0.06); shape(c, [[180, 22], [212, 22], [212, 10], [244, 28], [212, 46], [212, 34], [180, 34]]); }],
  ui: [512, 628, 512, 56, line("COCKPIT / INTERFACE")],
  api: [0, 684, 512, 56, line("SIGNAL BUS / API")],
  logic: [512, 684, 512, 56, line("REACTOR / LOGIC")],
  data: [0, 740, 512, 56, line("DATA CORE / SQL")],
  sofia: [0, 796, 512, 56, line("BUILT IN SOFIA, BULGARIA")],
  hatch: [512, 740, 320, 176, (c, w, h) => {
    c.lineWidth = 5;
    c.beginPath();
    c.roundRect(12, 12, w - 24, h - 24, 26);
    c.stroke();
    for (const [x, y] of [[36, 36], [w - 36, 36], [36, h - 36], [w - 36, h - 36], [w / 2, 30], [w / 2, h - 30]]) disc(c, x, y, 5);
  }],
  vent: [832, 740, 192, 176, (c, w) => { for (let i = 0; i < 6; i++) { c.beginPath(); c.roundRect(16, 14 + i * 26, w - 32, 13, 6); c.fill(); } }],
  bars: [0, 852, 512, 40, (c, w, h) => { c.beginPath(); c.rect(8, 8, w - 16, h - 16); c.clip(); for (let i = -2; i < 24; i++) shape(c, [[i * 30, h], [i * 30 + 15, h], [i * 30 + 49, 0], [i * 30 + 34, 0]]); }],
  tank: [0, 892, 512, 84, (c, w) => { words(c, "C#  PHP  JS  TS  SQL", 12, 12, w - 24, 28, J, 700, 0.05); words(c, "FUEL: ANY GRADE OF PROBLEM", 12, 54, w - 24, 18, J, 700, 0.05); }],
  flag: [512, 916, 192, 108, (c, w, h) => { c.beginPath(); c.roundRect(10, 10, w - 20, h - 20, 5); c.fill(); }],
  dot: [704, 916, 108, 108, (c, w, h) => disc(c, w / 2, h / 2, 36)],
};

// Exact distance, squared, to the nearest filled pixel: the lowest of many
// parabolas, first down every column and then along every row.
const FAR = 1e12;
function sweep(f, n, step, at, v, z, d) {
  let k = 0;
  v[0] = 0;
  z[0] = -FAR;
  z[1] = FAR;
  for (let q = 1; q < n; q++) {
    let s;
    do {
      const r = v[k];
      s = (f[at + q * step] + q * q - (f[at + r * step] + r * r)) / (2 * q - 2 * r);
    } while (s <= z[k] && --k > -1);
    v[++k] = q;
    z[k] = s;
    z[k + 1] = FAR;
  }
  k = 0;
  for (let q = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    d[q] = (q - v[k]) ** 2 + f[at + v[k] * step];
  }
  for (let q = 0; q < n; q++) f[at + q * step] = d[q];
}
function distance(px, w, h, inside) {
  const f = new Float64Array(w * h);
  for (let i = 0; i < f.length; i++) f[i] = px[i * 4 + 3] > 127 === inside ? 0 : FAR;
  const n = Math.max(w, h), v = new Int32Array(n), z = new Float64Array(n + 1), d = new Float64Array(n);
  for (let x = 0; x < w; x++) sweep(f, h, w, x, v, z, d);
  for (let y = 0; y < h; y++) sweep(f, w, 1, y * w, v, z, d);
  return f;
}

window.go = async () => {
  await Promise.all([`700 100px ${G}`, `700 100px ${J}`].map((f) => document.fonts.load(f, "PETER")));
  const out = new Uint8Array(SIZE * SIZE);
  for (const [x, y, w, h, draw] of Object.values(CELLS)) {
    const W = w * FINE, H = h * FINE;
    const c = new OffscreenCanvas(W, H).getContext("2d", { willReadFrequently: true });
    c.scale(FINE, FINE);
    c.fillStyle = c.strokeStyle = "#fff";
    draw(c, w, h);
    const { data } = c.getImageData(0, 0, W, H);
    const to = distance(data, W, H, true), from = distance(data, W, H, false);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const q = (j + 0.5) * FINE * W + (i + 0.5) * FINE;
      const e = (Math.sqrt(from[q]) - Math.sqrt(to[q])) / FINE / SPREAD;
      out[(SIZE - 1 - y - j) * SIZE + x + i] = Math.max(0, Math.min(255, Math.round((0.5 + e * 0.5) * 255)));
    }
  }
  return [B.parcel("marks", out, SIZE, SIZE, 1)];
};
