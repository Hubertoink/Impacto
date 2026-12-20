import { localDay } from "../shared/personal";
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
  kinds,
  impactStage,
  ownerIds,
  unitIds,
  states,
  ancestors,
  progress,
  measurementAt,
  mean,
  below,
} from "../shared/domain";
export async function api<T = any>(path: string, body?: unknown): Promise<T> {
  const res = await fetch(
    "/api/" + path,
    body
      ? {
          method: "POST",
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
export function deadline(item: Entry) {
  const due = item.data.due;
  if (!due) return null;
  const today = localDay(new Date());
  const late = !item.archived && item.status !== "Abgeschlossen" && due < today;
  return { date: due.split("-").reverse().join("."), late };
}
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
    | "filters"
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
export type Filters = {
  unit: string;
  period: string;
  pillar: string;
  status: string;
  mine: boolean;
  level: string;
};
export const initial: Filters = {
  unit: "",
  period: String(year),
  pillar: "",
  status: "",
  mine: false,
  level: "",
};
export function derive(state: State, f: Filters) {
  const active = state.items.filter((i) => !i.archived);
  const unitScope = f.unit ? below(state.units, f.unit) : null;
  const inPeriod = (i: Entry) =>
    f.period.includes("-")
      ? i.period === f.period || i.period === f.period.slice(0, 4)
      : i.period.startsWith(f.period);
  const related = (i: Entry, id: string) =>
    i.id === id || ancestors(i, active).has(id);
  const filtered = active.filter(
    (i) =>
      (!unitScope || unitIds(i).some((id) => unitScope.has(id))) &&
      inPeriod(i) &&
      (!f.pillar || related(i, f.pillar)) &&
      (!f.status || i.status === f.status) &&
      (!f.mine || ownerIds(i).includes(state.me)) &&
      (!f.level ||
        impactStage(i) === f.level ||
        (!impactStage(i) &&
          active.some((a) => impactStage(a) === f.level && related(i, a.id)))),
  );
  // Use the same visible paths as the strategy map, even for projects owned by colleagues.
  const projectsByGoal = new Map<string, Entry[]>();
  const goals = new Set(
    active.filter((i) => i.kind === "goal").map((i) => i.id),
  );
  for (const project of filtered) {
    if (project.kind !== "project") continue;
    for (const id of ancestors(project, active)) {
      if (!goals.has(id)) continue;
      const rows = projectsByGoal.get(id) ?? [];
      rows.push(project);
      projectsByGoal.set(id, rows);
    }
  }
  const objectives = filtered.filter((i) => i.kind === "objective");
  const pillars = active.filter(
    (i) =>
      i.kind === "pillar" &&
      (!f.pillar || i.id === f.pillar) &&
      (filtered.includes(i) || filtered.some((o) => related(o, i.id))),
  );
  const cycleItems = active.filter(inPeriod);
  const end = +new Date(+f.period.slice(0, 4), Number(f.period[6] || 4) * 3, 1);
  // A past quarter must not inherit more recent measurements from annual KRs.
  const cutoff = end <= Date.now() ? end : Infinity;
  const percent = (i: Entry, until = cutoff) =>
    progress(i, cycleItems, state.checks, until);
  const group = (i: Entry) => objectives.filter((o) => related(o, i.id));
  const score = (i: Entry) =>
    ["pillar", "goal"].includes(i.kind)
      ? mean(group(i).map((o) => percent(o)))
      : percent(i);
  const name = (id: string) =>
    state.people.find((p) => p.id === id)?.name || "–";
  const unit = (id: string) =>
    state.units.find((u) => u.id === id)?.name || "–";
  const overdue = filtered
    .filter((i) => deadline(i)?.late)
    .sort((a, b) => a.data.due!.localeCompare(b.data.due!));
  const attention = filtered
    .filter(
      (i) =>
        i.kind === "objective" && ["Kritisch", "Gefährdet"].includes(i.status),
    )
    .sort((a, b) => states.indexOf(b.status) - states.indexOf(a.status));
  const decisions = filtered.filter(
    (i) => i.kind === "decision" && i.status === "Offen",
  );
  const editable = (i: Entry) =>
    !(
      state.access[i.unit] === "editor" &&
      ["pillar", "goal", "decision"].includes(i.kind)
    ) &&
    writable.includes(i.kind) &&
    !!state.access[i.unit] &&
    state.access[i.unit] !== "reader";
  return {
    state,
    active,
    objectives,
    filtered,
    projectsFor: (goal: Entry) => projectsByGoal.get(goal.id) ?? [],
    pillars,
    score,
    percent,
    measurement: (item: Entry) => measurementAt(item, state.checks, cutoff),
    group,
    unit,
    name,
    owners: (i: Entry) => ownerIds(i).map(name).join(", "),
    locations: (i: Entry) => unitIds(i).map(unit).join(", "),
    attention,
    overdue,
    decisions,
    editable,
  };
}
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
      items={available.map((k) => [kinds[k], () => make(k)])}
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
