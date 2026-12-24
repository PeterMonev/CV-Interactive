// What the ship can be painted. The colours the paint is really made of are in
// src/stage/paint.js; these are only the names and what a tin of it looks like.
export const PAINT_TINS = [
  { id: "pearl", name: { en: "Pearl", bg: "Перла" }, tin: ["#f4f1ff", "#b9b4d6", "#ff5fc0"] },
  { id: "cyclamen", name: { en: "Cyclamen", bg: "Циклама" }, tin: ["#ff4fb8", "#d20a78", "#4a1cff"] },
  { id: "midnight", name: { en: "Midnight", bg: "Полунощ" }, tin: ["#3f7dff", "#121c46", "#060814"] },
  { id: "mercury", name: { en: "Mercury", bg: "Живак" }, tin: ["#ffffff", "#8fa2b8", "#20283a"] },
  { id: "aurora", name: { en: "Aurora", bg: "Сияние" }, tin: ["#3dffc0", "#0a7f86", "#7a1cff"] },
];

const KEY = "ship-paint";

export function savedPaint() {
  try {
    const id = localStorage.getItem(KEY);
    if (PAINT_TINS.some((p) => p.id === id)) return id;
  } catch {
    // private window: it comes in pearl
  }
  return PAINT_TINS[0].id;
}

// The swatches and the terminal both change it, and each has to know what the
// other one did.
const listeners = new Set();
export function choosePaint(id) {
  try {
    localStorage.setItem(KEY, id);
  } catch {
    // it will be pearl again next time, and that is all
  }
  listeners.forEach((fn) => fn(id));
}
export function onPaint(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
