import * as THREE from "three";
import { rock } from "../stone.js";
import { scatter, sign, fit, lettering, MONO, DISPLAY } from "../props.js";
import { GATES } from "../route.js";
import { ramp, clamp } from "../timeline.js";

// Work experience: a belt of rock, and a gate in it for every job.

const MEMBRANE = /* glsl */ `
  varying vec2 vP;
  uniform sampler2D tWisps;
  uniform float uTime, uOn, uHit;
  uniform vec3 uA, uB;
  void main() {
    float r = length(vP);
    if (r > 1.0) discard;
    // The angle jumps by a whole turn somewhere, and the texture unit takes
    // that for a very steep surface. There are two places to have the jump;
    // use whichever is not here.
    float a = atan(vP.y, vP.x) / 6.2831853;
    float a2 = fract(a);
    if (fwidth(a2) < fwidth(a) - 1e-5) a = a2;
    float lr = log(r * r + 0.015);
    // whole numbers of turns, or there would be a seam down one side
    vec4 w = texture2D(tWisps, vec2(a * 2.0 + lr * 0.16 - uTime * 0.05, lr * 0.20 + uTime * 0.10));
    vec4 v = texture2D(tWisps, vec2(a * 5.0 - lr * 0.22 + uTime * 0.03, lr * 0.42 + uTime * 0.23) + (w.rg - 0.5) * 0.35);
    float n = w.b * 0.62 + v.b * 0.55;
    float rim = smoothstep(0.45, 1.0, r);
    float arms = pow(smoothstep(0.25, 0.95, n), 2.2);
    vec3 c = mix(uB, uA, smoothstep(0.15, 0.95, r + (w.a - 0.5) * 0.7));
    vec3 e = c * arms * (0.22 + rim * 2.6);
    e += uA * pow(r, 26.0) * 5.0;
    // the wake of whatever has just gone through: a front that spreads, and
    // tears as it does
    float torn = r + ((w.a - 0.5) * 0.22 + (v.g - 0.5) * 0.14) * (0.25 + uHit);
    float wide = 0.007 + uHit * 0.016;
    for (int i = 0; i < 3; i++) {
      float d = (torn - uHit * 1.2 + float(i) * 0.17) / wide;
      e += mix(uB, vec3(1.0), 0.40) * exp(-d * d) * smoothstep(0.02, 0.14, uHit - float(i) * 0.12) * (1.0 - uHit) * (2.4 - float(i) * 0.8) * (0.15 + 1.7 * n * n);
    }
    gl_FragColor = vec4(e * uOn, 1.0);
  }
`;

// What is in the middle of a gate, from the rim inwards, and the lamps on it.
const TONES = [[0x00d2ff, 0x7a3cff], [0xa06bff, 0xff2fb4], [0xff35b8, 0x00c8ff], [0x35ffc4, 0x2a7dff]];
const LAMPS = [0xff2fb4, 0x00d2ff, 0x9a5cff, 0xff2fb4];
const LONG = GATES[0] - GATES[GATES.length - 1] + 260;

export async function createFlight(stage, props, breath) {
  const { grain, wisps, clock, small } = stage;
  const group = new THREE.Group();

  const seen = { value: 1 };
  const stone = rock(grain, stage.stone.texture, { small, env: 0.9, fog: 0.0034, ember: 5.0, time: clock, show: seen });
  const lateral = (p, r) => {
    const a = Math.random() * Math.PI * 2;
    p.x = 0 + Math.cos(a) * r;
    p.y = 62 + Math.sin(a) * r * 0.72;
  };
  const clear = (p, s) => {
    for (const g of GATES) {
      if (Math.abs(p.z - g) < 16 + s && Math.hypot(p.x - 5, p.y - 67) < 34 + s) return false;
    }
    // the corridor both layouts fly down
    return Math.abs(p.x) > 17 + s || p.y > 82 + s || p.y < 50 - s;
  };
  const giants = Math.round(LONG / 40);
  const big = scatter(props.rocks, stone, Math.round(LONG * (small ? 0.16 : 0.375)), (i, p) => {
    const s = i < giants ? 9 + Math.random() * 13 : 0.9 + Math.pow(Math.random(), 2.4) * 7.5;
    p.z = -400 - Math.random() * LONG;
    lateral(p, (i < giants ? 52 : 20) + Math.pow(Math.random(), 1.5) * 110 + s);
    return clear(p, s) ? s : 0;
  });
  await breath();
  const fine = scatter(props.chips, stone, Math.round(LONG * (small ? 0.39 : 1.1)), (i, p) => {
    const s = 0.10 + Math.pow(Math.random(), 3) * 0.9;
    p.z = -390 - Math.random() * (LONG + 20);
    lateral(p, 9 + Math.pow(Math.random(), 1.3) * 64);
    return clear(p, s * 2 - 8) ? s : 0;
  });
  group.add(big, fine);

  // --- gates ---
  const disc = new THREE.CircleGeometry(7.7, 72);
  // what is written round the bezel: three times over, so that wherever it has
  // turned to there is a beginning not far away
  const hoop = new THREE.RingGeometry(7.845, 8.065, 240, 1);
  {
    const p = hoop.attributes.position;
    const uv = hoop.attributes.uv;
    const row = 241;
    for (let i = 0; i < p.count; i++) uv.setXY(i, (-(i % row) / 240) * 3, i < row ? 0 : 1);
  }
  const gates = [];
  for (const [i, z] of GATES.entries()) {
    await breath();
    const g = new THREE.Group();
    // each has a light of its own, the colour of what is in the middle of it
    const tone = TONES[i % TONES.length];
    const lights = [tone[0], LAMPS[i % LAMPS.length], 0x4dffcf];
    const body = props.clone("gate", { lights });
    const spin = props.clone("spin", { lights });
    const mat = new THREE.ShaderMaterial({
      vertexShader: "varying vec2 vP; void main() { vP = position.xy / 7.7; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: MEMBRANE,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      uniforms: {
        tWisps: { value: wisps }, uTime: clock, uOn: { value: 0 }, uHit: { value: 0 },
        uA: { value: new THREE.Color(tone[0]) }, uB: { value: new THREE.Color(tone[1]) },
      },
    });
    const film = new THREE.Mesh(disc, mat);
    film.renderOrder = 64;
    const engraved = sign(small ? 2048 : 4096, small ? 27 : 54, () => {});
    engraved.texture.wrapS = THREE.RepeatWrapping;
    const words = new THREE.Mesh(
      hoop,
      new THREE.MeshBasicMaterial({ map: engraved.texture, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: new THREE.Color(tone[0]).lerp(new THREE.Color(1, 1, 1), 0.55).multiplyScalar(1.25) })
    );
    words.position.z = 0.512;
    words.renderOrder = 63;
    spin.add(words);
    // the job, over the door
    const board = sign(1024, 256, () => {});
    const plate = new THREE.Mesh(
      new THREE.PlaneGeometry(13.2, 3.3),
      new THREE.MeshBasicMaterial({ map: board.texture, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: new THREE.Color(1.7, 1.7, 1.7) })
    );
    plate.position.set(0, 13.7, 0.4);
    plate.renderOrder = 65;
    g.add(body, spin, film, plate);
    g.position.z = z;
    group.add(g);
    gates.push({ g, body, spin, mat, board, plate, engraved, words });
  }

  const overDoor = ({ board }, job) => {
    const ctx = board.canvas.getContext("2d");
    ctx.clearRect(0, 0, 1024, 256);
    ctx.textAlign = "center";
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = "#ffffff";
    fit(ctx, job.title, 980, 112, 700, DISPLAY);
    ctx.fillText(job.title, 512, 108);
    ctx.fillStyle = "#7fe9ff";
    fit(ctx, job.period.toUpperCase(), 980, 54, 500, MONO);
    ctx.fillText(job.period.toUpperCase(), 512, 214);
    board.texture.needsUpdate = true;
  };
  const roundBezel = ({ engraved: { canvas, texture } }, job) => {
    const c = canvas.getContext("2d");
    const line = [job.role, job.title, job.period].join("  ·  ").toUpperCase() + "  ·  ";
    c.clearRect(0, 0, canvas.width, canvas.height);
    c.fillStyle = "#ffffff";
    c.textBaseline = "alphabetic";
    // as large as the band is high, then spread so that it ends where it began
    c.font = `500 ${canvas.height * 0.92}px ${MONO}`;
    let times = Math.max(1, Math.round(canvas.width / c.measureText(line).width));
    const room = canvas.width / times;
    c.save();
    c.scale(room / c.measureText(line).width, 1);
    const each = c.measureText(line).width;
    while (times--) c.fillText(line, each * times, canvas.height * 0.84);
    c.restore();
    texture.needsUpdate = true;
  };
  const words = lettering(breath, ({ jobs = [] }) =>
    gates.flatMap((gate, i) => (jobs[i] ? [() => overDoor(gate, jobs[i]), () => roundBezel(gate, jobs[i])] : []))
  );
  await words.done;

  const tint = new THREE.Color(1, 1, 1);
  const top = new THREE.Vector3();
  return {
    group,
    tone: (i) => gates[i].mat.uniforms.uA.value,
    // the colour of the gate being gone through
    tint,
    layout(route) {
      gates.forEach((gate, i) => gate.g.position.set(...route.gate(i)));
    },
    // z: where the camera is, ship: where the ship is, k: how much of all this
    // has come out of the sky
    update(time, z, shipZ, k) {
      let flash = 0;
      seen.value = k;
      gates.forEach((gate) => (gate.body.userData.show.value = gate.spin.userData.show.value = k));
      gates.forEach((gate, i) => {
        const d = z - GATES[i]; // positive while it is still ahead
        gate.g.visible = d > -40;
        gate.body.rotation.z = Math.sin(time * 0.06 + i) * 0.05;
        gate.spin.rotation.z = time * (0.22 + 0.03 * i) * (i % 2 ? -1 : 1);
        const u = gate.mat.uniforms;
        u.uOn.value = ramp(d, 260, 90) * (0.85 + 0.15 * Math.sin(time * 2.1 + i)) * k;
        const through = GATES[i] - shipZ;
        u.uHit.value = through > 0 ? clamp(through / 26) : 0;
        // The light of the ring slides over the edges of the picture. It takes
        // its time: over in four frames it would only be a blink.
        const near = ramp(d, 34, 4) * ramp(d, -26, 0);
        if (near > flash) {
          flash = near;
          tint.copy(u.uA.value);
        }
        // under the bar at the top of the page it would be half a word
        top.set(0, 15, 0.4).add(gate.g.position).project(stage.camera);
        const free = ramp((1 - top.y) * 0.5 * stage.height, 38, 66);
        gate.plate.material.opacity = ramp(d, 200, 120) * ramp(d, 6, 26) * free * k;
      });
      return flash;
    },
    dispose() {
      words.off();
      big.userData.dispose();
      fine.userData.dispose();
      stone.dispose();
      disc.dispose();
      hoop.dispose();
      gates.forEach((gate) => {
        gate.mat.dispose();
        gate.engraved.texture.dispose();
        gate.words.material.dispose();
        gate.board.texture.dispose();
        gate.plate.geometry.dispose();
        gate.plate.material.dispose();
      });
    },
  };
}
