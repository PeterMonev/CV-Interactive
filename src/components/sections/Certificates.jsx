import { useCallback, useEffect, useRef, useState } from "react";
import { Award, BadgeCheck, ExternalLink, List } from "lucide-react";
import { Reveal } from "../ui/Reveal.jsx";
import { Deck, useAct } from "../ui/Act.jsx";
import { Fly } from "../ui/Fly.jsx";
import { ScrambleHeading } from "../ui/ScrambleHeading.jsx";
import {
  CERT_DATA,
  CERT_FALLBACK_URL,
  CERT_PALETTE,
} from "../../data/certificates.js";
import { plateStop } from "../../stage/tracks.js";
import { getStageApi } from "../../stage/copy.js";
import { useStill } from "../../stage/mode.js";
import { track, EVENTS } from "../../utils/analytics.js";
import { useLang } from "../../i18n/index.jsx";

const LAST = CERT_DATA.length - 1;
const urlOf = (cert) => cert.url || CERT_FALLBACK_URL;

// The scene knows which satellite is at reading distance; without it the answer
// comes from how far along the ring the page is.
const stepAt = (p, stage) => {
  if (stage && stage.cert >= 0) return Math.min(LAST, stage.cert);
  let best = 0;
  for (let i = 1; i <= LAST; i++) {
    if (Math.abs(plateStop(i) - p) < Math.abs(plateStop(best) - p)) best = i;
  }
  return best;
};

function CertificateList() {
  const { t } = useLang();

  return (
    <ul className="cert-grid">
      {CERT_DATA.map((cert, i) => (
        // the accent sits on the item, not the link, so the halo behind it can
        // read the same variable the card does
        <li key={cert.name} style={{ "--cert-accent": CERT_PALETTE[i % CERT_PALETTE.length] }}>
          <Fly lag={(i % 3) * 0.04} side={(i % 3) - 1}>
            <a
              className="cert-card"
              href={urlOf(cert)}
              target="_blank"
              rel="noreferrer"
              onClick={() => track(EVENTS.CERT_OPEN, { name: cert.name, view: "list" })}
            >
              <BadgeCheck size={18} className="cert-card-icon" />
              <span className="cert-card-name">{cert.name}</span>
              <span className="cert-card-link">
                {t("certificates.viewCredential")} <ExternalLink size={12} />
              </span>
            </a>
          </Fly>
        </li>
      ))}
    </ul>
  );
}

// The names on the satellites are paint on a texture: nothing can search them
// or read them out. The panel in the corner is the same eighteen as real links,
// all of them in the page, one of them showing.
function Orbit({ onList }) {
  const { t } = useLang();
  const { ref, step, go } = useAct("certificates", stepAt);

  // The satellites themselves can be clicked. They are in a canvas behind the
  // page, so the page asks the scene what is under the pointer.
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const on = (e) => {
      const api = getStageApi();
      if (!api || e.target.closest("a, button")) return -1;
      return api.pick(e.clientX, e.clientY);
    };
    const move = (e) => {
      const i = on(e);
      const api = getStageApi();
      if (api) api.hover(i);
      el.classList.toggle("act-hot", i >= 0);
    };
    const leave = () => {
      const api = getStageApi();
      if (api) api.hover(-1);
      el.classList.remove("act-hot");
    };
    const click = (e) => {
      const cert = CERT_DATA[on(e)];
      if (!cert) return;
      track(EVENTS.CERT_OPEN, { name: cert.name, view: "orbit" });
      window.open(urlOf(cert), "_blank", "noopener,noreferrer");
    };
    el.addEventListener("pointermove", move, { passive: true });
    el.addEventListener("pointerleave", leave);
    el.addEventListener("click", click);
    return () => {
      leave();
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerleave", leave);
      el.removeEventListener("click", click);
    };
  }, [ref]);

  return (
    <div ref={ref} data-track="certificates" className="act act-certs" style={{ "--len": 4.6 }}>
      <div className="act-pin">
        <div className="act-in">
          <div className="cert-hud">
            <Deck step={step} as="ol" onReach={(i) => go(plateStop(i))} className="cert-deck">
              {CERT_DATA.map((cert, i) => (
                <li key={cert.name} style={{ "--accent": CERT_PALETTE[i % CERT_PALETTE.length] }}>
                  <p className="act-no">
                    <b>{String(i + 1).padStart(2, "0")}</b> / {CERT_DATA.length}
                  </p>
                  <p className="cert-name">{cert.name}</p>
                  <a
                    className="cert-open"
                    aria-label={`${cert.name}, ${t("certificates.viewCredential")}`}
                    href={urlOf(cert)}
                    target="_blank"
                    rel="noreferrer"
                    onClick={() => track(EVENTS.CERT_OPEN, { name: cert.name, view: "orbit" })}
                  >
                    {t("certificates.viewCredential")} <ExternalLink size={13} />
                  </a>
                </li>
              ))}
            </Deck>
            <div className="ticks" aria-hidden="true">
              {CERT_DATA.map((cert, i) => (
                <i key={cert.name} className={i <= step ? "tick-on" : ""} />
              ))}
            </div>
            <button type="button" className="cert-all" onClick={onList}>
              <List size={14} /> {t("certificates.showAll")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function Certificates() {
  const still = useStill();
  const [view, setView] = useState("3d");
  const { t } = useLang();
  const flying = view === "3d" && !still;
  const top = useRef(null);

  // The act is four screens tall and the list is one, so whoever asks for the
  // list from inside the act is taken to where it begins.
  const toList = useCallback(() => {
    setView("list");
    requestAnimationFrame(() => top.current && top.current.scrollIntoView({ block: "start" }));
  }, []);

  return (
    <section id="certificates" className="zone">
      <div className="section title-card">
        <Fly through>
          <Reveal variant="wipe">
            <p className="section-eyebrow">
              <Award size={14} /> {t("certificates.eyebrow")}
            </p>
            <ScrambleHeading text={t("certificates.heading")} className="h2" />
            <p className="lead">
              {flying ? t("certificates.lead3d") : t("certificates.leadList")}
            </p>
          </Reveal>

          {!still && (
            <div className="filter-row">
              <button
                className={`filter-btn ${view === "3d" ? "filter-btn-active" : ""}`}
                onClick={() => setView("3d")}
              >
                {t("certificates.view3d")}
              </button>
              <button
                className={`filter-btn ${view === "list" ? "filter-btn-active" : ""}`}
                onClick={() => setView("list")}
              >
                {t("certificates.viewList")}
              </button>
            </div>
          )}
        </Fly>
      </div>

      {flying ? (
        <Orbit onList={toList} />
      ) : (
        <div ref={top} data-track="certificates" className="section certs-list">
          <CertificateList />
        </div>
      )}
    </section>
  );
}
