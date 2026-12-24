import * as THREE from "three";
import { surface } from "../surfaces.js";
import { bake } from "../bake.js";
import { heaven, HEAVEN } from "../sky.js";
import { NOISE3, atmosphere } from "../planet.js";
import { scatter, pebbles, sign, wrap, MONO, DISPLAY } from "../props.js";
import { RING_START, PLATES, PLATE_STEP } from "../route.js";
import { onStageCopy } from "../copy.js";
import { ramp } from "../timeline.js";

// Certificates: a run along the rings of a gas giant. Eighteen satellites hang
// over the ice and each one carries a course.

const R = 430;
// a satellite belongs to the panel on the page from here until it has gone by
const READ = 19;
const FAR = 1480; // how far ahead of the start the planet sits
const IN = 1.22 * R;
const OUT = 3.47 * R; // the edge lies just outside the station's far door

// density and tone of the ring at a radius, shared by the ring itself and by
// the shadow it throws on the planet
const RING_FN = /* glsl */ `
  uniform sampler2D tBands;
  vec4 ringAt(float r) {
    float k = (r - ${IN.toFixed(1)}) / ${(OUT - IN).toFixed(1)};
    vec4 b = texture2D(tBands, vec2(k, 0.5));
    b.a *= smoothstep(0.0, 0.02, k) * smoothstep(1.0, 0.94, k);
    return b;
  }
`;

export function createOrbit(stage, props) {
  const { renderer, grain, wisps, clock, small } = stage;
  const group = new THREE.Group();

  const bands = bake(
    renderer,
    /* glsl */ `
      precision highp float; varying vec2 vUv;
      float h(float p) { return fract(sin(p * 127.1) * 43758.5453); }
      float n1(float p) { float i = floor(p), f = fract(p); return mix(h(i), h(i + 1.0), f * f * (3.0 - 2.0 * f)); }
      void main() {
        float k = vUv.x;
        float a = n1(k * 21.0) * 0.50 + n1(k * 74.0 + 7.0) * 0.36 + n1(k * 260.0 + 3.0) * 0.34;
        float gap = smoothstep(0.0, 0.010, abs(k - 0.415) - 0.015) * smoothstep(0.0, 0.006, abs(k - 0.672) - 0.006) * smoothstep(0.0, 0.004, abs(k - 0.21) - 0.004) * smoothstep(0.0, 0.004, abs(k - 0.835) - 0.007);
        float tone = n1(k * 23.0 + 2.0);
        vec3 c = mix(vec3(0.34, 0.16, 0.95), vec3(1.0, 0.16, 0.60), smoothstep(0.30, 0.70, tone));
        c = mix(c, vec3(0.12, 0.66, 1.0), smoothstep(0.55, 0.85, n1(k * 34.0 + 11.0)));
        c = mix(c, vec3(0.90, 0.86, 1.0), 0.16 + 0.34 * smoothstep(0.6, 1.0, n1(k * 120.0 + 5.0)));
        gl_FragColor = vec4(c, clamp((a * 1.55 - 0.52) * gap, 0.0, 1.0));
      }
    `,
    2048,
    1,
    { wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping }
  );

  const surfaceMap = bake(
    renderer,
    /* glsl */ `
      precision highp float; varying vec2 vUv;
      ${NOISE3}
      void main() {
        vec3 p = onSphere(vUv);
        // shear the lookup along the latitudes, then stir it
        float lat = p.y;
        vec3 q = vec3(p.x * 1.5, lat * 7.0, p.z * 1.5);
        vec3 w = warp3(q * 1.6, vec3(3.0), vec3(19.0), vec3(41.0), 5) - 0.5;
        float turb = fbm3(vec3(p.x * 4.0, lat * 26.0, p.z * 4.0) + w * vec3(3.4, 5.4, 3.4), 7);
        float band = 0.5 + 0.5 * sin(lat * 21.0 + w.y * 5.0 + (turb - 0.5) * 3.2);
        // one great storm
        vec3 c = normalize(vec3(-0.30, -0.20, 0.90));
        float d = length((p - c) * vec3(1.0, 2.1, 1.0));
        float an = atan((p.y - c.y) * 2.1, p.x - c.x);
        float storm = exp(-d * d * 26.0);
        float swirl = fbm3(vec3(cos(an + d * 26.0), sin(an + d * 26.0), d * 7.0) * 1.6 + 5.0, 6);
        float v = mix(band * 0.62 + turb * 0.44, swirl * 1.05, storm);
        gl_FragColor = vec4(v, turb, fbm3(q * 0.7 + 77.0, 4), storm);
      }
    `,
    small ? 1024 : 2048,
    small ? 512 : 1024,
    { wrapT: THREE.ClampToEdgeWrapping }
  );

  const sun = { value: new THREE.Vector3(0, 0, -1) };
  // how much of all this has come out of the sky
  const seen = { value: 1 };
  const planet = new THREE.Mesh(
    new THREE.SphereGeometry(R, small ? 96 : 160, small ? 64 : 100),
    new THREE.ShaderMaterial({
      uniforms: { tMap: { value: surfaceMap.texture }, tBands: { value: bands.texture }, tWisps: { value: wisps }, uSun: sun, uTime: clock, uCentre: { value: new THREE.Vector3() }, uShow: seen, ...heaven },
      vertexShader: /* glsl */ `
        varying vec2 vUv; varying vec3 vW; varying vec3 vN;
        void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }
      `,
      fragmentShader: /* glsl */ `
        varying vec2 vUv; varying vec3 vW; varying vec3 vN;
        uniform sampler2D tMap, tWisps; uniform vec3 uSun, uCentre; uniform float uTime, uShow;
        ${RING_FN}
        ${HEAVEN}
        void main() {
          vec3 n = normalize(vN), v = normalize(cameraPosition - vW);
          float drift = uTime * 0.0006;
          vec4 m = texture2D(tMap, vUv + vec2(drift, 0.0));
          vec4 w = texture2D(tWisps, vUv * vec2(9.0, 14.0) + vec2(drift * 6.0, 0.0));
          float t = m.r + (w.b - 0.5) * 0.16;
          vec3 c = mix(vec3(0.030, 0.012, 0.11), vec3(0.17, 0.05, 0.42), smoothstep(0.10, 0.42, t));
          c = mix(c, vec3(0.95, 0.10, 0.52), smoothstep(0.40, 0.70, t));
          c = mix(c, vec3(1.0, 0.62, 0.86), smoothstep(0.68, 0.98, t));
          c = mix(c, vec3(0.05, 0.42, 0.86), smoothstep(0.54, 0.78, m.b) * 0.65);
          c = mix(c, vec3(1.0, 0.42, 0.72), m.a * 0.55);
          float nl = dot(n, uSun);
          float day = smoothstep(-0.10, 0.75, nl);
          // the ring's own shadow, lying across the clouds
          float along = (uCentre.y - vW.y) / uSun.y;
          vec3 hit = vW + uSun * along;
          float shade = along > 0.0 ? ringAt(length(hit - uCentre)).a : 0.0;
          float fres = pow(1.0 - max(dot(n, v), 0.0), 2.6);
          vec3 e = c * (day * 2.5 * (1.0 - shade * 0.82) + 0.012);
          // ringlight on the night side
          e += c * vec3(0.55, 0.35, 0.95) * 0.055 * smoothstep(0.35, -0.3, nl);
          e += mix(vec3(0.10, 0.45, 1.0), vec3(1.0, 0.25, 0.65), smoothstep(-0.2, 0.5, nl)) * fres * smoothstep(-0.45, 0.6, nl) * 1.25;
          gl_FragColor = vec4(arrive(e, vW - cameraPosition, uShow), 1.0);
        }
      `,
    })
  );
  const AIR = 0.95;
  const air = atmosphere(R, 9, 0x4aa8ff, 0xff3f9c, AIR, small ? 72 : 120);

  const ringGeo = new THREE.RingGeometry(IN, OUT, small ? 160 : 288, 1);
  ringGeo.rotateX(-Math.PI / 2);
  const ring = new THREE.Mesh(
    ringGeo,
    new THREE.ShaderMaterial({
      side: THREE.DoubleSide, transparent: true, depthWrite: false,
      uniforms: { tBands: { value: bands.texture }, tGrain: { value: grain }, uSun: sun, uCentre: { value: new THREE.Vector3() }, uShow: seen },
      vertexShader: "varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }",
      fragmentShader: /* glsl */ `
        varying vec3 vW; uniform sampler2D tGrain; uniform vec3 uSun, uCentre; uniform float uShow;
        ${RING_FN}
        void main() {
          vec3 d = vW - uCentre;
          float r = length(d.xz);
          vec4 b = ringAt(r);
          vec3 v = vW - cameraPosition;
          float dist = length(v); v /= dist;
          // Ice, in grains that stay the same size on the screen however far
          // away they are: two scales at a time, the coarser fading in as the
          // finer goes under a pixel. Seen from anywhere it is sand, not fog.
          float lod = log2(max(dist, 3.0) * 0.050);
          float l0 = floor(lod), lf = lod - l0;
          float size = 0.24 * exp2(-l0);
          vec2 q = vW.xz * size, qx = dFdx(vW.xz) * size, qy = dFdy(vW.xz) * size;
          vec4 g0 = textureGrad(tGrain, q, qx, qy), g1 = textureGrad(tGrain, q * 0.5, qx * 0.5, qy * 0.5);
          float g = mix(g0.g, g1.g, lf);
          float drift = texture2D(tGrain, vW.xz * 0.0045).r;
          float near = smoothstep(520.0, 60.0, dist);
          float speck = smoothstep(0.44, 0.66, g + (drift - 0.5) * 0.34);
          float a = b.a * mix(1.0, speck * 1.15, near);
          float glint = smoothstep(0.71, 0.80, g) * near;
          float mu = dot(v, uSun);
          float fwd = pow(max(mu, 0.0), 9.0) * 3.4 + pow(max(mu, 0.0), 60.0) * 7.0;
          // the planet stands between part of the ring and the light
          float t = dot(uCentre - vW, uSun);
          float miss = length(vW + uSun * t - uCentre);
          float lit = t > 0.0 ? smoothstep(${(R * 0.965).toFixed(1)}, ${(R * 1.03).toFixed(1)}, miss) : 1.0;
          vec3 c = b.rgb * (0.62 + fwd) * lit * mix(1.0, 0.72 + g * 0.55, near) + b.rgb * vec3(0.10, 0.07, 0.22) * 0.5;
          c += vec3(0.80, 0.90, 1.0) * glint * lit * 1.9;
          float edge = smoothstep(2.0, 22.0, dist);
          gl_FragColor = vec4(c, a * edge * 0.90 * uShow);
        }
      `,
    })
  );
  ring.renderOrder = 57;

  const body = new THREE.Group();
  body.add(planet, air);
  body.position.set(-190, -7, RING_START - FAR);
  planet.rotation.set(0.0, 1.9, 0.0);
  ring.position.copy(body.position);
  group.add(body, ring);

  // --- ice ---
  const ice = surface(grain, {
    color: 0xb4aee6, roughness: 0.30, metalness: 0.1, wear: 0, grime: 0.55, scale: 0.34, bump: 0.9,
    fog: 0.0050, spin: true, time: clock, env: 1.6, show: seen,
  });
  const len = PLATES * PLATE_STEP + 190;
  const chunks = scatter(props.rocks, ice, small ? 170 : 430, (i, p) => {
    const s = 0.16 + Math.pow(Math.random(), 4) * (i % 9 === 0 ? 4.6 : 1.7);
    p.set((Math.random() - 0.5) * 150, -6.4 + (Math.random() - 0.5) * 2.4 - s * 0.35, RING_START - 14 - Math.random() * len);
    if (Math.abs(p.x) < 4 && s > 0.8) p.x += Math.sign(p.x || 1) * 6;
    return s;
  });
  const gravel = pebbles();
  const shards = scatter(gravel, ice, small ? 420 : 1500, (i, p) => {
    const s = 0.05 + Math.pow(Math.random(), 3) * 0.30;
    p.set((Math.random() + Math.random() - 1) * 62, -6.1 + (Math.random() + Math.random() - 1) * 1.7, RING_START - 14 - Math.random() * len);
    return s;
  });
  group.add(chunks, shards);

  // --- satellites ---
  const plates = [];
  const W = small ? 640 : 1024;
  const H = Math.round(W * 0.4378);
  const tone = ["#00e5ff", "#ff3ec9", "#a78bfa", "#5eead4"];
  for (let i = 0; i < PLATES; i++) {
    const g = props.clone("sat");
    const wing = props.clone("wing");
    g.add(wing);
    const face = sign(W, H, () => {});
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(4.02, 1.76),
      new THREE.MeshBasicMaterial({ map: face.texture, color: new THREE.Color(1.15, 1.15, 1.15), transparent: true })
    );
    m.position.z = 0.022; // the display faces the way we come from
    m.renderOrder = 3;
    g.add(m);
    const side = i % 2 ? 1 : -1;
    wing.scale.x = side;
    g.userData = { i, side, face, screen: m, hover: 0, base: new THREE.Vector3(side * 4.7, 0.55 + Math.sin(i * 2.4) * 0.75, RING_START - 20 - i * PLATE_STEP) };
    plates.push(g);
    group.add(g);
  }
  const offCopy = onStageCopy((copy) => {
    if (!copy.certs) return;
    plates.forEach((g) => {
      const { i, face } = g.userData;
      const cert = copy.certs[i];
      g.userData.ready = !!cert;
      if (!cert) return;
      const ctx = face.canvas.getContext("2d");
      const k = W / 1024;
      const accent = tone[i % 4];
      const bg = ctx.createLinearGradient(0, 0, W, H);
      bg.addColorStop(0, "#0b1430");
      bg.addColorStop(1, "#070918");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = accent;
      ctx.fillRect(0, 0, 12 * k, H);
      ctx.font = `500 ${30 * k}px ${MONO}`;
      ctx.textBaseline = "alphabetic";
      ctx.fillText(`${String(i + 1).padStart(2, "0")} / ${copy.certs.length}`, 56 * k, 74 * k);
      ctx.fillStyle = "rgba(255,255,255,0.55)";
      ctx.textAlign = "right";
      ctx.fillText("SoftUni", W - 48 * k, 74 * k);
      ctx.textAlign = "left";
      ctx.fillStyle = "#ffffff";
      let size = 92 * k;
      let lines;
      do {
        ctx.font = `700 ${size}px ${DISPLAY}`;
        lines = wrap(ctx, cert.name.replace(" — ", " "), W - 112 * k);
        size -= 4 * k;
      } while ((lines.length > 3 || lines.length * size * 1.08 > H * 0.60 || lines.some((l) => ctx.measureText(l).width > W - 104 * k)) && size > 30 * k);
      size += 4 * k;
      const top = H * 0.60 - (lines.length - 1) * size * 0.52;
      lines.forEach((l, n) => ctx.fillText(l, 54 * k, top + n * size * 1.06 + size * 0.2));
      ctx.fillStyle = accent;
      ctx.fillRect(56 * k, H - 46 * k, 120 * k, 5 * k);
      face.texture.needsUpdate = true;
    });
  });

  const eye = new THREE.Vector3();
  return {
    group,
    plates,
    planet: { position: new THREE.Vector3(), radius: R },
    layout(route) {
      group.position.set(route.base[0], route.base[1], 0);
      const tall = route.tall;
      plates.forEach((g) => {
        const { i, side, base } = g.userData;
        if (tall) base.set(side * 0.62, 1.5 + (i % 2) * 0.9, base.z);
        else base.set(side > 0 ? 4.9 : -4.1, side > 0 ? 0.9 + Math.sin(i * 2.4) * 0.5 : 1.9 + Math.sin(i * 2.4) * 0.5, base.z);
      });
    },
    update(time, dt, sunDir, camera, active, k) {
      sun.value.copy(sunDir);
      seen.value = k;
      // its far side must not shine through a planet that is only half there
      air.material.uniforms.uGain.value = AIR * ramp(k, 0.25, 1);
      body.getWorldPosition(planet.material.uniforms.uCentre.value);
      ring.material.uniforms.uCentre.value.copy(planet.material.uniforms.uCentre.value);
      air.material.uniforms.uCentre.value.copy(planet.material.uniforms.uCentre.value);
      air.material.uniforms.uSun.value.copy(sunDir);
      this.planet.position.copy(planet.material.uniforms.uCentre.value);
      camera.getWorldPosition(eye).sub(group.position);
      let now = -1;
      let best = 1e9;
      plates.forEach((g) => {
        const s = g.userData;
        const ahead = eye.z - s.base.z;
        g.visible = s.ready && ahead > -3 && ahead < 170;
        if (!g.visible) return;
        // a dozen pixels across out there, so it may as well grow into them
        g.scale.setScalar(ramp(ahead, 170, 132));
        // turn to face whoever is reading, and swing aside as they go by
        const near = ramp(ahead, 40, 9);
        const away = ramp(ahead, 7, 0);
        g.position.set(s.base.x + s.side * away * 2.6, s.base.y + Math.sin(time * 0.5 + s.i) * 0.10, s.base.z);
        const yaw = Math.atan2(eye.x - g.position.x, eye.z - g.position.z + 6) * 0.75;
        g.rotation.set(Math.sin(time * 0.33 + s.i * 1.7) * 0.03, yaw + s.side * 0.10 * (1 - near) - s.side * away * 0.7, Math.sin(time * 0.27 + s.i) * 0.035 + s.side * away * 0.5);
        s.hover += ((active === s.i ? 1 : 0) - s.hover) * Math.min(1, dt * 9);
        s.screen.material.color.setScalar(0.95 + near * 0.25 + s.hover * 0.75);
        const d = Math.abs(ahead - READ);
        if (d < best) {
          best = d;
          now = s.i;
        }
      });
      return now;
    },
    dispose() {
      offCopy();
      bands.dispose();
      surfaceMap.dispose();
      planet.geometry.dispose();
      planet.material.dispose();
      air.geometry.dispose();
      air.material.dispose();
      ringGeo.dispose();
      ring.material.dispose();
      chunks.userData.dispose();
      shards.userData.dispose();
      gravel.forEach((g) => g.dispose());
      ice.dispose();
      plates.forEach((g) => {
        g.userData.face.texture.dispose();
        g.userData.screen.geometry.dispose();
        g.userData.screen.material.dispose();
      });
    },
  };
}
