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

// there: whether there is anything to see yet at a moment of the trip
export function createTimeline({ there = () => true } = {}) {
  let names = [];
  let ys = [];
  let ts = [];
  let slope = [];
  let stale = true;

  const state = {
    target: 0,
    t: 0,
    velocity: 0,
    scroll: 0,
    // 0 to 1: how far into a leap we are. At 1 nothing of the scene can be
    // seen, and that is when the place changes.
    leap: 0,
    way: 1,
    away: false,
  };

  // The page tells us when it has changed; asking it every frame would make the
  // browser work out the whole layout every frame.
  const watch = new ResizeObserver(() => (stale = true));
  watch.observe(document.body);
  // The height the pinned passages are made of. On a phone that is the small
  // one, and it stays the same while the address bar comes and goes.
  const ruler = document.createElement("div");
  ruler.style.cssText = "position:fixed;top:0;left:-9px;width:1px;height:100svh;visibility:hidden;pointer-events:none";
  document.body.appendChild(ruler);

  function measure(force = false) {
    if (!stale && !force) return;
    stale = false;
    const vh = ruler.offsetHeight || window.innerHeight;
    const y0 = window.scrollY;
    names = [];
    ys = [];
    ts = [];
    document.querySelectorAll("[data-track]").forEach((el, i) => {
      const r = el.getBoundingClientRect();
      const top = i === 0 ? 0 : r.top + y0;
      // A pinned block holds for as long as it is taller than the screen; one
      // that is not still gets about half a screen before the next takes over.
      const end = top + Math.max(r.height - vh, Math.min(vh * 0.55, r.height * 0.6), 1);
      names.push(el.dataset.track);
      ys.push(top, end);
      ts.push(i, i + HOLD);
    });
    // A block and the way to the next one take very different amounts of
    // scrolling. Joined with straight lines the ship would change speed with a
    // jolt at every joint, under a finger that has not changed its own.
    const n = ys.length;
    const d = [];
    for (let i = 0; i < n - 1; i++) d.push((ts[i + 1] - ts[i]) / Math.max(1, ys[i + 1] - ys[i]));
    slope = ys.map((_, i) => {
      if (i === 0 || i === n - 1) return d[i === 0 ? 0 : n - 2] || 0;
      const h0 = ys[i] - ys[i - 1];
      const h1 = ys[i + 1] - ys[i];
      return (3 * (h0 + h1)) / ((2 * h1 + h0) / d[i - 1] + (h1 + 2 * h0) / d[i]);
    });
  }

  // from a place on the page to a moment of the trip
  function timeAt(y) {
    const n = ys.length;
    if (!n) return 0;
    if (y <= ys[0]) return ts[0];
    if (y >= ys[n - 1]) return ts[n - 1];
    let i = 0;
    while (y > ys[i + 1]) i++;
    const h = ys[i + 1] - ys[i];
    const s = (y - ys[i]) / h;
    const s2 = s * s;
    const s3 = s2 * s;
    return (
      (2 * s3 - 3 * s2 + 1) * ts[i] + (s3 - 2 * s2 + s) * h * slope[i] +
      (-2 * s3 + 3 * s2) * ts[i + 1] + (s3 - s2) * h * slope[i + 1]
    );
  }

  // and back again
  function scrollAt(t) {
    measure();
    let a = ys[0] || 0;
    let b = ys[ys.length - 1] || 0;
    for (let i = 0; i < 40 && b - a > 0.25; i++) {
      const m = (a + b) / 2;
      if (timeAt(m) < t) a = m;
      else b = m;
    }
    return (a + b) / 2;
  }

  function read() {
    state.scroll = window.scrollY;
    return timeAt(state.scroll);
  }

  // Critically damped, so the camera has mass: it leaves soft, arrives soft,
  // and never overshoots the place the page has stopped at.
  function follow(dt, omega) {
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
  }

  // Half the page in one go (a click in the menu, the End key, the scroll bar
  // pulled down) is not a flight, it is a leap: out of here, and in over there.
  // Everything between the two would only be a flicker.
  let going = null;
  function depart(then = null) {
    if (going) {
      if (then) going.then = then;
      return;
    }
    going = { then, dir: 0, waited: 0 };
    state.away = true;
  }

  function step(dt, omega) {
    measure();
    const was = state.target;
    state.target = read();
    const rate = Math.abs(state.target - was) / dt;
    if (!going && Math.abs(state.target - state.t) > 1.35) depart();
    if (going) {
      const g = going;
      state.leap = Math.min(1, state.leap + dt / 0.34);
      // A click takes the ship forward wherever the place is on the page; a hand
      // on the scroll bar takes it the way the hand goes.
      g.dir = state.way = g.dir || (g.then ? 1 : Math.sign(state.target - state.t) || 1);
      if (state.leap < 1) {
        // the ship keeps moving until the light has closed over it
        state.velocity += (g.dir * 0.5 - state.velocity) * Math.min(1, dt * 14);
        state.t += state.velocity * dt;
        return state.t;
      }
      if (g.then) {
        g.then();
        g.then = null;
        return state.t;
      }
      // Whoever is still pulling the scroll bar has not arrived yet. And right
      // after the opening the place may still be on its way itself.
      g.waited += dt;
      if (rate > 2 && g.waited < 1.5) return state.t;
      if (g.waited < 3 && !there(state.target)) return state.t;
      going = null;
      state.away = false;
      state.t = Math.max(0, state.target - g.dir * 0.16);
      state.velocity = g.dir * 0.4;
      return state.t;
    }
    state.leap = Math.max(0, state.leap - dt / 0.75);
    follow(dt, omega);
    return state.t;
  }

  return {
    state,
    measure,
    step,
    depart,
    timeAt(y) {
      measure();
      return timeAt(y);
    },
    scrollAt,
    names: () => names,
    snap() {
      measure(true);
      state.target = read();
      state.t = state.target;
      state.velocity = 0;
    },
    dispose() {
      watch.disconnect();
      ruler.remove();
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
