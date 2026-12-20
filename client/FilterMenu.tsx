import { useState } from "react";
import { Popover } from "@mui/material";
import {
  Building2,
  Check,
  ChevronDown,
  CircleDot,
  Layers,
  Orbit,
  SlidersHorizontal,
  UserRound,
} from "lucide-react";
import { states } from "../shared/domain";
import { initial, useApp } from "./lib";
import { visibleLevels } from "./ImpactChain";

type Field = "unit" | "pillar" | "status" | "level";
export default function FilterMenu() {
  const { filters } = useApp();
  const [anchor, set] = useState<HTMLButtonElement | null>(null);
  const count = [
    filters.unit,
    filters.pillar,
    filters.status,
    filters.level,
    filters.mine,
  ].filter(Boolean).length;
  return (
    <>
      <button
        className={"btn filterToggle" + (count || anchor ? " on" : "")}
        aria-label="Filter"
        aria-expanded={!!anchor}
        aria-haspopup="dialog"
        onClick={(e) => set(e.currentTarget)}
      >
        <SlidersHorizontal /> Filter{count > 0 && <b>{count}</b>}
        <ChevronDown />
      </button>
      {anchor && (
        <Popover
          open
          anchorEl={anchor}
          onClose={() => set(null)}
          anchorOrigin={{
            horizontal: "right",
            vertical: anchor.offsetHeight + 6,
          }}
          transformOrigin={{ horizontal: "right", vertical: "top" }}
          slotProps={{
            paper: {
              className: "filterMenu",
              role: "dialog",
              "aria-label": "Filter",
            },
          }}
        >
          <FilterOptions close={() => set(null)} />
        </Popover>
      )}
    </>
  );
}

function FilterOptions({ close }: { close: () => void }) {
  const { filters, setFilters, state, active, hasResources } = useApp();
  const [draft, update] = useState(filters);
  const [expanded, expand] = useState<{
    field: Field;
    trigger: HTMLButtonElement;
  }>();
  const [query, search] = useState("");
  const fields: {
    key: Field;
    label: string;
    icon: typeof Building2;
    options: [string, string][];
  }[] = [
    {
      key: "unit",
      label: "Organisationseinheit",
      icon: Building2,
      options: state.units.map((u) => [u.id, u.name]),
    },
    {
      key: "pillar",
      label: "Handlungsfeld",
      icon: Layers,
      options: active
        .filter((i) => i.kind === "pillar")
        .map((i) => [i.id, i.title]),
    },
    {
      key: "status",
      label: "Zielstatus",
      icon: CircleDot,
      options: states.map((s) => [s, s]),
    },
    {
      key: "level",
      label: "Wirkungsebene",
      icon: Orbit,
      options: visibleLevels(hasResources || filters.level === "Input").map(
        ([level, title]) => [level, title + " (" + level + ")"],
      ),
    },
  ];
  return (
    <>
      <div className="filterFields">
        {fields.map(({ key, label, icon: Icon, options }) => {
          const open = expanded?.field === key;
          const selected = options.find(([id]) => id === draft[key])?.[1];
          const found = options.filter(([, name]) =>
            name.toLowerCase().includes(query.trim().toLowerCase()),
          );
          return (
            <div key={key}>
              <button
                className="filterRow"
                aria-expanded={open}
                aria-label={label}
                aria-description={selected || "Alle"}
                onClick={(e) => {
                  expand(
                    open ? undefined : { field: key, trigger: e.currentTarget },
                  );
                  search("");
                }}
              >
                <Icon />
                <span>{label}</span>
                <small title={selected}>{selected || "Alle"}</small>
                <ChevronDown />
              </button>
              {open && (
                <div className="filterChoices" role="group" aria-label={label}>
                  {options.length > 8 && (
                    <input
                      autoFocus
                      type="search"
                      placeholder="Suchen …"
                      aria-label={label + " suchen"}
                      value={query}
                      onChange={(e) => search(e.target.value)}
                    />
                  )}
                  {[["", "Alle"], ...found].map(([id, name]) => (
                    <button
                      key={id}
                      aria-pressed={draft[key] === id}
                      onClick={() => {
                        update({ ...draft, [key]: id });
                        expand(undefined);
                        search("");
                        expanded.trigger.focus();
                      }}
                    >
                      {name}
                      {draft[key] === id && <Check />}
                    </button>
                  ))}
                  {!found.length && query && <small>Keine Treffer</small>}
                </div>
              )}
            </div>
          );
        })}
        <label className="filterRow">
          <UserRound />
          <span>Nur meine Verantwortlichkeiten</span>
          <input
            type="checkbox"
            checked={draft.mine}
            onChange={(e) => update({ ...draft, mine: e.target.checked })}
          />
        </label>
      </div>
      <div className="filterActions">
        <button
          className="btn flat"
          onClick={() => {
            setFilters({ ...initial, period: filters.period });
            close();
          }}
        >
          Zurücksetzen
        </button>
        <button
          className="btn primary"
          onClick={() => {
            setFilters(draft);
            close();
          }}
        >
          Anwenden
        </button>
      </div>
    </>
  );
}
