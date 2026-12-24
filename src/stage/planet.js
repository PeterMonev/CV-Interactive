import * as THREE from "three";

// Noise in three dimensions, sampled on the sphere itself, so there is no seam
// and nothing pinches at the poles.
export const NOISE3 = /* glsl */ `
  uniform int uOne;
  float h31(vec3 p) { p = fract(p * 0.3183099 + vec3(0.1, 0.17, 0.13)); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float vn3(vec3 x) {
    vec3 i = floor(x), f = fract(x);
    f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    return mix(mix(mix(h31(i), h31(i + vec3(1,0,0)), f.x), mix(h31(i + vec3(0,1,0)), h31(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(h31(i + vec3(0,0,1)), h31(i + vec3(1,0,1)), f.x), mix(h31(i + vec3(0,1,1)), h31(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  const mat3 M3 = mat3(0.00, 0.80, 0.60, -0.80, 0.36, -0.48, -0.60, -0.48, 0.64);
  float fbm3(vec3 p, int oct) {
    float s = 0.0, a = 0.5, n = 0.0;
    for (int i = 0; i < oct * uOne; i++) { s += a * vn3(p); n += a; p = M3 * p * 2.03; a *= 0.52; }
    return s / n;
  }
  float ridge3(vec3 p, int oct) {
    float s = 0.0, a = 0.5, n = 0.0;
    for (int i = 0; i < oct * uOne; i++) { float v = 1.0 - abs(vn3(p) * 2.0 - 1.0); s += a * v * v; n += a; p = M3 * p * 2.07; a *= 0.5; }
    return s / n;
  }
  // three at once, each looked up somewhere else
  vec3 warp3(vec3 p, vec3 a, vec3 b, vec3 c, int oct) {
    vec3 w = vec3(0.0);
    for (int k = 0; k < 3 * uOne; k++) {
      vec3 o = k == 0 ? a : (k == 1 ? b : c);
      w += fbm3(p + o, oct) * vec3(k == 0, k == 1, k == 2);
    }
    return w;
  }
  vec3 onSphere(vec2 uv) {
    float a = uv.x * 6.2831853, b = (uv.y - 0.5) * 3.14159265;
    return vec3(-cos(a) * cos(b), sin(b), sin(a) * cos(b));
  }
`;

const VERT = /* glsl */ `
  varying vec2 vUv; varying vec3 vW; varying vec3 vN;
  void main() {
    vUv = uv;
    vec4 w = modelMatrix * vec4(position, 1.0);
    vW = w.xyz;
    vN = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

// The shell of air. Brightness comes from how close the line of sight passes to
// the ground, which is what makes the edge glow and the middle stay clear.
const AIR_FRAG = /* glsl */ `
  varying vec3 vW;
  uniform vec3 uCentre, uSun, uDay, uDusk;
  uniform float uR, uH, uGain, uForward;
  void main() {
    vec3 ray = normalize(vW - cameraPosition);
    vec3 oc = uCentre - cameraPosition;
    float along = dot(oc, ray);
    vec3 close = cameraPosition + ray * along - uCentre;
    float d = length(close);
    float alt = max(d - uR, 0.0) / uH;
    vec3 n = close / d;
    float sun = dot(n, uSun);
    float lit = smoothstep(-0.42, 0.55, sun);
    float a = exp(-alt * 5.2) * 0.62 + exp(-alt * 1.7) * 0.34 + exp(-alt * 22.0) * 0.8;
    a *= smoothstep(1.0, 0.55, alt / 3.2);
    float mu = max(dot(ray, uSun), 0.0);
    float fwd = pow(mu, 26.0) * 5.0 + pow(mu, 5.0) * 0.8;
    vec3 c = mix(uDusk, uDay, smoothstep(-0.25, 0.40, sun));
    vec3 e = c * a * (lit * 1.0 + 0.02) + mix(uDusk, vec3(1.0, 0.86, 0.95), 0.45) * a * fwd * uForward * smoothstep(-0.5, 0.1, sun);
    gl_FragColor = vec4(e * uGain, 1.0);
  }
`;

export function atmosphere(radius, height, day, dusk, gain, segments = 96) {
  const m = new THREE.ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: AIR_FRAG,
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uCentre: { value: new THREE.Vector3() },
      uSun: { value: new THREE.Vector3(0, 0, -1) },
      uDay: { value: new THREE.Color(day) },
      uDusk: { value: new THREE.Color(dusk) },
      uR: { value: radius },
      uH: { value: height },
      uGain: { value: gain },
      uForward: { value: 1 },
    },
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius + height * 3.4, segments, segments >> 1), m);
  mesh.renderOrder = 55;
  return mesh;
}
