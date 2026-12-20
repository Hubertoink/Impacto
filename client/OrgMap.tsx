import { Planning } from "./Planning";
import { useState, type CSSProperties } from "react";
import {
  Landmark,
  ChevronDown,
  ChevronUp,
  FileInput,
  House,
  Network,
  Plus,
  MessageSquareText,
  Compass,
  Layers,
  MonitorPlay,
  GraduationCap,
  Trees,
  Folder,
  Briefcase,
  Flag,
  Workflow,
  PenLine,
  GitFork,
} from "lucide-react";
import { below, unitIds, type Unit } from "../shared/domain";
import { colors, compareCards, type Appearance } from "../shared/orgado";
import { useApp } from "./lib";
import { Branches, MapStage } from "./MapStage";

const symbols = {
  Abteilung: Landmark,
  Sachgebiet: Network,
  Stabsstelle: Workflow,
  Referat: Briefcase,
  Jugendhaus: House,
  Jugendtreff: MessageSquareText,
  Fachstelle: Compass,
  Querschnittsaufgabe: Layers,
  Medienpädagogik: MonitorPlay,
  Bildungsangebot: GraduationCap,
  "Mobiles Angebot": Compass,
  Spielplatz: Trees,
  Projekt: Flag,
  Team: Network,
  Angebot: Layers,
  "Sonstige Einheit": Folder,
};
const fills = { Dezentral: "#566993", Zentral: "#41485b", Gemischt: "#6a617d" };
function cardStyle({ color, scope = "Dezentral" }: Appearance, type: string) {
  const dark = color
    ? Object.keys(colors).indexOf(color) < 6
    : ["Abteilung", "Sachgebiet"].includes(type);
  const fill = color
    ? colors[color]
    : type === "Abteilung"
      ? "#252833"
      : type === "Sachgebiet"
        ? fills[scope]
        : "#e9edf4";
  return { background: fill, color: dark ? "#fff" : "#202839" };
}

export function OrgMap({ setList }: { setList: (value: boolean) => void }) {
  const { state, open } = useApp();
  const { view, changeView, close } = useApp();
  const [fold, collapse] = useState<Set<string>>(new Set());
  const [drag, pick] = useState<Unit>(),
    [target, over] = useState<string>(),
    [showVK, toggleVK] = useState(true);
  const roots = state.units.filter((u) => !u.parent || !state.access[u.parent]);
  const groups = new Map<string, Unit[]>();
  for (const u of state.units) {
    if (!u.parent) continue;
    if (!groups.has(u.parent)) groups.set(u.parent, []);
    groups.get(u.parent)!.push(u);
  }
  for (const children of groups.values()) {
    children.sort(compareCards);
  }
  const childrenOf = (id: string) => groups.get(id) ?? [];
  const blocked = drag ? below(state.units, drag.id) : new Set();
  const totals = new Map<string, number>();
  function sum(u: Unit) {
    let total = u.display?.vk;
    for (const child of childrenOf(u.id)) {
      const value = sum(child);
      if (value !== undefined) total = (total ?? 0) + value;
    }
    if (total !== undefined) totals.set(u.id, total);
    return total;
  }
  roots.forEach(sum);
  function lateral(c: Unit) {
    return (
      c.display?.type === "Stabsstelle" &&
      c.display.staffLayout !== "line" &&
      roots.some((r) => !r.parent && r.id === c.parent)
    );
  }
  function node(u: Unit, level: number, staff = false): React.ReactNode {
    const children = childrenOf(u.id);
    const side = level === 0 ? children.filter(lateral) : [];
    const columns =
      level === 0 ? children.filter((c) => !lateral(c)) : children;
    const display = u.display ?? {};
    const type =
      display.type ??
      (!u.parent
        ? "Abteilung"
        : level === 1
          ? "Sachgebiet"
          : "Sonstige Einheit");
    const Icon = symbols[type];
    const hidden = fold.has(u.id);
    const canDrop = !!drag && !blocked.has(u.id) && u.id !== drag.parent;
    const vk = totals.get(u.id);
    const caption = ["Stabsstelle", "Referat"].includes(type)
      ? [type, display.code].filter(Boolean).join(" · ")
      : display.code ||
        (type === "Abteilung"
          ? "Abteilungsleitung"
          : type === "Sachgebiet"
            ? "Sachgebiet"
            : "");
    const editable = state.admin;
    return (
      <div
        key={u.id}
        className={staff ? "staffEntry" : level < 2 ? "branch" : "stackEntry"}
      >
        <div
          className={
            "mapNode orgNode level" +
            Math.min(2, level) +
            (target === u.id ? " docking" : "") +
            (drag === u ? " dragging" : "")
          }
          style={cardStyle(display, type)}
          onDragOver={(e) => {
            if (canDrop) {
              e.preventDefault();
              e.dataTransfer.dropEffect = "move";
              over(u.id);
            }
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null))
              over(undefined);
          }}
          onDrop={(e) => {
            e.preventDefault();
            if (canDrop && drag && editable)
              open({ mode: "unit", id: drag.id, parent: u.id });
            pick(undefined);
            over(undefined);
          }}
        >
          <button
            className="nodeContent"
            title={
              u.name +
              " · " +
              (type === "Team" ? "Organisationseinheit" : type) +
              (editable ? " bearbeiten" : "")
            }
            draggable={editable && !!u.parent}
            onDragStart={(e) => {
              e.dataTransfer.setData("text/plain", u.id);
              e.dataTransfer.effectAllowed = "move";
              pick(u);
            }}
            onDragEnd={() => {
              pick(undefined);
              over(undefined);
            }}
            onClick={() =>
              open(
                editable
                  ? { mode: "unit", id: u.id }
                  : {
                      mode: "list",
                      title: u.name,
                      ids: state.items
                        .filter((i) => unitIds(i).includes(u.id) && !i.archived)
                        .map((i) => i.id),
                    },
              )
            }
          >
            {showVK && vk !== undefined && (
              <span
                className="vkTag"
                title="Einschließlich sichtbarer Untereinheiten"
              >
                {children.some((c) => totals.has(c.id)) ? "Σ " : ""}
                {vk.toLocaleString("de-DE", { maximumFractionDigits: 4 })} VK
              </span>
            )}
            {type !== "Sachgebiet" && <Icon />}
            <span>
              {caption && <small>{caption}</small>}
              <strong>{u.name}</strong>
            </span>
            {editable && <PenLine className="orgEdit" />}
          </button>
          {!!children.length && (
            <button
              className="fold"
              aria-expanded={!hidden}
              title={(hidden ? "Einblenden" : "Ausblenden") + " · " + u.name}
              onClick={() => {
                const next = new Set(fold);
                if (hidden) next.delete(u.id);
                else next.add(u.id);
                collapse(next);
              }}
            >
              {hidden && children.length}
              {hidden ? <ChevronDown /> : <ChevronUp />}
            </button>
          )}
          {editable && (
            <button
              className="mapAdd"
              title={"Untereinheit von " + u.name + " anlegen"}
              onClick={() => open({ mode: "unit", parent: u.id })}
            >
              <Plus />
            </button>
          )}
        </div>
        {!hidden &&
          !!children.length &&
          (level === 0 ? (
            <>
              {side.length > 0 && (
                <div
                  className={"staffLine" + (columns.length ? "" : " staffOnly")}
                >
                  {side.map((c) => node(c, 1, true))}
                </div>
              )}
              {columns.length > 0 && (
                <Branches>{columns.map((c) => node(c, level + 1))}</Branches>
              )}
            </>
          ) : (
            <div className="orgStack">
              {children.map((c) => node(c, level + 1))}
            </div>
          ))}
      </div>
    );
  }
  return (
    <>
      {view.planning && state.admin && <Planning close={close} />}
      <MapStage
        reset="org"
        org
        list={false}
        setList={setList}
        tools={
          <>
            <h2 className="orgCaption">Organisationseinheiten</h2>
            <button
              className="btn vkSwitch"
              title="Vollzeitkräfte anzeigen"
              aria-pressed={showVK}
              onClick={() => toggleVK(!showVK)}
            >
              VK
            </button>
            {state.admin && (
              <>
                <button
                  className="btn"
                  onClick={() => changeView({ planning: true })}
                >
                  <GitFork />
                  Planung mit OrgadO
                </button>
                <button
                  className="btn"
                  onClick={() => open({ mode: "orgado" })}
                >
                  <FileInput />
                  Aus OrgadO
                </button>
                <button
                  className="btn primary"
                  onClick={() => open({ mode: "unit" })}
                >
                  <Plus />
                  Einheit anlegen
                </button>
              </>
            )}
          </>
        }
      >
        <div
          className="forest"
          style={
            {
              "--units":
                roots.reduce(
                  (n, r) =>
                    n +
                    Math.max(
                      1,
                      childrenOf(r.id).filter((c) => !lateral(c)).length,
                    ),
                  0,
                ) || 1,
            } as CSSProperties
          }
        >
          {roots.map((u) => node(u, 0))}
        </div>
        {state.admin && (
          <div className="orgTip">
            Klicken zum Bearbeiten · Zum Verschieben auf eine andere Einheit
            ziehen
          </div>
        )}
      </MapStage>
    </>
  );
}
