import { useEffect, useRef } from "react";
import { isStill } from "../../stage/mode.js";

// Cards come out of the distance, square up in front of the reader, and leave
// past their shoulder. The position is the scroll position and nothing else, so
// going back up plays it backwards.
//
// The wrapper is measured and never moved; only the element inside it is. That
// keeps the reading honest (a card that measured itself would be measuring its
// own transform) and leaves the layout exactly as it would be without any of
// this. Until the first measurement everything is simply visible.

const cards = new Set();
let raf = 0;
let last = "";

const clamp = (x) => Math.min(1, Math.max(0, x));
const settle = (x) => 1 - (1 - x) ** 3;

function run() {
  raf = 0;
  const vh = window.innerHeight;
  const room = document.documentElement.scrollHeight - vh - window.scrollY;
  const jobs = [];
  cards.forEach((c) => {
    const r = c.box.getBoundingClientRect();
    if (r.top > vh * 1.15 || r.bottom < -vh * 0.25) return;
    jobs.push([c, r]);
  });
  jobs.forEach(([c, r]) => {
    const lag = c.lag * vh;
    // the foot of the page cannot be scrolled any higher than it is
    const spare = clamp(1 - room / (vh * 0.3));
    // A small card low on the screen has to be done arriving before it gets
    // there, or it would hang half way for as long as the page holds still.
    const way = Math.max(vh * 0.16, Math.min(vh * 0.44, r.height + vh * 0.06));
    const inn = settle(Math.max(clamp((vh - r.top - lag) / way), spare));
    const out = c.stay ? 0 : c.through ? clamp((vh * 0.18 - r.top) / (vh * 0.6)) : clamp((vh * 0.36 - r.bottom + lag * 0.4) / (vh * 0.36));
    const key = `${inn.toFixed(3)}|${out.toFixed(3)}`;
    if (key === c.key) return;
    c.key = key;
    const s = c.el.style;
    if (inn === 1 && out === 0) {
      s.transform = "";
      s.opacity = "";
      s.willChange = "";
      return;
    }
    const a = 1 - inn;
    s.willChange = "transform, opacity";
    if (c.through && out > 0) {
      // straight at the reader: the scroll is taken back out, or most of it, so
      // the words come closer instead of going up
      s.opacity = (1 - out ** 1.4).toFixed(3);
      s.transform = `perspective(1200px) translate3d(0, ${(out * vh * 0.4).toFixed(1)}px, ${(out ** 1.5 * 760).toFixed(1)}px)`;
      return;
    }
    const b = out * out;
    s.opacity = (Math.min(1, inn * 1.25) * (1 - out * 1.1)).toFixed(3);
    s.transform =
      `perspective(1200px) translate3d(${(c.side * a * 90 + c.side * b * -40).toFixed(1)}px, ${(a * 60).toFixed(1)}px, ${(a * -520 + b * 330).toFixed(1)}px) ` +
      `rotateX(${(a * -26 + b * 18).toFixed(2)}deg) rotateY(${(c.side * (a * -30 + b * 10)).toFixed(2)}deg)`;
  });
}

function wake() {
  const at = `${window.scrollY}|${window.innerHeight}|${cards.size}|${document.documentElement.scrollHeight}`;
  if (at === last || raf) return;
  last = at;
  raf = requestAnimationFrame(run);
}

let listening = false;
function listen() {
  if (listening) return;
  listening = true;
  window.addEventListener("scroll", wake, { passive: true });
  window.addEventListener("resize", wake);
  if (typeof ResizeObserver !== "undefined") new ResizeObserver(wake).observe(document.body);
}

// lag: how much later than its neighbours, in screens. side: which way it
// turns in from, -1 or 1. stay: it does not leave, it only arrives. through:
// it leaves through the reader instead of past them.
export function Fly({ children, lag = 0, side = 0, stay = false, through = false, className = "" }) {
  const box = useRef(null);
  const el = useRef(null);

  useEffect(() => {
    if (isStill()) return undefined;
    const card = { box: box.current, el: el.current, lag, side, stay, through, key: "" };
    cards.add(card);
    listen();
    wake();
    return () => {
      cards.delete(card);
      if (card.el) card.el.removeAttribute("style");
    };
  }, [lag, side, stay, through]);

  return (
    <div ref={box} className={`fly ${className}`}>
      <div ref={el} className="fly-in">
        {children}
      </div>
    </div>
  );
}
