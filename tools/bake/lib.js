// The darkroom: pictures too slow to work out in front of a visitor are worked
// out here once, on any graphics chip, a small square at a time.
window.B = (() => {
  const gl = document.createElement("canvas").getContext("webgl2", { antialias: false, preserveDrawingBuffer: false });
  gl.getExtension("EXT_color_buffer_float");
  gl.getExtension("OES_texture_float_linear");
  const FMT = { rgba16f: [gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT], rgba32f: [gl.RGBA32F, gl.RGBA, gl.FLOAT], r32f: [gl.R32F, gl.RED, gl.FLOAT], rgba8: [gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE] };
  const vao = gl.createVertexArray();
  gl.bindVertexArray(vao);
  const fbo = gl.createFramebuffer();
  const VERT = `#version 300 es
  void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
  const shader = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) + "\n" + src.split("\n").map((l, i) => i + 1 + " " + l).slice(0, 400).join("\n").slice(0, 3000));
    return s;
  };
  function program(frag) {
    const p = gl.createProgram();
    gl.attachShader(p, shader(gl.VERTEX_SHADER, VERT));
    gl.attachShader(p, shader(gl.FRAGMENT_SHADER, `#version 300 es\nprecision highp float; precision highp int; precision highp sampler2D; precision highp sampler3D;\nuniform vec2 uSize, uJit; uniform int uOne; out vec4 o;\n#define uv ((gl_FragCoord.xy + uJit) / uSize)\n${frag}`));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    return p;
  }
  function texture(w, h, format = "rgba16f", data = null, { wrapS = "repeat", wrapT = "clamp", mips = false } = {}) {
    const t = gl.createTexture();
    const [i, f, ty] = FMT[format];
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, i, w, h, 0, f, ty, data);
    const W = { repeat: gl.REPEAT, clamp: gl.CLAMP_TO_EDGE };
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, W[wrapS]);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, W[wrapT]);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    if (mips) gl.generateMipmap(gl.TEXTURE_2D);
    t.w = w; t.h = h; t.format = format;
    return t;
  }
  const rest = (ms) => new Promise((r) => setTimeout(r, ms));
  const wait = async () => {
    const s = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    while (gl.getSyncParameter(s, gl.SYNC_STATUS) !== gl.SIGNALED) await rest(1);
    gl.deleteSync(s);
  };
  async function draw(frag, uniforms = {}, w = 1024, h = w, { format = "rgba16f", tile = 256, wrapS, wrapT, mips = false, into = null } = {}) {
    const p = typeof frag === "string" ? program(frag) : frag;
    const out = into || texture(w, h, format, null, { wrapS, wrapT });
    gl.useProgram(p);
    // a picture must not be read while it is being drawn
    for (let i = 7; i >= 0; i--) { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, null); }
    let unit = 0;
    const set = (name, v) => {
      const l = gl.getUniformLocation(p, name);
      if (!l) return;
      if (v instanceof WebGLTexture && v.d) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_3D, v); gl.uniform1i(l, unit++); }
      else if (v instanceof WebGLTexture) { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, v); gl.uniform1i(l, unit++); }
      else if (typeof v === "number") gl.uniform1f(l, v);
      else if (v.int != null) gl.uniform1i(l, v.int);
      else if (v.m3) gl.uniformMatrix3fv(l, false, v.m3);
      else if (v.many) gl[`uniform${v.many}fv`](l, v.data);
      else gl[`uniform${v.length}fv`](l, v);
    };
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, out, 0);
    set("uSize", [w, h]);
    set("uOne", { int: 1 });
    set("uJit", uniforms.uJit || [0, 0]);
    for (const k in uniforms) set(k, uniforms[k]);
    gl.viewport(0, 0, w, h);
    gl.disable(gl.BLEND);
    gl.enable(gl.SCISSOR_TEST);
    for (let y = 0; y < h; y += tile) for (let x = 0; x < w; x += tile) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.scissor(x, y, tile, tile);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      await wait();
    }
    gl.disable(gl.SCISSOR_TEST);
    if (mips) { gl.bindTexture(gl.TEXTURE_2D, out); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); }
    if (typeof frag === "string") gl.deleteProgram(p);
    return out;
  }
  // the same picture taken several times, each a part of a pixel to the side
  const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
  async function many(n, w, h, take) {
    const add = program("uniform sampler2D a, b; uniform float k; void main() { ivec2 q = ivec2(gl_FragCoord.xy); o = mix(texelFetch(a, q, 0), texelFetch(b, q, 0), k); }");
    let sum = null;
    for (let i = 0; i < n; i++) {
      const t = await take([halton(i + 1, 2) - 0.5, halton(i + 1, 3) - 0.5], i);
      if (!sum) { sum = t; continue; }
      const next = await draw(add, { a: sum, b: t, k: 1 / (i + 1) }, w, h, { tile: 1024 });
      free(sum, t);
      sum = next;
    }
    return sum;
  }
  function read(t, type = "float") {
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    if (type === "float") { const a = new Float32Array(t.w * t.h * 4); gl.readPixels(0, 0, t.w, t.h, gl.RGBA, gl.FLOAT, a); return a; }
    const a = new Uint8Array(t.w * t.h * 4); gl.readPixels(0, 0, t.w, t.h, gl.RGBA, gl.UNSIGNED_BYTE, a); return a;
  }
  function free(...ts) { ts.forEach((t) => t && gl.deleteTexture(t)); }
  // bytes on their way out of the page, first row at the top
  const parcels = {};
  function parcel(name, bytes, w, h, ch) {
    const row = w * ch, out = new Uint8Array(bytes.length);
    for (let y = 0; y < h; y++) out.set(bytes.subarray((h - 1 - y) * row, (h - y) * row), y * row);
    parcels[name] = { bytes: out, w, h, ch };
    return { name, w, h, ch, size: out.length };
  }
  function slice(name, at, n) {
    const b = parcels[name].bytes.subarray(at, at + n);
    let s = "";
    for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, i + 8192));
    return btoa(s);
  }
  // a cube of noise that meets itself on every side: one look at it instead of eight dice
  function cube(N = 128, cells = 8, seed = 1) {
    let a = (seed * 0x9e3779b9) >>> 0;
    const rnd = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const g = new Float32Array(cells ** 3 * 3);
    for (let i = 0; i < g.length; i += 3) { const z = rnd() * 2 - 1, f = rnd() * 6.2831853, r = Math.sqrt(1 - z * z); g[i] = r * Math.cos(f); g[i + 1] = r * Math.sin(f); g[i + 2] = z; }
    const out = new Float32Array(N ** 3), k = cells / N;
    const fade = new Float32Array(N), cell = new Int32Array(N), part = new Float32Array(N);
    for (let i = 0; i < N; i++) { const x = (i + 0.5) * k; cell[i] = Math.floor(x); const w = x - cell[i]; part[i] = w; fade[i] = w * w * w * (w * (w * 6 - 15) + 10); }
    let q = 0;
    for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      let v = 0;
      for (let c = 0; c < 8; c++) {
        const cx = c & 1, cy = (c >> 1) & 1, cz = c >> 2;
        const i = (((cell[z] + cz) % cells) * cells * cells + ((cell[y] + cy) % cells) * cells + ((cell[x] + cx) % cells)) * 3;
        const d = g[i] * (part[x] - cx) + g[i + 1] * (part[y] - cy) + g[i + 2] * (part[z] - cz);
        v += d * (cx ? fade[x] : 1 - fade[x]) * (cy ? fade[y] : 1 - fade[y]) * (cz ? fade[z] : 1 - fade[z]);
      }
      out[q++] = v * 1.55;
    }
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_3D, t);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.R32F, N, N, N, 0, gl.RED, gl.FLOAT, out);
    for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, w, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    t.d = N; t.cells = cells;
    return t;
  }
  const chip = () => { const e = gl.getExtension("WEBGL_debug_renderer_info"); return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : "?"; };
  return { gl, program, texture, draw, many, read, free, parcel, slice, chip, wait, cube };
})();

window.NOISE = `
  // three dimensions, with the slope worked out alongside
  uvec3 pcg(uvec3 v) { v = v * 1664525u + 1013904223u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; v ^= v >> 16u; v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y; return v; }
  vec3 rnd3(vec3 p) { return vec3(pcg(uvec3(ivec3(p) + 32768))) * (1.0 / 4294967295.0); }
  vec4 gradn(vec3 x) {
    vec3 i = floor(x), w = fract(x);
    vec3 u = w * w * w * (w * (w * 6.0 - 15.0) + 10.0), du = 30.0 * w * w * (w * (w - 2.0) + 1.0);
    vec3 ga = rnd3(i) * 2.0 - 1.0, gb = rnd3(i + vec3(1,0,0)) * 2.0 - 1.0, gc = rnd3(i + vec3(0,1,0)) * 2.0 - 1.0, gd = rnd3(i + vec3(1,1,0)) * 2.0 - 1.0;
    vec3 ge = rnd3(i + vec3(0,0,1)) * 2.0 - 1.0, gf = rnd3(i + vec3(1,0,1)) * 2.0 - 1.0, gg = rnd3(i + vec3(0,1,1)) * 2.0 - 1.0, gh = rnd3(i + vec3(1,1,1)) * 2.0 - 1.0;
    float va = dot(ga, w), vb = dot(gb, w - vec3(1,0,0)), vc = dot(gc, w - vec3(0,1,0)), vd = dot(gd, w - vec3(1,1,0));
    float ve = dot(ge, w - vec3(0,0,1)), vf = dot(gf, w - vec3(1,0,1)), vg = dot(gg, w - vec3(0,1,1)), vh = dot(gh, w - vec3(1,1,1));
    float v = va + u.x * (vb - va) + u.y * (vc - va) + u.z * (ve - va) + u.x * u.y * (va - vb - vc + vd) + u.y * u.z * (va - vc - ve + vg) + u.z * u.x * (va - vb - ve + vf) + u.x * u.y * u.z * (-va + vb + vc - vd + ve - vf - vg + vh);
    vec3 d = ga + u.x * (gb - ga) + u.y * (gc - ga) + u.z * (ge - ga) + u.x * u.y * (ga - gb - gc + gd) + u.y * u.z * (ga - gc - ge + gg) + u.z * u.x * (ga - gb - ge + gf) + u.x * u.y * u.z * (-ga + gb + gc - gd + ge - gf - gg + gh)
      + du * (vec3(vb, vc, ve) - va + u.yzx * vec3(va - vb - vc + vd, va - vc - ve + vg, va - vb - ve + vf) + u.zxy * vec3(va - vb - ve + vf, va - vb - vc + vd, va - vc - ve + vg) + u.yzx * u.zxy * (-va + vb + vc - vd + ve - vf - vg + vh));
    return vec4(v, d);
  }
  float gn(vec3 x) { return gradn(x).x; }
  const mat3 TURN = mat3(0.00, 0.80, 0.60, -0.80, 0.36, -0.48, -0.60, -0.48, 0.64);
  // about -1..1
  float fbm(vec3 p, int oct, float gain) { float s = 0.0, a = 1.0; for (int i = 0; i < oct * uOne; i++) { s += a * gn(p); p = TURN * p * 2.01 + 7.3; a *= gain; } return s * 1.25; }
  // the same, leaving out whatever is finer than w: the width of a pixel in there
  float fbmw(vec3 p, int oct, float gain, float w) { float s = 0.0, a = 1.0; for (int i = 0; i < oct * uOne; i++) { s += a * gn(p) * smoothstep(0.62, 0.22, w); p = TURN * p * 2.01 + 7.3; a *= gain; w *= 2.01; } return s * 1.25; }
  float fbm(vec3 p, int oct) { return fbm(p, oct, 0.5); }
  vec3 fbmv(vec3 p, int oct) { return vec3(fbm(p, oct), fbm(p + vec3(31.4, 11.7, 5.9), oct), fbm(p + vec3(-17.2, 43.1, 23.3), oct)); }
  float ridge(vec3 p, int oct) { float s = 0.0, a = 0.5, w = 1.0; for (int i = 0; i < oct * uOne; i++) { float v = 1.0 - abs(gn(p) * 1.6); v *= v; s += v * a * w; w = clamp(v * 1.6, 0.0, 1.0); p = TURN * p * 2.03 + 3.1; a *= 0.5; } return s; }
  // nearest and second nearest
  vec2 cells(vec3 x) { vec3 p = floor(x), f = fract(x); float a = 9.0, b = 9.0; for (int k = -1; k <= 1; k++) for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec3 g = vec3(i, j, k); float d = length(g + rnd3(p + g) - f); if (d < a) { b = a; a = d; } else if (d < b) b = d; } return vec2(a, b); }
  float sstep(float a, float b, float x) { return smoothstep(a, b, x); }
`;
