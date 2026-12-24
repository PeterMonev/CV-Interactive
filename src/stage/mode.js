import { useSyncExternalStore } from "react";
import { prefersReducedMotion } from "../utils/motion.js";

// "Still" is the page without the flight: the visitor has asked for less
// motion, or the machine would be drawing three hundred thousand triangles on
// its processor. The long scroll passages then fold up into ordinary lists,
// because five screens of scrolling past nothing is worse than no scene at all.

let still = null;
const listeners = new Set();

function capable() {
  try {
    const gl = document
      .createElement("canvas")
      .getContext("webgl2", { failIfMajorPerformanceCaveat: true });
    if (!gl) return false;
    const lose = gl.getExtension("WEBGL_lose_context");
    if (lose) lose.loseContext();
    return true;
  } catch (err) {
    return false;
  }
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
