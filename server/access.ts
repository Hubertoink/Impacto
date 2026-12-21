import { prodoOrigin } from "./prodoConfig.ts";
import type { Request } from "express";
import { type Db, tokenHash } from "./db.ts";
import {
  permissions,
  ownerIds,
  type Unit,
  type Membership,
  type Entry,
  type State,
} from "../shared/domain.ts";
export class Failure extends Error {
  status: number;
  constructor(message: string, status = 403) {
    super(message);
    this.status = status;
  }
}
export function allow(
  ok: unknown,
  msg = "Keine Berechtigung",
  status = 403,
): asserts ok {
  if (!ok) throw new Failure(msg, status);
}
export function cookie(req: Request) {
  return tokenHash(
    req.headers.cookie?.match(/(?:^|; *)impacto=([a-f0-9]{64})/)?.[1] || "",
  );
}
export async function context(db: Db, req: Request) {
  const query =
    "SELECT a.id AS me,t.* FROM session s JOIN account a ON a.id=s.person JOIN tenant t ON a.tenant=t.id WHERE s.token=$1 AND s.expires>now() AND t.active AND a.active";
  const session = (await db.query(query, [cookie(req)])).rows[0];
  allow(session, "Bitte erneut anmelden.", 401);
  const { me, ...tenant } = session;
  const t = tenant.id;
  // Serialize each tenant's writes, then recheck the session after any role changes.
  if (req.method !== "GET") {
    await db.query("SELECT id FROM tenant WHERE id=$1 FOR UPDATE", [t]);
    allow(
      (await db.query(query, [cookie(req)])).rowCount,
      "Bitte erneut anmelden.",
      401,
    );
  }
  const all = (
    await db.query<Unit>(
      "SELECT id,name,parent,display FROM org_unit WHERE tenant=$1 ORDER BY name",
      [t],
    )
  ).rows;
  const members = (
    await db.query<Membership>(
      "SELECT person,unit,role FROM membership WHERE tenant=$1",
      [t],
    )
  ).rows;
  const access = permissions(
    all,
    members.filter((m) => m.person === me),
  );
  const admin = Object.values(access).includes("admin");
  const platform = admin && tenant.slug === "verwaltung";
  const units = all.filter((u) => access[u.id]);
  const memberships = members.filter((m) => access[m.unit]);
  const write = (unit: string) =>
    allow(["admin", "manager", "editor"].includes(access[unit]));
  const people = (
    await db.query(
      "SELECT id,name,active,avatar" +
        (admin ? ",email" : "") +
        " FROM account WHERE tenant=$1 ORDER BY name",
      [t],
    )
  ).rows;
  const rows = (
    await db.query<Entry>(
      `SELECT i.id,kind,title,unit,owner,status,period,data,archived,version,stato,
 ARRAY(SELECT person FROM item_owner WHERE tenant=i.tenant AND item=i.id ORDER BY position) AS "extraOwners",
 ARRAY(SELECT unit FROM item_unit WHERE tenant=i.tenant AND item=i.id ORDER BY position) AS "extraUnits",
 ARRAY(SELECT target FROM link WHERE tenant=i.tenant AND source=i.id) AS links
 FROM item i WHERE tenant=$1 ORDER BY i.position`,
      [t],
    )
  ).rows;
  const visible = new Set(rows.filter((r) => access[r.unit]).map((r) => r.id));
  // Only strategic context above a branch is shared down the hierarchy.
  for (const u of units) {
    let id = u.parent;
    while (id) {
      for (const r of rows)
        if (r.unit === id && ["goal", "pillar"].includes(r.kind))
          visible.add(r.id);
      id = all.find((p) => p.id === id)?.parent || null;
    }
  }
  const items = rows
    .filter((r) => visible.has(r.id))
    .map((r) => ({
      ...r,
      extraUnits: r.extraUnits?.filter((id) => access[id]),
      links: r.links.filter((id) => visible.has(id)),
    }));
  const checks = (
    await db.query(
      "SELECT id,item,author,at,value,status,confidence,note,definition FROM checkin WHERE tenant=$1 AND item=ANY($2) ORDER BY at DESC",
      [t, [...visible]],
    )
  ).rows;
  const tenants = platform
    ? (
        await db.query(
          "SELECT * FROM tenant WHERE slug<>'verwaltung' ORDER BY name",
        )
      ).rows
    : [];
  const state: State = {
    prodoAvailable: !!prodoOrigin(),
    aiEnabled:
      !!process.env.IMPACTO_AI_KEY &&
      !!(
        await db.query(
          "SELECT 1 FROM ai_settings WHERE tenant=$1 AND person=$2",
          [t, me],
        )
      ).rowCount,
    photoSearch: !!process.env.PEXAFY_API_KEY?.trim(),
    me,
    tenant,
    admin,
    platform,
    units,
    people: people.filter(
      (p) =>
        admin ||
        memberships.some((m) => m.person === p.id) ||
        items.some((r) => ownerIds(r).includes(p.id)) ||
        checks.some((c) => c.author === p.id),
    ),
    memberships,
    access,
    items,
    checks,
    tenants,
  };
  return { t, me, admin, platform, access, items, rows, write, state };
}
export type Scope = Awaited<ReturnType<typeof context>>;
