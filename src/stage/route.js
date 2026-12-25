import { track } from "./timeline.js";
import { at, cross, stop, JOBS, PLATES, PLATE_STEP } from "./tracks.js";

export { TRACKS, JOBS, LAST_JOB, at, cross, stop, PLATES, PLATE_STEP } from "./tracks.js";

// Where everything is, and when the visitor gets there.
//
// The camera rides a rig that only ever moves along this path; the scenes are
// parked beside it at fixed addresses. Nothing is faked by sliding objects past
// a still camera, which is why near things pass faster than far ones without
// anyone having to say so.

export const GATES = JOBS.map((_, i) => -540 - 150 * i);
// the moment the ship is in the middle of a gate, in the unit of its job
export const GATE_AT = 0.86;
export const through = (i) => at(JOBS[i]) + GATE_AT;
// All that comes after the jobs is measured from the last gate.
const PAST = GATES[GATES.length - 1];
export const STATION_Z = PAST - 260;
export const RING_START = PAST - 320;
export const WORLDS = 5;
export const worldStop = (k) => PAST - 920 - 260 * k;
export const WORLD_AHEAD = 80;
// Each world is a step further to the side than the last, which keeps it hidden
// behind the one being looked at until the ship goes round.
export const WORLD_DRIFT = 62;
export const SCREENS = 5;
export const screenStop = (k) => PAST - 2390 - 110 * k;
export const SCREEN_AHEAD = 19;
export const HOLE_Z = PAST - 3460;

export function createRoute(tall) {
  const gx = tall ? 0 : 10;
  const gy = tall ? 73 : 61;
  const hold = tall ? [0, 60] : [-9, 60];
  const station = tall ? [0, 86, STATION_Z] : [34, 66, STATION_Z];
  const [bx, by] = station;
  const world = (k) => (tall ? [bx, by + WORLD_DRIFT * k] : [bx + WORLD_DRIFT * k, by]);
  const [fx, fy] = world(WORLDS - 1);

  const keys = [
    [at("home"), [0, 0, 0]],
    [at("home", 1), [0, 1.5, -12]],
    [at("terminal", 0.5), [-6, 8, -46]],
    [at("about"), [-12, 26, -120]],
    [at("about", 1), [-12, 34, -150]],
    [at("layers"), [-10, 58, -262]],
    [at("layers", 1), [-10, 59, -274]],
  ];
  GATES.forEach((z, i) => {
    keys.push([at(JOBS[i]), [hold[0], hold[1], z + 62]]);
    keys.push([at(JOBS[i]) + 0.5, [hold[0], hold[1], z + 48]]);
    keys.push([through(i), [gx, gy, z]]);
  });
  keys.push([at("education"), [tall ? 0 : -8, tall ? 60 : 62, PAST - 90]]);
  keys.push([at("education", 0.8), [tall ? 0 : -6, tall ? 60 : 62, PAST - 138]]);
  keys.push([cross("education", 0.45), [bx, by, STATION_Z + 16]]);
  keys.push([at("certificates"), [bx, by, RING_START]]);
  keys.push([at("certificates", 1), [bx, by, RING_START - PLATES * PLATE_STEP - 10]]);
  // Slow while there is something to read, quick between: at one speed all the
  // way a planet was a thing that went past, not a place.
  for (let k = 0; k < WORLDS; k++) {
    const p = stop(k, WORLDS);
    const [wx, wy] = world(k);
    const on = (q) => at("skills", p + q / WORLDS);
    const z = worldStop(k);
    if (k) keys.push([on(-0.20), [wx, wy, z + 15]]);
    keys.push([on(0), [wx, wy, z]]);
    keys.push([on(0.18), [wx - (tall ? 0.6 : 2.5), wy - (tall ? 1.6 : 0.4), z - 13]]);
    keys.push([on(0.50), [wx - (tall ? 6 : 24), wy - (tall ? 16 : 4), z - WORLD_AHEAD - 14]]);
  }
  keys.push([at("projects"), [fx - 10, fy, PAST - 2170]]);
  keys.push([at("projects", 1), [fx, fy + 3, PAST - 2290]]);
  // and here slow where the picture is whole, and slow again going through it
  for (let k = 0; k < SCREENS; k++) {
    const on = (q) => at("hologram", stop(k, SCREENS) + q / SCREENS);
    const z = screenStop(k);
    keys.push([on(-0.22), [fx, fy, z + 12]]);
    keys.push([on(0), [fx, fy, z]]);
    keys.push([on(0.14), [fx, fy, z - 3]]);
    keys.push([on(0.46), [fx, fy, z - 24]]);
  }
  keys.push([at("contact"), [fx, fy, PAST - 3060]]);
  keys.push([at("contact", 1), [fx, fy, PAST - 3110]]);

  return {
    tall,
    path: track(keys),
    base: [bx, by],
    far: [fx, fy],
    world,
    station,
    gate: (i) => [gx, gy, GATES[i]],
  };
}
