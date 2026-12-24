// Quantises and meshopt-compresses the raw exports from tools/blender.
//
//   node tools/pack.mjs IN.glb OUT.glb
//
// The gltf-transform packages are a build-time convenience and deliberately not
// in package.json: the packed files are what the site ships.
import { statSync } from "node:fs";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

const root = process.env.PACK_MODULES || process.cwd();
const need = createRequire(pathToFileURL(`${root}/package.json`));
const load = (name) => import(pathToFileURL(need.resolve(name)).href);

const { NodeIO } = await load("@gltf-transform/core");
const { ALL_EXTENSIONS } = await load("@gltf-transform/extensions");
const { dedup, prune, weld, quantize, reorder, meshopt } = await load("@gltf-transform/functions");
const { MeshoptEncoder } = await load("meshoptimizer");
await MeshoptEncoder.ready;

const [, , input, output] = process.argv;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.encoder": MeshoptEncoder });
const doc = await io.read(input);
await doc.transform(
  dedup(),
  prune({ keepAttributes: true }),
  weld(),
  reorder({ encoder: MeshoptEncoder, target: "size" }),
  quantize({ quantizePosition: 14, quantizeNormal: 9, quantizeColor: 8, quantizeTexcoord: 12 }),
  meshopt({ encoder: MeshoptEncoder, level: "high", quantizePosition: 14, quantizeNormal: 9, quantizeColor: 8 })
);
await io.write(output, doc);
let tri = 0, vert = 0;
for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) {
  tri += p.getIndices().getCount() / 3;
  vert += p.getAttribute("POSITION").getCount();
}
console.log(`${output}: ${(statSync(input).size / 1024).toFixed(0)} KB -> ${(statSync(output).size / 1024).toFixed(0)} KB, ${tri} tris, ${vert} verts, ${doc.getRoot().listNodes().length} nodes`);
