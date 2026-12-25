import * as THREE from "three";
import { picture } from "./picture.js";

// A large picture handed to the graphics card in one piece is a frame that comes
// late, and somebody scrolling feels it. So it is taken apart in a worker, away
// from the page, and poured in: one strip for every frame that is drawn.

const WORK = /* js */ `
  onmessage = async ({ data: [id, url, parts] }) => {
    try {
      const bits = await createImageBitmap(await (await fetch(url)).blob(), { premultiplyAlpha: "none", colorSpaceConversion: "none" });
      const w = bits.width, h = bits.height, c = new OffscreenCanvas(w, h).getContext("2d", { willReadFrequently: true });
      c.drawImage(bits, 0, 0);
      bits.close();
      const all = new Uint32Array(c.getImageData(0, 0, w, h).data.buffer);
      // the first row of a texture is the bottom one
      const out = parts === 1 ? new Uint8Array(w * h) : new Uint32Array(w * h);
      for (let y = 0; y < h; y++) {
        const from = (h - 1 - y) * w, to = y * w;
        if (parts === 1) for (let x = 0; x < w; x++) out[to + x] = all[from + x] & 255;
        else out.set(all.subarray(from, from + w), to);
      }
      postMessage([id, w, h, out.buffer], [out.buffer]);
    } catch (err) {
      postMessage([id, 0]);
    }
  };
`;

let worker;
let next = 0;
const waiting = new Map();
// The bytes of a picture, bottom row first; nothing where there is no worker to
// do it. parts: how many of them make a pixel, one or four.
export function unpack(url, parts) {
  if (worker === undefined) {
    try {
      const code = URL.createObjectURL(new Blob([WORK], { type: "text/javascript" }));
      worker = new Worker(code);
      URL.revokeObjectURL(code);
      worker.onmessage = ({ data: [id, w, h, bytes] }) => {
        waiting.get(id)(w ? { w, h, bytes: new Uint8Array(bytes) } : null);
        waiting.delete(id);
      };
      worker.onerror = () => {
        worker = null;
        waiting.forEach((done) => done(null));
        waiting.clear();
      };
    } catch (err) {
      worker = null;
    }
  }
  if (!worker) return Promise.resolve(null);
  return new Promise((done) => {
    waiting.set(++next, done);
    worker.postMessage([next, new URL(url, window.location.href).href, parts]);
  });
}

export const frame = () => new Promise((done) => requestAnimationFrame(done));

// A megabyte at a time, into a texture that is already there. Gives back whether
// it came to an end. x: where in the texture the picture begins.
export async function fill(renderer, raw, { w, h, bytes }, { parts, breathe, over, x = 0 }) {
  const gl = renderer.getContext();
  const rows = Math.max(16, Math.floor((1 << 20) / (w * parts)));
  for (let y = 0; y < h; y += rows) {
    await breathe();
    if (over()) return false;
    renderer.state.activeTexture(gl.TEXTURE0);
    renderer.state.bindTexture(gl.TEXTURE_2D, raw);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, w, Math.min(rows, h - y), parts === 4 ? gl.RGBA : gl.RED, gl.UNSIGNED_BYTE, bytes, y * w * parts);
  }
  return true;
}

// How much of a poured picture is held back: at 1 it is no sharper than one of
// half the size would be, at 0 it is as sharp as it gets.
export function blur(renderer, texture, by) {
  const gl = renderer.getContext();
  const raw = renderer.properties.get(texture).__webglTexture;
  if (!raw) return;
  renderer.state.activeTexture(gl.TEXTURE0);
  renderer.state.bindTexture(gl.TEXTURE_2D, raw);
  gl.texParameterf(gl.TEXTURE_2D, gl.TEXTURE_MIN_LOD, by);
}

// Starts fetching at once and gives back what to call when there is time for it.
// colour: three channels, the way a camera saw them; otherwise one, as numbers.
// round: it goes all the way round something.
export function pour(url, { colour = false, round = true } = {}) {
  const coming = unpack(url, colour ? 4 : 1);
  return async (renderer, { anisotropy = 4, breathe, over }) => {
    const got = await coming;
    if (over()) return null;
    const gl = renderer.getContext();
    const { state } = renderer;
    const sharp = Math.min(anisotropy, renderer.capabilities.getMaxAnisotropy());
    if (!got) {
      const t = await picture(url, colour ? THREE.SRGBColorSpace : THREE.NoColorSpace);
      if (!colour) t.format = THREE.RedFormat;
      if (round) t.wrapS = THREE.RepeatWrapping;
      t.minFilter = THREE.LinearMipmapLinearFilter;
      t.anisotropy = sharp;
      await breathe();
      if (over()) {
        t.dispose();
        return null;
      }
      renderer.initTexture(t);
      return t;
    }
    await breathe();
    if (over()) return null;
    const { w, h } = got;
    const raw = gl.createTexture();
    const hold = () => {
      state.activeTexture(gl.TEXTURE0);
      state.bindTexture(gl.TEXTURE_2D, raw);
    };
    hold();
    gl.texStorage2D(gl.TEXTURE_2D, Math.floor(Math.log2(Math.max(w, h))) + 1, colour ? gl.SRGB8_ALPHA8 : gl.R8, w, h);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, round ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    const ext = renderer.extensions.get("EXT_texture_filter_anisotropic");
    if (ext) gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, sharp);
    // Wiped by the card itself. A texture that is first touched in one corner is
    // otherwise filled with zeros from outside, all of it, there and then.
    const wipe = gl.createFramebuffer();
    state.bindFramebuffer(gl.FRAMEBUFFER, wipe);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, raw, 0);
    state.buffers.color.setMask(true);
    gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 1]);
    state.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(wipe);
    const full = await fill(renderer, raw, got, { parts: colour ? 4 : 1, breathe, over });
    if (full) await breathe();
    if (!full || over()) {
      gl.deleteTexture(raw);
      return null;
    }
    hold();
    gl.generateMipmap(gl.TEXTURE_2D);
    // three.js is told that it has already uploaded this one
    const t = new THREE.Texture();
    t.image = { width: w, height: h };
    t.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    const known = renderer.properties.get(t);
    known.__webglTexture = raw;
    known.__webglInit = true;
    t.addEventListener("dispose", () => {
      renderer.properties.remove(t);
      gl.deleteTexture(raw);
    });
    return t;
  };
}
