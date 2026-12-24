// Encodes the Blender panorama for the web.
//
//   node tools/pack-sky.mjs nebula.png public/models
//
// Nearly all of a night sky lives in the bottom tenth of an 8-bit range, which
// is where lossy formats throw detail away first and where banding shows. The
// picture is stored with a cube-root curve instead of the usual one, and the
// shader undoes it.
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

const root = process.env.PACK_MODULES || process.cwd();
const sharp = createRequire(pathToFileURL(`${root}/package.json`))("sharp");
const [, , src, out] = process.argv;

const { data, info } = await sharp(src, { limitInputPixels: false }).removeAlpha().toColourspace("rgb16").raw({ depth: "ushort" }).toBuffer({ resolveWithObject: true });
const px = new Uint16Array(data.buffer, data.byteOffset, data.byteLength / 2);
const curve = new Float32Array(65536);
for (let i = 0; i < 65536; i++) {
  const s = i / 65535;
  const lin = s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  curve[i] = Math.pow(lin, 1 / 3) * 255;
}
const buf = Buffer.alloc(px.length);
for (let i = 0; i < px.length; i++) buf[i] = Math.max(0, Math.min(255, Math.floor(curve[px[i]] + Math.random())));
const img = () => sharp(buf, { raw: { width: info.width, height: info.height, channels: 3 }, limitInputPixels: false });
for (const [name, w, q] of [["nebula.webp", 4096, 88], ["nebula-s.webp", 2048, 86]]) {
  const r = await img().resize(w).webp({ quality: q, effort: 6, smartSubsample: true }).toFile(`${out}/${name}`);
  console.log(name, `${(r.size / 1024).toFixed(0)} KB`);
}
