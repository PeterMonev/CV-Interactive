import { useEffect, useRef } from "react";
import { onStageReady } from "../../stage/copy.js";
import { useStill } from "../../stage/mode.js";
import { curtainUp } from "../../utils/calm.js";

// The opening screen itself is in index.html: it is up before any script is, and
// its line grows without one. This is who takes it away: the screen comes apart
// along the line as soon as there is a sky and a planet behind it.

// anything shorter is not a screen, it is a blink
const SHORTEST = 400;
// However slow the machine or the connection, nobody waits longer than this to
// read a CV. The scene comes in behind the words when it can.
const LONGEST = 3500;

export function BootLoader({ onOpen }) {
  const still = useStill();
  const call = useRef(null);
  call.current = onOpen;

  useEffect(() => {
    const screen = document.getElementById("boot");
    let timer = 0;
    let going = false;

    const open = () => {
      if (screen) screen.classList.add("boot-open");
      call.current();
      curtainUp();
      timer = setTimeout(() => screen && screen.remove(), 1200);
    };
    const finish = () => {
      if (going) return;
      going = true;
      if (!screen || document.hidden) return void open();
      const line = screen.querySelector(".boot-line i");
      line.style.transform = getComputedStyle(line).transform;
      line.style.animation = "none";
      line.getBoundingClientRect(); // from where it is now
      line.style.transition = "transform 0.2s cubic-bezier(0.3, 0.6, 0.3, 1)";
      line.style.transform = "scaleX(1)";
      timer = setTimeout(open, 170);
    };

    const here = performance.now();
    const ready = () => {
      if (going) return;
      const seen = performance.getEntriesByName("first-contentful-paint")[0];
      timer = setTimeout(finish, Math.max(0, SHORTEST - (performance.now() - (seen ? seen.startTime : here))));
    };
    const off = onStageReady(ready);
    if (still) ready();
    // A tab opened in the background may get no scene at all until it is looked at.
    const enough = setTimeout(finish, Math.max(0, LONGEST - performance.now()));

    return () => {
      off();
      clearTimeout(enough);
      clearTimeout(timer);
    };
  }, [still]);

  return null;
}
