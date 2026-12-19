import type { Unit } from "./domain.ts";
import { appearance, compareCards, scopes, unitTypes } from "./orgado.ts";
import { z } from "zod";

const id = z.string().regex(/^[A-Za-z0-9_-]{1,100}$/);
const text = z.string().max(6000);
const person = z.object({
  name: z.string().trim().min(1).max(100),
  role: z.string().trim().min(1).max(70),
  source: z
    .string()
    .max(1500)
    .refine((raw) => {
      if (!raw) return true;
      try {
        const url = new URL(raw);
        return url.protocol === "https:" && !url.username && !url.password;
      } catch {
        return false;
      }
    })
    .optional(),
});
const unit = z.object({
  ...appearance.shape,
  id,
  parent: id.nullable(),
  name: z.string().trim().min(1).max(110),
  type: z.enum(unitTypes),
  scope: z.enum(scopes),
  code: z.string().max(24),
  tasks: text,
  area: text,
  audience: text,
  function: text,
  principles: text,
  people: z.array(person).max(100).optional(),
  locked: z.boolean().optional(),
  position: z
    .object({
      x: z.number().min(-1e6).max(1e6),
      y: z.number().min(-1e6).max(1e6),
    })
    .optional(),
});
const variant = z
  .object({
    id,
    name: z.string().trim().min(1).max(85),
    note: z.string().max(3000),
    units: z.array(unit).min(1).max(2000),
  })
  .refine(({ units }) => {
    const all = new Map(units.map((u) => [u.id, u]));
    if (!all.has("root") || all.size !== units.length) return false;
    return units.every((u) => {
      if (
        (u.id === "root") !== (u.type === "Abteilung") ||
        (u.id === "root" && u.parent !== null)
      )
        return false;
      let parent = u.parent;
      for (let depth = 0; parent !== null; depth++) {
        const next = all.get(parent);
        if (!next || depth >= 100) return false;
        parent = next.parent;
      }
      return true;
    });
  }, "Ungültiges Organigramm.");
export const planningSchema = z
  .object({
    format: z.literal("OrgadO-1"),
    example: z.boolean(),
    current: id,
    hideVK: z.boolean().optional(),
    variants: z.array(variant).min(1).max(100),
  })
  .refine(
    (p) =>
      p.variants[0].id === "ist" &&
      new Set(p.variants.map((v) => v.id)).size === p.variants.length &&
      p.variants.some((v) => v.id === p.current),
    "Ungültige Varianten.",
  );
export type Project = z.infer<typeof planningSchema>;
export type Review = {
  name: string;
  changes: { name: string; action: string; detail: string }[];
  unchanged: number;
  stamp: string;
};
export function liveVariant(units: Unit[]) {
  const root = units.find((u) => !u.parent)!;
  return {
    id: "ist",
    name: "Ist-Stand",
    note: "",
    units: [...units].sort(compareCards).map((u) => {
      const top = u.parent === null;
      const d = u.display ?? {};
      return {
        id: top ? "root" : u.id,
        parent: u.parent === root.id ? "root" : u.parent,
        type: top
          ? ("Abteilung" as const)
          : d.type && d.type !== "Abteilung"
            ? d.type
            : u.parent === root.id
              ? ("Sachgebiet" as const)
              : ("Sonstige Einheit" as const),
        code: (d.code ?? (top ? "Abteilungsleitung" : "")).slice(0, 24),
        scope: d.scope ?? (top ? ("Zentral" as const) : ("Dezentral" as const)),
        name: u.name.slice(0, 110),
        color: d.color,
        vk: d.vk,
        staffLayout: d.staffLayout,
        tasks: "",
        area: "",
        audience: "",
        function: "",
        principles: "",
      };
    }),
  } satisfies Project["variants"][number];
}
