import {
  Fragment,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import {
  ChartNoAxesCombined,
  ChevronDown,
  ChevronRight,
  CircleCheck,
  Flag,
  Gavel,
  Layers,
  Orbit,
  PanelRightOpen,
  Target,
} from "lucide-react";
import { ancestors, type Entry } from "../shared/domain";
import { Bar, useApp } from "./lib";
import { Add, MapUnit } from "./MapActions";
import { QuickStatus } from "./StatusPill";
import { StageLabel } from "./ImpactChain";
import "./goal-detail.css";

function number(n: number) {
  return n.toLocaleString("de-DE", { maximumFractionDigits: 12 });
}
function value(data: Entry["data"], n = data.value) {
  if (n == null) return "–";
  return [number(n), data.measure === "Anzahl" ? "" : data.measure]
    .filter(Boolean)
    .join(" ");
}

function EntryLink({ item, label }: { item: Entry; label?: string }) {
  const { detail } = useApp();
  return (
    <button className="branchLink" onClick={() => detail(item)}>
      {label ?? item.title}
      <ChevronRight />
    </button>
  );
}

function Contributions({
  items,
  parent,
  kind,
}: {
  items: Entry[];
  parent?: Entry;
  kind: "project" | "kr";
}) {
  const { measurement } = useApp();
  const project = kind === "project";
  const Icon = project ? Layers : CircleCheck;
  return (
    <section className={"workGroup " + kind}>
      <div className="workTitle">
        <Icon />
        {project
          ? items.length > 1
            ? "Maßnahmen"
            : "Maßnahme"
          : items.length > 1
            ? "Schlüsselergebnisse"
            : "Schlüsselergebnis"}
        {parent && <Add kind={kind} parent={parent} />}
      </div>
      <small>
        {project ? "Was setzen wir um?" : "Woran erkennen wir den Fortschritt?"}
      </small>
      {!items.length && <p>Keine Zuordnung in dieser Ansicht</p>}
      {items.map((item) => {
        const d = project ? item.data : measurement(item);
        return (
          <div key={item.id} className="branchEntry">
            <EntryLink item={item} />
            {project && d.description && <p>{d.description}</p>}
            <div className="entryFacts">
              {!project && (
                <strong>
                  {d.qualitative
                    ? d.interpretation || "Qualitative Einschätzung"
                    : d.value == null
                      ? "Noch kein Messwert"
                      : d.target == null
                        ? value(d)
                        : number(d.value) + " von " + value(d, d.target)}
                </strong>
              )}
              <QuickStatus item={item} />
            </div>
          </div>
        );
      })}
    </section>
  );
}

function Indicator({ item }: { item: Entry }) {
  const d = useApp().measurement(item);
  return (
    <div className="branchEntry">
      <EntryLink item={item} />
      <div className="entryFacts">
        {d.level && <StageLabel item={item} />}
        {d.baseline != null && <span>Ausgangswert {value(d, d.baseline)}</span>}
        <strong>
          {d.qualitative
            ? d.interpretation || "Qualitative Einschätzung"
            : d.value == null
              ? "Noch kein Messwert"
              : "Ist " + value(d)}
        </strong>
        {d.target != null && <span>Ziel {value(d, d.target)}</span>}
        <QuickStatus item={item} />
      </div>
      <dl>
        {[
          ["Methode", d.method],
          ["Quelle", d.source],
          ["Rhythmus", d.rhythm],
          ["Grenzen", d.limits],
        ].map(
          ([label, text]) =>
            text && (
              <Fragment key={label}>
                <dt>{label}</dt>
                <dd>{text}</dd>
              </Fragment>
            ),
        )}
      </dl>
    </div>
  );
}

function Outcome({
  impact,
  metrics,
  goal,
}: {
  impact?: Entry;
  metrics: Entry[];
  goal: Entry;
}) {
  const [shown, toggle] = useState(false);
  const { measurement } = useApp();
  return (
    <section className={"goalOutcome" + (impact ? "" : " standaloneKpi")}>
      <button
        className="outcomeToggle"
        aria-expanded={shown}
        onClick={() => toggle(!shown)}
      >
        <span>
          {impact ? (
            <>
              <small>
                <Orbit />
                Angestrebte Wirkung
              </small>
              {impact.title}
            </>
          ) : (
            <small>
              <ChartNoAxesCombined />
              Kennzahlen zum strategischen Ziel
            </small>
          )}
        </span>
        <span>
          {metrics.length === 1 ? (
            <>
              Kennzahl <b>{value(measurement(metrics[0]))}</b>
            </>
          ) : (
            metrics.length + " Kennzahlen"
          )}
          <ChevronDown />
        </span>
      </button>
      {shown && (
        <div className="outcomeBody">
          {impact && (
            <EntryLink item={impact} label="Details zum Wirkungsziel" />
          )}
          <div className="workTitle">
            <ChartNoAxesCombined />
            Kennzahlen <Add kind="kpi" parent={impact ?? goal} />
          </div>
          {metrics.map((m) => (
            <Indicator key={m.id} item={m} />
          ))}
          {!metrics.length && <p>Keine Kennzahl in dieser Ansicht</p>}
        </div>
      )}
    </section>
  );
}

function GoalHeader({
  goal,
  field,
  objectives,
}: {
  goal: Entry;
  field: Entry;
  objectives: Entry[];
}) {
  const { detail, score } = useApp();
  const [shown, toggle] = useState(false);
  const mean = score(goal);
  const count = objectives.filter((o) => score(o) != null).length;
  return (
    <div className="goalSummary">
      <button onClick={() => detail(goal)}>
        <small>
          <Target />
          Strategisches Ziel
        </small>
        <strong>{goal.title}</strong>
        {(goal.unit !== field.unit || !!goal.extraUnits?.length) && (
          <MapUnit item={goal} />
        )}
      </button>
      <button
        className="scoreToggle"
        aria-expanded={shown}
        onClick={() => toggle(!shown)}
      >
        <small>Fortschritt</small>
        {mean == null ? "–" : mean + " %"} <ChevronDown />
      </button>
      {shown && (
        <p>
          {mean == null
            ? "Für dieses Ziel liegt noch kein messbarer Fortschritt vor."
            : `Durchschnitt der messbaren Arbeitsziele (${count} von ${objectives.length}). Jedes Arbeitsziel zählt gleich viel. Sein Fortschritt ergibt sich aus den messbaren Schlüsselergebnissen.`}{" "}
          Maßnahmen und Wirkungskennzahlen werden separat betrachtet.
        </p>
      )}
    </div>
  );
}

export function GoalDetail({ goal, field }: { goal: Entry; field: Entry }) {
  const {
    active,
    filtered,
    score,
    group,
    detail,
    view,
    changeView,
    projectsFor,
  } = useApp();
  const objectives = group(goal);
  const rows = filtered.filter(
    (i) =>
      ["impact", "kr", "decision", "kpi"].includes(i.kind) &&
      ancestors(i, active).has(goal.id),
  );
  const impacts = rows.filter((i) => i.kind === "impact");
  const results = rows.filter((i) => i.kind === "kr");
  const metrics = rows.filter((i) => i.kind === "kpi");
  const decisions = rows.filter((i) => i.kind === "decision");
  const pending = decisions.filter((i) => i.status === "Offen").length;
  const projects = projectsFor(goal);
  const outside = (items: Entry[], parents: Entry[]) =>
    items.filter((i) => !parents.some((p) => i.links.includes(p.id)));
  const otherProjects = outside(projects, objectives);
  const otherResults = outside(results, objectives);
  const otherMetrics = outside(metrics, impacts);
  const selected = view.target?.objective;
  const chosen =
    selected === ""
      ? undefined
      : (objectives.find((o) => o.id === selected) ?? objectives[0]);
  const current = useRef<HTMLElement>(null);

  // Switching rows can remove a tall panel above the new selection.
  useLayoutEffect(() => {
    if (!selected) return;
    const card = current.current;
    const box = card?.closest<HTMLElement>(".mapFrame");
    if (!card || !box) return;
    const frame = requestAnimationFrame(() => {
      const top =
        card.getBoundingClientRect().top - box.getBoundingClientRect().top;
      const inset = parseFloat(getComputedStyle(box).paddingTop);
      if (top < inset || top + card.offsetHeight + 120 > box.clientHeight)
        box.scrollTop += top - inset;
    });
    return () => cancelAnimationFrame(frame);
  }, [selected]);

  return (
    <div className="goalDetail selectedGoal">
      <GoalHeader goal={goal} field={field} objectives={objectives} />
      <div className="workTitle workHeading">
        <span>
          {objectives.length}{" "}
          {objectives.length === 1 ? "Arbeitsziel" : "Arbeitsziele"}
          <Add kind="objective" parent={goal} />
        </span>
      </div>
      {!!objectives.length && (
        <div
          className="objectiveGrid"
          style={{ "--cols": Math.min(3, objectives.length) } as CSSProperties}
        >
          {objectives.map((item) => {
            const expanded = item === chosen;
            const work = projects.filter((i) => i.links.includes(item.id));
            const measures = results.filter((i) => i.links.includes(item.id));
            return (
              <Fragment key={item.id}>
                <article
                  className={"objectiveCard" + (expanded ? " expanded" : "")}
                  ref={expanded ? current : null}
                >
                  <div className="cardTop">
                    <Flag />
                    <QuickStatus item={item} />
                  </div>
                  <button
                    className="objectiveLabel"
                    aria-expanded={expanded}
                    aria-controls={expanded ? "work-" + item.id : undefined}
                    onClick={() =>
                      changeView({
                        target: {
                          ...view.target!,
                          objective: expanded ? "" : item.id,
                        },
                      })
                    }
                  >
                    {item.title}
                  </button>
                  <Bar v={score(item)} />
                  <div className="workCounts">
                    <span title="Maßnahmen">
                      <Layers />
                      {work.length}
                      <span className="workSr"> Maßnahmen</span>
                    </span>
                    <span title="Schlüsselergebnisse">
                      <CircleCheck />
                      {measures.length}
                      <span className="workSr"> Schlüsselergebnisse</span>
                    </span>
                    <ChevronDown />
                    <button
                      title={"Details zu " + item.title}
                      aria-label={"Details zu " + item.title}
                      onClick={() => detail(item)}
                    >
                      <PanelRightOpen />
                    </button>
                  </div>
                </article>
                {expanded && (
                  <div
                    className="workDetails"
                    id={"work-" + item.id}
                    role="group"
                    aria-label={"Beiträge zu " + item.title}
                  >
                    <Contributions kind="project" parent={item} items={work} />
                    <Contributions kind="kr" parent={item} items={measures} />
                  </div>
                )}
              </Fragment>
            );
          })}
        </div>
      )}
      {!!otherResults.length && (
        <details className="extraResults">
          <summary>Weitere Schlüsselergebnisse ({otherResults.length})</summary>
          <Contributions kind="kr" items={otherResults} />
        </details>
      )}
      {impacts.map((impact) => (
        <Outcome
          key={impact.id}
          goal={goal}
          impact={impact}
          metrics={metrics.filter((k) => k.links.includes(impact.id))}
        />
      ))}
      {(!!otherMetrics.length || !impacts.length) && (
        <Outcome goal={goal} metrics={otherMetrics} />
      )}
      <div className="goalExtras">
        <div className="goalDecisions">
          {!!decisions.length && (
            <details>
              <summary>
                <Gavel />
                {pending
                  ? pending +
                    (pending === 1
                      ? " offene Entscheidung"
                      : " offene Entscheidungen")
                  : decisions.length +
                    (decisions.length === 1
                      ? " Entscheidung"
                      : " Entscheidungen")}
                <ChevronDown />
              </summary>
              {decisions.map((item) => (
                <div key={item.id} className="branchEntry">
                  <EntryLink item={item} />
                  <QuickStatus item={item} />
                </div>
              ))}
            </details>
          )}
          <Add
            kind="decision"
            parent={goal}
            caption={!decisions.length ? "Entscheidung" : undefined}
          />
        </div>
        {!!impacts.length && !otherMetrics.length && (
          <Add kind="kpi" parent={goal} caption="Kennzahl zum Ziel" />
        )}
        <div className="generalProjects">
          {!!otherProjects.length && (
            <details>
              <summary>
                <Layers />
                {otherProjects.length}{" "}
                {otherProjects.length === 1
                  ? "weitere Maßnahme"
                  : "weitere Maßnahmen"}
                <ChevronDown />
              </summary>
              <p>
                Maßnahmen ohne Zuordnung zu einem der angezeigten Arbeitsziele
              </p>
              {otherProjects.map((item) => (
                <div key={item.id} className="branchEntry">
                  <EntryLink item={item} />
                  <QuickStatus item={item} />
                </div>
              ))}
            </details>
          )}
          <Add
            kind="project"
            parent={goal}
            caption={!otherProjects.length ? "Maßnahme zum Ziel" : undefined}
          />
        </div>
      </div>
    </div>
  );
}
