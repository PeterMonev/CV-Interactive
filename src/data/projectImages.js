// Screenshots live in src/assets as real files rather than inline base64.
// Base64 costs a third more bytes, cannot be gzipped any further (the pictures
// are already compressed) and forced all of them into the main JS bundle, which
// had to finish downloading before anything rendered. As files, Vite hashes
// them, the browser caches and decodes them in parallel, and they never block
// first paint.
//
// All of them are 16:9, the shape of the frame they hang in.
import musicShop from "../assets/project-music-shop.webp";
import musicCatalog from "../assets/project-music-catalog.webp";
import musicLogin from "../assets/project-music-login.webp";
import boutique from "../assets/project-boutique.webp";
import boutiqueWatches from "../assets/project-boutique-watches.webp";
import boutiqueBags from "../assets/project-boutique-bags.webp";
import calculator from "../assets/project-calculator.webp";
import rehearsalhub from "../assets/project-rehearsalhub.webp";
import rehearsalSongs from "../assets/project-rehearsal-songs.jpg";
import rehearsalBand from "../assets/project-rehearsal-band.jpg";
import cvHero from "../assets/project-cv-hero.webp";
import cvGalaxy from "../assets/project-cv-galaxy.webp";
import cvCertificates from "../assets/project-cv-certificates.webp";

export const PROJECT_IMAGES = {
  rehearsalhub: [rehearsalhub, rehearsalSongs, rehearsalBand],
  cv: [cvHero, cvGalaxy, cvCertificates],
  music: [musicShop, musicCatalog, musicLogin],
  boutique: [boutique, boutiqueWatches, boutiqueBags],
  calculator: [calculator],
};
