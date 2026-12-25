// Draws everything in src/assets/sky: the nebula, the planets and their weather.
// And the lettering on the ship, which needs the site to be running for its fonts.
//
//   node tools/bake/darkroom.mjs [name ...] [--out=DIR] [--scale=0.25]
//
// These take a graphics chip from twenty seconds to ten minutes each, so they
// are drawn here, once, and not in front of a visitor. Nothing in them comes
// from a photograph. Without a name all of them are drawn; --scale makes a small
// one quickly, to look at.
//
// sharp is a build-time convenience and deliberately not in package.json: point
// PACK_MODULES at a folder that has it.
import { mkdirSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { open } from "./browser.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const sharp = createRequire(pathToFileURL(`${process.env.PACK_MODULES || process.cwd()}/package.json`))("sharp");
const flags = process.argv.slice(2);
const opt = Object.fromEntries(flags.filter((a) => a.startsWith("--")).map((a) => a.slice(2).split("=")));
const scale = +(opt.scale || 1);
const folder = opt.out || join(here, "../../src/assets/sky");
mkdirSync(folder, { recursive: true });

// One picture for big screens and one of half the size for phones. Most are
// grey: a picture format is careful with brightness and careless with colour,
// so three layers go into three grey pictures instead of into one coloured one.
const save = async (picture, name, quality, width, phone) => {
  const { raw, w, h, ch } = picture;
  const make = async (size, file) => {
    let s = sharp(raw, { raw: { width: w, height: h, channels: ch } }).resize({ width: Math.round(size * scale), withoutEnlargement: true });
    if (ch === 1) s = s.toColourspace("b-w");
    await s.webp({ quality, effort: 6, smartSubsample: ch === 3 }).toFile(join(folder, file));
    return `${file} ${Math.round(statSync(join(folder, file)).size / 1024)} KB`;
  };
  console.log(await make(width, `${name}.webp`), "|", phone ? await make(phone, `${name}-s.webp`) : "");
};
const all = (list) => async (got) => {
  for (const [from, ...how] of list) await save(got[from], ...how);
};

// The last touch: a little more colour, the dark a little darker, and dice so
// that a gradient this dark does not turn into steps. Stored as a cube root.
function grade(px) {
  const dec = Float32Array.from({ length: 256 }, (_, i) => (i / 255) ** 3);
  const enc = Float32Array.from({ length: 65537 }, (_, i) => Math.cbrt(i / 65536) * 255);
  const curve = Float32Array.from({ length: 4097 }, (_, i) => (i ? Math.min(3, (i / 4096 / 0.16) ** 0.22) : 0));
  let dice = 1;
  for (let i = 0; i < px.length; i += 3) {
    const c = [dec[px[i]], dec[px[i + 1]], dec[px[i + 2]]];
    const grey = c[0] * 0.35 + c[1] * 0.4 + c[2] * 0.25;
    const k = curve[(Math.max(...c) * 4096) | 0];
    dice = (dice * 16807) % 2147483647;
    for (let j = 0; j < 3; j++) {
      const v = Math.max(0, grey + (c[j] - grey) * 1.25) * k;
      px[i + j] = Math.min(255, enc[Math.min(65536, (v * 65536) | 0)] + dice / 2147483647);
    }
  }
  return px;
}

// A band all the way round, sharp, cut into eight so that only the part ahead
// has to be there; and the whole ball of the sky once, small.
async function sky(got) {
  const { w, h } = got["band-0"];
  const wide = { width: w * 4, height: h, channels: 3 };
  const strips = [0, 1, 2, 3].map((k) => ({ input: got[`band-${k}`].raw, raw: { width: w, height: h, channels: 3 }, left: k * w, top: 0 }));
  const band = grade(await sharp({ create: { ...wide, background: "#000" } }).composite(strips).removeAlpha().raw().toBuffer());
  const half = await sharp(band, { raw: wide }).resize(w * 2, h >> 1).raw().toBuffer();
  const cut = (data, W, H, i, file) =>
    sharp(data, { raw: { width: W, height: H, channels: 3 } }).extract({ left: (i * W) / 8, top: 0, width: W / 8, height: H }).webp({ quality: 82, effort: 6, smartSubsample: true }).toFile(join(folder, file));
  await Promise.all(Array.from({ length: 8 }, (_, i) => Promise.all([cut(band, w * 4, h, i, `gas-${i}.webp`), cut(half, w * 2, h >> 1, i, `gas-${i}-s.webp`)])));
  grade(got.whole.raw);
  await save(got.whole, "gas", 82, 2048);
}

const gas = { seed: 8, gain: 0.42, bite: 0.6 };
const world = (kind, more) => [["home.js", "worlds.js"], { kind, size: 3072, ...more }];
const JOBS = {
  home: [[[["home.js"], { size: 2048, seed: 5, sky: 4 }]], all([["home-cloud", "home-cloud", 72, 2048, 1024], ["home-lamps", "home-lamps", 80, 3072, 1536], ["home-land", "home-land", 74, 2048, 1024]])],
  isles: [[world("isles")], all([["world-isles", "isles", 70, 3072, 1536]])],
  weather: [[world("sky", { seed: 6 })], all([["world-sky", "weather", 58, 3072, 1536]])],
  crust: [[world("crust")], all([["world-heat", "heat", 58, 3072, 1536], ["world-crust", "crust", 66, 3072, 1536]])],
  town: [[world("town")], all([["world-town", "town", 62, 3072, 1536], ["world-roofs", "roofs", 56, 2048, 1024]])],
  strata: [[[["giants.js"], { kind: "data", size: 3072, n: 4, stir: 0.075, change: 0.3 }]], all([["giant-data", "strata", 68, 3072, 1536]])],
  giant: [[[["giants.js"], { kind: "ring", size: 4096, n: 4, stir: 0.115, grain: 3.4, change: 0.35 }]], all([["giant-ring", "giant", 66, 4096, 2048]])],
  gas: [[
    ...[0, 1, 2, 3].map((k) => [["nebula.js"], { ...gas, w: 2048, h: 1638, u0: k / 4, u1: (k + 1) / 4, step: 0.013, over: 1.5, name: `band-${k}` }]),
    [["nebula.js"], { ...gas, w: 2048, h: 1024, lat: 90, step: 0.018, name: "whole" }],
  ], sky],
  marks: [[[["marks.js"], {}, process.env.SITE || "http://localhost:5173/"]], async ({ marks }) => {
    const file = join(opt.out || join(here, "../../src/assets/models"), "marks.webp");
    await sharp(marks.raw, { raw: { width: marks.w, height: marks.h, channels: 1 } }).toColourspace("b-w").webp({ quality: 92, effort: 6 }).toFile(file);
  }],
  // how much of a star the gas in front of it lets through
  veil: [[[["nebula.js"], { ...gas, w: 1024, h: 512, lat: 90, step: 0.018, veil: 1, name: "veil" }]], async ({ veil }) => {
    await save({ ...veil, raw: veil.raw.filter((_, i) => i % 3 === 0), ch: 1 }, "gas-veil", 70, 1024);
  }],
};

const wanted = flags.filter((a) => !a.startsWith("--"));
for (const name of wanted.length ? wanted : Object.keys(JOBS)) {
  if (!JOBS[name]) throw new Error(`no picture called ${name}. there are: ${Object.keys(JOBS).join(", ")}`);
  const [draws, develop] = JOBS[name];
  const got = {};
  for (const [files, how, where] of draws) {
    const from = Date.now();
    const page = await open(where);
    try {
      for (const f of ["lib.js", ...files]) await page.ev(readFileSync(join(here, f), "utf8"));
      const less = Object.fromEntries(Object.entries(how).map(([k, v]) => [k, k === "size" || k === "w" || k === "h" ? Math.round((v * scale) / 8) * 8 : v]));
      for (const { name: id, size, w, h, ch } of await page.ev(`go(${JSON.stringify(less)})`)) {
        const parts = [];
        for (let at = 0; at < size; at += 3 << 20) parts.push(Buffer.from(await page.ev(`B.slice(${JSON.stringify(id)}, ${at}, ${3 << 20})`), "base64"));
        got[id] = { raw: Buffer.concat(parts), w, h, ch };
        console.log(`${id} ${w}x${h} in ${Math.round((Date.now() - from) / 1000)} s`);
      }
    } finally {
      await page.close();
    }
  }
  await develop(got);
}
