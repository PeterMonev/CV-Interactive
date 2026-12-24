import { clamp } from "./timeline.js";

// The visitor's hand on the ship. It can be turned about like a model on a desk:
// it follows the hand, keeps going for a while when it is let go of, and drifts
// back to where the picture needs it once nobody is touching it.
const TAU = Math.PI * 2;
const TILT = 1.15; // further than this and there is nothing left to see but one flat side

const nearest = (a) => a - TAU * Math.round(a / TAU);
const smooth = (x) => x * x * x * (x * (x * 6 - 15) + 10);

export function createGrip() {
  let held = false;
  let idle = 99;
  let wantYaw = 0, wantTilt = 0; // where the hand has it
  let yaw = 0, tilt = 0;
  let spin = 0, nod = 0; // how fast it is turning
  let rollAt = -1, rollWay = 1;
  let boostAt = -1;
  let hintAt = -1;

  const out = { yaw: 0, tilt: 0, roll: 0, boost: 0 };
  return {
    out,
    grab() {
      held = true;
      hintAt = -1;
      wantYaw = yaw;
      wantTilt = tilt;
    },
    // in parts of the height of the window
    drag(dx, dy) {
      if (!held) return;
      wantYaw += dx * 5.2;
      wantTilt = clamp(wantTilt + dy * 3.6, -TILT, TILT);
    },
    release() {
      held = false;
      idle = 0;
    },
    roll(way = 1) {
      if (rollAt < 0) {
        rollAt = 0;
        rollWay = way;
      }
    },
    boost() {
      boostAt = 0;
    },
    // a look to one side and back: this thing moves
    hint() {
      if (!held && idle > 5) hintAt = 0;
    },
    // away: 0 while it is standing there to be looked at, 1 once it is flying
    update(dt, away) {
      if (held && away < 0.5) {
        const k = 1 - Math.exp(-dt * 16);
        const y = yaw + (wantYaw - yaw) * k;
        const n = tilt + (wantTilt - tilt) * k;
        // the speed it is let go with is the speed of the hand, not of its last twitch
        const s = 1 - Math.exp(-dt * 10);
        spin += (clamp((y - yaw) / dt, -9, 9) - spin) * s;
        nod += (clamp((n - tilt) / dt, -6, 6) - nod) * s;
        yaw = y;
        tilt = n;
      } else {
        idle += dt;
        // first it coasts, then a very soft spring takes it home
        const home = clamp((idle - 1.6) / 1.4) + away * 3;
        const pull = 5.5 * Math.min(1, home);
        const drag_ = 1.15 + 3.6 * Math.min(1, home);
        spin += (-nearest(yaw) * pull - spin * drag_) * dt;
        nod += (-tilt * (pull + 0.6) - nod * (drag_ + 0.8)) * dt;
        yaw += spin * dt;
        tilt = clamp(tilt + nod * dt, -TILT, TILT);
        if (home > 0) yaw = nearest(yaw);
      }
      let roll = 0;
      if (rollAt >= 0) {
        rollAt += dt / 1.7;
        if (rollAt >= 1) rollAt = -1;
        else roll = smooth(rollAt) * TAU * rollWay;
      }
      let boost = 0;
      if (boostAt >= 0) {
        boostAt += dt;
        boost = boostAt < 0.35 ? smooth(boostAt / 0.35) : Math.exp(-(boostAt - 0.35) * 1.5);
        if (boostAt > 5) boostAt = -1;
      }
      let look = 0;
      if (hintAt >= 0) {
        hintAt += dt / 2.6;
        if (hintAt >= 1) hintAt = -1;
        else look = Math.sin(smooth(hintAt) * TAU) * Math.sin(hintAt * Math.PI);
      }
      const stay = 1 - smooth(clamp(away));
      out.yaw = (nearest(yaw) + look * 0.42) * stay;
      out.tilt = (tilt - Math.abs(look) * 0.10) * stay;
      out.roll = roll;
      out.boost = boost;
      return out;
    },
  };
}
