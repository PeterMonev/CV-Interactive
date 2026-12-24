import * as THREE from "three";
import { SCREENS, SCREEN_AHEAD, screenStop } from "../route.js";
import { onStageCopy } from "../copy.js";
import { ramp, clamp } from "../timeline.js";

// Projects, beamed. Every screen is a few thousand tiles of a real screenshot:
// they fly in from behind the camera, lock into a picture, and come apart again
// as the visitor goes through it.

const W = 16;
const H = 9;

const VERT = /* glsl */ `
  attribute vec4 aCell;   // u, v, random, random
  varying vec2 vUv; varying float vGlow; varying float vEdge; varying vec2 vC;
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
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p + q, 1.0);
  }
`;

const FRAG = /* glsl */ `
  varying vec2 vUv; varying float vGlow; varying float vEdge; varying vec2 vC;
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
    float scan = 0.955 + 0.045 * sin(vUv.y * 720.0 - uTime * 5.0);
    float sweep = exp(-pow((fract(uTime * 0.09) * 1.5 - 0.2 - vUv.y) * 14.0, 2.0));
    c *= scan;
    c += uTone * sweep * 0.07;
    vec2 e = min(vUv, 1.0 - vUv);
    c += uTone * (exp(-min(e.x * 1.78, e.y) * 90.0)) * 1.1;
    vec3 loose = c * 0.8 + uTone * (1.1 + 1.6 * smoothstep(0.32, 0.5, max(abs(vC.x - 0.5), abs(vC.y - 0.5))));
    c = mix(c, loose, vGlow);
    gl_FragColor = vec4(mix(uTone * 0.35, c, uHas), vEdge);
  }
`;

const TONES = [0xff3ec9, 0x00d9ff, 0x8b5cf6, 0x5eead4, 0xff3ec9];

export function createScreens(stage, props) {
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
  let shots = [];

  // Decoded away from the main thread where the browser can do that. A
  // screenshot is a couple of megabytes of pixels by the time it is a texture.
  async function picture(url) {
    let t;
    try {
      const file = await (await fetch(url)).blob();
      t = new THREE.Texture(await createImageBitmap(file, { imageOrientation: "flipY", premultiplyAlpha: "none" }));
      t.flipY = false;
    } catch (err) {
      t = await new THREE.TextureLoader().loadAsync(url);
    }
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    t.needsUpdate = true;
    return t;
  }

  const screens = Array.from({ length: SCREENS }, (_, i) => {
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
    const frame = props.clone("frame");
    // what the projector throws on the dust in front of it
    const beam = new THREE.Mesh(
      new THREE.PlaneGeometry(W * 2.1, H * 2.3),
      new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
        uniforms: { uTone: { value: tone }, uOn: { value: 0 } },
        vertexShader: "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
        fragmentShader: `varying vec2 vUv; uniform vec3 uTone; uniform float uOn;
          void main() { vec2 p = (vUv - 0.5) * vec2(${(W * 2.1).toFixed(1)}, ${(H * 2.3).toFixed(1)}); vec2 d = max(abs(p) - vec2(${(W / 2).toFixed(1)}, ${(H / 2).toFixed(1)}), 0.0); gl_FragColor = vec4(uTone * exp(-length(d) * 0.75) * 0.20 * uOn, 1.0); }`,
      })
    );
    beam.position.z = -0.35;
    beam.renderOrder = 61;
    g.add(beam, mesh, frame);
    group.add(g);
    return { g, mat, frame, beam, tex: [], index: 0, mix: 0, hold: 0 };
  });

  const offCopy = onStageCopy((copy) => {
    if (copy.shots) shots = copy.shots;
  });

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
      const most = Math.max(0, ...shots.map((list) => list.length));
      for (let n = 0; n < most; n++) {
        for (let i = 0; i < SCREENS; i++) {
          if (over()) return;
          const url = shots[i] && shots[i][n];
          if (!url) continue;
          try {
            const t = await picture(url);
            if (over()) return t.dispose();
            renderer.initTexture(t);
            hang(screens[i], n, t);
          } catch (err) {
            // one page fewer to leaf through
          }
          await breathe();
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
        s.g.position.set(x, route.tall ? 3.6 : 0.3, screenStop(k) - SCREEN_AHEAD);
        s.g.scale.setScalar(size);
        s.g.rotation.y = route.tall ? 0 : -0.16;
      });
    },
    update(time, dt, z) {
      screens.forEach((s, k) => {
        const d = z - (screenStop(k) - SCREEN_AHEAD);
        s.g.visible = d > -14 && d < 130;
        if (!s.g.visible) return;
        const u = s.mat.uniforms;
        u.uIn.value = clamp((104 - d) / 74);
        u.uOut.value = clamp((13.0 - d) / 15);
        if (s.tex[0]) u.uHas.value += (1 - u.uHas.value) * Math.min(1, dt * 4);
        const there = ramp(d, 60, 34);
        s.beam.material.uniforms.uOn.value = there * (1 - u.uOut.value);
        const k2 = 1 + (1 - ramp(d, 84, 44)) * 0.7 + u.uOut.value * 1.1;
        s.frame.scale.set(k2, k2, 1);
        s.frame.position.z = (1 - there) * -4;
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
      offCopy();
      geo.dispose();
      quad.dispose();
      blank.dispose();
      screens.forEach((s) => {
        s.mat.dispose();
        s.beam.geometry.dispose();
        s.beam.material.dispose();
        s.tex.forEach((t) => t && t.dispose());
      });
    },
  };
}
