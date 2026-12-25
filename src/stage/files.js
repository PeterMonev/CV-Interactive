// Where the models and the pictures are. The build names every file after what
// is in it, so a browser that has one never has to ask about it again.
const pictures = import.meta.glob("../assets/sky/*.webp", { query: "?url", import: "default", eager: true });
const models = import.meta.glob("../assets/models/*", { query: "?url", import: "default", eager: true });

export const skyFile = (name) => pictures[`../assets/sky/${name}.webp`];
export const modelFile = (name) => models[`../assets/models/${name}`];

// The planet under the first screen, in three layers.
export const HOME = ["cloud", "lamps", "land"];

// What has to be there before the opening screen can go. vite.config.js puts the
// same files at the top of the page.
export const firstPictures = (small) =>
  ["gas", "gas-veil", ...HOME.map((n) => `home-${n}-s`), ...[7, 6, 5].map((i) => `gas-${i}${small ? "-s" : ""}`)].map(skyFile);
