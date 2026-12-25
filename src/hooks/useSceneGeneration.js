import { useReducer } from "react";

// A counter a WebGL scene can bump to rebuild itself from scratch.
//
// Browsers hand out a fixed number of WebGL contexts per process — sixteen in
// Chrome — and take them back, oldest first, when other tabs want them too.
// Measured on this site, back when every section had a scene of its own: under
// that pressure all ten canvases were evicted at once, and because nothing
// listened for the event, none of them ever came back. The visitor was left
// with a page whose every 3D scene had silently gone black until they thought
// to reload. The world behind the page looks after itself now, in Stage.jsx;
// this is for the two small ones in front of it, the cursor and the button.
//
// Each scene builds everything inside one effect and disposes everything in its
// cleanup, so the cheapest correct recovery is to run that effect again. Adding
// this counter to the dependency array turns "rebuild the scene" into one call.
export function useSceneGeneration() {
  return useReducer((n) => n + 1, 0);
}
