import { useEffect, useRef, useState } from "react";
import { Rotate3d } from "lucide-react";
import { PAINT_TINS, choosePaint, onPaint, savedPaint } from "../../data/paints.js";
import { getStageApi, onStageReady } from "../../stage/copy.js";
import { useLang, useTx } from "../../i18n/index.jsx";

const ship = () => getStageApi()?.ship;

// The ship on the first screen is not a picture. Take hold of it and it turns;
// five tins of paint stand next to it.
export function Garage() {
  const { t } = useLang();
  const tx = useTx();
  const [paint, setPaint] = useState(savedPaint);
  const [held, setHeld] = useState(false);
  const [known, setKnown] = useState(false);
  const last = useRef(null);
  const root = useRef(null);

  useEffect(() => onPaint(setPaint), []);

  // Nobody expects a background to be something you can take hold of.
  useEffect(() => {
    let id = 0;
    const off = onStageReady((k) => {
      if (k < 1 || id) return;
      id = setTimeout(() => {
        if (window.scrollY < 40 && ship()) ship().hint();
      }, 6500);
    });
    return () => {
      off();
      clearTimeout(id);
    };
  }, []);

  // It belongs to the first screen, and goes when that does.
  useEffect(() => {
    const read = () => {
      const left = 1 - window.scrollY / (window.innerHeight * 0.22);
      const el = root.current;
      if (!el) return;
      el.style.opacity = Math.min(1, Math.max(0, left)).toFixed(2);
      el.classList.toggle("is-gone", left <= 0);
    };
    read();
    window.addEventListener("scroll", read, { passive: true });
    return () => window.removeEventListener("scroll", read);
  }, []);

  const down = (e) => {
    if (e.button > 0 || !ship()) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    if (e.pointerType === "mouse") e.preventDefault();
    last.current = [e.clientX, e.clientY];
    ship().grab();
    setHeld(true);
  };
  const move = (e) => {
    if (!last.current || !ship()) return;
    const h = window.innerHeight;
    ship().drag((e.clientX - last.current[0]) / h, e.pointerType === "touch" ? 0 : (e.clientY - last.current[1]) / h);
    last.current = [e.clientX, e.clientY];
    setKnown(true);
  };
  const up = () => {
    if (!last.current) return;
    last.current = null;
    if (ship()) ship().release();
    setHeld(false);
  };
  const key = (e) => {
    const way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!way || !ship()) return;
    e.preventDefault();
    ship().grab();
    ship().drag(way[0] * 0.16, way[1] * 0.12);
    setTimeout(() => ship() && ship().release(), 260);
    setKnown(true);
  };

  return (
    <div className="garage" ref={root}>
      <div
        className={`garage-grip${held ? " is-held" : ""}`}
        role="application"
        aria-label={t("hero.shipAlt")}
        tabIndex={0}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onLostPointerCapture={up}
        onKeyDown={key}
      />
      <div className="garage-bar">
        <span className={`garage-note${known ? " is-known" : ""}`}>
          <Rotate3d size={16} /> {t("hero.turn")}
        </span>
        <div className="garage-tins" role="radiogroup" aria-label={t("hero.paint")}>
          {PAINT_TINS.map(({ id, name, tin }) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={paint === id}
              aria-label={tx(name)}
              title={tx(name)}
              className="tin"
              style={{ "--a": tin[0], "--b": tin[1], "--c": tin[2] }}
              onClick={() => {
                choosePaint(id);
                if (ship()) ship().paint(id);
              }}
            >
              <span />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
