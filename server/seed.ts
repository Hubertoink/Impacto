import { readFile } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import { transaction, password, audit, type Db } from "./db.ts";
import { states, type Entry, type Kind, input } from "../shared/domain.ts";
export async function createTenant(
  db: Db,
  slug: string,
  name: string,
  email: string,
  secret: string,
  admin: string,
  demo = false,
) {
  const tenant = (
    await db.query(
      "INSERT INTO tenant(slug,name,demo) VALUES($1,$2,$3) RETURNING id",
      [slug, name, demo],
    )
  ).rows[0].id;
  const unit = (
    await db.query(
      "INSERT INTO org_unit(tenant,name) VALUES($1,$2) RETURNING id",
      [tenant, name],
    )
  ).rows[0].id;
  const person = (
    await db.query(
      "INSERT INTO account(tenant,name,email,password) VALUES($1,$2,$3,$4) RETURNING id",
      [tenant, admin, email, await password(secret)],
    )
  ).rows[0].id;
  await db.query("INSERT INTO membership VALUES($1,$2,$3,'admin')", [
    tenant,
    person,
    unit,
  ]);
  await audit(db, tenant, person, "Mandant angelegt", tenant, {
    name,
    slug,
    unit,
    person,
  });
  return { tenant, unit, person };
}
const examples = [
  [
    "Beteiligung und Demokratie",
    "Jugendbeteiligung stärken",
    "Beteiligungsformate in Einrichtungen ausbauen",
    "Jugendrat im Stadtteil etablieren",
    "Digitale Abstimmungen ermöglichen",
    "Junge Menschen an der Raumplanung beteiligen",
    "Jugendbudgets einführen",
    "Jugendforen verstetigen",
  ],
  [
    "Bildung und Chancengerechtigkeit",
    "Bildungszugänge öffnen",
    "Lernpatenschaften aufbauen",
    "Medienkompetenz stärken",
    "Zugänge zur Berufsorientierung erweitern",
    "Ferienbildung ausbauen",
    "Lernorte vernetzen",
  ],
  [
    "Sozialräumliche Entwicklung",
    "Angebote im Quartier verankern",
    "Mobile Jugendarbeit erweitern",
    "Freiräume gemeinsam gestalten",
    "Öffnungszeiten bedarfsgerecht anpassen",
    "Quartiersnetzwerke stärken",
  ],
  [
    "Inklusion und Teilhabe",
    "Zugangsbarrieren abbauen",
    "Barrierefreie Angebote schaffen",
    "Mehrsprachige Beratung ausbauen",
    "Inklusive Sportangebote verankern",
    "Jugendliche mit Behinderung einbeziehen",
    "Teilhabe im Ferienprogramm ermöglichen",
  ],
  [
    "Qualität und Organisationsentwicklung",
    "Fachliche Qualität sichern",
    "Teamreflexion etablieren",
    "Fortbildungen zugänglich machen",
    "Schutzkonzepte aktualisieren",
    "Wissen zwischen Einrichtungen teilen",
  ],
];
const results = [
  "Einrichtungen mit regelmäßigen Beteiligungsformaten",
  "Sitzungen des Jugendrats",
  "Digitale Abstimmungen",
  "Planungswerkstätten",
  "Beschlossene Jugendbudgets",
  "Öffentliche Jugendforen",
  "Aktive Lernpatenschaften",
  "Medienworkshops",
  "Betriebsbesuche",
  "Ferienkurse",
  "Kooperierende Lernorte",
  "Mobile Einsatztage",
  "Gestaltete Freiflächen",
  "Zusätzliche Abendöffnungen",
  "Netzwerktreffen",
  "Angebote ohne Zugangsbarrieren",
  "Sprachen im Beratungsangebot",
  "Inklusive Sporttermine",
  "Mitgestaltete Programme",
  "Reservierte Ferienplätze",
  "Reflexionsrunden",
  "Fortbildungstage",
  "Aktualisierte Konzepte",
  "Hospitationen",
];
export async function initialize() {
  await transaction(async (db) => {
    await db.query("SELECT pg_advisory_xact_lock(3418892)");
    await db.query(
      await readFile(new URL("./schema.sql", import.meta.url), "utf8"),
    );
    if (
      !(await db.query("SELECT 1 FROM tenant WHERE slug='verwaltung'")).rowCount
    ) {
      const key = process.env.ADMIN_PASSWORD;
      if (!key || key.length < 14)
        throw Error("ADMIN_PASSWORD mit mindestens 14 Zeichen erforderlich");
      await createTenant(
        db,
        "verwaltung",
        "Verwaltung",
        (process.env.ADMIN_EMAIL || "admin@impacto.local").toLowerCase(),
        key,
        "Plattformverwaltung",
      );
    }
    if (
      process.env.ENABLE_DEMO === "true" &&
      !(await db.query("SELECT 1 FROM tenant WHERE slug='demo'")).rowCount
    )
      await seedDemo(db);
    await db.query(
      "UPDATE tenant SET vision=$1 WHERE demo AND vision IS NULL",
      [
        "Junge Menschen gestalten ihre Stadt mit und haben die gleichen Chancen, sich zu entfalten.",
      ],
    );
  });
}
async function seedDemo(db: Db) {
  const {
    tenant: t,
    unit: root,
    person: me,
  } = await createTenant(
    db,
    "demo",
    "Jugendförderung",
    "demo@impacto.local",
    process.env.DEMO_PASSWORD || randomBytes(32).toString("hex"),
    "Miriam Weber",
    true,
  );
  const units: string[] = [root],
    owners: string[] = [];
  for (const name of [
    "Offene Kinder- und Jugendarbeit",
    "Jugendhaus Nord",
    "Jugendhaus Süd",
    "Jugendtreff Mitte",
    "Jugendbildung",
    "Jugendbeteiligung",
  ]) {
    units.push(
      (
        await db.query(
          "INSERT INTO org_unit(tenant,name,parent) VALUES($1,$2,$3) RETURNING id",
          [t, name, units.length >= 2 && units.length <= 4 ? units[1] : root],
        )
      ).rows[0].id,
    );
  }
  const areas = [6, 5, 1, 1, 0];
  for (const [i, name] of [
    "Lena Fischer",
    "Jonas Becker",
    "Sarah Klein",
    "David Nguyen",
    "Miriam Weber",
  ].entries()) {
    if (i === 4) {
      owners.push(me);
      break;
    }
    const id = (
      await db.query(
        "INSERT INTO account(tenant,name,email,password) VALUES($1,$2,$3,$4) RETURNING id",
        [
          t,
          name,
          "team" + i + "@impacto.local",
          await password(randomBytes(32).toString("hex")),
        ],
      )
    ).rows[0].id;
    owners.push(id);
    await db.query("INSERT INTO membership VALUES($1,$2,$3,'manager')", [
      t,
      id,
      units[areas[i]],
    ]);
  }
  const year = new Date().getFullYear();
  let unit = root,
    owner = me,
    n = 0;
  async function add(
    kind: Kind,
    title: string,
    links: string[] = [],
    data: Entry["data"] = {},
    status: Entry["status"] = "Im Plan",
  ) {
    const row = input.parse({
      kind,
      title,
      unit,
      owner,
      links,
      status,
      period: String(year),
      data,
    });
    const id = (
      await db.query(
        "INSERT INTO item(tenant,kind,title,unit,owner,status,period,data) VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id",
        [t, kind, title, unit, owner, status, year, data],
      )
    ).rows[0].id;
    for (const target of links)
      await db.query("INSERT INTO link VALUES($1,$2,$3)", [t, id, target]);
    await audit(db, t, me, "Angelegt", id, {
      ...row,
      id,
      version: 1,
      archived: false,
    });
    return id;
  }
  for (const [i, [field, goal, ...titles]] of examples.entries()) {
    unit = units[areas[i]];
    owner = owners[i];
    const status = states[[0, 0, 1, 0, 1][i]];
    const pillar = await add("pillar", field, [], {}, status);
    const g = await add("goal", goal, [pillar], {}, status);
    const effect = await add(
      "impact",
      [
        "Jugendliche erleben mehr Selbstwirksamkeit und Mitbestimmung",
        "Junge Menschen nutzen neue Bildungswege",
        "Jugendliche fühlen sich im Quartier zuhause",
        "Junge Menschen erleben weniger Barrieren",
        "Teams nutzen Erfahrungen für ihre pädagogische Arbeit",
      ][i],
      [g],
      { level: "Outcome" },
    );
    const metric = await add(
      "kpi",
      [
        "Jugendliche, die eigene Anliegen einbringen können",
        "Zugang zu Lernangeboten",
        "Zufriedenheit mit Treffpunkten",
        "Erlebte Zugänglichkeit",
        "Regelmäßige Teamreflexion",
      ][i],
      [effect],
      {
        baseline: 35,
        target: 85,
        value: [72, 69, 55, 64, 59][i],
        category: "Wirkungsindikator",
        measure: "%",
        method: "Anonyme Befragung",
        rhythm: "Quartalsweise",
        source: "Aggregierte Rückmeldungen",
        level: "Outcome",
        limits: "Freiwillige Teilnahme, keine repräsentative Stichprobe.",
      },
    );
    await db.query(
      "INSERT INTO checkin(tenant,item,author,value,status,note) VALUES($1,$2,$3,$4,$5,$6)",
      [
        t,
        metric,
        owner,
        [72, 69, 55, 64, 59][i],
        status,
        "Anonyme Befragung ausgewertet",
      ],
    );
    if (i === 0) {
      const obs = await add(
        "observation",
        "Jugendliche bringen häufiger eigene Vorschläge ein",
        [effect, metric],
        {
          description:
            "In drei Jugendforen wurden mehr eigene Vorschläge als im Vorquartal dokumentiert.",
          interpretation:
            "Das neue Format könnte den Einstieg erleichtern. Auch die Zusammensetzung der Gruppe hat sich geändert.",
          evidence: "Beobachtete Veränderung",
        },
      );
      await add(
        "decision",
        "Jugendforen auf weitere Standorte ausweiten?",
        [g, obs],
        { description: "Ressourcen für die Moderation klären." },
        "Offen",
      );
    }
    if (i === 2)
      await add(
        "decision",
        "Abendöffnung im Jugendhaus Süd erproben?",
        [g],
        {
          description:
            "Spätere Öffnungszeiten für ein Quartal testen und Nutzung auswerten.",
        },
        "Offen",
      );
    for (const title of titles) {
      if (i === 2) unit = units[2 + (n % 3)];
      const health =
        states[
          n === 4 || n === 13
            ? 2
            : [2, 8, 11, 16, 21].includes(n)
              ? 1
              : [14, 23].includes(n)
                ? 3
                : 0
        ];
      const objective = await add(
        "objective",
        title,
        [g, effect],
        {
          priority: n % 3 ? "Normal" : "Hoch",
          description:
            "Schwerpunkt im Handlungsfeld „" + field + "“ für " + year + ".",
        },
        health,
      );
      const target = n === 0 ? 10 : [20, 40, 25, 10][n % 4];
      const value = Math.round(
        (target *
          [
            80, 90, 70, 95, 50, 100, 80, 85, 55, 80, 75, 60, 75, 35, 45, 75, 60,
            85, 70, 80, 75, 55, 80, 30,
          ][n]) /
          100,
      );
      const kr = await add(
        "kr",
        results[n],
        [objective],
        {
          baseline: 0,
          target,
          value,
          measure: n === 0 ? "Einrichtungen" : "Anzahl",
          confidence: health === "Im Plan" ? 85 : 50,
          method: "Zählung",
          source: "Monatsberichte",
          rhythm: "Monatlich",
        },
        health,
      );
      const last = new Date().getMonth();
      for (let m = 0; m <= last; m++) {
        const v = Math.round(
          value *
            [0.1, 0.22, 0.29, 0.45, 0.48, 0.6, 0.73, 0.75, 0.9, 0.91, 0.94, 1][
              Math.round(((m + 1) / (last + 1)) * 12) - 1
            ],
        );
        await db.query(
          "INSERT INTO checkin(tenant,item,author,at,value,status,confidence,note,definition) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)",
          [
            t,
            kr,
            owner,
            new Date(Date.UTC(year, m, 1, 1)),
            v,
            health,
            health === "Im Plan" ? 85 : 50,
            "Monatsstand aus den Einrichtungen",
            {
              baseline: 0,
              target,
              measure: n === 0 ? "Einrichtungen" : "Anzahl",
            },
          ],
        );
      }
      if (n === 0) {
        const project = await add(
          "project",
          "Beteiligungskonzept entwickeln",
          [objective, effect],
          { description: "Regelmäßige Beteiligungsworkshops und Jugendforen." },
        );
        await add(
          "model",
          "Mitbestimmung durch Jugendforen",
          [project, effect],
          {
            assumption:
              "Ernst gemeinte Beteiligungserfahrungen können die Bereitschaft und Fähigkeit zur Mitgestaltung stärken.",
          },
        );
      }
      n++;
    }
  }
}
