import { isStill } from "../stage/mode.js";
import { getStageApi } from "../stage/copy.js";

// The wheel of a mouse moves a page in jumps. Here it only moves the place the
// page is heading for, and the page goes there the way the ship does. Whatever
// follows the scroll is moved in the same frame, before anything is drawn, so
// nothing on the page trembles against anything else.
//
// Fingers and the keyboard are left to the browser: it does those well.

const followers = new Set();
let at = 0; // where the page is, between pixels
let to = 0; // where it is going
let speed = 0;
let stiff = 12;
let gliding = false;
let put = 0; // what the browser made of the last place we asked for
let seen = -1;
let stamp = -1;
let last = 0;
let raf = 0;

const foot = () => document.documentElement.scrollHeight - window.innerHeight;
const held = () => document.body.style.overflow === "hidden";

function wake() {
  if (!raf) raf = requestAnimationFrame(tick);
}
function tick(now) {
  raf = 0;
  step(now);
}

// Called once a frame by whoever gets there first: the scene, when there is
// one, or the loop above.
export function step(now) {
  if (now === stamp) return;
  const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
  stamp = last = now;
  if (gliding) {
    if (Math.abs(window.scrollY - put) > 2) gliding = false; // somebody else has hold of the page
    else {
      const d = at - to;
      const e = Math.exp(-stiff * dt);
      const k = (speed + stiff * d) * dt;
      speed = (speed - stiff * k) * e;
      at = to + (d + k) * e;
      if (Math.abs(at - to) < 0.4 && Math.abs(speed) < 10) {
        at = to;
        gliding = false;
      }
      window.scrollTo(0, at);
      put = window.scrollY;
    }
  }
  const y = window.scrollY;
  if (y !== seen) {
    seen = y;
    followers.forEach((fn) => fn(y));
  }
  if (gliding) wake();
}

// fn runs in every frame the page has moved in
export function onGlide(fn) {
  followers.add(fn);
  listen();
  return () => followers.delete(fn);
}

export function stopGlide() {
  gliding = false;
  speed = 0;
}

function glideTo(y, stiffness) {
  if (!gliding) {
    at = put = window.scrollY;
    speed = 0;
  }
  to = Math.min(foot(), Math.max(0, y));
  stiff = stiffness;
  gliding = true;
  wake();
}

// Something under the pointer that scrolls by itself, and still can.
let asked = null;
let answer = false;
let when = 0;
function inside(node, dy) {
  const now = performance.now();
  if (node === asked && now - when < 300) return answer;
  asked = node;
  when = now;
  answer = false;
  for (let n = node; n && n !== document.body && n.nodeType === 1; n = n.parentElement) {
    if (n.scrollHeight <= n.clientHeight + 1) continue;
    const o = getComputedStyle(n).overflowY;
    if (o !== "auto" && o !== "scroll") continue;
    if (dy > 0 ? n.scrollTop + n.clientHeight < n.scrollHeight - 1 : n.scrollTop > 0) {
      answer = true;
      break;
    }
  }
  return answer;
}

function onWheel(e) {
  if (e.defaultPrevented || e.ctrlKey || e.shiftKey || isStill() || held()) return;
  if (Math.abs(e.deltaX) > Math.abs(e.deltaY) || inside(e.target, e.deltaY)) return;
  e.preventDefault();
  const api = getStageApi();
  if (api && api.timeline.state.away) return; // on the way somewhere already
  const d = e.deltaY * (e.deltaMode === 1 ? 34 : e.deltaMode === 2 ? window.innerHeight * 0.9 : 1);
  // the notches of a wheel need rounding off; a touchpad has done that itself
  glideTo((gliding ? to : window.scrollY) + d, Math.abs(d) < 45 ? 26 : 12);
}

let listening = false;
function listen() {
  if (listening) return;
  listening = true;
  window.addEventListener("wheel", onWheel, { passive: false });
  window.addEventListener("scroll", wake, { passive: true });
}

// Takes the reader somewhere else on the page. Next door is a glide; anything
// further is a leap, with the page out of the way while it lasts.
export function travel(target) {
  const el = typeof target === "string" ? document.getElementById(target) : null;
  if (typeof target === "string" && !el) return;
  const y = Math.min(foot(), Math.max(0, el ? el.getBoundingClientRect().top + window.scrollY : target));
  listen();
  if (isStill()) return void window.scrollTo(0, y);
  const api = getStageApi();
  if (api && api.running() && Math.abs(api.timeline.timeAt(y) - api.timeline.state.t) > 1.3) {
    stopGlide();
    api.timeline.depart(() => window.scrollTo(0, y));
    return;
  }
  glideTo(y, 5.5);
}
