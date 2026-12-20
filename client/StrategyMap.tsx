import { GoalProjects } from "./GoalProjects";
import { Add, MapUnit } from "./MapActions";
import { coverOf } from "./Media";
import { GoalDetail, GoalHeader } from "./GoalDetail";
import { ImpactChain, StageLabel } from "./ImpactChain";
import { useEffect, type ReactNode, type CSSProperties } from "react";
import {
  ChevronsUp,
  ArrowRight,
  Compass,
  Target,
  PenLine,
  Gavel,
  ChartNoAxesCombined,
  Orbit,
  type LucideIcon,
} from "lucide-react";
import { ancestors, kinds, type Entry, type Kind } from "../shared/domain";
import { useApp, FieldIcon, Avatar, Bar, Empty, Drop } from "./lib";
import { useBranchMotion } from "./useBranchMotion";
import type { MapTarget } from "./lib";
import { Branches, MapStage } from "./MapStage";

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
          <Compass /> Vision {state.admin && <PenLine />}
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

function FieldCard({ item }: { item: Entry }) {
  const { state, detail } = useApp();
  const impact = item.kind === "impact";
  const image = !impact && coverOf(item, state.tenant.demo);
  return (
    <div className="mapNode pillarNode">
      <button onClick={() => detail(item)}>
        {image && (
          <span className="fieldBackdrop" aria-hidden="true">
            <img src={image} alt="" />
          </span>
        )}
        {impact ? <Orbit /> : <FieldIcon item={item} />}
        <span className="fieldBody">
          <small>
            {impact ? <StageLabel item={item} /> : kinds[item.kind]}
          </small>
          <strong>{item.title}</strong>
          <MapUnit item={item} />
        </span>
      </button>
      <Add kind={impact ? "kpi" : "goal"} parent={item} />
    </div>
  );
}
function Goal({
  item,
  field,
  expanded,
  switcher,
  focus,
}: {
  field: Entry;
  expanded: boolean;
  switcher?: ReactNode;
  item: Entry;
  focus: () => void;
}) {
  const { owners, score, group, detail, filtered, active } = useApp();
  const objectives = group(item);
  const count = objectives.length;
  const entries = filtered.filter((r) => ancestors(r, active).has(item.id));
  const badges: [Kind, LucideIcon, string][] = [
    ["decision", Gavel, "Entscheidungen"],
    ["kpi", ChartNoAxesCombined, "Kennzahlen"],
  ];
  return (
    <>
      <div className="mapNode goalNode">
        {expanded ? (
          <GoalHeader goal={item} field={field} objectives={objectives} />
        ) : (
          <button className="nodeContent" onClick={() => detail(item)}>
            <small>
              <Target />
              Strategisches Ziel
            </small>
            <strong>
              {item.title}
              {(item.unit !== field.unit || !!item.extraUnits?.length) && (
                <MapUnit item={item} />
              )}
            </strong>
            <Bar v={score(item)} />
            <div className="nodeMeta">
              <Avatar id={item.owner} />
              <span title={owners(item)}>{owners(item)}</span>
            </div>
          </button>
        )}
        <div className="goalFoot">
          <button
            className="goalExpand"
            aria-expanded={expanded}
            onClick={focus}
          >
            <span>
              {count} {count === 1 ? "Arbeitsziel" : "Arbeitsziele"}
            </span>
            <ArrowRight />
          </button>
          {expanded && <Add kind="objective" parent={item} />}
          {switcher}
        </div>
      </div>
      {expanded ? (
        <GoalDetail goal={item} />
      ) : (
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
      )}
    </>
  );
}
export function StrategyMap({ setList }: { setList: (v: boolean) => void }) {
  const { active, pillars, filtered, detail, filters, view, changeView } =
    useApp();
  const focus = view.target,
    mode = view.impact ? "Wirkung" : "Strategie";
  const setMode = (next: string) => changeView({ impact: next === "Wirkung" });

  function setFocus(next?: MapTarget) {
    if (next && next.root === focus?.root && next.goal === focus.goal) return;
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
  const field = current ? roots.find((r) => r.id === focus?.root) : undefined;
  const { tree, change } = useBranchMotion(
    current ? focus?.root + "/" + current.id : undefined,
  );
  const paths = field
    ? roots.flatMap((root) =>
        goals
          .filter((goal) => goal.links.includes(root.id))
          .map((goal) => ({ root, goal })),
      )
    : [];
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
          <ChevronsUp />
          Ziel einklappen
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

  const switcher = paths.length > 1 && (
    <Drop
      variant="goalSwitch"
      label="Ziel wechseln"
      menuClass="goalSwitchMenu"
      items={paths.map(({ root, goal }) => [
        <span>
          <small>{root.title}</small>
          {goal.title}
        </span>,
        () => setFocus({ root: root.id, goal: goal.id }),
        root === field && goal === current,
      ])}
    />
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
                    (item === field ? " selectedField" : "")
                  }
                  style={
                    {
                      "--slots": impact ? 1 : Math.max(1, children.length),
                    } as CSSProperties
                  }
                >
                  <FieldCard item={item} />
                  {!impact && children.length > 0 && (
                    <Branches>
                      {children.map((goal) => {
                        const expanded = item === field && goal === current;
                        return (
                          <div
                            key={goal.id}
                            className={
                              "branch goalBranch" +
                              (expanded ? " selectedGoal" : "")
                            }
                          >
                            <Goal
                              item={goal}
                              field={item}
                              expanded={expanded}
                              switcher={expanded ? switcher : undefined}
                              focus={() =>
                                setFocus(
                                  expanded
                                    ? undefined
                                    : { root: item.id, goal: goal.id },
                                )
                              }
                            />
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
