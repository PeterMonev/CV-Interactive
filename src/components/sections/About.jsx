import { handleCardMove, handleCardLeave } from "../../utils/motion.js";
import { Reveal } from "../ui/Reveal.jsx";
import { CountUp } from "../ui/CountUp.jsx";
import { Fly } from "../ui/Fly.jsx";
import { ScrambleHeading } from "../ui/ScrambleHeading.jsx";
import { Layers } from "./Layers.jsx";
import { PHOTO_SRC } from "../../data/photo.js";
import { COUNTS } from "../../data/counts.js";
import { useLang } from "../../i18n/index.jsx";

// Same four accents as experience, education and skills, same order.
const STAT_ACCENTS = ["#00e5ff", "#8b5cf6", "#ff3ec9", "#5eead4"];

export function About() {
  const { t } = useLang();

  return (
    <section id="about" className="zone">
      <div data-track="about" className="section about">
        <div className="about-grid">
          <Fly side={-1}>
            <div
              className="photo-frame"
              onMouseMove={handleCardMove}
              onMouseLeave={handleCardLeave}
            >
              <img src={PHOTO_SRC} alt="Peter Monev" className="photo-img" />
              <span className="photo-badge">
                <span className="dot-live" /> {t("about.available")}
              </span>
            </div>
          </Fly>

          <div>
            <Reveal variant="wipe">
              <p className="section-eyebrow">{t("about.eyebrow")}</p>
              <ScrambleHeading text={t("about.heading")} className="h2" />
            </Reveal>
            <Fly lag={0.03}>
              <p className="lead">{t("about.lead")}</p>
            </Fly>

            <div className="stats">
              {[
                { to: COUNTS.projects, label: t("about.stats.projects") },
                { to: COUNTS.languages, label: t("about.stats.languages") },
                { to: COUNTS.databases, label: t("about.stats.databases") },
                { to: COUNTS.certificates, label: t("about.stats.certificates") },
              ].map((s, i) => (
                <Fly lag={i * 0.05} side={i < 2 ? -1 : 1} key={s.label}>
                  <div
                    className="stat"
                    style={{ "--accent": STAT_ACCENTS[i % STAT_ACCENTS.length] }}
                  >
                    <span className="stat-num">
                      <CountUp to={s.to} />+
                    </span>
                    <span className="stat-label">{s.label}</span>
                  </div>
                </Fly>
              ))}
            </div>
          </div>
        </div>
      </div>

      <Layers />
    </section>
  );
}
