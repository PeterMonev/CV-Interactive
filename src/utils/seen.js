// Runs fn once, as soon as enough of an element has been on the screen.
//
// Text waits behind this, so one way of finding out is not enough: an observer
// whose callbacks never come leaves a section invisible for good, with no error
// anywhere to say why. The second way is to look, a few times a second and only
// while the page is moving.

const waiting = new Map();
const watchers = new Map();
let timer = 0;

function look() {
  timer = 0;
  const h = window.innerHeight;
  const found = [];
  waiting.forEach((w, el) => {
    const r = el.getBoundingClientRect();
    const shown = Math.min(r.bottom, h) - Math.max(r.top, 0);
    if (shown > 0 && (shown >= r.height * w.share || shown >= h)) found.push(el);
  });
  found.forEach(settle);
}

function later() {
  if (!timer && waiting.size) timer = setTimeout(look, 240);
}

function settle(el) {
  const w = waiting.get(el);
  if (!w) return;
  waiting.delete(el);
  if (w.watcher) w.watcher.unobserve(el);
  w.fn();
}

function watcherFor(share) {
  if (typeof IntersectionObserver === "undefined") return null;
  if (!watchers.has(share)) {
    watchers.set(
      share,
      new IntersectionObserver((list) => list.forEach((e) => e.isIntersecting && settle(e.target)), { threshold: share })
    );
  }
  return watchers.get(share);
}

let listening = false;
export function whenSeen(el, share, fn) {
  if (!listening) {
    listening = true;
    window.addEventListener("scroll", later, { passive: true });
    window.addEventListener("resize", later);
  }
  const watcher = watcherFor(share);
  waiting.set(el, { share, fn, watcher });
  if (watcher) watcher.observe(el);
  later();
  return () => {
    waiting.delete(el);
    if (watcher) watcher.unobserve(el);
  };
}
