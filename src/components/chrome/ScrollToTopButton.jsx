import { useState, useEffect, useRef } from "react";
import { prefersReducedMotion, magneticMove, magneticLeave } from "../../utils/motion.js";
import { travel } from "../../utils/glide.js";
import { torus, wire } from "../../utils/wire.js";

const SHAPE = torus(0.78, 0.32, 6, 12);
const CYAN = [0, 229, 255];

function Ring({ visible }) {
  const ref = useRef(null);
  const shown = useRef(visible);
  shown.current = visible;

  useEffect(() => {
    const reduced = prefersReducedMotion();
    const draw = wire(ref.current, 42, SHAPE);
    let raf = 0;
    let y = 0;
    function animate() {
      raf = requestAnimationFrame(animate);
      // nobody can see it, so nobody pays for it
      if (!shown.current) return;
      if (!reduced) y += 0.006;
      draw({ x: reduced ? 0 : Math.sin(performance.now() * 0.0004) * 0.1, y, rgb: CYAN, alpha: 0.95 });
    }
    animate();
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <div className="scroll-top-3d" aria-hidden="true">
      <canvas ref={ref} />
    </div>
  );
}

export function ScrollToTopButton() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    // Watching the hero section's visibility (rather than doing manual
    // window.scrollY math) works regardless of which element actually
    // scrolls — window/document, or an inner wrapper some sandboxes use —
    // since IntersectionObserver tracks visibility against the real
    // viewport either way.
    const hero = document.getElementById("home");
    if (!hero) {
      setVisible(true);
      return undefined;
    }
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => setVisible(!entry.isIntersecting));
      },
      { threshold: 0, rootMargin: "-80% 0px 0px 0px" }
    );
    io.observe(hero);
    return () => io.disconnect();
  }, []);

  function handleClick() {
    travel(0);
  }

  return (
    <button
      type="button"
      className={`scroll-top-btn ${visible ? "scroll-top-visible" : ""}`}
      onClick={handleClick}
      aria-label="Scroll back to top"
      tabIndex={visible ? 0 : -1}
      onMouseMove={magneticMove}
      onMouseLeave={magneticLeave}
    >
      <Ring visible={visible} />
    </button>
  );
}
