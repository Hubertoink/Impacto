import { Building2, Plus } from "lucide-react";
import { kinds, type Entry, type Kind } from "../shared/domain";
import { useApp } from "./lib";
export function Add({
  kind,
  parent,
  caption,
}: {
  kind: Kind;
  parent?: Entry;
  caption?: string;
}) {
  const { open, state } = useApp();
  if (
    !Object.values(state.access).some((role) =>
      ["pillar", "goal", "decision"].includes(kind)
        ? ["admin", "manager"].includes(role)
        : role !== "reader",
    )
  )
    return null;
  const label = (caption ?? kinds[kind]) + " hinzufügen";
  return (
    <button
      className={caption ? "mapAdd withCaption" : "mapAdd"}
      aria-label={label}
      title={label}
      onClick={() => open({ mode: "new", kind, parent: parent?.id })}
    >
      <Plus />
      {caption}
    </button>
  );
}
export function MapUnit({ item }: { item: Entry }) {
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
