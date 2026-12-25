import * as THREE from "three";
import { ball } from "./ball.js";

// Air, worked out the way it works: light that has come a long way through it
// has lost its blue, light that is thrown sideways by it is what was lost.
//
// Everything in here is measured in radii of the planet, from its middle. The
// air is a little deeper than it would be, or it would be a hair and not a rim.

export const AIR = /* glsl */ `
  uniform float aH, aMie, aPower; uniform vec3 aBlue, aOzone, aNight;
  const float AIR_TOP = 7.0;
  // how many times the air straight above lies along a line that leaves at this slope
  float airMass(float X, float h, float c) {
    float q = sqrt(X + h);
    if (c >= 0.0) return q / (q * c + 1.0) * exp(-h);
    float x0 = sqrt(max(1.0 - c * c, 0.0)) * (X + h);
    return 2.0 * sqrt(x0) * exp(min(X - x0, 60.0)) - q / (1.0 - q * c) * exp(-h);
  }
  // what is left of the sun by the time it gets to a point at height h
  vec3 sunAt(float h, float c) {
    float m = airMass(1.0 / aH, h, c);
    return exp(-min((aBlue + aMie * 1.1 + aOzone) * m, vec3(60.0)));
  }
  vec2 ballAt(vec3 o, vec3 d, float r) {
    float b = dot(o, d), c = dot(o, o) - r * r, k = b * b - c;
    return k < 0.0 ? vec2(1.0, -1.0) : vec2(-b - sqrt(k), -b + sqrt(k));
  }
  // light gathered on the way from a to b, and in left what gets through from behind
  vec3 airAlong(vec3 o, vec3 d, float a, float b, vec3 s, int n, out vec3 left) {
    float X = 1.0 / aH, step_ = (b - a) / float(n), m = 0.0;
    vec3 blue = vec3(0.0), white = vec3(0.0), dark = vec3(0.0);
    left = vec3(1.0);
    for (int i = 0; i < n * uOne; i++) {
      vec3 p = o + d * (a + (float(i) + 0.5) * step_);
      float r = length(p), h = max((r - 1.0) * X, 0.0), here = exp(-h) * step_ * X;
      left = exp(-(aBlue + aMie * 1.1 + aOzone) * (m + here * 0.5));
      m += here;
      vec3 lit = sunAt(h, dot(p, s) / r) * left * here;
      blue += lit;
      white += lit * exp(-h * 0.9); // dust stays low
      dark += left * exp(-pow((h - 5.2) * 1.9, 2.0)) * step_ * X;
    }
    left = exp(-(aBlue + aMie * 1.1 + aOzone) * m);
    float u = dot(d, s), g = 0.80;
    float ray = 0.75 * (1.0 + u * u);
    float mie = (1.0 - g * g) / pow(max(1.0 + g * g - 2.0 * g * u, 1e-4), 1.5);
    return (blue * aBlue * ray + white * aMie * (mie * 0.55 + 0.35)) * aPower + dark * aNight;
  }
`;

export const airUniforms = ({ height = 0.0032, blue = [0.055, 0.125, 0.30], ozone = [0.012, 0.100, 0.008], dust = 0.032, power = 3.4, night = [0.0016, 0.0044, 0.0060] } = {}) => ({
  aH: { value: height },
  aMie: { value: dust },
  aPower: { value: power },
  aBlue: { value: new THREE.Vector3(...blue) },
  aOzone: { value: new THREE.Vector3(...ozone) },
  aNight: { value: new THREE.Vector3(...night) },
});

// The rim: every line of sight that passes over the ground without meeting it.
export function rim(radius, uniforms, { steps = 12, segments = 160 } = {}) {
  const top = 1 + 7 * uniforms.aH.value;
  const mesh = new THREE.Mesh(
    ball(radius * top * 1.0006, segments, segments >> 1),
    new THREE.ShaderMaterial({
      uniforms,
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      vertexShader: /* glsl */ `
        varying vec3 vW;
        void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: /* glsl */ `
        varying vec3 vW; uniform vec3 uCentre, uSun; uniform float uR, uShow; uniform int uOne;
        ${AIR}
        void main() {
          vec3 o = (cameraPosition - uCentre) / uR, d = normalize(vW - cameraPosition), left;
          vec2 t = ballAt(o, d, 1.0 + aH * AIR_TOP);
          if (t.y < t.x) discard;
          vec3 c = airAlong(o, d, max(t.x, 0.0), t.y, uSun, ${steps}, left);
          gl_FragColor = vec4(c * uShow, (1.0 - dot(left, vec3(0.33, 0.34, 0.33))) * uShow);
        }`,
    })
  );
  mesh.renderOrder = 55;
  return mesh;
}
