import * as THREE from "three";
import { surface } from "../surfaces.js";
import { bake } from "../bake.js";
import { createGlobe, dressWorlds } from "../globe.js";
import { createIce } from "../ice.js";
import { scatter, sign, wrap, lettering, MONO, DISPLAY } from "../props.js";
import { glacier } from "../stone.js";
import { createFleet, certificate, paper } from "../craft.js";
import { ball } from "../ball.js";
import { RING_START, PLATES, PLATE_STEP } from "../route.js";
import { ramp } from "../timeline.js";

// Certificates: a run along the rings of a gas giant. Eighteen satellites hang
// over the ice and each one carries a course.

const R = 430;
// a satellite belongs to the panel on the page from here until it has gone by
const READ = 19;
const FAR = 1480; // how far ahead of the start the planet sits
const IN = 1.22 * R;
const OUT = 3.47 * R; // the edge lies just outside the station's far door
const LEVEL = -7; // how far under the ship the ring lies

// density and tone of the ring at a radius, shared by the ring itself and by
// the shadow it throws on the planet
const RING_FN = /* glsl */ `
  uniform sampler2D tBands;
  vec4 ringAt(float r) {
    float k = (r - ${IN.toFixed(1)}) / ${(OUT - IN).toFixed(1)};
    vec4 b = texture2D(tBands, vec2(k, 0.5));
    b.a *= smoothstep(0.0, 0.02, k) * smoothstep(1.0, 0.94, k);
    return b;
  }
`;

const GIANT = /* glsl */ `

  ${RING_FN}
  vec3 surface() {
    vec2 at = vUv + vec2(uTime * 0.00022, 0.0);
    vec3 c = texture2D(tA, at).rgb;
    const vec3 GREY = vec3(0.35, 0.45, 0.20);
    float g = texture2D(tGrain, vUv * vec2(120.0, 60.0)).r, l = dot(c, GREY);
    // the pale belts stand higher than the dark ones, and where the sun is low
    // they throw shadows
    float l1 = dot(texture2D(tA, at + slide(Along * 0.0032)).rgb, GREY), l2 = dot(texture2D(tA, at + slide(Along * 0.0095)).rgb, GREY);
    float relief = clamp(1.0 + (l - l1) * 2.1 + (l - l2) * 1.0, 0.30, 1.8);
    c = max(mix(vec3(l), c, 1.42), 0.0) * vec3(1.06, 0.94, 1.04) * (0.93 + 0.14 * g);
    // the ring's own shadow, lying across the clouds
    float t = -N.y / (abs(S.y) < 1e-3 ? 1e-3 : S.y);
    float r = length((N + S * t).xz), shade = t > 0.0 ? ringAt(r * ${R.toFixed(1)}).a : 0.0;
    float day = pow(max(mu, 0.0), 0.80) * smoothstep(-0.03, 0.07, mu);
    vec3 col = c * (sunlight(0.6) * day * mix(relief, 1.0, smoothstep(0.40, 1.0, mu) * 0.5) * (1.0 - shade * 0.80) + dome() * 0.5);
    // the ring is as bright as a moon on the side that has no sun
    col += c * vec3(0.55, 0.34, 0.95) * 0.050 * night();
    // and there are storms there, with nobody to see them
    float dark = night();
    if (dark > 0.0) {
      vec2 cell = vUv * vec2(34.0, 17.0), id = floor(cell);
      float a = fract(sin(dot(id, vec2(12.9898, 78.233))) * 43758.5453), beat = uTime * (0.23 + a * 0.35) + a * 40.0;
      float on = step(0.80, fract(sin(dot(id + floor(beat) * 3.1, vec2(41.3, 289.1))) * 24634.6345)) * step(0.30, cosLat);
      float f = fract(beat), flash = (exp(-f * 26.0) + 0.7 * exp(-abs(f - 0.16) * 60.0)) * on;
      // what is seen of it is the cloud above, lit from inside
      vec2 q = fract(cell) - 0.5 + (texture2D(tGrain, vUv * vec2(26.0, 13.0)).rg - 0.5) * 0.9;
      float d2 = dot(q, q), cloud = smoothstep(0.10, 0.55, l * 1.6 + (g - 0.5) * 0.5);
      col += (vec3(0.40, 0.34, 1.0) * exp(-d2 * 22.0) * cloud * 0.55 + vec3(0.80, 0.78, 1.0) * exp(-d2 * 240.0) * 1.2) * flash * dark;
    }
    return col;
  }
`;

export async function createOrbit(stage, props, breath) {
  const { renderer, grain, clock, small } = stage;
  const group = new THREE.Group();

  const bands = bake(
    renderer,
    /* glsl */ `
      precision highp float; varying vec2 vUv;
      float h(float p) { return fract(sin(p * 127.1) * 43758.5453); }
      float n1(float p) { float i = floor(p), f = fract(p); return mix(h(i), h(i + 1.0), f * f * (3.0 - 2.0 * f)); }
      void main() {
        float k = vUv.x;
        float a = n1(k * 21.0) * 0.50 + n1(k * 74.0 + 7.0) * 0.36 + n1(k * 260.0 + 3.0) * 0.34;
        float gap = smoothstep(0.0, 0.010, abs(k - 0.415) - 0.015) * smoothstep(0.0, 0.006, abs(k - 0.672) - 0.006) * smoothstep(0.0, 0.004, abs(k - 0.21) - 0.004) * smoothstep(0.0, 0.004, abs(k - 0.835) - 0.007);
        float tone = n1(k * 23.0 + 2.0);
        vec3 c = mix(vec3(0.34, 0.16, 0.95), vec3(1.0, 0.16, 0.60), smoothstep(0.30, 0.70, tone));
        c = mix(c, vec3(0.12, 0.66, 1.0), smoothstep(0.55, 0.85, n1(k * 34.0 + 11.0)));
        c = mix(c, vec3(0.90, 0.86, 1.0), 0.16 + 0.34 * smoothstep(0.6, 1.0, n1(k * 120.0 + 5.0)));
        gl_FragColor = vec4(c, clamp((a * 1.55 - 0.52) * gap, 0.0, 1.0));
      }
    `,
    2048,
    1,
    { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping }
  );

  const sun = { value: new THREE.Vector3(0, 0, -1) };
  // how much of all this has come out of the sky
  const seen = { value: 1 };
  const globe = createGlobe(stage, {
    radius: R, geometry: ball(R, small ? 96 : 192, small ? 64 : 128),
    air: { height: 0.0042, blue: [0.060, 0.085, 0.240], ozone: [0.004, 0.050, 0.002], dust: 0.012, power: 1.25, night: [0.0030, 0.0014, 0.0060] },
    dome: [0.08, 0.05, 0.16], white: 1.75, surface: GIANT, uniforms: { tBands: { value: bands.texture } },
  });
  globe.expect(1);
  let worn = [];
  await breath();

  const ringGeo = new THREE.RingGeometry(IN, OUT, small ? 160 : 288, 1);
  ringGeo.rotateX(-Math.PI / 2);
  const ring = new THREE.Mesh(
    ringGeo,
    new THREE.ShaderMaterial({
      side: THREE.DoubleSide, transparent: true, depthWrite: false,
      uniforms: { tBands: { value: bands.texture }, tGrain: { value: grain }, uSun: sun, uCentre: globe.u.uCentre, uShow: seen },
      vertexShader: "varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }",
      fragmentShader: /* glsl */ `
        varying vec3 vW; uniform sampler2D tGrain; uniform vec3 uSun, uCentre; uniform float uShow;
        ${RING_FN}
        float h1(float p) { return fract(sin(p * 91.345) * 47453.5453); }
        float n1(float p) { float i = floor(p), f = fract(p); return mix(h1(i), h1(i + 1.0), f * f * (3.0 - 2.0 * f)); }
        void main() {
          vec3 d = vW - uCentre;
          float r = length(d.xz);
          vec4 b = ringAt(r);
          vec3 v = vW - cameraPosition;
          float dist = length(v); v /= dist;
          // Grooves within the grooves, down to a hand's breadth, each kind only
          // for as long as a pixel is finer than it is.
          float px = length(vec2(dFdx(r), dFdy(r)));
          float fine = (n1(r * 0.9) - 0.5) * 0.70 * smoothstep(0.80, 0.20, px) + (n1(r * 3.7 + 9.0) - 0.5) * 0.55 * smoothstep(0.20, 0.05, px) + (n1(r * 15.0 + 4.0) - 0.5) * 0.40 * smoothstep(0.050, 0.012, px);
          float a = clamp(b.a * (1.0 + fine * 1.1), 0.0, 1.0);
          // the pieces themselves are drawn near the ship; what is left for the
          // sheet there is the dust between them
          float near = smoothstep(210.0, 24.0, dist);
          float dust = texture2D(tGrain, vW.xz * 0.021).r * 0.6 + texture2D(tGrain, vW.xz * 0.0063 + 0.4).r * 0.4;
          a *= mix(1.0, 0.16 + 0.44 * smoothstep(0.30, 0.72, dust), near);
          float mu = dot(v, uSun);
          float fwd = pow(max(mu, 0.0), 9.0) * 3.4 + pow(max(mu, 0.0), 60.0) * 7.0;
          // the planet stands between part of the ring and the light
          float t = dot(uCentre - vW, uSun);
          float miss = length(vW + uSun * t - uCentre);
          float lit = t > 0.0 ? smoothstep(${(R * 0.985).toFixed(1)}, ${(R * 1.02).toFixed(1)}, miss) : 1.0;
          vec3 ice = mix(b.rgb, vec3(0.88, 0.90, 1.0), 0.16 + 0.22 * n1(r * 0.21 + 3.0));
          vec3 c = ice * (0.66 + fine * 0.35 + fwd) * lit + b.rgb * vec3(0.10, 0.05, 0.20) * 0.6;
          float edge = smoothstep(2.0, 22.0, dist);
          gl_FragColor = vec4(c, a * edge * 0.92 * uShow);
        }
      `,
    })
  );
  ring.renderOrder = 57;

  const body = new THREE.Group();
  body.add(globe.group);
  body.position.set(-190, LEVEL, RING_START - FAR);
  globe.mesh.rotation.y = 1.9;
  ring.position.copy(body.position);
  group.add(body, ring);

  // --- ice ---
  const grains = createIce({ small, clock, grain, bands: bands.texture, inner: IN, outer: OUT, radius: R, level: LEVEL, sun, show: seen });
  group.add(grains.group);
  await breath();
  const ice = glacier(grain, stage.stone.texture, { small, fog: 0.0050, time: clock, show: seen });
  const len = PLATES * PLATE_STEP + 190;
  const chunks = scatter(props.ice, ice, small ? 170 : 430, (i, p) => {
    const s = 0.16 + Math.pow(Math.random(), 4) * (i % 9 === 0 ? 4.6 : 1.7);
    p.set((Math.random() - 0.5) * 150, -6.4 + (Math.random() - 0.5) * 2.4 - s * 0.35, RING_START - 14 - Math.random() * len);
    if (Math.abs(p.x) < 4 && s > 0.8) p.x += Math.sign(p.x || 1) * 6;
    return s;
  });
  await breath();
  const shards = scatter(props.chips, ice, small ? 420 : 1500, (i, p) => {
    const s = 0.05 + Math.pow(Math.random(), 3) * 0.30;
    p.set((Math.random() + Math.random() - 1) * 62, -6.1 + (Math.random() + Math.random() - 1) * 1.7, RING_START - 14 - Math.random() * len);
    return s;
  });
  [...chunks.children, ...shards.children].forEach((m) => (m.renderOrder = 8));
  group.add(chunks, shards);

  // --- satellites ---
  await breath();
  const fleet = createFleet(stage, props.parts, PLATES, seen);
  group.add(fleet.group);
  const plates = [];
  const W = small ? 768 : 1152;
  const H = Math.round(W / 2.202);
  const tone = ["#00e5ff", "#ff3ec9", "#a78bfa", "#5eead4"];
  const pane = new THREE.PlaneGeometry(4.14, 1.88);
  for (let i = 0; i < PLATES; i++) {
    if (i % 4 === 0) await breath();
    const face = sign(W, H, () => {});
    const glass = surface(grain, { color: 0x04050c, roughness: 0.10, wear: 0, grime: 0, occlusion: 0, detail: 0, fog: 0.0042, vary: false, show: seen });
    glass.emissive.set(0xffffff);
    glass.emissiveMap = face.texture;
    const m = new THREE.Mesh(pane, glass);
    m.matrixAutoUpdate = false;
    m.visible = false;
    const side = i % 2 ? 1 : -1;
    m.userData = {
      i, side, face, hover: 0, matrix: new THREE.Matrix4(), lean: 0,
      base: new THREE.Vector3(side * 4.7, 0.55 + Math.sin(i * 2.4) * 0.75, RING_START - 20 - i * PLATE_STEP),
    };
    plates.push(m);
    group.add(m);
  }
  const words = lettering(breath, ({ certs = [] }) => {
    const sheets = tone.map((c, n) => paper(W, H, c, tone[(n + 1) % 4]));
    return [
      ...sheets.flatMap((s) => s.steps),
      ...plates.map((m) => () => {
        const { i, face } = m.userData;
        const cert = certs[i];
        m.userData.ready = !!cert;
        if (!cert) return;
        const ink = { index: i, total: certs.length, holder: "Peter Monev", accent: tone[i % 4], other: tone[(i + 1) % 4] };
        certificate(face.canvas.getContext("2d"), W, H, sheets[i % 4].canvas, { ...cert, ...ink }, { wrap, MONO, DISPLAY });
        face.texture.needsUpdate = true;
      }),
    ];
  });
  await words.done;

  const eye = new THREE.Vector3();
  const at = new THREE.Vector3();
  const size = new THREE.Vector3();
  const euler = new THREE.Euler();
  const quat = new THREE.Quaternion();
  const face = new THREE.Matrix4().makeTranslation(0, 0, 0.0165); // the display faces the way we come from
  const seenNow = [];
  return {
    group,
    plates,
    planet: { position: new THREE.Vector3(), radius: R },
    dressed: false,
    async fetch(renderer, breathe, over) {
      worn = await dressWorlds(renderer, [["giant", true, [[globe, "tA"]]]], { small, breathe, over });
      if (over()) worn.forEach((t) => t.dispose());
      this.dressed = true;
    },
    layout(route) {
      group.position.set(route.base[0], route.base[1], 0);
      const tall = route.tall;
      plates.forEach((m) => {
        const { i, side, base } = m.userData;
        if (tall) base.set(side * 0.62, 1.5 + (i % 2) * 0.9, base.z);
        else base.set(side > 0 ? 4.9 : -4.1, side > 0 ? 0.9 + Math.sin(i * 2.4) * 0.5 : 1.9 + Math.sin(i * 2.4) * 0.5, base.z);
      });
    },
    update(time, dt, sunDir, camera, active, k) {
      sun.value.copy(sunDir);
      seen.value = k;
      globe.update(time, sunDir, k);
      this.planet.position.copy(globe.u.uCentre.value);
      camera.getWorldPosition(eye).sub(group.position);
      grains.update(eye, this.planet.position, camera, stage.px * 900);
      let now = -1;
      let best = 1e9;
      seenNow.length = 0;
      plates.forEach((m) => {
        const s = m.userData;
        const ahead = eye.z - s.base.z;
        m.visible = s.ready && ahead > -3 && ahead < 170;
        if (!m.visible) return;
        // a dozen pixels across out there, so it may as well grow into them
        size.setScalar(Math.max(1e-3, ramp(ahead, 170, 132)));
        // turn to face whoever is reading, and swing aside as they go by
        const near = ramp(ahead, 40, 9);
        const away = ramp(ahead, 7, 0);
        at.set(s.base.x + s.side * away * 2.6, s.base.y + Math.sin(time * 0.5 + s.i) * 0.10, s.base.z);
        const yaw = Math.atan2(eye.x - at.x, eye.z - at.z + 6) * 0.75;
        euler.set(Math.sin(time * 0.33 + s.i * 1.7) * 0.03, yaw + s.side * 0.10 * (1 - near) - s.side * away * 0.7, Math.sin(time * 0.27 + s.i) * 0.035 + s.side * away * 0.5);
        s.matrix.compose(at, quat.setFromEuler(euler), size);
        s.lean = -0.34 + Math.sin(time * 0.11 + s.i * 1.3) * 0.10;
        seenNow.push(s);
        m.matrix.multiplyMatrices(s.matrix, face);
        m.matrixWorldNeedsUpdate = true;
        s.hover += ((active === s.i ? 1 : 0) - s.hover) * Math.min(1, dt * 9);
        m.material.emissiveIntensity = 0.95 + near * 0.25 + s.hover * 0.75;
        const d = Math.abs(ahead - READ);
        if (d < best) {
          best = d;
          now = s.i;
        }
      });
      fleet.place(seenNow);
      return now;
    },
    dispose() {
      words.off();
      bands.dispose();
      globe.mesh.geometry.dispose();
      globe.dispose();
      grains.dispose();
      worn.forEach((t) => t.dispose());
      ringGeo.dispose();
      ring.material.dispose();
      chunks.userData.dispose();
      shards.userData.dispose();
      ice.dispose();
      fleet.dispose();
      pane.dispose();
      plates.forEach((m) => {
        m.userData.face.texture.dispose();
        m.material.dispose();
      });
    },
  };
}
