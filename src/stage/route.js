import { track } from "./timeline.js";
import { at, cross, stop, PLATES, PLATE_STEP } from "./tracks.js";

export { TRACKS, at, cross, stop, PLATES, PLATE_STEP } from "./tracks.js";

// Where everything is, and when the visitor gets there.
//
// The camera rides a rig that only ever moves along this path; the scenes are
// parked beside it at fixed addresses. Nothing is faked by sliding objects past
// a still camera, which is why near things pass faster than far ones without
// anyone having to say so.

export const GATES = [-540, -690, -840];
export const GATE_AT = 0.86;
export const STATION_Z = -1100;
export const RING_START = -1160;
export const WORLDS = 5;
export const worldStop = (k) => -1760 - 260 * k;
export const WORLD_AHEAD = 80;
// Each world is a step further to the side than the last, which keeps it hidden
// behind the one being looked at until the ship goes round.
export const WORLD_DRIFT = 62;
export const SCREENS = 5;
export const screenStop = (k) => -3230 - 110 * k;
export const SCREEN_AHEAD = 19;
export const HOLE_Z = -4300;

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
    keys.push([4 + i, [hold[0], hold[1], z + 62]]);
    keys.push([4 + i + 0.5, [hold[0], hold[1], z + 48]]);
    keys.push([4 + i + GATE_AT, [gx, gy, z]]);
  });
  keys.push([at("education"), [tall ? 0 : -8, tall ? 60 : 62, -930]]);
  keys.push([at("education", 0.8), [tall ? 0 : -6, tall ? 60 : 62, -978]]);
  keys.push([cross("education", 0.45), [bx, by, STATION_Z + 16]]);
  keys.push([at("certificates"), [bx, by, RING_START]]);
  keys.push([at("certificates", 1), [bx, by, RING_START - PLATES * PLATE_STEP - 10]]);
  for (let k = 0; k < WORLDS; k++) {
    const p = stop(k, WORLDS);
    const [wx, wy] = world(k);
    keys.push([at("skills", p), [wx, wy, worldStop(k)]]);
    keys.push([at("skills", p + 0.46 / WORLDS), [wx - (tall ? 6 : 24), wy - (tall ? 16 : 4), worldStop(k) - WORLD_AHEAD - 14]]);
  }
  keys.push([at("projects"), [fx - 10, fy, -3010]]);
  keys.push([at("projects", 1), [fx, fy + 3, -3130]]);
  for (let k = 0; k < SCREENS; k++) keys.push([at("hologram", stop(k, SCREENS)), [fx, fy, screenStop(k)]]);
  keys.push([at("contact"), [fx, fy, -3900]]);
  keys.push([at("contact", 1), [fx, fy, -3950]]);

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
