// A picture from the network, decoded before anybody asks for its pixels. Left
// to itself a browser decodes on the way to the graphics card, on the thread
// that is busy drawing the page.
//
// Safari reads the orientation option differently from one version to the next,
// and a project's screenshot standing on its head is worse than a slow one.
const safari = /^((?!chrome|android|crios|fxios).)*safari/i.test(navigator.userAgent);

async function decoded(url) {
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`${url} ${answer.status}`);
  const file = await answer.blob();
  if (!safari && typeof createImageBitmap === "function") {
    try {
      return await createImageBitmap(file, { imageOrientation: "flipY", premultiplyAlpha: "none", colorSpaceConversion: "none" });
    } catch (err) {
      /* the long way round, then */
    }
  }
  const image = new Image();
  const address = URL.createObjectURL(file);
  image.src = address;
  try {
    await image.decode();
  } finally {
    URL.revokeObjectURL(address);
  }
  return image;
}

const coming = new Map();

// Somebody will want this one soon.
export function expect(url) {
  if (coming.has(url)) return;
  const one = decoded(url);
  one.catch(() => {}); // whoever comes for it hears about it
  coming.set(url, one);
}

export function pixels(url) {
  expect(url);
  const one = coming.get(url);
  coming.delete(url);
  return one;
}
