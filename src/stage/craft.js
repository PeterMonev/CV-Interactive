import * as THREE from "three";
import { surface, extend, glow } from "./surfaces.js";

// The spacecraft that carry the certificates. All of them are the same three
// pieces: the pane, the craft that holds it, and the array that follows the sun.
// So all of them are drawn together, one call for each material, and those on
// the other side of the road are the reflection of the first.

// The array, as tools/blender/sat.py makes it: where the first panel begins, how
// large one is and how far apart they are, in metres.
const YOKE = 0.56;
const PANEL = [1.5, 2.24];
const GAP = 0.055;
const PIVOT = [4.45, 0, -0.7];

// Every cell sits a hair out of line with its neighbours, so what the array
// reflects comes back in pieces. That is what tells it from a blue board.
const TILT = /* glsl */ `
  vec3 tilted(vec3 n, vec2 id, float by) {
    vec3 a = normalize(cross(n, vec3(0.13, 1.0, 0.07))), b = cross(n, a);
    return normalize(n + (a * (ph(id * 1.31 + 5.1) - 0.5) + b * (ph(id * 1.77 + 9.7) - 0.5)) * by);
  }
`;

const CELLS = {
  declare: `${TILT}
    float cIn, cTone; vec2 cId;
  `,
  colour: /* glsl */ `
    {
      const vec2 SIZE = vec2(${PANEL[0].toFixed(3)}, ${PANEL[1].toFixed(3)}), EDGE = vec2(0.045, 0.040), N = vec2(8.0, 12.0);
      float k = floor((vLocal.x - ${(YOKE - GAP / 2).toFixed(4)}) / ${(PANEL[0] + GAP).toFixed(4)});
      vec2 q = vec2(vLocal.x - ${YOKE.toFixed(3)} - k * ${(PANEL[0] + GAP).toFixed(4)}, vLocal.y + SIZE.y * 0.5);
      vec2 cs = (SIZE - EDGE * 2.0) / N, c = (q - EDGE) / cs;
      cId = floor(c) + k * vec2(17.0, 3.0);
      vec2 f = (fract(c) - 0.5) * cs, h = cs * 0.5 - 0.0042 - abs(f);
      float px = length(fwidth(q)) * 0.7 + 1e-5;
      float e = min(min(h.x, h.y), (h.x + h.y) * 0.7071 - 0.0115);
      vec2 on = step(vec2(0.0), c) * step(c, N);
      cIn = smoothstep(-px * 0.7, px * 0.7, e) * on.x * on.y;
      // too far away to see the gaps, they still take their share of the light
      cIn = mix(cIn, 0.90 * on.x * on.y, smoothstep(0.02, 0.07, px));
      cTone = ph(cId);
      vec3 cell = mix(vec3(0.018, 0.060, 0.420), vec3(0.120, 0.030, 0.500), smoothstep(0.15, 0.95, cTone * 0.7 + gNoise.r * 0.5));
      // two bars of silver down each cell, and the fingers that feed them
      float bar = abs(abs(f.x) - cs.x * 0.24);
      float bars = (1.0 - smoothstep(0.0016, 0.0016 + px, bar)) * 0.0032 / (0.0032 + px * 0.5);
      float comb = abs(fract(f.y / 0.0105) - 0.5) * 0.0105;
      float fingers = (1.0 - smoothstep(0.0006, 0.0006 + px, comb)) * smoothstep(0.0060, 0.0015, px) * 0.5;
      diffuseColor.rgb = mix(vec3(0.50, 0.42, 0.50) * mix(0.7, 1.1, gNoise.r), mix(cell, vec3(0.78, 0.80, 0.90), clamp(bars + fingers, 0.0, 1.0)), cIn) * mix(0.55, 1.0, mAO);
    }
  `,
  shape: /* glsl */ `
    normal = tilted(normal, cId, 0.105 * cIn);
    roughnessFactor = mix(0.46, 0.13 + 0.12 * cTone, cIn);
    metalnessFactor = mix(0.55, 0.95, cIn);
  `,
  // facing the sun they are as bright as blue can be, and stay blue
  last: /* glsl */ `
    {
      float top = max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b));
      if (top > 0.7) outgoingLight *= (0.7 + 0.9 * (1.0 - exp((0.7 - top) * 0.45))) / top;
    }
  `,
};

// Radiators: small squares of silvered glass, laid by hand.
const MIRRORS = {
  declare: `${TILT}
    vec2 cId; float cIn;
  `,
  colour: /* glsl */ `
    {
      vec2 q = vLocal.xy / 0.0640;
      cId = floor(q);
      vec2 f = (0.5 - abs(fract(q) - 0.5)) * 0.0640;
      float px = length(fwidth(vLocal.xy)) * 0.7 + 1e-5;
      cIn = smoothstep(0.0006 - px * 0.5, 0.0006 + px, min(f.x, f.y));
      cIn = mix(cIn, 0.95, smoothstep(0.010, 0.030, px));
      diffuseColor.rgb = mix(vec3(0.02, 0.02, 0.05), vec3(0.90, 0.92, 1.0) * mix(0.80, 1.06, ph(cId)), cIn);
    }
  `,
  shape: /* glsl */ `
    normal = tilted(normal, cId, 0.110 * cIn);
    roughnessFactor = mix(0.60, 0.045 + 0.05 * gNoise.g, cIn);
    metalnessFactor = cIn;
  `,
};

function paints(grain, time, show) {
  const o = { scale: 0.6, detail: 0, fog: 0.0042, occlusion: 0.9, show, vary: false };
  const lit = (hex, gain) => glow(hex, gain, { pulse: 0.4, time, show });
  return {
    hull: surface(grain, { ...o, color: 0xdde3f3, roughness: 0.44, detail: 1.8, wear: 0.3, grime: 0.45 }),
    white: surface(grain, { ...o, color: 0xe6eaf6, roughness: 0.50, wear: 0, grime: 0.35 }),
    dark: surface(grain, { ...o, color: 0x1a2036, roughness: 0.38, metalness: 0.7, wear: 0.9, grime: 0.5 }),
    metal: surface(grain, { ...o, color: 0xc3c8da, roughness: 0.27, metalness: 1, wear: 0, grime: 0.5 }),
    black: surface(grain, { ...o, color: 0x07090f, roughness: 0.55, metalness: 0.3, wear: 0.2, grime: 0.3 }),
    accent: surface(grain, { ...o, color: 0xff2a9c, roughness: 0.36, wear: 0.2, grime: 0.5 }),
    copper: surface(grain, { ...o, color: 0xf49a7c, roughness: 0.30, metalness: 1, wear: 0, grime: 0.5 }),
    // many layers of film, crumpled: every crease is a mirror of its own
    foil: surface(grain, { ...o, color: 0xffb096, roughness: 0.24, metalness: 1, wear: 0, grime: 0.6, scale: 0.7, bump: 0.10, env: 1.3 }),
    mirror: extend(surface(grain, { ...o, color: 0xffffff, roughness: 0.05, metalness: 1, wear: 0, grime: 0, env: 1.15 }), "mirrors", MIRRORS),
    solar: extend(surface(grain, { ...o, color: 0xffffff, roughness: 0.12, metalness: 0.9, wear: 0, grime: 0.3, env: 1.7 }), "cells", CELLS),
    screen: surface(grain, { ...o, color: 0x05070e, roughness: 0.08, metalness: 0.1, wear: 0, grime: 0, occlusion: 0.3 }),
    glowA: lit(0x00d9ff, 3.0),
    glowB: lit(0xff2fb4, 3.2),
    glowC: lit(0x4dffcf, 2.4),
    window: lit(0xcfeaff, 1.8),
  };
}

export function createFleet({ grain, clock }, parts, count, show) {
  const group = new THREE.Group();
  const other = new THREE.Group();
  other.scale.x = -1;
  group.add(other);
  const paint = paints(grain, clock, show);
  const sets = [];
  for (const part of ["sat", "wing", "array"]) {
    for (const m of parts[part].children) {
      const slot = m.userData.slot || m.material.name;
      for (const side of part === "sat" ? [1] : [1, -1]) {
        const mesh = new THREE.InstancedMesh(m.geometry, paint[slot] || paint.dark, count);
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        mesh.frustumCulled = false;
        mesh.count = 0;
        (side > 0 ? group : other).add(mesh);
        sets.push({ mesh, part, side });
      }
    }
  }

  const base = new THREE.Matrix4();
  const arm = new THREE.Matrix4();
  const hinge = new THREE.Matrix4().makeTranslation(...PIVOT);
  const turn = new THREE.Matrix4();
  const flip = [1, 2, 3, 4, 8, 12];
  return {
    group,
    // list: { matrix, side, lean }, only those that can be seen
    place(list) {
      for (const s of sets) s.mesh.count = 0;
      for (const one of list) {
        // the same place, as it would be described on the other side of a mirror
        base.copy(one.matrix);
        if (one.side < 0) for (const i of flip) base.elements[i] *= -1;
        arm.copy(base).multiply(hinge).multiply(turn.makeRotationX(one.lean));
        for (const s of sets) {
          if (s.part === "sat") s.mesh.setMatrixAt(s.mesh.count++, one.matrix);
          else if (s.side === one.side) s.mesh.setMatrixAt(s.mesh.count++, s.part === "array" ? arm : base);
        }
      }
      for (const s of sets) {
        s.mesh.visible = s.mesh.count > 0;
        if (s.mesh.visible) s.mesh.instanceMatrix.needsUpdate = true;
      }
    },
    dispose() {
      sets.forEach((s) => s.mesh.dispose());
      Object.values(paint).forEach((m) => m.dispose());
    },
  };
}

// --- what is on the display --------------------------------------------------

// One line of a rosette of the kind that is printed on anything worth forging.
function rosette(ctx, x, y, r, colour, alpha, lines, n) {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = colour;
  ctx.globalAlpha = alpha;
  ctx.lineWidth = r * 0.012;
  ctx.beginPath();
  for (let i = 0; i <= 360; i++) {
    const a = (i / 180) * Math.PI;
    const q = r * (0.72 + 0.20 * Math.sin(a * 12 + (n / lines) * Math.PI * 2) + 0.08 * Math.sin(a * 36 - n));
    if (i) ctx.lineTo(Math.cos(a) * q, Math.sin(a) * q);
    else ctx.moveTo(Math.cos(a) * q, Math.sin(a) * q);
  }
  ctx.stroke();
  ctx.restore();
}

function spaced(ctx, text, x, y, gap) {
  if ("letterSpacing" in ctx) {
    ctx.letterSpacing = `${gap}px`;
    ctx.fillText(text, x, y);
    ctx.letterSpacing = "0px";
  } else ctx.fillText(text, x, y);
}

// What they are all printed on. The guilloche is most of the work, and there are
// only as many kinds of paper as there are pairs of colours. Gives back what
// there is to do for one, in the order in which it has to be done.
export function paper(W, H, accent, other) {
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  const k = W / 1024;
  const ground = () => {
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, "#101a44");
    bg.addColorStop(0.55, "#0a0f2b");
    bg.addColorStop(1, "#0a0820");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
  };
  // paper with something printed in it
  const print = [
    ...Array.from({ length: 10 }, (_, n) => () => rosette(ctx, W * 0.86, H * 0.40, H * 0.86, accent, 0.055, 10, n)),
    ...Array.from({ length: 8 }, (_, n) => () => rosette(ctx, W * 0.86, H * 0.40, H * 0.52, other, 0.075, 8, n)),
  ];
  // the border: a line, a finer one inside it, and the corners cut
  const frame = (d, c, w, cut) => {
    ctx.beginPath();
    ctx.moveTo(d + cut, d);
    ctx.lineTo(W - d - cut, d);
    ctx.lineTo(W - d, d + cut);
    ctx.lineTo(W - d, H - d - cut);
    ctx.lineTo(W - d - cut, H - d);
    ctx.lineTo(d + cut, H - d);
    ctx.lineTo(d, H - d - cut);
    ctx.lineTo(d, d + cut);
    ctx.closePath();
    ctx.strokeStyle = c;
    ctx.lineWidth = w;
    ctx.stroke();
  };
  const border = () => {
    const edge = ctx.createLinearGradient(0, 0, W, H);
    edge.addColorStop(0, accent);
    edge.addColorStop(1, other);
    ctx.globalAlpha = 0.95;
    frame(16 * k, edge, 3 * k, 22 * k);
    ctx.globalAlpha = 0.35;
    frame(25 * k, edge, 1.5 * k, 20 * k);
  };
  return { canvas, steps: [ground, ...print, border] };
}

// One certificate. The name of the course is what has to be read from a ship
// that is flying past, so it gets the room; the rest is there for whoever stops.
export function certificate(ctx, W, H, sheet, { name, number, index, total, word, holder, accent, other }, { wrap, MONO, DISPLAY }) {
  const k = W / 1024;
  const pad = 54 * k;
  ctx.drawImage(sheet, 0, 0);

  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "left";
  // who gave it, and what it is
  ctx.fillStyle = "#ffffff";
  ctx.font = `700 ${40 * k}px ${DISPLAY}`;
  ctx.fillText("SoftUni", pad, 86 * k);
  const by = ctx.measureText("SoftUni").width;
  ctx.fillStyle = accent;
  ctx.fillRect(pad + by + 20 * k, 56 * k, 3 * k, 34 * k);
  ctx.font = `500 ${27 * k}px ${MONO}`;
  spaced(ctx, word.toUpperCase(), pad + by + 42 * k, 83 * k, 3.2 * k);
  // the seal
  const sx = W - 112 * k;
  const sy = 100 * k;
  const r = 52 * k;
  ctx.save();
  ctx.translate(sx, sy);
  const seal = ctx.createLinearGradient(-r, -r, r, r);
  seal.addColorStop(0, accent);
  seal.addColorStop(1, other);
  ctx.fillStyle = seal;
  ctx.beginPath();
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * Math.PI * 2;
    const q = i % 2 ? r : r * 0.90;
    ctx.lineTo(Math.cos(a) * q, Math.sin(a) * q);
  }
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#0a0f2b";
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.74, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 7.5 * k;
  ctx.lineCap = ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(-r * 0.32, r * 0.02);
  ctx.lineTo(-r * 0.08, r * 0.27);
  ctx.lineTo(r * 0.35, -r * 0.25);
  ctx.stroke();
  ctx.restore();

  // the course
  ctx.fillStyle = "#ffffff";
  const room = W - pad * 2;
  let size = 112 * k;
  let lines;
  for (; size > 34 * k; size -= 3 * k) {
    ctx.font = `700 ${size}px ${DISPLAY}`;
    lines = wrap(ctx, name, room);
    if (lines.length <= 3 && lines.length * size * 1.05 < H * 0.475 && lines.every((l) => ctx.measureText(l).width <= room)) break;
  }
  const mid = H * 0.545;
  const top = mid - ((lines.length - 1) * size * 1.05) / 2 + size * 0.35;
  lines.forEach((l, n) => ctx.fillText(l, pad - size * 0.04, top + n * size * 1.05));

  // who earned it, and the number to look it up by
  const foot = H - 50 * k;
  ctx.fillStyle = "rgba(255,255,255,0.22)";
  ctx.fillRect(pad, foot - 44 * k, room, 1.5 * k);
  ctx.font = `500 ${27 * k}px ${MONO}`;
  ctx.fillStyle = "rgba(255,255,255,0.92)";
  ctx.fillText(holder, pad, foot);
  ctx.textAlign = "right";
  ctx.fillStyle = accent;
  ctx.fillText(`${String(index + 1).padStart(2, "0")}/${total}`, W - pad, foot);
  const w = ctx.measureText("00/00").width;
  ctx.fillStyle = "rgba(255,255,255,0.72)";
  ctx.fillText(`№ ${number}`, W - pad - w - 34 * k, foot);
  ctx.textAlign = "left";
}
