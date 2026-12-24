import { useEffect, useRef } from "react";
import { useReveal } from "../../hooks/useReveal.js";
import { prefersReducedMotion } from "../../utils/motion.js";
import { SCRAMBLE_CHARS } from "../../data/misc.js";

const STEPS = 16;
const any = () => SCRAMBLE_CHARS[Math.floor(Math.random() * SCRAMBLE_CHARS.length)];

// A heading that is worked out letter by letter.
//
// The real words never leave the page: they are made transparent for half a
// second and the guesses are drawn over them. Put in their place, the guesses
// are wider or narrower than the words, the heading breaks into another number
// of lines, and everything under it jumps up and down while somebody is trying
// to read it.
export function ScrambleHeading({ text, className = "" }) {
  const [ref, visible] = useReveal(0.4);
  // Remembers which text was worked out, not merely that one was: with the
  // other language there is another heading to do.
  const done = useRef(null);

  useEffect(() => {
    if (!visible || done.current === text) return undefined;
    done.current = text;
    if (prefersReducedMotion()) return undefined;
    const words = [...ref.current.querySelectorAll(".sw")];
    const all = words.reduce((n, w) => n + w.textContent.length, 0);
    let step = 0;
    const clear = () => words.forEach((w) => w.removeAttribute("data-live"));
    const draw = () => {
      let known = Math.floor((step / STEPS) * all);
      words.forEach((w) => {
        const real = w.textContent;
        const sure = Math.max(0, Math.min(real.length, known));
        known -= real.length;
        w.dataset.live = real.slice(0, sure) + Array.from({ length: real.length - sure }, any).join("");
      });
    };
    draw();
    const id = setInterval(() => {
      if (++step < STEPS) return draw();
      clearInterval(id);
      return clear();
    }, 32);
    return () => {
      clearInterval(id);
      clear();
    };
  }, [visible, text, ref]);

  return (
    <h2 ref={ref} className={className}>
      {text.split(" ").map((word, i) => (
        // the key takes the word along, or a new language would inherit guesses
        <span key={`${i}${word}`}>
          <span className="sw">{word}</span>{" "}
        </span>
      ))}
    </h2>
  );
}
