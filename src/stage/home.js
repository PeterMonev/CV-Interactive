import * as THREE from "three";
import { AIR, airUniforms, rim } from "./air.js";
import { ONE } from "./bake.js";
import { clamp } from "./timeline.js";
import { picture } from "./picture.js";
import { ball } from "./ball.js";
import { blur, frame, pour } from "./pour.js";
import { HOME, skyFile } from "./files.js";

// The world the trip starts from.
//
// Only one side of it is ever seen, so only that side is there: three grey
// pictures laid on the ball like a skull cap, each sharp enough for the lowest
// the camera gets. The coasts, the weather and the streets were grown ahead of
// time by tools/bake/home.js; the light on them is worked out here.

// how the pictures are turned on the ball, and where in them the weather is worst
const TURN = 0;
const STORMS = [[-0.10, 0.12], [0.34, 0.05], [0.10, -0.42], [-0.46, 0.34]];
const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

// Half the size to begin with, whatever the screen: a third of the bytes, and
// nobody has looked closely yet.
export const homePictures = () => Promise.all(HOME.map((n) => picture(skyFile(`home-${n}-s`))));

const PATCH = /* glsl */ `
  uniform mat3 uPatch;
  const float SPAN = 1.117;
  vec2 spot(vec3 p) {
    float s = sqrt(max(1.0 - p.z * p.z, 1e-10));
    return 0.5 + 0.5 * p.xy * (s > 1e-4 ? acos(clamp(p.z, -1.0, 1.0)) / s : 1.0) / SPAN;
  }
`;

export function createHomeWorld(renderer, grain, { small }) {
  const R = 150;
  const group = new THREE.Group();
  const blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  blank.needsUpdate = true;

  const shared = {
    uOne: ONE,
    uCentre: { value: new THREE.Vector3() },
    uSun: { value: new THREE.Vector3(0, 0, -1) },
    uR: { value: R },
    uShow: { value: 0 },
    ...airUniforms(),
  };
  const u = {
    ...shared,
    tCloud: { value: blank },
    tLamps: { value: blank },
    tLand: { value: blank },
    tGrain: { value: grain },
    uPatch: { value: new THREE.Matrix3() },
    uTime: { value: 0 },
    uDrift: { value: 0 },
    uLens: { value: new THREE.Vector3(3.1, 3.1, 3.1) },
    uStorm: { value: Array.from({ length: 4 }, () => new THREE.Vector4(0, 0, 1, 0)) },
  };

  const ground = new THREE.Mesh(
    ball(R, small ? 160 : 256, small ? 80 : 128),
    new THREE.ShaderMaterial({
      uniforms: u,
      defines: small ? { LITE: 1 } : {},
      vertexShader: /* glsl */ `
        varying vec3 vW, vN;
        void main() {
          vec4 w = modelMatrix * vec4(position, 1.0);
          vW = w.xyz;
          vN = mat3(modelMatrix) * normal;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vW, vN;
        uniform sampler2D tCloud, tLamps, tLand, tGrain;
        uniform vec3 uCentre, uSun; uniform vec4 uStorm[4];
        uniform vec3 uLens; uniform float uR, uShow, uTime, uDrift; uniform int uOne;
        ${AIR}
        ${PATCH}
        const float DECK = 0.0042; // how high the clouds are
        // It stands high and ahead, where the sea throws it back at the ship.
        const vec3 MOON = vec3(-0.100, 0.742, -0.663);
        float lampsAt(vec2 at, float blur) { float a = texture2D(tLamps, at, blur).r; return -log(1.0 - min(a * a, 0.985)) * 0.8; }
        void main() {
          vec3 view = normalize(cameraPosition - vW);
          vec3 n = uPatch * normalize(vN), v = uPatch * view, s = uPatch * uSun;
          float nv = dot(n, v);
          vec2 at = spot(n);

          // --- clouds: a layer above the ground, so they slide over it ---
          float rise = -nv + sqrt(nv * nv + 2.0 * DECK + DECK * DECK);
          vec3 p = normalize(n + v * rise);
          p = normalize(p + cross(vec3(0.42, 0.78, 0.46), p) * uDrift);
          vec2 up = spot(p);
          float c = texture2D(tCloud, up).r;
          vec4 g1 = texture2D(tGrain, up * 23.0);
          vec2 g2 = texture2D(tGrain, up * 71.0 + 0.37).rg;
          // a thread of cloud is a row of small ones
          float fray = (g1.r - 0.5) * 0.50 + (g2.r - 0.5) * 0.34;
          float puff = g1.a * 0.65 + texture2D(tGrain, up * 41.0 + 0.61).a * 0.35;
          c = clamp(c + fray * smoothstep(0.02, 0.40, c) * (1.0 - c * 0.62), 0.0, 1.0);
          c *= mix(0.42 + 1.05 * puff, 1.0, smoothstep(0.35, 0.95, c));

          float mu = dot(p, s);
          vec3 moon = uPatch * MOON;
          float day = smoothstep(-0.14, 0.02, mu);
          vec3 from = normalize(mix(moon, s, day));
          vec3 along = from - p * dot(p, from);
          along /= max(length(along), 1e-4);
          vec2 to = spot(normalize(p + along * 0.004)) - up;
          float c1 = texture2D(tCloud, up + to).r;
          #ifdef LITE
            float c2 = c1;
          #else
            float c2 = texture2D(tCloud, up + to * 3.2).r;
          #endif
          // towards the sun or in the lee of something taller
          float relief = clamp(0.62 + (c - c1) * 2.3 + (c - c2) * 0.9, 0.10, 1.65);
          vec3 sun = sunAt(1.2, mu) * uLens;
          float dusk = smoothstep(-0.16, 0.10, mu);
          vec3 sky = mix(vec3(0.020, 0.030, 0.090), vec3(0.16, 0.26, 0.46), smoothstep(-0.05, 0.35, mu)) * dusk;
          vec3 top = sun * mix(relief, 1.0, smoothstep(0.15, 0.95, mu) * 0.7) * (0.10 + 0.90 * max(mu, 0.0)) * smoothstep(-0.03, 0.04, mu) * 0.86 + sky * (0.55 + 0.45 * relief);

          // --- the ground ---
          float gmu = dot(n, s);
          float raw = texture2D(tLand, at).r;
          float dry = smoothstep(0.44, 0.50, raw + (g2.g - 0.5) * 0.012);
          float hill = max(raw - 0.5, 0.0) * 2.0;
          vec3 gsun = sunAt(0.0, gmu) * uLens;
          vec2 gto = spot(normalize(n + along * 0.0030)) - at;
          float slope = clamp(1.0 + (raw - texture2D(tLand, at + gto).r) * 9.0, 0.25, 1.8);
          vec3 sea = mix(vec3(0.0035, 0.0120, 0.0360), vec3(0.010, 0.052, 0.080), smoothstep(0.12, 0.42, raw));
          vec3 soil = mix(vec3(0.030, 0.038, 0.030), vec3(0.150, 0.112, 0.098), smoothstep(0.02, 0.42, hill + (g1.r - 0.5) * 0.35));
          soil = mix(soil, vec3(0.55, 0.60, 0.70), smoothstep(0.62, 0.86, hill + (g1.r - 0.5) * 0.25));
          vec3 base = mix(sea, soil * mix(slope, 1.0, 0.25), dry);
          float under = texture2D(tCloud, spot(normalize(n + along * min(DECK / max(gmu, 0.10), 0.03)))).r;
          vec3 land = base * (gsun * max(gmu, 0.0) * (1.0 - 0.72 * under) + sky * 0.9);
          // the sun on open water
          vec3 h = normalize(s + v);
          float nh = max(dot(n, h), 0.0);
          land += gsun * (pow(nh, 900.0) * 1.6 + pow(nh, 90.0) * 0.16) * (1.0 - dry) * (0.55 + g1.g * 0.9) * smoothstep(-0.02, 0.05, gmu);

          // and the moon, on the part of it that is awake
          float mh = max(dot(n, normalize(moon + v)), 0.0);
          vec3 silver = vec3(0.30, 0.42, 0.80) * (pow(mh, 60.0) * 0.105 + pow(mh, 700.0) * 0.30 * (0.4 + g2.r * 1.2)) * (1.0 - dry) * (1.0 - day);
          land += silver;

          // --- the lamps ---
          float night = 1.0 - smoothstep(-0.10, 0.07, gmu);
          vec3 near_ = vec3(0.0), glow = vec3(0.0);
          if (night > 0.0) {
            float street = lampsAt(at, 0.0), haze = lampsAt(at, 3.2), far_ = lampsAt(at, 5.2);
            // sodium in the old towns, ice in the new ones
            float kind = texture2D(tGrain, at * 5.3 + 0.21).r;
            vec3 tone = mix(vec3(1.0, 0.50, 0.34), vec3(0.13, 0.56, 0.88), smoothstep(0.50, 0.66, kind));
            tone = mix(tone, vec3(1.0, 0.26, 0.62), smoothstep(0.42, 0.28, kind) * 0.75);
            // a street is a colour, the middle of a city is nearly white, and neither is a hole
            near_ = (tone * (1.0 - exp(-street * 1.5)) * 1.75 + mix(tone, vec3(1.0, 0.93, 0.86), 0.45) * max(street - 0.9, 0.0) * 0.30 + tone * haze * 0.14) * night;
            glow = tone * (haze * 0.16 + far_ * 0.42) * night;
          }
          vec3 dark = mix(vec3(0.0020, 0.0030, 0.0110), vec3(0.0078, 0.0072, 0.0165) * (0.7 + hill), dry) * (1.0 - dusk * 0.8);

          vec3 col = land + dark + near_ * (1.0 - c * 0.94);
          // what the stars and the nebula lend the cloud tops, and what the towns do from below
          vec3 pale = vec3(0.052, 0.066, 0.142) * (0.16 + relief * 0.92) * (0.30 + 0.70 * max(dot(p, moon), 0.0)) * (1.0 - day) + glow * 0.42;
          for (int i = 0; i < 4; i++) {
            float q = 1.0 - dot(p, uStorm[i].xyz);
            pale += vec3(0.62, 0.66, 1.0) * uStorm[i].w * (exp(-q * 9000.0) * 1.5 + exp(-q * 1400.0) * 0.35) * (0.4 + 0.6 * relief);
          }
          float veil = smoothstep(0.0, 0.92, c);
          col = mix(col, top + pale, veil * 0.96);

          // --- and the air in front of all of it ---
          vec3 o = (cameraPosition - uCentre) / uR, d = -view, left;
          vec2 t = ballAt(o, d, 1.0 + aH * AIR_TOP);
          vec3 air = airAlong(o, d, max(t.x, 0.0), length(vW - cameraPosition) / uR, uSun, ${small ? 6 : 9}, left);
          col = col * left + air;
          gl_FragColor = vec4(col * uShow, 1.0);
        }
      `,
    })
  );
  const air = rim(R, shared, { steps: small ? 9 : 14, segments: small ? 128 : 220 });
  group.add(ground, air);

  // where the middle of the pictures is: under the horizon of the first shot
  const lay = new THREE.Matrix3();
  {
    const z = new THREE.Vector3(-0.30, 0.90, -0.10).normalize();
    const y = new THREE.Vector3(0, 0, -1).addScaledVector(z, z.z).normalize();
    const x = new THREE.Vector3().crossVectors(y, z);
    const a = TURN * (Math.PI / 180);
    const p = x.clone().multiplyScalar(Math.cos(a)).addScaledVector(y, Math.sin(a));
    const q = y.clone().multiplyScalar(Math.cos(a)).addScaledVector(x, -Math.sin(a));
    lay.set(p.x, p.y, p.z, q.x, q.y, q.z, z.x, z.y, z.z);
  }
  const toEye = new THREE.Vector3();
  const back = new THREE.Matrix3();
  const spin = new THREE.Matrix4();

  // Thunderstorms, seen the way they are seen from up here: a cloud lights up
  // from inside, twice, and is dark again.
  const storms = STORMS.map(([x, y], i) => {
    const r = Math.hypot(x, y);
    const a = r * 1.117;
    u.uStorm.value[i].set((x / r) * Math.sin(a), (y / r) * Math.sin(a), Math.cos(a), 0);
    return { next: 2 + i * 1.7, beats: [], at: 0 };
  });

  const worn = ["tCloud", "tLamps", "tLand"]; // in the order of HOME
  const sharp = Math.min(small ? 8 : 16, renderer.capabilities.getMaxAnisotropy());

  return {
    group,
    radius: R,
    dress(pictures) {
      pictures.forEach((t, i) => {
        t.format = THREE.RedFormat;
        t.generateMipmaps = true;
        t.minFilter = THREE.LinearMipmapLinearFilter;
        t.anisotropy = sharp;
        t.needsUpdate = true;
        u[worn[i]].value = t;
        renderer.initTexture(t);
      });
    },
    // The same three at twice the size, for a large screen. They take the place of
    // the first ones without anybody seeing it, and then come into focus.
    async sharpen(breathe, over) {
      const coming = HOME.map((n) => pour(skyFile(`home-${n}`), { round: false }));
      const next = [];
      for (const poured of coming) next.push(await poured(renderer, { anisotropy: sharp, breathe, over }).catch(() => null));
      if (over() || next.includes(null)) return next.forEach((t) => t && t.dispose());
      next.forEach((t, i) => {
        blur(renderer, t, 1);
        u[worn[i]].value.dispose();
        u[worn[i]].value = t;
      });
      for (let k = 23; k >= 0 && !over(); k--) {
        await frame();
        await frame();
        next.forEach((t) => blur(renderer, t, k / 24));
      }
      return undefined;
    },
    update(time, sun, wake, eye) {
      // it turns, and never far enough to show where the pictures end
      const turned = 0.15 * (1 - Math.exp(-time * 0.0105));
      group.rotation.y = turned;
      back.setFromMatrix4(spin.makeRotationY(-turned));
      u.uPatch.value.copy(lay).multiply(back);
      u.uDrift.value = 0.05 * Math.sin(time * 0.007);
      u.uTime.value = time;
      u.uSun.value.copy(sun);
      u.uShow.value = wake;
      group.getWorldPosition(u.uCentre.value);
      // the lens closes as the day comes up
      // how high the sun is over the brightest place that can be seen
      const far = toEye.copy(eye).sub(u.uCentre.value).length();
      const high = Math.PI / 2 - Math.max(0, Math.acos(clamp(toEye.dot(sun) / far, -1, 1)) - Math.acos(Math.min(1, R / far)));
      const lit = clamp((high - 0.03) / 0.40);
      const k = lit * lit * (3 - 2 * lit);
      // and is set for white by the colour the sun has when it is high
      u.uLens.value.set(3.1 - 1.15 * k, 3.1 - 0.72 * k, 3.1 - 0.28 * k);
      u.aPower.value = 3.4 - 2.45 * k;
      u.aMie.value = 0.032 - 0.024 * k;
      u.aOzone.value.set(0.012 - 0.008 * k, 0.100 - 0.082 * k, 0.008 - 0.006 * k);
      storms.forEach((s, i) => {
        let g = 0;
        if (time > s.next) {
          s.at = time;
          s.beats = Array.from({ length: 2 + Math.floor(Math.random() * 3) }, () => [Math.random() * 0.55, 0.35 + Math.random()]);
          s.next = time + 2.5 + Math.random() * 7;
        }
        for (const [d, k] of s.beats) {
          const x = time - s.at - d;
          if (x > 0) g += k * Math.exp(-x * 17);
        }
        u.uStorm.value[i].w = calm ? 0 : g * 0.9;
      });
    },
    dispose() {
      worn.forEach((n) => u[n].value.dispose());
      ground.geometry.dispose();
      ground.material.dispose();
      air.geometry.dispose();
      air.material.dispose();
    },
  };
}
