import { GoalProjects } from "./GoalProjects";
import { QuickStatus } from "./StatusPill";
import { ImpactChain, StageLabel } from "./ImpactChain";
import { useEffect, type CSSProperties } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  ChevronDown,
  ChevronUp,
  Compass,
  Target,
  Plus,
  PenLine,
  PanelRightOpen,
  Gavel,
  Layers,
  ChartNoAxesCombined,
  Orbit,
  Flag,
  ChevronRight,
  type LucideIcon,
} from "lucide-react";
import { ancestors, kinds, type Entry, type Kind } from "../shared/domain";
import { useApp, FieldIcon, Avatar, Bar, Empty } from "./lib";
import { useBranchMotion } from "./useBranchMotion";
import type { MapTarget } from "./lib";
import { Branches, MapStage } from "./MapStage";

function Add({ kind, parent }: { kind: Kind; parent?: Entry }) {
  const { open, state } = useApp();
  if (
    !Object.values(state.access).some((role) =>
      ["pillar", "goal", "decision"].includes(kind)
        ? ["admin", "manager"].includes(role)
        : role !== "reader",
    )
  )
    return null;
  const label = kinds[kind] + " hinzufügen";
  return (
    <button
      className="mapAdd"
      aria-label={label}
      title={label}
      onClick={() => open({ mode: "new", kind, parent: parent?.id })}
    >
      <Plus />
    </button>
  );
}
function Vision() {
  const { state, open } = useApp();
  return (
    <div className="vision mapNode">
      <button
        className="visionText"
        disabled={!state.admin}
        onClick={() => open({ mode: "vision" })}
      >
        <span>
          <Compass />
          Vision {state.admin && <PenLine />}
        </span>
        <strong>
          {state.tenant.vision ||
            (state.admin ? "Gemeinsame Vision formulieren" : state.tenant.name)}
        </strong>
      </button>
      <Add kind="pillar" />
    </div>
  );
}
function MapUnit({ item }: { item: Entry }) {
  const id = item.unit;
  const { locations, state } = useApp();
  const label = state.access[id] ? locations(item) : "Übergeordnete Einheit";
  return (
    <span className="mapUnit" title={label}>
      <Building2 aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}
function Goal({
  item,
  fieldUnit,
  focus,
  selected,
}: {
  selected: boolean;
  fieldUnit: string;
  item: Entry;
  focus: () => void;
}) {
  const { owners, score, group, detail, filtered, active } = useApp();
  const count = group(item).length;
  const entries = filtered.filter((r) => ancestors(r, active).has(item.id));
  const badges: [Kind, LucideIcon, string][] = [
    ["decision", Gavel, "Entscheidungen"],
    ["kpi", ChartNoAxesCombined, "Kennzahlen"],
  ];
  return (
    <>
      <div className="mapNode goalNode">
        <button className="nodeContent" onClick={() => detail(item)}>
          <small>
            <Target />
            Strategisches Ziel
          </small>
          <strong>
            {item.title}
            {(item.unit !== fieldUnit || !!item.extraUnits?.length) && (
              <MapUnit item={item} />
            )}
          </strong>
          <Bar v={score(item)} />
          <div className="nodeMeta">
            <Avatar id={item.owner} />
            <span title={owners(item)}>{owners(item)}</span>
          </div>
        </button>
        <button className="goalExpand" aria-expanded={selected} onClick={focus}>
          <span>
            {count} {count === 1 ? "Arbeitsziel" : "Arbeitsziele"}
          </span>
          {selected ? <ChevronUp /> : <ArrowRight />}
        </button>
      </div>
      <div className="mapNode contributions">
        <button
          aria-label={"Beiträge zu " + item.title}
          className="contributionCounts"
          onClick={focus}
        >
          {badges.map(([kind, Icon, title]) => (
            <span key={kind} title={title}>
              <Icon />
              {title}
              <b>{entries.filter((r) => r.kind === kind).length}</b>
            </span>
          ))}
        </button>
        <GoalProjects goal={item} />
      </div>
    </>
  );
}
function Contributions({
  goal,
  objective,
}: {
  goal: Entry;
  objective?: string;
}) {
  const { filtered, active, detail, score } = useApp();
  const { view, changeView } = useApp();
  const choose = (id: string) =>
    changeView({ target: { ...view.target!, objective: id } });
  const rows = filtered.filter((i) => ancestors(i, active).has(goal.id));
  const objectives = rows.filter((i) => i.kind === "objective");
  const chosen = objective ?? objectives[0]?.id;
  function group(kind: Kind, label: string, Icon: LucideIcon) {
    const entries = rows.filter((i) => i.kind === kind);
    return (
      <div className={"mapNode mapGroup " + kind} key={kind}>
        <div className="groupTitle">
          <Icon />
          {label}
          <small>{entries.length}</small>
          {kind !== "impact" && <Add kind={kind} parent={goal} />}
        </div>
        {!entries.length && <Empty>Noch keine Zuordnung</Empty>}
        {entries.map((item) => {
          const children = rows.filter(
            (r) =>
              r.links.includes(item.id) && ["kr", "project"].includes(r.kind),
          );
          const expanded = chosen === item.id;
          return (
            <div
              key={item.id}
              className={"contribution" + (expanded ? " expanded" : "")}
            >
              {kind === "objective" ? (
                <div className="objectiveLabel">
                  <button
                    aria-expanded={expanded}
                    onClick={() => choose(expanded ? "" : item.id)}
                  >
                    <strong>{item.title}</strong>
                  </button>
                  <button
                    className="detailLink"
                    title={"Details zu " + item.title}
                    onClick={() => detail(item)}
                  >
                    <PanelRightOpen />
                  </button>
                </div>
              ) : (
                <button onClick={() => detail(item)}>
                  <strong>{item.title}</strong>
                  <ChevronRight />
                </button>
              )}
              {kind === "kpi" && (
                <p>
                  {item.data.value ?? "–"} {item.data.measure}
                  {item.data.target != null &&
                    " · Ziel " +
                      item.data.target +
                      " " +
                      (item.data.measure ?? "")}{" "}
                  ·{" "}
                  {item.data.level ? (
                    <StageLabel item={item} />
                  ) : (
                    item.data.category || "Kennzahl"
                  )}
                </p>
              )}
              {kind !== "impact" && (
                <div className="mapStatus">
                  <QuickStatus item={item} />
                </div>
              )}
              {kind === "objective" && (
                <>
                  <button
                    className="reveal"
                    aria-expanded={expanded}
                    onClick={() => choose(expanded ? "" : item.id)}
                  >
                    <Bar v={score(item)} />
                    <span>
                      {children.length}{" "}
                      {children.length === 1 ? "Beitrag" : "Beiträge"}{" "}
                      {expanded ? <ChevronUp /> : <ChevronDown />}
                    </span>
                  </button>
                  <div className="unfold" inert={!expanded}>
                    <div>
                      <div className="childRows">
                        {children.map((c) => (
                          <button key={c.id} onClick={() => detail(c)}>
                            <small>
                              {kinds[c.kind]} <StageLabel item={c} />
                            </small>
                            {c.title}
                            {c.kind === "kr" && (
                              <p>
                                {c.data.value ?? "–"} von {c.data.target}{" "}
                                {c.data.measure}
                              </p>
                            )}
                          </button>
                        ))}
                        <div className="inline">
                          Schlüsselergebnis
                          <Add kind="kr" parent={item} /> Maßnahme
                          <Add kind="project" parent={item} />
                        </div>
                      </div>
                    </div>
                  </div>
                </>
              )}
            </div>
          );
        })}
      </div>
    );
  }
  return (
    <div className="focused">
      <Branches>
        <div className="branch">
          {group("decision", "Entscheidungen", Gavel)}
          {group("project", "Maßnahmen", Layers)}
        </div>
        <div className="branch">{group("objective", "Arbeitsziele", Flag)}</div>
        <div className="branch">
          {group("kpi", "Kennzahlen", ChartNoAxesCombined)}
          {group("impact", "Wirkungsziele", Orbit)}
        </div>
      </Branches>
    </div>
  );
}
export function StrategyMap({ setList }: { setList: (v: boolean) => void }) {
  const { active, pillars, filtered, detail, filters, view, changeView } =
    useApp();
  const focus = view.target,
    mode = view.impact ? "Wirkung" : "Strategie";
  const setMode = (next: string) => changeView({ impact: next === "Wirkung" });
  const { tree, change } = useBranchMotion(focus?.root + "/" + focus?.goal);
  function setFocus(next?: MapTarget) {
    change(() => changeView({ target: next }));
  }
  const context = new Set(
    filtered.flatMap((i) => [i.id, ...ancestors(i, active)]),
  );
  const goals = active.filter((i) => i.kind === "goal" && context.has(i.id));

  const impact = mode === "Wirkung";
  const roots = impact
    ? active.filter((i) => i.kind === "impact" && context.has(i.id))
    : pillars;
  const current =
    !impact &&
    focus &&
    roots.some((r) => r.id === focus.root) &&
    goals.find((g) => g.id === focus.goal && g.links.includes(focus.root));
  const size = roots.reduce(
    (n, r) =>
      n +
      (impact
        ? 1
        : Math.max(1, goals.filter((g) => g.links.includes(r.id)).length)),
    0,
  );
  useEffect(() => {
    if (!current) return;
    function close(e: KeyboardEvent) {
      if (
        e.key === "Escape" &&
        !document.querySelector('[role="dialog"], [role="menu"]')
      )
        setFocus(undefined);
    }
    document.addEventListener("keydown", close);
    return () => document.removeEventListener("keydown", close);
  }, [current]);
  const tools = (
    <>
      {current ? (
        <button className="link" onClick={() => setFocus(undefined)}>
          <ArrowLeft />
          Alle Handlungsfelder
        </button>
      ) : (
        <button
          className="btn flat perspective"
          aria-pressed={impact}
          onClick={() => setMode(impact ? "Strategie" : "Wirkung")}
        >
          <Orbit />
          Wirkungskarte
        </button>
      )}
    </>
  );

  return (
    <MapStage
      reset={mode + JSON.stringify(filters)}
      focus={current ? focus?.root + ":" + current.id : undefined}
      list={false}
      impact={impact}
      onStrategy={() => setMode("Strategie")}
      setList={setList}
      tools={tools}
    >
      {impact && <ImpactChain />}
      <div
        ref={tree}
        className={"treeRoot strategyTree" + (current ? " hasFocus" : "")}
        style={{ "--columns": Math.max(size, 1) } as CSSProperties}
      >
        <Vision />
        {roots.length ? (
          <Branches>
            {roots.map((item) => {
              const children = impact
                ? filtered.filter(
                    (i) =>
                      i.links.includes(item.id) &&
                      ["project", "kpi", "observation", "objective"].includes(
                        i.kind,
                      ),
                  )
                : goals.filter((i) => i.links.includes(item.id));
              return (
                <div
                  key={item.id}
                  className={
                    "branch fieldBranch" +
                    (current && focus?.root === item.id ? " selectedField" : "")
                  }
                  style={
                    {
                      "--slots": impact ? 1 : Math.max(1, children.length),
                    } as CSSProperties
                  }
                >
                  <div className="mapNode pillarNode">
                    <button onClick={() => detail(item)}>
                      {impact ? <Orbit /> : <FieldIcon item={item} />}
                      <span className="fieldBody">
                        <small>
                          {impact ? (
                            <StageLabel item={item} />
                          ) : (
                            kinds[item.kind]
                          )}
                        </small>
                        <strong>{item.title}</strong>
                        <MapUnit item={item} />
                      </span>
                    </button>
                    <Add kind={impact ? "kpi" : "goal"} parent={item} />
                  </div>
                  {!impact && children.length > 0 && (
                    <Branches>
                      {children.map((goal) => {
                        const selected =
                          !!current &&
                          focus?.root === item.id &&
                          goal.id === current.id;
                        return (
                          <div
                            key={goal.id}
                            className={
                              "branch goalBranch" +
                              (selected ? " selectedGoal" : "")
                            }
                          >
                            <Goal
                              item={goal}
                              fieldUnit={item.unit}
                              selected={selected}
                              focus={() =>
                                setFocus(
                                  selected
                                    ? undefined
                                    : { root: item.id, goal: goal.id },
                                )
                              }
                            />
                            {selected && (
                              <Contributions
                                goal={goal}
                                objective={focus?.objective}
                              />
                            )}
                          </div>
                        );
                      })}
                    </Branches>
                  )}
                  {impact && (
                    <div className="impactEntries mapNode">
                      {children.length ? (
                        children.map((child) => (
                          <button
                            className="nodeContent"
                            key={child.id}
                            onClick={() => detail(child)}
                          >
                            <small>
                              {kinds[child.kind]} <StageLabel item={child} />
                            </small>
                            <strong>{child.title}</strong>
                          </button>
                        ))
                      ) : (
                        <Empty />
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </Branches>
        ) : (
          <Empty>
            {impact
              ? "Keine Wirkungsziele für diese Auswahl."
              : "Keine Handlungsfelder für diese Auswahl. Über das Plus an der Vision kannst du beginnen."}
          </Empty>
        )}
      </div>
    </MapStage>
  );
}
