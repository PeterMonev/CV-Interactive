import { useEffect, useRef } from "react";
import { Github, ArrowUpRight, ChevronsDown } from "lucide-react";
import { magneticMove, magneticLeave } from "../../utils/motion.js";
import { useLang } from "../../i18n/index.jsx";
import { Fly } from "../ui/Fly.jsx";
import { Garage } from "../ui/Garage.jsx";
import { HeroTerminal } from "./HeroTerminal.jsx";

// The first line of the page, a word at a time, each one swinging up out of the
// dark. The accent keeps its running colour across the words it is made of.
function Title({ parts }) {
  let n = 0;
  return (
    <h1 className="h1">
      {parts.map(([text, tone]) =>
        text.split(" ").map((word) => {
          const i = n++;
          return (
            <span key={i}>
              <span className={`word ${tone}`} style={{ "--i": i }}>
                {word}
              </span>{" "}
            </span>
          );
        })
      )}
    </h1>
  );
}

// Says what to do, and is gone as soon as it has been done.
function Cue({ children }) {
  const ref = useRef(null);
  useEffect(() => {
    const read = () => {
      const left = 1 - window.scrollY / (window.innerHeight * 0.12);
      if (ref.current) ref.current.style.opacity = Math.min(1, Math.max(0, left)).toFixed(2);
    };
    read();
    window.addEventListener("scroll", read, { passive: true });
    return () => window.removeEventListener("scroll", read);
  }, []);
  return (
    <span ref={ref} className="scroll-cue">
      <ChevronsDown size={16} /> {children}
    </span>
  );
}

export function Hero({ scrollTo }) {
  const { t, lang } = useLang();

  return (
    <section id="home" className="zone">
      <Garage />
      <div data-track="home" className="section hero">
        <Fly through className="hero-copy">
          <p className="eyebrow">
            <span className="dot-live" /> {t("hero.eyebrow")}
          </p>
          <Title
            key={lang}
            parts={[
              [t("hero.titleLead"), ""],
              [t("hero.titleAccent"), "grad-text"],
              [t("hero.titleTail"), ""],
            ]}
          />
          <p className="hero-sub">{t("hero.sub")}</p>
          <div className="hero-actions">
            <button
              className="btn btn-primary"
              onClick={() => scrollTo("contact")}
              onMouseMove={magneticMove}
              onMouseLeave={magneticLeave}
            >
              {t("hero.cta")} <ArrowUpRight size={16} />
            </button>

            <a
              className="btn btn-ghost"
              href="https://github.com/PeterMonev"
              target="_blank"
              rel="noreferrer"
              onMouseMove={magneticMove}
              onMouseLeave={magneticLeave}
            >
              <Github size={16} /> {t("hero.github")}
            </a>
          </div>
        </Fly>
        <Cue>{t("hero.scroll")}</Cue>
      </div>

      <div data-track="terminal" className="act act-term" style={{ "--len": 1.7 }}>
        <div className="act-pin">
          <div className="act-in">
            <Fly side={1} className="term-dock">
              <p className="term-note">{t("hero.terminal")}</p>
              <HeroTerminal onHireMe={() => scrollTo("contact")} scrollTo={scrollTo} />
            </Fly>
          </div>
        </div>
      </div>
    </section>
  );
}
