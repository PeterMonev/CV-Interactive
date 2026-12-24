import * as THREE from "three";
import { surface } from "../surfaces.js";
import { scatter, pebbles, sign, fit, MONO, DISPLAY } from "../props.js";
import { GATES } from "../route.js";
import { onStageCopy } from "../copy.js";
import { ramp, clamp } from "../timeline.js";

// Work experience: three jumps through a belt of rock. Each gate is one job.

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

export function createFlight(stage, props) {
  const { grain, wisps, clock, small } = stage;
  const group = new THREE.Group();

  const seen = { value: 1 };
  const stone = surface(grain, {
    color: 0x6a6286, roughness: 0.82, metalness: 0, wear: 0, grime: 0.8, scale: 0.16, bump: 1.7, env: 0.8,
    fog: 0.0034, vein: 4.2, veinColor: 0xff2aa8, spin: true, time: clock, show: seen,
  });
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
  const big = scatter(props.rocks, stone, small ? 90 : 210, (i, p) => {
    const s = i < 14 ? 9 + Math.random() * 13 : 0.9 + Math.pow(Math.random(), 2.4) * 7.5;
    p.z = -400 - Math.random() * 560;
    lateral(p, (i < 14 ? 52 : 20) + Math.pow(Math.random(), 1.5) * 110 + s);
    return clear(p, s) ? s : 0;
  });
  const pebbleGeo = pebbles();
  const fine = scatter(pebbleGeo, stone, small ? 220 : 620, (i, p) => {
    const s = 0.10 + Math.pow(Math.random(), 3) * 0.9;
    p.z = -390 - Math.random() * 580;
    lateral(p, 9 + Math.pow(Math.random(), 1.3) * 64);
    return clear(p, s * 2 - 8) ? s : 0;
  });
  group.add(big, fine);

  // --- gates ---
  const disc = new THREE.CircleGeometry(7.7, 72);
  const tones = [[0x00d2ff, 0x7a3cff], [0xa06bff, 0xff2fb4], [0xff35b8, 0x00c8ff]];
  const gates = GATES.map((z, i) => {
    const g = new THREE.Group();
    const body = props.clone("gate");
    const spin = props.clone("spin");
    const mat = new THREE.ShaderMaterial({
      vertexShader: "varying vec2 vP; void main() { vP = position.xy / 7.7; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader: MEMBRANE,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      uniforms: {
        tWisps: { value: wisps }, uTime: clock, uOn: { value: 0 }, uHit: { value: 0 },
        uA: { value: new THREE.Color(tones[i][0]) }, uB: { value: new THREE.Color(tones[i][1]) },
      },
    });
    const film = new THREE.Mesh(disc, mat);
    film.renderOrder = 64;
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
    return { g, body, spin, mat, board, plate };
  });
  const offCopy = onStageCopy((copy) => {
    if (!copy.jobs) return;
    gates.forEach((gate, i) => {
      const job = copy.jobs[i];
      if (!job) return;
      const ctx = gate.board.canvas.getContext("2d");
      ctx.clearRect(0, 0, 1024, 256);
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      ctx.fillStyle = "#ffffff";
      fit(ctx, job.title, 980, 112, 700, DISPLAY);
      ctx.fillText(job.title, 512, 108);
      ctx.fillStyle = "#7fe9ff";
      fit(ctx, job.period.toUpperCase(), 980, 54, 500, MONO);
      ctx.fillText(job.period.toUpperCase(), 512, 214);
      gate.board.texture.needsUpdate = true;
    });
  });

  const tint = new THREE.Color(1, 1, 1);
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
      props.show("gate", k);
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
        gate.plate.material.opacity = ramp(d, 200, 120) * ramp(d, 6, 26) * k;
      });
      return flash;
    },
    dispose() {
      offCopy();
      big.userData.dispose();
      fine.userData.dispose();
      pebbleGeo.forEach((g) => g.dispose());
      stone.dispose();
      disc.dispose();
      gates.forEach((gate) => {
        gate.mat.dispose();
        gate.board.texture.dispose();
        gate.plate.geometry.dispose();
        gate.plate.material.dispose();
      });
    },
  };
}
