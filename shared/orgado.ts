import { z } from "zod";
import type { Unit } from "./domain.ts";
const id = z.string().regex(/^[A-Za-z0-9_-]{1,100}$/);
export const unitTypes = [
  "Abteilung",
  "Sachgebiet",
  "Stabsstelle",
  "Referat",
  "Jugendhaus",
  "Jugendtreff",
  "Fachstelle",
  "Querschnittsaufgabe",
  "Medienpädagogik",
  "Bildungsangebot",
  "Mobiles Angebot",
  "Spielplatz",
  "Projekt",
  "Team",
  "Angebot",
  "Sonstige Einheit",
] as const;
export const scopes = ["Dezentral", "Zentral", "Gemischt"] as const;
export const colors = {
  Blau: "#34568b",
  Petrol: "#14666b",
  Waldgrün: "#37664a",
  Ocker: "#88531c",
  Bordeaux: "#943d55",
  Violett: "#69508c",
  Himmelblau: "#c5e0fa",
  Türkis: "#abe3df",
  Salbei: "#c8e3c9",
  Sand: "#f6d79e",
  Rosé: "#facbd2",
  Flieder: "#dfd1f6",
};
export const appearance = z.strictObject({
  type: z.enum(unitTypes).optional(),
  order: z.number().int().min(0).max(2000).optional(),
  staffLayout: z.enum(["side", "line"]).optional(),
  code: z.string().trim().max(110).optional(),
  scope: z.enum(scopes).optional(),
  color: z.enum(Object.keys(colors) as (keyof typeof colors)[]).optional(),
  vk: z
    .number()
    .min(0)
    .lt(1_000_000)
    .refine((n) => Math.round(n * 10000) / 10000 === n)
    .optional(),
});
export type Appearance = z.infer<typeof appearance>;
// Both the active chart and the next planning snapshot use the same order.
export function compareCards(
  a: Pick<Unit, "display" | "name">,
  b: Pick<Unit, "display" | "name">,
) {
  return (
    (a.display?.order ?? 9999) - (b.display?.order ?? 9999) ||
    (a.display?.code ?? "").localeCompare(b.display?.code ?? "", "de", {
      numeric: true,
    }) ||
    a.name.localeCompare(b.name, "de", { numeric: true })
  );
}
const orgUnit = z.object({
  ...appearance.shape,
  id,
  parent: id.nullable(),
  name: z.string().trim().min(1).max(110),
});
export const orgado = z.object({
  format: z.literal("OrgadO-1"),
  variants: z
    .array(
      z.object({
        id,
        name: z.string().min(1).max(85),
        units: z.array(orgUnit).min(1).max(2000),
      }),
    )
    .min(1)
    .max(100),
});
export const transfer = z.strictObject({
  parent: z.uuid(),
  updateStyle: z.boolean().optional(),
  units: z.array(orgUnit.strict()).min(1).max(2000),
});
type Transfer = z.infer<typeof transfer>;
// Map the imported root to an existing unit. Match only within the same branch.
// New units get temporary keys so the exact plan is reproducible on the server.
export function plan(units: Unit[], input: Transfer) {
  const root = units.find((u) => u.id === input.parent);
  if (!root) throw Error("Zieleinheit nicht gefunden.");
  const rows = input.units,
    seen = new Set(rows.map((r) => r.id));
  if (
    seen.size !== rows.length ||
    !rows.some((r) => r.id === "root" && r.parent === null)
  )
    throw Error("Ungültige OrgadO-Struktur.");
  const mapped = new Map([["root", root.id]]);
  const labels = new Map([[root.id, root.name]]);
  const used = new Set<string>();
  const changes: {
    key: string;
    name: string;
    parent: string;
    under: string;
    display: Appearance;
    update?: boolean;
  }[] = [];
  function update(unit: Unit, source: Appearance) {
    if (!input.updateStyle) return;
    const display = appearance.strip().parse(source);
    if (
      !Object.keys(display).length ||
      (Object.keys(appearance.shape) as (keyof Appearance)[]).every(
        (k) => display[k] === unit.display?.[k],
      )
    )
      return;
    changes.push({
      key: unit.id,
      name: unit.name,
      parent: unit.parent ?? "",
      under: "Darstellung",
      display,
      update: true,
    });
  }
  update(
    root,
    rows.find((r) => r.id === "root")!,
  );
  for (const [key, parent] of mapped) {
    for (const child of rows.filter((r) => r.parent === key)) {
      const matches = units.filter(
        (u) =>
          u.parent === parent &&
          u.name.toLocaleLowerCase("de") === child.name.toLocaleLowerCase("de"),
      );
      const path = parent + "|" + child.name.toLocaleLowerCase("de");
      if (used.has(path) || matches.length > 1)
        throw Error(
          "Mehrdeutige Einheiten unter " +
            labels.get(parent) +
            ". Bitte in OrgadO oder ImpactO umbenennen.",
        );
      used.add(path);
      const local = matches[0]?.id || "new:" + child.id;
      if (!matches.length)
        changes.push({
          key: local,
          display: appearance.strip().parse(child),
          name: child.name,
          parent,
          under: labels.get(parent)!,
        });
      else update(matches[0], child);
      mapped.set(child.id, local);
      labels.set(local, child.name);
    }
  }
  if (mapped.size !== rows.length)
    throw Error(
      "Es gibt freie oder ungültige Zweige. Bitte zuerst in OrgadO zuordnen.",
    );
  return changes;
}
