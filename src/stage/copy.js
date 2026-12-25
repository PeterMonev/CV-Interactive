// What the scenes have to write on things: job dates on the gates, course names
// on the satellites, technologies around the planets. React owns the words and
// the language; the stage only ever sees the finished strings.
let copy = {};
const listeners = new Set();
let first;
// resolves when there are any, which is when there is a page
export const stageWords = new Promise((done) => (first = done));

export function setStageCopy(patch) {
  copy = { ...copy, ...patch };
  first();
  listeners.forEach((fn) => fn(copy));
}
export const getStageCopy = () => copy;
export function onStageCopy(fn) {
  listeners.add(fn);
  fn(copy);
  return () => listeners.delete(fn);
}

// Page elements that have to sit exactly on something in the scene.
const anchors = new Map();
export function setAnchor(name, el) {
  if (el) anchors.set(name, el);
  else anchors.delete(name);
}
export const getAnchor = (name) => anchors.get(name);

// The scene's clock, for words that have to change on the same frame as the
// picture. The page's own scroll position runs a little ahead of the camera.
const beats = new Set();
let last = -1e9;
export function stageTick(t, stage) {
  last = performance.now();
  beats.forEach((fn) => fn(t, stage));
}
export function onStageTick(fn) {
  beats.add(fn);
  return () => beats.delete(fn);
}
export const stageAlive = () => performance.now() - last < 400;

// Whether there is something to see yet.
let ready = false;
const waiting = new Set();
export function setStageReady() {
  ready = true;
  waiting.forEach((fn) => fn());
}
export function onStageReady(fn) {
  waiting.add(fn);
  if (ready) fn();
  return () => waiting.delete(fn);
}

// What the page may ask of the scene, once there is one.
let api = null;
export const setStageApi = (next) => {
  api = next;
};
export const getStageApi = () => api;
