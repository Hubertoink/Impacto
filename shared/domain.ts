import { z } from "zod";
export const kinds = {
  pillar: "Handlungsfeld",
  goal: "Strategisches Ziel",
  objective: "Arbeitsziel",
  kr: "Schlüsselergebnis",
  kpi: "Kennzahl",
  impact: "Wirkungsziel",
  project: "Maßnahme",
  model: "Wirkungslogik",
  observation: "Beobachtung",
  decision: "Entscheidung",
};
export type Kind = keyof typeof kinds;
export const writable: Kind[] = [
  "pillar",
  "goal",
  "objective",
  "impact",
  "kr",
  "kpi",
  "project",
  "decision",
];
export const requiredParent: Partial<Record<Kind, Kind>> = {
  goal: "pillar",
  objective: "goal",
  kr: "objective",
};
export const parents: Record<Kind, Kind[]> = {
  pillar: [],
  goal: ["pillar"],
  objective: ["goal", "impact"],
  kr: ["objective", "kpi"],
  kpi: ["impact", "goal"],
  impact: ["goal"],
  project: ["objective", "goal", "impact"],
  model: ["impact", "project"],
  observation: ["impact", "kpi"],
  decision: ["project", "goal", "observation"],
};
export const roles = {
  admin: "Adminrechte",
  manager: "Leitung",
  editor: "Bearbeitung",
  reader: "Lesen",
};
export const states = [
  "Im Plan",
  "Gefährdet",
  "Kritisch",
  "Offen",
  "Abgeschlossen",
] as const;
export const categories = [
  "Operative KPI",
  "Strategische KPI",
  "Key-Result-Messgröße",
  "Wirkungsindikator",
  "Qualitätsindikator",
  "Kontextindikator",
];
export const title = z.string().trim().min(1).max(200);
const note = z.string().trim().max(4000);
const number = z.number().min(-1e12).max(1e12);
const jpeg = z
  .string()
  .regex(/^data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/]+={0,2}$/);
export const avatar = jpeg.max(60000).nullable();
const assignments = {
  owner: z.uuid(),
  unit: z.uuid(),
  extraOwners: z.array(z.uuid()).max(199).optional(),
  extraUnits: z.array(z.uuid()).max(199).optional(),
};
export const input = z
  .object({
    kind: z.enum(Object.keys(kinds) as Kind[]),
    title,
    ...assignments,
    status: z.enum(states),
    period: z.string().regex(/^20\d\d(-Q[1-4])?$/),
    links: z.array(z.uuid()).max(100),
    data: z.object({
      description: note.optional(),
      cover: jpeg.max(320000).nullish(),
      credit: z.string().trim().max(200).optional(),
      priority: title.optional(),
      interpretation: note.optional(),
      baseline: number.optional(),
      target: number.nullish(),
      value: number.nullish(),
      measure: note.optional(),
      source: note.optional(),
      method: note.optional(),
      rhythm: note.optional(),
      confidence: z.int().min(0).max(100).nullish(),
      category: note.optional(),
      level: note.optional(),
      qualitative: z.boolean().optional(),
      proxy: z.boolean().optional(),
      quality: note.optional(),
      limits: note.optional(),
      assumption: note.optional(),
      evidence: note.optional(),
      due: z.iso.date().optional(),
    }),
  })
  .superRefine((r, c) => {
    if (r.data.cover && !["pillar", "goal"].includes(r.kind))
      c.addIssue({
        code: "custom",
        message:
          "Titelbilder sind nur für Handlungsfelder und strategische Ziele verfügbar.",
      });
    if (
      (r.kind === "kr" || r.kind === "kpi") &&
      !r.data.qualitative &&
      (r.data.baseline == null ||
        r.data.target === r.data.baseline ||
        (r.kind === "kr" && r.data.target == null))
    )
      c.addIssue({
        code: "custom",
        message: "Ausgangswert und ein abweichender Zielwert werden benötigt.",
      });
    if (r.kind === "kr" && r.data.qualitative)
      c.addIssue({
        code: "custom",
        message: "Schlüsselergebnisse benötigen eine Messgröße.",
      });
  });
export const update = z.object({
  assignments: z.object(assignments).optional(),
  value: number.nullable(),
  status: z.enum(states),
  confidence: z.int().min(0).max(100).nullable(),
  note,
  version: z.int().positive(),
});
export type Entry = z.infer<typeof input> & {
  stato?: import("./stato.ts").StatoSource | null;
  id: string;
  archived: boolean;
  version: number;
};
export type Check = Omit<z.infer<typeof update>, "version" | "assignments"> & {
  definition?: Entry["data"];
  id: string;
  author: string;
  item: string;
  at: string;
};
export type Role = keyof typeof roles;
export type Tenant = {
  vision: string | null;
  id: string;
  name: string;
  slug: string;
  demo: boolean;
  active: boolean;
};
export type Unit = {
  display?: import("./orgado.ts").Appearance;
  id: string;
  parent: string | null;
  name: string;
};
export type Membership = { person: string; unit: string; role: Role };
export type Person = {
  avatar?: string | null;
  id: string;
  name: string;
  email?: string;
  active: boolean;
};
export type State = {
  photoSearch?: boolean;
  aiEnabled?: boolean;
  prodoAvailable?: boolean;
  me: string;
  tenant: Tenant;
  admin: boolean;
  platform: boolean;
  units: Unit[];
  people: Person[];
  memberships: Membership[];
  access: Record<string, Role>;
  items: Entry[];
  checks: Check[];
  tenants: Tenant[];
};
export const ownerIds = (i: Pick<Entry, "owner" | "extraOwners">) => [
  i.owner,
  ...(i.extraOwners ?? []),
];
export const unitIds = (i: Pick<Entry, "unit" | "extraUnits">) => [
  i.unit,
  ...(i.extraUnits ?? []),
];
// Planning levels describe intent, not evidence that an effect has occurred.
export function impactStage(item: Entry) {
  return item.data.level || defaultStage(item.kind);
}
export function defaultStage(kind: Kind) {
  switch (kind) {
    case "pillar":
    case "goal":
      return "Impact";
    case "objective":
    case "impact":
      return "Outcome";
    case "project":
      return "Output";
  }
}
export function below(units: Unit[], id: string) {
  const ids = new Set([id]);
  for (const key of ids)
    for (const unit of units) if (unit.parent === key) ids.add(unit.id);
  return ids;
}
export function permissions(units: Unit[], memberships: Membership[]) {
  const map: Record<string, Role> = {};
  for (const m of memberships)
    for (const id of below(units, m.unit)) {
      if (
        !map[id] ||
        Object.keys(roles).indexOf(m.role) < Object.keys(roles).indexOf(map[id])
      )
        map[id] = m.role;
    }
  return map;
}
export function mean(values: (number | null)[]) {
  const nums = values.filter((x) => x != null);
  return nums.length
    ? Math.round(nums.reduce((a, b) => a + b, 0) / nums.length)
    : null;
}
export function measurementAt(
  item: Entry,
  checks: Check[],
  until: number,
): Entry["data"] {
  if (until === Infinity) return item.data;
  const check = checks.find(
    (c) => c.item === item.id && +new Date(c.at) < until,
  );
  return { ...(check?.definition ?? item.data), value: check?.value };
}
export function progress(
  item: Entry,
  items: Entry[],
  checks: Check[],
  until = Infinity,
): number | null {
  if (item.kind === "objective")
    return mean(
      items
        .filter(
          (i) => i.kind === "kr" && !i.archived && i.links.includes(item.id),
        )
        .map((i) => progress(i, items, checks, until)),
    );
  const {
    baseline,
    target,
    qualitative,
    value: v,
  } = measurementAt(item, checks, until);
  if (qualitative || baseline == null || target == null || target === baseline)
    return null;
  return v == null
    ? null
    : Math.round(
        Math.max(
          0,
          Math.min(100, ((v - baseline) / (target - baseline)) * 100),
        ),
      );
}
export function ancestors(item: Entry, items: Entry[]) {
  const keys = new Set(item.links);
  for (const id of keys)
    items.find((i) => i.id === id)?.links.forEach((key) => keys.add(key));
  return keys;
}
