import { useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Compass,
  Target,
  Plus,
  PenLine,
  Gavel,
  Layers,
  ChartNoAxesCombined,
  Orbit,
  Flag,
  ChevronRight,
  type LucideIcon,
} from "lucide-react";
import { ancestors, kinds, type Entry, type Kind } from "../shared/domain";
import { useApp, FieldIcon, Avatar, Bar, Badge, Drop, Empty } from "./lib";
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
function Goal({ item, focus }: { item: Entry; focus: () => void }) {
  const { name, score, group, detail, filtered, active } = useApp();
  const count = group(item).length;
  const entries = filtered.filter((r) => ancestors(r, active).has(item.id));
  const badges: [Kind, LucideIcon, string][] = [
    ["decision", Gavel, "Entscheidungen"],
    ["project", Layers, "Initiativen"],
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
          <strong>{item.title}</strong>
          <Bar v={score(item)} />
          <div className="nodeMeta">
            <Avatar name={name(item.owner)} />
            <span>{name(item.owner)}</span>
          </div>
        </button>
        <button className="goalExpand" onClick={focus}>
          <span>
            {count} {count === 1 ? "Objective" : "Objectives"}
          </span>
          <ArrowRight />
        </button>
      </div>
      <button
        aria-label={"Beiträge zu " + item.title}
        className="mapNode contributions"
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
    </>
  );
}
function Contributions({ goal, back }: { goal: Entry; back: () => void }) {
  const { filtered, active, detail, score } = useApp();
  const [selected, choose] = useState<string>();
  const rows = filtered.filter((i) => ancestors(i, active).has(goal.id));
  const objectives = rows.filter((i) => i.kind === "objective");
  const chosen = selected ?? objectives[0]?.id;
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
            <div key={item.id} className="contribution">
              <button onClick={() => detail(item)}>
                <strong>{item.title}</strong>
                <ChevronRight />
              </button>
              {kind === "kpi" && (
                <p>
                  {item.data.value ?? "–"} {item.data.measure} ·{" "}
                  {item.data.level || item.data.category || "Kennzahl"}
                </p>
              )}
              {kind === "decision" && <Badge s={item.status} />}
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
                  {expanded && (
                    <div className="childRows">
                      {children.map((c) => (
                        <button key={c.id} onClick={() => detail(c)}>
                          <small>{kinds[c.kind]}</small>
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
                        Key Result
                        <Add kind="kr" parent={item} /> Initiative
                        <Add kind="project" parent={item} />
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          );
        })}
      </div>
    );
  }
  return (
    <div className="treeRoot focused">
      <div className="mapNode focusTitle">
        <button className="icon" title="Alle Handlungsfelder" onClick={back}>
          <ArrowLeft />
        </button>
        <button onClick={() => detail(goal)}>
          <small>Strategisches Ziel</small>
          <strong>{goal.title}</strong>
        </button>
        <Badge s={goal.status} />
      </div>
      <Branches>
        <div className="branch">
          {group("decision", "Entscheidungen", Gavel)}
          {group("project", "Initiativen", Layers)}
        </div>
        <div className="branch">{group("objective", "Objectives", Flag)}</div>
        <div className="branch">
          {group("kpi", "Kennzahlen", ChartNoAxesCombined)}
          {group("impact", "Wirkungsziele", Orbit)}
        </div>
      </Branches>
    </div>
  );
}
export function StrategyMap({ setList }: { setList: (v: boolean) => void }) {
  const { active, pillars, filtered, detail, filters } = useApp();
  const [focus, setFocus] = useState(""),
    [mode, setMode] = useState<"Strategie" | "Wirkung">("Strategie");
  const context = new Set(
    filtered.flatMap((i) => [i.id, ...ancestors(i, active)]),
  );
  const goals = active.filter((i) => i.kind === "goal" && context.has(i.id));
  const current = goals.find((i) => i.id === focus);
  const impact = mode === "Wirkung";
  const roots = impact
    ? active.filter((i) => i.kind === "impact" && context.has(i.id))
    : pillars;
  const tools = (
    <>
      {current ? (
        <button className="link" onClick={() => setFocus("")}>
          <ArrowLeft />
          Alle Handlungsfelder
        </button>
      ) : (
        <Drop
          variant="flat"
          label={mode}
          items={(["Strategie", "Wirkung"] as const).map((v) => [
            v,
            () => setMode(v),
            v === mode,
          ])}
        />
      )}
    </>
  );

  return (
    <MapStage
      reset={mode + focus + JSON.stringify(filters)}
      list={false}
      setList={setList}
      tools={tools}
    >
      {current ? (
        <Contributions
          key={current.id}
          goal={current}
          back={() => setFocus("")}
        />
      ) : (
        <div className="treeRoot">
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
                  <div key={item.id} className="branch">
                    <div className="mapNode pillarNode">
                      <button onClick={() => detail(item)}>
                        {impact ? <Orbit /> : <FieldIcon item={item} />}
                        <span>
                          <small>{kinds[item.kind]}</small>
                          <strong>{item.title}</strong>
                        </span>
                      </button>
                      <Add kind={impact ? "kpi" : "goal"} parent={item} />
                    </div>
                    {!impact && children.length > 0 && (
                      <Branches>
                        {children.map((goal) => (
                          <div key={goal.id} className="branch">
                            <Goal item={goal} focus={() => setFocus(goal.id)} />
                          </div>
                        ))}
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
                              <small>{kinds[child.kind]}</small>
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
      )}
    </MapStage>
  );
}
