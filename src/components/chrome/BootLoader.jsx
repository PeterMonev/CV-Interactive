import { useEffect, useRef, useState } from "react";
import { onStageReady } from "../../stage/copy.js";
import { useStill } from "../../stage/mode.js";

const SHORTEST = 1100;
// However slow the machine or the connection, nobody waits longer than this to
// read a CV. The scene comes in behind the words when it can.
const LONGEST = 12000;

// The world is put together while this is up, and the number is how much of it
// there is. When it is done the screen comes apart along the line and the ship
// is on its way in behind it.
export function BootLoader({ onOpen, onGone }) {
  const still = useStill();
  const [open, setOpen] = useState(false);
  const line = useRef(null);
  const number = useRef(null);
  const calls = useRef({});
  calls.current = { onOpen, onGone };

  useEffect(() => {
    const from = performance.now();
    let ready = 0;
    let shown = 0;
    let raf = 0;
    let after = 0;
    let finished = false;

    const finish = () => {
      if (finished) return;
      finished = true;
      if (line.current) line.current.style.cssText = "transform:scaleX(1)";
      if (number.current) number.current.textContent = "100";
      setOpen(true);
      calls.current.onOpen();
      after = setTimeout(() => calls.current.onGone(), 1300);
    };

    const tick = (now) => {
      const age = now - from;
      const goal = still ? Math.min(1, age / 900) : ready;
      // it never stands still for long, and never claims to be done before it is
      const crawl = Math.min(0.9, 0.12 * (1 - Math.exp(-age / 900)) + age / 60000);
      shown += (Math.max(goal, crawl) - shown) * 0.09;
      if (goal >= 1 && shown > 0.985 && age > SHORTEST) return finish();
      if (line.current) line.current.style.cssText = `opacity:${Math.min(1, shown * 30).toFixed(2)};transform:scaleX(${shown.toFixed(4)})`;
      if (number.current) number.current.textContent = String(Math.floor(shown * 100)).padStart(3, "0");
      raf = requestAnimationFrame(tick);
      return undefined;
    };
    raf = requestAnimationFrame(tick);
    const off = onStageReady((k) => (ready = k));
    // A tab opened in the background gets no frames at all, and the page cannot
    // be scrolled until this is gone.
    const failsafe = setTimeout(finish, LONGEST);

    return () => {
      off();
      cancelAnimationFrame(raf);
      clearTimeout(failsafe);
      clearTimeout(after);
    };
  }, [still]);

  return (
    <div className={`boot ${open ? "boot-open" : ""}`} role="status" aria-label="Loading">
      <div className="boot-half boot-top" />
      <div className="boot-half boot-low" />
      <div className="boot-line">
        <i ref={line} />
      </div>
      <p className="boot-name">Peter Monev</p>
      <p className="boot-row">
        <span>booting peter-monev.dev</span>
        <b ref={number}>000</b>
      </p>
    </div>
  );
}
