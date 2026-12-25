import * as THREE from "three";
import { track, colorTrack, ramp, gate, clamp, lerp } from "./timeline.js";
import { TRACKS, JOBS, LAST_JOB, GATES, at, cross, stop, through, createRoute, HOLE_Z } from "./route.js";
import { LAYERS, layerWindow } from "./tracks.js";
import { getAnchor } from "./copy.js";
import { around } from "./paint.js";
import { onContactState } from "../utils/contactSignal.js";

// The shot list. Every number that decides what the visitor is looking at is
// in this file or in route.js; the other modules only know how to draw it.

const DEG = Math.PI / 180;
const LAMPS = 0.015; // how many of the lamps over the ship go by for every unit it flies

const ACCENT = {
  home: 0x00d9ff, terminal: 0x00d9ff, about: 0x5eead4, layers: 0xff3ec9,
  education: 0xff3ec9, certificates: 0x00d9ff, skills: 0x5eead4, projects: 0xff3ec9, hologram: 0x8b5cf6, contact: 0xff3ec9,
};
const JOB_ACCENTS = [0x00d9ff, 0x8b5cf6, 0xff3ec9, 0x5eead4];
JOBS.forEach((name, i) => (ACCENT[name] = JOB_ACCENTS[i % JOB_ACCENTS.length]));

// Between two gates the ship keeps to its own side of the card, a little
// differently every time, and lines up again for the next one.
const WAIT_WIDE = [
  [[0, [4.4, -2.2, -21, 10, 9, -8]], [0.6, [5.0, -2.4, -22, -8, 8, 7]]],
  [[0.1, [2.6, -2.2, -22, 14, 8, -12]], [0.6, [5.4, -1.2, -24, -6, 8, 8]]],
  [[0.1, [3.0, -1.0, -22, 12, 8, -14]], [0.6, [5.2, -2.6, -22, -8, 8, 9]]],
  [[0.1, [2.4, -2.4, -21, 15, 9, -11]], [0.6, [5.6, -1.6, -23, -7, 7, 8]]],
];
const WAIT_TALL = [
  [[0, [0, 0.6, -30, 8, 8, -6]], [0.6, [0.4, 2.0, -34, -4, 6, 4]]],
  [[0.5, [-0.6, 2.0, -34, 4, 6, -5]]],
  [[0.5, [0.6, 2.0, -34, -4, 6, 5]]],
  [[0.5, [-0.5, 2.0, -34, 5, 6, -4]]],
];
const jobKeys = (waits, inside) =>
  JOBS.flatMap((name, i) => [...waits[i % waits.length].map(([p, pose]) => [at(name, p), pose]), [through(i), inside]]);

// The middle of each part once the hull is open, in ship units.
const ANCHOR = { nose: [0, 0.05, -6.0], bus: [0, 0, -2.75], core: [0, 0, 0.03], data: [0, 0, 3.55], whole: [0, 0, -0.4] };

// Where the ship has to be for one of its parts to land on a given spot on the
// screen, seen from a given side.
const _e = new THREE.Euler(0, 0, 0, "YXZ");
const _v = new THREE.Vector3();
function aim(part, dist, sx, sy, yaw, pitch, roll, fov, aspect) {
  const th = Math.tan((fov * DEG) / 2);
  _e.set(pitch * DEG, yaw * DEG, roll * DEG);
  _v.set(...ANCHOR[part]).applyEuler(_e);
  return [sx * th * aspect * dist - _v.x, sy * th * dist - _v.y, -dist - _v.z, yaw, pitch, roll];
}

function shipTrack(tall, aspect) {
  const F = tall ? 38 : 34;
  const L = (p) => at("layers", p);
  const mid = (i) => (layerWindow(i)[0] + layerWindow(i)[1]) / 2;
  if (tall) {
    return track([
      [at("home"), [-0.05, -5.0, -29, 146, -13, 9]],
      [at("home", 1), [-0.3, -2.8, -24, 128, -12, 0]],
      [at("terminal", 0.05), [0.0, 2.6, -17, 100, -4, -30]],
      [at("terminal", 0.6), [-0.6, 5.2, -24, 22, 6, -16]],
      // the text needs the whole of a phone, so the ship leaves by the side
      // and comes back in for its own scene
      [cross("terminal", 0.55), [3.0, 7.4, -34, -30, 4, -22]],
      [at("about", 0.1), [15, 9.0, -44, -58, 4, -34]],
      [at("about", 1), [15, 7.0, -40, 84, 4, 20]],
      [L(0.03), aim("whole", 34, 0, 0.36, 62, 6, 24, F, aspect)],
      [L(0.22), aim("whole", 41, 0, 0.36, 76, 6, 30, F, aspect)],
      [L(mid(0)), aim("nose", 14, 0, 0.36, 44, 6, 18, F, aspect)],
      [L(mid(1)), aim("bus", 11.5, 0, 0.36, 66, 4, 26, F, aspect)],
      [L(mid(2)), aim("core", 10, 0, 0.36, 88, 2, 30, F, aspect)],
      [L(mid(3)), aim("data", 11, 0, 0.36, 114, 4, 24, F, aspect)],
      [L(1), aim("whole", 34, 0, 0.36, 70, 8, 10, F, aspect)],
      ...jobKeys(WAIT_TALL, [0, -1.0, -20, 0, 4, 0]),
      [at("education", 0.1), [0.6, 3.4, -40, -4, 6, 4]],
      [at("education", 1), [0, 2.4, -38, 0, 4, 0]],
      [cross("education", 0.4), [0, -1.0, -19, 0, 3, 0]],
      [at("certificates"), [0, -1.8, -24, 0, 8, 0]],
      [at("certificates", 1), [0, -1.8, -24, 0, 8, 0]],
      [at("skills", 0.1), [-1, 1.2, -44, -10, 8, 8]],
      [at("skills", 1), [1, 1.2, -44, 6, 8, -6]],
      [at("projects"), [0, 5.0, -44, 4, 6, 0]],
      [at("projects", 1), [0, 5.0, -44, -4, 6, 0]],
      [at("hologram", 0.02), [0, 28, -40, 0, 0, 0]],
      [at("hologram", 0.98), [0, 28, -40, 0, 0, 0]],
      [at("contact"), [0, 3.4, -32, 12, 6, -8]],
      [at("contact", 0.05), [0, 3.4, -32, 10, 6, -7]],
      [at("contact", 0.45), [1.0, 18.6, -88, -6, 4, 10]],
      [at("contact", 1), [1.4, 19.6, -92, -8, 4, 14]],
    ]);
  }
  return track([
    [at("home"), [3.55, 0.45, -16.2, 143, -13, 9]],
    [at("home", 1), [1.2, 0.3, -11.4, 128, -10, -4]],
    // the name on its belly, and nothing in front of it
    [at("terminal", 0.02), [-1.9, 1.35, -8.7, 104, -4, -34]],
    [at("terminal", 0.35), [-4.6, 1.5, -12.5, 48, 6, -38]],
    [at("terminal", 0.8), [-5.2, 0.4, -20, 6, 8, -6]],
    [at("about"), [9.6, -10.6, -40, -12, 8, 12]],
    [at("about", 0.6), [10.6, -9.0, -36, 14, 8, 6]],
    [at("about", 1), [7.6, -5.0, -31, 38, 6, 14]],
    [L(0.03), aim("whole", 21, 0.32, 0.04, 60, 10, 24, F, aspect)],
    [L(0.22), aim("whole", 25.5, 0.36, 0.05, 72, 15, 30, F, aspect)],
    [L(mid(0)), aim("nose", 6.9, 0.40, 0.02, 34, 7, 14, F, aspect)],
    [L(mid(1)), aim("bus", 4.9, 0.40, 0.0, 56, 5, 26, F, aspect)],
    [L(mid(2)), aim("core", 4.0, 0.47, 0.0, 80, 3, 30, F, aspect)],
    [L(mid(3)), aim("data", 5.4, 0.49, 0.0, 122, 5, 22, F, aspect)],
    [L(1), aim("whole", 20, 0.34, 0.02, 58, 9, 6, F, aspect)],
    ...jobKeys(WAIT_WIDE, [0, -1.3, -16, 0, 4, 0]),
    [at("education", 0.1), [5.6, -3.6, -30, -10, 8, 8]],
    [at("education", 1), [5.0, -1.6, -30, -12, 6, 4]],
    [cross("education", 0.4), [0, -1.1, -14.5, 0, 3, 0]],
    [at("certificates"), [0.4, -1.9, -17, 0, 8, 0]],
    [at("certificates", 1), [0.4, -1.9, -17, 0, 8, 0]],
    [at("skills", 0.1), [2.6, -4.6, -30, -12, 9, 8]],
    [at("skills", 1), [2.6, -4.6, -30, -12, 9, 8]],
    [at("projects"), [8.5, -4.6, -34, -6, 10, 4]],
    [at("projects", 1), [6.0, 4.6, -36, 8, 4, -8]],
    [at("hologram", 0.02), [2, -16, -30, 0, 0, 0]],
    [at("hologram", 0.98), [2, -16, -30, 0, 0, 0]],
    [at("contact"), [4.6, -3.0, -21, -16, 8, 9]],
    [at("contact", 1), [5.0, -2.6, -22, -10, 8, 4]],
  ]);
}

export function createScript(stage) {
  const { dolly, camera, sky, post, lights } = stage;

  let route = null;
  let ship = null;
  let shape = "";
  const PLACES = ["flight", "station", "orbit", "worlds", "screens", "hole"];
  const lay = (name) => route && stage[name] && stage[name].layout && stage[name].layout(route);
  function reshape() {
    const a = Math.round(camera.aspect * 100) / 100;
    const key = `${a}|${Math.round(stage.width / 40)}`;
    if (key === shape) return;
    shape = key;
    const tall = a < 0.85;
    route = createRoute(tall);
    ship = shipTrack(tall, a);
    PLACES.forEach(lay);
  }
  // Most of them are finished after the trip has begun. Should anybody be there
  // already, a place comes up instead of being there from one frame to the next.
  const born = (act, time) => ramp(time - act.since, 0, 1.2);

  // It would fall behind long before the reader has finished the paragraph
  // about who this is, so it keeps the ship company until the ship opens.
  const world = [false, true].map((tall) => track([
    [at("home"), [62, -183, -226]], [at("terminal", 0.60), [62, -183, -226]],
    [at("about", 0.16), tall ? [16, -158, -278] : [44, -150, -278]], [at("about", 1), tall ? [14, -149, -306] : [36, -145, -304]],
    [at("layers"), [30, -168, -392]], [at("layers", 0.05), [28, -178, -404]],
  ]));

  const fov = track([
    [at("home"), 36], [at("terminal"), 42], [at("about"), 40], [at("layers"), 34], [at("layers", 1), 34], [at("job0"), 46],
    [at("education"), 46], [cross("education", 0.5), 58], [at("certificates"), 48], [at("skills"), 42], [at("projects"), 40], [at("hologram"), 42], [at("contact"), 44],
  ]);
  // where the camera looks, relative to straight ahead: yaw, pitch, roll
  const look = track([
    [at("layers"), [0, 0, 0]], [at("job0"), [0, 0, 0]], [at("certificates"), [0, 0, 0]], [at("certificates", 0.08), [-7, -3.0, 0]], [at("certificates", 0.95), [-7, -3.0, 0]],
    [at("skills"), [0, 0, 0]], [at("contact"), [0, 0, 0]],
  ]);
  const accent = colorTrack(TRACKS.map((n) => [at(n, 0.1), ACCENT[n]]));
  const open = track([[at("layers", 0.03), 0], [at("layers", 0.23), 1], [at("layers", 0.905), 1], [at("layers", 1), 0]]);
  const thrust = track([
    [at("home"), 0.14], [at("home", 0.9), 0.7], [at("terminal", 0.3), 1.05], [at("about"), 0.5], [at("layers"), 0.05], [at("layers", 0.03), 0], [at("layers", 0.98), 0],
    [at("job0"), 0.75], [at(LAST_JOB, 1), 0.8], [at("education", 0.4), 0.35], [cross("education", 0.4), 1.0], [at("certificates"), 0.7], [at("skills"), 0.6], [at("contact"), 0.30],
  ]);
  // Darkness behind the words: amount, where it starts to lift, where it is gone.
  // Words on a card bring their own, so where there are only cards it goes away
  // and the scene has its colours back.
  const scrimWide = track([
    [at("home"), [0.70, 0.22, 0.66]], [at("home", 1), [0.50, 0.14, 0.64]], [at("terminal", 0.3), [0.10, 0.1, 0.6]], [cross("terminal", 0.3), [0.68, 1.2, 1.9]], [at("about", 1), [0.66, 1.0, 1.7]],
    [at("layers", 0.05), [0.62, 0.10, 0.52]], [at("layers", 0.22), [0.70, 0.14, 0.54]], [at("layers", 0.30), [0.95, 0.38, 0.64]], [at("layers", 0.90), [0.95, 0.38, 0.64]], [at("layers", 1), [0.72, 0.20, 0.56]], [at("job0"), [0.70, 0.30, 0.66]], [at("job0", 0.55), [0.70, 0.30, 0.66]], [at("job0", 0.95), [0.30, 0.30, 0.66]], [at(LAST_JOB, 1), [0.30, 0.30, 0.66]],
    [at("education"), [0.72, 0.42, 0.86]], [at("education", 0.4), [0.72, 0.42, 0.86]], [at("education", 0.8), [0.35, 0.42, 0.86]], [at("education", 1), [0.35, 0.42, 0.86]],
    // the next heading comes up across the face of the planet
    [cross("education", 0.45), [0.74, 0.40, 1.05]], [cross("education", 0.72), [0.74, 0.40, 1.05]], [at("certificates"), [0.40, 0.05, 0.46]], [at("certificates", 1), [0.40, 0.05, 0.46]],
    [at("skills"), [0.62, 0.12, 0.50]], [at("skills", 1), [0.62, 0.12, 0.50]], [at("projects"), [0.66, 1.4, 2.2]], [at("projects", 0.3), [0.66, 1.4, 2.2]], [at("projects", 0.55), [0.36, 1.4, 2.2]], [at("projects", 1), [0.36, 1.4, 2.2]],
    [at("hologram"), [0.48, 0.02, 0.44]], [at("hologram", 1), [0.48, 0.02, 0.44]], [at("contact"), [0.78, 0.40, 0.84]],
  ]);
  // on a phone the words are at the bottom, so the direction is up
  const scrimTall = track([
    [at("home"), [0.55, 1.62, 1.30]], [at("terminal", 0.3), [0.2, 0.3, 0.8]], [cross("terminal", 0.4), [0.80, 2.2, 3.0]], [at("about", 1), [0.80, 2.2, 3.0]], [at("layers", 0.05), [0.62, 0.34, 0.56]], [at("layers", 0.22), [0.62, 0.34, 0.56]],
    [at("layers", 0.30), [0.88, 0.35, 0.50]], [at("layers", 0.90), [0.88, 0.35, 0.50]], [at("layers", 1), [0.62, 0.34, 0.56]],
    [at("job0"), [0.70, 0.50, 0.72]], [at("job0", 0.55), [0.70, 0.50, 0.72]], [at("job0", 0.9), [0.10, 0.50, 0.72]], [at(LAST_JOB, 1), [0.10, 0.28, 0.50]], [cross(LAST_JOB, 0.5), [0.66, 0.28, 0.50]],
    [at("education", 0.1), [0.70, 0.70, 1.0]], [at("education", 0.3), [0.70, 0.70, 1.0]], [at("education", 0.6), [0.22, 0.70, 1.0]], [at("education", 1), [0.22, 0.70, 1.0]],
    [cross("education", 0.5), [0.70, 0.80, 1.1]], [cross("education", 0.82), [0.70, 0.80, 1.1]], [at("certificates"), [0.5, 0.18, 0.42]], [at("certificates", 1), [0.5, 0.18, 0.42]], [at("skills"), [0.60, 0.32, 0.56]], [at("skills", 1), [0.60, 0.32, 0.56]],
    [at("projects"), [0.70, 2.2, 3.0]], [at("projects", 0.25), [0.70, 2.2, 3.0]], [at("projects", 0.45), [0.36, 2.2, 3.0]], [at("projects", 1), [0.36, 2.2, 3.0]], [at("hologram"), [0.55, 0.32, 0.56]], [at("hologram", 1), [0.55, 0.32, 0.56]],
    // the black hole first; when the words get up to it, it steps back
    [at("contact", 0.04), [0.62, 0.34, 0.60]], [at("contact", 0.30), [0.74, 1.1, 1.7]], [at("contact", 1), [0.74, 1.1, 1.7]],
  ]);
  // The bottom of the screen has a planet in it while the words are at the top.
  // On a phone held sideways the words are everywhere.
  const lift = track([[cross("terminal", 0.8), 0], [at("about", 0.18), 1], [at("about", 1), 1], [cross("about", 0.6), 0]]);
  const gas = track([
    [at("home"), 2.6], [at("layers"), 2.4], [at("job0"), 2.5], [at("education"), 2.5], [at("certificates"), 2.1], [at("skills"), 2.2], [at("projects"), 2.6], [at("hologram"), 2.3], [at("contact"), 2.6],
  ]);
  const heading = track([
    [at("home"), [2.30, 0.02, 0.10]], [at("about"), [2.55, 0.05, 0.06]], [at("layers"), [2.75, 0.02, 0]], [at("job0"), [3.25, 0.08, -0.05]], [at("education"), [3.75, 0.04, 0]],
    [at("certificates"), [4.35, 0.10, 0.06]], [at("skills"), [5.0, -0.05, 0]], [at("projects"), [5.9, 0.05, 0]], [at("hologram"), [6.6, 0, 0]], [at("contact"), [6.9, 0.10, 0.10]],
  ]);
  // the light everything after the first scene is lit by: yaw, pitch
  const lightFrom = track([
    [at("about"), [-70, 34]], [at("layers"), [-64, 38]], [at("job0"), [72, 24]], [at(LAST_JOB, 1), [72, 24]], [at("education"), [-58, 26]], [at("certificates"), [74, 15]], [at("certificates", 1), [74, 15]],
    [at("skills", stop(0, 5)), [-84, 22]], [at("skills", stop(1, 5)), [-104, 26]], [at("skills", stop(2, 5)), [-72, 18]], [at("skills", stop(3, 5)), [-92, 24]], [at("skills", stop(4, 5)), [-78, 22]],
    [at("projects"), [60, 30]], [at("contact"), [36, 16]],
  ]);
  // key x, y, z from the ship, then key, cyan rim, pink rim, surroundings
  const lamp = track([
    [at("home"), [-9, 15, 13, 1.9, 2.8, 5.2, 0.62]], [at("terminal"), [-10, 14, 10, 1.9, 3.0, 4.6, 0.62]], [at("layers"), [-9, 15, 12, 1.75, 3.0, 3.4, 0.62]],
    // inside, most of what there is stands square to the lamp on the left, and would be one flat colour
    [at("layers", 0.30), [-9, 15, 12, 1.75, 1.3, 3.4, 0.80]], [at("layers", 0.90), [-9, 15, 12, 1.75, 1.3, 3.4, 0.80]], [at("layers", 1), [-9, 15, 12, 1.75, 3.0, 3.4, 0.62]],
    [at("job0"), [15, 12, 9, 2.3, 2.6, 3.0, 0.55]], [at("education"), [-14, 12, 14, 2.0, 2.2, 3.0, 0.60]], [cross("education", 0.4), [0, 9, 14, 1.0, 1.6, 1.6, 0.8]], [at("certificates"), [16, 9, 12, 2.4, 1.6, 3.6, 0.62]],
    [at("skills"), [-12, 12, 12, 1.9, 2.4, 3.0, 0.5]], [at("projects"), [12, 12, 10, 1.9, 2.4, 3.0, 0.5]], [at("contact"), [12, 9, 6, 1.4, 2.6, 5.0, 0.42]],
  ]);

  const sun = new THREE.Vector3();
  const proj = new THREE.Vector3();
  const prev = new THREE.Vector3();
  const vel = new THREE.Vector3();
  const trail = new THREE.Vector3();
  const eye = new THREE.Vector3();
  const e = new THREE.Euler(0, 0, 0, "YXZ");
  const turn = new THREE.Quaternion();
  const UP = new THREE.Vector3(0, 1, 0);
  const SIDE = new THREE.Vector3(1, 0, 0);
  const FORE = new THREE.Vector3(0, 0, -1);
  const tmp = new THREE.Vector3();
  const here = new THREE.Vector3();
  const a_ = new THREE.Color(1, 1, 1);
  const aside = {};
  let first = true;
  let push = 0;
  let bank = 0;
  let slip = 0.9; // the lamps lie best like this on the ship on the first screen
  let charge = 0;
  let warp = 0;
  let sentAt = -1;
  let contact = { charge: 0, status: "idle" };
  const offContact = onContactState((s) => {
    if (s.status === "sent" && contact.status !== "sent") sentAt = stage.clock.value;
    contact = s;
  });

  function run(t, velocity, dt, time) {
    reshape();
    const tall = route.tall;
    const intro = stage.intro;
    const wake = ramp(intro, 0.05, 0.75);
    const p = stage.pointer;

    // --- the rig ---
    const d = route.path(t);
    dolly.position.set(d[0], d[1], d[2]);
    if (first) prev.copy(dolly.position);
    vel.copy(dolly.position).sub(prev).divideScalar(dt);
    prev.copy(dolly.position);
    // nothing here may answer the wheel directly: a wheel comes in jerks
    push += (clamp(Math.abs(velocity) * 0.5, 0, 1) - push) * Math.min(1, dt * 3);
    bank += (clamp(velocity * 7, -11, 11) - bank) * Math.min(1, dt * 4);
    // A click in the menu crosses half the page at once. That is not a flight,
    // it is a jump: the light closes, the place changes, the light opens.
    const hyper = ramp(stage.leap, 0, 1);

    // --- a message on its way ---
    const since = sentAt < 0 ? -1 : time - sentAt;
    warp = since < 0 ? 0 : gate(since, 0.5, 1.5, 3.1, 4.4);
    charge += (Math.max(contact.charge * 0.8, contact.status === "sending" ? 1 : 0, warp) - charge) * Math.min(1, dt * 2.6);

    const lk = look(t);
    const hand = stage.grip.update(dt, ramp(t, 0.04, 0.42));
    camera.fov = fov(t) * (tall ? 1.12 : 1) + push * 2.5 + warp * 26 + hyper * 30 + hand.boost * 5;
    camera.position.set(p.sx * 0.35, -p.sy * 0.22 + Math.sin(time * 0.31) * 0.05, 0);
    const shake = warp * 0.006 + hand.boost * 0.0016;
    camera.rotation.set(
      -p.sy * 0.010 + lk[1] * DEG + Math.sin(time * 47) * shake,
      -p.sx * 0.014 - (tall ? 0 : lk[0]) * DEG + Math.sin(time * 39 + 2) * shake,
      Math.sin(time * 0.23) * 0.004 + p.sx * 0.004 + lk[2] * DEG
    );
    camera.updateProjectionMatrix();

    // --- light ---
    const rise = ramp(intro, 0.0, 1);
    const dawn = 1 - ramp(t, 1.62, 2.3);
    if (dawn > 0) {
      const yaw = (tall ? 6.5 : 21) * DEG;
      const lift = lerp(-15.5, tall ? -7.2 : -6.4, rise) * DEG + ramp(t, 0, 1) * 5 * DEG;
      sun.set(Math.sin(yaw) * Math.cos(lift), Math.sin(lift), -Math.cos(yaw) * Math.cos(lift));
    } else sun.set(0, 0, 0);
    if (dawn < 1) {
      const l = lightFrom(t);
      tmp.set(Math.sin(l[0] * DEG) * Math.cos(l[1] * DEG), Math.sin(l[1] * DEG), -Math.cos(l[0] * DEG) * Math.cos(l[1] * DEG));
      sun.multiplyScalar(dawn).addScaledVector(tmp, 1 - dawn).normalize();
    }

    // --- places ---
    const showWorld = t < at("layers", 0.05);
    stage.world.group.visible = showWorld;

    // --- ship ---
    const s = ship(t);
    const S = stage.ship;
    // It drops out of nowhere, a long way off, and brakes. Everything about that
    // goes by how far there is still to go.
    const ease = (1 - stage.arrive) ** 3;
    const off = 26 ** ease;
    if (S) {
      const qc = clamp((t - at("certificates")) / 0.8);
      const weave = gate(t, at("certificates"), at("certificates", 0.08), at("certificates", 0.92), at("certificates", 1));
      const wx = Math.sin(qc * Math.PI * 9) * (tall ? 0.5 : 1.1) * weave;
      const wr = Math.cos(qc * Math.PI * 9) * -13 * weave * clamp(Math.abs(velocity) * 3);
      // away with the letter, and later back again over the reader's shoulder
      const leave = since < 0 || since > 6.5 ? 0 : clamp((since - 0.9) / 1.5) ** 3;
      const back = since > 6.5 ? 1 - ramp(since, 6.5, 9.6) : 0;
      if (since > 9.6) sentAt = -1;
      S.root.visible = stage.arrive > 0 && !(t > at("hologram", 0.02) && t < at("hologram", 0.98)) && !(since >= 3 && since <= 6.5);
      S.root.position.set(
        (s[0] - s[2] * ease * (tall ? 0.19 : 0.16)) * off + p.sx * 0.12 + wx + back * 6,
        (s[1] - s[2] * ease * (tall ? 0.07 : 0.15)) * off + Math.sin(time * 0.62) * 0.09 + back * 4,
        s[2] * off - leave * 340 + back * (12 - s[2])
      );
      if (leave > 0 && stage.holeAt) {
        // straight for the middle of it, on the line that runs there from the eye
        const aim = ramp(since, 0.9, 2.1), far = S.root.position.z / stage.holeAt.z;
        S.root.position.x = lerp(S.root.position.x, stage.holeAt.x * far, aim);
        S.root.position.y = lerp(S.root.position.y, stage.holeAt.y * far, aim);
      }
      e.set(
        (s[4] + Math.sin(time * 0.47) * 0.9 - p.sy * 3.2) * DEG,
        (s[3] + p.sx * 5 + ease * 40) * DEG,
        (s[5] + Math.sin(time * 0.38) * 1.3 - p.sx * 3 + bank + ease * 74 + wr) * DEG
      );
      S.root.quaternion.setFromEuler(e);
      if (hand.roll) S.root.quaternion.multiply(turn.setFromAxisAngle(FORE, hand.roll));
      if (hand.yaw || hand.tilt) S.root.quaternion.premultiply(turn.setFromAxisAngle(UP, hand.yaw)).premultiply(turn.setFromAxisAngle(SIDE, hand.tilt));
      const k = open(t);
      const q = clamp((t - at("layers")) / 0.8);
      const home = 1 - ramp(q, 0.87, 0.97);
      const past = (i) => ramp(q, layerWindow(i)[1] - 0.035, layerWindow(i)[1] + 0.035) * home;
      aside.nose = past(0);
      aside.bus = past(1);
      aside.core = aside.gima = aside.gimb = aside.gimc = past(2);
      S.open(k, gate(q, 0.23, 0.31, 0.86, 0.97), aside);
      const on = (i) => {
        const [a, b] = layerWindow(i);
        return k * gate(q, a, a + 0.03, b - 0.03, b);
      };
      lights.ember.intensity = S.focus({ core: on(2), data: on(3) }, k);
      lights.ember.position.copy(S.root.position);
      S.update(dt, time, thrust(t) + (push * 0.7 + ease * 0.9 + warp * 2.2 + hyper + hand.boost * 1.8) * (1 - clamp(k * 4)) + charge * 0.5 * ramp(t, at("contact") - 0.2, at("contact")));
    }
    const target = S ? S.root.position : tmp.set(s[0], s[1], s[2]);
    const l = lamp(t);
    lights.key.target.position.copy(target);
    lights.rimA.target.position.copy(target);
    lights.rimB.target.position.copy(target);
    lights.key.position.set(target.x + l[0], target.y + l[1], target.z + l[2]);
    lights.key.intensity = l[3] * wake;
    lights.key.color.setRGB(0.90, 0.94, 1.0);
    lights.rimA.position.set(target.x - 16, target.y - 1, target.z - 3);
    lights.rimA.intensity = l[4] * wake;
    lights.rimB.position.copy(target).addScaledVector(sun, 30);
    lights.rimB.intensity = l[5] * lerp(0.1, 1, rise);
    lights.rimB.color.setRGB(1.0, 0.66, 0.80);
    stage.scene.environmentIntensity = l[6] * lerp(0.2, 1, wake);

    dolly.updateMatrixWorld();
    camera.updateMatrixWorld();
    camera.getWorldPosition(eye);
    if (showWorld) {
      stage.world.group.position.set(...world[tall ? 1 : 0](t));
      stage.world.update(time, sun, wake, eye);
    }

    // --- what the paint has to look at ---
    if (S) {
      const z = here.z;
      S.root.getWorldPosition(here);
      around.aCam.value.copy(eye);
      // The lamps overhead stay where they are and the ship passes so many of them
      // a second. Past a certain pace they would blink, so then they are let go.
      const pace = first ? 0 : ((here.z - z) * LAMPS) / dt;
      slip = (slip + (clamp(pace, -8, 8) - pace) * dt) % 1;
      around.aShip.value.set(here.x, here.y, here.z, here.z * LAMPS + slip);
      around.aRush.value += (ramp(Math.abs(pace), 2.5, 7) - around.aRush.value) * Math.min(1, dt * 7);
      const ball = around.aBall.value;
      const see = (at3, r, tint, rim) => {
        tmp.copy(at3).sub(here);
        const far = tmp.length();
        tmp.divideScalar(far);
        ball.set(tmp.x, tmp.y, tmp.z, Math.sqrt(1 - Math.min(0.96, (r / far) ** 2)));
        around.aBallTint.value.setRGB(...tint);
        around.aBallRim.value.setRGB(...rim);
      };
      ball.w = 2;
      if (showWorld) {
        const c = around.aRight.value; // the edge of the morning, in the colour of the lamps
        see(stage.world.group.position, stage.world.radius, [0.05 * wake, 0.11 * wake, 0.30 * wake], [c.r * 0.7 + 0.05, c.g * 0.7 + 0.08, c.b * 0.7 + 0.16]);
      }
      else if (stage.worlds && stage.worlds.group.visible) {
        const w = stage.worlds.nearest(here);
        if (w) see(w.at, w.radius, w.tint, w.rim);
      } else if (stage.orbit && stage.orbit.group.visible) see(stage.orbit.planet.position, stage.orbit.planet.radius, [0.30, 0.10, 0.26], [0.9, 0.35, 0.8]);
      around.aBallSun.value.copy(sun);
      around.aHoop.value.w = 0;
      if (stage.flight && t > at("layers", 1) && t < at("education")) {
        let near = 1e9;
        for (let i = 0; i < GATES.length; i++) {
          const g = route.gate(i);
          const far = Math.abs(g[2] - here.z);
          if (far > near) continue;
          near = far;
          around.aHoop.value.set(g[0], g[1], g[2], 8.2);
          around.aHoopTint.value.copy(stage.flight.tone(i)).multiplyScalar(3.2 * ramp(far, 120, 10));
        }
      }
      // The visitor holds a lamp: it is wherever the pointer is, a little way in
      // front of the ship.
      tmp.set(p.sx, -p.sy, 0.5).unproject(camera).sub(eye).normalize();
      const far = here.distanceTo(eye);
      tmp.multiplyScalar(Math.max(2, far - 5)).add(eye).sub(here).normalize();
      around.aLamp.value.set(tmp.x, tmp.y, tmp.z, stage.coarse ? 0 : 0.9 * wake);
      around.aLampTint.value.copy(a_);
      around.aStudio.value = wake;
    }

    // Whatever is on its way in is there well before anybody looks for it, and
    // comes out of the sky; whatever is on its way out goes back into it.
    let flash = 0;
    if (stage.flight) {
      const k = ramp(t, at("layers", 0.86), at("job0", 0.12)) * born(stage.flight, time);
      const on = k > 0 && d[2] > GATES[GATES.length - 1] - 150;
      stage.flight.group.visible = on;
      if (on) flash = stage.flight.update(time, d[2], d[2] + s[2], k);
    }
    if (stage.station) {
      const k = ramp(t, at(LAST_JOB) - 0.28, at(LAST_JOB, 0.75)) * born(stage.station, time);
      const on = k > 0 && t < at("certificates", 0.12);
      stage.station.group.visible = on;
      if (on) stage.station.update(time, k);
    }
    if (stage.orbit) {
      const k = ramp(t, at("education", 0.35), at("education", 1)) * (1 - ramp(t, at("certificates", 0.97), at("skills", 0.02))) * born(stage.orbit, time);
      const on = k > 0;
      stage.orbit.group.visible = on;
      stage.cert = on ? stage.orbit.update(time, dt, sun, camera, stage.hover, k) : -1;
    }
    if (stage.worlds) {
      const on = t > at("certificates", 0.1) && t < at("projects", 0.12);
      stage.worlds.group.visible = on;
      if (on) stage.worlds.update(time, eye, camera);
    }
    if (stage.screens) {
      const on = t > at("projects", 0.80) && t < at("contact", 0.1);
      stage.screens.group.visible = on;
      if (on) stage.screens.update(time, dt, d[2]);
    }
    const hole = stage.hole;
    if (hole) {
      const k = ramp(t, at("hologram", 0.93), at("contact", 0.04)) * born(hole, time);
      hole.mesh.visible = k > 0.002;
      if (hole.mesh.visible) {
        // It is there from the first, only very small: space has to start to
        // bend from nothing, or every star behind it is seen twice.
        const scale = (tall ? 6.2 : 7.4) * Math.max(0.03, k);
        const at3 = (stage.holeAt = stage.holeAt || new THREE.Vector3());
        at3.set(tall ? 6 : 112, tall ? 96 : 44, HOLE_Z - d[2]);
        at3.z += warp * 150;
        hole.uniforms.uEye.value.copy(at3).multiplyScalar(-1 / scale).add(tmp.set(p.sx * 0.05, 0, 0));
        // seen from a little above the plane, however high it hangs
        const tip = Math.tan(Math.atan2(at3.y, -at3.z) + (tall ? 0.155 : 0.115) + Math.sin(time * 0.07) * 0.02);
        hole.uniforms.uAxis.value.set(-0.30, 1, tip).normalize();
        // on a phone the words end up in front of it, and it burns brighter than they do
        hole.uniforms.uDim.value = tall ? 1 - 0.68 * ramp(t, at("contact", 0.10), at("contact", 0.45)) : 1;
        hole.uniforms.uShow.value = ramp(k, 0, 0.4);
        hole.uniforms.uCharge.value = charge;
        hole.update(dt);
      }
    }

    // --- sky ---
    const a = accent(t);
    trail.copy(vel).multiplyScalar(0.020 * (1 + push * 1.6));
    trail.z -= warp * 60 + hyper * 60 * stage.leapWay;
    const len = trail.length();
    const most = 24 + warp * 60 + hyper * 44;
    if (len > most) trail.multiplyScalar(most / len);
    const h = heading(t);
    const lit = showWorld ? 1 - ramp(t, 1.62, 2.1) : 0;
    sky.update({
      time, dt, camera, trail, tint: a, px: stage.px, sun,
      yaw: h[0], pitch: h[1], roll: h[2], sunGain: lit,
      covered: !!hole && hole.mesh.visible && hole.uniforms.uShow.value >= 1,
      gas: gas(t) * lerp(0.35, 1, wake) * (1 - warp * 0.7) * (1 - hyper * 0.6),
      dustGain: (0.55 + push * 1.4 + warp * 4 + hyper * 3.6) * (1 - ramp(t, at("projects"), at("projects", 0.1)) * (1 - ramp(t, at("projects", 0.9), at("projects", 1))) * 0.5),
      starGain: lerp(0.4, 1, wake) * (1 - warp * 0.6), tintAmount: 0.05,
    });

    // --- grade ---
    const u = post.uniforms;
    const rush = clamp(vel.length() / 620 - 0.12);
    u.uSpeed.value = clamp(Math.max(push * 0.45, rush * 0.8, warp, hyper));
    u.uLeap.value.set(hyper, stage.leapWay);
    u.uBloom.value = 0.20 + warp * 0.12;
    u.uExposure.value = 1.12;
    u.uFade.value = ramp(intro, 0, 0.12);
    u.uVignette.value = 0.55;
    // the ship has gone in: what comes back out
    const burst = since < 2.35 ? 0 : clamp((since - 2.35) / 2.1);
    if (burst > 0 && burst < 1 && stage.holeAt) {
      tmp.copy(stage.holeAt).applyMatrix4(dolly.matrixWorld).project(camera);
      u.uBurst.value.set(tmp.x * 0.5 + 0.5, tmp.y * 0.5 + 0.5, burst);
    } else u.uBurst.value.z = 0;
    u.uRim.value = flash * (tall ? 0.26 : 0.42);
    if (burst > 0 && burst < 1) u.uFlashTint.value.setRGB(1.0, 0.22, 0.78);
    else if (flash > 0) u.uFlashTint.value.copy(stage.flight.tint);
    const sc = (tall ? scrimTall : scrimWide)(t);
    const quiet = 1 - warp * 0.8;
    u.uLift.value.z = tall || window.innerHeight < 520 ? 0 : lift(t) * 0.8;
    u.uScrimAmount.value = sc[0] * quiet;
    if (tall && t < at("terminal", 0.2)) {
      // the first screen of a phone is the other way up: words above, ship below
      const flip = 1 - ramp(t, at("home", 0.9), at("terminal", 0.2));
      u.uScrim.value.set(0, -1, -0.56, -0.24);
      u.uScrimAmount.value = 0.74 * flip * quiet;
    } else if (tall) u.uScrim.value.set(0, 1, sc[1], sc[2]);
    else u.uScrim.value.set(1, 0, sc[1], sc[2]);

    sky.words(u.uScrim.value, u.uScrimAmount.value);

    proj.copy(sun).multiplyScalar(3000).add(eye).project(camera);
    let glare = 0;
    if (proj.z < 1 && lit > 0) {
      glare = lit * (1 - ramp(Math.max(Math.abs(proj.x), Math.abs(proj.y)), 0.96, 1.0));
    }
    u.uSun.value.set(proj.x * 0.5 + 0.5, proj.y * 0.5 + 0.5, glare);

    // --- things on the page that point at things out here ---
    if (S && t > at("layers", 0.1) && t < at("layers", 1)) {
      const q = clamp((t - at("layers")) / 0.8);
      LAYERS.forEach((name, i) => {
        const el = getAnchor(name);
        if (!el) return;
        const [w0, w1] = layerWindow(i);
        const on = gate(q, w0, w0 + 0.035, w1 - 0.035, w1);
        el.style.opacity = on.toFixed(3);
        if (on < 0.01) return;
        tmp.set(...ANCHOR[name]);
        S.root.localToWorld(tmp).project(camera);
        el.style.transform = `translate3d(${((tmp.x * 0.5 + 0.5) * stage.width).toFixed(1)}px, ${((0.5 - tmp.y * 0.5) * stage.height).toFixed(1)}px, 0)`;
      });
    }
    first = false;
  }
  run.dispose = () => offContact();
  run.route = () => route;
  // one more place is finished
  run.place = lay;
  // somewhere else on the trip, without having flown there
  run.reset = () => {
    first = true;
    push = bank = 0;
  };
  return run;
}
