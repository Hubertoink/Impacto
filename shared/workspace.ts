import { localDay } from "./personal.ts";
import {
  type Entry,
  type State,
  writable,
  impactStage,
  ownerIds,
  unitIds,
  states,
  ancestors,
  progress,
  measurementAt,
  mean,
  below,
} from "./domain.ts";
export function deadline(item: Entry) {
  const due = item.data.due;
  if (!due) return null;
  const today = localDay(new Date());
  const late = !item.archived && item.status !== "Abgeschlossen" && due < today;
  return { date: due.split("-").reverse().join("."), late };
}
export type Filters = {
  unit: string;
  period: string;
  pillar: string;
  status: string;
  mine: boolean;
  level: string;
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
    hasResources: cycleItems.some((i) => impactStage(i) === "Input"),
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
