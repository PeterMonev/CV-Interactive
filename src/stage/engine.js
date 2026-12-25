import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { baked, bakeGrain, bakeWisps, quiet } from "./bake.js";
import { createPost } from "./post.js";
import { createSky } from "./sky.js";
import { createGas } from "./gas.js";
import { createShip } from "./ship.js";
import { createHomeWorld, homePictures } from "./home.js";
import { createTimeline, clamp, ramp } from "./timeline.js";
import { createScript } from "./script.js";
import { dress } from "./props.js";
import { bakeStone } from "./stone.js";
import { picture } from "./picture.js";
import { stageTick } from "./copy.js";
import { at, cross, stop, through, LAST_JOB, WORLDS, SCREENS } from "./route.js";
import { step as glide } from "../utils/glide.js";
import { savedPaint } from "../data/paints.js";
import { createGrip } from "./grip.js";
import { createFlight } from "./acts/flight.js";
import { createOrbit } from "./acts/orbit.js";
import { createStation } from "./acts/station.js";
import { createWorlds } from "./acts/worlds.js";
import { createScreens } from "./acts/screens.js";
import { createHole } from "./acts/hole.js";

// One canvas behind the whole page.
//
// There used to be eleven, each with its own context, its own loop and its own
// idea of what colour cyan was. A browser allows sixteen and takes them back
// without asking; this asks for one.

// What has to be done before the light goes on, each by how long it takes.
const PLAN = { gas: 6, home: 10, ship: 20, file: 8, acts: 34, warm: 22 };
const ALL = Object.values(PLAN).reduce((a, b) => a + b);
// How long somebody will look at a number counting up, from the first byte.
const PATIENCE = 7000;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function createStage(container, { onProgress, onReady, onLost, onBroken } = {}) {
  const born = performance.now();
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
    box(0xdfe6ff, 4.2, 34, 9, [-3, 16, -24]);
    box(0x00c2ff, 8, 5, 30, [-27, 3, 5]);
    box(0xff2aa4, 7, 5, 30, [27, 1, 7]);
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
    pointer: { x: 0, y: 0, sx: 0, sy: 0 }, grip: createGrip(), intro: 0, leap: 0, leapWay: 1, hover: -1, cert: -1, width: 1, height: 1, px: 1,
  };

  const done = {};
  function did(name, share = 1) {
    done[name] = share;
    performance.mark(`stage:${name} ${share.toFixed(2)}`);
    if (onProgress) onProgress(Object.keys(done).reduce((n, k) => n + PLAN[k] * done[k], 0) / ALL);
  }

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

  // Programs are built by the driver while the page goes on; nothing is drawn
  // with one that is not finished.
  const build = (what) => renderer.compileAsync(what, camera, scene).catch(() => {});

  const belt = createGas(renderer, { small });
  const beltReady = Promise.all([belt.first(), picture("/sky/gas-veil.webp").then((t) => (dead ? t.dispose() : sky.setVeil(t)))]);
  const gasReady = picture("/sky/gas.webp")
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
      did("gas");
    });
  const shipReady = Promise.all([loader.loadAsync("/models/ship.glb"), picture("/models/marks.webp").catch(() => null), gasReady]).then(async ([gltf, marks]) => {
    if (dead) return;
    if (marks) marks.anisotropy = 8;
    const ship = createShip(gltf, grain, clock, { small, marks });
    ship.paint.set(savedPaint());
    await build(ship.root);
    if (dead) return ship.dispose();
    stage.ship = ship;
    dolly.add(ship.root);
    did("ship");
  });
  const worldReady = homePictures(small).then((maps) => (dead ? maps.forEach((t) => t.dispose()) : world.dress(maps)));
  const homeReady = Promise.allSettled([baked(), post.build(), build(sky.group), build(world.group), worldReady, beltReady]).then(() => did("home"));
  const opening = Promise.allSettled([homeReady, shipReady]);

  // The rest of the trip is put together behind the opening screen as well: a
  // place that is still being built when somebody flies into it is a freeze, and
  // a freeze under a moving finger is a fault. But patience has an end. What is
  // not ready by then goes on being built, only never while anything moves.
  let live = false;
  let moved = 0;
  const turn = async (need = 99) => {
    while (!dead && live) {
      const s = timeline.state;
      const resting = stage.intro >= 1 && !s.away && Math.abs(s.velocity) < 0.003 && performance.now() - moved > 350;
      if (resting || s.target > need - 1.4) return;
      await sleep(90);
    }
  };
  // Asking the driver anything while it still has work queued stops this thread
  // until the work is done. So: wait, without asking.
  const settle = async (every = 12) => {
    const gl = renderer.getContext();
    const mark = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    do await sleep(every);
    while (mark && !dead && !gl.isContextLost() && gl.getSyncParameter(mark, gl.SYNC_STATUS) !== gl.SIGNALED);
    if (mark) gl.deleteSync(mark);
  };
  // One frame from somewhere along the way, drawn where nobody can see it.
  function glimpse(t) {
    const was = stage.intro;
    stage.intro = 1;
    script.reset();
    script(t, 0, 1e-4, clock.value);
    post.expose(scene, camera);
    stage.intro = was;
    script.reset();
  }

  const makers = {
    flight: [at("layers", 0.86), () => createFlight(stage, stage.props), [at("job0", 0.1), through(0) - 0.1, through(0) - 0.02]],
    station: [at(LAST_JOB) - 0.28, () => createStation(stage.props), [cross("education", 0.2), cross("education", 0.45)]],
    orbit: [at("education", 0.35), () => createOrbit(stage, stage.props), [at("certificates", 0.1), at("certificates", 0.9)]],
    worlds: [at("certificates", 0.1), () => createWorlds(stage), Array.from({ length: WORLDS }, (_, k) => at("skills", stop(k, WORLDS)))],
    screens: [at("projects", 0.8), () => createScreens(stage, stage.props), [at("hologram", stop(0, SCREENS)), at("hologram", stop(1, SCREENS) + 0.07)]],
    hole: [at("hologram", 0.93), () => createHole(stage), [at("contact", 0.5)]],
  };

  // asked for with the rest, but the ship goes first down a narrow line
  const fetched = fetch("/models/world.glb", { priority: "low" }).then((r) => {
    if (!r.ok) throw new Error("world.glb " + r.status);
    return r.arrayBuffer();
  });
  const complete = Promise.all([fetched, opening]).then(async ([file]) => {
    if (dead) return;
    const gltf = await loader.parseAsync(file, "");
    if (dead) return;
    stage.props = dress(gltf, grain, clock, { small });
    stage.stone = bakeStone(renderer, small ? 512 : 1024);
    await (document.fonts ? document.fonts.ready.catch(() => {}) : null);
    did("file");
    // All of them at once, so that the driver can build programs side by side.
    const half = (stage.half = []);
    for (const name in makers) {
      if (dead) return;
      const [need, make, looks] = makers[name];
      await turn(need);
      const act = make();
      const root = act.group || act.mesh || act;
      root.visible = false;
      half.push({ name, act, root, need, looks, built: build(root) });
      await sleep(0);
    }
    await baked();
    // Each part is finished out of sight and only then hung in the scene. A part
    // that is not ready when someone gets there is missing, not broken.
    let n = 0;
    for (const { name, act, root, need, looks, built } of half) {
      await built;
      for (const t of texturesOf(root)) {
        await turn(need);
        if (dead) return;
        renderer.initTexture(t);
        if (live) await settle();
      }
      await turn(need);
      if (dead) return;
      scene.add(root);
      stage[name] = act;
      script.relayout();
      did("acts", ++n / half.length);
      for (const t of looks) {
        await turn(need);
        if (dead) return;
        glimpse(t);
        await settle();
      }
      did("warm", (n / half.length) * 0.8);
    }
    for (const t of [at("home"), at("terminal", 0.4), at("layers", 0.25), at("layers", 0.4), at("layers", 0.6), at("layers", 0.8)]) {
      if (live || dead) break;
      glimpse(t);
      await settle();
    }
    stage.complete = true;
    performance.mark("stage-complete");
  });
  // Without the second half of the models the first half still flies.
  complete.catch((err) => {
    if (import.meta.env.DEV) console.error(err);
    stage.complete = true;
  });
  // the pages of the projects are only pictures: they can come while nobody moves
  opening.then(() => belt.rest(turn));
  complete
    .then(async () => {
      const over = () => dead;
      if (!dead && stage.orbit) await stage.orbit.fetch(renderer, () => turn(at("education", 0.4)), over);
      if (!dead && stage.worlds) await stage.worlds.fetch(renderer, () => turn(at("certificates", 0.4)), over);
      if (!dead && stage.screens) await stage.screens.fetch(renderer, () => turn(at("projects", 0.8)), over);
    })
    .catch((err) => import.meta.env.DEV && console.error(err));

  // How long a frame takes here, asked while there is still nobody watching, so
  // that the first thing anybody sees is already the right size.
  async function gauge() {
    glimpse(at("layers", 0.6));
    await settle(4);
    const from = performance.now();
    for (let i = 0; i < 4; i++) post.render(scene, camera);
    await settle(1);
    const each = (performance.now() - from) / 4;
    if (each > 11) setShare(Math.max(LEAST, Math.sqrt(11 / each)));
  }

  opening.then(async () => {
    const left = Math.max(PATIENCE, born + 4000) - performance.now();
    await Promise.race([complete.catch(() => {}), sleep(Math.max(0, left))]);
    if (dead) return;
    post.uniforms.uFade.value = 0;
    await gauge();
    if (dead) return;
    live = true;
    quiet.wait = () => turn(at("job0"));
    if (onProgress) onProgress(1);
    script.reset();
    timeline.snap();
    last = performance.now();
    raf = requestAnimationFrame(frame);
    performance.mark("stage-open");
    if (onReady) onReady();
  });

  const timeline = createTimeline();
  timeline.state.coarse = coarse;
  const script = createScript(stage);

  // --- size --------------------------------------------------------------
  // The box is as tall as the window ever gets, so the address bar of a phone
  // can come and go without the picture noticing.
  let width = 0;
  let height = 0;
  let ratio = 0;
  const maxRatio = small ? 2 : 1.75;
  function resize() {
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    const r = Math.min(window.devicePixelRatio || 1, maxRatio);
    if (w === width && h === height && r === ratio) return;
    width = w;
    height = h;
    ratio = r;
    renderer.setPixelRatio(r);
    renderer.setSize(w, h, false);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    stage.px = post.setSize(Math.floor(w * r), Math.floor(h * r)) / 900;
    stage.width = w;
    stage.height = h;
    timeline.measure(true);
    if (live) draw(1e-4); // or this frame would be an empty one
  }
  resize();
  const box = new ResizeObserver(resize);
  box.observe(container);
  window.addEventListener("resize", resize);

  const onMove = (e) => {
    stage.pointer.x = (e.clientX / width) * 2 - 1;
    stage.pointer.y = (e.clientY / height) * 2 - 1;
  };
  if (!coarse) window.addEventListener("pointermove", onMove, { passive: true });

  // --- quality -----------------------------------------------------------
  // Frame times decide, not a list of phone models. When too many are late the
  // scene is drawn with a few pixels fewer; a step is too small to be seen and
  // costs nothing to take. It comes back up only while everything is standing
  // still, and not to a size that has already been too much.
  const LEAST = 0.55;
  const recent = [];
  let share = 1;
  let most = 1;
  let good = 0;
  let beat = 99; // the best this screen has done: sixty a second, or thirty to save a battery
  let before = 0;
  let steps = 0;
  function setShare(k) {
    share = k;
    stage.px = post.setShare(k) / 900;
  }
  function govern(ms) {
    if (ms > 250 || stage.intro < 0.05) return; // back from another tab, or only just here
    recent.push(ms);
    if (recent.length < 30) return;
    recent.sort((a, b) => a - b);
    const typical = recent[15];
    const slow = recent[24];
    recent.length = 0;
    beat = Math.min(beat, typical);
    const due = Math.max(17.8, beat * 1.1);
    if (typical > due || slow > due * 1.7) {
      good = 0;
      if (steps === 0) before = typical;
      // Three steps down and no quicker: whatever is slow here, it is not the
      // pixels, and a blurred picture is not going to help.
      if (steps >= 3 && typical > before * 0.92) {
        if (steps === 3) setShare(Math.min(1, share * 1.35));
        steps = 4;
        return;
      }
      if (share <= LEAST) return;
      steps++;
      most = Math.max(LEAST, share * 0.97);
      setShare(Math.max(LEAST, share * (typical > due * 1.7 ? 0.80 : 0.92)));
      return;
    }
    steps = 0;
    if (++good > 8 && share < most && performance.now() - moved > 600) {
      good = 4;
      setShare(Math.min(most, share * 1.05));
    }
  }

  // --- loop --------------------------------------------------------------
  let raf = 0;
  let last = performance.now();
  let started = false;
  let manual = null;
  let pace = 0;
  let faults = 0;

  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (document.hidden) {
      last = now;
      return;
    }
    const ms = now - last;
    last = now;
    glide(now); // the page, the cards on it and the scene behind them, in one go
    // One bad frame is a hiccup. Thirty in a row is a scene that will never
    // draw again, and the page has a still picture for that.
    try {
      draw(Math.min(0.05, Math.max(0.0001, ms / 1000)));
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

  let away = false;
  function draw(dt) {
    clock.value += dt;
    const p = stage.pointer;
    p.sx += (p.x - p.sx) * Math.min(1, dt * 3.2);
    p.sy += (p.y - p.sy) * Math.min(1, dt * 3.2);
    // On a desktop the page has already been smoothed on its way here; a finger
    // on glass arrives in uneven steps.
    const t = manual == null ? timeline.step(dt, coarse ? 15 : 24) : manual;
    const s = timeline.state;
    if (Math.abs(s.velocity) > 0.004) moved = performance.now();
    if (s.away !== away) {
      away = s.away;
      document.documentElement.classList.toggle("is-away", away);
    }
    stage.leap = s.leap;
    stage.leapWay = s.way;
    if (started) stage.intro = Math.min(1, stage.intro + dt / 3.4);
    script(t, manual == null ? timeline.state.velocity : pace, dt, clock.value);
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

  // which certificate is under the pointer, if any
  const ray = new THREE.Raycaster();
  const spot = new THREE.Vector2();
  function pick(x, y) {
    if (!stage.orbit || !stage.orbit.group.visible) return -1;
    ray.setFromCamera(spot.set((x / width) * 2 - 1, 1 - (y / height) * 2), camera);
    ray.far = 120;
    const hit = ray.intersectObjects(stage.orbit.plates.filter((m) => m.visible), false)[0];
    return hit ? hit.object.userData.i : -1;
  }

  const api = {
    start,
    pick,
    ship: {
      grab: stage.grip.grab,
      drag: stage.grip.drag,
      release: stage.grip.release,
      hint: stage.grip.hint,
      roll: () => stage.grip.roll(1),
      boost: stage.grip.boost,
      paint: (name) => stage.ship && stage.ship.paint.to(name),
    },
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
    seek(t, v = 0) {
      manual = t;
      pace = v;
    },
    // frames one at a time, for looking at them
    tick(dt) {
      cancelAnimationFrame(raf);
      draw(dt);
    },
    running: () => live && !dead && manual == null,
    finishIntro() {
      started = true;
      stage.intro = 1;
    },
    dispose() {
      dead = true;
      cancelAnimationFrame(raf);
      quiet.wait = null;
      document.documentElement.classList.remove("is-away");
      box.disconnect();
      window.removeEventListener("resize", resize);
      timeline.dispose();
      window.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("webglcontextlost", lost);
      script.dispose();
      if (stage.ship) stage.ship.dispose();
      (stage.half || []).forEach(({ act }) => act.dispose && act.dispose());
      if (stage.props) stage.props.dispose();
      if (stage.stone) stage.stone.dispose();
      world.dispose();
      belt.dispose();
      sky.dispose();
      post.dispose();
      grainTarget.dispose();
      wispTarget.dispose();
      if (envTarget) envTarget.dispose();
      pmrem.dispose();
      renderer.dispose();
      canvas.remove();
    },
  };
  if (import.meta.env.DEV) window.__stage = api;
  return api;
}
