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
import { skyFile, modelFile } from "./files.js";
import { CONTEXT, isCoarse, isSmall, takeContext } from "./mode.js";
import { stageTick, stageWords } from "./copy.js";
import { at, LAST_JOB } from "./route.js";
import { compiled, createRehearsal, settle, sleep } from "./driver.js";
import { createPace } from "./pace.js";
import { ball } from "./ball.js";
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

// Where every part of the trip begins and ends, a little earlier than it can be
// seen: this is the order in which they are built, and what a leap waits for.
const PARTS = {
  ship: [-1, 99],
  flight: [at("layers", 0.86), at("education")],
  station: [at(LAST_JOB) - 0.28, at("certificates", 0.12)],
  orbit: [at("education", 0.35), at("skills", 0.02)],
  worlds: [at("certificates", 0.1), at("projects", 0.12)],
  screens: [at("projects", 0.8), at("contact", 0.1)],
  hole: [at("hologram", 0.93), 99],
};
// What they are all made of, and what only makes sharper what is there already.
const ROUTE = [PARTS.flight[0], 99];
const sharper = (from) => [from, 99, true];
const MAKERS = { flight: createFlight, station: createStation, orbit: createOrbit, worlds: createWorlds, screens: createScreens, hole: createHole };
// How long whoever comes back to the middle of the page waits for the middle of
// the trip. The beginning of it is there at once.
const PATIENCE = 2600;

export function createStage(container, { onReady, onLost, onBroken } = {}) {
  const coarse = isCoarse();
  const small = isSmall();

  const known = takeContext();
  const renderer = new THREE.WebGLRenderer(known ? { ...CONTEXT, alpha: false, canvas: known.canvas, context: known } : { ...CONTEXT, alpha: false });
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
  // The one inside the ship. It is out most of the time and it never leaves the
  // scene: with one light more or less, every program there is has to be built
  // again.
  const ember = new THREE.PointLight(0xff3aa8, 0, 0, 1.7);
  dolly.add(key, key.target, rimA, rimA.target, rimB, rimB.target, ember);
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
  async function buildEnvironment(gas) {
    const s = new THREE.Scene();
    const box = (hex, gain, w, h, pos) => {
      const c = new THREE.Color(hex).multiplyScalar(gain);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide }));
      m.position.set(...pos);
      m.lookAt(0, 0, 0);
      s.add(m);
    };
    const back = new THREE.Mesh(
      ball(60, 48, 24),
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
    // Three.js would build the programs for this while everybody waits. The one
    // that does the blurring is made with the first target; that target is not used.
    pmrem._setSize(256);
    pmrem._allocateTargets().dispose();
    const all = new THREE.Group();
    all.add(...s.children, new THREE.Mesh(pmrem._lodPlanes[0], pmrem._blurMaterial), new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial({ side: THREE.BackSide })));
    await compiled(renderer, all, new THREE.Camera());
    s.add(...all.children.slice(0, -2));
    await breath();
    if (dead) return;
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
    lights: { key, rimA, rimB, ember }, ship: null,
    pointer: { x: 0, y: 0, sx: 0, sy: 0 }, grip: createGrip(), intro: 0, arrive: 0, leap: 0, leapWay: 1, hover: -1, cert: -1, width: 1, height: 1, px: 1,
  };

  let dead = false;
  let live = false;
  let moved = 0;
  const over = () => dead;

  // --- time --------------------------------------------------------------
  // How far away something still is from where the visitor is going: less than
  // nothing for what they are in the middle of, and is not there yet.
  const hurry = () => stage.leap > 0.95; // there is nothing to see but light
  const pace = createPace({
    hurry,
    soon([from, to, there]) {
      const t = timeline.state.target;
      return t < from ? from - t : t > to ? 50 + t - to : there ? 0.5 : from - 100;
    },
    calm: () => stage.intro > 0.3 && (!stage.ship || stage.arrive > 0.8) && !timeline.state.away && Math.abs(timeline.state.velocity) < 0.003 && performance.now() - moved > 250,
  });
  // somebody who is always asking for the same thing
  const askFor = (part) => (large) => pace.ask(part, large);
  const breath = askFor(PARTS.ship);
  // A model comes tightly packed, in some sixty pieces.
  const unpack = (file, ask) =>
    new GLTFLoader()
      .setMeshoptDecoder({
        supported: MeshoptDecoder.supported,
        async decodeGltfBufferAsync(count, size, source, mode, filter) {
          await MeshoptDecoder.ready;
          await ask();
          const out = new Uint8Array(count * size);
          MeshoptDecoder.decodeGltfBuffer(out, count, size, source, mode, filter);
          return out;
        },
      })
      .parseAsync(file, "");
  const rehearsal = createRehearsal(renderer, scene, camera, [key, rimA, rimB, ember], hurry);

  // --- the first screen --------------------------------------------------
  // The sky and the planet are all it takes to open. Whatever else there is gets
  // built afterwards, a few milliseconds at a time, by somebody who is flying.
  const belt = createGas(renderer, { small });
  const gas = picture(skyFile("gas"))
    .catch(() => null)
    .then((t) => {
      if (dead || !t) return t && t.dispose();
      t.wrapS = THREE.RepeatWrapping;
      t.generateMipmaps = false;
      t.minFilter = THREE.LinearFilter;
      renderer.initTexture(t);
      sky.setGas(t);
      return t;
    });
  const opening = Promise.allSettled([
    baked(),
    post.build(),
    compiled(renderer, sky.group, camera, scene),
    compiled(renderer, world.group, camera, scene),
    homePictures().then((maps) => (dead ? maps.forEach((t) => t.dispose()) : world.dress(maps))),
    belt.first(),
    picture(skyFile("gas-veil")).then((t) => (dead ? t.dispose() : sky.setVeil(t))),
    gas,
    stageWords,
  ]);

  // --- the rest of it ----------------------------------------------------
  const get = (name) =>
    fetch(modelFile(name)).then((r) => {
      if (!r.ok) throw new Error(`${name} ${r.status}`);
      return r.arrayBuffer();
    });
  const shipFile = get("ship.glb");
  const parts = {};
  const finished = new Set();
  const finish = (name) => {
    if (dead) return;
    finished.add(name);
    performance.mark(`stage-${name}`);
  };

  // What there is to reflect decides which programs are needed, so nothing that
  // shines may be made ready before this is.
  const around = (async () => {
    await opening;
    await buildEnvironment(await gas);
  })().catch(() => {});

  parts.ship = (async () => {
    const lettered = picture(modelFile("marks.webp")).catch(() => null);
    const [file, marks] = await Promise.all([shipFile, lettered, around]);
    if (dead) return;
    const gltf = await unpack(file, breath);
    if (marks) marks.anisotropy = 8;
    const ship = await createShip(gltf, grain, clock, { small, marks, breath });
    ship.paint.set(savedPaint());
    await rehearsal.prepare(ship.root, dolly, breath);
    stage.ship = ship;
    finish("ship");
  })();

  // Everything out there is made of the same few models.
  const props = (async () => {
    await shipFile.catch(() => {}); // down a narrow line the ship goes first
    const file = await get("world.glb");
    await opening;
    const ask = askFor(ROUTE);
    const gltf = await unpack(file, ask);
    stage.stone = bakeStone(renderer, small ? 512 : 1024);
    stage.props = await dress(gltf, grain, clock, { breath: ask });
  })();
  stage.half = [];
  for (const name in MAKERS) {
    const ask = askFor(PARTS[name]);
    parts[name] = (async () => {
      await props;
      await ask();
      const act = await MAKERS[name](stage, stage.props, ask);
      stage.half.push(act);
      await around;
      await rehearsal.prepare(act.group || act.mesh, scene, ask);
      act.since = clock.value;
      stage[name] = act;
      script.place(name);
      finish(name);
    })();
  }
  const complete = Promise.allSettled(Object.values(parts)).then((all) => {
    // Without the second half of the models the first half still flies.
    if (import.meta.env.DEV) all.forEach((r) => r.status === "rejected" && console.error(r.reason));
    Object.keys(PARTS).forEach((name) => finished.add(name));
    if (!dead) performance.mark("stage-complete");
  });

  // Only pictures from here on: they come while nobody moves.
  opening.then(async () => {
    await parts.ship.catch(() => {});
    if (!small && !dead) world.sharpen(() => pace.ask(sharper(at("layers")), true), over);
    belt.rest(() => pace.ask(sharper(at("about")), true));
  });
  complete
    .then(async () => {
      for (const name of ["orbit", "worlds", "screens"]) if (!dead && stage[name]) await stage[name].fetch(renderer, () => pace.ask(PARTS[name], true), over);
    })
    .catch((err) => import.meta.env.DEV && console.error(err));

  // How long a frame takes here, asked while there is still nobody watching, so
  // that the first thing anybody sees is already the right size.
  async function gauge() {
    const { intro } = stage;
    stage.intro = 1;
    script.reset();
    script(timeline.state.t, 0, 1e-4, clock.value);
    stage.intro = intro;
    script.reset();
    post.uniforms.uFade.value = 0;
    post.render(scene, camera);
    await settle(renderer, 4);
    const from = performance.now();
    for (let i = 0; i < 4; i++) post.render(scene, camera);
    await settle(renderer, 1);
    const each = (performance.now() - from) / 4;
    if (each > ENOUGH) setShare(Math.max(LEAST, Math.sqrt(ENOUGH / each)));
  }

  opening.then(async () => {
    if (dead) return;
    performance.mark("stage-home");
    timeline.snap();
    const t = timeline.state.t;
    if (t > 0.9) {
      const here = Object.keys(PARTS).filter((name) => PARTS[name][0] < t + 0.2 && PARTS[name][1] > t);
      await Promise.race([Promise.allSettled(here.map((name) => parts[name])), sleep(PATIENCE)]);
    }
    if (dead) return;
    await gauge();
    if (dead) return;
    live = true;
    pace.watch();
    quiet.wait = () => pace.ask(ROUTE, true);
    script.reset();
    timeline.snap();
    last = performance.now();
    helping = requestAnimationFrame(help);
    raf = requestAnimationFrame(frame);
    performance.mark("stage-open");
    if (onReady) onReady();
  });

  const timeline = createTimeline({
    there: (t) => Object.keys(PARTS).every((name) => finished.has(name) || t < Math.max(PARTS[name][0], name === "ship" ? at("layers") - 0.3 : 0) || t > PARTS[name][1]),
  });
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
  const ENOUGH = 9; // milliseconds for the first screen, before there is a ship in it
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
    // Back from another tab, or only just here; or the graphics card has been given
    // something else to do, and it is not the drawing that takes so long.
    if (ms > 250 || stage.intro < 0.05 || pace.since() < 80) return;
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
  let helping = 0;
  let last = performance.now();
  let started = false;
  let manual = null;
  let speed = 0;
  let faults = 0;

  // First in every frame: a little of whatever is still being built. By now the
  // graphics card is done with the frame before, and has time for a question.
  const help = () => void pace.serve(hurry() ? 12 : Math.min(5, Math.max(2.5, beat * 0.3)));

  function frame(now) {
    helping = requestAnimationFrame(help);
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
    if (started) {
      stage.intro = Math.min(1, stage.intro + dt / 3.4);
      if (stage.ship) {
        if (!stage.arrive) document.documentElement.classList.add("has-ship");
        stage.arrive = Math.min(1, stage.arrive + dt / 3);
      }
    }
    script(t, manual == null ? timeline.state.velocity : speed, dt, clock.value);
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
      speed = v;
    },
    // frames one at a time, for looking at them
    tick(dt) {
      cancelAnimationFrame(raf);
      cancelAnimationFrame(helping);
      draw(dt);
    },
    running: () => live && !dead && manual == null,
    finishIntro() {
      started = true;
      stage.intro = 1;
      stage.arrive = 0.999;
    },
    dispose() {
      dead = true;
      cancelAnimationFrame(raf);
      cancelAnimationFrame(helping);
      pace.dispose();
      quiet.wait = null;
      document.documentElement.classList.remove("is-away", "has-ship");
      box.disconnect();
      window.removeEventListener("resize", resize);
      timeline.dispose();
      window.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("webglcontextlost", lost);
      script.dispose();
      if (stage.ship) stage.ship.dispose();
      stage.half.forEach((act) => act.dispose && act.dispose());
      rehearsal.dispose();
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
