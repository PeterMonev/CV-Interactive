import * as THREE from "three";

// The gas is a real volume, worked out once with every shadow in it
// (tools/bake/nebula.js): a small picture of the whole sky, and a sharp one of
// the belt the camera looks at. The stars and the dust are drawn live, because
// a star baked into a texture is a smudge.

const black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
black.needsUpdate = true;
const clear = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
clear.needsUpdate = true;

// The stars that light the gas: how far round, how high. The picture was worked
// out for lamps in exactly these places, so this has to be the same list.
const NESTS = [
  [0.915, 9], [0.822, -15], [0.765, 13], [0.690, -7], [0.622, 15], [0.545, 5],
  [0.462, -13], [0.392, 11], [0.300, -6], [0.205, 14], [0.118, -13], [0.030, 8],
];

// The sky is asked for in more places than the sky: distance fades things into
// it, and what is about to appear comes out of it. They all read these.
export const heaven = {
  hGas: { value: black },
  hBand: { value: null },
  hStrip: { value: new Float32Array(8) }, // which eighths of the belt are here
  hWisps: { value: null },
  hTurn: { value: new THREE.Matrix3() },
  hTint: { value: new THREE.Color(0x00e5ff) },
  hDeep: { value: new THREE.Color(0x060914) },
  hGain: { value: 0 },
  hLean: { value: 0.1 },
};

export const HEAVEN = /* glsl */ `
  uniform sampler2D hGas, hBand, hWisps; uniform float hStrip[8]; uniform mat3 hTurn; uniform vec3 hTint, hDeep; uniform float hGain, hLean;
  vec2 hPano(vec3 d) { return vec2(atan(d.z, d.x) * 0.15915494 + 0.5, asin(clamp(d.y, -1.0, 1.0)) * 0.31830989 + 0.5); }
  // the belt is thirty-six degrees up and thirty-six down, and lets go gently
  float hSharp(vec2 uv, float q) {
    if (q <= 0.0 || q >= 1.0) return 0.0;
    float x = fract(uv.x) * 8.0, f = fract(x); int i = int(x);
    float side = hStrip[(i + (f < 0.5 ? 7 : 1)) % 8];
    return hStrip[i] * mix(side, 1.0, smoothstep(0.0, 0.25, min(f, 1.0 - f))) * smoothstep(0.0, 0.05, q) * smoothstep(1.0, 0.95, q);
  }
  // w: two sizes of curl, finer than either picture has pixels for. px: how many
  // pixels of the belt one pixel here covers; a curved mirror squeezes a lot of
  // them together, and gets the small picture
  vec3 hCloud(vec2 uv, vec4 w1, vec4 w2, float px) {
    float q = (uv.y - 0.5) * 2.5 + 0.5, k = px < 3.0 ? hSharp(uv, q) * smoothstep(3.0, 1.6, px) : 0.0;
    vec3 g = vec3(0.0);
    if (k < 1.0) g = textureLod(hGas, uv + (w1.rg - 0.5) * vec2(0.008, 0.016) + (w2.rg - 0.5) * vec2(0.003, 0.006), 0.0).rgb;
    if (k > 0.0) g = mix(g, textureLod(hBand, vec2(uv.x, q) + (w2.rg - 0.5) * vec2(0.0006, 0.003), 0.0).rgb, k);
    return g * g * g;
  }
  // everything in a direction but the stars; seen is measured from the eye
  vec3 heaven(vec3 seen) {
    vec3 d = hTurn * normalize(seen);
    vec2 uv = hPano(d);
    float wide = max(length(fwidth(d)), 1e-6), lod = log2(wide * 0.674 * float(textureSize(hWisps, 0).x));
    vec4 w1 = textureLod(hWisps, uv * vec2(6.0, 3.0), max(lod, 0.0));
    vec4 w2 = textureLod(hWisps, uv * vec2(17.0, 8.5) + 0.31, max(lod + 1.5, 0.0));
    vec3 g = hCloud(uv, w1, w2, wide * 0.115 * float(textureSize(hBand, 0).x));
    float l = max(g.r, max(g.g, g.b));
    float fil = mix(0.86, 1.16, smoothstep(0.2, 0.8, w1.b)) * mix(0.84, 1.20, smoothstep(0.2, 0.8, w2.b));
    g *= mix(1.0, fil, smoothstep(0.0008, 0.02, l));
    // lean the gas towards the colour of the section without repainting it
    g = mix(g, hTint * dot(g, vec3(0.35, 0.40, 0.45)) * 1.7, hLean);
    return hDeep * (0.55 + 0.45 * smoothstep(-0.8, 0.5, d.y)) + g * hGain;
  }
  float hDice(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
  // k is 1 for what is here and 0 for what is not yet
  vec3 arrive(vec3 c, vec3 seen, float k) {
    if (k >= 1.0) return c;
    // before anything is thrown away: a pixel whose neighbours are gone no
    // longer knows how sharp a picture it should be reading
    vec3 behind = heaven(seen);
    if (k < 0.25 && hDice(gl_FragCoord.xy) > k * 4.0) discard; // the stars behind it go one by one
    return mix(behind, c, k);
  }
`;

const SKY_VERT = /* glsl */ `
  varying vec3 vWorld;
  void main() {
    vec4 v = inverse(projectionMatrix) * vec4(position.xy, 1.0, 1.0);
    vWorld = transpose(mat3(viewMatrix)) * v.xyz;
    gl_Position = vec4(position.xy, 1.0, 1.0);
  }
`;

const SKY_FRAG = /* glsl */ `
  uniform vec3 uSunDir, uSunTint;
  uniform float uSunGain;
  varying vec3 vWorld;
  ${HEAVEN}
  void main() {
    vec3 c = heaven(vWorld);
    float s = dot(normalize(vWorld), uSunDir);
    c += uSunTint * uSunGain * (smoothstep(0.99992, 0.99997, s) * 46.0 + exp((s - 1.0) * 9000.0) * 2.4 + exp((s - 1.0) * 900.0) * 0.16);
    gl_FragColor = vec4(c, 1.0);
  }
`;

const STAR_VERT = /* glsl */ `
  attribute vec4 aStar;   // size, brightness, twinkle phase, spikes
  attribute vec3 aTint;
  varying vec3 vTint;
  varying float vSpike;
  uniform float uTime, uPx, uGain, uWordsOn;
  uniform vec4 uWords;
  uniform mat3 uTurnInv;
  uniform sampler2D uVeil;
  void main() {
    vec3 p = uTurnInv * position;
    float tw = 0.78 + 0.22 * sin(uTime * (0.7 + aStar.z * 1.9) + aStar.z * 40.0);
    // a cloud thick enough to be seen is thick enough to stand in front of a star
    vec3 d = normalize(position);
    float veil = textureLod(uVeil, vec2(atan(d.z, d.x) * 0.15915494 + 0.5, asin(d.y) * 0.31830989 + 0.5), 0.0).r;
    vTint = aTint * aStar.y * tw * uGain * mix(veil * veil, 1.0, aStar.w * 0.55);
    vSpike = aStar.w;
    vec4 c = projectionMatrix * vec4(mat3(viewMatrix) * p, 1.0);
    // a full stop in the wrong place is a misprint
    vTint *= 1.0 - uWordsOn * (1.0 - smoothstep(uWords.z, uWords.w, dot(c.xy / max(c.w, 1e-4) * 0.5 + 0.5, uWords.xy)));
    gl_Position = c.xyww;
    gl_PointSize = aStar.x * uPx;
  }
`;

const STAR_FRAG = /* glsl */ `
  varying vec3 vTint;
  varying float vSpike;
  void main() {
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    float r = length(p);
    float core = exp(-r * r * (vSpike > 0.5 ? 90.0 : 7.0));
    float s = 0.0;
    if (vSpike > 0.5) {
      s = exp(-abs(p.x) * 5.5) * exp(-abs(p.y) * 95.0) + exp(-abs(p.y) * 7.5) * exp(-abs(p.x) * 95.0);
      s = s * 0.45 + exp(-r * 10.0) * 0.16;
    }
    float a = (core + s) * smoothstep(1.0, 0.75, r);
    gl_FragColor = vec4(vTint * a, 1.0);
  }
`;

const DUST_VERT = /* glsl */ `
  attribute vec2 aCorner;
  attribute vec4 aBase;   // xyz, random
  varying vec2 vUvw;
  varying float vA;
  varying float vR;
  uniform vec3 uCam, uTrail, uBox;
  uniform float uAspect, uSize, uGain;
  void main() {
    vec3 h = uBox * 0.5;
    vec3 p = mod(aBase.xyz * uBox - uCam + h, uBox) - h;
    mat3 v = mat3(viewMatrix);
    vec4 a = projectionMatrix * vec4(v * p, 1.0);
    vec4 b = projectionMatrix * vec4(v * (p + uTrail * (0.6 + aBase.w * 0.8)), 1.0);
    vR = aBase.w;
    if (a.w < 0.4 || b.w < 0.4) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
    vec2 sa = a.xy / a.w, sb = b.xy / b.w;
    vec2 d = (sb - sa) * vec2(uAspect, 1.0);
    float len = length(d);
    vec2 t = len > 1e-5 ? d / len : vec2(1.0, 0.0);
    vec2 n = vec2(-t.y, t.x);
    vec4 c = mix(a, b, aCorner.y);
    float s = max(uSize * (0.35 + aBase.w) / c.w, 0.0011);
    vec2 o = n * aCorner.x * s + t * (aCorner.y * 2.0 - 1.0) * s;
    c.xy += o / vec2(uAspect, 1.0) * c.w;
    gl_Position = c;
    float edge = 1.0 - smoothstep(0.55, 1.0, length(p / h));
    // so near the lens that it would be a smudge on it: gone before that
    vA = edge * smoothstep(0.4, 6.0, a.w) * (1.0 - smoothstep(0.0055, 0.0105, s)) * uGain * (s / (s + len * 0.10));
    vUvw = vec2(aCorner.x, aCorner.y);
  }
`;

const DUST_FRAG = /* glsl */ `
  varying vec2 vUvw;
  varying float vA;
  varying float vR;
  uniform vec3 uTint;
  void main() {
    float a = exp(-vUvw.x * vUvw.x * 3.5) * smoothstep(0.0, 0.18, vUvw.y) * smoothstep(1.0, 0.5, vUvw.y);
    vec3 c = mix(vec3(0.75, 0.85, 1.0), uTint * 1.6, step(0.55, vR));
    gl_FragColor = vec4(c * a * vA, 1.0);
  }
`;

export function createSky(renderer, wisps, { small }) {
  const group = new THREE.Group();
  group.matrixAutoUpdate = false;
  const turn = heaven.hTurn.value;
  heaven.hGas.value = black;
  heaven.hBand.value = black;
  heaven.hStrip.value.fill(0);
  heaven.hWisps.value = wisps;
  heaven.hGain.value = 0;
  let ready = 0;
  const turnInv = new THREE.Matrix3();
  const m4 = new THREE.Matrix4();
  const eul = new THREE.Euler();

  const dome = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      depthWrite: false,
      uniforms: {
        ...heaven,
        uSunDir: { value: new THREE.Vector3(0, 1, 0) },
        uSunTint: { value: new THREE.Color(1, 0.84, 0.94) },
        uSunGain: { value: 0 },
      },
    })
  );
  dome.frustumCulled = false;
  dome.renderOrder = 50;
  group.add(dome);

  // More of them along the belt than away from it, a crowd round every light in
  // the gas, and that light itself.
  const nests = NESTS.map(([u, lat]) => {
    const a = (u - 0.5) * Math.PI * 2;
    const b = (lat * Math.PI) / 180;
    return [Math.cos(b) * Math.cos(a), Math.sin(b), Math.cos(b) * Math.sin(a)];
  });
  const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(6.2831853 * Math.random());
  const crowd = small ? 26 : 46;
  const count = small ? 2700 : 5400;
  const pos = new Float32Array(count * 3);
  const star = new Float32Array(count * 4);
  const tint = new Float32Array(count * 3);
  const tones = [0xbfd4ff, 0xffffff, 0xffe9f6, 0x8fd8ff, 0xff9ddc, 0xc9b6ff].map((h) => new THREE.Color(h));
  let i = 0;
  while (i < count) {
    const nest = i < nests.length * crowd ? nests[Math.floor(i / crowd)] : null;
    const first = nest && i % crowd === 0;
    let x, z, w;
    if (nest) {
      const wide = first ? 0 : 0.062;
      [x, z, w] = nest.map((v) => v + gauss() * wide);
      const l = Math.hypot(x, z, w);
      [x, z, w] = [x / l, z / l, w / l];
    } else {
      z = Math.random() * 2 - 1;
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(1 - z * z);
      x = Math.cos(a) * r;
      w = Math.sin(a) * r;
      if (Math.random() > 0.20 + 0.80 * Math.exp(-z * z * 5)) continue;
    }
    pos.set([x * 10, z * 10, w * 10], i * 3);
    const mag = Math.pow(Math.random(), nest ? 4 : 7);
    const spike = first || (!nest && i < nests.length * crowd + 26);
    star.set(
      first ? [84, 5.2, Math.random(), 1] : spike ? [16 + Math.random() * 30, 1.4 + Math.random() * 2.6, Math.random(), 1] : [1.75 + mag * 3.6, 0.26 + Math.random() * 0.22 + mag * 3.4, Math.random(), 0],
      i * 4
    );
    const c = tones[first ? 1 : Math.floor(Math.random() * tones.length)];
    tint.set([c.r, c.g, c.b], i * 3);
    i++;
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  starGeo.setAttribute("aStar", new THREE.BufferAttribute(star, 4));
  starGeo.setAttribute("aTint", new THREE.BufferAttribute(tint, 3));
  const stars = new THREE.Points(
    starGeo,
    new THREE.ShaderMaterial({
      vertexShader: STAR_VERT,
      fragmentShader: STAR_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uPx: { value: 1 }, uGain: { value: 1 }, uTurnInv: { value: turnInv }, uVeil: { value: clear }, uWords: { value: new THREE.Vector4(1, 0, 0, 1) }, uWordsOn: { value: 0 } },
    })
  );
  stars.frustumCulled = false;
  stars.renderOrder = 51;
  group.add(stars);

  const n = small ? 260 : 620;
  const dustGeo = new THREE.InstancedBufferGeometry();
  dustGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(12), 3));
  dustGeo.setAttribute("aCorner", new THREE.BufferAttribute(new Float32Array([-1, 0, 1, 0, 1, 1, -1, 1]), 2));
  dustGeo.setIndex([0, 1, 2, 0, 2, 3]);
  const base = new Float32Array(n * 4);
  for (let k = 0; k < base.length; k++) base[k] = Math.random();
  dustGeo.setAttribute("aBase", new THREE.InstancedBufferAttribute(base, 4));
  dustGeo.instanceCount = n;
  const dust = new THREE.Mesh(
    dustGeo,
    new THREE.ShaderMaterial({
      vertexShader: DUST_VERT,
      fragmentShader: DUST_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms: {
        uCam: { value: new THREE.Vector3() },
        uTrail: { value: new THREE.Vector3() },
        uBox: { value: new THREE.Vector3(90, 70, 150) },
        uAspect: { value: 1 },
        uSize: { value: 0.034 },
        uGain: { value: 1 },
        uTint: { value: new THREE.Color(0x00e5ff) },
      },
    })
  );
  dust.frustumCulled = false;
  dust.renderOrder = 60;
  group.add(dust);

  return {
    group,
    dome,
    // for whoever draws stars of its own
    hush: { uWords: stars.material.uniforms.uWords, uWordsOn: stars.material.uniforms.uWordsOn },
    setGas(texture) {
      heaven.hGas.value = texture;
    },
    setVeil(texture) {
      stars.material.uniforms.uVeil.value = texture;
    },
    // where there is something to read, and how dark it has been made for it
    words(where, amount) {
      stars.material.uniforms.uWords.value.copy(where);
      stars.material.uniforms.uWordsOn.value = Math.min(1, amount * 1.45);
    },
    update({ time, dt, camera, trail, tint: accent, yaw, pitch, roll, gas, dustGain, starGain, px, tintAmount, sun, sunGain, covered }) {
      // the hole paints the whole sky again, only bent
      dome.visible = stars.visible = !covered;
      eul.set(pitch, yaw, roll, "YXZ");
      m4.makeRotationFromEuler(eul);
      turn.setFromMatrix4(m4);
      turnInv.copy(turn).transpose();
      const d = dome.material.uniforms;
      d.uSunDir.value.copy(sun);
      d.uSunGain.value = sunGain;
      if (heaven.hGas.value !== black) ready += (1 - ready) * Math.min(1, dt * 1.6);
      heaven.hTint.value.copy(accent);
      heaven.hLean.value = tintAmount;
      heaven.hGain.value = gas * ready;
      stars.material.uniforms.uTime.value = time;
      stars.material.uniforms.uPx.value = px;
      stars.material.uniforms.uGain.value = starGain;
      const u = dust.material.uniforms;
      u.uCam.value.setFromMatrixPosition(camera.matrixWorld);
      u.uTrail.value.copy(trail);
      u.uAspect.value = camera.aspect;
      u.uGain.value = dustGain;
      u.uTint.value.copy(accent);
      dust.visible = dustGain > 0.01;
    },
    dispose() {
      dome.geometry.dispose();
      dome.material.dispose();
      starGeo.dispose();
      stars.material.dispose();
      dustGeo.dispose();
      dust.material.dispose();
    },
  };
}
