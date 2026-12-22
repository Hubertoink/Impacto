import { personalWork } from "../shared/personal.ts";
import { createServer } from "node:http";
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import pg from "pg";
import type { AddressInfo } from "node:net";
import {
  progress,
  measurementAt,
  ancestors,
  impactStage,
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
  await t.test(
    "ProDo prüft Mandant, Freigaben und Version vor der Übertragung",
    async (t) => {
      const row = a.items.find((x) => x.kind === "project" && !x.archived)!;
      const path = "prodo/" + row.id;
      const old = {
        PRODO_URL: process.env.PRODO_URL,
        PRODO_BRIDGE_KEY: process.env.PRODO_BRIDGE_KEY,
      };
      const requests: Record<string, unknown>[] = [];
      const totals = { [row.id]: { done: 2, total: 3 } };
      const bridge = createServer(async (req, res) => {
        let data = "";
        for await (const part of req) data += part;
        requests.push(JSON.parse(data));
        res.setHeader("Content-Type", "application/json");
        res.end(
          JSON.stringify({
            connected: true,
            totals: { ...totals, [randomUUID()]: { done: 1, total: 1 } },
          }),
        );
      });
      t.after(() => {
        bridge.close();
        for (const [name, value] of Object.entries(old)) {
          if (value === undefined) delete process.env[name];
          else process.env[name] = value;
        }
      });
      await new Promise<void>((resolve) =>
        bridge.listen(0, "127.0.0.1", resolve),
      );
      process.env.PRODO_URL =
        "http://127.0.0.1:" + (bridge.address() as AddressInfo).port;
      delete process.env.PRODO_BRIDGE_KEY;
      await demo(path, undefined, 404);
      process.env.PRODO_BRIDGE_KEY = randomUUID();
      await other(path, undefined, 403);
      await demo(path, { action: "project", version: row.version - 1 }, 409);
      await demo(
        path,
        { action: "project", version: row.version, person: b.me },
        400,
      );
      assert.equal(requests.length, 0);
      const response = await demo(path, {
        action: "project",
        version: row.version,
      });
      assert.ok(
        !JSON.stringify(response).includes(process.env.PRODO_BRIDGE_KEY),
      );
      assert.deepEqual(requests[0], {
        action: "project",
        tenant: a.tenant.id,
        person: a.me,
        item: row.id,
        details: {
          title: row.title,
          description: "",
          goal: "",
          due: row.data.due || null,
          period: row.period,
          owner: null,
        },
      });
      assert.deepEqual(await demo("prodo/overview"), { totals });
      assert.deepEqual(await other("prodo/overview"), { totals: {} });
    },
  );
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
  await t.test(
    "Wirkungsziel erscheint beim zugeordneten strategischen Ziel",
    async () => {
      const goal = a.items.find((i) => i.kind === "goal")!;
      const { id } = await demo("items", {
        kind: "impact",
        title: "Jugendliche gestalten das Programm mit",
        owner: a.me,
        unit: goal.unit,
        period: goal.period,
        status: "Im Plan",
        links: [goal.id],
        data: {},
      });
      const next: State = await demo("state");
      const created = next.items.find((i) => i.id === id)!;
      assert.equal(impactStage(created), "Outcome");
      assert.ok(ancestors(created, next.items).has(goal.id));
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
        measurementAt(state.items[0], state.checks, Infinity).target,
        0,
      );
      assert.equal(
        measurementAt(state.items[0], state.checks, 0).value,
        undefined,
      );
      assert.equal(
        measurementAt(state.items[0], state.checks.slice(1), Date.now() + 10000)
          .target,
        50,
      );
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
  await t.test(
    "Hierarchie, Rollen und Mehrfachmitgliedschaften",
    async (sub) => {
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
      const before: State = await reader("state");
      const path = "items/" + before.items[0].id + "/status";
      const status = { version: before.items[0].version, status: "Gefährdet" };
      await reader(path, status, 403);
      await editor(path, { ...status, status: "ungültig" }, 400);
      await editor(path, status);
      await editor(path, status, 409);
      const after: State = await reader("state");
      assert.equal(after.items[0].status, "Gefährdet");
      assert.deepEqual(after.items[0].data, before.items[0].data);
      assert.deepEqual(after.checks, before.checks);
      assert.equal(
        (await editor("history/" + before.items[0].id))[0].action,
        "Status geändert",
      );
      await reader("org-planning", undefined, 403);
      await sub.test(
        "Maßnahmenanhänge erben Rechte, behalten Endungen und erlauben nur HTTPS",
        async () => {
          const file = {
            name: "Übersicht.txt",
            bytes: Buffer.from("Text").toString("base64"),
          };
          const draft = {
            ...item,
            kind: "project",
            unit: leaf,
            title: "Arbeitsgruppe",
            data: {},
            additions: [
              { attachment: { type: "file" }, file },
              { attachment: { type: "link", url: "https://example.org/doc" } },
            ],
          };
          const { id } = await editor("items", draft);
          const path = "documents/" + id;
          const list = await reader(path);
          assert.equal(list.length, 2);
          const doc = list.find((r: any) => !r.url);

          const link = list.find((r: any) => r.url);
          const correction = {
            action: "rename",
            title: "Handbuch",
            id: link.id,
            url: "https://example.org/handbuch.pdf",
          };
          await reader(path, correction, 403);
          await editor(
            path,
            { ...correction, url: "http://example.org/handbuch.pdf" },
            400,
          );
          await editor(path, { ...correction, id: doc.id }, 400);
          await editor(path, correction);
          assert.equal(
            (await reader(path)).find((r: any) => r.id === link.id).url,
            correction.url,
          );
          assert.equal(doc.size, 4);
          assert.ok(!doc.contents);
          await demo(path, undefined, 403);
          await demo(path + "/" + doc.id, undefined, 403);
          await reader(path, { action: "remove", id: doc.id }, 403);
          await editor(path, {
            action: "rename",
            title: "Bericht",
            id: doc.id,
          });
          assert.ok(
            (await reader(path)).some((r: any) => r.title === "Bericht.txt"),
          );
          await editor(
            path,
            {
              action: "add",
              attachment: { type: "link", url: "javascript:alert(1)" },
            },
            400,
          );
          await editor(
            path,
            {
              action: "add",
              attachment: { type: "file" },
              file: { ...file, name: "x.pdf" },
            },
            400,
          );
          await editor(path, { action: "remove", id: doc.id });
          assert.equal((await editor(path)).length, 1);
          await editor(path + "/" + doc.id, undefined, 403);
          await editor(
            "items",
            {
              ...draft,
              additions: [
                { attachment: { type: "link", url: "http://example.org" } },
              ],
            },
            400,
          );
          assert.equal(
            (await reader("state")).items.filter(
              (i: Entry) => i.title === draft.title,
            ).length,
            1,
          );
        },
      );
      await reader("logout", {});
      await reader("state", undefined, 401);
    },
  );
  await t.test(
    "Zusätzliche Zuständigkeiten bleiben im Check-in und in Versionen erhalten",
    async () => {
      const r: State = await other("state");
      const entry = r.items.find((i) => i.unit !== unit)!;
      const person = entry.owner;
      const extras = {
        owner: r.me,
        extraOwners: [person],
        unit,
        extraUnits: [entry.unit],
      };
      const { id: key } = await other("items", { ...item, ...extras });
      const path = "items/" + key;
      const check = {
        version: 1,
        confidence: null,
        value: 55,
        status: "Im Plan",
        note: "",
      };
      await other(
        path + "/check",
        { ...check, assignments: { ...extras, extraOwners: [a.me] } },
        400,
      );
      await other(
        path + "/check",
        { ...check, assignments: { ...extras, extraOwners: [r.me] } },
        400,
      );
      await other(
        path + "/check",
        { ...check, assignments: { ...extras, extraUnits: [kr.unit] } },
        403,
      );
      await editor(path + "/check", check, 403);
      await other(path + "/check", {
        ...check,
        assignments: { ...extras, owner: person, extraOwners: [r.me] },
      });
      await other(path + "/check", { ...check, version: 2 });
      const current: Entry = (await other("state")).items.find(
        (x: Entry) => x.id === key,
      );
      assert.deepEqual(current.extraOwners, [r.me]);
      assert.equal(current.owner, person);
      assert.deepEqual(current.extraUnits, [entry.unit]);
      assert.deepEqual(
        (await other("history/" + key))[2].snapshot.extraOwners,
        [person],
      );
      await other(path + "/edit", {
        ...current,
        extraOwners: [],
        extraUnits: [],
      });
      const latest = (await other("history/" + key))[0].snapshot;
      assert.deepEqual(latest.extraOwners, []);
      assert.deepEqual(latest.extraUnits, []);
      await other("avatar", { avatar: "https://example.org/a.jpg" }, 400);
      await other("avatar", { avatar: null });
      await editor("photos", { query: "Test" }, 403);
    },
  );
  await t.test(
    "StatO verweigert Fremdzugriff und schützt Stichtage und Abschlüsse",
    async () => {
      const path = "integrations/stato";
      const source = {
        organization: "Nord",
        title: "Treff",
        scope: "Offene Tür",
        metric: "Besuche",
        year: "2026",
        asOf: "2026-03-31",
        value: 1234,
        status: "Festgelegt",
        changed: false,
        requirement: "Mindestens 2.000",
      };
      const body = { unit, source, version: 0 };
      await demo(path, body, 403);
      await editor(path, body, 403);
      await other(
        path,
        { ...body, source: { ...source, review: "intern" } },
        400,
      );
      await other(path, { ...body, source: { ...source, value: null } }, 400);
      const result = await other(path, body);
      const first = ((await other("state")) as State).items.find(
        (r) => r.id === result.id,
      )!;
      assert.equal(first.data.value, 1234);
      assert.equal(first.data.level, "Output");
      assert.equal(first.data.target, undefined);
      assert.equal(first.status, "Offen");
      await other(path, body, 409);
      await other(path, { ...body, version: 1 }, 409);
      await other(
        path,
        { ...body, version: 1, source: { ...source, asOf: "2026-01-31" } },
        409,
      );
      await other(
        "items/" + result.id + "/check",
        { version: 1, value: 8, note: "", status: "Offen", confidence: null },
        409,
      );
      const closed = {
        ...source,
        asOf: "2026-12-31",
        status: "Abgeschlossen",
        value: 2000,
        changed: true,
      };
      await other(path, { ...body, version: 1, source: closed });
      await other(
        path,
        { ...body, version: 2, source: { ...closed, value: 2001 } },
        409,
      );
      const latest: State = await other("state");
      assert.equal(
        latest.items.find((r) => r.id === result.id)?.data.value,
        2000,
      );
      assert.equal(latest.checks.filter((r) => r.item === result.id).length, 2);
      assert.equal(
        (await other("history/" + result.id))[0].action,
        "StatO-Import",
      );
    },
  );
  await t.test(
    "Statistikreihe ohne Jahresziel mit unveränderter Frist und getrennten Messständen",
    async () => {
      const path = "integrations/stato";
      const source = {
        kind: "statistics",
        organization: "Testhaus",
        metric: "Öffnungsstunden (summiert)",
        scope: "Offene Tür",
        period: "2026-Q1",
        from: "2026-01-01",
        asOf: "2026-01-31",
        value: 42.5,
      };
      const body = { source, version: 0, unit };
      await editor(path, body, 403);
      await demo(path, body, 403);
      for (const patch of [
        { scope: "Alle Angebote" },
        { asOf: "2026-04-15" },
        { value: -1 },
        { title: "Person" },
        { metric: "Besuche" },
      ])
        await other(path, { ...body, source: { ...source, ...patch } }, 400);
      const { id } = await other(path, body);
      const entry = ((await other("state")) as State).items.find(
        (i) => i.id === id,
      )!;
      assert.equal(entry.data.measure, "h");
      assert.equal(entry.data.value, 42.5);
      assert.equal(entry.period, "2026-Q1");
      const edit = {
        ...entry,
        data: { ...entry.data, due: "2026-04-15", target: 140 },
      };
      await other(
        "items/" + id + "/edit",
        { ...edit, data: { ...edit.data, due: "2026-02-29" } },
        400,
      );
      await other("items/" + id + "/edit", edit);
      await other(path, { ...body, version: 2 }, 409);
      const next = {
        ...body,
        version: 2,
        source: { ...source, asOf: "2026-02-28", value: 83 },
      };
      assert.equal((await other(path, next)).id, id);
      await other(path, { ...body, version: 3 }, 409);
      const state: State = await other("state");
      const saved = state.items.find((i) => i.id === id)!;
      assert.equal(saved.data.due, "2026-04-15");
      assert.equal(saved.data.target, 140);
      assert.equal(saved.data.value, 83);
      assert.equal(
        state.checks.filter((c) => c.item === id && c.note.startsWith("StatO"))
          .length,
        2,
      );
      await editor("items/" + id + "/unlink-stato", { version: 3 }, 403);
      await other("items/" + id + "/unlink-stato", { version: 3 });
      const detached: State = await other("state");
      assert.equal(detached.items.find((i) => i.id === id)!.stato, null);
      await other(
        path,
        {
          ...next,
          attach: id,
          version: 4,
          source: { ...next.source, metric: "Besuche", value: 15 },
        },
        400,
      );
      const reattached = await other(path, { ...next, attach: id, version: 4 });
      assert.equal(reattached.id, id);
    },
  );
  await t.test(
    "OrgadO ergänzt nur neue Einheiten, Vision und Entscheidungen bleiben geschützt",
    async () => {
      const path = "integrations/orgado";
      const nodes = [
        { id: "root", parent: null, name: "Externe Wurzel" },
        { id: "a", parent: "root", name: "Nord" },
        { id: "b", parent: "a", name: "Offener Treff" },
      ];
      const body = { parent: unit, units: nodes, count: 1 };
      await editor(path, body, 403);
      await demo(path, body, 400);
      await other(
        path,
        {
          ...body,
          units: [...nodes, { id: "loop", name: "Kreis", parent: "loop" }],
        },
        400,
      );
      await other(
        path,
        { ...body, units: [{ ...nodes[0], people: ["x"] }] },
        400,
      );
      await other(path, body);
      await other(path, body, 409);
      const result: State = await other("state");
      const north = result.units.filter((u) => u.name === "Nord");
      assert.equal(north.length, 1);
      assert.equal(
        result.units.find((u) => u.name === "Offener Treff")?.parent,
        north[0].id,
      );
      const style = {
        type: "Jugendtreff",
        color: "Petrol",
        code: "JT 01",
        vk: 1.75,
      };
      const styled = {
        ...body,
        units: [...nodes.slice(0, 2), { ...nodes[2], ...style }],
        updateStyle: true,
      };
      await editor(path, styled, 403);
      await other(
        path,
        {
          ...styled,
          units: [...nodes.slice(0, 2), { ...nodes[2], color: "ungültig" }],
        },
        400,
      );
      await other(path, styled);
      await other(path, styled, 409);
      const styledState: State = await other("state");
      const entry = styledState.units.find((u) => u.name === "Offener Treff");
      assert.deepEqual(entry?.display, style);
      assert.equal(entry?.parent, north[0].id);
      assert.equal(styledState.units.length, result.units.length);
      const vision = { vision: "Junge Menschen gestalten mit.", before: null };
      await editor("admin/vision", vision, 403);
      await other("admin/vision", vision);
      await other("admin/vision", vision, 409);
      assert.equal((await other("state")).tenant.vision, vision.vision);
      assert.notEqual((await demo("state")).tenant.vision, vision.vision);
      await editor(
        "items",
        { ...item, kind: "decision", unit: north[0].id },
        403,
      );
    },
  );
  await t.test(
    "OrgadO-Planung isoliert Entwürfe und prüft vor der Übernahme den aktuellen Stand",
    async () => {
      const path = "org-planning";
      await editor(path, undefined, 403);
      const draft = await other(path);
      await editor(path, draft, 403);
      assert.equal(draft.revision, 0);
      const rows = draft.project.variants[0].units;
      const staff = {
        ...rows.find((u: { id: string }) => u.id === "root"),
        id: "newStaff",
        name: "Koordination",
        parent: "root",
        code: "",
        type: "Stabsstelle",
        staffLayout: "side",
        vk: 1.75,
        people: [{ name: "Privat", role: "Leitung" }],
        tasks: "Vertraulich",
      };
      rows.push(staff);
      staff.parent = "newStaff";
      await other(path, draft, 400);
      staff.parent = "root";
      const saved = await other(path, draft);
      await other(path, draft, 409);
      assert.equal((await demo(path)).revision, 0);
      assert.doesNotMatch(
        JSON.stringify(await other("state")),
        /Koordination|Vertraulich/,
      );
      const preview = await other(path + "/preview", saved);
      assert.deepEqual(
        preview.changes.map((c: { name: string }) => c.name),
        ["Koordination"],
      );
      await other("admin/unit", { name: "Später ergänzt", parent: unit });
      await other(path + "/apply", { ...saved, stamp: preview.stamp }, 409);
      const next = await other(path + "/preview", saved);
      assert.equal(next.unchanged, 1);
      await other(path + "/apply", { ...saved, stamp: next.stamp });
      const live: State = await other("state");
      const u = live.units.find((v) => v.name === "Koordination")!;
      assert.equal(u.display?.staffLayout, "side");
      assert.equal(u.display?.vk, 1.75);
      assert.ok(live.units.some((v) => v.name === "Später ergänzt"));
      assert.doesNotMatch(JSON.stringify(live), /Privat|Vertraulich/);
      const reopened = await other(path);
      assert.match(JSON.stringify(reopened.project), /Vertraulich/);
      assert.deepEqual(
        (await other(path + "/preview", { revision: reopened.revision }))
          .changes,
        [],
      );
      const moved = reopened.project.variants[0].units.find(
        (v: { id: string }) => v.id === u.id,
      );
      moved.parent = null;
      const free = await other(path, reopened);
      await other(path + "/preview", free, 400);
    },
  );
  await t.test(
    "Persönlicher Assistent, MCP, Freigabe und Trennung",
    async () => {
      process.env.IMPACTO_AI_KEY = Buffer.alloc(32, 7).toString("base64");
      const { defaults } = await import("../shared/assistant.ts");
      const key = "sk-" + randomUUID();
      const before: State = await demo("state");
      const metric = before.items.find((i) => i.kind === "kr" && !i.archived)!;
      const filter = {
        period: metric.period.slice(0, 4),
        unit: "",
        pillar: "",
        mine: false,
        status: "",
        level: "",
      };
      const project = before.items.find(
        (i) =>
          i.kind === "project" &&
          !i.archived &&
          i.period.startsWith(filter.period),
      )!;
      const publicQuery =
        "Berliner Qualitätshandbuch Jugendarbeit PDF site:berlin.de";
      let searches = 0;
      const ask = {
        filter,
        page: "Strategie",
        count: 0,
        question: "Stand und Entwurf",
      };
      assert.ok(!before.aiEnabled);
      await demo("ai/chat", ask, 409);
      let version = "gpt-6.3-astra",
        calls = 0;
      const original = global.fetch;
      try {
        global.fetch = async (url, init) => {
          if (!String(url).startsWith("https://api.openai.com/v1/"))
            return original(url, init);
          if (
            new Headers(init?.headers).get("authorization") !==
            "Bearer " + key
          )
            return new Response("", { status: 401 });
          if (String(url).endsWith("/models"))
            return Response.json({ data: [{ id: version }] });
          const data = JSON.parse(String(init?.body));
          calls++;
          assert.equal(data.reasoning.effort, "medium");
          assert.equal(data.model, version);
          assert.equal(data.store, false);
          const fn = (name: string, args: unknown) =>
            Response.json({
              status: "completed",
              output: [
                {
                  type: "function_call",
                  name,
                  arguments: JSON.stringify(args),
                  call_id: "x",
                },
              ],
            });
          if (data.tools[0].name === "ping") return fn("ping", {});

          if (data.tools[0].type === "web_search") {
            searches++;
            assert.equal(data.tools.length, 1);
            assert.equal(data.input, publicQuery);
            assert.equal(data.tool_choice, "required");
            assert.ok(!JSON.stringify(data).includes(project.id));
            assert.ok(!JSON.stringify(data).includes(project.title));
            const cite = {
              type: "url_citation",
              start_index: 7,
              end_index: 10,
              url: "https://example.org/publikationen/?page=2",
              title: "Publikationen",
            };
            return Response.json({
              status: "completed",
              output: [
                { type: "web_search_call", status: "completed" },
                {
                  type: "message",
                  content: [
                    {
                      type: "output_text",
                      text: "Quelle (1) PDF (2)",
                      annotations: [
                        cite,
                        { ...cite, url: "http://example.org/insecure" },
                        {
                          ...cite,
                          start_index: 15,
                          end_index: 18,
                          title: "Handbuch",
                          url: "https://example.org/handbuch.pdf",
                        },
                        cite,
                      ],
                    },
                  ],
                },
              ],
            });
          }
          const last = data.input.at(-1);
          if (
            last.role === "user" &&
            JSON.parse(last.content).question === "Handbuch verlinken"
          )
            return fn("answer", {
              text: "Bitte prüfen.",
              sources: [project.id],
              research: { query: "Handbuch", project: project.id },
              drafts: [
                {
                  action: "attach",
                  ref: project.id,
                  kind: "project",
                  attachment: {
                    type: "link",
                    url: "https://example.org/unverified",
                  },
                },
              ],
            });
          if (last.type !== "function_call_output")
            return fn("detail", { id: metric.id });
          const item = JSON.parse(last.output);
          assert.equal(item.title, metric.title);
          assert.equal(item.owners, undefined);
          assert.equal(item.description, undefined);
          assert.ok(!item.history.some((i: any) => i.note));
          assert.ok(!JSON.stringify(data).includes(key));
          return fn("answer", {
            text: "Vorschlag",
            sources: [metric.id, randomUUID()],
            chart: [metric.id],
            drafts: [
              {
                action: "create",
                ref: "feld",
                kind: "pillar",
                title: "Testfeld",
              },
              {
                action: "create",
                ref: "ziel",
                kind: "goal",
                title: "Testziel",
                parent: "feld",
              },
              {
                action: "check",
                ref: metric.id,
                kind: "kr",
                value: 7,
                note: "Neuer Stand",
              },
              {
                action: "edit",
                ref: randomUUID(),
                kind: "goal",
                title: "Unbekannt",
              },
            ],
          });
        };
        await demo(
          "ai/settings",
          { key: "sk-" + randomUUID(), config: defaults },
          502,
        );
        assert.equal((await demo("state")).aiEnabled, false);
        await demo("ai/settings", { key, config: defaults });
        assert.ok((await demo("state")).aiEnabled);
        assert.ok(!JSON.stringify(await demo("ai/settings")).includes(key));
        assert.ok(
          !(
            await pool.query("select secret from ai_settings where person=$1", [
              a.me,
            ])
          ).rows[0].secret.includes(key),
        );
        assert.ok(!(await other("state")).aiEnabled);
        version = "gpt-6.4-astra";
        const chat = await demo("ai/chat", ask);
        assert.equal(calls, 3);
        const r = chat.messages[0];
        assert.deepEqual(r.sources, [metric.id]);
        assert.equal(r.drafts.length, 3);
        assert.equal(r.model, version);
        assert.equal((await demo("state")).items.length, before.items.length);
        const apply = { id: chat.id, index: 0, rows: r.drafts };
        await other("ai/apply", apply, 403);
        await demo("ai/apply", { ...apply, rows: r.drafts.slice(1) }, 400);
        assert.equal((await demo("state")).items.length, before.items.length);
        const done = await demo("ai/apply", apply);
        await demo("ai/apply", apply, 409);
        assert.deepEqual(
          done.messages[0].actions.map((x: any) => x.action),
          ["create", "create", "check"],
        );
        const [pillar, goal] = done.messages[0].applied;
        const after: State = await demo("state");
        assert.ok(
          after.items.find((i) => i.id === goal)?.links.includes(pillar),
        );
        assert.equal(
          after.items.find((i) => i.id === metric.id)?.data.value,
          7,
        );
        assert.equal((await demo("ai/history")).length, 1);

        const web = { approved: true, query: publicQuery };
        await demo("ai/chat", { ...ask, web }, 409);
        const plan = await demo("ai/chat", {
          ...ask,
          question: "Handbuch verlinken",
        });
        assert.equal(plan.messages[0].research.project, project.id);
        assert.equal(plan.messages[0].drafts.length, 0);
        const confirm = {
          ...ask,
          id: plan.id,
          count: 1,
          question: "Websuche",
          web,
        };
        await demo(
          "ai/chat",
          { ...confirm, web: { ...web, approved: false } },
          400,
        );
        assert.equal(searches, 0);
        const docs = "documents/" + project.id;
        const initial = (await demo(docs)).length;
        const result = (await demo("ai/chat", confirm)).messages[1];
        assert.equal(searches, 1);
        assert.equal(result.text, "Quelle [1] PDF [2]");
        assert.equal(result.web.sources.length, 2);
        assert.equal(
          result.drafts[0].attachment.url,
          "https://example.org/handbuch.pdf",
        );
        await demo("ai/chat", confirm, 409);
        assert.equal(searches, 1);
        assert.equal((await demo(docs)).length, initial);
        await demo("ai/apply", { id: plan.id, index: 1, rows: result.drafts });
        assert.equal((await demo(docs)).length, initial + 1);
        assert.equal(
          (await demo(docs))[0].url,
          "https://example.org/handbuch.pdf",
        );
        await demo("ai/remove", {});
        assert.equal((await demo("state")).aiEnabled, false);
        assert.equal(
          (await pool.query("select * from ai_thread where person=$1", [a.me]))
            .rowCount,
          0,
        );
      } finally {
        global.fetch = original;
      }
    },
  );
  await t.test("Mandantensperre beendet bestehende Sitzungen", async () => {
    await platform("admin/toggle", { id: b.tenant.id, active: false });
    await other("state", undefined, 401);
    await other("login", { slug: "test", email, password }, 401);
  });
});

test("Eigene Fristen, geteilte Verantwortung und Status über den Jahreswechsel", () => {
  const task = (
    id: string,
    due?: string,
    status: Entry["status"] = "Offen",
  ): Entry => ({
    id,
    title: id,
    owner: "me",
    unit: "here",
    data: { due },
    kind: "project",
    period: "2026",
    archived: false,
    version: 1,
    links: [],
    status,
  });
  const rows = personalWork(
    [
      task("finished", "2026-01-01", "Abgeschlossen"),
      task("critical", undefined, "Kritisch"),
      task("soon", "2027-01-04"),
      task("later", "2027-01-05"),
      task("today", "2026-12-28"),
      { ...task("other"), owner: "other" },
      { ...task("archive"), archived: true },
      { ...task("shared", "2026-12-27"), owner: "other", extraOwners: ["me"] },
    ],
    "me",
    [],
    new Date(2026, 11, 28, 23, 59),
  );
  assert.deepEqual(
    rows.map((t) => t.item.id),
    ["shared", "today", "soon", "critical", "later", "finished"],
  );
});
