import * as THREE from "three";
import { pixels } from "./pixels.js";

// The same as a texture. Once it is on the graphics card the page lets go of its
// own copy: sixteen megabytes for a picture two thousand pixels wide.
export async function picture(url, colorSpace = THREE.NoColorSpace) {
  const image = await pixels(url);
  const t = new THREE.Texture(image);
  t.flipY = !image.close; // an <img> is the other way up
  t.colorSpace = colorSpace;
  t.needsUpdate = true;
  if (image.close) t.onUpdate = () => image.close();
  return t;
}
