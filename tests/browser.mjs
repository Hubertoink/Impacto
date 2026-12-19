import { chromium } from "playwright";
import pg from "pg";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
const schema = "browser_" + randomUUID().replaceAll("-", "");
const url = new URL(process.env.DATABASE_URL);
const db = new pg.Client({ connectionString: url.href });
await db.connect();
await db.query("CREATE SCHEMA " + schema);
url.searchParams.set("options", "-c search_path=" + schema);
process.env.DATABASE_URL = url.href;
process.env.APP_ORIGIN = "http://127.0.0.1:5189";
process.env.ENABLE_DEMO = "true";
process.env.ADMIN_PASSWORD = randomUUID();
const { app } = await import("../server/app.ts");
const { initialize } = await import("../server/seed.ts");
const { pool } = await import("../server/db.ts");
let b, server;
try {
  assert.equal(
    (await pool.query("select current_schema()")).rows[0].current_schema,
    schema,
  );
  await initialize();
  server = app.listen(5189, "127.0.0.1");
  b = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  const p = await b.newPage({ viewport: { width: 1366, height: 800 } });
  const errors = [];
  p.on("pageerror", (err) => errors.push(err));
  p.setDefaultTimeout(4500);
  await p.goto(process.env.APP_ORIGIN);
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  await click("Demo öffnen");
  await p.locator(".chart").waitFor();
  await click("Kennzahlen");
  await click("Kennzahl erstellen");
  await p.getByLabel("Titel").fill("Testwert");
  await p.getByLabel("Zielwert").fill("100");
  await p.getByLabel("Aktueller Wert").fill("40");
  await click("Speichern");
  await p.locator(".record").filter({ hasText: "Testwert" }).click();
  await click("Check-in");
  await p.getByLabel("Aktueller Wert").fill("76");
  await p
    .getByLabel("Fachliche Einschätzung")
    .fill("Rückmeldungen sind offen.");
  await click("Check-in speichern");
  await p.getByText("Rückmeldungen sind offen.").first().waitFor();
  await click("Bearbeiten");
  await p.getByLabel("Titel").fill("Überarbeitet");
  await click("Speichern");
  await click("Archivieren");
  await click("Archiv");
  await p.getByText("Überarbeitet").click();
  await click("Wiederherstellen");
  await click("Archiv");
  await p
    .locator(".record")
    .filter({ hasText: "Überarbeitet" })
    .getByText("76 %")
    .waitFor();
  await click("Übersicht");
  await click("Filter");
  await p
    .getByLabel("Zielstatus", { exact: false })
    .first()
    .selectOption({ label: "Kritisch" });
  await click("Anwenden");
  await p.locator(".ring strong").getByText("2", { exact: true }).waitFor();
  for (const width of [1440, 1024, 810, 390, 360]) {
    await p.setViewportSize({ width, height: 800 });
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      "Überbreite bei " + width,
    );
  }
  await click("Menü");
  await click("Organisation");
  await p.getByText("Organisationseinheiten", { exact: true }).waitFor();
  await click("Mein Konto");
  await p.getByRole("menuitem", { name: "Abmelden" }).click();
  await p.getByRole("heading", { name: "Anmelden" }).waitFor();
  assert.deepEqual(errors, []);
  console.log("Browserprüfung erfolgreich");
} finally {
  await b?.close();
  server?.close();
  await pool.end();
  await db.query("DROP SCHEMA " + schema + " CASCADE");
  await db.end();
}
