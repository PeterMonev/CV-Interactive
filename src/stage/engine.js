import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { baked, bakeGrain, bakeWisps } from "./bake.js";
import { createPost } from "./post.js";
import { createSky } from "./sky.js";
import { createShip } from "./ship.js";
import { createHomeWorld } from "./planet.js";
import { createTimeline, clamp, ramp } from "./timeline.js";
import { createScript } from "./script.js";
import { dress } from "./props.js";
import { picture } from "./picture.js";
import { stageTick } from "./copy.js";
import { createFlight } from "./acts/flight.js";
import { createOrbit } from "./acts/orbit.js";
import { createWorlds } from "./acts/worlds.js";
import { createScreens } from "./acts/screens.js";
import { createHole } from "./acts/hole.js";

// One canvas behind the whole page.
//
// There used to be eleven, each with its own context, its own loop and its own
// idea of what colour cyan was. A browser allows sixteen and takes them back
// without asking; this asks for one.

const GAS = { big: "/models/nebula.webp", small: "/models/nebula-s.webp" };

export function createStage(container, { onReady, onLost, onBroken } = {}) {
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  const small = coarse || window.innerWidth < 760;

  const renderer = new THREE.WebGLRenderer({
    antialias: false, alpha: false, depth: false, stencil: false, powerPreference: "high-performance",
  });
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // the grade does its own encoding
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.autoClear = false;
  renderer.setClearColor(0x000000, 1);
  renderer.debug.checkShaderErrors = import.meta.env.DEV; // three round trips to the driver per program
  renderer.shadowMap.enabled = !small;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const canvas = renderer.domElement;
  container.appendChild(canvas);

  const scene = new THREE.Scene();
  const dolly = new THREE.Group();
  const camera = new THREE.PerspectiveCamera(40, 1, 0.25, 4000);
  dolly.add(camera);
  scene.add(dolly);

  const clock = { value: 0 };
  const grainTarget = bakeGrain(renderer);
  const grain = grainTarget.texture;
  const post = createPost(renderer, { samples: 4, levels: small ? 5 : 6, edges: !small });
  const wispTarget = bakeWisps(renderer, small ? 512 : 1024);
  const sky = createSky(renderer, wispTarget.texture, { small });
  scene.add(sky.group);

  // --- light -------------------------------------------------------------
  const key = new THREE.DirectionalLight(0xffffff, 3);
  const rimA = new THREE.DirectionalLight(0x00c8ff, 2);
  const rimB = new THREE.DirectionalLight(0xff2fa8, 2);
  dolly.add(key, key.target, rimA, rimA.target, rimB, rimB.target);
  if (!small) {
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    const c = key.shadow.camera;
    c.left = c.bottom = -7;
    c.right = c.top = 7;
    c.near = 1;
    c.far = 60;
    key.shadow.bias = -0.0006;
    key.shadow.normalBias = 0.02;
    key.shadow.radius = 3;
  }

  // What the hull reflects: the same sky, plus the strip lights every car
  // advert is lit with.
  const pmrem = new THREE.PMREMGenerator(renderer);
  let envTarget = null;
  function buildEnvironment(gas) {
    const s = new THREE.Scene();
    const box = (hex, gain, w, h, pos) => {
      const c = new THREE.Color(hex).multiplyScalar(gain);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide }));
      m.position.set(...pos);
      m.lookAt(0, 0, 0);
      s.add(m);
    };
    const back = new THREE.Mesh(
      new THREE.SphereGeometry(60, 48, 24),
      gas
        ? new THREE.ShaderMaterial({
            side: THREE.BackSide,
            uniforms: { tGas: { value: gas } },
            vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
            fragmentShader: "varying vec2 vUv; uniform sampler2D tGas; void main() { vec3 g = texture2D(tGas, vUv).rgb; gl_FragColor = vec4(g * g * g * 3.4 + 0.004, 1.0); }",
          })
        : new THREE.MeshBasicMaterial({ color: 0x0b1030, side: THREE.BackSide })
    );
    s.add(back);
    box(0xe8f1ff, 9, 26, 5, [0, 26, 4]);
    box(0xe8f1ff, 4, 3, 30, [-15, 22, -6]);
    box(0x00c2ff, 9, 5, 30, [-27, 3, 5]);
    box(0xff2aa4, 9, 5, 30, [27, 1, 7]);
    box(0x6a35ff, 3.2, 34, 18, [0, -27, 0]);
    box(0xffffff, 4, 12, 2.4, [0, 6, 28]);
    const next = pmrem.fromScene(s, 0.018, 0.1, 100);
    s.traverse((o) => {
      if (o.isMesh) {
        o.geometry.dispose();
        o.material.dispose();
      }
    });
    if (envTarget) envTarget.dispose();
    envTarget = next;
    scene.environment = next.texture;
  }

  // --- cast --------------------------------------------------------------
  const world = createHomeWorld(renderer, grain, { small });
  scene.add(world.group);

  const stage = {
    renderer, scene, dolly, camera, clock, grain, post, sky, world, small, coarse, wisps: wispTarget.texture,
    lights: { key, rimA, rimB }, ship: null,
    pointer: { x: 0, y: 0, sx: 0, sy: 0 }, intro: 0, hover: -1, cert: -1, width: 1, height: 1, px: 1,
  };

  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);
  let dead = false;

  function texturesOf(act) {
    const found = new Set();
    const take = (v) => v && v.isTexture && !v.isRenderTargetTexture && v.image && found.add(v);
    act.traverse((o) => {
      if (!o.material) return;
      for (const m of [].concat(o.material)) {
        Object.values(m).forEach(take);
        if (m.uniforms) Object.values(m.uniforms).forEach((u) => take(u.value));
      }
    });
    return found;
  }

  // Draws one piece of an act once, eight pixels wide, where nobody can see it.
  const tiny = new THREE.WebGLRenderTarget(8, 8, { type: THREE.HalfFloatType, samples: 4 });
  function rehearse(act, piece) {
    const was = [];
    const set = (o, seen) => {
      was.push([o, o.visible, o.frustumCulled]);
      o.visible = seen;
      o.frustumCulled = false;
    };
    set(act, true);
    if (piece !== act) act.children.forEach((c) => c !== piece && set(c, false));
    piece.traverse((o) => o !== act && set(o, true));
    const rest = scene.children.filter((c) => c !== act && c !== dolly && c.visible);
    rest.forEach((c) => (c.visible = false));
    renderer.setRenderTarget(tiny);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    rest.forEach((c) => (c.visible = true));
    was.reverse().forEach(([o, v, f]) => {
      o.visible = v;
      o.frustumCulled = f;
    });
  }

  // Programs are built by the driver while the page goes on; nothing is drawn
  // with one that is not finished.
  const build = (what) => renderer.compileAsync(what, camera, scene).catch(() => {});

  const gasReady = picture(small ? GAS.small : GAS.big)
    .catch(() => null)
    .then((t) => {
      if (dead) return t && t.dispose();
      if (t) {
        t.wrapS = THREE.RepeatWrapping;
        t.generateMipmaps = false;
        t.minFilter = THREE.LinearFilter;
        sky.setGas(t);
      }
      buildEnvironment(t);
    });
  const shipReady = Promise.all([loader.loadAsync("/models/ship.glb"), gasReady]).then(async ([gltf]) => {
    if (dead) return;
    const ship = createShip(gltf, grain, clock, { small });
    await build(ship.root);
    if (dead) return ship.dispose();
    stage.ship = ship;
    dolly.add(ship.root);
  });
  const opening = Promise.allSettled([baked(), post.build(), build(sky.group), build(world.group), shipReady]);

  // Nobody needs the far end of the trip while they are reading the first line
  // of it. It is fetched once the ship is flying, and put together once the
  // ship has arrived, or sooner for someone in a hurry.
  const arrived = () =>
    new Promise((go) => {
      const look = () => (dead || stage.intro >= 1 || timeline.state.t > 0.3 ? go() : setTimeout(look, 80));
      look();
    });
  const fetched = opening.then(() => !dead && fetch("/models/world.glb")).then((r) => {
    if (dead) return null;
    if (!r.ok) throw new Error("world.glb " + r.status);
    return r.arrayBuffer();
  });
  const worldReady = Promise.all([fetched, opening.then(arrived)]).then(async ([file]) => {
    if (dead) return;
    const breathe = () => new Promise((r) => setTimeout(r, 30));
    // Asking the driver anything while it still has work queued stops this
    // thread until the work is done. So: wait, without asking.
    const settle = async () => {
      const gl = renderer.getContext();
      const mark = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      do await breathe();
      while (mark && !dead && !gl.isContextLost() && gl.getSyncParameter(mark, gl.SYNC_STATUS) !== gl.SIGNALED);
      if (mark) gl.deleteSync(mark);
    };
    const gltf = await loader.parseAsync(file, "");
    if (dead) return;
    const props = (stage.props = dress(gltf, grain, clock, { small }));
    await (document.fonts ? document.fonts.ready.catch(() => {}) : null);
    await breathe();
    const acts = [];
    // Each part is finished out of sight and only then hung in the scene: its
    // textures drawn, its programs built, its geometry with the driver. A part
    // that is not ready when someone gets there is missing, not broken.
    const add = async (name, make) => {
      if (dead) return;
      const act = make();
      const root = act.group || act.mesh || act;
      acts.push([name, act]);
      await baked();
      await settle();
      if (dead) return;
      await build(root);
      for (const t of texturesOf(root)) {
        if (dead) return;
        renderer.initTexture(t);
        await breathe();
      }
      if (dead) return;
      root.visible = false;
      scene.add(root);
      for (const piece of root.children.length ? [...root.children] : [root]) {
        await settle();
        if (dead) return;
        rehearse(root, piece);
      }
      stage[name] = act;
      script.relayout();
      await breathe();
    };
    stage.half = acts;
    await add("flight", () => createFlight(stage, props));
    await add("station", () => {
      const station = props.clone("wheel");
      station.add(...props.clone("tunnel").children);
      return station;
    });
    await add("orbit", () => createOrbit(stage, props));
    await add("worlds", () => createWorlds(stage));
    await add("screens", () => createScreens(stage, props));
    await add("hole", () => createHole(stage));
    stage.complete = true;
    performance.mark("stage-complete");
    if (!dead) await stage.screens.fetch(renderer, breathe, () => dead);
  });
  // Without the second half of the models the first half still flies.
  worldReady.catch(() => (stage.complete = true));

  const timeline = createTimeline();
  timeline.state.coarse = coarse;
  const script = createScript(stage);

  // --- size --------------------------------------------------------------
  let width = 0;
  let height = 0;
  let scale = 1;
  const maxRatio = small ? 2 : 1.75;
  function resize(force) {
    const w = window.innerWidth;
    // the address bar on a phone comes and goes; the picture should not jump
    const h = coarse && w === width && !force ? Math.max(height, window.innerHeight) : window.innerHeight;
    if (w === width && h === height && !force) return;
    width = w;
    height = h;
    const ratio = Math.min(window.devicePixelRatio || 1, maxRatio) * scale;
    renderer.setPixelRatio(ratio);
    renderer.setSize(w, h, false);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    const pw = Math.floor(w * ratio);
    const ph = Math.floor(h * ratio);
    post.setSize(pw, ph);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    stage.px = ph / 900;
    stage.width = w;
    stage.height = h;
    timeline.measure(true);
  }
  resize(true);
  const onResize = () => resize(false);
  window.addEventListener("resize", onResize);

  const onMove = (e) => {
    stage.pointer.x = (e.clientX / width) * 2 - 1;
    stage.pointer.y = (e.clientY / height) * 2 - 1;
  };
  if (!coarse) window.addEventListener("pointermove", onMove, { passive: true });

  // --- quality -----------------------------------------------------------
  // Frame times decide, not a list of phone models. It takes two bad seconds
  // where most frames were late, not one hiccup; and it never climbs back,
  // because oscillating looks worse than soft.
  const recent = [];
  let bad = 0;
  function govern(ms) {
    if (!stage.complete || ms > 250) return; // still loading, or back from another tab
    recent.push(ms);
    if (recent.length < 50) return;
    recent.sort((a, b) => a - b);
    const typical = recent[25];
    recent.length = 0;
    bad = typical > 23 ? bad + 1 : 0;
    if (bad < 2 || scale <= 0.56) return;
    bad = 0;
    scale = Math.max(0.55, scale * (typical > 34 ? 0.72 : 0.85));
    resize(true);
  }

  // --- loop --------------------------------------------------------------
  let raf = 0;
  let last = performance.now();
  let started = false;
  let manual = null;
  let faults = 0;

  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (document.hidden) {
      last = now;
      return;
    }
    const ms = now - last;
    last = now;
    // One bad frame is a hiccup. Thirty in a row is a scene that will never
    // draw again, and the page has a still picture for that.
    try {
      tick(Math.min(0.05, Math.max(0.0001, ms / 1000)));
      faults = 0;
    } catch (err) {
      if (++faults === 1) console.error(err);
      if (faults < 30) return;
      cancelAnimationFrame(raf);
      if (onBroken) onBroken();
      return;
    }
    govern(ms);
  }

  function tick(dt) {
    clock.value += dt;
    const p = stage.pointer;
    p.sx += (p.x - p.sx) * Math.min(1, dt * 3.2);
    p.sy += (p.y - p.sy) * Math.min(1, dt * 3.2);
    const t = manual == null ? timeline.step(dt) : manual;
    if (started) stage.intro = Math.min(1, stage.intro + dt / 3.4);
    script(t, manual == null ? timeline.state.velocity : 0, dt, clock.value);
    post.uniforms.uTime.value = clock.value;
    post.render(scene, camera);
    stageTick(t, stage);
  }

  function start() {
    started = true;
  }

  const lost = (e) => {
    e.preventDefault();
    cancelAnimationFrame(raf);
    if (onLost) onLost();
  };
  canvas.addEventListener("webglcontextlost", lost);

  opening.then(() => {
    if (dead) return;
    timeline.snap();
    last = performance.now();
    raf = requestAnimationFrame(frame);
    performance.mark("stage-open");
    if (onReady) onReady();
  });

  // which certificate is under the pointer, if any
  const ray = new THREE.Raycaster();
  const spot = new THREE.Vector2();
  function pick(x, y) {
    if (!stage.orbit || !stage.orbit.group.visible) return -1;
    ray.setFromCamera(spot.set((x / width) * 2 - 1, 1 - (y / height) * 2), camera);
    ray.far = 120;
    const near = stage.orbit.plates.filter((g) => g.visible).map((g) => g.userData.screen);
    const hit = ray.intersectObjects(near, false)[0];
    return hit ? hit.object.parent.userData.i : -1;
  }

  const api = {
    start,
    pick,
    // points: x, y in window pixels, newest first; rgb: 0 to 255
    torch(points, rgb) {
      const u = post.uniforms;
      u.uTrail.value.forEach((v, i) => v.set(points[i * 2] / width, 1 - points[i * 2 + 1] / height));
      u.uTrailTint.value.setRGB(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255, THREE.SRGBColorSpace);
      u.uTrailPx.value = 1 / height;
      u.uTrailOn.value += (1 - u.uTrailOn.value) * 0.06;
    },
    hover(i) {
      stage.hover = i;
    },
    timeline,
    stage,
    seek(t) {
      manual = t;
    },
    finishIntro() {
      started = true;
      stage.intro = 1;
    },
    dispose() {
      dead = true;
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("webglcontextlost", lost);
      script.dispose();
      if (stage.ship) stage.ship.dispose();
      (stage.half || []).forEach(([, act]) => act.dispose && act.dispose());
      if (stage.props) stage.props.dispose();
      world.dispose();
      sky.dispose();
      post.dispose();
      grainTarget.dispose();
      wispTarget.dispose();
      if (envTarget) envTarget.dispose();
      tiny.dispose();
      pmrem.dispose();
      renderer.dispose();
      canvas.remove();
    },
  };
  if (import.meta.env.DEV) window.__stage = api;
  return api;
}
