import { useEffect, useRef } from "react";
import { prefersReducedMotion } from "../../utils/motion.js";
import { currentAccent } from "../../utils/cursorAccent.js";
import { octahedron, wire } from "../../utils/wire.js";

const SHAPE = octahedron(0.85);

export function Cursor3D() {
  const wrapRef = useRef(null);
  const canvasRef = useRef(null);

  useEffect(() => {
    if (prefersReducedMotion()) return undefined;

    // a touch device has no cursor to replace
    const finePointer =
      !window.matchMedia ||
      window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    if (!finePointer) return undefined;

    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return undefined;

    const size = 46;
    const draw = wire(canvas, size, SHAPE);

    // The native cursor is hidden only by this class, and only from here: where
    // there is no shape to take its place, it stays.
    document.body.classList.add("cursor3d-active");

    // Replacing the native cursor threw away the two things it was actually
    // telling people: this can be clicked, and this can be typed into. A
    // shape that spins identically over a heading, a button and a text field
    // is decoration standing where a signal used to be.
    //
    // Over anything clickable the octahedron opens and brightens. Over a text
    // field it gets out of the way entirely and the real caret comes back —
    // you cannot aim at a word with a spinning solid.
    const CLICKABLE = 'a[href],button,[role="button"],summary,label[for],select,[tabindex="0"]';
    const TYPEABLE = 'input:not([type="button"]):not([type="submit"]),textarea,[contenteditable="true"]';
    // The ship on the first screen turns when you hold and drag it. Two small
    // words next to the paint say so, and the cursor says it better — by doing
    // the thing itself. Over the ship it stops tumbling and turns steadily about
    // the upright axis, which is the exact motion a drag produces.
    const SPINNABLE = ".garage-grip";

    const IDLE_SPIN_X = 0.018;
    const IDLE_SPIN_Y = 0.024;

    let pressed = false;
    let overText = false;
    let targetScale = 1;
    let targetOpacity = 0.9;
    let scale = 1;
    let opacity = 0.9;
    let x = 0;
    let y = 0;
    let spinX = IDLE_SPIN_X;
    let spinY = IDLE_SPIN_Y;
    let targetSpinX = IDLE_SPIN_X;
    let targetSpinY = IDLE_SPIN_Y;

    function handleMove(e) {
      wrap.style.transform = `translate(${e.clientX - size / 2}px, ${e.clientY - size / 2}px)`;

      const el = e.target instanceof Element ? e.target : null;
      overText = !!(el && el.closest(TYPEABLE));
      // the ship can be reached with the keyboard too, which makes it look
      // clickable to the list above; it is there to be turned
      const spinnable = !overText && !!(el && el.closest(SPINNABLE));
      const clickable = !overText && !spinnable && !!(el && el.closest(CLICKABLE));

      wrap.style.opacity = overText ? "0" : "1";
      targetScale = (clickable ? 1.55 : spinnable ? 1.3 : 1) * (pressed ? 0.75 : 1);
      targetOpacity = clickable || spinnable ? 1 : 0.9;
      targetSpinX = spinnable ? 0.002 : IDLE_SPIN_X;
      targetSpinY = spinnable ? 0.075 : IDLE_SPIN_Y;
    }
    function handleDown() {
      pressed = true;
      targetScale *= 0.75;
    }
    function handleUp() {
      pressed = false;
      targetScale /= 0.75;
    }
    window.addEventListener("mousemove", handleMove);
    window.addEventListener("mousedown", handleDown);
    window.addEventListener("mouseup", handleUp);

    let raf = null;
    function animate() {
      spinX += (targetSpinX - spinX) * 0.1;
      spinY += (targetSpinY - spinY) * 0.1;
      x += spinX;
      y += spinY;
      // eased rather than set: the shape should arrive at the new size, not
      // jump to it, or crossing a row of links reads as a flicker
      scale += (targetScale - scale) * 0.2;
      opacity += (targetOpacity - opacity) * 0.2;
      draw({ x, y, scale, rgb: currentAccent(), alpha: opacity });
      raf = requestAnimationFrame(animate);
    }
    animate();

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("mousemove", handleMove);
      window.removeEventListener("mousedown", handleDown);
      window.removeEventListener("mouseup", handleUp);
      document.body.classList.remove("cursor3d-active");
    };
  }, []);

  return (
    <div ref={wrapRef} className="cursor-3d-wrap" aria-hidden="true">
      <canvas ref={canvasRef} />
    </div>
  );
}
