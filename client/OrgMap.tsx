import { useState } from "react";
import {
  Building2,
  ChevronDown,
  ChevronUp,
  FileInput,
  House,
  Network,
  Plus,
  Users,
} from "lucide-react";
import type { Unit } from "../shared/domain";
import { useApp, Avatar } from "./lib";
import { Branches, MapStage } from "./MapStage";
export function OrgMap({ setList }: { setList: (value: boolean) => void }) {
  const { state, open, name } = useApp();
  const [fold, collapse] = useState<Set<string>>(new Set());
  const roots = state.units.filter((u) => !u.parent || !state.access[u.parent]);
  function node(u: Unit, level: number): React.ReactNode {
    const children = state.units.filter((c) => c.parent === u.id);
    const members = state.memberships.filter(
      (m) =>
        m.unit === u.id && state.people.find((p) => p.id === m.person)?.active,
    );
    const lead = members.find(
      (m) => m.role === "manager" || m.role === "admin",
    );
    const Icon = level === 0 ? Building2 : level === 1 ? Network : House;
    const hidden = fold.has(u.id);
    return (
      <div key={u.id} className="branch">
        <div className={"mapNode orgNode level" + Math.min(2, level)}>
          <button
            className="nodeContent"
            onClick={() =>
              open(
                state.admin
                  ? { mode: "unit", id: u.id }
                  : {
                      mode: "list",
                      title: u.name,
                      ids: state.items
                        .filter((i) => i.unit === u.id && !i.archived)
                        .map((i) => i.id),
                    },
              )
            }
          >
            <small>
              <Icon />
              {level === 0
                ? "Organisation"
                : children.length
                  ? "Bereich"
                  : "Einheit"}
              <span className="grow" />
              <Users />
              {members.length}
            </small>
            <strong>{u.name}</strong>
            {lead && (
              <div className="nodeMeta">
                <Avatar name={name(lead.person)} />
                {name(lead.person)}
              </div>
            )}
          </button>
          {!!children.length && (
            <button
              className="fold"
              aria-expanded={!hidden}
              onClick={() => {
                const next = new Set(fold);
                if (hidden) next.delete(u.id);
                else next.add(u.id);
                collapse(next);
              }}
            >
              {children.length}{" "}
              {children.length === 1 ? "Untereinheit" : "Untereinheiten"}
              {hidden ? <ChevronDown /> : <ChevronUp />}
            </button>
          )}
          {state.admin && (
            <button
              className="mapAdd"
              title={"Untereinheit von " + u.name + " anlegen"}
              onClick={() => open({ mode: "unit", parent: u.id })}
            >
              <Plus />
            </button>
          )}
        </div>
        {!hidden && !!children.length && (
          <Branches>{children.map((c) => node(c, level + 1))}</Branches>
        )}
      </div>
    );
  }
  return (
    <MapStage
      reset="org"
      org
      list={false}
      setList={setList}
      tools={
        <>
          <h2 className="orgCaption">Organisationseinheiten</h2>
          {state.admin && (
            <>
              <button className="btn" onClick={() => open({ mode: "orgado" })}>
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
      <div className="forest">{roots.map((u) => node(u, 0))}</div>
    </MapStage>
  );
}
