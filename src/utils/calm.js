// What the page can do without at first waits here: until the opening screen is
// gone and the ship has come in, and then until the browser has a moment.
let lift;
export const opened = new Promise((done) => (lift = done));
export const curtainUp = () => lift();

const idle = window.requestIdleCallback ? (fn) => window.requestIdleCallback(fn, { timeout: 4000 }) : (fn) => setTimeout(fn, 1200);

export const whenCalm = () => opened.then(() => new Promise((go) => setTimeout(() => idle(go), 3600)));
