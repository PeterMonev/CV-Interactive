import { Deck, useAct } from "../ui/Act.jsx";
import { LAYERS, layerWindow } from "../../stage/tracks.js";
import { setAnchor } from "../../stage/copy.js";
import { useStill } from "../../stage/mode.js";
import { STACK_LAYERS } from "../../data/layers.js";
import { useLang, useTx } from "../../i18n/index.jsx";

// Panel 0 is the introduction; panels 1 to 4 belong to the four parts.
const stepAt = (p) => {
  if (p < layerWindow(0)[0]) return 0;
  return Math.min(LAYERS.length, 1 + LAYERS.findIndex((_, i) => p < layerWindow(i)[1] || i === LAYERS.length - 1));
};
const middle = (step) => {
  if (!step) return 0.1;
  const [a, b] = layerWindow(step - 1);
  return (a + b) / 2;
};

// The ship is opened up in front of the reader, and what is inside it is the
// stack: a request enters at the cockpit and ends at the data core.
export function Layers() {
  const { t } = useLang();
  const tx = useTx();
  const still = useStill();
  const { ref, step, go } = useAct("layers", stepAt);

  return (
    <div ref={ref} data-track="layers" className="act act-layers" style={{ "--len": 4.2 }}>
      <div className="act-pin">
        <div className="act-in">
          <Deck step={step} onReach={(i) => go(middle(i))} className="act-deck">
            <div>
              <p className="act-no">{t("layers.eyebrow")}</p>
              <h3 className="act-title">{t("layers.heading")}</h3>
              <p className="act-text">{t(still ? "layers.leadStill" : "layers.lead")}</p>
            </div>
            {STACK_LAYERS.map((layer, i) => (
              <div key={layer.id} style={{ "--accent": layer.accent }}>
                <p className="act-no">
                  <b>{i + 1}</b> / {LAYERS.length} · {tx(layer.part)}
                </p>
                <h3 className="act-title">{tx(layer.title)}</h3>
                <p className="act-text">{tx(layer.text)}</p>
                <div className="chip-row">
                  {layer.items.map((item) => (
                    <span className="chip chip-mono" key={item}>
                      {item}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </Deck>
          <div className="rail">
            {STACK_LAYERS.map((layer, i) => (
              <button
                key={layer.id}
                type="button"
                className={`rail-stop ${step === i + 1 ? "rail-on" : ""} ${step > i + 1 ? "rail-past" : ""}`}
                style={{ "--accent": layer.accent }}
                onClick={() => go(middle(i + 1))}
              >
                <span>{tx(layer.title)}</span>
              </button>
            ))}
          </div>
        </div>
        {/* moved by the scene, onto the part each of them names */}
        <div className="tags" aria-hidden="true">
          {STACK_LAYERS.map((layer) => (
            <span
              key={layer.id}
              ref={(el) => setAnchor(layer.id, el)}
              className="tag"
              style={{ "--accent": layer.accent }}
            >
              <i />
              <b>{tx(layer.part)}</b>
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
