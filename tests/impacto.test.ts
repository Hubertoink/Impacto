import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import pg from "pg";
import type { AddressInfo } from "node:net";
import {
  progress,
  ancestors,
  type State,
  type Entry,
} from "../shared/domain.ts";

test("ImpactO mit separatem PostgreSQL-Schema", async (t) => {
  const url = new URL(process.env.DATABASE_URL!);
  const admin = new pg.Client({ connectionString: url.href });
  await admin.connect();
  const schema = "test_" + randomUUID().replaceAll("-", "");
  await admin.query("CREATE SCHEMA " + schema);
  url.searchParams.set("options", "-c search_path=" + schema);
  process.env.DATABASE_URL = url.href;
  process.env.ENABLE_DEMO = "true";
  process.env.ADMIN_PASSWORD = randomUUID();
  process.env.APP_ORIGIN = "http://localhost:5186";
  const { app } = await import("../server/app.ts");
  const { initialize } = await import("../server/seed.ts");
  const { pool } = await import("../server/db.ts");
  const server = app.listen(0, "127.0.0.1");
  t.after(async () => {
    server.close();
    await pool.end();
    await admin.query("DROP SCHEMA " + schema + " CASCADE");
    await admin.end();
  });
  assert.equal(
    (await pool.query("select current_schema()")).rows[0].current_schema,
    schema,
  );
  await initialize();
  await initialize();
  const base =
    "http://127.0.0.1:" + (server.address() as AddressInfo).port + "/api/";
  function client() {
    let cookie = "";
    return async (path: string, body?: unknown, expected = 200) => {
      const result = await fetch(base + path, {
        method: body ? "POST" : "GET",
        headers: {
          cookie,
          "content-type": "application/json",
          "x-impacto": "1",
        },
        body: body ? JSON.stringify(body) : undefined,
      });
      const data = await result.json();
      assert.equal(
        result.status,
        expected,
        path + " " + (data.error || result.status),
      );
      cookie = result.headers.get("set-cookie")?.split(";")[0] || cookie;
      return data;
    };
  }
  const platform = client(),
    demo = client(),
    other = client(),
    reader = client(),
    editor = client();
  const password = randomUUID(),
    email = "test@example.org";
  await t.test("Anmeldung und tenantgebundenes Provisionieren", async () => {
    await demo("state", undefined, 401);
    await demo("login", { demo: true });
    await demo("admin/tenant", {}, 403);
    await platform("login", {
      slug: "verwaltung",
      email: process.env.ADMIN_EMAIL || "admin@impacto.local",
      password: process.env.ADMIN_PASSWORD,
    });
    await platform("admin/tenant", {
      name: "Test",
      slug: "test",
      email,
      password,
      admin: "Leitung",
    });
    await other("login", { slug: "test", email, password });
  });
  const a: State = await demo("state"),
    b: State = await other("state");
  const kr = a.items.find((i) => i.kind === "kr")!;
  const unit = b.units[0].id;
  const item = {
    kind: "kpi",
    owner: b.me,
    unit,
    status: "Im Plan",
    period: "2026",
    title: "KPI",
    links: [],
    data: { baseline: 100, target: 50, value: 75 },
  };
  await t.test(
    "Mandantenisolierung bei Lesen, Schreiben, Zuordnungen und Versionen",
    async () => {
      assert.equal(b.items.length, 0);
      assert.equal(b.checks.length, 0);
      assert.equal(b.people.length, 1);
      await other("items/" + kr.id + "/archive", { version: 1 }, 403);
      await other("history/" + kr.id, undefined, 403);
      await other("items", { ...item, unit: kr.unit }, 403);
      await other("items", { ...item, owner: kr.owner }, 400);
      await other(
        "items",
        { ...item, links: [a.items.find((i) => i.kind === "goal")!.id] },
        400,
      );
      await other("admin/unit", { name: "Fremd", parent: kr.unit }, 400);
    },
  );
  await t.test(
    "Zielpfade, Wirkung, qualitative Grenzen und Check-in",
    async () => {
      const ids = ancestors(kr, a.items);
      const impact = a.items.find((i) => i.kind === "impact" && ids.has(i.id))!;
      for (const k of ["pillar", "goal", "objective", "impact"])
        assert.ok(a.items.some((i) => i.kind === k && ids.has(i.id)));
      assert.ok(
        a.items.some((i) => i.kind === "kpi" && i.links.includes(impact.id)),
      );
      assert.equal(progress(impact, a.items, a.checks), null);
      const path = "items/" + kr.id + "/check",
        change = {
          version: 1,
          confidence: 20,
          value: kr.data.target,
          status: "Kritisch",
          note: "Unsicherheit",
        };
      await demo(path, change);
      await demo(path, change, 409);
      const next: State = await demo("state");
      const changed = next.items.find((i) => i.id === kr.id)!;
      assert.equal(progress(changed, next.items, next.checks), 100);
      assert.equal(changed.status, "Kritisch");
      assert.deepEqual(
        next.items.find((i) => i.id === impact.id),
        impact,
      );
      assert.equal((await demo("history/" + kr.id)).length, 2);
      const qualitative = {
        ...item,
        data: { qualitative: true, interpretation: "Beobachtung" },
      } as unknown as Entry;
      assert.equal(progress(qualitative, [], []), null);
    },
  );
  const id = (await other("items", item)).id;
  await t.test(
    "KPI ändern, historische Messstände, Archiv und Wiederherstellung",
    async () => {
      await other("items/" + id + "/edit", {
        ...item,
        version: 1,
        data: { ...item.data, target: 0 },
      });
      const state: State = await other("state");
      assert.equal(progress(state.items[0], state.items, state.checks), 25);
      assert.equal(
        progress(
          state.items[0],
          state.items,
          state.checks.slice(1),
          Date.now() + 10000,
        ),
        50,
      );
      await other("items/" + id + "/archive", { version: 2 });
      assert.ok((await other("state")).items[0].archived);
      await other("items/" + id + "/restore", { version: 3 });
      assert.equal((await other("history/" + id)).length, 4);
    },
  );
  await t.test("Hierarchie, Rollen und Mehrfachmitgliedschaften", async () => {
    const child = (await other("admin/unit", { name: "Nord", parent: unit }))
      .id;
    const leaf = (await other("admin/unit", { name: "Treff", parent: child }))
      .id;
    await other("admin/unit", { id: child, name: "Nord", parent: leaf }, 400);
    for (const [client, role] of [
      [reader, "reader"],
      [editor, "editor"],
    ] as const) {
      const email = role + "@example.org";
      await other("admin/person", {
        name: role,
        email,
        password,
        active: true,
        memberships: [
          { unit: child, role },
          ...(role === "editor" ? [{ unit, role: "reader" }] : []),
        ],
      });
      await client("login", { slug: "test", email, password });
      await client("admin/unit", { name: "Nein", parent: child }, 403);
      await client("items/" + id + "/archive", { version: 4 }, 403);
    }
    const r: State = await reader("state");
    assert.equal(r.items.length, 0);
    assert.equal(r.units.length, 2);
    await reader("items", { ...item, unit: leaf, owner: r.me }, 403);
    await editor("items", {
      ...item,
      unit: leaf,
      owner: (await editor("state")).me,
    });
    assert.equal((await reader("state")).items.length, 1);
    await reader("logout", {});
    await reader("state", undefined, 401);
  });
  await t.test("Mandantensperre beendet bestehende Sitzungen", async () => {
    await platform("admin/toggle", { id: b.tenant.id, active: false });
    await other("state", undefined, 401);
    await other("login", { slug: "test", email, password }, 401);
  });
});
