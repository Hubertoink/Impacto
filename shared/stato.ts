import type { Entry } from "./domain.ts";
import { z } from "zod";

// The annual-target workbook contains labels but no stable StatO IDs.
export const unitsByMetric = {
  Besuche: "Besuche",
  "Anzahl Aktivitäten": "Aktivitäten",
  Aktivitätsstunden: "h",
  "Öffnungsstunden (summiert)": "h",
  Öffnungstage: "Tage",
  "Besuche je Öffnungstag": "Besuche/Tag",
} as const;
const label = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .regex(/^[^\x00-\x1f]+$/);
export const annualValue = z
  .strictObject({
    organization: label,
    title: label,
    scope: label,
    metric: z.enum(["Besuche", "Anzahl Aktivitäten", "Aktivitätsstunden"]),
    year: z.string().regex(/^20\d\d$/),
    asOf: z.iso.date(),
    value: z.number().min(0).max(1e12),
    status: z.enum(["Festgelegt", "Abgeschlossen"]),
    changed: z.boolean(),
    requirement: z
      .string()
      .max(85)
      .regex(
        /^(?:Mindestens |Höchstens )?[\d.,]+(?: h)?(?: – [\d.,]+(?: h)?)?$/,
      ),
  })
  .refine(
    (r) =>
      r.asOf.startsWith(r.year + "-") &&
      (r.metric === "Aktivitätsstunden" || Number.isInteger(r.value)) &&
      (!r.changed || r.status === "Abgeschlossen"),
    { message: "Unpassender Stichtag, Status oder Messwert." },
  );
export type AnnualValue = z.infer<typeof annualValue>;
export const statMetrics = [
  "Besuche",
  "Anzahl Aktivitäten",
  "Aktivitätsstunden",
  "Öffnungsstunden (summiert)",
  "Öffnungstage",
  "Besuche je Öffnungstag",
] as const;
export const activityTypes = [
  "Alle Angebote",
  "Offene Tür",
  "Projekt (offen)",
  "Projekt (geschlossen)",
  "Veranstaltung",
  "Aufsuchend",
] as const;
export function isOpening(metric: string) {
  return metric.includes("Öffnung");
}
export const statistic = z
  .strictObject({
    kind: z.literal("statistics"),
    organization: label,
    metric: z.enum(statMetrics),
    scope: z.enum(activityTypes),
    period: z.string().regex(/^20\d\d(-Q[1-4])?$/),
    from: z.iso.date(),
    asOf: z.iso.date(),
    value: z.number().min(0).max(1e12),
  })
  .refine(
    (r) => {
      const within = (date: string) =>
        date.startsWith(r.period.slice(0, 4) + "-") &&
        (r.period.length === 4 ||
          Math.ceil(+date.slice(5, 7) / 3) === Number(r.period[6]));
      return (
        within(r.from) &&
        within(r.asOf) &&
        r.from <= r.asOf &&
        (!isOpening(r.metric) || r.scope === "Offene Tür") &&
        (!["Besuche", "Anzahl Aktivitäten", "Öffnungstage"].includes(
          r.metric,
        ) ||
          Number.isInteger(r.value))
      );
    },
    { message: "Statistik, Zeitraum und Messwert prüfen." },
  );
export function canConnect(
  entry: Entry,
  unit: string,
  period: string,
  metric: (typeof statMetrics)[number],
) {
  const measure = entry.data.measure?.trim().toLowerCase();
  return (
    entry.kind === "kpi" &&
    !entry.archived &&
    !entry.stato &&
    !entry.data.qualitative &&
    entry.unit === unit &&
    entry.period === period &&
    (!entry.data.level || entry.data.level === "Output") &&
    (!measure ||
      measure === unitsByMetric[metric].toLowerCase() ||
      (unitsByMetric[metric] === "h" && measure === "stunden"))
  );
}
export type Statistic = z.infer<typeof statistic>;
export type StatoSource = AnnualValue | Statistic;
export function sameSeries(a: StatoSource, b: StatoSource) {
  if ("kind" in a || "kind" in b)
    return (
      "kind" in a &&
      "kind" in b &&
      a.period === b.period &&
      a.from === b.from &&
      a.scope === b.scope &&
      a.metric === b.metric &&
      a.organization === b.organization
    );
  return (
    a.organization === b.organization &&
    a.scope === b.scope &&
    a.title === b.title &&
    a.metric === b.metric &&
    a.year === b.year
  );
}
export function blocked(previous: StatoSource, next: StatoSource) {
  if ("kind" in previous || "kind" in next) {
    if (!sameSeries(previous, next)) return "Abweichende Statistikreihe.";
    if (previous.asOf > next.asOf)
      return "Für diese Statistik liegt bereits ein neuerer Stand vor.";
    if (previous.asOf === next.asOf && previous.value === next.value)
      return "Dieser Stand wurde bereits übernommen.";
    return "";
  }
  if (
    previous.asOf === next.asOf &&
    previous.value === next.value &&
    previous.status === next.status &&
    previous.requirement === next.requirement
  )
    return "Dieser Stand wurde bereits übernommen.";
  if (previous.status === "Abgeschlossen")
    return "Der gespeicherte StatO-Abschluss bleibt erhalten.";
  if (previous.asOf > next.asOf)
    return "Für dieses Ziel liegt bereits ein neuerer Stand vor.";
  return "";
}
export function sourceLabel(r: StatoSource) {
  if ("kind" in r)
    return ["StatO · Statistik", r.organization, r.scope, r.metric].join(" · ");
  return [
    "StatO · Jahresziele",
    r.organization,
    r.scope,
    r.metric,
    r.requirement,
  ].join(" · ");
}
export function sourceNote(r: StatoSource) {
  if ("kind" in r)
    return (
      "StatO · " +
      r.metric +
      " · " +
      r.scope +
      " · " +
      r.from.split("-").reverse().join(".") +
      " bis " +
      r.asOf.split("-").reverse().join(".")
    );
  return (
    "StatO · " +
    r.status +
    " · Stichtag " +
    r.asOf.split("-").reverse().join(".") +
    (r.changed
      ? " · Daten nach Abschluss geändert. Abschlusswert beibehalten."
      : "")
  );
}
