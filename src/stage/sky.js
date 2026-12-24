import * as THREE from "three";

// The gas is a path-traced volume rendered once in Blender (tools/blender/
// nebula.py); the stars and the dust in front of it are drawn live, because a
// star baked into a texture is a smudge.

const black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
black.needsUpdate = true;

// The sky is asked for in more places than the sky: distance fades things into
// it, and what is about to appear comes out of it. They all read these.
export const heaven = {
  hGas: { value: black },
  hWisps: { value: null },
  hTurn: { value: new THREE.Matrix3() },
  hTint: { value: new THREE.Color(0x00e5ff) },
  hDeep: { value: new THREE.Color(0x060914) },
  hGain: { value: 0 },
  hLean: { value: 0.1 },
};

export const HEAVEN = /* glsl */ `
  uniform sampler2D hGas, hWisps; uniform mat3 hTurn; uniform vec3 hTint, hDeep; uniform float hGain, hLean;
  vec2 hPano(vec3 d) { return vec2(atan(d.z, d.x) * 0.15915494 + 0.5, asin(clamp(d.y, -1.0, 1.0)) * 0.31830989 + 0.5); }
  // everything in a direction but the stars; seen is measured from the eye
  vec3 heaven(vec3 seen) {
    vec3 d = hTurn * normalize(seen);
    vec2 uv = hPano(d);
    // Finer curl than the panorama has pixels for. Bending the lookup turns a
    // soft gradient into filaments; the second pair sharpens them.
    float lod = log2(max(length(fwidth(d)), 1e-6) * 0.674 * float(textureSize(hWisps, 0).x));
    vec4 w1 = textureLod(hWisps, uv * vec2(6.0, 3.0), max(lod, 0.0));
    vec4 w2 = textureLod(hWisps, uv * vec2(17.0, 8.5) + 0.31, max(lod + 1.5, 0.0));
    vec3 g = textureLod(hGas, uv + (w1.rg - 0.5) * vec2(0.030, 0.060) + (w2.rg - 0.5) * vec2(0.009, 0.018), 0.0).rgb;
    g = g * g * g;
    float l = max(g.r, max(g.g, g.b));
    float fil = mix(0.42, 1.75, smoothstep(0.18, 0.80, w1.b)) * mix(0.70, 1.35, smoothstep(0.2, 0.8, w2.b)) * mix(0.8, 1.2, w2.a);
    g *= mix(0.85, fil, smoothstep(0.0008, 0.02, l));
    // lean the gas towards the colour of the section without repainting it
    g = mix(g, hTint * dot(g, vec3(0.35, 0.40, 0.45)) * 1.7, hLean);
    return hDeep * (0.55 + 0.45 * smoothstep(-0.8, 0.5, d.y)) + g * hGain;
  }
  float hDice(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
  // k is 1 for what is here and 0 for what is not yet
  vec3 arrive(vec3 c, vec3 seen, float k) {
    if (k >= 1.0) return c;
    if (k < 0.25 && hDice(gl_FragCoord.xy) > k * 4.0) discard; // the stars behind it go one by one
    return mix(heaven(seen), c, k);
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
  uniform float uTime, uPx, uGain;
  uniform mat3 uTurnInv;
  void main() {
    vec3 p = uTurnInv * position;
    float tw = 0.78 + 0.22 * sin(uTime * (0.7 + aStar.z * 1.9) + aStar.z * 40.0);
    vTint = aTint * aStar.y * tw * uGain;
    vSpike = aStar.w;
    vec4 c = projectionMatrix * vec4(mat3(viewMatrix) * p, 1.0);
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
    vA = edge * smoothstep(0.4, 6.0, a.w) * uGain * (s / (s + len * 0.10));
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

  // More stars along the band than away from it, as in any sky that has one.
  const count = small ? 1700 : 3200;
  const pos = new Float32Array(count * 3);
  const star = new Float32Array(count * 4);
  const tint = new Float32Array(count * 3);
  const tones = [0xbfd4ff, 0xffffff, 0xffe9f6, 0x8fd8ff, 0xff9ddc, 0xc9b6ff].map((h) => new THREE.Color(h));
  let i = 0;
  while (i < count) {
    const z = Math.random() * 2 - 1;
    const a = Math.random() * Math.PI * 2;
    const r = Math.sqrt(1 - z * z);
    const x = Math.cos(a) * r;
    const w = Math.sin(a) * r;
    const lat = Math.abs(z * 0.9 + w * 0.42);
    if (Math.random() > 0.22 + 0.78 * Math.exp(-lat * lat * 9)) continue;
    pos.set([x * 10, z * 10, w * 10], i * 3);
    const mag = Math.pow(Math.random(), 7);
    const spike = i < (small ? 22 : 34);
    star.set(spike ? [18 + Math.random() * 34, 1.6 + Math.random() * 3.0, Math.random(), 1] : [1.7 + mag * 4.2, 0.20 + mag * 3.2, Math.random(), 0], i * 4);
    const c = tones[Math.floor(Math.random() * tones.length)];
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
      uniforms: { uTime: { value: 0 }, uPx: { value: 1 }, uGain: { value: 1 }, uTurnInv: { value: turnInv } },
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
    setGas(texture) {
      heaven.hGas.value = texture;
    },
    update({ time, dt, camera, trail, tint: accent, yaw, pitch, roll, gas, dustGain, starGain, px, tintAmount, sun, sunGain }) {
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
