import "./stage/early.js";
import ReactDOM from "react-dom/client";
import App from "./App.jsx";

// Everything on this page that is laid out in the wrong typeface is laid out
// again when the right one comes, and there is a lot of it. They were asked for
// with the page itself, so this is a wait of nothing or next to nothing.
const FACES = ["600 1em 'Space Grotesk'", "500 1em Manrope", "500 1em 'JetBrains Mono'"];
const faces = document.fonts ? Promise.allSettled(FACES.map((f) => document.fonts.load(f))) : null;

Promise.race([faces, new Promise((done) => setTimeout(done, 250))]).then(() => {
  ReactDOM.createRoot(document.getElementById("root")).render(<App />);
});
