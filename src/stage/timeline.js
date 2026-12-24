import * as THREE from "three";
import { HOLD } from "./tracks.js";

// One number drives everything.
//
// Every element marked data-track gets an integer; while it fills the screen
// the clock runs through the first HOLD of its unit, and the last stretch is
// the hand-over, when it is leaving and the next one is arriving. The scenes
// never look at pixels, only at this, so the page can change height (a font
// loads, a language is switched, a card opens) and nothing in the world moves
// to the wrong place.

export function createTimeline() {
  let names = [];
  let marks = [];
  let height = -1;
  let view = 0;
  let count = -1;

  const state = { target: 0, t: 0, velocity: 0, scroll: 0 };

  function measure(force = false) {
    const doc = document.documentElement;
    const h = doc.scrollHeight;
    // On a phone the address bar slides away mid-scroll and the viewport grows
    // by eighty pixels. Measuring against that would nudge the whole world.
    const vh = state.coarse ? Math.max(view, window.innerHeight) : window.innerHeight;
    if (!force && h === height && vh === view && count === marks.length) return;
    height = h;
    view = vh;
    const y0 = window.scrollY || doc.scrollTop || 0;
    names = [];
    marks = [];
    document.querySelectorAll("[data-track]").forEach((el, i) => {
      const r = el.getBoundingClientRect();
      const top = i === 0 ? 0 : r.top + y0;
      // A pinned block holds for as long as it is taller than the screen; one
      // that is not still gets about half a screen before the next takes over.
      const end = top + Math.max(r.height - vh, Math.min(vh * 0.55, r.height * 0.6), 1);
      names.push(el.dataset.track);
      marks.push({ y: top, t: i }, { y: end, t: i + HOLD });
    });
    count = marks.length;
  }

  function read() {
    if (!marks.length) return 0;
    const doc = document.documentElement;
    const y = window.scrollY || doc.scrollTop || 0;
    state.scroll = y;
    if (y <= marks[0].y) return marks[0].t;
    for (let i = 1; i < marks.length; i++) {
      if (y <= marks[i].y) {
        const a = marks[i - 1];
        const b = marks[i];
        return a.t + ((y - a.y) / Math.max(1, b.y - a.y)) * (b.t - a.t);
      }
    }
    return marks[marks.length - 1].t;
  }

  // Critically damped, so the camera has mass: it leaves late, arrives soft,
  // and never overshoots the place the page has stopped at.
  function step(dt, omega = 7.5) {
    measure();
    state.target = read();
    const x = state.t - state.target;
    // a jump from the navigation is a cut, not a fifteen-screen flight
    if (Math.abs(x) > 2.4) {
      state.t = state.target - Math.sign(x) * -1.1;
    }
    const d = state.t - state.target;
    const e = Math.exp(-omega * dt);
    const v = state.velocity;
    const k = (v + omega * d) * dt;
    state.velocity = (v - omega * k) * e;
    state.t = state.target + (d + k) * e;
    if (Math.abs(state.velocity) < 1e-6 && Math.abs(state.t - state.target) < 1e-6) {
      state.t = state.target;
      state.velocity = 0;
    }
    return state.t;
  }

  return {
    state,
    measure,
    step,
    names: () => names,
    snap() {
      measure(true);
      state.target = read();
      state.t = state.target;
      state.velocity = 0;
    },
  };
}

// --- keyframes -------------------------------------------------------------

export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const ramp = (x, a, b) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
// up over a..b, held, down over c..d
export const gate = (x, a, b, c, d) => ramp(x, a, b) * (1 - ramp(x, c, d));

// Keys are [time, value | array]. Tangents are monotone, so a track that holds
// a value between two keys really holds it instead of wandering past.
export function track(keys) {
  const ts = keys.map((k) => k[0]);
  const vs = keys.map((k) => (Array.isArray(k[1]) ? k[1] : [k[1]]));
  const n = vs[0].length;
  const m = keys.length;
  const tan = vs.map(() => new Float64Array(n));
  for (let c = 0; c < n; c++) {
    const d = [];
    for (let i = 0; i < m - 1; i++) d.push((vs[i + 1][c] - vs[i][c]) / (ts[i + 1] - ts[i]));
    for (let i = 1; i < m - 1; i++) {
      if (d[i - 1] * d[i] > 0) {
        const h0 = ts[i] - ts[i - 1];
        const h1 = ts[i + 1] - ts[i];
        const w1 = 2 * h1 + h0;
        const w2 = h1 + 2 * h0;
        tan[i][c] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]);
      }
    }
  }
  const out = new Float64Array(n);
  return function sample(t) {
    if (t <= ts[0]) for (let c = 0; c < n; c++) out[c] = vs[0][c];
    else if (t >= ts[m - 1]) for (let c = 0; c < n; c++) out[c] = vs[m - 1][c];
    else {
      let i = 0;
      while (t > ts[i + 1]) i++;
      const h = ts[i + 1] - ts[i];
      const s = (t - ts[i]) / h;
      const s2 = s * s;
      const s3 = s2 * s;
      for (let c = 0; c < n; c++) {
        out[c] =
          (2 * s3 - 3 * s2 + 1) * vs[i][c] +
          (s3 - 2 * s2 + s) * h * tan[i][c] +
          (-2 * s3 + 3 * s2) * vs[i + 1][c] +
          (s3 - s2) * h * tan[i + 1][c];
      }
    }
    return n === 1 ? out[0] : out;
  };
}

export function colorTrack(keys) {
  const f = track(
    keys.map(([t, hex]) => {
      const c = new THREE.Color(hex);
      return [t, [c.r, c.g, c.b]];
    })
  );
  const out = new THREE.Color();
  return (t) => {
    const v = f(t);
    return out.setRGB(v[0], v[1], v[2]);
  };
}
