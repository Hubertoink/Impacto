import { zipSync, strToU8 } from "fflate";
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
  b = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    // Render a real scrollbar so width regressions are visible in headless Chromium.
    ignoreDefaultArgs: ["--hide-scrollbars"],
    args: ["--disable-features=OverlayScrollbar"],
  });
  const p = await b.newPage({ viewport: { width: 1366, height: 800 } });
  const errors = [];
  const fontUrls = [];
  p.on("request", (r) => {
    if (r.resourceType() === "font") fontUrls.push(new URL(r.url()));
  });
  p.on("pageerror", (err) => errors.push(err));
  p.setDefaultTimeout(4500);
  await p.goto(process.env.APP_ORIGIN);
  const click = (name) => p.getByRole("button", { name, exact: true }).click();
  await click("Demo öffnen");
  await p.locator(".nextTask").waitFor();
  await p.setViewportSize({ width: 1440, height: 940 });
  await p.evaluate(() => document.fonts.ready);
  const position = () =>
    p.locator(".personal").evaluate((el) => {
      const r = el.getBoundingClientRect();
      return [r.left, r.right];
    });
  const initialPosition = await position();
  const header = p.locator("header");
  const toggleRail = p.locator(".workspaceLabel .railToggle");
  const glass = await header.evaluate((el) => {
    const style = getComputedStyle(el);
    return {
      background: style.backgroundColor,
      filter: style.backdropFilter,
      grain: getComputedStyle(el, "::before").backgroundImage,
    };
  });
  assert.match(glass.background, /^rgba\(.+, 0\.\d+\)$/);
  assert.match(glass.filter, /blur\(/);
  assert.match(glass.grain, /grain/);
  assert.equal(
    await p
      .locator(".rail aside")
      .evaluate((el) => getComputedStyle(el).borderRightWidth),
    "0px",
  );
  await header.locator(".headerSplash").waitFor();
  assert.ok(fontUrls.some((u) => u.pathname.includes("sansation")));
  assert.ok(fontUrls.every((u) => u.origin === process.env.APP_ORIGIN));
  assert.ok(
    await p.evaluate(
      () =>
        document.fonts.check('14px "Sansation"') &&
        getComputedStyle(document.body).fontFamily.includes("Sansation"),
    ),
  );
  await p.evaluate(() => scrollTo(0, 250));
  await p.waitForFunction(() => window.scrollY > 0);
  assert.equal((await header.boundingBox()).y, 0);
  await p.evaluate(() => scrollTo(0, 0));
  await toggleRail.click();
  await p.waitForFunction(
    () => document.querySelector(".rail").offsetWidth === 72,
  );
  assert.equal(await toggleRail.getAttribute("aria-expanded"), "false");
  await toggleRail.click();
  await p.waitForFunction(
    () => document.querySelector(".rail").offsetWidth === 236,
  );
  await p.waitForTimeout(100);

  const overflows = () =>
    p.evaluate(() => document.documentElement.scrollHeight > innerHeight);
  assert.ok(await overflows());
  await p.locator(".nextTask .statusPill").click();
  await p.getByRole("menu").waitFor();
  const menu = p.locator(".statusMenu");
  assert.equal(await menu.getByRole("menuitem").count(), 5);
  assert.equal(await menu.locator(".Mui-selected").innerText(), "Gefährdet");
  assert.notEqual(
    await menu.evaluate((el) => getComputedStyle(el).backgroundColor),
    "rgb(255, 255, 255)",
  );
  assert.ok(
    await menu
      .locator(".badge")
      .evaluateAll((nodes) =>
        nodes.every((el) => el.clientWidth >= el.parentElement.clientWidth - 1),
      ),
  );
  assert.deepEqual(await position(), initialPosition);
  await p.keyboard.press("Escape");
  await p.locator(".myKeys").getByText("Offen").click();
  await p.locator(".statusReset").waitFor();
  assert.ok(!(await overflows()));
  assert.deepEqual(await position(), initialPosition);
  await p.locator(".statusReset").click();
  await p.locator(".nextTask .primary").click();
  await p.locator(".checking").waitFor();
  assert.deepEqual(await position(), initialPosition);
  await p.locator(".checking .statusField .statusPill").click();
  await p.getByRole("menuitem", { name: "Im Plan" }).click();
  await p.locator(".checking .statusPill").getByText("Im Plan").waitFor();
  await click("Abbrechen");
  await p.locator(".nextTask .statusPill").getByText("Gefährdet").waitFor();
  await p.locator(".myKeys").getByText("Gefährdet").click();
  await p.locator(".statusReset").waitFor();
  assert.equal(await p.locator(".taskCard .badge").count(), 4);
  await p.locator(".statusReset").click();
  await p.locator(".taskTabs").getByText("Messwerte").click();
  await p.locator(".taskCard .bar").first().waitFor();
  const titles = await p.locator(".taskGrid .taskTitle").allTextContents();
  await click("Liste");
  const rows = p.locator(".taskRow");
  assert.deepEqual(await rows.locator(".taskTitle").allTextContents(), titles);
  assert.deepEqual(await position(), initialPosition);
  await rows.first().locator(".taskAction").click();
  await p.locator(".checking .metricValues").waitFor();
  await click("Abbrechen");
  await rows.first().locator(".taskTitle").click();
  await p.locator(".facts").waitFor();
  await click("Schließen");
  await rows.first().locator(".statusPill").click();
  await p.getByRole("menu").waitFor();
  await p.keyboard.press("Escape");
  for (const width of [360, 390, 810, 1024, 1366]) {
    await p.setViewportSize({ width, height: 800 });
    assert.ok(
      await p.evaluate(
        () =>
          document.documentElement.scrollWidth <=
          document.documentElement.clientWidth,
      ),
      "Listenbreite bei " + width,
    );
  }
  await p.reload();
  await p.locator(".taskList").waitFor();
  assert.equal(
    await p
      .getByRole("button", { name: "Liste", exact: true })
      .getAttribute("aria-pressed"),
    "true",
  );
  assert.deepEqual(await rows.locator(".taskTitle").allTextContents(), titles);
  await p.locator(".taskTabs").getByText("Alle").click();
  await p.locator(".moreTasks").click();
  await p.locator(".taskRow").nth(6).waitFor();
  await click("Karten");
  await p.locator(".taskCard").nth(6).waitFor();
  for (const width of [360, 390, 810, 1024, 1366]) {
    await p.setViewportSize({ width, height: 800 });
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      "Mein Bereich " + width,
    );
  }
  await click("Übersicht");
  await p.locator(".chart").waitFor();
  await click("Strategie");
  await p.goBack();
  await p.locator(".chart").waitFor();
  await p.goForward();
  await p.locator(".strategyTree").waitFor();

  await click("Galerie");
  await p.locator(".story img").first().waitFor();
  assert.equal(await p.locator(".story img").count(), 5);
  await click("Strategische Ziele");
  const namedProject = "Beteiligungskonzept entwickeln";
  await p.locator(".story .projectLink").getByText(namedProject).click();
  await p
    .getByRole("dialog")
    .getByRole("heading", { name: namedProject })
    .waitFor();
  await click("Schließen");
  await click("Handlungsfelder");
  await p.locator(".story > button").first().click();
  await click("Bearbeiten");
  const description = p.getByLabel("Beschreibung", { exact: true });
  await description.fill("Jugendforum");
  await description.selectText();
  await p.getByTitle("Fett", { exact: true }).click();
  await description.locator("b").filter({ hasText: "Jugendforum" }).waitFor();
  assert.equal(await p.locator(".richInput .preview").count(), 0);
  await p.getByLabel("Textstil").selectOption("heading");
  await description.locator("h3 b").waitFor();
  await p.keyboard.press("End");
  await p.keyboard.press("Enter");
  await p.keyboard.type("Das ist unser Ziel");
  await description
    .locator("p")
    .filter({ hasText: "Das ist unser Ziel" })
    .waitFor();
  await p.getByTitle("Aufzählung", { exact: true }).click();
  await description.locator(".richBullet").waitFor();
  await p.getByLabel("Textstil").selectOption("paragraph");
  await description.locator("p").waitFor();
  assert.ok(!(await description.innerText()).includes("**"));
  await p
    .locator(".imagePicker input[type=file]")
    .setInputFiles("public/strategy/296301.jpg");
  await p.locator(".imagePicker img[src^='data:image/jpeg']").waitFor();
  await click("Speichern");
  await p
    .locator(".facts .richHeading b")
    .filter({ hasText: "Jugendforum" })
    .waitFor();
  await click("Bearbeiten");
  await description
    .locator("h3 b")
    .filter({ hasText: "Jugendforum" })
    .waitFor();
  await description
    .locator("p")
    .filter({ hasText: "Das ist unser Ziel" })
    .waitFor();
  await click("Abbrechen");
  await click("Schließen");
  await p.locator(".story .formatted b").getByText("Jugendforum").waitFor();
  await p.locator(".story img[src^='data:image/jpeg']").waitFor();
  await click("Strategiekarte");
  await p
    .locator(".contributions .projectLink")
    .getByText(namedProject)
    .click();
  await p.locator(".panelBody h1").getByText(namedProject).waitFor();
  await click("Schließen");
  const fieldPhoto = p.locator(".pillarNode .fieldBackdrop img").first();
  await fieldPhoto.waitFor();
  assert.ok(
    await fieldPhoto.evaluate(
      (img) =>
        img.src.startsWith("data:image/jpeg") &&
        img.naturalWidth > 0 &&
        getComputedStyle(img).filter.includes("blur"),
    ),
  );
  const mapUnits = p.locator(".pillarNode .mapUnit");
  assert.deepEqual(await mapUnits.allTextContents(), [
    "Jugendbeteiligung",
    "Jugendbildung",
    "Offene Kinder- und Jugendarbeit",
    "Offene Kinder- und Jugendarbeit",
    "Jugendförderung",
  ]);
  assert.equal(
    await mapUnits.nth(2).getAttribute("title"),
    "Offene Kinder- und Jugendarbeit",
  );
  await click("Suchen");
  await p.getByLabel("Suche", { exact: true }).fill("Jugendbeteiligung");
  await p.locator(".entryLink").first().click();
  await p.locator(".facts").waitFor();
  await p.goBack();
  assert.equal(
    await p.getByLabel("Suche", { exact: true }).inputValue(),
    "Jugendbeteiligung",
  );
  await click("Schließen");
  await p.locator(".visionText").click();
  await p.getByLabel("Unsere Vision").fill("Jugendliche bestimmen mit.");
  await click("Speichern");
  await p
    .locator(".visionText")
    .getByText("Jugendliche bestimmen mit.")
    .waitFor();
  await p.locator(".goalNode .nodeContent").first().click();
  await p.locator(".facts dt svg").first().waitFor();
  await p.locator(".entryLink .fieldIcon svg").first().waitFor();
  const firstHeading = await p.locator(".panelBody h1").innerText();
  await p.locator(".entryLink").first().click();
  await p.getByRole("button", { name: "Zurück", exact: true }).waitFor();
  await p.goBack();
  await p.locator(".panelBody h1").filter({ hasText: firstHeading }).waitFor();
  await p.goForward();
  await p.getByRole("button", { name: "Zurück", exact: true }).waitFor();
  await click("Schließen");
  const vision = await p.locator(".visionText").elementHandle();
  const laneAdd = p.locator(".pillarNode>.mapAdd").first();
  const canPoint = () =>
    laneAdd.evaluate((el) => getComputedStyle(el).pointerEvents !== "none");
  await p.mouse.move(0, 0);
  assert.equal(await canPoint(), false);
  await p.locator(".goalNode").first().hover();
  assert.equal(await canPoint(), true);
  await p.mouse.move(0, 0);
  assert.equal(await canPoint(), false);
  await p.locator(".pillarNode button").first().focus();
  await p.keyboard.press("Tab");
  assert.ok(await laneAdd.evaluate((el) => el === document.activeElement));
  assert.equal(await canPoint(), true);
  const branches = p.locator(".goalBranch");
  const count = await branches.count();
  assert.ok(
    await mapUnits.evaluateAll((nodes) =>
      nodes.every(
        (n) =>
          n.getBoundingClientRect().width > 0 &&
          n.scrollWidth <= n.clientWidth + 1,
      ),
    ),
  );
  const blankField = p.locator(".pillarNode").nth(1);
  await blankField.locator("button").first().click();
  await click("Bearbeiten");
  await p.locator(".imagePicker").getByText("Entfernen").click();
  await click("Speichern");
  await p.locator(".facts").waitFor();
  await click("Schließen");
  await blankField.locator(".fieldBackdrop").waitFor({ state: "detached" });
  await blankField.getByText("Bildung und Chancengerechtigkeit").waitFor();
  const avatarOnMap = p.locator(".goalNode .mapOwners").first();
  assert.equal(
    await avatarOnMap.getAttribute("title"),
    "Verantwortlich · Lena Fischer",
  );
  assert.equal(await avatarOnMap.locator("span.avatar").innerText(), "LF");
  const goalNode = await branches.last().locator(".goalNode").elementHandle();
  await p.locator(".goalExpand").last().click();
  await p.locator(".selectedGoal>.goalDetail").waitFor();
  assert.equal(await branches.count(), count);
  assert.ok(
    await goalNode.evaluate(
      (n) =>
        n === document.querySelector(".selectedGoal>.goalNode") &&
        n.querySelector(".goalExpand").ariaExpanded === "true",
    ),
  );
  assert.equal(
    await p.locator(".goalBranch:not(.selectedGoal) .contributions").count(),
    count - 1,
  );
  assert.equal(await p.locator(".selectedGoal .contributions").count(), 0);
  await p.locator(".selectedGoal .goalExpand").click();
  await p.locator(".goalDetail").waitFor({ state: "detached" });
  await p.locator(".contributionCounts").last().click();
  await p
    .locator(".selectedField > .pillarNode .mapUnit")
    .getByText("Jugendförderung", { exact: true })
    .waitFor();
  await p.goBack();
  await p.locator(".selectedGoal").waitFor({ state: "detached" });
  assert.equal(await branches.count(), count);
  await p.goForward();
  await p.locator(".selectedGoal").waitFor();
  assert.ok(await vision.isVisible());
  await p.locator(".objectiveLabel").first().click();
  assert.equal(await p.locator(".workDetails").count(), 0);
  await p.locator(".objectiveLabel").nth(2).click();
  assert.equal(await p.locator(".workDetails").count(), 1);
  assert.equal(
    await p.getByRole("button", { name: "Ziel wechseln" }).count(),
    0,
  );
  await branches.first().locator(".goalExpand").click();
  await p
    .locator(".goalSummary")
    .getByText("Jugendbeteiligung stärken")
    .waitFor();
  assert.ok(await vision.isVisible());
  assert.equal(await p.locator(".selectedGoal").count(), 1);
  assert.equal(await p.locator(".objectiveCard").count(), 6);
  assert.equal(await p.locator(".objectiveCard .mapOwners").count(), 6);
  await p.locator(".goalOwners").click();
  await p
    .locator(".panelBody h1")
    .getByText("Jugendbeteiligung stärken")
    .waitFor();
  await click("Schließen");
  await p.locator(".scoreToggle").filter({ hasText: "82 %" }).click();
  await p
    .locator(".goalSummary p")
    .getByText(/6 von 6/)
    .waitFor();
  await p.locator(".scoreToggle").click();
  await p.locator(".workDetails").getByText("8 von 10 Einrichtungen").waitFor();
  assert.equal(
    await p.locator(".selectedGoal").getByText(namedProject).count(),
    1,
  );
  await p.locator(".goalDecisions summary").click();
  await p
    .locator(".goalDecisions")
    .getByText("Jugendforen auf weitere Standorte ausweiten?")
    .waitFor();
  await p.locator(".outcomeToggle").filter({ hasText: "72 %" }).click();
  await p.locator(".outcomeBody").getByText("Ziel 85 %").waitFor();
  await p.locator(".outcomeBody").getByText("Ist 72 %").waitFor();
  for (const width of [360, 390, 810, 1366]) {
    await p.setViewportSize({ width, height: 800 });
    await p.waitForFunction(() => {
      const frame = document.querySelector(".mapFrame"),
        detail = document.querySelector(".selectedGoal .goalDetail");
      const rect = detail.getBoundingClientRect(),
        left = frame.getBoundingClientRect().left;
      return (
        rect.left >= left - 1 &&
        rect.right <= left + frame.clientWidth + 1 &&
        detail.scrollWidth <= detail.clientWidth + 1
      );
    });
    const layout = await p.locator(".mapFrame").evaluate((el) => {
      el.scrollTop = el.scrollHeight;
      const frame = el.getBoundingClientRect();
      const zoom = document.querySelector(".zoom").getBoundingClientRect();
      const extras = el.querySelector(".goalExtras").getBoundingClientRect();
      return {
        bottom: innerHeight - frame.bottom,
        left: zoom.left - frame.left,
        clearance: zoom.top - extras.bottom,
      };
    });
    assert.ok(Math.abs(layout.bottom) <= 1, JSON.stringify(layout));
    assert.ok(layout.left >= 0 && layout.left <= 16, JSON.stringify(layout));
    assert.ok(layout.clearance >= 0, JSON.stringify(layout));
    const [first, second, details] = await Promise.all([
      p.locator(".objectiveCard").first().boundingBox(),
      p.locator(".objectiveCard").nth(1).boundingBox(),
      p.locator(".workDetails").boundingBox(),
    ]);
    assert.ok(width < 600 ? second.y > details.y : first.y === second.y);
    assert.ok(
      await p
        .locator(".mapTools .link")
        .evaluate((n) => n.clientWidth >= n.scrollWidth - 1),
    );
  }
  await p.locator(".mapFrame").evaluate((n) => (n.scrollTop = 0));
  const krPlus = p.locator(".workDetails .kr .mapAdd");
  await krPlus.hover();
  await p.waitForFunction(
    () =>
      getComputedStyle(document.querySelector(".workDetails .kr .mapAdd svg"))
        .stroke === "rgb(255, 255, 255)",
  );
  await krPlus.click();
  await p
    .locator(".pickedLink")
    .getByText("Beteiligungsformate in Einrichtungen ausbauen")
    .waitFor();
  await click("Schließen");
  await p.locator(".workDetails .project .statusPill").click();
  await p.getByRole("menuitem", { name: "Im Plan" }).click();
  await p.locator(".generalProjects .mapAdd").click();
  await p
    .locator(".pickedLink")
    .getByText("Jugendbeteiligung stärken")
    .waitFor();
  await click("Arbeitsziel hinzufügen");
  assert.equal(await p.locator(".linkResults .fieldIcon").count(), 3);
  await p.getByLabel("Arbeitsziel suchen").fill("Beteiligung und Demokratie");
  await p.locator(".linkResults button").first().click();
  assert.equal(await p.locator(".pickedLink").count(), 2);
  await p.locator(".linkSuggestion").click();
  assert.equal(await p.locator(".pickedLink").count(), 3);
  await p.locator(".pickedLink button").last().click();
  await click("Zielpfade");
  await p
    .locator(".goalPaths summary")
    .getByText("Beteiligung und Demokratie")
    .click();
  await p
    .locator(".goalPaths button")
    .filter({ hasText: "Wirkungsziel" })
    .first()
    .click();
  assert.equal(await p.locator(".pickedLink").count(), 3);
  await click("Zielpfade schließen");
  await p.locator(".statusField .statusPill").click();
  await p.getByRole("menuitem", { name: "Gefährdet" }).click();
  await p.getByTitle("Person hinzufügen", { exact: true }).click();
  await p.locator(".assignPick").getByText("Sarah Klein").click();
  await p.getByTitle("Miriam Weber entfernen").click();
  await p.getByTitle("Person hinzufügen", { exact: true }).click();
  await p.locator(".assignPick").getByText("Miriam Weber").click();
  const optional = p.locator(".panel .optionalFields");
  assert.equal(await optional.count(), 2);
  for (const section of await optional.all()) {
    assert.equal(
      await section.evaluate((el) => getComputedStyle(el).borderTopWidth),
      "0px",
    );
    await section.locator("summary .assignAdd").click();
    assert.ok(await section.locator("label").first().isVisible());
  }
  await p
    .locator("input[name=projectUrl]")
    .fill("https://example.org/workshop");
  const browseFile = async () => {
    const [chooser] = await Promise.all([
      p.waitForEvent("filechooser"),
      click("Datei auswählen"),
    ]);
    await chooser.setFiles({
      name: "Ablauf.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("Agenda"),
    });
    await p.locator(".fileBrowse").getByText("Ablauf.txt").waitFor();
  };
  await browseFile();
  await click("Datei entfernen");
  await browseFile();
  await optional.last().locator("summary").press("Space");
  await optional.first().locator("summary").press("Enter");
  assert.equal(await p.locator(".optionalFields[open]").count(), 0);
  await p.getByLabel("Titel").fill("Zweiter Workshop");
  await p.getByLabel("Frist bis").fill("2025-11-15");
  await p.goBack();
  await p
    .getByRole("dialog", { name: "Eingaben verwerfen?" })
    .getByRole("button", { name: "Abbrechen" })
    .click();
  assert.equal(await p.getByLabel("Titel").inputValue(), "Zweiter Workshop");
  await click("Speichern");
  await p
    .locator(".workDetails .project")
    .getByText("Zweiter Workshop")
    .waitFor();
  await p
    .locator(".workDetails .project")
    .getByText("Zweiter Workshop")
    .click();
  await p.locator(".facts").getByText("15.11.2025 · Überfällig").waitFor();
  await p.reload();
  await p.locator('.projectFiles a[download="Ablauf.txt"]').waitFor();
  await p
    .getByRole("button", { name: "Link bearbeiten · example.org" })
    .click();
  await p.getByLabel("Linkadresse").fill("https://example.org/handbuch.pdf");
  await p.getByLabel("Neuer Name").fill("Handbuch");
  await click("Link speichern");
  const pdf = p.locator(
    '.projectFiles a[href="https://example.org/handbuch.pdf"]',
  );
  await pdf.waitFor();
  const trash = p.locator('button[aria-label="Entfernen · Handbuch"]');
  await trash.click();
  const popover = p.locator(".documentRemove");
  await popover.waitFor();
  await p.waitForTimeout(300);
  const box = await trash.boundingBox(),
    popup = await popover.boundingBox();
  assert.ok(Math.abs(popup.x + popup.width - (box.x + box.width)) < 12);
  assert.ok(
    Math.min(
      Math.abs(popup.y - box.y - box.height),
      Math.abs(box.y - popup.y - popup.height),
    ) < 10,
  );
  await p
    .getByRole("dialog", { name: "Link entfernen?" })
    .getByRole("button", { name: "Abbrechen" })
    .click();
  assert.ok(await pdf.isVisible());
  await click("Entfernen · Handbuch");
  await p
    .getByRole("dialog", { name: "Link entfernen?" })
    .getByRole("button", { name: "Entfernen", exact: true })
    .click();
  await pdf.waitFor({ state: "detached" });
  await p.locator('.projectFiles a[download="Ablauf.txt"]').waitFor();

  await click("Bearbeiten");
  assert.equal(await p.locator(".pickedLink").count(), 3);
  await p.locator(".statusField .statusPill").getByText("Gefährdet").waitFor();
  await p.getByLabel("Frist bis").fill("");
  await click("Speichern");
  await p.locator(".facts").waitFor();
  assert.equal(await p.locator(".facts").getByText("Frist bis").count(), 0);
  await click("Schließen");
  await p.getByTitle("Einpassen").click();
  await p.keyboard.press("Escape");
  await p.locator(".selectedGoal").waitFor({ state: "detached" });
  await click("Liste");
  await click("Strategische Ziele");
  await p.locator(".strategyLink").first().click();
  await p.locator(".selectedGoal").waitFor();
  await p.reload();
  await p.locator(".selectedGoal").waitFor();
  await p.goBack();
  await p
    .getByRole("button", { name: "Strategische Ziele", exact: true })
    .waitFor();
  await p.goForward();
  await p.locator(".selectedGoal").waitFor();
  await click("Listenansichten");
  await click("Ziele");
  const second = p.locator(".recordLine").nth(1);
  const title = await second.locator("strong").first().innerText();
  await second.locator(".strategyLink").click();
  await p
    .locator(".expanded .objectiveLabel")
    .filter({ hasText: title })
    .waitFor();
  await p.emulateMedia({ reducedMotion: "reduce" });
  await click("Ziel einklappen");
  assert.equal(
    await p
      .locator(".fieldBranch")
      .evaluateAll((els) => els.flatMap((el) => el.getAnimations()).length),
    0,
  );
  await p.locator(".goalExpand").nth(2).click();
  await p.locator(".selectedGoal>.goalDetail").waitFor();
  assert.equal(
    await p
      .locator(".strategyTree")
      .evaluate((el) => el.getAnimations({ subtree: true }).length),
    0,
  );
  await p.locator(".goalExpand").nth(1).click();
  await p
    .locator(".selectedGoal .goalSummary")
    .getByText("Bildungszugänge öffnen")
    .waitFor();
  await p.locator(".selectedGoal .goalExpand").click();
  await click("Wirkungskarte");
  await p.locator(".impactEntries").first().waitFor();
  await p.reload();
  await p.locator(".impactEntries").first().waitFor();
  assert.equal(await p.locator(".chain [data-stage=Input]").count(), 0);
  assert.equal(await p.locator(".chainSteps button").count(), 3);
  assert.equal(await p.locator(".chainSteps button:last-child svg").count(), 0);
  const field = p.locator(".fieldBranch .pillarNode").first();
  const impactTitle = await field.locator("strong").first().innerText();
  for (const name of ["Arbeitsziel", "Maßnahme", "Kennzahl"]) {
    await field.hover();
    await field.locator(".impactAdd").click();
    await p.getByRole("menuitem", { name, exact: true }).click();
    await p.getByRole("heading", { name: name + " erstellen" }).waitFor();
    await p
      .locator(".pickedLink")
      .getByText(impactTitle, { exact: true })
      .waitFor();
    assert.equal(
      await p.locator(".pickedLink").count(),
      name === "Arbeitsziel" ? 2 : 1,
    );
    await click("Schließen");
  }
  await p.locator(".chain [data-stage=Output]").click();
  await p
    .locator(".panelBody .entryLink")
    .getByText("Beteiligungskonzept entwickeln")
    .waitFor();
  await click("Schließen");
  assert.ok(await mapUnits.first().isVisible());
  await click("Strategiekarte");
  await p.emulateMedia({ reducedMotion: "no-preference" });
  await click("Organisation");
  await click("Einheit anlegen");
  await p.locator("input[name=name]").fill("Koordination");
  await p.getByLabel("Einheitstyp").selectOption("Stabsstelle");
  await click("Speichern");
  const staff = p
    .locator(".orgNode .nodeContent")
    .filter({ hasText: "Koordination" });
  await p.locator(".staffEntry").waitFor();
  for (const placement of ["line", "side"]) {
    await staff.click();
    await p
      .getByLabel("Position unter der Abteilungsleitung")
      .selectOption(placement);
    await click("Speichern");
    await p
      .locator(".staffEntry")
      .waitFor({ state: placement === "side" ? "visible" : "detached" });
  }
  await click("Planung mit OrgadO");
  const frame = p.frameLocator("iframe.planFrame");
  await frame.locator('[data-node="root"]').first().waitFor();
  await frame.locator("#assistant").click();
  await frame.locator("#structure-check [data-close]").click();
  for (const [button, extension] of [
    ["#export", ".svg"],
    ["#save", ".json"],
  ]) {
    await frame.locator("#files").click();
    const pending = p.waitForEvent("download");
    await frame.locator(button).click();
    const file = await pending;
    assert.ok(file.suggestedFilename().endsWith(extension));
    assert.equal(await file.failure(), null);
    if (extension === ".json") {
      await frame.locator("#upload").setInputFiles(await file.path());
      await frame.locator("#pop-ok").click();
      await frame.locator('[data-node="root"]').first().waitFor();
    }
  }
  await frame.locator("#copy").click();
  await frame.locator("#pop-name").fill("Entwurf");
  await p.goBack();
  await p
    .getByRole("dialog", { name: "Planung verlassen?" })
    .getByRole("button", { name: "Abbrechen" })
    .click();
  assert.equal(await frame.locator("#pop-name").inputValue(), "Entwurf");
  await frame.locator("#pop-ok").click();
  await frame.locator("#add").click();
  await frame.locator("#name").fill("Qualitätsstelle");
  await frame.locator("#type").selectOption("Stabsstelle");
  await frame.locator("#parent").selectOption("root");
  await frame.locator("#apply").click();
  await frame.locator("#show-compare").click();
  await click("Planung speichern");
  await click("Übernahme prüfen");
  await p.locator(".planDiff").getByText("Qualitätsstelle").waitFor();
  assert.equal(await p.locator(".planDiff>div").count(), 1);
  await click("Aktive Struktur ändern");
  await p
    .locator(".staffEntry")
    .filter({ hasText: "Qualitätsstelle" })
    .waitFor();
  assert.equal(await p.locator(".staffEntry").count(), 2);
  await click("Planung mit OrgadO");
  await click("Übernahme prüfen");
  await p.getByText(/Keine Änderungen im aktiven Organigramm/).waitFor();
  await click("Zurück zur Planung");
  await click("Organisation");
  await click("Aus OrgadO");
  const orgado = {
    format: "OrgadO-1",
    variants: [
      {
        id: "ist",
        name: "Ist-Stand",
        units: [
          { id: "root", name: "Organisation", parent: null },
          {
            id: "area",
            name: "Bereich",
            type: "Sachgebiet",
            color: "Petrol",
            code: "SG 01",
            scope: "Zentral",
            vk: 1.75,
            parent: "root",
            people: [{ name: "VERTRAULICH" }],
            tasks: "GESPERRT",
          },
        ],
      },
    ],
  };
  await p.locator("input[type=file]").setInputFiles({
    name: "Test.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(orgado)),
  });
  const request = p.waitForRequest((r) =>
    r.url().endsWith("/integrations/orgado"),
  );
  await click("Struktur ergänzen");
  assert.doesNotMatch((await request).postData(), /VERTRAULICH|GESPERRT/);
  await p
    .getByTitle("Untereinheit von Bereich anlegen", { exact: true })
    .click();
  assert.equal(
    await p.locator("select[name=parent] option:checked").innerText(),
    "Bereich",
  );
  await click("Abbrechen");
  const area = p.locator(".orgNode").filter({ hasText: "Bereich" }).first();
  assert.equal(await area.locator(".vkTag").innerText(), "1,75 VK");
  assert.equal(
    await area.evaluate((el) => getComputedStyle(el).backgroundColor),
    "rgb(20, 102, 107)",
  );
  await area.locator(".nodeContent").click();
  await p.getByLabel("Kürzel").fill("SG 02");
  await p.getByLabel("Bordeaux").check();
  await click("Speichern");
  await area.getByText("SG 02").waitFor();
  const house = p
    .locator(".orgNode .nodeContent")
    .filter({ hasText: "Jugendhaus Nord" })
    .first();
  await house.dragTo(area);
  await p.getByText(/geerbten Zugriffsrechte/).waitFor();
  assert.equal(
    await p.locator("select[name=parent] option:checked").innerText(),
    "Bereich",
  );
  await click("Speichern");
  await area
    .locator("xpath=..")
    .locator(".orgStack")
    .getByText("Jugendhaus Nord")
    .waitFor();
  await click("Aus OrgadO");
  await p.locator("input[type=file]").setInputFiles({
    name: "Test.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(orgado)),
  });
  assert.equal(await p.getByText("Struktur ergänzen").isEnabled(), false);
  await p.getByLabel(/Darstellung und VK/).check();
  await click("Änderungen übernehmen");
  await area.getByText("SG 01").waitFor();
  assert.equal(
    await area
      .locator("xpath=..")
      .locator(".orgStack")
      .getByText("Jugendhaus Nord")
      .count(),
    1,
  );
  await click("Kennzahlen");
  await click("Aus StatO");
  const file = p.locator("input[type=file]");
  await file.setInputFiles({
    name: "invalid.xlsx",
    mimeType: "application/octet-stream",
    buffer: Buffer.from("keine Daten"),
  });
  await p.getByRole("alert").waitFor();
  await file.setInputFiles("tests/fixtures/Stato-Jahresziele-2026.xlsx");
  await p.getByText(/3 geeignet · 1 ausgelassen/).waitFor();
  await p
    .getByRole("combobox", { name: "Jahresziel" })
    .selectOption({ index: 1 });
  await p.getByText("17,5 h", { exact: true }).waitFor();
  await p
    .getByRole("combobox", { name: "Jahresziel" })
    .selectOption({ index: 0 });
  await p
    .getByLabel("In Jugendförderung zuordnen")
    .selectOption({ label: "Jugendförderung" });
  await p.getByText(/Abschlusswert beibehalten/).waitFor();
  const posted = p.waitForRequest((r) =>
    r.url().endsWith("/integrations/stato"),
  );
  await click("Als Kennzahl anlegen");
  const payload = (await posted).postDataJSON();
  assert.equal(payload.source.value, 1234);
  assert.doesNotMatch(JSON.stringify(payload), /VERTRAULICH|GESPERRT|2234/);
  await p
    .locator(".record")
    .filter({ hasText: "Besuche im Jugendtreff" })
    .click();
  await p.getByText("1234 Besuche", { exact: true }).last().waitFor();
  await click("Schließen");
  await click("Aus StatO");
  await file.setInputFiles("tests/fixtures/Stato-Jahresziele-2026.xlsx");
  await p
    .getByText("Der gespeicherte StatO-Abschluss bleibt erhalten.")
    .or(p.getByText("Dieser Stand wurde bereits übernommen."))
    .waitFor();
  await click("Schließen");
  await click("Aus StatO");
  await file.setInputFiles(
    "tests/fixtures/stato-testhaus-aktivitaeten-gefiltert-2026-01-01-bis-2026-03-31.csv",
  );
  const metric = p.getByRole("combobox", { name: "Messgröße" });
  await p.locator(".statPreview").getByText("95 Besuche").waitFor();
  for (const [key, total] of [
    ["Öffnungstage", "2 Tage"],
    ["Besuche je Öffnungstag", "22,5 Besuche/Tag"],
    ["Öffnungsstunden (summiert)", "4,5 h"],
  ]) {
    await metric.selectOption(key);
    assert.equal(await p.locator(".statPreview strong").innerText(), total);
  }
  await p
    .getByLabel("ImpactO-Einheit")
    .selectOption({ label: "Jugendförderung" });
  await p.getByLabel(/Die Datei enthält/).check();
  const statsPosted = p.waitForRequest((r) =>
    r.url().endsWith("/integrations/stato"),
  );
  await click("Als Kennzahl anlegen");
  const source = (await statsPosted).postDataJSON().source;
  assert.equal(source.from, "2026-01-01");
  assert.equal(source.value, 4.5);
  assert.equal(source.scope, "Offene Tür");
  assert.doesNotMatch(JSON.stringify(source), /VERTRAULICH|Intern|Fest/);
  const hoursRow = p.locator(".record").filter({ hasText: "Öffnungsstunden" });
  await hoursRow.waitFor();
  await click("Aus StatO");
  const excelRows = [
    [
      "Datum",
      "Typ",
      "Titel",
      "Projekt",
      "TN ges.",
      "m",
      "w",
      "d",
      "Dauer (min)",
      "Team-Mitglieder",
      "Status",
    ],
    [
      "02.01.2026",
      "Offene Tür",
      "VERTRAULICH",
      "",
      20,
      8,
      10,
      2,
      300,
      "Privat",
      "Durchgeführt",
    ],
    [
      "03.01.2026",
      "Offene Tür",
      "Verworfen",
      "",
      75,
      35,
      40,
      0,
      500,
      "Privat",
      "Ausgefallen",
    ],
  ]
    .map(
      (row, i) =>
        "<row>" +
        row
          .map(
            (v, j) =>
              '<c r="' +
              String.fromCharCode(65 + j) +
              (i + 1) +
              '" t="' +
              (typeof v === "string" ? "str" : "n") +
              '"><v>' +
              v +
              "</v></c>",
          )
          .join("") +
        "</row>",
    )
    .join("");
  await file.setInputFiles({
    name: "stato-testhaus-aktivitaeten-gefiltert-2026-01-01-bis-2026-04-30.xlsx",
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: Buffer.from(
      zipSync({
        "xl/workbook.xml": strToU8(
          '<workbook><sheets><sheet name="Aktivitäten"/></sheets></workbook>',
        ),
        "xl/worksheets/sheet1.xml": strToU8(
          "<worksheet><sheetData>" + excelRows + "</sheetData></worksheet>",
        ),
      }),
    ),
  });
  await metric.selectOption("Öffnungsstunden (summiert)");
  await p
    .getByLabel("ImpactO-Einheit")
    .selectOption({ label: "Jugendförderung" });
  await p.getByText(/Aktualisiert „Öffnungsstunden/).waitFor();
  await p.getByLabel(/Die Datei enthält/).check();
  await click("Messstand übernehmen");
  await hoursRow.getByText("5 h", { exact: true }).waitFor();
  assert.equal(await hoursRow.count(), 1);
  await hoursRow.click();
  await click("StatO-Verknüpfung lösen");
  await click("Verknüpfung lösen");
  await p.getByRole("button", { name: "Check-in", exact: true }).waitFor();
  await click("Schließen");
  await click("Aus StatO");
  await file.setInputFiles(
    "tests/fixtures/stato-testhaus-aktivitaeten-gefiltert-2026-01-01-bis-2026-03-31.csv",
  );
  await metric.selectOption("Öffnungsstunden (summiert)");
  await p
    .getByLabel("ImpactO-Einheit")
    .selectOption({ label: "Jugendförderung" });
  await p
    .locator(".statsPicker select")
    .last()
    .selectOption({ label: "Öffnungsstunden (summiert) · Offene Tür" });
  await p.getByLabel(/Die Datei enthält/).check();
  await click("Kennzahl verknüpfen");
  await hoursRow.getByText("4.5 h", { exact: true }).waitFor();
  assert.equal(await hoursRow.count(), 1);
  await click("Kennzahl erstellen");
  await p.getByLabel("Titel").fill("Testwert");
  await p
    .locator(".optionalFields")
    .filter({ hasText: "Weitere Angaben" })
    .locator("summary")
    .click();
  await p.locator('select[name="level"]').selectOption("Input");
  await p.getByLabel("Zielwert").fill("100");
  await p.getByLabel("Aktueller Wert").fill("40");
  await click("Speichern");
  await p.locator(".record").filter({ hasText: "Testwert" }).click();
  await p
    .locator('.panelBody .chain [data-stage="Input"][aria-current="step"]')
    .waitFor();
  await click("Check-in");
  await p.locator(".metricValues").getByText("100", { exact: true }).waitFor();
  await p.getByLabel("Aktueller Wert").fill("76");
  await p.locator(".metricValues").getByText("76 %").waitFor();
  await p.getByTitle("Person hinzufügen", { exact: true }).click();
  await p.locator(".assignPick").getByText("Sarah Klein").click();
  await p
    .getByTitle("Organisationseinheit hinzufügen", { exact: true })
    .click();
  await p.locator(".assignPick").getByText("Jugendtreff Mitte").click();
  await p
    .getByLabel("Fachliche Einschätzung")
    .fill("Rückmeldungen sind offen.");
  await click("Check-in speichern");
  await p.getByText("Rückmeldungen sind offen.").first().waitFor();
  await click("Bearbeiten");
  assert.equal(await p.locator(".assignedChip").count(), 4);
  await p.getByTitle("Miriam Weber entfernen").click();
  await p.getByLabel("Titel").fill("Überarbeitet");
  await click("Speichern");
  await p.locator(".facts .factPerson").getByText("Sarah Klein").waitFor();
  assert.equal(await p.locator(".facts .factPerson").count(), 1);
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
  await click("Kennzahl erstellen");
  await p.getByLabel("Titel").fill("Wartezeit");
  await p.getByLabel("Ausgangswert").fill("10");
  await p.getByLabel("Zielwert").fill("0");
  await p.getByLabel("Aktueller Wert").fill("6");
  await p.locator("input[name=measure]").fill("Tage");
  await click("Speichern");
  await p.locator(".record").filter({ hasText: "Wartezeit" }).click();
  await click("Check-in");
  await p.locator(".metricValues").getByText("0 Tage").waitFor();
  await p.getByLabel("Aktueller Wert").fill("3");
  await p.locator(".metricValues").getByText("70 %").waitFor();
  await click("Schließen");
  await click("Mein Bereich");
  await p.locator(".taskTabs").getByText("Maßnahmen").click();
  const workshop = p
    .locator(".taskCard")
    .filter({ hasText: "Zweiter Workshop" });
  await p.locator(".nextTask").getByText("Zweiter Workshop").waitFor();
  assert.equal(await workshop.locator(".taskPeople .avatar").count(), 2);
  await workshop.locator(".statusPill").click();
  await p.getByRole("menuitem", { name: "Abgeschlossen" }).click();
  await workshop.locator(".statusPill").getByText("Abgeschlossen").waitFor();
  await click("Team");
  await p.getByText("Profilbild ändern", { exact: true }).click();
  await p
    .locator(".imagePicker input[type=file]")
    .setInputFiles("public/strategy/256417.jpg");
  await p.locator(".profilePreview").waitFor();
  await click("Speichern");
  await p.locator(".account img.avatar").waitFor();
  // Only in the isolated demo schema. Test indirect, duplicate and direct paths to the same goal.
  await p.evaluate(async () => {
    const s = await (await fetch("/api/state")).json();
    const goal = s.items.find((i) => i.kind === "goal" && i.owner === s.me);
    const [related, alsoRelated] = s.items.filter(
      (i) => i.kind === "objective" && i.links.includes(goal.id),
    );
    const colleagues = s.people.filter(
      (person) => person.active && person.id !== s.me,
    );
    const colleague = colleagues[0];
    const assign = await fetch("/api/items/" + related.id + "/edit", {
      method: "POST",
      headers: { "X-ImpactO": "1", "Content-Type": "application/json" },
      body: JSON.stringify({
        ...related,
        owner: s.me,
        extraOwners: colleagues.slice(0, 2).map((p) => p.id),
      }),
    });
    if (!assign.ok) throw Error(String(assign.status));
    for (const [idx, title] of [
      "Fortbildungsprogramm entwickeln",
      "Qualitätszirkel moderieren",
      "Feedback einholen",
    ].entries()) {
      const res = await fetch("/api/items", {
        method: "POST",
        headers: { "X-ImpactO": "1", "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: "project",
          unit: goal.unit,
          owner: colleague.id,
          period: goal.period,
          status: idx ? "Im Plan" : "Gefährdet",
          data: {},
          title,
          links:
            idx === 0
              ? [related.id]
              : idx === 1
                ? [goal.id, related.id, alsoRelated.id]
                : [goal.id],
        }),
      });
      if (!res.ok) throw Error(String(res.status));
    }
  });
  await p.reload();
  await p.getByRole("heading", { name: "Team", exact: true }).waitFor();
  await click("Mein Bereich");
  await p.locator(".taskCard .goalProjects").first().waitFor();
  const projectCard = p
    .locator(".taskCard")
    .filter({ hasText: "Fachliche Qualität sichern" })
    .filter({ has: p.locator(".goalProjects") });
  assert.equal(await projectCard.locator(".projectLink").count(), 2);
  assert.equal(await projectCard.locator(".projectHead b").innerText(), "3");
  await projectCard.getByText("Fortbildungsprogramm entwickeln").click();
  await p
    .locator(".panelBody h1")
    .getByText("Fortbildungsprogramm entwickeln")
    .waitFor();
  await click("Schließen");
  await projectCard.getByText("Alle anzeigen").click();
  await p.locator(".panelBody .entryLink").nth(2).waitFor();
  assert.equal(await p.locator(".panelBody .entryLink").count(), 3);
  await p.locator(".panelBody").getByText("Feedback einholen").click();
  await p.locator(".panelBody h1").getByText("Feedback einholen").waitFor();
  await click("Schließen");
  await click("Strategie");
  await p
    .locator(".goalNode")
    .filter({ hasText: "Fachliche Qualität sichern" })
    .locator(".goalExpand")
    .click();
  const profile = await p.locator(".account img.avatar").getAttribute("src");
  assert.ok(profile?.startsWith("data:image/jpeg"));
  await p.locator(".selectedGoal .goalOwners img.avatar").waitFor();
  assert.equal(
    await p.locator(".selectedGoal .goalOwners img.avatar").getAttribute("src"),
    profile,
  );
  const ownersOnCard = p.locator(".objectiveCard.expanded .mapOwners");
  assert.equal(await ownersOnCard.locator(".avatar").count(), 2);
  assert.equal(
    await ownersOnCard.locator("img.avatar").getAttribute("src"),
    profile,
  );
  assert.equal(await ownersOnCard.locator(".moreOwners").innerText(), "+1");
  assert.equal(
    (await ownersOnCard.getAttribute("title")).split(", ").length,
    3,
  );
  const workProjects = p.locator(".workDetails .project .branchLink");
  await workProjects.nth(1).waitFor();
  assert.equal(await workProjects.count(), 2);
  await p.locator(".generalProjects summary").click();
  await p.locator(".generalProjects").getByText("Feedback einholen").waitFor();
  assert.equal(await p.locator(".generalProjects .branchLink").count(), 1);
  await p.locator(".objectiveLabel").nth(1).click();
  await workProjects
    .filter({ hasText: "Qualitätszirkel moderieren" })
    .waitFor();
  assert.equal(await workProjects.count(), 1);
  await click("Übersicht");
  const previousFilters = await p.locator(".chips").allTextContents();
  const previousCount = await p.locator(".filterToggle").innerText();
  await click("Filter");
  const filter = p.getByRole("dialog", { name: "Filter", exact: true });
  await filter.waitFor();
  assert.equal(await p.locator(".panelBody").count(), 0);
  await click("Zielstatus");
  await click("Kritisch");
  await p.keyboard.press("Escape");
  await filter.waitFor({ state: "detached" });
  assert.equal(await p.locator(".filterToggle").innerText(), previousCount);
  assert.deepEqual(
    await p.locator(".chips").allTextContents(),
    previousFilters,
  );
  await click("Filter");
  await click("Zielstatus");
  await click("Kritisch");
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
  await click("Filter");
  await click("Wirkungsebene");
  await filter.getByText("Ressourcen (Input)").waitFor();
  const bounds = await filter.boundingBox();
  assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= 360);
  await click("Zurücksetzen");
  await filter.waitFor({ state: "detached" });
  assert.equal(await p.locator(".filterToggle b").count(), 0);
  await click("Menü");
  await click("Organisation");
  await p.locator(".orgNode").first().waitFor();

  // Simulate an enabled assistant without sending any requests to OpenAI.
  await p.route("**/api/state", async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      json: {
        ...(await response.json()),
        aiEnabled: true,
        prodoAvailable: true,
      },
    });
  });
  await p.route("**/api/ai/settings", (route) =>
    route.fulfill({
      json: {
        ready: true,
        configured: true,
        options: {
          model: "auto",
          effort: "medium",
          provider: "openai",
          names: false,
          notes: false,
        },
      },
    }),
  );
  await p.setViewportSize({ width: 1440, height: 840 });
  await p.emulateMedia({ reducedMotion: "no-preference" });
  await p.reload();
  const fab = p.locator(".aiFab"),
    dock = p.locator(".aiDock");
  await fab.waitFor();
  for (const width of [360, 390, 810, 1440]) {
    await p.setViewportSize({ width, height: 840 });
    const zoom = await p.locator(".zoom").boundingBox();
    const assistant = await fab.boundingBox();
    assert.ok(zoom.x + zoom.width < assistant.x);
  }
  // Exercise both settings panes without real credentials or external requests.
  {
    let paired = false;
    await p.route("**/api/prodo", async (route) => {
      const req = route.request();
      if (req.method() === "POST")
        paired = req.postDataJSON().action === "pair";
      await route.fulfill({
        json: { connected: paired, team: paired ? "Planungsteam" : undefined },
      });
    });
    await p.route("**/api/ai/models", (route) =>
      route.fulfill({ json: { automatic: "gpt-test", models: ["gpt-test"] } }),
    );
    await click("Mein Konto");
    await p.getByRole("menuitem", { name: "Einstellungen" }).click();
    const settings = p.getByRole("dialog", { name: "Einstellungen" });
    const tab = (name) => settings.getByRole("tab", { name });
    await settings.getByText("Verbunden", { exact: true }).waitFor();
    await settings
      .getByRole("button", { name: "Prüfen und speichern" })
      .waitFor();
    await p.waitForTimeout(300);
    const fits = () =>
      settings.evaluate((el) =>
        [
          el,
          el.querySelector(".settingsPane:not([hidden]) .settingsBody"),
        ].every(
          (x) =>
            x.scrollHeight <= x.clientHeight + 1 &&
            x.scrollWidth <= x.clientWidth + 1,
        ),
      );
    assert.ok(await fits());
    const initialTabY = (await tab("Verbindungen").boundingBox()).y;
    await tab("Verbindungen").click();
    assert.equal((await tab("Verbindungen").boundingBox()).y, initialTabY);
    const field = settings.getByLabel("Verbindungscode");
    await field.fill("a".repeat(32));
    assert.ok(await fits());
    assert.equal(await settings.getByLabel("API-Schlüssel").isVisible(), false);
    await tab("KI-Assistent").click();
    await settings.locator("summary").click();
    await p.setViewportSize({ width: 375, height: 560 });
    await p.waitForTimeout(150);
    const saveButton = settings.getByRole("button", {
      name: "Prüfen und speichern",
    });
    assert.ok(
      await saveButton.evaluate(
        (el) => el.getBoundingClientRect().bottom <= innerHeight,
      ),
    );
    assert.ok(
      await settings.evaluate((el) => el.scrollWidth <= el.clientWidth),
    );
    await tab("Verbindungen").click();
    assert.equal(await field.inputValue(), "a".repeat(32));
    await click("Konto verbinden");
    await settings.getByText("Planungsteam").waitFor();
    assert.equal(await field.count(), 0);
    await settings.getByRole("button", { name: "Schließen" }).click();
    await settings.waitFor({ state: "detached" });
  }
  await p.setViewportSize({ width: 1440, height: 840 });

  const message = p.getByLabel("Nachricht", { exact: true });
  const settled = () =>
    dock.evaluate((el) =>
      Promise.all(el.getAnimations().map((a) => a.finished.then(() => true))),
    );
  const gutter = () =>
    p.evaluate(() => ({
      // On short pages clientWidth includes the stable gutter in Chromium.
      width:
        innerWidth - document.documentElement.getBoundingClientRect().width,
      surface: getComputedStyle(document.documentElement, "::-webkit-scrollbar")
        .backgroundImage,
    }));
  const closedGutter = await gutter();
  await fab.click();
  await settled();
  const openGutter = await gutter();
  assert.equal(openGutter.width, closedGutter.width);
  assert.match(openGutter.surface, /radial-gradient/);
  assert.ok(await message.evaluate((el) => el === document.activeElement));
  assert.equal((await dock.boundingBox()).width, 450);
  await message.fill("Entwurf");
  await dock.getByRole("button", { name: "Vergrößern", exact: true }).click();
  await settled();
  assert.equal((await dock.boundingBox()).width, 680);
  await dock.getByRole("button", { name: "Verkleinern", exact: true }).click();
  await settled();
  await click("Assistent schließen");
  await dock.waitFor({ state: "hidden" });
  assert.deepEqual(await gutter(), closedGutter);
  assert.ok(await fab.evaluate((el) => el === document.activeElement));
  await p.emulateMedia({ reducedMotion: "reduce" });
  await p.setViewportSize({ width: 390, height: 770 });
  await fab.click();
  assert.equal(await message.inputValue(), "Entwurf");
  assert.equal(await dock.evaluate((el) => el.getAnimations().length), 0);
  await p.keyboard.press("Escape");
  await dock.waitFor({ state: "hidden" });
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
