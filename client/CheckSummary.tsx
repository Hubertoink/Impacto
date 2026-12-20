import { StageLabel } from "./ImpactChain";
import { ancestors, progress, type Entry } from "../shared/domain";
import { useApp, labelPeriod } from "./lib";
import { Target } from "lucide-react";

export function CheckSummary({
  item,
  value,
}: {
  item: Entry;
  value: number | null;
}) {
  const { active, state } = useApp();
  const { baseline, target, measure, qualitative } = item.data;
  const links =
    item.kind === "kpi" ? ancestors(item, active) : new Set(item.links);
  const goals = active.filter(
    (i) => links.has(i.id) && ["goal", "impact", "objective"].includes(i.kind),
  );
  const format = (n: number) =>
    n.toLocaleString("de-DE", { maximumFractionDigits: 12 }) +
    (measure && measure !== "Anzahl" ? " " + measure : "");
  const pct = progress({ ...item, data: { ...item.data, value } }, [], []);
  const history = state.checks
    .filter(
      (c) =>
        c.item === item.id &&
        c.value != null &&
        (c.definition?.measure ?? measure) === measure,
    )
    .slice(0, 12)
    .reverse();
  const values = history.map((c) => c.value!);
  const range = [...values, ...[baseline, target].filter((n) => n != null)];
  const min = Math.min(...range),
    max = Math.max(...range);
  const y = (n: number) =>
    max === min ? 30 : 54 - (48 * (n - min)) / (max - min);
  const x = (i: number) => 4 + (292 * i) / (values.length - 1);
  return (
    <section className="checkSummary">
      <small>
        <StageLabel item={item} /> {labelPeriod(item.period)}
      </small>
      <h2>{item.title}</h2>
      {goals.length > 0 && (
        <div className="checkGoals">
          <Target size={15} />
          <span>{goals.map((i) => i.title).join(" · ")}</span>
        </div>
      )}
      {item.kind !== "objective" && !qualitative && (
        <>
          <div className="metricValues">
            <div>
              <small>Bisher</small>
              <strong>
                {item.data.value == null ? "–" : format(item.data.value)}
              </strong>
            </div>
            {target != null && (
              <div>
                <small>Zielwert</small>
                <strong>{format(target)}</strong>
              </div>
            )}
            {pct != null && (
              <div>
                <small>Fortschritt</small>
                <strong>{pct} %</strong>
              </div>
            )}
          </div>
          {pct != null && (
            <div
              className="checkTrack"
              role="progressbar"
              aria-label="Fortschritt"
              aria-valuenow={pct}
            >
              <i style={{ width: pct + "%" }} />
            </div>
          )}
          {values.length > 1 && (
            <details className="measurementHistory">
              <summary>Messverlauf · letzte {values.length} Werte</summary>
              <svg
                viewBox="0 0 300 60"
                aria-label="Bisherige Messwerte"
                role="img"
              >
                {target != null && (
                  <line
                    x1="0"
                    x2="300"
                    y1={y(target)}
                    y2={y(target)}
                    stroke="#877da5"
                    strokeDasharray="4 4"
                  />
                )}
                <polyline
                  fill="none"
                  stroke="#6740dc"
                  strokeWidth="2"
                  points={values.map((n, i) => x(i) + "," + y(n)).join(" ")}
                />
                {history.map((c, i) => (
                  <circle
                    key={c.id}
                    cx={x(i)}
                    cy={y(c.value!)}
                    r="3"
                    fill="#6740dc"
                  >
                    <title>
                      {new Date(c.at).toLocaleDateString("de-DE")} ·{" "}
                      {format(c.value!)}
                    </title>
                  </circle>
                ))}
              </svg>
              <small>
                Ältester Wert links, neuester rechts
                {target != null ? " · Gestrichelt = heutiges Ziel" : ""}
              </small>
            </details>
          )}
        </>
      )}
    </section>
  );
}
