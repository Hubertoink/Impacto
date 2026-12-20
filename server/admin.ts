import { appearance } from "../shared/orgado.ts";
import { z } from "zod";
import { avatar, below, title } from "../shared/domain.ts";
import { type Db, audit, password } from "./db.ts";
import { allow, type Scope } from "./access.ts";
import { createTenant } from "./seed.ts";
const email = z.email().toLowerCase();
const secret = z.string().min(14).max(128);
export async function administer(
  db: Db,
  s: Scope,
  action: string,
  body: unknown,
) {
  allow(s.admin);
  const { t, me, state } = s;
  if (action === "vision") {
    const { vision, before } = z
      .object({
        vision: z.string().trim().min(1).max(400),
        before: z.string().nullable(),
      })
      .parse(body);
    allow(
      (
        await db.query(
          "UPDATE tenant SET vision=$2 WHERE id=$1 AND vision IS NOT DISTINCT FROM $3",
          [t, vision, before],
        )
      ).rowCount,
      "Die Vision wurde bereits geändert. Bitte neu laden.",
      409,
    );
    await audit(db, t, me, "Vision geändert", t, { vision, before });
    return { id: t };
  }
  if (action === "tenant") {
    allow(s.platform);
    const r = z
      .object({
        slug: z.string().regex(/^[a-z0-9][a-z0-9-]{2,40}$/),
        name: title,
        email,
        password: secret,
        admin: title,
      })
      .parse(body);
    allow(r.slug !== "demo");
    const created = await createTenant(
      db,
      r.slug,
      r.name,
      r.email,
      r.password,
      r.admin,
    );
    await audit(db, t, me, "Mandant angelegt", created.tenant, {
      name: r.name,
      slug: r.slug,
    });
    return { id: created.tenant };
  }
  if (action === "toggle") {
    allow(s.platform);
    const { id, active } = z
      .object({ id: z.uuid(), active: z.boolean() })
      .parse(body);
    allow(id !== t);
    allow(
      (await db.query("UPDATE tenant SET active=$2 WHERE id=$1", [id, active]))
        .rowCount,
    );
    await db.query(
      "DELETE FROM session WHERE person IN (SELECT id FROM account WHERE tenant=$1)",
      [id],
    );
    await audit(db, t, me, "Mandantenstatus", id, { active });
    return { id };
  }
  if (action === "unit") {
    const r = z
      .object({
        id: z.uuid().optional(),
        parent: z.uuid().nullable(),
        display: appearance.optional(),
        name: title,
        remove: z.boolean().optional(),
      })
      .parse(body);
    const old = state.units.find((x) => x.id === r.id);
    if (r.id) allow(old);
    allow(
      (old?.parent === null ? r.parent === null : !!r.parent) &&
        (!r.parent || state.units.some((u) => u.id === r.parent)),
      "Übergeordnete Einheit fehlt.",
      400,
    );
    if (old && r.parent)
      allow(
        !below(state.units, old.id).has(r.parent),
        "Eine Einheit darf sich nicht selbst untergeordnet werden.",
        400,
      );
    let id = r.id;
    if (r.remove) {
      allow(old?.parent);
      await db.query("DELETE FROM org_unit WHERE tenant=$1 AND id=$2", [t, id]);
    } else if (id)
      await db.query(
        "UPDATE org_unit SET name=$3,parent=$4,display=$5 WHERE tenant=$1 AND id=$2",
        [t, id, r.name, r.parent, r.display ?? old?.display ?? {}],
      );
    else
      id = (
        await db.query(
          "INSERT INTO org_unit(tenant,name,parent,display) VALUES($1,$2,$3,$4) RETURNING id",
          [t, r.name, r.parent, r.display ?? {}],
        )
      ).rows[0].id;
    await audit(
      db,
      t,
      me,
      r.remove ? "Einheit gelöscht" : "Einheit gespeichert",
      id!,
      { before: old, after: r },
    );
    return { id };
  }
  allow(action === "person");
  const {
    password: pw,
    avatar: image,
    ...r
  } = z
    .object({
      id: z.uuid().optional(),
      name: title,
      email,
      active: z.boolean(),
      password: secret.optional(),
      avatar: avatar.optional(),
      memberships: z
        .array(
          z.object({
            role: z.enum(["reader", "manager", "editor", "admin"]),
            unit: z.uuid(),
          }),
        )
        .min(1)
        .max(200),
    })
    .parse(body);
  allow(r.id !== me, "Das eigene Administrationskonto bleibt geschützt.");
  for (const m of r.memberships)
    allow(
      state.units.some(
        (u) => u.id === m.unit && (m.role !== "admin" || !u.parent),
      ),
      "Adminrechte nur auf oberster Ebene.",
      400,
    );
  let id = r.id;
  if (id) {
    allow(
      (
        await db.query(
          "UPDATE account SET name=$3,email=$4,active=$5,password=coalesce($6,password) WHERE tenant=$1 AND id=$2",
          [t, id, r.name, r.email, r.active, pw ? await password(pw) : null],
        )
      ).rowCount,
    );
    await db.query("DELETE FROM membership WHERE tenant=$1 AND person=$2", [
      t,
      id,
    ]);
    await db.query("DELETE FROM session WHERE person=$1", [id]);
  } else {
    allow(pw, "Passwort fehlt.", 400);
    id = (
      await db.query(
        "INSERT INTO account(tenant,name,email,password,active) VALUES($1,$2,$3,$4,$5) RETURNING id",
        [t, r.name, r.email, await password(pw), r.active],
      )
    ).rows[0].id;
  }
  if (image !== undefined)
    await db.query("UPDATE account SET avatar=$3 WHERE tenant=$1 AND id=$2", [
      t,
      id,
      image,
    ]);
  for (const m of r.memberships)
    await db.query("INSERT INTO membership VALUES($1,$2,$3,$4)", [
      t,
      id,
      m.unit,
      m.role,
    ]);
  await audit(db, t, me, "Zugriff gespeichert", id!, r);
  return { id };
}
