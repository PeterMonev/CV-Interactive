import { Briefcase, Building2 } from "lucide-react";
import { Reveal } from "../ui/Reveal.jsx";
import { Hold } from "../ui/Act.jsx";
import { Fly } from "../ui/Fly.jsx";
import { ScrambleHeading } from "../ui/ScrambleHeading.jsx";
import { EXPERIENCE } from "../../data/experience.js";
import { useLang, useTx } from "../../i18n/index.jsx";

// The same four accents education and skills use, in the same order.
const EXP_ACCENTS = ["#00e5ff", "#8b5cf6", "#ff3ec9", "#5eead4"];

// One job, one gate. The card waits beside the ship while the gate comes up,
// and is gone by the time the ship goes through it.
export function Experience() {
  const { t } = useLang();
  const tx = useTx();

  return (
    <section id="experience" className="zone">
      {EXPERIENCE.map((job, i) => (
        <div key={i} data-track={`job${i}`} className="section job">
          <Hold className="side">
            {i === 0 && (
              <Reveal variant="wipe">
                <p className="section-eyebrow">
                  <Briefcase size={14} /> {t("experience.eyebrow")}
                </p>
                <ScrambleHeading text={t("experience.heading")} className="h2" />
              </Reveal>
            )}
            <Fly side={-1}>
              <div
                className="timeline-card"
                style={{ "--accent": EXP_ACCENTS[i % EXP_ACCENTS.length] }}
              >
                <div className="timeline-head">
                  <div>
                    <h3 className="timeline-role">{tx(job.role)}</h3>
                    <p className="timeline-company">
                      <Building2 size={13} /> {[job.company, job.location].filter(Boolean).map(tx).join(" · ")}
                    </p>
                  </div>
                  <span className="timeline-period">{tx(job.period)}</span>
                </div>
                <ul className="timeline-bullets">
                  {job.bullets.map((b, bi) => (
                    <li key={bi}>{tx(b)}</li>
                  ))}
                </ul>
              </div>
            </Fly>
          </Hold>
        </div>
      ))}
    </section>
  );
}
