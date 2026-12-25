// Thins, quantises and meshopt-compresses the raw exports from tools/blender.
//
//   node tools/pack.mjs IN.glb[@error][+IN2.glb[@error]...] OUT.glb [--error=0.0004] [--normals=12]
//
// Several models go into one file, side by side under one root, each thinned by
// as much as a thing of its size can stand.
//
// The gltf-transform packages are a build-time convenience and deliberately not
// in package.json: the packed files are what the site ships.
import { statSync } from "node:fs";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

const root = process.env.PACK_MODULES || process.cwd();
const need = createRequire(pathToFileURL(`${root}/package.json`));
const load = (name) => import(pathToFileURL(need.resolve(name)).href);

const { NodeIO, PropertyType } = await load("@gltf-transform/core");
const { ALL_EXTENSIONS } = await load("@gltf-transform/extensions");
const { dedup, prune, weld, quantize, reorder, meshopt, mergeDocuments, unpartition } = await load("@gltf-transform/functions");
const { MeshoptEncoder, MeshoptSimplifier } = await load("meshoptimizer");
await MeshoptEncoder.ready;
await MeshoptSimplifier.ready;

const [, , input, output, ...rest] = process.argv;
const opt = Object.fromEntries(rest.map((a) => a.replace(/^--/, "").split("=")));
const error = +(opt.error || 0);
const bits = +(opt.normals || 9);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ "meshopt.encoder": MeshoptEncoder });
// A flat wing does not need a triangle every four centimetres. What may go is
// decided by how far the surface, its reflections and its shadows would move.
function fewer(p, idx, error) {
  const pos = p.getAttribute("POSITION");
  const nor = p.getAttribute("NORMAL");
  const col = p.getAttribute("COLOR_0");
  const n = pos.getCount();
  const P = new Float32Array(n * 3);
  const A = new Float32Array(n * 5);
  const e = [];
  const rgba = [];
  for (let i = 0; i < n; i++) {
    P.set(pos.getElement(i, e), i * 3);
    A.set(nor.getElement(i, e), i * 5);
    if (col) {
      col.getElement(i, rgba);
      A[i * 5 + 3] = rgba[0];
      A[i * 5 + 4] = rgba[2];
    }
  }
  const [out] = MeshoptSimplifier.simplifyWithAttributes(idx, P, 3, A, 5, [0.5, 0.5, 0.5, 0.05, 0.02], null, 3, error, ["ErrorAbsolute", "LockBorder"]);
  return new Uint32Array(out);
}
const inputs = input.split("+").map((v) => {
  const [file, e] = v.split("@");
  return { file, error: e === undefined ? error : +e };
});
let doc;
for (const { file, error } of inputs) {
  const next = await io.read(file);
  // materials are only names here, and look alike to anything that compares them
  await next.transform(dedup({ propertyTypes: [PropertyType.ACCESSOR, PropertyType.MESH] }), prune({ keepAttributes: true }), weld());
  if (error) {
    let before = 0;
    let after = 0;
    for (const m of next.getRoot().listMeshes()) for (const p of m.listPrimitives()) {
      const idx = new Uint32Array(p.getIndices().getArray());
      const out = fewer(p, idx, error);
      before += idx.length / 3;
      after += out.length / 3;
      p.getIndices().setArray(out);
    }
    console.log(`${file}: ${before} -> ${after} triangles`);
    await next.transform(prune({ keepAttributes: true }), weld());
  }
  if (doc) mergeDocuments(doc, next);
  else doc = next;
}
if (inputs.length > 1) {
  const [scene, ...more] = doc.getRoot().listScenes();
  const [home] = scene.listChildren();
  for (const s of more) {
    for (const top of s.listChildren()) {
      for (const child of top.listChildren()) home.addChild(child);
      top.dispose();
    }
    s.dispose();
  }
  await doc.transform(unpartition());
}
await doc.transform(
  reorder({ encoder: MeshoptEncoder, target: "size" }),
  quantize({ quantizePosition: 14, quantizeNormal: bits, quantizeColor: 8, quantizeTexcoord: 12 }),
  meshopt({ encoder: MeshoptEncoder, level: "high", quantizePosition: 14, quantizeNormal: bits, quantizeColor: 8 })
);
await io.write(output, doc);
let tri = 0, vert = 0;
for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) {
  tri += p.getIndices().getCount() / 3;
  vert += p.getAttribute("POSITION").getCount();
}
console.log(`${output}: ${(inputs.reduce((n, f) => n + statSync(f.file).size, 0) / 1024).toFixed(0)} KB -> ${(statSync(output).size / 1024).toFixed(0)} KB, ${tri} tris, ${vert} verts, ${doc.getRoot().listNodes().length} nodes`);
