import * as THREE from "three";

// What the graphics driver puts off until it is asked: building programs,
// taking pictures and triangles over, making up its mind about how to draw them.
// Whatever is drawn for the first time in front of somebody has been through
// here before, out of sight, one thing at a time.

export const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

// Asking the driver anything while it still has work to do stops this thread
// until the work is done. So: wait, without asking.
export async function settle(renderer, every = 12) {
  const gl = renderer.getContext();
  const mark = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  gl.flush();
  do await sleep(every);
  while (mark && !gl.isContextLost() && gl.getSyncParameter(mark, gl.SYNC_STATUS) !== gl.SIGNALED);
  if (mark) gl.deleteSync(mark);
}

const programsOf = (renderer, materials) => {
  const found = new Set();
  for (const m of materials) {
    const { programs } = renderer.properties.get(m);
    if (programs) programs.forEach((p) => found.add(p));
  }
  return found;
};

// The driver builds programs beside everything else. Resolves when it is done
// with these, without ever standing in its way.
export async function built(renderer, materials, { every = 8, ask = null } = {}) {
  await settle(renderer, every);
  const gl = renderer.getContext();
  for (const program of programsOf(renderer, materials)) {
    if (ask) await ask();
    while (!gl.isContextLost() && !program.isReady()) {
      await sleep(every * 2);
      if (ask) await ask();
    }
    // the names of all its numbers, which three.js would look up at the first use
    if (ask) await ask();
    if (gl.isContextLost()) return;
    program.getUniforms();
    program.getAttributes();
  }
}

export const compiled = (renderer, what, camera, scene) => built(renderer, renderer.compile(what, camera, scene));

const texturesOf = (materials) => {
  const found = new Set();
  const take = (v) => v && v.isTexture && !v.isRenderTargetTexture && v.image && found.add(v);
  for (const m of materials) {
    Object.values(m).forEach(take);
    Object.values({ ...m.uniforms, ...m.userData.u }).forEach((u) => take(u.value));
  }
  return found;
};

// a layer that only the eye in here can see, and one that nobody can
const SEEN_HERE = 30;
const NOWHERE = 31;

// hurry: whether nobody would mind a few frames that come late
export function createRehearsal(renderer, scene, camera, lights, hurry) {
  const eye = new THREE.PerspectiveCamera(40, 1, 0.25, 4000);
  eye.layers.set(SEEN_HERE);
  // of the same kind as the one everybody gets to see, or the driver would
  // start all over again for that
  const plate = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType, samples: 4 });
  lights.forEach((l) => l.layers.enable(SEEN_HERE));
  const met = new Set();

  // one thing, drawn once, by itself; or with whatever else throws a shadow
  function look(o, shadows = null) {
    const above = [];
    for (let p = o; p; p = p.parent) {
      above.push([p, p.visible]);
      p.visible = true;
    }
    const { frustumCulled, count } = o;
    (shadows || [o]).forEach((one) => one.layers.set(SEEN_HERE));
    o.frustumCulled = false;
    if (o.isInstancedMesh) o.count = Math.max(1, count);
    const { shadowMap } = renderer;
    const target = renderer.getRenderTarget();
    shadowMap.autoUpdate = !!shadows;
    renderer.setRenderTarget(plate);
    renderer.render(scene, eye);
    renderer.setRenderTarget(target);
    shadowMap.autoUpdate = true;
    (shadows || [o]).forEach((one) => one.layers.set(NOWHERE));
    o.frustumCulled = frustumCulled;
    if (o.isInstancedMesh) o.count = count;
    above.forEach(([p, was]) => (p.visible = was));
  }

  return {
    // Everything under root is made ready, hung on `where`, and only then can be
    // seen. ask: whom to ask for time, as in pace.js.
    async prepare(root, where, ask) {
      const things = [];
      root.traverse((o) => {
        if (!o.material) return;
        things.push(o);
        o.layers.set(NOWHERE);
      });
      const { visible } = root;
      root.visible = false;
      where.add(root);

      const materials = new Set();
      const kinds = new Set();
      for (const o of things) {
        const kind = `${o.material.id}|${!!o.isInstancedMesh}`;
        if (kinds.has(kind)) continue;
        kinds.add(kind);
        materials.add(o.material);
        await ask();
        renderer.compile(o, camera, scene);
      }
      // the shadow is drawn with a program of its own; three.js finds it by what it does
      const casts = renderer.shadowMap.enabled ? things.filter((o) => o.castShadow) : [];
      const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.BackSide });
      if (casts.length) {
        await ask();
        renderer.compile(new THREE.Mesh(casts[0].geometry, depth), camera, scene);
        materials.add(depth);
      }
      await built(renderer, materials, { every: 12, ask });

      for (const t of texturesOf(materials)) {
        await ask(true);
        renderer.initTexture(t);
      }
      const seen = new Set();
      for (const o of things) {
        const kind = `${o.geometry.id}|${o.material.id}`;
        if (seen.has(kind)) continue;
        seen.add(kind);
        const program = renderer.properties.get(o.material).currentProgram;
        const first = !met.has(program);
        met.add(program);
        await ask(first);
        if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
        look(o);
        if (first && !hurry()) await settle(renderer);
      }
      if (casts.length) {
        await ask(true);
        look(casts[0], casts);
        await settle(renderer);
      }
      depth.dispose();
      await ask();
      root.visible = visible;
      things.forEach((o) => o.layers.set(0));
    },
    dispose() {
      plate.dispose();
    },
  };
}
