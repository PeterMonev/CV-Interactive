import * as THREE from "three";
import { heaven } from "./sky.js";
import { picture } from "./picture.js";
import { fill, unpack } from "./pour.js";
import { skyFile } from "./files.js";

// The sharp part of the sky: a belt right round it, as high as the camera ever
// looks, eight strips wide. In one piece it would be fifty megabytes handed to
// the graphics card at once, and a frame would be missing while that went on.
// The strips behind the opening screen come first.

export const STRIPS = 8;
const ORDER = [7, 6, 5, 4, 3, 2, 1, 0];

export function createGas(renderer, { small }) {
  const gl = renderer.getContext();
  const large = !small && renderer.capabilities.maxTextureSize >= 8192;
  const w = large ? 1024 : 512;
  const h = large ? 1638 : 819;
  const raw = gl.createTexture();
  renderer.state.activeTexture(gl.TEXTURE0);
  renderer.state.bindTexture(gl.TEXTURE_2D, raw);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w * STRIPS, h);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);

  // three.js is told that it has already uploaded this one
  const texture = new THREE.Texture();
  const known = renderer.properties.get(texture);
  known.__webglTexture = raw;
  known.__webglInit = true;
  heaven.hBand.value = texture;

  const here = heaven.hStrip.value.fill(0);
  let dead = false;
  const file = (i) => skyFile(`gas-${i}${large ? "" : "-s"}`);

  // turn: whom to ask for time, once somebody is watching
  async function strip(i, turn) {
    const bytes = turn && (await unpack(file(i), 4));
    if (bytes) {
      if (await fill(renderer, raw, bytes, { parts: 4, breathe: turn, over: () => dead, x: i * w })) here[i] = 1;
      return;
    }
    const t = await picture(file(i));
    if (turn) await turn();
    if (dead) return t.dispose();
    renderer.state.activeTexture(gl.TEXTURE0);
    renderer.state.bindTexture(gl.TEXTURE_2D, raw);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, t.flipY);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, i * w, 0, gl.RGBA, gl.UNSIGNED_BYTE, t.image);
    if (t.image.close) t.image.close();
    t.dispose();
    here[i] = 1;
  }

  return {
    // the first two are the whole of the first screen
    first: () => Promise.all(ORDER.slice(0, 3).map((i) => strip(i))),
    async rest(turn) {
      for (const i of ORDER.slice(3)) {
        if (dead) return;
        await strip(i, turn).catch(() => {});
      }
    },
    dispose() {
      dead = true;
      heaven.hBand.value = null;
      renderer.properties.remove(texture);
      gl.deleteTexture(raw);
    },
  };
}
