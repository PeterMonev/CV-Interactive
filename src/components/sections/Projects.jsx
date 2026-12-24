import { useState } from "react";
import { Database } from "lucide-react";
import { Reveal } from "../ui/Reveal.jsx";
import { Fly } from "../ui/Fly.jsx";
import { ScrambleHeading } from "../ui/ScrambleHeading.jsx";
import { ProjectFlipCard } from "./ProjectFlipCard.jsx";
import { CaseStudy } from "./CaseStudy.jsx";
import { CASE_STUDIES } from "../../data/caseStudy.js";
import { GitHubActivity } from "./GitHubActivity.jsx";
import { PROJECTS, FILTERS } from "../../data/projects.js";
import { useLang } from "../../i18n/index.jsx";

export function Projects() {
  const [projectFilter, setProjectFilter] = useState("all");
  const { t } = useLang();

  const activeFilter = FILTERS.find((f) => f.id === projectFilter) || FILTERS[0];
  const filteredProjects = PROJECTS.filter(activeFilter.test);

  return (
    <section id="projects" className="zone">
      <div data-track="projects" className="section">
      <Reveal variant="wipe">
        <p className="section-eyebrow">
          <Database size={14} /> {t("projects.eyebrow")}
        </p>
        <ScrambleHeading text={t("projects.heading")} className="h2" />
      </Reveal>

      <Fly>
        <GitHubActivity />
      </Fly>

      <div className="filter-row">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            className={`filter-btn ${projectFilter === f.id ? "filter-btn-active" : ""}`}
            onClick={() => setProjectFilter(f.id)}
          >
            {t(`projects.filters.${f.labelKey}`)}
          </button>
        ))}
      </div>

      <p className="filter-hint">{t("projects.flipHint")}</p>

      <div className="flip-grid" key={projectFilter}>
        {filteredProjects.map((p, i) => (
          <Fly lag={i * 0.05} side={i - (filteredProjects.length - 1) / 2 < 0 ? -1 : 1} key={p.name}>
            <ProjectFlipCard project={p} index={i} />
          </Fly>
        ))}
      </div>

      {CASE_STUDIES.map((study) => (
        <Fly key={study.project}>
          <CaseStudy study={study} />
        </Fly>
      ))}
      </div>
    </section>
  );
}
