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
