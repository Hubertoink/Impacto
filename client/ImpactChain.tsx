import { ArrowRight } from "lucide-react";
import { useApp } from "./lib";
import { impactStage, type Entry } from "../shared/domain";

const levels = [
  ["Input", "Ressourcen", "Was setzen wir ein?"],
  ["Output", "Leistungen", "Was bieten wir an?"],
  ["Outcome", "Veränderung", "Was verändert sich für junge Menschen?"],
  ["Impact", "Wirkung", "Was soll sich langfristig ändern?"],
] as const;
export function visibleLevels(includeResources: boolean) {
  return levels.filter(([key]) => key !== "Input" || includeResources);
}
export function LevelOptions() {
  return (
    <>
      {levels.map(([level, title]) => (
        <option key={level} value={level}>
          {title} ({level})
        </option>
      ))}
    </>
  );
}
export function StageLabel({ item }: { item: Entry }) {
  const stage = levels.find(([key]) => key === impactStage(item));
  return stage ? (
    <span className="stageLabel" data-stage={stage[0]}>
      {stage[1]}
    </span>
  ) : null;
}
export function ImpactChain({ current }: { current?: Entry }) {
  const { filtered, open } = useApp();
  const selected = current && impactStage(current);
  if (current && !selected) return null;
  const visible = visibleLevels(
    selected === "Input" || filtered.some((i) => impactStage(i) === "Input"),
  );
  return (
    <section
      className={"chain" + (current ? " compact" : " card")}
      aria-label="Wirkungskette"
    >
      {!current && <h2>Wirkungskette</h2>}
      <div className="chainSteps">
        {visible.map(([key, title, question], i) => {
          const entries = filtered.filter((item) => impactStage(item) === key);
          return (
            <button
              type="button"
              key={key}
              data-stage={key}
              aria-current={key === selected ? "step" : undefined}
              disabled={!entries.length}
              title={question}
              onClick={() =>
                open({
                  mode: "list",
                  title: title + " · " + key,
                  ids: entries.map((x) => x.id),
                })
              }
            >
              <span>
                <i />
                {key}
                {!current && <b>{entries.length}</b>}
              </span>
              <strong>{title}</strong>
              {!current && <small>{question}</small>}
              {i < visible.length - 1 && <ArrowRight size={16} />}
            </button>
          );
        })}
      </div>
      {!current && (
        <small className="chainNote">
          Gezählt werden die Einträge je Ebene. Ob eine Maßnahme wirkt, muss
          gesondert geprüft werden.
        </small>
      )}
    </section>
  );
}
