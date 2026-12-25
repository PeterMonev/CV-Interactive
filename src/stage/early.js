import { setStageReady } from "./copy.js";
import { isSmall, isStill } from "./mode.js";
import { firstPictures } from "./files.js";
import { expect } from "./pixels.js";

// The scene begins before the page does. While the text is still being put up,
// the pictures are being decoded and the graphics driver is building programs,
// and none of them has to wait for another.

// A box for the scene, and the engine that fills it. What is to be done when the
// scene is lost is known only to whoever puts the box on the page.
export function begin() {
  const box = document.createElement("div");
  box.className = "stage";
  box.setAttribute("aria-hidden", "true");
  const one = { box, api: null, lost: false, onLost: null, onBroken: null };
  one.made = import("./engine.js").then(({ createStage }) => {
    one.api = createStage(box, {
      onReady: setStageReady,
      onLost: () => {
        one.lost = true;
        if (one.onLost) one.onLost();
      },
      onBroken: () => one.onBroken && one.onBroken(),
    });
    return one.api;
  });
  one.made.catch(() => {});
  return one;
}

let first = null;
if (!isStill()) {
  firstPictures(isSmall()).forEach(expect);
  first = begin();
}

// The first one is given away once; after that there are only new ones.
export function takeFirst() {
  const one = first;
  first = null;
  return one;
}
