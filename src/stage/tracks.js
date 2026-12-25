// The running order, and nothing else. This file is read by the page as well as
// by the scenes, so it must never import three.js: that would drag the whole
// engine in front of the first line of text.
import { EXPERIENCE } from "../data/experience.js";

export const JOBS = EXPERIENCE.map((_, i) => `job${i}`);
export const LAST_JOB = JOBS[JOBS.length - 1];

// Order of the data-track elements on the page.
export const TRACKS = [
  "home", "terminal", "about", "layers", ...JOBS,
  "education", "certificates", "skills", "projects", "hologram", "contact",
];

// The share of every unit of time an act has the screen to itself. The rest is
// the hand-over, when it is leaving and the next one is arriving.
export const HOLD = 0.8;

// p runs 0..1 over the part of an act where it has the screen to itself
export const at = (name, p = 0) => TRACKS.indexOf(name) + p * HOLD;
// and q over the hand-over to the next one
export const cross = (name, q = 0) => TRACKS.indexOf(name) + HOLD + q * (1 - HOLD);
// the point of an evenly divided act at which stop k of n is squarely in view
export const stop = (k, n) => (k + 0.5) / n;

// The four things the ship is made of, in the order a request meets them.
export const LAYERS = ["nose", "bus", "core", "data"];
export const layerWindow = (i) => [0.27 + i * 0.158, 0.27 + (i + 1) * 0.158];

// Certificates: how far apart the satellites are, and how far in front of one
// it is read from.
export const PLATES = 18;
export const PLATE_STEP = 24;
export const plateStop = (i) => (1 + i * PLATE_STEP) / (PLATES * PLATE_STEP + 10);
