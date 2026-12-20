import { ownerIds, writable, type Check, type Entry } from "./domain.ts";

export function localDay(date: Date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}
export function acceptsCheck(item: Entry) {
  return (
    !item.archived &&
    !item.stato &&
    ["objective", "kr", "kpi"].includes(item.kind)
  );
}
const order = [
  "overdue",
  "today",
  "week",
  "critical",
  "risk",
  "decision",
  "firstCheck",
  "later",
  "open",
  "review",
  "inactive",
] as const;
function priority(item: Entry, today: string, week: string, last?: string) {
  if (item.status === "Abgeschlossen" || !writable.includes(item.kind))
    return "inactive" as const;
  const due = item.data.due;
  if (due && due < today) return "overdue" as const;
  if (due === today) return "today" as const;
  if (due && due <= week) return "week" as const;
  if (item.status === "Kritisch") return "critical" as const;
  if (item.status === "Gefährdet") return "risk" as const;
  if (item.kind === "decision" && item.status === "Offen")
    return "decision" as const;
  if (acceptsCheck(item) && !last) return "firstCheck" as const;
  if (due) return "later" as const;
  if (item.status === "Offen") return "open" as const;
  return "review" as const;
}

export function personalWork(
  items: Entry[],
  me: string,
  checks: Check[],
  now = new Date(),
) {
  const today = localDay(now),
    end = new Date(now);
  end.setDate(now.getDate() + 7);
  const week = localDay(end);
  const latest = new Map<string, string>();
  for (const c of checks) {
    const current = latest.get(c.item);
    if (!current || new Date(c.at) > new Date(current))
      latest.set(c.item, c.at);
  }
  return items
    .filter((i) => !i.archived && ownerIds(i).includes(me))
    .map((item) => {
      const last = latest.get(item.id);
      return { item, last, priority: priority(item, today, week, last) };
    })
    .sort(
      (a, b) =>
        order.indexOf(a.priority) - order.indexOf(b.priority) ||
        (a.item.data.due || "9999-12-31").localeCompare(
          b.item.data.due || "9999-12-31",
        ) ||
        Number(b.item.data.priority === "Hoch") -
          Number(a.item.data.priority === "Hoch") ||
        Number(acceptsCheck(b.item)) - Number(acceptsCheck(a.item)) ||
        (a.last ?? "").localeCompare(b.last ?? "") ||
        a.item.title.localeCompare(b.item.title, "de"),
    );
}
