import { useEffect, useRef } from "react";
import { isStill } from "../../stage/mode.js";
import { onGlide } from "../../utils/glide.js";
import { whenSeen } from "../../utils/seen.js";

// Cards come out of the distance, square up in front of the reader, and leave
// past their shoulder. The position is the scroll position and nothing else, so
// going back up plays it backwards.
//
// The wrapper is measured and never moved; only the element inside it is. That
// keeps the reading honest (a card that measured itself would be measuring its
// own transform) and leaves the layout exactly as it would be without any of
// this. Until the first measurement everything is simply visible.

const cards = new Set();
let room = 0; // how far down the page can be scrolled
let stale = true;
let raf = 0;

const clamp = (x) => Math.min(1, Math.max(0, x));
const settle = (x) => 1 - (1 - x) ** 3;

// A finger moves the page on a thread of its own, a frame ahead of anything a
// script can do about it, and a card steered by the scroll trembles there. So
// on a touch screen a card flies in once, by itself, and stays.
const touch = typeof window !== "undefined" && window.matchMedia("(hover: none), (pointer: coarse)").matches;

// Where everything is, taken once and kept until the page changes shape. What
// sits in a pinned block has no fixed place and is looked up every time.
function measure() {
  stale = false;
  const y = window.scrollY;
  room = document.documentElement.scrollHeight - window.innerHeight;
  cards.forEach((c) => {
    const r = c.box.getBoundingClientRect();
    c.top = r.top + y;
    c.height = r.height;
  });
}

function run(y) {
  if (stale) measure();
  const vh = window.innerHeight;
  const jobs = [];
  cards.forEach((c) => {
    const top = c.pinned ? c.box.getBoundingClientRect().top : c.top - y;
    const near = top < vh * 1.3 && top + c.height > -vh * 0.4;
    if (near !== c.near) {
      c.near = near;
      // It keeps a layer of its own for as long as it is anywhere near. Given
      // up on arrival, the letters would be drawn again and visibly twitch.
      c.el.style.willChange = near ? "transform, opacity" : "";
    }
    if (near) jobs.push([c, top]);
  });
  jobs.forEach(([c, top]) => {
    const lag = c.lag * vh;
    const bottom = top + c.height;
    // the foot of the page cannot be scrolled any higher than it is
    const spare = clamp(1 - (room - y) / (vh * 0.3));
    // A small card low on the screen has to be done arriving before it gets
    // there, or it would hang half way for as long as the page holds still.
    const way = Math.max(vh * 0.16, Math.min(vh * 0.44, c.height + vh * 0.06));
    const inn = settle(Math.max(clamp((vh - top - lag) / way), spare));
    const out = c.stay ? 0 : c.through ? clamp((vh * 0.18 - top) / (vh * 0.6)) : clamp((vh * 0.36 - bottom + lag * 0.4) / (vh * 0.36));
    const key = `${inn.toFixed(4)}|${out.toFixed(4)}`;
    if (key === c.key) return;
    c.key = key;
    const s = c.el.style;
    if (inn === 1 && out === 0) {
      s.transform = "";
      s.opacity = "";
      return;
    }
    const a = 1 - inn;
    if (c.through && out > 0) {
      // straight at the reader: the scroll is taken back out, or most of it, so
      // the words come closer instead of going up
      s.opacity = (1 - out ** 1.4).toFixed(3);
      s.transform = `perspective(1200px) translate3d(0, ${(out * vh * 0.4).toFixed(2)}px, ${(out ** 1.5 * 760).toFixed(1)}px)`;
      return;
    }
    const b = out * out;
    s.opacity = (Math.min(1, inn * 1.25) * (1 - out * 1.1)).toFixed(3);
    s.transform =
      `perspective(1200px) translate3d(${(c.side * a * 90 + c.side * b * -40).toFixed(2)}px, ${(a * 60).toFixed(2)}px, ${(a * -520 + b * 330).toFixed(1)}px) ` +
      `rotateX(${(a * -26 + b * 18).toFixed(2)}deg) rotateY(${(c.side * (a * -30 + b * 10)).toFixed(2)}deg)`;
  });
}

function refresh() {
  stale = true;
  if (raf) return;
  raf = requestAnimationFrame(() => {
    raf = 0;
    run(window.scrollY);
  });
}

let listening = false;
function listen() {
  if (listening) return;
  listening = true;
  onGlide(run);
  window.addEventListener("resize", refresh);
  if (typeof ResizeObserver !== "undefined") new ResizeObserver(refresh).observe(document.body);
}

// lag: how much later than its neighbours, in screens. side: which way it
// turns in from, -1 or 1. stay: it does not leave, it only arrives. through:
// it leaves through the reader instead of past them.
export function Fly({ children, lag = 0, side = 0, stay = false, through = false, className = "" }) {
  const box = useRef(null);
  const el = useRef(null);

  useEffect(() => {
    if (isStill()) return undefined;
    const node = el.current;
    if (touch) {
      if (box.current.getBoundingClientRect().top < window.innerHeight) return undefined;
      node.style.setProperty("--side", side);
      node.style.transitionDelay = `${Math.round(lag * 1500)}ms`;
      node.classList.add("fly-once", "fly-far");
      const off = whenSeen(box.current, 0.08, () => node.classList.remove("fly-far"));
      return () => {
        off();
        node.classList.remove("fly-once", "fly-far");
        node.removeAttribute("style");
      };
    }
    const card = { box: box.current, el: node, lag, side, stay, through, key: "", near: false, pinned: !!node.closest(".hold, .act-pin") };
    cards.add(card);
    listen();
    refresh();
    return () => {
      cards.delete(card);
      node.removeAttribute("style");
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
