import { Layers, ArrowUpRight } from "lucide-react";
import { magneticMove, magneticLeave } from "../../utils/motion.js";
import { Reveal } from "../ui/Reveal.jsx";
import { Deck, useAct } from "../ui/Act.jsx";
import { Fly } from "../ui/Fly.jsx";
import { ScrambleHeading } from "../ui/ScrambleHeading.jsx";
import { PROJECTS } from "../../data/projects.js";
import { stop } from "../../stage/tracks.js";
import { useStill } from "../../stage/mode.js";
import { useLang, useTx } from "../../i18n/index.jsx";

const COUNT = PROJECTS.length;
const ACCENTS = ["#ff3ec9", "#00e5ff", "#8b5cf6", "#5eead4", "#ff3ec9"];
// The words leave together with the picture they are about, so that nothing
// flies across them: half a step is the moment between two projects.
const stepAt = (p) => {
  const k = Math.min(COUNT - 1, Math.floor(p * COUNT));
  return p * COUNT - k > 0.7 ? k + 0.5 : k;
};

// The projects again, this time at the size of a building. Each screen puts
// itself together out of the dark and is flown through on the way to the next.
export function Hologram() {
  const { t } = useLang();
  const tx = useTx();
  const still = useStill();
  const { ref, step, go } = useAct("hologram", stepAt);

  return (
    <section id="hologram" className="zone">
      <div className="section title-card">
        <Fly through>
          <Reveal variant="wipe">
            <p className="section-eyebrow">
              <Layers size={14} /> {t("hologram.eyebrow")}
            </p>
            <ScrambleHeading text={t("hologram.heading")} className="h2" />
            <p className="lead">{t("hologram.lead")}</p>
          </Reveal>
        </Fly>
      </div>

      <div ref={ref} data-track="hologram" className="act act-beam" style={{ "--len": 5 }}>
        <div className="act-pin">
          <div className="act-in">
            <Deck step={step} onReach={(i) => go(stop(i, COUNT))} className="act-deck">
              {PROJECTS.map((p, i) => (
                <div key={p.name} style={{ "--accent": ACCENTS[i % ACCENTS.length] }}>
                  <p className="act-no">
                    <b>{i + 1}</b> / {COUNT} · {tx(p.tag)}
                  </p>
                  <h3 className="act-title act-title-sm">{p.name}</h3>
                  {still && <img className="act-shot" src={p.images[0]} alt="" loading="lazy" />}
                  <p className="act-text">{tx(p.description)}</p>
                  <div className="chip-row">
                    {p.stack.map((item) => (
                      <span className="chip chip-mono" key={item}>
                        {item}
                      </span>
                    ))}
                  </div>
                  <a
                    className="btn btn-primary"
                    aria-label={`${p.name}, ${t("projects.viewLive")}`}
                    href={p.live}
                    target="_blank"
                    rel="noreferrer"
                    onMouseMove={magneticMove}
                    onMouseLeave={magneticLeave}
                  >
                    {t("projects.viewLive")} <ArrowUpRight size={16} />
                  </a>
                </div>
              ))}
            </Deck>
            <div className="rail">
              {PROJECTS.map((p, i) => (
                <button
                  key={p.name}
                  type="button"
                  className={`rail-stop ${Math.floor(step) === i ? "rail-on" : ""} ${step >= i + 1 ? "rail-past" : ""}`}
                  style={{ "--accent": ACCENTS[i % ACCENTS.length] }}
                  onClick={() => go(stop(i, COUNT))}
                >
                  <span>{p.name}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
