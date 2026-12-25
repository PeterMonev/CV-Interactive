import { Children, cloneElement, useCallback, useEffect, useRef, useState } from "react";
import { HOLD, TRACKS } from "../../stage/tracks.js";
import { onStageTick, stageAlive } from "../../stage/copy.js";
import { getStageApi } from "../../stage/copy.js";
import { travel } from "../../utils/glide.js";

const clamp = (x) => Math.min(1, Math.max(0, x));

// A passage of the page that stays put while the scroll drives the scene.
//
// stepAt turns the position inside it, 0 to 1, into the number of the panel
// that belongs on the screen. The position comes from the scene's own clock, so
// the words change on the frame the picture does; until there is a scene it is
// read off the scroll bar instead, and nothing on the page can tell.
export function useAct(name, stepAt) {
  const ref = useRef(null);
  const [step, setStep] = useState(() => stepAt(0));
  const stepRef = useRef(stepAt);
  stepRef.current = stepAt;

  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const index = TRACKS.indexOf(name);
    const put = (p, stage) => setStep(stepRef.current(clamp(p), stage));
    let raf = 0;
    const read = () => {
      raf = 0;
      if (stageAlive()) return;
      const r = el.getBoundingClientRect();
      put(-r.top / Math.max(1, r.height - window.innerHeight), null);
    };
    const later = () => {
      if (!raf) raf = requestAnimationFrame(read);
    };
    const off = onStageTick((t, stage) => {
      const p = (t - index) / HOLD;
      if (p > -0.5 && p < 1.5) put(p, stage);
    });
    read();
    window.addEventListener("scroll", later, { passive: true });
    window.addEventListener("resize", later);
    return () => {
      off();
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", later);
      window.removeEventListener("resize", later);
    };
  }, [name]);

  // take the reader to a position inside the act
  const go = useCallback((p) => {
    const el = ref.current;
    if (!el) return;
    const api = getStageApi();
    if (api) return travel(api.timeline.scrollAt(TRACKS.indexOf(name) + p * HOLD));
    const r = el.getBoundingClientRect();
    return travel(window.scrollY + r.top + p * Math.max(0, r.height - window.innerHeight));
  }, [name]);

  return { ref, step, go };
}

// Panels stacked in one place. All of them are in the page all the time, which
// is what search, screen readers and Ctrl+F need; only their pose changes.
export function Deck({ step, onReach, as: Tag = "div", className = "", children }) {
  return (
    <Tag className={`deck ${className}`}>
      {Children.toArray(children).map((child, i) =>
        cloneElement(child, {
          "data-at": i === step ? "on" : i < step ? "past" : "next",
          // Tabbing to a link in a panel that is not up yet brings it up. The
          // browser scrolls to the link by itself first, and past it.
          onFocusCapture: (e) => {
            if (onReach && (i !== step || e.target.matches(":focus-visible"))) requestAnimationFrame(() => onReach(i));
          },
        })
      )}
    </Tag>
  );
}

// Holds its content in the middle of the screen for as long as its parent lasts.
// Something taller than the screen scrolls through first and is held by its last
// lines instead, so no layout can put text out of reach.
export function Hold({ className = "", children }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return undefined;
    const seen = new ResizeObserver(() => el.style.setProperty("--h", `${el.offsetHeight}px`));
    seen.observe(el);
    return () => seen.disconnect();
  }, []);
  return (
    <div ref={ref} className={`hold ${className}`}>
      {children}
    </div>
  );
}
