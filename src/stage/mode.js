import { useSyncExternalStore } from "react";
import { prefersReducedMotion } from "../utils/motion.js";

// "Still" is the page without the flight: the visitor has asked for less
// motion, or the machine would be drawing three hundred thousand triangles on
// its processor. The long scroll passages then fold up into ordinary lists,
// because five screens of scrolling past nothing is worse than no scene at all.

let still = null;
const listeners = new Set();

export const isCoarse = () => window.matchMedia("(pointer: coarse)").matches;
export const isSmall = () => isCoarse() || window.innerWidth < 760;

// Asking whether there is a graphics card is asking for one, and that takes
// longer than anything else at the start. So the answer is kept: the scene is
// drawn with the context that proved it could be.
export const CONTEXT = { alpha: true, antialias: false, depth: false, stencil: false, powerPreference: "high-performance" };
let spare = null;

function capable() {
  try {
    spare = document.createElement("canvas").getContext("webgl2", { ...CONTEXT, failIfMajorPerformanceCaveat: true });
  } catch (err) {
    spare = null;
  }
  return !!spare;
}

export function takeContext() {
  const gl = spare;
  spare = null;
  return gl && !gl.isContextLost() ? gl : null;
}

export function isStill() {
  if (still === null) still = prefersReducedMotion() || !capable();
  return still;
}

// The scene could not be built after all, or the browser kept taking it away.
export function giveUp() {
  if (still) return;
  still = true;
  listeners.forEach((fn) => fn());
}

function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export const useStill = () => useSyncExternalStore(subscribe, isStill, () => false);
