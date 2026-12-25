import { useEffect, useRef } from "react";
import { EXPERIENCE } from "../data/experience.js";
import { CERT_DATA } from "../data/certificates.js";
import { RADAR_DOMAINS } from "../data/skills.js";
import { PROJECTS } from "../data/projects.js";
import { useLang, useTx } from "../i18n/index.jsx";
import { setStageApi, setStageCopy } from "./copy.js";
import { giveUp, useStill } from "./mode.js";
import { begin, takeFirst } from "./early.js";

// Hangs the world behind the page. It has been in the making since before there
// was a page; if there is no WebGL, or the visitor has asked for less motion,
// there is a still picture instead.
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
  const scene = useRef(null);
  const wants = useRef(play);

  useEffect(() => {
    wants.current = play;
    if (play && scene.current && scene.current.api) scene.current.api.start();
  }, [play]);

  useEffect(() => {
    const el = hold.current;
    if (!el) return undefined;
    let dead = false;
    let tries = 0;

    const drop = () => {
      const old = scene.current;
      scene.current = null;
      setStageApi(null);
      if (!old) return;
      old.box.remove();
      old.made.then((api) => api.dispose(), () => {});
    };

    const stop = () => {
      drop();
      if (!dead) giveUp();
    };

    // A context is lost to a sleeping laptop, a driver update, or a phone that
    // wanted the memory back. Three chances, then stop.
    const again = () => {
      drop();
      if (dead) return;
      if (tries++ < 3) setTimeout(() => !dead && put(begin()), 900 * tries);
      else giveUp();
    };

    const put = (next) => {
      scene.current = next;
      el.appendChild(next.box);
      next.onBroken = stop;
      next.onLost = again;
      next.made.then((api) => {
        if (scene.current !== next) return;
        if (next.lost) return void again(); // before anybody was listening
        setStageApi(api);
        if (wants.current) api.start();
      }, stop);
    };
    put(takeFirst() || begin());

    return () => {
      dead = true;
      drop();
    };
  }, []);

  return <div ref={hold} aria-hidden="true" />;
}
