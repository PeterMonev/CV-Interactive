import * as THREE from "three";
import { heaven } from "../sky.js";

// Contact: a black hole, because it is the one place in the sky everything
// ends up at.
//
// This is not a picture of one. Every pixel near it follows its ray of light
// through curved space in short steps; the ring over the top is the far side of
// the disc, seen because its light was bent round to us.

const VERT = /* glsl */ `
  varying vec3 vRay;
  void main() {
    vec4 v = inverse(projectionMatrix) * vec4(position.xy, 1.0, 1.0);
    vRay = transpose(mat3(viewMatrix)) * v.xyz;
    gl_Position = vec4(position.xy, 1.0, 1.0);
  }
`;

const FRAG = /* glsl */ `
  varying vec3 vRay;
  uniform sampler2D hGas, tWisps;
  uniform mat3 hTurn;
  uniform vec3 hDeep, uEye, uAxis, uHot, uCool;
  uniform float hGain, uTime, uOn, uCharge, uShow;
  vec2 pano(vec3 d) { return vec2(atan(d.z, d.x) * 0.15915494 + 0.5, asin(clamp(d.y, -1.0, 1.0)) * 0.31830989 + 0.5); }
  float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  vec3 sky(vec3 dir) {
    vec3 d = hTurn * dir;
    vec2 uv = pano(d);
    vec4 w1 = textureLod(tWisps, uv * vec2(6.0, 3.0), 1.0);
    vec3 g = textureLod(hGas, uv + (w1.rg - 0.5) * vec2(0.030, 0.060), 0.0).rgb;
    g = g * g * g * mix(0.42, 1.75, smoothstep(0.18, 0.80, w1.b));
    // stars have to be bent as well, so they are worked out here
    vec3 c = floor(d * 90.0);
    float s = hash(c.xy + c.z * 17.0);
    vec3 f = fract(d * 90.0) - 0.5;
    float star = step(0.985, s) * exp(-dot(f, f) * 38.0) * (0.6 + 6.0 * pow(fract(s * 913.0), 6.0));
    return hDeep * 0.8 + g * hGain + star * vec3(0.8, 0.9, 1.0);
  }
  vec4 disc(vec3 p, float r, vec3 dir) {
    float k = (r - 2.7) / (11.5 - 2.7);
    if (k < 0.0 || k > 1.0) return vec4(0.0);
    vec3 x = normalize(cross(uAxis, vec3(0.13, 0.0, 1.0)));
    vec3 y = cross(uAxis, x);
    float a = atan(dot(p, y), dot(p, x));
    // inner gas laps outer gas; two copies half a cycle apart hide the shear
    float w = 2.4 / pow(r, 1.5);
    float e = 0.0, total = 0.0;
    for (int i = 0; i < 2; i++) {
      float ph = fract(uTime * 0.035 + float(i) * 0.5);
      float t = (ph - 0.5) * 28.0;
      float ang = (a - w * t * 3.0) / 6.2831853;
      vec4 n = textureLod(tWisps, vec2(ang * 2.0 + float(i) * 0.37, k * 0.9 + float(i) * 0.21), 0.5);
      vec4 m = textureLod(tWisps, vec2(ang * 5.0 + k * 0.6, k * 2.6 + float(i) * 0.5), 0.5);
      float v = n.b * 0.75 + m.b * 0.60;
      float wt = 1.0 - abs(ph * 2.0 - 1.0);
      e += v * wt; total += wt;
    }
    e = pow(e / total, 2.3);
    float fall = pow(1.0 - k, 2.1) * smoothstep(0.0, 0.05, k);
    // the side coming towards us is brighter: Doppler, not taste
    vec3 vel = normalize(cross(uAxis, p));
    float beam = pow(1.0 + 0.62 * dot(vel, -dir) * (1.4 / sqrt(r) + 0.35), 3.4);
    vec3 c = mix(uHot, uCool, smoothstep(0.05, 0.62, k + (1.0 - e) * 0.16));
    c = mix(vec3(1.0, 0.93, 0.98), c, smoothstep(0.0, 0.17, k));
    float gain = (3.2 + uCharge * 4.0) * fall * (0.18 + e * 2.4) * beam;
    return vec4(c * gain, clamp((0.25 + e) * smoothstep(1.0, 0.70, k) * 1.25, 0.0, 0.96));
  }
  void main() {
    vec3 dir = normalize(vRay);
    vec3 p = uEye;
    float along = dot(-p, dir);
    float impact = length(p + dir * along);
    vec3 col = vec3(0.0);
    float trans = 1.0;
    bool gone = false;
    if (impact < 24.0 && along > 0.0) {
      // jump to where space starts to matter
      float s0 = max(along - 26.0, 0.0);
      p += dir * s0;
      vec3 v = dir;
      vec3 hv = cross(p, v);
      float h2 = dot(hv, hv);
      float jitter = hash(gl_FragCoord.xy + fract(uTime) * 17.0);
      for (int i = 0; i < STEPS; i++) {
        float r2 = dot(p, p);
        float r = sqrt(r2);
        if (r < 1.02) { gone = true; break; }
        float dt = clamp(r * 0.115, 0.05, 1.7);
        if (i == 0) dt *= 0.3 + 0.7 * jitter;
        // null geodesic of a Schwarzschild hole, in units of its horizon
        vec3 acc = -1.5 * h2 * p / (r2 * r2 * r);
        vec3 nv = v + acc * dt;
        vec3 np = p + nv * dt;
        float a = dot(p, uAxis), b = dot(np, uAxis);
        if (a * b < 0.0) {
          vec3 hit = mix(p, np, a / (a - b));
          vec4 d = disc(hit, length(hit), normalize(nv));
          col += d.rgb * trans * 1.0;
          trans *= 1.0 - d.a;
          if (trans < 0.02) break;
        }
        // a little of the gas that stands off the plane
        float slab = abs(b) / (0.12 + r * 0.045);
        if (slab < 2.4 && r > 2.6 && r < 12.0) col += mix(uHot, uCool, smoothstep(3.0, 9.0, r)) * exp(-slab * slab) * dt * trans * 0.050 * (1.0 + uCharge * 1.5) * smoothstep(12.0, 6.0, r);
        p = np; v = nv;
        if (r > 30.0 && dot(p, v) > 0.0) break;
      }
      if (!gone) col += sky(normalize(v)) * trans;
      // photon ring
    } else {
      // far from it the bend is small enough to write down
      vec3 toward = normalize(p + dir * along);
      vec3 bent = normalize(dir - toward * (2.0 / max(impact, 1.0)) * step(0.0, along));
      col = sky(bent);
    }
    float glow = exp(-impact * 0.17) * step(0.0, along);
    col += mix(uCool, uHot, 0.6) * glow * 0.16 * (1.0 + uCharge * 2.0);
    gl_FragColor = vec4(col, uShow);
  }
`;

export function createHole(stage) {
  const { wisps, clock, small } = stage;
  const uniforms = {
    hGas: heaven.hGas, hTurn: heaven.hTurn, hDeep: heaven.hDeep, hGain: heaven.hGain, tWisps: { value: wisps }, uTime: clock,
    uEye: { value: new THREE.Vector3(0, 0, 30) }, uAxis: { value: new THREE.Vector3(0.2, 0.97, 0.1).normalize() },
    uHot: { value: new THREE.Color(0xff3aa6) }, uCool: { value: new THREE.Color(0x4a1bff) },
    uOn: { value: 1 }, uCharge: { value: 0 }, uShow: { value: 1 },
  };
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG.replace("STEPS", small ? "70" : "130"), uniforms, depthWrite: false, transparent: true })
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = 52;
  mesh.visible = false;
  return {
    mesh,
    uniforms,
    dispose() {
      mesh.geometry.dispose();
      mesh.material.dispose();
    },
  };
}
