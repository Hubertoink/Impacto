import { z } from "zod";
import { isDeepStrictEqual } from "node:util";
import { randomUUID } from "node:crypto";
import {
  planningSchema,
  liveVariant,
  type Project,
  type Review,
} from "../shared/planning.ts";
import { appearance, compareCards } from "../shared/orgado.ts";
import type { Unit } from "../shared/domain.ts";
import { allow, type Scope } from "./access.ts";
import { tokenHash, audit, type Db } from "./db.ts";

// The workspace is separate from org_unit. Only a reviewed, connected
// variant can change live units. Never remove omitted units or copy profiles.
function compare(units: Unit[], project: Project, revision: number) {
  const stand = project.variants.find((v) => v.id === project.current)!;
  const root = units.find((u) => !u.parent)!;
  const rows = new Map(stand.units.map((u) => [u.id, u]));
  const existing = new Map(units.map((u) => [u.id, u]));
  const mapped = new Map<string, string>([["root", root.id]]);
  const reserved = new Set(stand.units.map((u) => u.id));
  const changes: Review["changes"] = [];
  const writes: Unit[] = [];
  const names = new Set<string>();
  const used = new Set<string>();
  const planned = new Map(units.map((u) => [u.id, u]));
  const before = new Map(liveVariant(units).units.map((u) => [u.id, u]));
  const siblings = new Map<string, typeof stand.units>();
  for (const u of stand.units) {
    if (!u.parent) continue;
    const group =
      u.parent === "root" &&
      u.type === "Stabsstelle" &&
      u.staffLayout !== "line"
        ? "@staff"
        : u.parent;
    if (!siblings.has(group)) siblings.set(group, []);
    siblings.get(group)!.push(u);
  }
  // Persist explicit ranks only when the natural order would lose a rearrangement.
  const order = new Map<string, number>();
  for (const group of siblings.values()) {
    const sorted = group
      .map((u) => ({
        id: u.id,
        name: u.name,
        display: { code: u.code, order: existing.get(u.id)?.display?.order },
      }))
      .sort(compareCards);
    if (group.some((u, i) => u.id !== sorted[i].id))
      group.forEach((u, i) => order.set(u.id, i));
  }
  function visit(id: string) {
    const u = rows.get(id)!;
    allow(
      id === "root" || !!u.parent,
      "Bitte zuerst alle freien Einheiten andocken.",
      400,
    );
    const parent = u.parent ? mapped.get(u.parent)! : null;
    const name = u.name.toLocaleLowerCase("de");
    const key = parent + "|" + name;
    allow(
      !names.has(key),
      "Doppelte Namen unter derselben Leitung. Bitte zuerst umbenennen.",
      400,
    );
    names.add(key);
    const matches = units.filter(
      (v) => v.parent === parent && v.name.toLocaleLowerCase("de") === name,
    );
    let old = id === "root" ? root : existing.get(id);
    if (!old) {
      allow(
        matches.length <= 1 && !matches.some((m) => reserved.has(m.id)),
        "Die Zuordnung von „" + u.name + "“ ist mehrdeutig.",
        400,
      );
      old = matches[0];
    }
    const local = old?.id ?? randomUUID();
    allow(!used.has(local), "Doppelte Zuordnung.", 400);
    used.add(local);
    mapped.set(id, local);
    const display = appearance.strip().parse(u);
    const rank = order.get(id) ?? old?.display?.order;
    if (rank === undefined) delete display.order;
    else display.order = rank;
    const prior = old && before.get(old === root ? "root" : old.id);
    // Compare using the same display defaults that the editor received.
    const expected =
      prior && appearance.strip().parse(JSON.parse(JSON.stringify(prior)));
    if (expected && old?.display?.order !== undefined)
      expected.order = old.display.order;
    if (expected && old?.display?.code) expected.code = old.display.code;
    if (
      expected?.type === "Stabsstelle" &&
      expected.staffLayout === undefined &&
      display.staffLayout === "side"
    )
      expected.staffLayout = "side";
    if (
      old?.display?.code &&
      old.display.code.length > 24 &&
      old.display.code.slice(0, 24) === display.code
    )
      display.code = old.display.code;
    const next = {
      id: local,
      parent,
      name: old && old.name.slice(0, 110) === u.name ? old.name : u.name,
      display,
    };
    planned.set(local, next);
    const previous = old?.parent ? existing.get(old.parent)?.name : "";
    const destination = u.parent ? rows.get(u.parent)?.name : "";
    const actions: string[] = [];
    if (!old) actions.push("Neu");
    else {
      if (old.name !== next.name) actions.push("Umbenennen");
      if (old.parent !== parent) actions.push("Verschieben");
      if (!isDeepStrictEqual(expected, display))
        actions.push("Karte / Reihenfolge");
    }
    if (actions.length) {
      const details = [
        old && old.name !== next.name ? "Bisher „" + old.name + "“" : "",
        old && old.parent !== parent
          ? previous + " → " + destination
          : destination,
        display.type,
        display.code,
        display.color,
        display.vk !== undefined
          ? display.vk.toLocaleString("de-DE") + " VK"
          : "",
      ];
      changes.push({
        name: next.name,
        action: actions.join(" · "),
        detail: details.filter(Boolean).join(" · "),
      });
      writes.push(next);
    }
    for (const child of stand.units) if (child.parent === id) visit(child.id);
  }
  visit("root");
  allow(
    mapped.size === rows.size,
    "Bitte zuerst alle freien Einheiten andocken.",
    400,
  );
  for (const u of planned.values()) {
    if (!used.has(u.id))
      allow(
        !names.has(u.parent + "|" + u.name.toLocaleLowerCase("de")),
        "Ein Name kollidiert mit einer bestehenden Einheit.",
        400,
      );
  }
  const review: Review = {
    name: stand.name,
    changes,
    unchanged: units.filter((u) => !used.has(u.id)).length,
    stamp: tokenHash(
      JSON.stringify([
        revision,
        stand.id,
        [...units].sort((a, b) => a.id.localeCompare(b.id)),
      ]),
    ),
  };
  return { review, writes, mapped };
}

export async function planning(
  db: Db,
  s: Scope,
  action: string,
  body?: unknown,
) {
  allow(s.admin);
  const row = (
    await db.query("SELECT revision,project FROM org_plan WHERE tenant=$1", [
      s.t,
    ])
  ).rows[0];
  const revision: number = row?.revision ?? 0;
  if (action === "read")
    return {
      revision,
      project: row?.project ?? {
        format: "OrgadO-1",
        example: false,
        current: "ist",
        variants: [liveVariant(s.state.units)],
      },
    };
  const request = z.object({ revision: z.int().nonnegative() }).parse(body);
  allow(
    request.revision === revision,
    "Eine neuere Planung liegt vor. Bitte als Datei sichern und die Planung neu öffnen.",
    409,
  );
  if (action === "save") {
    const project = planningSchema.parse(
      body && typeof body === "object" && "project" in body
        ? body.project
        : null,
    );
    await db.query(
      "INSERT INTO org_plan(tenant,revision,project) VALUES($1,$2,$3) ON CONFLICT(tenant) DO UPDATE SET revision=excluded.revision,project=excluded.project",
      [s.t, revision + 1, project],
    );
    await audit(db, s.t, s.me, "OrgadO-Planung gespeichert", s.t, {
      revision: revision + 1,
      variants: project.variants.length,
    });
    return { revision: revision + 1 };
  }
  allow(row);
  const project = planningSchema.parse(row.project);
  const { review, writes, mapped } = compare(s.state.units, project, revision);
  if (action === "preview") return review;
  allow(
    action === "apply" &&
      writes.length > 0 &&
      z.object({ stamp: z.string() }).parse(body).stamp === review.stamp,
    "Die Struktur hat sich geändert. Bitte erneut prüfen.",
    409,
  );
  for (const u of writes) {
    const old = s.state.units.find((v) => v.id === u.id);
    if (old)
      await db.query(
        "UPDATE org_unit SET parent=$3,name=$4,display=$5 WHERE tenant=$1 AND id=$2",
        [s.t, u.id, u.parent, u.name, u.display],
      );
    else
      await db.query(
        "INSERT INTO org_unit(tenant,id,parent,name,display) VALUES($1,$2,$3,$4,$5)",
        [s.t, u.id, u.parent, u.name, u.display],
      );
    await audit(db, s.t, s.me, "OrgadO-Stand übernommen", u.id, {
      revision,
      before: old,
      after: u,
    });
  }
  // Preserve identity across edits and variants after publishing new cards.
  mapped.delete("root");
  for (const v of project.variants)
    for (const u of v.units) {
      u.id = mapped.get(u.id) ?? u.id;
      if (u.parent) u.parent = mapped.get(u.parent) ?? u.parent;
    }
  await db.query(
    "UPDATE org_plan SET revision=revision+1,project=$2 WHERE tenant=$1",
    [s.t, planningSchema.parse(project)],
  );
  return { count: writes.length };
}
