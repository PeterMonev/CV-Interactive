import * as THREE from "three";
import { heaven, HEAVEN } from "./sky.js";

// The paint shop. Models arrive from Blender with named slots and no textures;
// every slot is swapped for one of these. The vertex colour is not a colour:
// red is baked occlusion, green a random value per panel, blue how close to an
// edge the vertex sits, which is where paint wears off first.

// Distance does not fade things to black here, it fades them into the piece of
// sky behind them. There is a lot of distance, so it settles for a rough one.
const HAZE = /* glsl */ `
  ${HEAVEN}
  vec3 hazeAt(vec3 seen) {
    vec3 g = texture2D(hGas, hPano(hTurn * normalize(seen))).rgb;
    return hDeep * 0.8 + g * g * g * hGain;
  }
`;

export function surface(grain, options = {}) {
  const {
    color = 0xffffff,
    roughness = 0.4,
    metalness = 0,
    clearcoat = 0,
    clearcoatRoughness = 0.12,
    env = 1,
    wear = 0.6,
    grime = 0.5,
    scale = 0.55,
    iridescence = 0,
    bump = 0,
    emissive = 0x000000,
    side = THREE.FrontSide,
    occlusion = 1,
    detail = 0,
    // how far from the middle, for what is a ring: its panels go round with it
    round = 0,
    fog = 0,
    vein = 0,
    veinColor = 0xff2fb4,
    spin = false,
    // many of one kind, each with a grain of its own; not for what moves about
    vary = true,
    time = { value: 0 },
    // for what is not always there: 0 to 1, and it comes out of the sky
    show = null,
  } = options;
  const Kind = clearcoat || iridescence ? THREE.MeshPhysicalMaterial : THREE.MeshStandardMaterial;
  const m = new Kind({ color, roughness, metalness, envMapIntensity: env, emissive, side });
  if (clearcoat) {
    m.clearcoat = clearcoat;
    m.clearcoatRoughness = clearcoatRoughness;
  }
  if (iridescence) {
    m.iridescence = iridescence;
    m.iridescenceIOR = 1.7;
    m.iridescenceThicknessRange = [180, 520];
  }
  const u = {
    tGrain: { value: grain },
    uWear: { value: wear },
    uGrime: { value: grime },
    uScale: { value: scale },
    uBump: { value: bump },
    uLift: { value: 0 },
    uOcc: { value: occlusion },
    uDetail: { value: detail },
    uRound: { value: round },
    uFog: { value: fog },
    uVein: { value: vein },
    uVeinColor: { value: new THREE.Color(veinColor) },
    uClock: time,
    ...(show ? { uShow: show } : {}),
    ...heaven,
  };
  m.userData.u = u;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        #ifndef USE_COLOR
          #ifndef USE_COLOR_ALPHA
            attribute vec3 color;
          #endif
        #endif
        varying vec3 vMask; varying vec3 vLocal; varying vec3 vLocalN; varying vec3 vSeen;
        ${spin ? "attribute vec4 aSpin; uniform float uClock; vec3 spun(vec3 v) { float a = uClock * aSpin.w, c = cos(a); return v * c + cross(aSpin.xyz, v) * sin(a) + aSpin.xyz * dot(aSpin.xyz, v) * (1.0 - c); }" : ""}`
      )
      .replace("#include <beginnormal_vertex>", spin ? "vec3 objectNormal = spun(normal);" : "#include <beginnormal_vertex>")
      .replace(
        "#include <begin_vertex>",
        `${spin ? "vec3 transformed = spun(position);" : "#include <begin_vertex>"}
        vMask = color.rgb; vLocal = position; vLocalN = normal;
        ${vary ? `#ifdef USE_INSTANCING
          vLocal = position * length(instanceMatrix[0].xyz) + fract(instanceMatrix[3].xyz * 0.13) * 7.0;
          vMask.g = fract(instanceMatrix[3].x * 3.7 + instanceMatrix[3].z);
        #endif` : ""}`
      )
      .replace(
        "#include <project_vertex>",
        `#include <project_vertex>
        vSeen = transpose(mat3(viewMatrix)) * mvPosition.xyz;`
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec3 vMask; varying vec3 vLocal; varying vec3 vLocalN; varying vec3 vSeen;
        uniform sampler2D tGrain; uniform float uWear, uGrime, uScale, uBump, uLift, uOcc, uDetail, uRound, uFog, uVein, uClock;
        uniform vec3 uVeinColor;
        ${show ? "uniform float uShow;" : ""}
        ${HAZE}
        vec4 gNoise;
        // Sub-panels: a random subdivision of the plane, returned as a shade for
        // each piece and a hairline between them. Fades out before it can alias.
        float ph(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
        vec2 subpanel(vec2 p, vec2 fw) {
          fw += 1e-5;
          float shade = 0.0, line = 0.0, live = 1.0, s = 1.0;
          for (int i = 0; i < 3; i++) {
            vec2 g = p * s;
            float row = floor(g.y);
            g.x += ph(vec2(row, float(i) * 7.0)) * 3.0;
            vec2 id = vec2(floor(g.x), row), f = fract(g);
            vec2 d = min(f, 1.0 - f) / s;
            float w = 0.0036;
            float e = max(1.0 - smoothstep(w, w + fw.x * 1.4, d.x), 1.0 - smoothstep(w, w + fw.y * 1.4, d.y));
            float vis = 1.0 - smoothstep(0.10, 0.45, max(fw.x, fw.y) * s);
            line = max(line, e * live * vis * w / (w + max(fw.x, fw.y) * 0.8));
            shade += (ph(id + float(i) * 13.1) - 0.5) * live * vis;
            live *= step(0.45, ph(id * 1.7 + 3.3 + float(i)));
            s *= 2.0;
          }
          return vec2(shade, line);
        }
        vec4 triplanar(vec3 p, vec3 n) {
          vec3 w = pow(abs(n), vec3(5.0)); w /= w.x + w.y + w.z;
          return texture2D(tGrain, p.zy) * w.x + texture2D(tGrain, p.xz) * w.y + texture2D(tGrain, p.xy) * w.z;
        }`
      )
      .replace(
        "#include <color_fragment>",
        `gNoise = triplanar(vLocal * uScale, vLocalN);
        float mAO = mix(1.0, clamp(vMask.r * 1.12, 0.0, 1.0), uOcc);
        vec2 mSub = vec2(0.0);
        if (uDetail > 0.0) {
          vec3 an = abs(vLocalN);
          vec2 pp = an.y > an.x && an.y > an.z ? vLocal.xz : (an.x > an.z ? vLocal.zy : vLocal.xy);
          vec2 pw = fwidth(pp);
          if (uRound > 0.0) {
            // the angle jumps by a turn somewhere, so how fast it changes is asked of the place
            vec2 q = vLocal.xy, qx = dFdx(q), qy = dFdy(q);
            float rr = max(length(q), 1e-3), up = an.z > 0.7071 ? rr : vLocal.z;
            pp = vec2(atan(q.y, q.x) * uRound, up);
            pw = vec2((abs(q.x * qx.y - q.y * qx.x) + abs(q.x * qy.y - q.y * qy.x)) / (rr * rr) * uRound, fwidth(up));
          }
          mSub = subpanel(pp * uDetail, pw * uDetail);
        }
        // a worn edge thinner than a pixel is not detail, it is glitter
        float foot = length(fwidth(vLocal));
        float mWear = smoothstep(0.62, 1.05, vMask.b + (gNoise.b - 0.5) * 1.1 + (gNoise.r - 0.5) * 0.5) * uWear * (1.0 - smoothstep(0.0035, 0.016, foot));
        diffuseColor.rgb *= mix(0.80, 1.08, vMask.g) * mix(0.86, 1.10, gNoise.r);
        diffuseColor.rgb *= mix(1.0, mix(0.30, 1.0, smoothstep(0.10, 0.95, mAO + (gNoise.r - 0.5) * 0.5)), uGrime);
        diffuseColor.rgb *= (1.0 + mSub.x * 0.22) * (1.0 - mSub.y * 0.55);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.46, 0.56), mWear * 0.75);`
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `float roughnessFactor = clamp(roughness + (gNoise.g - 0.5) * 0.26 + (gNoise.r - 0.5) * 0.20 + (1.0 - mAO) * 0.12 + mSub.x * 0.22 + mSub.y * 0.2, 0.03, 1.0);`
      )
      .replace("#include <metalnessmap_fragment>", `float metalnessFactor = mix(metalness, 1.0, mWear * 0.8);`)
      .replace(
        "#include <normal_fragment_maps>",
        `#include <normal_fragment_maps>
        if (uBump > 0.0) {
          // Three real lookups a pixel apart. Differencing the value that is
          // already here would be free, and come out in two-pixel blocks.
          vec3 bp = vLocal * uScale, bx = dFdx(bp), by = dFdy(bp), ba = abs(vLocalN);
          bool px = ba.x > ba.y && ba.x > ba.z, py = !px && ba.y > ba.z;
          vec2 b0 = px ? bp.zy : (py ? bp.xz : bp.xy), b1 = px ? bx.zy : (py ? bx.xz : bx.xy), b2 = px ? by.zy : (py ? by.xz : by.xy);
          vec4 g0 = textureGrad(tGrain, b0, b1, b2), g1 = textureGrad(tGrain, b0 + b1, b1, b2), g2 = textureGrad(tGrain, b0 + b2, b1, b2);
          const vec4 HW = vec4(0.80, 0.12, 0.0, 0.08);
          float h0 = dot(g0, HW), hx = dot(g1, HW) - h0, hy = dot(g2, HW) - h0;
          vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
          vec3 rx = cross(sy, normal), ry = cross(normal, sx);
          float det = dot(sx, rx);
          vec3 grad = sign(det) * (hx * rx + hy * ry);
          normal = normalize(abs(det) * normal - uBump * grad);
        }`
      )
      .replace(
        "#include <aomap_fragment>",
        `reflectedLight.indirectDiffuse *= mAO;
        reflectedLight.indirectSpecular *= mix(mAO, 1.0, 0.12);
        reflectedLight.directDiffuse *= mix(0.55, 1.0, mAO);
        #ifdef USE_CLEARCOAT
          clearcoatSpecularIndirect *= mix(mAO, 1.0, 0.15);
        #endif
        totalEmissiveRadiance += diffuseColor.rgb * uLift;
        if (uVein > 0.0) {
          vec4 vn = triplanar(vLocal * uScale * 0.42 + (gNoise.rgb - 0.5) * 0.05, vLocalN);
          float crack = smoothstep(0.085, 0.0, vn.a) * smoothstep(1.02, 0.55, vMask.r + (vn.r - 0.5) * 1.5);
          totalEmissiveRadiance += uVeinColor * crack * uVein * step(0.62, vMask.g) * (0.75 + 0.25 * sin(uClock * 1.4 + vMask.g * 40.0));
        }`
      )
      .replace(
        "#include <opaque_fragment>",
        `#include <opaque_fragment>
        if (uFog > 0.0) gl_FragColor.rgb = mix(hazeAt(vSeen), gl_FragColor.rgb, exp(-dot(vSeen, vSeen) * uFog * uFog));
        ${show ? "gl_FragColor.rgb = arrive(gl_FragColor.rgb, vSeen, uShow);" : ""}`
      );
  };
  m.customProgramCacheKey = () => `surface-${Kind.name}-${spin}-${!!show}-${vary}`;
  return m;
}

// More of the same paint: something to do to the colour, something to do to the
// shape once the normal is known, light that does not come from the lamps, and a
// last word on all of it together (outgoingLight).
export function extend(m, key, { uniforms = {}, vertexDeclare = "", vertex = "", declare = "", colour = "", shape = "", light = "", last = "" }) {
  const first = m.onBeforeCompile;
  Object.assign(m.userData.u, uniforms);
  m.onBeforeCompile = (s) => {
    first(s);
    s.vertexShader = s.vertexShader.replace("void main() {", `${vertexDeclare}\nvoid main() {`).replace("#include <fog_vertex>", `${vertex}\n#include <fog_vertex>`);
    s.fragmentShader = s.fragmentShader
      .replace("void main() {", `${declare}\nvoid main() {`)
      .replace("#include <alphamap_fragment>", `${colour}\n#include <alphamap_fragment>`)
      .replace("#include <clearcoat_normal_fragment_begin>", `${shape}\n#include <clearcoat_normal_fragment_begin>`)
      .replace("#include <lights_fragment_begin>", `${light}\n#include <lights_fragment_begin>`)
      .replace("#include <opaque_fragment>", `${last}\n#include <opaque_fragment>`);
  };
  const was = m.customProgramCacheKey;
  m.customProgramCacheKey = () => `${was()}-${key}`;
  return m;
}

// Lit strips. The pulse runs along the hull from the cockpit to the engines,
// the way a request would. turns: on a ring it runs round instead, so many at a
// time; -1 is along the axis, but away from whoever is coming.
// tubes: rings that get looked at closely. How far out they are, how far along,
// and half their width both ways; every: they come again and again that far on.
// Those are gas in a glass: white in the middle, and the colour towards the edge.
export function glow(hex, gain, { pulse = 0, time, show = { value: 1 }, turns = 0, tubes = null, every = 1e4 }) {
  const m = new THREE.ShaderMaterial({
    defines: tubes ? { TUBES: tubes.length } : {},
    uniforms: {
      ...(tubes && { uTubes: { value: tubes.map((t) => new THREE.Vector4(...t)) }, uEvery: { value: every } }),
      uColor: { value: new THREE.Color(hex) },
      uGain: { value: gain },
      uTime: time,
      uPulse: { value: pulse },
      uPhase: { value: 0 },
      uTurns: { value: turns },
      uShow: show,
      ...heaven,
    },
    vertexShader: /* glsl */ `
      varying float vS; varying vec2 vS2; varying vec3 vSeen;
      uniform float uPhase;
      void main() {
        vS = position.z + uPhase; vS2 = position.xy;
        vec4 at = vec4(position, 1.0);
        #ifdef USE_INSTANCING
          at = instanceMatrix * at;
        #endif
        vec4 mv = modelViewMatrix * at; vSeen = transpose(mat3(viewMatrix)) * mv.xyz; gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vS; varying vec2 vS2; varying vec3 vSeen;
      uniform vec3 uColor;
      uniform float uGain, uTime, uPulse, uShow, uTurns;
      #ifdef TUBES
        uniform vec4 uTubes[TUBES]; uniform float uEvery;
      #endif
      ${HEAVEN}
      void main() {
        float w = fract((uTurns > 0.0 ? atan(vS2.y, vS2.x) * 0.15915494 * uTurns : vS * (uTurns < 0.0 ? -0.0833333 : 0.16)) - uTime * 0.42);
        float p = pow(w, 14.0) * 5.0 + pow(w, 60.0) * 9.0;
        gl_FragColor = vec4(uColor * uGain * (1.0 + p * uPulse), 1.0);
        #ifdef TUBES
          vec2 at = vec2(length(vS2), uEvery < 1e3 ? vS : abs(vS));
          for (int i = 0; i < TUBES; i++) {
            vec2 q = at - uTubes[i].xy;
            q = abs(vec2(q.x, mod(q.y + uEvery * 0.5, uEvery) - uEvery * 0.5)) / uTubes[i].zw;
            if (max(q.x, q.y) > 1.2) continue;
            float hot = 1.0 - smoothstep(0.0, 0.92, min(q.x, q.y));
            gl_FragColor.rgb = gl_FragColor.rgb * (0.42 + 0.75 * hot) + mix(uColor, vec3(1.0), 0.72) * hot * hot * uGain * 0.95;
          }
        #endif
        gl_FragColor.rgb = arrive(gl_FragColor.rgb, vSeen, uShow);
      }
    `,
  });
  return m;
}
