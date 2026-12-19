import { z } from "zod";
import type { Unit } from "./domain.ts";
const id = z.string().regex(/^[A-Za-z0-9_-]{1,100}$/);
const orgUnit = z.object({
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
  }[] = [];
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
          name: child.name,
          parent,
          under: labels.get(parent)!,
        });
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
