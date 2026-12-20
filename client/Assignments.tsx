import { useId, useState } from "react";
import { Building2, Plus, X } from "lucide-react";
import { ownerIds, unitIds, type Entry, type Unit } from "../shared/domain";
import { Avatar, useApp } from "./lib";

function Picker({
  people = false,
  choices,
  initial,
  fixed = false,
}: {
  people?: boolean;
  choices: { id: string; name: string; active?: boolean }[];
  initial: string[];
  fixed?: boolean;
}) {
  const [selected, setSelected] = useState(initial);
  const [open, toggle] = useState(false);
  const [query, search] = useState("");
  const id = useId();
  const label = people ? "Verantwortlich" : "Organisationseinheit";
  const options = choices.filter(
    (x) => x.active !== false && !selected.includes(x.id),
  );
  function change(button: HTMLButtonElement, next: string[]) {
    if (button.form) button.form.dataset.changed = "true";
    setSelected(next);
    toggle(false);
    search("");
  }
  function chip(key: string) {
    const item = choices.find((x) => x.id === key);
    return (
      <>
        {people ? <Avatar id={key} /> : <Building2 size={15} />}
        <span>
          {item?.name}
          {item?.active === false ? " (gesperrt)" : ""}
        </span>
      </>
    );
  }
  return (
    <div className="assignment" role="group" aria-labelledby={id}>
      <div className="assignLabel">
        <span id={id}>{label}</span>
        <button
          type="button"
          className="assignAdd"
          title={
            people ? "Person hinzufügen" : "Organisationseinheit hinzufügen"
          }
          aria-expanded={open}
          disabled={!options.length || selected.length >= 200}
          onClick={() => {
            toggle(!open);
            search("");
          }}
        >
          <Plus size={16} />
        </button>
      </div>
      <div className="assigned">
        {selected.map((key, i) => (
          <span className="assignedChip" key={key}>
            <input type="hidden" name={people ? "owner" : "unit"} value={key} />
            {chip(key)}
            {!(fixed && !i) && (
              <button
                type="button"
                title={choices.find((x) => x.id === key)?.name + " entfernen"}
                onClick={(e) => {
                  change(
                    e.currentTarget,
                    selected.filter((k) => k !== key),
                  );
                  if (selected.length === 1) toggle(true);
                }}
              >
                <X size={14} />
              </button>
            )}
          </span>
        ))}
      </div>
      {!people && (selected.length > 1 || open) && (
        <small>
          Die erste Einheit bestimmt die Zugriffsrechte. Weitere Einheiten
          zählen in Filtern und Berichten.
        </small>
      )}
      {open && (
        <div className="assignPick">
          <input
            type="search"
            autoFocus
            aria-label={label + " suchen"}
            placeholder="Suchen …"
            value={query}
            onChange={(e) => search(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") e.preventDefault();
              if (e.key === "Escape") {
                e.stopPropagation();
                toggle(false);
              }
            }}
          />
          <div>
            {options
              .filter((x) => x.name.toLowerCase().includes(query.toLowerCase()))
              .map((x) => (
                <button
                  type="button"
                  key={x.id}
                  onClick={(e) => change(e.currentTarget, [...selected, x.id])}
                >
                  {chip(x.id)}
                </button>
              ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function Assignments({
  item,
  units,
  linkedUnit,
}: {
  item?: Entry;
  units: Unit[];
  linkedUnit?: string;
}) {
  const { state, filters } = useApp();
  const first = [
    linkedUnit,
    filters.unit,
    units.find((u) => !u.parent)?.id,
    units[0]?.id,
  ].find((key) => units.some((u) => u.id === key))!;
  return (
    <div className="assignments">
      <Picker
        people
        choices={state.people}
        initial={item ? ownerIds(item) : [state.me]}
      />
      <Picker
        choices={state.units.filter(
          (u) => units.includes(u) || item?.extraUnits?.includes(u.id),
        )}
        initial={item ? unitIds(item) : [first]}
        fixed={!!item?.stato}
      />
    </div>
  );
}

export function readAssignments(form: FormData) {
  const [owner, ...extraOwners] = form.getAll("owner");
  const [unit, ...extraUnits] = form.getAll("unit");
  if (!owner || !unit)
    throw Error(
      "Bitte mindestens eine Person und eine Organisationseinheit auswählen.",
    );
  return { owner, unit, extraOwners, extraUnits };
}
