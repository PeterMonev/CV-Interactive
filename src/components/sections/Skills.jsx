import { useState } from "react";
import { Code2 } from "lucide-react";
import { Reveal } from "../ui/Reveal.jsx";
import { Deck, useAct } from "../ui/Act.jsx";
import { Fly } from "../ui/Fly.jsx";
import { ScrambleHeading } from "../ui/ScrambleHeading.jsx";
import { RADAR_DOMAINS, SKILLS } from "../../data/skills.js";
import { stop } from "../../stage/tracks.js";
import { useStill } from "../../stage/mode.js";
import { useLang } from "../../i18n/index.jsx";

// Same four accents the education cards use, in the same order, so the two
// list-shaped sections of the page look like they were designed together.
const SKILL_ACCENTS = ["#00e5ff", "#8b5cf6", "#ff3ec9", "#5eead4"];

const COUNT = RADAR_DOMAINS.length;
const stepAt = (p) => Math.min(COUNT - 1, Math.floor(p * COUNT));

function Chips() {
  const { t } = useLang();
  return (
    <div className="skills-grid">
      {SKILLS.map((group, i) => (
        <Fly lag={(i % 3) * 0.05} side={(i % 3) - 1} key={group.group}>
          <div
            className="skill-card"
            style={{ "--accent": SKILL_ACCENTS[i % SKILL_ACCENTS.length] }}
          >
            <div className="skill-card-top">
              <h3 className="skill-group">{t(`skills.groups.${group.group}`)}</h3>
              <span className="skill-count">{group.items.length}</span>
            </div>
            <div className="chip-row">
              {group.items.map((item) => (
                <span className="chip chip-mono" key={item}>
                  {item}
                </span>
              ))}
            </div>
          </div>
        </Fly>
      ))}
    </div>
  );
}

// Five worlds, one for each kind of thing I work with.
function Worlds() {
  const { t } = useLang();
  const { ref, step, go } = useAct("skills", stepAt);

  return (
    <div ref={ref} data-track="skills" className="act act-skills" style={{ "--len": 4.8 }}>
      <div className="act-pin">
        <div className="act-in">
          <Deck step={step} onReach={(i) => go(stop(i, COUNT))} className="act-deck">
            {RADAR_DOMAINS.map((d, i) => (
              <div key={d.category} style={{ "--accent": d.color }}>
                <p className="act-no">
                  <b>{i + 1}</b> / {COUNT}
                </p>
                <h3 className="act-title">{t(`skills.groups.${d.category}`)}</h3>
                <p className="act-text">{t(`skills.worlds.${d.category}`)}</p>
                <div className="chip-row">
                  {d.items.map((item) => (
                    <span className="chip chip-mono" key={item}>
                      {item}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </Deck>
          <div className="rail">
            {RADAR_DOMAINS.map((d, i) => (
              <button
                key={d.category}
                type="button"
                className={`rail-stop ${step === i ? "rail-on" : ""} ${step > i ? "rail-past" : ""}`}
                style={{ "--accent": d.color }}
                onClick={() => go(stop(i, COUNT))}
              >
                <span>{t(`skills.groups.${d.category}`)}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function Skills() {
  const still = useStill();
  const [view, setView] = useState("3d");
  const { t } = useLang();
  const flying = view === "3d" && !still;

  return (
    <section id="skills" className="zone">
      <div className="section title-card">
        <Fly through>
          <Reveal variant="wipe">
            <p className="section-eyebrow">
              <Code2 size={14} /> {t("skills.eyebrow")}
            </p>
            <ScrambleHeading text={t("skills.heading")} className="h2" />
          </Reveal>

          {!still && (
            <div className="filter-row">
              <button
                className={`filter-btn ${view === "3d" ? "filter-btn-active" : ""}`}
                onClick={() => setView("3d")}
              >
                {t("skills.galaxy")}
              </button>
              <button
                className={`filter-btn ${view === "chips" ? "filter-btn-active" : ""}`}
                onClick={() => setView("chips")}
              >
                {t("skills.chips")}
              </button>
            </div>
          )}
        </Fly>
      </div>

      {flying ? (
        <Worlds />
      ) : (
        <div data-track="skills" className="section">
          <Chips />
        </div>
      )}
    </section>
  );
}
