import * as THREE from "three";

// A picture from the network, decoded before anybody asks for its pixels. Left
// to itself a browser decodes on the way to the graphics card, on the thread
// that is busy drawing the page.
//
// Safari reads the orientation option differently from one version to the next,
// and a project's screenshot standing on its head is worse than a slow one.
const safari = /^((?!chrome|android|crios|fxios).)*safari/i.test(navigator.userAgent);

export async function picture(url, colorSpace = THREE.NoColorSpace) {
  let t = null;
  if (!safari && typeof createImageBitmap === "function") {
    try {
      const file = await (await fetch(url)).blob();
      const pixels = await createImageBitmap(file, { imageOrientation: "flipY", premultiplyAlpha: "none", colorSpaceConversion: "none" });
      t = new THREE.Texture(pixels);
      t.flipY = false;
    } catch (err) {
      t = null;
    }
  }
  if (!t) {
    t = await new THREE.TextureLoader().loadAsync(url);
    if (t.image.decode) await t.image.decode().catch(() => {});
  }
  t.colorSpace = colorSpace;
  t.needsUpdate = true;
  return t;
}
