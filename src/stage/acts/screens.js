import * as THREE from "three";
import { SCREENS, SCREEN_AHEAD, screenStop } from "../route.js";
import { getStageCopy } from "../copy.js";
import { ramp, clamp } from "../timeline.js";
import { pour } from "../pour.js";
import { sign, fit, lettering, DISPLAY } from "../props.js";

// Projects, beamed. Every screen is a few thousand tiles of a real screenshot:
// they fly in from behind the camera, lock into a picture, and come apart again
// as the visitor goes through it. It hangs the way a painting does, with a lamp
// over it and a plate with its name under it.

const W = 16;
const H = 9;

const VERT = /* glsl */ `
  attribute vec4 aCell;   // u, v, random, random
  varying vec2 vUv; varying float vGlow; varying float vEdge; varying vec2 vC; varying vec3 vBack;
  uniform float uIn, uOut, uTime; uniform vec2 uGrid;
  vec3 turn(vec3 p, vec3 ax, float a) { float c = cos(a); return p * c + cross(ax, p) * sin(a) + ax * dot(ax, p) * (1.0 - c); }
  void main() {
    vec2 cell = 1.0 / uGrid;
    vec2 c = aCell.xy;
    vUv = c + (uv - 0.5) * cell * 1.03;
    vC = uv;
    vec3 home = vec3((c.x - 0.5) * ${W.toFixed(1)}, (c.y - 0.5) * ${H.toFixed(1)}, 0.0);
    // arrive in a sweep across the picture, leave from the middle outwards
    float a = clamp((uIn * 1.75 - (c.x * 0.45 + aCell.z * 0.30)), 0.0, 1.0);
    a = 1.0 - pow(1.0 - a, 3.0);
    float mid = length((c - 0.5) * vec2(1.0, 0.62));
    float b = clamp(uOut * 1.9 - mid * 1.1 - aCell.w * 0.22, 0.0, 1.0);
    b = b * b;
    vec3 ax = normalize(vec3(aCell.z - 0.5, aCell.w - 0.5, 0.35));
    vec3 from = home * (1.7 + aCell.w * 1.6) + vec3((aCell.z - 0.5) * 16.0, (aCell.w - 0.5) * 12.0, -34.0 - 46.0 * aCell.z);
    vec3 to = home * (1.0 + 1.9 * (0.4 + aCell.z)) + vec3(normalize(home.xy + 0.001) * (3.0 + 9.0 * aCell.w), 9.0 + 16.0 * aCell.z);
    vec3 p = mix(mix(from, home, a), to, b);
    float loose = (1.0 - a) + b;
    // settled tiles overlap by a hair, or the sky shows through the joints
    vec3 q = vec3((uv - 0.5) * cell * vec2(${W.toFixed(1)}, ${H.toFixed(1)}), 0.0) * mix(1.03, 0.55, clamp(loose * 4.0, 0.0, 1.0));
    q = turn(q, ax, loose * (5.0 + aCell.z * 7.0));
    vGlow = clamp(loose * 1.4, 0.0, 1.0);
    vEdge = smoothstep(0.0, 0.10, a) * (1.0 - smoothstep(0.55, 1.0, b));
    mat3 m = mat3(modelViewMatrix);
    vec3 eye = -(modelViewMatrix[3].xyz * m) / dot(m[0], m[0]);
    vBack = reflect(home + vec3((uv - 0.5) * cell * vec2(${W.toFixed(1)}, ${H.toFixed(1)}), 0.0) - eye, vec3(0.0, 0.0, 1.0));
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p + q, 1.0);
  }
`;

const FRAG = /* glsl */ `
  varying vec2 vUv; varying float vGlow; varying float vEdge; varying vec2 vC; varying vec3 vBack;
  uniform sampler2D tA, tB; uniform float uMix, uTime, uHas; uniform vec3 uTone; uniform vec2 uCoverA, uCoverB;
  vec3 shot(sampler2D t, vec2 c) { return texture2D(t, (vUv - vec2(0.5, 1.0)) * c + vec2(0.5, 1.0)).rgb; }
  void main() {
    if (vEdge < 0.01) discard;
    float wipe = smoothstep(uMix * 1.24 - 0.12, uMix * 1.24 - 0.12 + 0.10, 1.0 - vUv.y);
    vec3 a = shot(tA, uCoverA), b = shot(tB, uCoverB);
    vec3 c = mix(b, a, wipe);
    // a page is mostly white paper, and paper lit like this hurts in the dark
    float pap = min(c.r, min(c.g, c.b));
    c *= 0.94 - 0.42 * smoothstep(0.35, 1.0, pap);
    float line = exp(-pow((1.0 - vUv.y - (uMix * 1.24 - 0.07)) * 60.0, 2.0)) * step(0.004, uMix) * step(uMix, 0.996);
    c += uTone * line * 2.4;
    float sweep = exp(-pow((fract(uTime * 0.09) * 1.5 - 0.2 - vUv.y) * 14.0, 2.0));
    c += uTone * sweep * 0.07;
    vec2 e = min(vUv, 1.0 - vUv);
    c += uTone * (exp(-min(e.x * 1.78, e.y) * 110.0)) * 0.45;
    // the lamp over it
    vec2 q = vec2(max(abs(vUv.x - 0.5) * ${W.toFixed(1)} - 2.7, 0.0), (1.0 - vUv.y) * ${H.toFixed(1)} + 1.0);
    c = c * (0.82 + 0.72 / (1.0 + dot(q, q) * 0.22)) + vec3(0.80, 0.90, 1.0) * 0.035 / (1.0 + dot(q, q) * 0.5);
    // and the glass in front of it, with two long windows of some studio in it
    vec3 r = normalize(vBack);
    float s = r.x * 1.35 + r.y * 0.62;
    float pane = smoothstep(0.02, 0.05, s) * smoothstep(0.23, 0.19, s) + 0.6 * smoothstep(0.255, 0.27, s) * smoothstep(0.32, 0.30, s);
    float slant = 1.0 - clamp(r.z, 0.0, 1.0);
    c += vec3(0.78, 0.88, 1.0) * pane * (0.030 + 0.5 * slant * slant);
    vec3 loose = c * 0.8 + uTone * (1.1 + 1.6 * smoothstep(0.32, 0.5, max(abs(vC.x - 0.5), abs(vC.y - 0.5))));
    c = mix(c, loose, vGlow);
    gl_FragColor = vec4(mix(uTone * 0.35, c, uHas), vEdge);
  }
`;

const TONES = [0xff3ec9, 0x00d9ff, 0x8b5cf6, 0x5eead4, 0xff3ec9];

export async function createScreens(stage, props, breath) {
  const { clock, small } = stage;
  const group = new THREE.Group();
  const gx = small ? 48 : 80;
  const gy = small ? 27 : 45;
  const geo = new THREE.InstancedBufferGeometry();
  const quad = new THREE.PlaneGeometry(1, 1);
  geo.setIndex(quad.index);
  geo.setAttribute("position", quad.attributes.position);
  geo.setAttribute("uv", quad.attributes.uv);
  const cell = new Float32Array(gx * gy * 4);
  for (let j = 0; j < gy; j++) {
    for (let i = 0; i < gx; i++) cell.set([(i + 0.5) / gx, (j + 0.5) / gy, Math.random(), Math.random()], (j * gx + i) * 4);
  }
  geo.setAttribute("aCell", new THREE.InstancedBufferAttribute(cell, 4));
  geo.instanceCount = gx * gy;

  const blank = new THREE.DataTexture(new Uint8Array([8, 12, 28, 255]), 1, 1);
  blank.needsUpdate = true;

  const screens = [];
  for (let i = 0; i < SCREENS; i++) {
    await breath();
    const g = new THREE.Group();
    const tone = new THREE.Color(TONES[i]);
    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, transparent: true,
      uniforms: {
        tA: { value: blank }, tB: { value: blank }, uCoverA: { value: new THREE.Vector2(1, 1) }, uCoverB: { value: new THREE.Vector2(1, 1) },
        uMix: { value: 0 }, uIn: { value: 0 }, uOut: { value: 0 }, uTime: clock, uHas: { value: 0 }, uTone: { value: tone }, uGrid: { value: new THREE.Vector2(gx, gy) },
      },
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    mesh.renderOrder = 62;
    const lights = [TONES[i], 0xff3ec9, 0x4dffcf];
    const on = { value: 0 };
    const frame = props.clone("frame", { lights, on });
    const hang = props.clone("hang", { lights, on });
    const plate = sign(small ? 600 : 1200, small ? 80 : 160, () => {});
    const name = new THREE.Mesh(new THREE.PlaneGeometry(5.7, 0.76), new THREE.MeshBasicMaterial({ map: plate.texture, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    name.position.set(0, -5.67, 0.058);
    name.renderOrder = 63;
    const rig = new THREE.Group();
    rig.add(frame, hang, name);
    // what the projector throws on the dust in front of it
    const beam = new THREE.Mesh(
      new THREE.PlaneGeometry(W * 2.1, H * 2.3),
      new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        uniforms: { uTone: { value: tone }, uOn: { value: 0 }, uOut: { value: 0 } },
        vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
        // It opens from the middle, like the tiles in front of it: what is left when
        // the ship gets there is light on the frame, not a coloured pane to fly through.
        fragmentShader: `varying vec2 vUv; uniform vec3 uTone; uniform float uOn, uOut;
          void main() {
            vec2 p = (vUv - 0.5) * vec2(${(W * 2.1).toFixed(1)}, ${(H * 2.3).toFixed(1)});
            vec2 q = abs(p) - vec2(${(W / 2).toFixed(1)}, ${(H / 2).toFixed(1)});
            float mid = length(p / vec2(${W.toFixed(1)}, ${H.toFixed(1)}) * vec2(1.0, 0.62));
            float open = smoothstep(0.0, 0.30, uOut * 1.9 - mid * 1.1);
            float pane = mix(1.0, exp(min(max(q.x, q.y), 0.0) * 1.1), open);
            gl_FragColor = vec4(uTone * exp(-length(max(q, 0.0)) * 0.75) * pane * 0.20 * uOn, 1.0);
          }`,
      })
    );
    beam.position.z = -0.35;
    beam.renderOrder = 61;
    g.add(beam, mesh, rig);
    group.add(g);
    screens.push({ g, mat, rig, on, shows: [frame.userData.show, hang.userData.show], plate, name, beam, tex: [], index: 0, mix: 0, hold: 0 });
  }

  const words = lettering(breath, ({ works = [] }) =>
    screens.map(({ plate: { canvas, texture } }, i) => () => {
      if (!works[i]) return;
      const c = canvas.getContext("2d");
      const [w, h] = [canvas.width, canvas.height];
      c.clearRect(0, 0, w, h);
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.fillStyle = "#eef3ff";
      c.letterSpacing = `${h * 0.012}px`;
      fit(c, works[i], w * 0.88, h * 0.56, 600, DISPLAY);
      c.fillText(works[i], w / 2, h * 0.47);
      c.fillStyle = `#${new THREE.Color(TONES[i]).getHexString()}`;
      c.fillRect(w * 0.42, h * 0.87, w * 0.16, h * 0.03);
      texture.needsUpdate = true;
    })
  );
  await words.done;

  function cover(texture, out) {
    const im = texture.image;
    const r = im.width / im.height;
    const want = W / H;
    if (r > want) out.set(want / r, 1);
    else out.set(1, r / want);
  }
  function hang(s, n, t) {
    s.tex[n] = t;
    if (n) return;
    s.mat.uniforms.tA.value = t;
    cover(t, s.mat.uniforms.uCoverA.value);
  }

  return {
    group,
    screens,
    // First the front page of every project, then the others, one at a time.
    async fetch(renderer, breathe, over) {
      const { shots = [] } = getStageCopy();
      const most = Math.max(0, ...shots.map((list) => list.length));
      for (let n = 0; n < most; n++) {
        for (let i = 0; i < SCREENS; i++) {
          if (over()) return;
          const url = shots[i] && shots[i][n];
          if (!url) continue;
          // without it there is one page fewer to leaf through
          const t = await pour(url, { colour: true, round: false })(renderer, { anisotropy: 8, breathe, over }).catch(() => null);
          if (t) hang(screens[i], n, t);
        }
      }
      return undefined;
    },
    layout(route) {
      group.position.set(route.far[0], route.far[1], 0);
      let x = 0;
      let size = 0.40;
      if (!route.tall) {
        // Between the last letter of the panel on the page and the edge of the
        // window, whatever the window is. The panel's own measure is in
        // stage.css under .act-in and .act-deck.
        const w = stage.width;
        const text = Math.min(w, 1400) * 0.88;
        const from = (w - Math.min(w, 1400) * 0.88) / 2 + Math.min(520, text * 0.44) + 26;
        const half = Math.tan((42 * Math.PI) / 360) * SCREEN_AHEAD * (w / stage.height);
        const l = (from / w) * 2 - 1;
        const r = 0.965;
        x = ((l + r) / 2) * half;
        size = Math.min(1.04, ((r - l) * half) / (W + 1.1));
      }
      screens.forEach((s, k) => {
        s.home = [x, route.tall ? 3.6 : 0.3, route.tall ? 0 : -0.16];
        s.g.position.z = screenStop(k) - SCREEN_AHEAD;
        s.g.scale.setScalar(size);
      });
    },
    update(time, dt, z) {
      screens.forEach((s, k) => {
        const d = z - (screenStop(k) - SCREEN_AHEAD);
        s.g.visible = d > -16 && d < 130;
        if (!s.g.visible) return;
        const show = ramp(d, 122, 88) * ramp(d, -8, 2);
        s.shows.forEach((v) => (v.value = show));
        const u = s.mat.uniforms;
        u.uIn.value = clamp((104 - d) / 74);
        // It starts to give way as the ship closes in and is still coming apart
        // when the ship is through: over in the last few metres it was one
        // notch of the wheel from whole to gone.
        u.uOut.value = clamp((14.5 - d) / 19);
        if (s.tex[0]) u.uHas.value += (1 - u.uHas.value) * Math.min(1, dt * 4);
        // It hangs beside the words about it, and by the time the ship is there it
        // has moved in front of the ship: the way on is through the middle of it.
        const aside = 1 - ramp(d, 16, 5);
        s.g.position.x = s.home[0] * aside;
        s.g.position.y = s.home[1] * aside;
        s.g.rotation.y = s.home[2] * aside;
        const there = ramp(d, 60, 34);
        s.beam.material.uniforms.uOn.value = there * (1 - u.uOut.value);
        s.beam.material.uniforms.uOut.value = u.uOut.value;
        s.on.value = (0.25 + 0.75 * there) * (1 - u.uOut.value * 0.8);
        s.name.material.color.setScalar(1.15 * there * show);
        const k2 = 1 + (1 - ramp(d, 84, 44)) * 0.7 + u.uOut.value ** 2 * 1.3;
        s.rig.scale.set(k2, k2, 1);
        s.rig.position.z = (1 - there) * -4;
        s.g.rotation.z = Math.sin(time * 0.3 + k) * 0.006;
        // leaf through the other pages of the project while it is being read
        const n = s.tex.filter(Boolean).length;
        if (n > 1 && there > 0.95) {
          s.hold += dt;
          if (s.hold > 3.4) {
            const next = (s.index + 1) % n;
            if (u.tB.value !== s.tex[next]) {
              u.tB.value = s.tex[next];
              cover(s.tex[next], u.uCoverB.value);
            }
            s.mix = Math.min(1, s.mix + dt / 1.1);
            u.uMix.value = s.mix;
            if (s.mix >= 1) {
              u.tA.value = s.tex[next];
              u.uCoverA.value.copy(u.uCoverB.value);
              u.uMix.value = 0;
              s.mix = 0;
              s.hold = 0;
              s.index = next;
            }
          }
        }
      });
    },
    dispose() {
      words.off();
      geo.dispose();
      quad.dispose();
      blank.dispose();
      screens.forEach((s) => {
        s.mat.dispose();
        s.plate.texture.dispose();
        s.name.geometry.dispose();
        s.name.material.dispose();
        s.beam.geometry.dispose();
        s.beam.material.dispose();
        s.tex.forEach((t) => t && t.dispose());
      });
    },
  };
}
