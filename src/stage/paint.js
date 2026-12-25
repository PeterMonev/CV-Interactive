import * as THREE from "three";
import { heaven, HEAVEN } from "./sky.js";

// The ship's own paint shop.
//
// A car is photographed under strip lights because lacquer is a mirror, and a
// mirror with nothing in it looks like plastic. So the clear coat here is not
// looked up in a blurred picture of the surroundings. It is worked out, pixel
// by pixel: the gas in the sky, the planet below, the gate that is going past,
// and a handful of soft lamps that exist nowhere else.
//
// The vertex colour is not a colour: red is baked occlusion, green a random
// value per panel, blue how close to an edge the vertex sits (on a nozzle: how
// hot it gets).

// base, what it turns into at a flat angle, then how rough, how metallic, how
// much flake and how far it turns. No two are photographed under the same lamps:
// room is the one on the left and the one on the right, trim the strip of light
// along the edge of the hull.
export const PAINTS = {
  pearl: { hull: [0xdfe3f0, 0xff8fd2, 0.34, 0.60, 0.5, 0.35], accent: [0xff0f86, 0x7a1cff, 0.32, 0.62, 0.8, 0.7], ink: [0x11131f, 0xff0f86], room: [0x00b4ff, 0xff1a90], trim: 0xff2496 },
  cyclamen: { hull: [0xd20a78, 0xc814ff, 0.30, 0.82, 0.9, 0.6], accent: [0x0b0d18, 0x5a6cff, 0.30, 0.6, 0.6, 0.5], ink: [0xf4e9f4, 0x0b0d18], room: [0x7a3cff, 0xff2aa0], trim: 0x5a5cff },
  midnight: { hull: [0x0e1530, 0x1f7dff, 0.30, 0.72, 1.0, 0.65], accent: [0xff1f94, 0x8a2cff, 0.32, 0.6, 0.8, 0.7], ink: [0xd5def2, 0xff1f94], room: [0x00c8ff, 0x2a5cff], trim: 0x00a8ff },
  mercury: { hull: [0xe4e8f2, 0xa8dcff, 0.07, 1.0, 0.0, 0.35], accent: [0x00c2f0, 0x7a3cff, 0.2, 0.7, 0.4, 0.7], ink: [0x0b0d18, 0x0090c4], room: [0x00d0ff, 0xb05cff], trim: 0x18c4ff },
  aurora: { hull: [0x00a48c, 0x1c6cff, 0.28, 0.86, 0.9, 0.45], accent: [0x12e6b0, 0x5a3cff, 0.3, 0.6, 0.6, 0.5], ink: [0xe6fff6, 0x04241d], room: [0x20ffc4, 0x3c8cff], trim: 0x1cffb4 },
};

export const around = {
  aBall: { value: new THREE.Vector4(0, -1, 0, 2) }, // where a planet is, and the cosine of how wide
  aBallTint: { value: new THREE.Color(0.2, 0.4, 0.8) },
  aBallRim: { value: new THREE.Color(1.0, 0.3, 0.7) },
  aBallSun: { value: new THREE.Vector3(0, 1, 0) },
  aHoop: { value: new THREE.Vector4(0, 0, 0, 0) }, // a gate: its middle, its radius
  aHoopTint: { value: new THREE.Color(0, 0, 0) },
  aStudio: { value: 1 },
  aSky: { value: 1.5 },
  aLamp: { value: new THREE.Vector4(0, 1, 0, 0) }, // the visitor's own lamp, and how bright
  aLampTint: { value: new THREE.Color(1, 1, 1) },
  aCam: { value: new THREE.Vector3() },
  aShip: { value: new THREE.Vector4() }, // where the ship is, and how many of the lamps overhead it has passed
  aRush: { value: 0 }, // whether it passes them too fast to tell them apart
  aLeft: { value: new THREE.Color(0, 0.62, 1) },
  aRight: { value: new THREE.Color(1, 0.1, 0.52) },
};

export const MIRROR = /* glsl */ `
  uniform vec4 aBall, aHoop, aLamp, aShip; uniform vec3 aBallTint, aBallRim, aBallSun, aHoopTint, aLampTint, aCam, aLeft, aRight; uniform float aStudio, aSky, aRush;
  // a soft lamp of a given size, in the direction c
  float lampAt(vec3 r, vec3 c, vec3 u, vec3 v, vec2 size, vec2 soft) {
    float t = max(dot(r, c), 1e-3);
    vec2 k = abs(vec2(dot(r, u), dot(r, v))) / (t * size);
    vec2 m = 1.0 - smoothstep(1.0 - soft, 1.0 + soft, k);
    return m.x * m.y * step(2e-3, t);
  }
  // At a flat angle the lamps overhead run into one white veil over whatever the
  // colour is. There the lacquer lets go of them and they light the pigment instead.
  // Chrome, black and glass have no colour to lose and keep them longer.
  float bare = 1.0;
  float steep(float up) { return smoothstep(mix(0.22, 0.12, bare), mix(0.55, 0.45, bare), up); }
  // seen: unit direction the light would have come from; at: where on the ship, in the world
  vec3 mirror(vec3 r, vec3 at, float blur, float studio) {
    vec3 c = heaven(r) * aSky;
    if (aBall.w < 1.0) {
      float b = dot(r, aBall.xyz), s = sqrt(max(1.0 - aBall.w * aBall.w, 1e-5));
      vec3 o = (r - aBall.xyz * b) / s;
      float d = length(o) * (b > 0.0 ? 1.0 : 9.0);
      float w = fwidth(d) + blur * 0.6 + 0.004;
      float in_ = 1.0 - smoothstep(1.0 - w, 1.0 + w, d);
      vec3 n = normalize(o - aBall.xyz * sqrt(max(1.0 - d * d, 0.0)));
      float day = smoothstep(-0.12, 0.55, dot(n, aBallSun));
      vec3 ground = aBallTint * (0.05 + day) + aBallRim * pow(min(d, 1.0), 7.0) * (0.25 + day) * 0.9;
      c = mix(c, ground, in_);
      c += aBallRim * exp(-max(d - 1.0, 0.0) * 9.0) * (1.0 - in_) * (0.10 + 0.9 * smoothstep(-0.4, 0.5, dot(normalize(o), aBallSun)));
    }
    if (aHoop.w > 0.0) {
      // how far down the reflected ray the plane of the ring is, and how close it passes to the light
      float t = (aHoop.z - at.z) / (abs(r.z) < 1e-3 ? 1e-3 : r.z);
      float d = length(at.xy + r.xy * t - aHoop.xy) - aHoop.w;
      c += aHoopTint * step(0.0, t) * exp(-d * d * 0.42) * 1.0;
    }
    vec3 box = vec3(0.0);
    // A deck seen at a flat angle looks at what is overhead and further on, so that
    // is where the big ones hang: a row of them across the way, each bright along
    // one edge and fading to the other. The ship flies under them and they run down
    // the hull, and when it flies fast they run into one.
    vec3 p = at - aShip.xyz;
    float go = max(5.0 - p.y, 1.0) / max(r.y, 0.03);
    vec2 q = p.xz + r.xz * go;
    float step_ = fwidth(q.y) / 8.0; // how much of the row one pixel sees
    if (r.y > 0.03) {
      float w = clamp((0.012 + blur * 0.055) * go / (r.y * 8.0) + step_ + aRush * 0.5, 0.012, 0.6);
      float d = fract(q.y / 8.0 + aShip.w) - 0.5;
      float tube = 1.0 - smoothstep(0.14 - w, 0.14 + w, abs(d));
      tube *= 1.0 + 0.85 * clamp(d / 0.14, -1.0, 1.0) * smoothstep(0.4, 0.1, w);
      tube = mix(tube, 0.28, smoothstep(0.16, 0.5, w));
      float end = 0.5 + go * 0.05;
      tube *= 1.0 - smoothstep(6.5 - end, 6.5 + end, abs(q.x));
      box += vec3(0.90, 0.93, 1.0) * 4.4 * tube * steep(r.y);
    }
    // one long tube from nose to tail, one low on each side, one behind the camera
    box += vec3(0.94, 0.97, 1.0) * 5.0 * lampAt(r, vec3(-0.55, 0.835, 0.0), vec3(0.835, 0.55, 0.0), vec3(0.0, 0.0, 1.0), vec2(0.085, 1.9), vec2(0.45, 0.5) + blur);
    box += aLeft * 3.0 * lampAt(r, vec3(-0.985, 0.17, 0.0), vec3(0.17, 0.985, 0.0), vec3(0.0, 0.0, 1.0), vec2(0.10, 1.2), vec2(0.6, 0.6) + blur);
    box += aRight * 3.0 * lampAt(r, vec3(0.99, 0.13, 0.0), vec3(0.13, 0.99, 0.0), vec3(0.0, 0.0, 1.0), vec2(0.10, 1.2), vec2(0.6, 0.6) + blur);
    box += vec3(1.0, 0.90, 0.96) * 2.6 * lampAt(r, vec3(0.0, 0.30, 0.954), vec3(1.0, 0.0, 0.0), vec3(0.0, 0.954, -0.30), vec2(0.70, 0.050), vec2(0.4, 0.6) + blur);
    c += box * aStudio * studio;
    if (aLamp.w > 0.0) {
      float k = max(dot(r, aLamp.xyz), 0.0);
      c += aLampTint * aLamp.w * (exp((k - 1.0) * 260.0) * 2.2 + exp((k - 1.0) * 26.0) * 0.35);
    }
    return c;
  }
  // The same lamps as the pigment under the lacquer sees them: it is satin, so
  // all it gets is where the light is coming from. What is ahead falls off with
  // height, or a deck seen from behind has no shape.
  vec3 wash(vec3 r) {
    float top = exp((dot(r, vec3(-0.42, 0.90, 0.10)) - 1.0) * 7.0);
    float far = smoothstep(0.62, 0.10, r.y) * smoothstep(0.0, 0.8, -r.z);
    float l = exp((dot(r, vec3(-0.94, 0.05, -0.33)) - 1.0) * 5.0), q = exp((dot(r, vec3(0.94, 0.05, -0.33)) - 1.0) * 8.0);
    return (vec3(0.92, 0.95, 1.0) * (0.05 + top * 1.2 + far * 0.4) + aLeft * l * 0.6 + aRight * q * 0.4) * aStudio;
  }
`;

// Everything a pixel of the hull needs to know about where it is on the hull.
const VERT_PARS = /* glsl */ `
  attribute vec3 aAt;
  #ifdef MARKS
    attribute vec2 aSheet; attribute float aInk; varying vec2 vSheet; varying float vInk;
  #endif
  #ifndef USE_COLOR
    #ifndef USE_COLOR_ALPHA
      attribute vec3 color;
    #endif
  #endif
  varying vec3 vMask, vAt, vAtN, vSeen, vEx, vEy, vEz;
`;
const VERT_MAIN = /* glsl */ `
  vMask = color.rgb; vAt = aAt; vAtN = normal;
  #ifdef MARKS
    vSheet = aSheet; vInk = aInk;
  #endif
  vEx = normalMatrix * vec3(1.0, 0.0, 0.0); vEy = normalMatrix * vec3(0.0, 1.0, 0.0); vEz = normalMatrix * vec3(0.0, 0.0, 1.0);
`;

export function lacquer(grain, options = {}) {
  const {
    color = 0xffffff, flip = color, flop = 0, roughness = 0.36, metalness = 0.5, coat = 1, coatRoughness = 0.03, env = 1, flakes = 0, weave = 0, heat = false, ribs = 0,
    marks = null, peel = 1, occlusion = 1, side = THREE.FrontSide, wave = null,
  } = options;
  const m = new THREE.MeshPhysicalMaterial({ color, roughness, metalness, envMapIntensity: env, clearcoat: coat, clearcoatRoughness: coatRoughness, side });
  const u = {
    tGrain: { value: grain }, uFlip: { value: new THREE.Color(flip) }, uKind: { value: new THREE.Vector2(flakes, flop) }, uPeel: { value: peel }, uOcc: { value: occlusion },
    ...(wave ? { uWave: wave, uNew: { value: new THREE.Color(color) }, uNewFlip: { value: new THREE.Color(flip) }, uNewKind: { value: new THREE.Vector4(roughness, metalness, flakes, flop) } } : {}),
    ...(marks ? { tMarks: { value: marks }, uSecond: { value: new THREE.Color(color) }, uNewSecond: { value: new THREE.Color(color) }, uLit: { value: new THREE.Color(0x9fe9ff) } } : {}),
    ...heaven, ...around,
  };
  m.userData.u = u;
  m.defines = { ...m.defines, ...(weave ? { WEAVE: weave.toFixed(1) } : {}), ...(heat ? { HEAT: 1 } : {}), ...(ribs ? { RIBS: ribs.toFixed(1) } : {}), ...(marks ? { MARKS: 1 } : {}), ...(wave ? { REPAINT: 1 } : {}) };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader
      .replace("#include <common>", `#include <common>\n${VERT_PARS}`)
      .replace("#include <begin_vertex>", `#include <begin_vertex>\n${VERT_MAIN}`)
      .replace("#include <project_vertex>", `#include <project_vertex>\n vSeen = transpose(mat3(viewMatrix)) * mvPosition.xyz;`);
    s.fragmentShader = s.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        varying vec3 vMask, vAt, vAtN, vSeen, vEx, vEy, vEz;
        uniform sampler2D tGrain; uniform vec3 uFlip; uniform vec2 uKind; uniform float uPeel, uOcc;
        vec3 flipTo; float flakes, flop;
        #ifdef REPAINT
          uniform float uWave; uniform vec3 uNew, uNewFlip; uniform vec4 uNewKind;
          float fresh, front;
        #endif
        #ifdef MARKS
          uniform sampler2D tMarks; uniform vec3 uSecond, uNewSecond, uLit; varying vec2 vSheet; varying float vInk;
        #endif
        ${HEAVEN}
        ${MIRROR}
        vec3 dice3(vec2 p) { vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); q += dot(q, q.yxz + 33.33); return fract((q.xxy + q.yzz) * q.zyx); }
        vec3 coatN; float mAO, coatBlur, crease;`
      )
      .replace(
        "#include <color_fragment>",
        `flipTo = uFlip; flakes = uKind.x; flop = uKind.y;
        #ifdef REPAINT
          // a new colour comes down the hull from the nose
          float reach = vAt.z + (texture2D(tGrain, vAt.xz * 0.17 + vAt.y * 0.11).r - 0.5) * 0.9 - uWave;
          fresh = 1.0 - smoothstep(-0.10, 0.0, reach);
          front = exp(-reach * reach * 60.0);
          diffuseColor.rgb = mix(diffuseColor.rgb, uNew, fresh);
          flipTo = mix(flipTo, uNewFlip, fresh);
          flakes = mix(flakes, uNewKind.z, fresh); flop = mix(flop, uNewKind.w, fresh);
        #endif
        #ifdef MARKS
          float edge = texture2D(tMarks, vSheet).r, soft = clamp(fwidth(edge) * 0.72, 0.004, 0.40);
          float letter = smoothstep(0.5 - soft, 0.5 + soft, edge);
          if (letter < 0.004) discard;
          diffuseColor.a = letter;
          vec3 second = uSecond;
          #ifdef REPAINT
            second = mix(second, uNewSecond, fresh);
          #endif
          float stripe = (1.0 - vSheet.y) * 1024.0 - 926.0;
          vec3 flag = stripe < 29.3 ? vec3(0.86) : (stripe < 58.7 ? vec3(0.0, 0.30, 0.13) : vec3(0.62, 0.012, 0.02));
          diffuseColor.rgb = vInk < 0.5 ? diffuseColor.rgb : (vInk < 1.5 ? second : (vInk < 2.5 ? vec3(0.50, 0.54, 0.68) : (vInk > 3.5 && vInk < 4.5 ? flag : vec3(0.02))));
          flipTo = diffuseColor.rgb;
        #endif`
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `float roughnessFactor = roughness;
        #ifdef REPAINT
          roughnessFactor = mix(roughnessFactor, uNewKind.x, fresh);
        #endif`
      )
      .replace(
        "#include <metalnessmap_fragment>",
        `float metalnessFactor = metalness;
        #ifdef REPAINT
          metalnessFactor = mix(metalnessFactor, uNewKind.y, fresh);
          totalEmissiveRadiance += (uNewFlip + 0.25) * front * 2.4;
        #endif
        #ifdef MARKS
          metalnessFactor = 0.0;
          // letters cut through the skin, with a tube of light behind them
          float tube = 0.55 + 2.1 * smoothstep(0.50, 0.86, edge);
          if (vInk > 2.5 && vInk < 3.5) totalEmissiveRadiance += uLit * tube;
          else if (vInk > 4.5) totalEmissiveRadiance += (second + vec3(0.05, 0.02, 0.05)) * tube * 1.5;
        #endif`
      )
      .replace(
        "#include <clearcoat_normal_fragment_begin>",
        `
        mAO = mix(1.0, clamp(vMask.r * 1.08, 0.0, 1.0), uOcc);
        vec3 an = abs(vAtN);
        vec2 on = an.y > max(an.x, an.z) ? vAt.xz : (an.x > an.z ? vAt.zy : vAt.xy);
        vec4 g = texture2D(tGrain, on * 0.62);
        vec3 look = normalize(vViewPosition);
        // no two panels are hung at quite the same angle, and no lacquer is quite flat
        vec3 hang = dice3(vec2(vMask.g * 911.0, 3.0)) - 0.5;
        vec3 off = hang * 0.010 + (g.rgb - 0.5) * 0.011 * uPeel;
        coatN = normalize(normal + (vEx * off.x + vEy * off.y + vEz * off.z));
        // the rounded edge of a panel seen from afar is narrower than a pixel and
        // holds the whole room: one lamp in it, or none, is a row of dots
        crease = smoothstep(0.10, 0.80, length(fwidth(normal)));
        coatBlur = 0.25 + crease;
        float facing = clamp(dot(coatN, look), 0.0, 1.0);
        diffuseColor.rgb *= 0.965 + 0.07 * vMask.g;
        #ifdef WEAVE
        {
          vec2 q = on * WEAVE;
          vec2 fw = fwidth(q);
          float near = 1.0 - smoothstep(0.22, 0.85, max(fw.x, fw.y));
          vec2 id = floor(q), f = fract(q) - 0.5;
          bool warp = mod(id.x + id.y, 4.0) < 2.0;
          vec3 ea = an.y > max(an.x, an.z) ? vEx : (an.x > an.z ? vEz : vEx), eb = an.y > max(an.x, an.z) ? vEz : vEy;
          vec3 fibre = normalize(warp ? eb : ea);
          float along = abs(dot(fibre, look));
          vec2 roll = warp ? vec2(f.x * 1.0, f.y * 0.22) : vec2(f.x * 0.22, f.y * 1.0);
          normal = normalize(normal + (ea * roll.x + eb * roll.y) * 0.42 * near);
          float tow = mix(1.0, (0.55 + 1.5 * pow(1.0 - along, 1.5)) * (1.0 - 0.55 * pow(abs(warp ? f.x : f.y) * 2.0, 4.0)), near);
          diffuseColor.rgb *= tow;
        }
        #endif
        #ifdef RIBS
        {
          // milled out of the solid: what is left standing is a net of triangles
          vec2 q = on * RIBS;
          float near = 1.0 - smoothstep(0.04, 0.20, length(fwidth(q)));
          vec2 slope = vec2(0.0);
          float low = 1.0, hub = 1.0;
          for (int i = 0; i < 3; i++) {
            vec2 d = i == 0 ? vec2(0.0, 1.1547) : (i == 1 ? vec2(1.0, 0.57735) : vec2(1.0, -0.57735));
            float s = dot(q, d), f = fract(s) - 0.5, e = 0.5 - abs(f);
            slope += normalize(d) * sign(f) * smoothstep(0.045, 0.06, e) * smoothstep(0.115, 0.06, e);
            low = min(low, smoothstep(0.05, 0.10, e));
          }
          vec3 ea = an.y > max(an.x, an.z) ? vEx : (an.x > an.z ? vEz : vEx), eb = an.y > max(an.x, an.z) ? vEz : vEy;
          normal = normalize(normal + (ea * slope.x + eb * slope.y) * 0.85 * near);
          coatN = normal;
          diffuseColor.rgb *= mix(0.80, mix(1.25, 0.62, low), near);
          // what is too small to be seen as a shape is still seen as a sheen
          roughnessFactor = mix(0.66, roughnessFactor + 0.12 * low, near);
        }
        #endif
        #ifdef HEAT
        {
          // titanium that has been hot keeps the colours of how hot
          float h = clamp(vMask.b + (g.r - 0.5) * 0.30 + (texture2D(tGrain, vec2(atan(vAt.x, vAt.y) * 1.3, vAt.z * 0.10)).g - 0.5) * 0.34, 0.0, 1.0);
          vec3 t = mix(vec3(0.46, 0.44, 0.44), vec3(0.78, 0.52, 0.27), smoothstep(0.02, 0.34, h));
          t = mix(t, vec3(0.56, 0.20, 0.42), smoothstep(0.34, 0.58, h));
          t = mix(t, vec3(0.13, 0.26, 0.72), smoothstep(0.56, 0.80, h));
          t = mix(t, vec3(0.42, 0.56, 0.64), smoothstep(0.82, 1.0, h));
          diffuseColor.rgb *= t;
          roughnessFactor = clamp(roughnessFactor + (g.g - 0.5) * 0.3, 0.05, 1.0);
        }
        #endif
        if (flakes > 0.0) {
          vec2 q = on * 210.0;
          float near = 1.0 - smoothstep(0.16, 0.75, length(fwidth(q)));
          vec3 d = dice3(floor(q)) - 0.5;
          vec2 f = fract(q) - 0.5 + d.xy * 0.5;
          near *= smoothstep(0.62, 0.30, length(f));
          normal = normalize(normal + (vEx * d.x + vEy * d.y + vEz * d.z) * 0.36 * near * flakes);
        }
        // seen from the side the pigment turns
        diffuseColor.rgb = mix(diffuseColor.rgb, flipTo, flop * pow(1.0 - facing, 2.4));
        diffuseColor.rgb *= mix(0.35, 1.0, smoothstep(0.05, 0.85, mAO));
        vec3 clearcoatNormal = coatN;`
      )
      .replace(
        "#include <lights_fragment_maps>",
        THREE.ShaderChunk.lights_fragment_maps.replace(
          "clearcoatRadiance += getIBLRadiance( geometryViewDir, geometryClearcoatNormal, material.clearcoatRoughness );",
          `vec3 seenDir = normalize(vSeen);
          vec3 wn = normalize(transpose(mat3(viewMatrix)) * coatN);
          vec3 seenIn = reflect(seenDir, wn);
          #ifdef REPAINT
            bare = 1.0 - smoothstep(0.06, 0.28, roughnessFactor);
          #endif
          clearcoatRadiance += mirror(seenIn, aCam + vSeen, coatBlur, 1.0) * (1.0 - 0.85 * crease);
          #ifdef REPAINT
            irradiance += vec3(0.90, 0.93, 1.0) * 1.4 * aStudio * (1.0 - steep(seenIn.y)) * smoothstep(0.0, 0.6, wn.y);
            vec3 under = reflect(seenDir, normalize(transpose(mat3(viewMatrix)) * normal));
            radiance *= 1.0 - 0.5 * smoothstep(0.2, 0.9, dot(under, vec3(-0.10, 0.55, -0.829)));
            // polished metal is a second mirror under the first
            radiance = mix(radiance + wash(under), clearcoatRadiance, bare);
          #endif`
        )
      )
      .replace(
        "#include <lights_physical_fragment>",
        `#include <lights_physical_fragment>
        #ifdef REPAINT
          // Light bends on its way into lacquer and never meets the pigment at a flat
          // angle. Left out, the best blue there is turns white when seen from behind.
          material.specularF90 = max(material.specularColor.r, max(material.specularColor.g, material.specularColor.b));
        #endif`
      )
      .replace(
        "#include <opaque_fragment>",
        `float peak = max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b));
        outgoingLight *= mix(1.0, min(1.0, 0.26 / max(peak, 1e-4)), smoothstep(0.15, 0.75, crease));
        #include <opaque_fragment>`
      )
      .replace(
        "#include <aomap_fragment>",
        `reflectedLight.indirectDiffuse *= mAO;
        reflectedLight.indirectSpecular *= mix(mAO, 1.0, 0.15);
        reflectedLight.directDiffuse *= mix(0.55, 1.0, mAO);
        #ifdef USE_CLEARCOAT
          clearcoatSpecularIndirect *= clamp(sqrt(facing + mAO) - 1.0 + mAO, 0.0, 1.0);
        #endif`
      );
  };
  m.customProgramCacheKey = () => `lacquer-${weave}-${heat}-${ribs}-${!!marks}-${!!wave}-${side}`;
  if (marks) {
    m.transparent = true;
    m.depthWrite = false;
    m.polygonOffset = true;
    m.polygonOffsetFactor = -2;
    m.polygonOffsetUnits = -2;
  }
  return m;
}

// Drive it into the shop and out again on the other side in another colour.
export function resprays(parts, wave, trim) {
  let to = null;
  const put = (m, [color, flip, rough, metal, flakes, flop]) => {
    m.color.set(color);
    if (m.defines.MARKS) return void m.userData.u.uSecond.value.set(flip);
    m.roughness = rough;
    m.metalness = metal;
    m.userData.u.uFlip.value.set(flip);
    m.userData.u.uKind.value.set(flakes, flop);
  };
  const next = (m, [color, flip, rough, metal, flakes, flop]) => {
    const u = m.userData.u;
    u.uNew.value.set(color);
    if (m.defines.MARKS) return void u.uNewSecond.value.set(flip);
    u.uNewFlip.value.set(flip);
    u.uNewKind.value.set(rough, metal, flakes, flop);
  };
  const FROM = -8;
  const TO = 6;
  wave.value = FROM;
  const room = [new THREE.Color(), new THREE.Color()];
  const lit = (p, k) => {
    around.aLeft.value.lerp(room[0].set(p.room[0]), k);
    around.aRight.value.lerp(room[1].set(p.room[1]), k);
    trim.forEach((c) => c.lerp(room[0].set(p.trim), k));
  };
  return {
    set(name) {
      const p = PAINTS[name];
      if (!p) return;
      for (const k in parts) put(parts[k], p[k]);
      lit(p, 1);
      wave.value = FROM;
      to = null;
    },
    to(name) {
      const p = PAINTS[name];
      if (!p) return;
      if (to) for (const k in parts) put(parts[k], to[k]);
      for (const k in parts) next(parts[k], p[k]);
      wave.value = FROM;
      to = p;
    },
    update(dt) {
      if (!to) return;
      wave.value += dt * 9;
      lit(to, Math.min(1, dt * 3.4));
      if (wave.value < TO) return;
      lit(to, 1);
      for (const k in parts) put(parts[k], to[k]);
      wave.value = FROM;
      to = null;
    },
  };
}

// The canopy: gold on glass, a few atoms of it. You can see in; the sky comes
// back off it in another colour than it went.
export function canopy(options = {}) {
  const { tint = 0x0a0716, gold = 0xffa25e, coolness = 0x58c8ff } = options;
  const u = { uTint: { value: new THREE.Color(tint) }, uGold: { value: new THREE.Color(gold) }, uCool: { value: new THREE.Color(coolness) }, uClear: { value: 0.62 }, ...heaven, ...around };
  const m = new THREE.ShaderMaterial({
    uniforms: u,
    transparent: true,
    depthWrite: true,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: /* glsl */ `
      varying vec3 vSeen, vN;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        mat3 back = transpose(mat3(viewMatrix));
        vSeen = back * mv.xyz;
        vN = back * (normalMatrix * normal);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vSeen, vN;
      uniform vec3 uTint, uGold, uCool; uniform float uClear;
      ${HEAVEN}
      ${MIRROR}
      void main() {
        vec3 v = normalize(vSeen), n = normalize(vN);
        float f = clamp(-dot(v, n), 0.0, 1.0);
        float F = 0.09 + 0.91 * pow(1.0 - f, 4.6);
        vec3 film = mix(uGold, uCool, smoothstep(0.75, 0.18, f));
        vec3 back = mirror(reflect(v, n), aCam + vSeen, 0.45, 0.24);
        float most = max(back.r, max(back.g, back.b));
        // a lamp in it stays white: gold that is not bright is only brown
        vec3 c = back / (1.0 + 0.10 * most) * F * mix(film, vec3(0.92, 0.96, 1.0), 0.45 + 0.5 * smoothstep(0.15, 0.6, most)) * 1.15;
        float solid = 1.0 - uClear * pow(f, 0.6) * (1.0 - F);
        gl_FragColor = vec4(c + uTint * solid * 0.25, solid);
      }`,
  });
  m.userData.u = u;
  return m;
}

// Position lamps. Red to the left, green to the right, white in between, and
// a flash every so often: anything that flies has them.
export function lamps(time) {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: time, uGain: { value: 1 } },
    vertexShader: `varying float vSide; void main() { vSide = position.x; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      varying float vSide; uniform float uTime, uGain;
      void main() {
        float t = fract(uTime * 0.62);
        float strobe = exp(-pow((t - 0.10) * 40.0, 2.0)) + exp(-pow((t - 0.20) * 40.0, 2.0));
        vec3 c = vSide < 0.0 ? vec3(1.0, 0.03, 0.05) : vec3(0.02, 1.0, 0.28);
        gl_FragColor = vec4((c * 5.0 + vec3(1.0) * strobe * 26.0) * uGain, 1.0);
      }`,
  });
}
