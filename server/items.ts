import { sourceNote, type StatoSource } from "../shared/stato.ts";
import { z } from "zod";
import {
  input,
  parents,
  writable,
  requiredParent,
  states,
  update,
  unitIds,
  ownerIds,
  type Entry,
} from "../shared/domain.ts";
import { audit, type Db } from "./db.ts";
import { allow, type Scope } from "./access.ts";

type Assignment = Pick<Entry, "unit" | "owner" | "extraUnits" | "extraOwners">;
function validateAssignments(
  s: Scope,
  next: Assignment,
  kind: Entry["kind"],
  existing?: Entry,
) {
  const owners = ownerIds(next),
    units = unitIds(next);
  allow(
    new Set(owners).size === owners.length &&
      new Set(units).size === units.length,
    "Bitte jede Person und Einheit nur einmal zuordnen.",
    400,
  );
  for (const id of owners)
    allow(
      s.state.people.some(
        (p) =>
          p.id === id &&
          (p.active || (existing && ownerIds(existing).includes(id))),
      ),
      "Verantwortliche Person fehlt.",
      400,
    );
  for (const id of units) {
    if (id !== next.unit && existing?.extraUnits?.includes(id)) continue;
    s.write(id);
    if (["goal", "pillar", "decision"].includes(kind))
      allow(s.access[id] !== "editor");
  }
  // Only replace the visible subset. An editor may not see every participating unit.
  const previous = existing && s.rows.find((i) => i.id === existing.id);
  const hidden = previous?.extraUnits?.filter((id) => !s.access[id]) ?? [];
  return {
    extraOwners: owners.slice(1),
    extraUnits: [...units.slice(1), ...hidden],
  };
}
async function setAssignments(
  db: Db,
  t: string,
  id: string,
  extra: ReturnType<typeof validateAssignments>,
) {
  await db.query("DELETE FROM item_owner WHERE tenant=$1 AND item=$2", [t, id]);
  await db.query("DELETE FROM item_unit WHERE tenant=$1 AND item=$2", [t, id]);
  await db.query(
    "INSERT INTO item_owner SELECT $1,$2,* FROM unnest($3::uuid[]) WITH ORDINALITY",
    [t, id, extra.extraOwners],
  );
  await db.query(
    "INSERT INTO item_unit SELECT $1,$2,* FROM unnest($3::uuid[]) WITH ORDINALITY",
    [t, id, extra.extraUnits],
  );
}
export async function save(
  db: Db,
  s: Scope,
  body: unknown,
  existing?: Entry,
  source?: StatoSource,
) {
  const { t, me, write, items } = s;
  const r = input.parse(body);
  const extra = validateAssignments(
    s,
    {
      extraOwners: existing?.extraOwners,
      extraUnits: existing?.extraUnits,
      ...r,
    },
    r.kind,
    existing,
  );
  if (existing?.stato && !source) {
    allow(
      r.unit === existing.unit &&
        r.period === existing.period &&
        r.data.measure === existing.data.measure &&
        r.data.source === existing.data.source &&
        r.data.level === "Output" &&
        !r.data.qualitative &&
        r.data.value === existing.data.value,
      "Einheit, Berichtszeitraum und Messwert sind mit StatO verknüpft.",
      409,
    );
  }
  if (["goal", "pillar", "decision"].includes(r.kind))
    allow(
      s.access[r.unit] !== "editor" &&
        (!existing || s.access[existing.unit] !== "editor"),
    );
  allow(writable.includes(r.kind));
  if (existing) {
    write(existing.unit);
    allow(
      existing.version === z.object({ version: z.int() }).parse(body).version,
      "Der Eintrag wurde geändert. Bitte neu laden.",
      409,
    );
    allow(r.kind === existing.kind && !existing.archived);
  }

  const targets = [...new Set(r.links)].map((id) =>
    items.find((x) => x.id === id),
  );
  for (const p of targets)
    allow(
      p &&
        parents[r.kind].includes(p.kind) &&
        (!p.archived || existing?.links.includes(p.id)),
      "Ungültige Verknüpfung.",
      400,
    );
  const required = requiredParent[r.kind];
  if (required)
    allow(
      targets.some((p) => p!.kind === required),
      "Bitte eine strategische Zuordnung auswählen.",
      400,
    );
  const hidden = existing
    ? s.rows
        .find((i) => i.id === existing.id)!
        .links.filter((id) => !existing.links.includes(id))
    : [];
  const args = [
    t,
    r.unit,
    r.owner,
    r.kind,
    r.title,
    r.status,
    r.period,
    r.data,
    source ?? existing?.stato ?? null,
  ];
  const saved = (
    await db.query(
      existing
        ? "UPDATE item SET unit=$2,owner=$3,kind=$4,title=$5,status=$6,period=$7,data=$8,stato=$9,version=version+1 WHERE tenant=$1 AND id=$10 RETURNING *"
        : "INSERT INTO item(tenant,unit,owner,kind,title,status,period,data,stato) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING *",
      existing ? [...args, existing.id] : args,
    )
  ).rows[0];
  await setAssignments(db, t, saved.id, extra);
  const links = [...new Set([...r.links, ...hidden])];
  await db.query("DELETE FROM link WHERE tenant=$1 AND source=$2", [
    t,
    saved.id,
  ]);
  for (const target of links)
    await db.query("INSERT INTO link VALUES($1,$2,$3)", [t, saved.id, target]);
  if (
    (r.kind === "kr" || r.kind === "kpi") &&
    (source ||
      !existing ||
      r.data.value !== existing.data.value ||
      r.status !== existing.status ||
      r.data.target !== existing.data.target ||
      r.data.baseline !== existing.data.baseline ||
      r.data.measure !== existing.data.measure ||
      r.data.interpretation !== existing.data.interpretation ||
      r.data.qualitative !== existing.data.qualitative)
  ) {
    await db.query(
      "INSERT INTO checkin(tenant,item,author,value,status,confidence,note,definition) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",
      [
        t,
        saved.id,
        me,
        r.data.value,
        r.status,
        r.data.confidence,
        source
          ? sourceNote(source)
          : r.data.interpretation || "Messstand erfasst",
        r.data,
      ],
    );
  }
  await audit(
    db,
    t,
    me,
    source ? "StatO-Import" : existing ? "Bearbeitet" : "Angelegt",
    saved.id,
    {
      ...saved,
      ...extra,
      links,
    },
  );
  return { id: saved.id };
}
export async function change(
  db: Db,
  s: Scope,
  id: string,
  mode: string,
  body: unknown,
) {
  const r = s.items.find((x) => x.id === id);
  allow(r);
  s.write(r.unit);
  if (["goal", "pillar", "decision"].includes(r.kind))
    allow(s.access[r.unit] !== "editor");
  if (mode === "edit") return save(db, s, body, r);
  const { t, me } = s;
  allow(
    r.version === z.object({ version: z.int() }).parse(body).version,
    "Der Eintrag wurde geändert. Bitte neu laden.",
    409,
  );
  let extra: Assignment = s.rows.find((i) => i.id === id)!;
  if (mode === "status") {
    allow(!r.archived && writable.includes(r.kind));
    const { status } = z.object({ status: z.enum(states) }).parse(body);
    await db.query(
      "UPDATE item SET status=$3,version=version+1 WHERE tenant=$1 AND id=$2",
      [t, id, status],
    );
  } else if (mode === "unlink-stato") {
    allow(
      !r.archived &&
        r.stato &&
        "kind" in r.stato &&
        ["manager", "admin"].includes(s.access[r.unit]),
    );
    await db.query(
      "UPDATE item SET stato=NULL,version=version+1 WHERE tenant=$1 AND id=$2",
      [t, id],
    );
  } else if (mode === "check") {
    allow(!r.stato, "Messwerte über den StatO-Import aktualisieren.", 409);
    allow(!r.archived && ["objective", "kr", "kpi"].includes(r.kind));
    const c = update.parse(body);
    if (c.assignments) {
      const validated = validateAssignments(s, c.assignments, r.kind, r);
      extra = { ...c.assignments, ...validated };
      await setAssignments(db, t, id, validated);
    }
    const numeric = r.kind !== "objective" && !r.data.qualitative;
    allow(
      numeric ? c.value != null : c.value === null && !!c.note,
      "Bitte Messwert oder Einschätzung ergänzen.",
      400,
    );
    await db.query(
      "INSERT INTO checkin(tenant,item,author,value,status,confidence,note,definition) VALUES($1,$2,$3,$4,$5,$6,$7,$8)",
      [t, id, me, c.value, c.status, c.confidence, c.note, r.data],
    );
    await db.query(
      "UPDATE item SET status=$3,data=$4,unit=$5,owner=$6,version=version+1 WHERE tenant=$1 AND id=$2",
      [
        t,
        id,
        c.status,
        {
          ...r.data,
          value: c.value,
          confidence: c.confidence,
          interpretation: c.note,
        },
        extra.unit,
        extra.owner,
      ],
    );
  } else {
    allow(mode === "archive" || mode === "restore");
    if (mode === "archive")
      allow(
        !s.rows.some((x) => !x.archived && x.links.includes(id)),
        "Bitte zuerst aktive Verknüpfungen lösen oder die zugehörigen Einträge archivieren.",
        409,
      );
    else
      allow(
        !s.rows.some(
          (x) =>
            x.archived && s.rows.find((y) => y.id === id)!.links.includes(x.id),
        ),
        "Bitte zuerst die übergeordneten Einträge wiederherstellen.",
        409,
      );
    await db.query(
      "UPDATE item SET archived=$3,version=version+1 WHERE tenant=$1 AND id=$2",
      [t, id, mode === "archive"],
    );
  }
  const result = (
    await db.query("SELECT * FROM item WHERE tenant=$1 AND id=$2", [t, id])
  ).rows[0];
  await audit(
    db,
    t,
    me,
    mode === "status"
      ? "Status geändert"
      : mode === "unlink-stato"
        ? "StatO-Verknüpfung gelöst"
        : mode === "check"
          ? "Check-in"
          : mode === "archive"
            ? "Archiviert"
            : "Wiederhergestellt",
    id,
    {
      ...result,
      extraOwners: extra.extraOwners,
      extraUnits: extra.extraUnits,
      links: s.rows.find((x) => x.id === id)!.links,
    },
  );
  return { id };
}
