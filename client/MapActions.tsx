import {
  Building2,
  Plus,
  Flag,
  Layers,
  ChartNoAxesCombined,
} from "lucide-react";
import { ownerIds, kinds, type Entry, type Kind } from "../shared/domain";
import { Avatar, useApp, Drop } from "./lib";
export function ImpactAdd({ parent }: { parent: Entry }) {
  const { open, state } = useApp();
  if (!Object.values(state.access).some((role) => role !== "reader"))
    return null;
  const choices = [
    ["objective", Flag],
    ["project", Layers],
    ["kpi", ChartNoAxesCombined],
  ] as const;
  return (
    <Drop
      label={<Plus />}
      arrow={false}
      variant="mapAdd impactAdd"
      menuClass="impactChoices"
      title={"Beitrag hinzufügen · " + parent.title}
      items={choices.map(([kind, Icon]) => [
        <>
          <Icon />
          {kinds[kind]}
        </>,
        () => open({ mode: "new", kind, parent: parent.id }),
      ])}
    />
  );
}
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
export function MapOwners({
  item,
  showNames = false,
}: {
  item: Entry;
  showNames?: boolean;
}) {
  const { owners } = useApp();
  const ids = ownerIds(item);
  const names = owners(item);
  const label = "Verantwortlich · " + names;
  return (
    <span className="mapOwners" role="img" aria-label={label} title={label}>
      {ids.slice(0, 2).map((id) => (
        <Avatar key={id} id={id} />
      ))}
      {ids.length > 2 && <span className="moreOwners">+{ids.length - 2}</span>}
      {showNames && <span className="ownerNames">{names}</span>}
    </span>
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
