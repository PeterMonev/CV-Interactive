import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The first screen is asked for by scripts that have to arrive before they can
// ask. This writes the same requests into the page, so that everything sets out
// at once: the scripts first, what is drawn with them right behind, and the ship
// after that, which flies in once the rest is there.
//
// The list of pictures is the one in src/stage/files.js.
const MOVES = "(prefers-reduced-motion: no-preference)";
const PHONE = `${MOVES} and (pointer: coarse), ${MOVES} and (max-width: 759px)`;
const DESK = `${MOVES} and (min-width: 760px) and (pointer: fine), ${MOVES} and (min-width: 760px) and (pointer: none)`;
const PICTURES = [
  ...["gas", "gas-veil", "home-cloud-s", "home-lamps-s", "home-land-s"].map((n) => [n, MOVES]),
  ...["gas-7", "gas-6", "gas-5"].flatMap((n) => [[n, DESK], [`${n}-s`, PHONE]]),
];
const SHIP = ["ship.glb", "marks.webp"];

const together = () => ({
  name: "together",
  transformIndexHtml: {
    order: "post",
    handler(html, { bundle }) {
      if (!bundle) return html; // nothing is far away while it is being written
      const files = Object.values(bundle);
      const asset = (name) => {
        const one = files.find((f) => f.type === "asset" && f.names.includes(name));
        if (!one) throw new Error(`${name} is not in the build`);
        return `/${one.fileName}`;
      };
      const engine = files.find((f) => f.type === "chunk" && /stage\/engine\.js$/.test(f.facadeModuleId || ""));
      const scripts = [engine.fileName, ...engine.imports].map((f) => `/${f}`).filter((f) => !html.includes(f));
      const tags = [
        ...scripts.map((f) => `<link rel="modulepreload" crossorigin href="${f}" media="${MOVES}">`),
        ...PICTURES.map(([n, who]) => `<link rel="preload" as="fetch" crossorigin href="${asset(`${n}.webp`)}" media="${who}">`),
        ...SHIP.map((n) => `<link rel="preload" as="fetch" crossorigin href="${asset(n)}" media="${MOVES}" fetchpriority="low">`),
      ];
      // The stylesheet goes under the opening screen, which has rules of its own
      // and does not have to wait for it.
      let sheet = "";
      return html
        .replace(/\s*<link rel="stylesheet"[^>]*>/, (tag) => ((sheet = tag.trim()), ""))
        .replace("</head>", `  ${tags.join("\n    ")}\n  </head>`)
        .replace('<div id="root">', () => `${sheet}\n    <div id="root">`);
    },
  },
});

// If you deploy this to GitHub Pages as a PROJECT page (e.g.
// https://username.github.io/repo-name/), uncomment the line below and set
// it to "/repo-name/". Not needed for Vercel, Netlify, or a custom domain.
// base: "/repo-name/",

export default defineConfig({
  plugins: [react(), together()],
  build: {
    rollupOptions: {
      output: {
        // three.js is roughly half the shipped JavaScript and changes only
        // when the dependency is upgraded — keeping it in its own chunk means
        // an edit to the CV content invalidates a few KB of app code instead
        // of forcing every returning visitor to re-download the whole engine.
        manualChunks: {
          three: ["three"],
          react: ["react", "react-dom"],
          gsap: ["gsap", "gsap/ScrollTrigger"],
        },
      },
    },
  },
});
