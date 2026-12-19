import { plan, transfer } from "../shared/orgado.ts";
import { allow, type Scope } from "./access.ts";
import { audit, type Db } from "./db.ts";
import { z } from "zod";

export async function importOrgado(db: Db, s: Scope, body: unknown) {
  allow(s.admin);
  const { count, ...input } = transfer
    .extend({ count: z.int().positive() })
    .parse(body);
  let changes;
  try {
    changes = plan(s.state.units, input);
  } catch {
    allow(false, "Ungültige oder mehrdeutige OrgadO-Struktur.", 400);
  }
  allow(
    changes.length === count,
    "Die Struktur hat sich geändert. Bitte neu laden.",
    409,
  );
  const created = new Map<string, string>();
  for (const row of changes) {
    if (row.update) {
      await db.query(
        "UPDATE org_unit SET display=$3 WHERE tenant=$1 AND id=$2",
        [s.t, row.key, row.display],
      );
      await audit(db, s.t, s.me, "OrgadO-Darstellung", row.key, {
        before: s.state.units.find((u) => u.id === row.key)?.display,
        after: row.display,
      });
      continue;
    }
    const parent = created.get(row.parent) ?? row.parent;
    const id = (
      await db.query(
        "INSERT INTO org_unit(tenant,parent,name,display) VALUES($1,$2,$3,$4) RETURNING id",
        [s.t, parent, row.name, row.display],
      )
    ).rows[0].id;
    created.set(row.key, id);
    await audit(db, s.t, s.me, "OrgadO-Import", id, { parent, name: row.name });
  }
  return { count: created.size, updated: changes.length - created.size };
}
