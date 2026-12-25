import * as THREE from "three";
import { compiled } from "./driver.js";

// Textures the page makes for itself on the graphics card, once, at start-up.
// Nothing here is downloaded: the grain on the hull and the stone of an asteroid
// cost a few milliseconds instead of a few hundred kilobytes. What would take
// longer than that, a planet or a nebula, was drawn once by tools/bake.
//
// Drawing them is quick. Building the programs that draw them is not: on
// Windows the shader compiler unrolls every loop it can count, and nine octaves
// of noise in five places kept a first visit frozen for five seconds. So every
// loop here runs to a number the compiler is not told, and nothing waits for a
// program on the thread that draws the page.

const VERT = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const plane = new THREE.PlaneGeometry(2, 2);
const cam = new THREE.Camera();

let waiting = [];
// resolves when everything asked for so far has been drawn
export function baked() {
  const all = Promise.all(waiting);
  waiting = [];
  return all;
}

// Set by the stage once somebody is watching: resolves when a strip of a large
// drawing will not be noticed. Before that there is nobody to notice.
export const quiet = { wait: null };

// always 1, and only we know it
export const ONE = { value: 1 };

export function bake(renderer, fragment, width, height, { uniforms = {}, wrapS, wrapT, srgb = false } = {}) {
  const target = new THREE.WebGLRenderTarget(width, height, {
    depthBuffer: false,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
    wrapS: wrapS ?? THREE.RepeatWrapping,
    wrapT: wrapT ?? THREE.RepeatWrapping,
    colorSpace: srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace,
  });
  target.texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const material = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: fragment,
    uniforms: { uOne: ONE, ...uniforms },
    depthTest: false,
    depthWrite: false,
  });
  const quad = new THREE.Mesh(plane, material);
  quad.frustumCulled = false;
  let gone = false;
  target.addEventListener("dispose", () => (gone = true));
  waiting.push(
    compiled(renderer, quad, cam).then(async () => {
      const parts = quiet.wait && width > 1000 ? 16 : 1;
      target.scissorTest = parts > 1;
      for (let i = 0; i < parts; i++) {
        if (quiet.wait) await quiet.wait();
        if (gone) break;
        const y = Math.round((height * i) / parts);
        target.scissor.set(0, y, width, Math.round((height * (i + 1)) / parts) - y);
        target.texture.generateMipmaps = i === parts - 1;
        const previous = renderer.getRenderTarget();
        renderer.setRenderTarget(target);
        renderer.render(quad, cam);
        renderer.setRenderTarget(previous);
      }
      material.dispose();
    })
  );
  return target;
}

// Periodic value noise: the lattice wraps, so the texture tiles with no seam
// however far a surface repeats it.
export const NOISE_LIB = /* glsl */ `
  uniform int uOne;
  float h21(vec2 p) { p = fract(p * vec2(234.34, 435.345)); p += dot(p, p + 34.23); return fract(p.x * p.y); }
  vec2 h22(vec2 p) { float n = h21(p); return vec2(n, h21(p + n + 17.17)); }
  float vnoise(vec2 p, vec2 period) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    float a = h21(mod(i, period)), b = h21(mod(i + vec2(1, 0), period));
    float c = h21(mod(i + vec2(0, 1), period)), d = h21(mod(i + vec2(1, 1), period));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }
  float fbm(vec2 p, vec2 period, int oct) {
    float s = 0.0, a = 0.5, n = 0.0;
    for (int i = 0; i < oct * uOne; i++) {
      s += a * vnoise(p, period); n += a;
      p *= 2.0; period *= 2.0; a *= 0.52;
    }
    return s / n;
  }
  float ridged(vec2 p, vec2 period, int oct) {
    float s = 0.0, a = 0.5, n = 0.0;
    for (int i = 0; i < oct * uOne; i++) {
      float v = 1.0 - abs(vnoise(p, period) * 2.0 - 1.0);
      s += a * v * v; n += a;
      p *= 2.0; period *= 2.0; a *= 0.5;
    }
    return s / n;
  }
  vec2 worley(vec2 p, vec2 period) {
    vec2 i = floor(p), f = fract(p);
    float a = 9.0, b = 9.0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(x, y);
      vec2 o = h22(mod(i + g, period));
      float d = length(g + o - f);
      if (d < a) { b = a; a = d; } else if (d < b) b = d;
    }
    return vec2(a, b - a);
  }
`;

// rg: a flow to bend lookups with, b: filaments, a: fine cloud. This is what
// gives a four-thousand-pixel sky the detail of a much larger one.
export function bakeWisps(renderer, size = 1024) {
  return bake(
    renderer,
    /* glsl */ `
      precision highp float;
      varying vec2 vUv;
      ${NOISE_LIB}
      void main() {
        vec2 T = vec2(5.0);
        vec2 p = vUv * T;
        vec2 q = vec2(fbm(p, T, 6), fbm(p + 5.2, T, 6));
        vec2 r = vec2(fbm(p + 2.6 * q + 1.7, T, 6), fbm(p + 2.6 * q + 8.3, T, 6));
        float f = ridged(p + 2.2 * r, T, 7);
        float c = fbm(p * 2.0 + 3.0 * r, T * 2.0, 7);
        gl_FragColor = vec4(r, f, c);
      }
    `,
    size,
    size
  );
}

// r: broad mottling, g: fine grain, b: scratches, a: cells
export function bakeGrain(renderer, size = 512) {
  return bake(
    renderer,
    /* glsl */ `
      varying vec2 vUv;
      ${NOISE_LIB}
      void main() {
        float a = fbm(vUv * 5.0, vec2(5.0), 7);
        float b = fbm(vUv * 34.0 + 3.7, vec2(34.0), 4);
        float s = ridged(vUv * vec2(4.0, 60.0) + fbm(vUv * 6.0, vec2(6.0), 3) * 1.5, vec2(4.0, 60.0), 4);
        float w = worley(vUv * 14.0, vec2(14.0)).y;
        gl_FragColor = vec4(a, b, s, clamp(w, 0.0, 1.0));
      }
    `,
    size,
    size
  );
}
