import { useEffect, useRef } from "react";
import { EXPERIENCE } from "../data/experience.js";
import { CERT_DATA } from "../data/certificates.js";
import { RADAR_DOMAINS } from "../data/skills.js";
import { PROJECTS } from "../data/projects.js";
import { useLang, useTx } from "../i18n/index.jsx";
import { setStageApi, setStageCopy, setStageReady } from "./copy.js";
import { giveUp, useStill } from "./mode.js";

// Mounts the world behind the page. Three.js and the models are fetched after
// the text is already on screen; if there is no WebGL, or the visitor has asked
// for less motion, the page simply keeps its still background.
export function Stage({ play }) {
  const still = useStill();
  const tx = useTx();
  const { t } = useLang();

  // the words written on things out there, in the language of the page
  useEffect(() => {
    setStageCopy({
      jobs: EXPERIENCE.map((j) => ({ title: tx(j.company), role: tx(j.role), period: tx(j.period) })),
      certs: CERT_DATA.map((c) => ({
        name: c.name.replace(/ — .*$/, ""),
        word: t(`certificates.${c.name.includes("Diploma") ? "diploma" : "word"}`),
        number: c.url.split("/").at(-2),
      })),
      worlds: RADAR_DOMAINS.map((d) => ({ items: d.items })),
      shots: PROJECTS.map((p) => p.images),
      works: PROJECTS.map((p) => p.name),
    });
  }, [t, tx]);

  return still ? <div className="stage stage-still" aria-hidden="true" /> : <Live play={play} />;
}

function Live({ play }) {
  const hold = useRef(null);
  const api = useRef(null);
  const wants = useRef(play);

  useEffect(() => {
    wants.current = play;
    if (play && api.current) api.current.start();
  }, [play]);

  useEffect(() => {
    const el = hold.current;
    if (!el) return undefined;
    let dead = false;
    let tries = 0;

    const drop = () => {
      const old = api.current;
      api.current = null;
      setStageApi(null);
      if (old) old.dispose();
    };

    const stop = () => {
      drop();
      if (!dead) giveUp();
    };

    const build = () =>
      import("./engine.js")
        .then(({ createStage }) => {
          if (dead) return;
          api.current = createStage(el, {
            onProgress: setStageReady,
            onReady: () => {
              if (wants.current && api.current) api.current.start();
            },
            // A context is lost to a sleeping laptop, a driver update, or a
            // phone that wanted the memory back. Three chances, then stop.
            onLost: () => {
              drop();
              if (dead) return;
              if (tries++ < 3) setTimeout(() => !dead && build(), 900 * tries);
              else giveUp();
            },
            onBroken: stop,
          });
          setStageApi(api.current);
        })
        .catch(stop);
    build();

    return () => {
      dead = true;
      drop();
    };
  }, []);

  return <div ref={hold} className="stage" aria-hidden="true" />;
}
