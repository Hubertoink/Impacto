import { derive, type Filters } from "../shared/workspace";
export { derive, deadline, type Filters } from "../shared/workspace";
import type { View } from "./useNavigation";
import { createContext, useContext, useState, type ReactNode } from "react";
import { Menu, MenuItem, Tooltip } from "@mui/material";
import {
  ChevronRight,
  Target,
  Flag,
  CheckCircle2,
  ChartNoAxesCombined,
  Orbit,
  Network,
  Eye,
  Gavel,
  MessagesSquare,
  GraduationCap,
  MapPinned,
  Users,
  Layers3,
  ChevronDown,
  Check,
  Plus,
  LucideIcon,
  Info,
} from "lucide-react";
import {
  type Entry,
  type State,
  type Kind,
  writable,
  defaultStage,
  kinds,
  states,
} from "../shared/domain";
export async function api<T = any>(
  path: string,
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const res = await fetch(
    "/api/" + path,
    body
      ? {
          method: "POST",
          signal,
          headers: { "Content-Type": "application/json", "X-ImpactO": "1" },
          body: JSON.stringify(body),
        }
      : {},
  );
  const result = await res.json();
  if (!res.ok) {
    if (res.status === 401 && path !== "login" && path !== "state")
      window.dispatchEvent(new Event("expired"));
    throw Error(result.error || "Anfrage fehlgeschlagen.");
  }
  return result;
}
export const year = new Date().getFullYear();
export const cycles = (y: number) => [
  String(y),
  ...[1, 2, 3, 4].map((q) => y + "-Q" + q),
];
export const labelPeriod = (s: string) =>
  s.includes("-") ? s.slice(5) + " " + s.slice(0, 4) : "Jahr " + s;
export const pages = [
  "Mein Bereich",
  "Übersicht",
  "Strategie",
  "Ziele",
  "Wirkung",
  "Kennzahlen",
  "Maßnahmen",
  "Berichte",
  "Entscheidungen",
  "Organisation",
  "Team",
] as const;
export type Page = (typeof pages)[number];
export { writable };
export const pageKinds: Partial<Record<Page, Kind[]>> = {
  Strategie: ["pillar", "goal"],
  Ziele: ["objective", "kr"],
  Wirkung: ["impact", "observation", "model"],
  Kennzahlen: ["kpi"],
  Maßnahmen: ["project"],
  Entscheidungen: ["decision"],
};
export type Panel = {
  mode:
    | "detail"
    | "edit"
    | "check"
    | "new"
    | "search"
    | "notifications"
    | "vision"
    | "orgado"
    | "stato"
    | "person"
    | "unit"
    | "tenant"
    | "help"
    | "avatar"
    | "password"
    | "history"
    | "audit"
    | "list";
  id?: string;
  kind?: Kind;
  title?: string;
  ids?: string[];
  query?: string;
  parent?: string;
};
export const initial: Filters = {
  unit: "",
  period: String(year),
  pillar: "",
  status: "",
  mine: false,
  level: "",
};
export type MapTarget = { root: string; goal: string; objective?: string };
export type Workspace = ReturnType<typeof derive> & {
  go: (page: Page, target?: MapTarget) => void;
  view: View;
  changeView: (patch: View) => void;
  setQuery: (query: string) => void;
  open: (panel: Panel) => void;
  close: () => void;
  detail: (item: Entry) => void;
  filters: Filters;
  setFilters: (f: Filters) => void;
  refresh: () => Promise<void>;
  notify: (msg: string) => void;
};
export const Ctx = createContext<Workspace>(null!);
export const useApp = () => useContext(Ctx);
export function OptionalFields({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <details className="optionalFields">
      <summary className="assignLabel">
        <span>{label}</span>
        <span className="assignAdd" aria-hidden="true">
          <Plus size={16} />
        </span>
        {hint && <small>{hint}</small>}
      </summary>
      {children}
    </details>
  );
}
export function Brand() {
  return (
    <div className="brand">
      <img width="34" height="34" alt="" src="/mark.svg" />
      ImpactO
    </div>
  );
}
export function Drop({
  label,
  items,
  variant = "",
  menuClass = "",
  arrow = true,
  title,
}: {
  label: ReactNode;
  items: [ReactNode, () => void, boolean?][];
  variant?: string;
  menuClass?: string;
  arrow?: boolean;
  title?: string;
}) {
  const [anchor, set] = useState<HTMLElement | null>(null);
  return (
    <>
      <button
        type="button"
        className={"btn " + variant}
        aria-label={title}
        aria-expanded={!!anchor}
        aria-haspopup="menu"
        onClick={(e) => set(e.currentTarget)}
      >
        {label}
        {arrow && <ChevronDown size={15} />}
      </button>
      <Menu
        anchorEl={anchor}
        open={!!anchor}
        onClose={() => set(null)}
        slotProps={{ paper: { className: "popup " + menuClass } }}
      >
        {items.map(([name, fn, selected], i) => (
          <MenuItem
            key={i}
            selected={selected}
            onClick={() => {
              set(null);
              fn();
            }}
          >
            {name}
            {selected && <Check size={15} />}
          </MenuItem>
        ))}
      </Menu>
    </>
  );
}
export function Create({ kind }: { kind?: Kind }) {
  const { open, state } = useApp();
  if (!Object.values(state.access).some((x) => x !== "reader")) return null;
  const make = (k: Kind) => open({ mode: "new", kind: k });
  const available = writable.filter(
    (k) =>
      !["pillar", "goal", "decision"].includes(k) ||
      Object.values(state.access).some((x) => x === "admin" || x === "manager"),
  );
  if (kind && !available.includes(kind)) return null;
  if (kind)
    return (
      <button className="btn primary" onClick={() => make(kind)}>
        <Plus />
        {kinds[kind]} erstellen
      </button>
    );
  return (
    <Drop
      label={
        <>
          <Plus />
          Erstellen
        </>
      }
      arrow={false}
      variant="primary"
      menuClass="createMenu"
      items={available.map((k) => {
        const stage = defaultStage(k);
        const selectable = k === "kr" || k === "kpi";
        return [
          <>
            {kinds[k]}
            {stage ? (
              <span className="stageLabel" data-stage={stage}>
                {stage}
              </span>
            ) : selectable ? (
              <small>Ebene wählbar</small>
            ) : null}
          </>,
          () => make(k),
        ];
      })}
    />
  );
}
export function Avatar({ id }: { id: string }) {
  const person = useApp().state.people.find((p) => p.id === id);
  if (person?.avatar)
    return <img alt="" className="avatar" src={person.avatar} />;
  const name = person?.name || "–";
  const letters = name
    .split(" ")
    .map((s) => s[0])
    .slice(0, 2)
    .join("");
  return (
    <span aria-hidden className={"avatar a" + (name.charCodeAt(0) % 6)}>
      {letters}
    </span>
  );
}
const icons: LucideIcon[] = [
  MessagesSquare,
  GraduationCap,
  MapPinned,
  Users,
  Layers3,
];
export function FieldIcon({ item }: { item: Entry }) {
  const n = Math.max(
    0,
    ["Beteilig", "Bildung", "Sozial", "Inklusion", "Qualität"].findIndex((p) =>
      item.title.startsWith(p),
    ),
  );
  const I = icons[n];
  return (
    <span className={"fieldIcon f" + n}>
      <I size={18} />
    </span>
  );
}
export function Badge({ s }: { s: Entry["status"] }) {
  return (
    <span className={"badge s" + states.indexOf(s)}>
      <i />
      {s}
    </span>
  );
}
export function Bar({ v }: { v: number | null }) {
  return v == null ? (
    <span className="muted">–</span>
  ) : (
    <div className="bar">
      <span>
        <i style={{ width: v + "%" }} />
      </span>
      {v} %
    </div>
  );
}
export function Hint({ text }: { text: string }) {
  return (
    <Tooltip title={text} arrow>
      <button className="icon info" aria-label={text}>
        <Info size={15} />
      </button>
    </Tooltip>
  );
}
export function Empty({
  children = "Keine Einträge für diese Auswahl.",
}: {
  children?: ReactNode;
}) {
  return <div className="empty">{children}</div>;
}
const entryIcons: Record<Exclude<Kind, "pillar">, [LucideIcon, number]> = {
  goal: [Target, 0],
  objective: [Flag, 1],
  kr: [CheckCircle2, 2],
  project: [Layers3, 4],
  kpi: [ChartNoAxesCombined, 0],
  impact: [Orbit, 3],
  model: [Network, 1],
  observation: [Eye, 2],
  decision: [Gavel, 4],
};
export function EntryIcon({ item }: { item: Entry }) {
  if (item.kind === "pillar") return <FieldIcon item={item} />;
  const [Icon, color] = entryIcons[item.kind];
  return (
    <span aria-hidden="true" className={"fieldIcon f" + color}>
      <Icon size={17} />
    </span>
  );
}
export function Rows({ rows }: { rows: Entry[] }) {
  const { detail, owners } = useApp();
  return rows.length ? (
    <div>
      {rows.map((i) => (
        <button className="row entryLink" key={i.id} onClick={() => detail(i)}>
          <EntryIcon item={i} />
          <div className="grow">
            <strong>{i.title}</strong>
            <small>
              {kinds[i.kind]} · {owners(i)}
            </small>
          </div>
          {!["observation", "impact", "model"].includes(i.kind) && (
            <Badge s={i.status} />
          )}
          <ChevronRight />
        </button>
      ))}
    </div>
  ) : (
    <Empty />
  );
}
