import { Color } from "three";
import { bake, NOISE_LIB } from "./bake.js";
import { surface, extend } from "./surfaces.js";

// Stone and ice. Both are the same thing to look at closely: broken faces, each
// at its own angle, with smaller ones inside them, and cracks where they meet.

// r: height, gb: which way it slopes, a: how far from a crack
export function bakeStone(renderer, size = 1024) {
  return bake(
    renderer,
    /* glsl */ `
      precision highp float;
      varying vec2 vUv;
      ${NOISE_LIB}
      vec2 broken(vec2 p, vec2 T) {
        vec2 i = floor(p), f = fract(p), id = vec2(0.0), at = vec2(0.0);
        float a = 9.0, b = 9.0;
        for (int y = -1; y <= uOne; y++) for (int x = -1; x <= uOne; x++) {
          vec2 g = vec2(x, y), c = mod(i + g, T), o = g + h22(c) - f;
          float d = length(o);
          if (d < a) { b = a; a = d; id = c; at = o; } else if (d < b) b = d;
        }
        vec2 tilt = h22(id + 31.7) * 2.0 - 1.0;
        return vec2(h21(id + 7.7) * 0.55 - dot(at, tilt) * 0.9, b - a);
      }
      vec2 relief(vec2 uv) {
        vec2 w = vec2(fbm(uv * 7.0, vec2(7.0), 4), fbm(uv * 7.0 + 3.3, vec2(7.0), 4)) - 0.5;
        vec2 a = broken(uv * 5.0 + w * 0.8, vec2(5.0)), b = broken(uv * 12.0 + w * 1.6, vec2(12.0)), c = broken(uv * 29.0 + w * 3.0, vec2(29.0));
        float crack = min(a.y, 0.35 + b.y);
        float h = a.x * 0.46 + b.x * 0.24 + c.x * 0.10 + ridged(uv * 9.0, vec2(9.0), 5) * 0.16 + fbm(uv * 60.0, vec2(60.0), 3) * 0.05;
        h -= smoothstep(0.050, 0.0, a.y) * 0.10 + smoothstep(0.040, 0.0, b.y) * 0.04;
        return vec2(h, crack);
      }
      void main() {
        const float E = 1.0 / ${size.toFixed(1)};
        vec2 o = relief(vUv);
        float hx = relief(vUv + vec2(E, 0.0)).x - o.x, hy = relief(vUv + vec2(0.0, E)).x - o.x;
        gl_FragColor = vec4(clamp(o.x * 0.9 + 0.08, 0.0, 1.0), clamp(vec2(hx, hy) * 22.0 + 0.5, 0.0, 1.0), clamp(o.y * 1.6, 0.0, 1.0));
      }
    `,
    size,
    size
  );
}

// The picture is laid on from three sides, and what it says about the slope is
// carried round with the stone as it turns.
const LAID = {
  uniforms: ["tStone", "uRepeat", "uDeep"],
  vertexDeclare: "varying mat3 vTurn; varying vec3 vInto;",
  vertex: /* glsl */ `
    {
      mat3 im = mat3(spun(vec3(1.0, 0.0, 0.0)), spun(vec3(0.0, 1.0, 0.0)), spun(vec3(0.0, 0.0, 1.0)));
      #ifdef USE_INSTANCING
        im = mat3(instanceMatrix) / length(instanceMatrix[0].xyz) * im;
      #endif
      vTurn = normalMatrix * im;
      vInto = vSeen * im;
    }
  `,
  declare: /* glsl */ `
    varying mat3 vTurn; varying vec3 vInto;
    uniform sampler2D tStone; uniform float uRepeat, uDeep;
    vec4 sHere; vec3 sSlope, sN; float sCrack;
    void lay(vec3 p, vec3 w, float k) {
      vec4 a = texture2D(tStone, p.zy), b = texture2D(tStone, p.xz), c = texture2D(tStone, p.xy);
      sHere += (a * w.x + b * w.y + c * w.z) * k;
      sSlope += (vec3(0.0, a.b - 0.5, a.g - 0.5) * w.x + vec3(b.g - 0.5, 0.0, b.b - 0.5) * w.y + vec3(c.g - 0.5, c.b - 0.5, 0.0) * w.z) * k;
    }
  `,
};

function laid(fine) {
  return /* glsl */ `
    sN = normalize(vLocalN);
    vec3 sw = pow(abs(sN), vec3(4.0)); sw /= sw.x + sw.y + sw.z;
    vec3 sp = vLocal * uRepeat;
    sHere = vec4(0.0); sSlope = vec3(0.0);
    lay(sp, sw, ${fine ? "0.62" : "1.0"});
    // the large cracks by themselves, before the small ones are mixed in
    sCrack = sHere.a${fine ? " / 0.62" : ""};
    ${fine ? "lay(sp * 3.7 + 0.31, sw, 0.38);" : ""}
    sSlope -= sN * dot(sN, sSlope);
    vec3 sNew = normalize(sN - sSlope * uDeep);
  `;
}

// Dark rock, and in some of it light that comes up through the cracks.
export function rock(grain, stone, { small, ember = 0, emberColor = 0xff2aa8, ...options }) {
  const m = surface(grain, { color: 0x57506e, roughness: 0.88, wear: 0, grime: 0.85, scale: 0.16, spin: true, ...options });
  return extend(m, `rock-${!!small}`, {
    ...LAID,
    uniforms: { tStone: { value: stone }, uRepeat: { value: 0.105 }, uDeep: { value: 2.7 }, uEmber: { value: new Color(emberColor).multiplyScalar(ember) } },
    declare: `${LAID.declare} uniform vec3 uEmber;`,
    colour: /* glsl */ `
      ${laid(!small)}
      // dust lies in the low places, and the edges have been knocked clean
      diffuseColor.rgb *= mix(0.46, 1.34, smoothstep(0.22, 0.72, sHere.r)) * mix(0.55, 1.0, smoothstep(0.0, 0.16, sHere.a));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.60, 0.56, 0.66), smoothstep(0.45, 1.0, vMask.b + (sHere.r - 0.5) * 0.9) * 0.40);
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.35, 0.86, 0.80), smoothstep(0.45, 0.75, gNoise.r) * 0.6);
    `,
    shape: /* glsl */ `
      normal = normalize(vTurn * sNew);
      roughnessFactor = clamp(roughnessFactor - (sHere.r - 0.5) * 0.35, 0.35, 1.0);
    `,
    light: /* glsl */ `
      if (vMask.g > 0.58) {
        // only the deepest of them go all the way down; what comes up is hottest in
        // the middle and warms the stone on either side
        float deep = smoothstep(0.74, 0.40, gNoise.r + (vMask.r - 0.5) * 0.30), aw = fwidth(sCrack);
        float seam = 1.0 - smoothstep(0.03, 0.17 + aw, sCrack), core = 1.0 - smoothstep(0.0, 0.055 + aw * 0.6, sCrack), warm = 1.0 - smoothstep(0.06, 0.52, sCrack);
        totalEmissiveRadiance += (uEmber * (seam * seam + warm * warm * 0.10) + vec3(1.0, 0.72, 0.86) * dot(uEmber, vec3(0.30)) * core) * deep * (0.78 + 0.22 * sin(uClock * 1.3 + vMask.g * 40.0 + vLocal.y * 0.6));
      }
    `,
  });
}

// Ice: white where it is weathered, and clear and blue where it broke last. The
// clear part has an inside: cracks at two depths that slide past one another as
// it turns, and light that comes in on the far side and out on this one.
export function glacier(grain, stone, { small, ...options }) {
  const m = surface(grain, { color: 0xffffff, roughness: 0.4, wear: 0, grime: 0, scale: 0.34, spin: true, env: 1.25, occlusion: 0.75, ...options });
  return extend(m, `glacier-${!!small}`, {
    ...LAID,
    uniforms: { tStone: { value: stone }, uRepeat: { value: 0.30 }, uDeep: { value: 1.55 } },
    declare: `${LAID.declare} float iClear;`,
    colour: /* glsl */ `
      ${laid(!small)}
      iClear = smoothstep(0.40, 0.60, gNoise.r * 0.55 + (1.0 - sHere.r) * 0.45 + (0.5 - vMask.b) * 0.12);
      vec3 into = refract(normalize(vInto), sNew, 0.76);
      vec3 q1 = sp + into * 0.040, q2 = sp + into * 0.110;
      vec4 i1 = texture2D(tStone, q1.xy + q1.z * vec2(0.37, 0.61));
      ${small ? "vec4 i2 = i1.brga;" : "vec4 i2 = texture2D(tStone, (q2.zy + q2.x * vec2(0.53, 0.29)) * 0.7);"}
      float inside = smoothstep(0.16, 0.0, i1.a) * 0.9 + smoothstep(0.12, 0.0, i2.a) * 0.55 + i1.r * i2.r * 0.55;
      // the longer the way through, the more of the red has gone
      float way = clamp(0.35 + i2.r * 0.5 - vMask.b * 0.5, 0.0, 1.0);
      vec3 clear = mix(vec3(0.42, 0.74, 0.95), vec3(0.030, 0.150, 0.420), way) + vec3(0.55, 0.78, 0.95) * inside * 0.55;
      vec3 frost = vec3(0.80, 0.87, 0.98) * mix(0.62, 1.05, smoothstep(0.15, 0.8, sHere.r)) * mix(0.84, 1.0, smoothstep(0.0, 0.12, sHere.a));
      diffuseColor.rgb = mix(frost, clear * 0.75, iClear) * mix(0.80, 1.05, vMask.g);
    `,
    shape: /* glsl */ `
      normal = normalize(vTurn * sNew);
      roughnessFactor = mix(0.62 - sHere.r * 0.18, 0.09 + 0.14 * sHere.r, iClear);
    `,
    light: /* glsl */ `
      #if NUM_DIR_LIGHTS > 0
      {
        vec3 toSun = directionalLights[0].direction, sunLight = directionalLights[0].color * 0.32;
        vec3 toEye = normalize(vViewPosition);
        // thin at the edges, and wherever it is light does not stop at the surface
        float thin = clamp(0.25 + vMask.b * 1.1, 0.0, 1.0);
        float thru = pow(clamp(dot(toEye, -normalize(toSun + normal * 0.40)), 0.0, 1.0), 2.4) * thin * 1.5;
        float wrap = clamp(dot(normal, toSun) * 0.45 + 0.55, 0.0, 1.0);
        float rim = pow(1.0 - clamp(dot(normal, toEye), 0.0, 1.0), 3.0);
        totalEmissiveRadiance += sunLight * (vec3(0.30, 0.70, 1.0) * thru + vec3(0.045, 0.150, 0.300) * wrap * wrap * mix(0.55, 1.0, iClear) + vec3(0.10, 0.24, 0.42) * rim * thin);
        // and frost is made of very small mirrors
        vec3 cell = floor(vLocal * 46.0);
        vec3 rnd = fract(sin(vec3(dot(cell, vec3(12.99, 78.23, 37.72)), dot(cell, vec3(39.35, 11.14, 83.16)), dot(cell, vec3(73.16, 52.24, 9.15)))) * 43758.5453);
        float glint = pow(max(dot(normalize(normal + (rnd - 0.5) * 1.1), normalize(toSun + toEye)), 0.0), 260.0) * smoothstep(0.030, 0.006, length(fwidth(vLocal)));
        totalEmissiveRadiance += sunLight * glint * (1.0 - iClear) * 7.0;
      }
      #endif
    `,
  });
}
