import { z } from "zod";

// The annual-target workbook contains labels but no stable StatO IDs.
export const unitsByMetric = {
  Besuche: "Besuche",
  "Anzahl Aktivitäten": "Aktivitäten",
  Aktivitätsstunden: "h",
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
export function sameSeries(a: AnnualValue, b: AnnualValue) {
  return (
    a.organization === b.organization &&
    a.scope === b.scope &&
    a.title === b.title &&
    a.metric === b.metric &&
    a.year === b.year
  );
}
export function blocked(previous: AnnualValue, next: AnnualValue) {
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
export function sourceLabel(r: AnnualValue) {
  return [
    "StatO · Jahresziele",
    r.organization,
    r.scope,
    r.metric,
    r.requirement,
  ].join(" · ");
}
export function sourceNote(r: AnnualValue) {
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
