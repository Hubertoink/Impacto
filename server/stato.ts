import { z } from "zod";
import {
  annualValue,
  blocked,
  sameSeries,
  sourceLabel,
  unitsByMetric,
} from "../shared/stato.ts";
import { allow, type Scope } from "./access.ts";
import { save } from "./items.ts";
import type { Db } from "./db.ts";

const request = z.strictObject({
  unit: z.uuid(),
  source: annualValue,
  version: z.int().nonnegative(),
});
export async function importStato(db: Db, s: Scope, body: unknown) {
  const { unit, source, version } = request.parse(body);
  allow(["manager", "admin"].includes(s.access[unit]));
  const old = s.items.find(
    (r) => r.unit === unit && r.stato && sameSeries(r.stato, source),
  );
  allow(
    !old?.archived,
    "Diese Kennzahl ist archiviert. Bitte zuerst wiederherstellen.",
    409,
  );
  allow(
    (old?.version ?? 0) === version,
    "Der Stand hat sich geändert. Bitte neu laden.",
    409,
  );
  if (old?.stato) {
    const reason = blocked(old.stato, source);
    allow(!reason, reason, 409);
  }
  const defaults = {
    kind: "kpi",
    owner: s.me,
    period: source.year,
    status: "Offen",
    links: [],
    unit,
    title: source.title,
    data: {
      category: "Operative KPI",
      level: "Output",
      baseline: 0,
      measure: unitsByMetric[source.metric],
      rhythm: "Nach StatO-Export",
      method:
        "Kumulierter Istwert der durchgeführten Aktivitäten im Kalenderjahr.",
      limits:
        source.metric === "Besuche"
          ? "Mehrfachbesuche zählen mehrfach. Die Zahl beschreibt Teilnahmen."
          : "Leistungsumfang ohne Aussage zur Wirkung.",
    },
  };
  const base = old ?? defaults;
  return save(
    db,
    s,
    {
      ...base,
      data: { ...base.data, source: sourceLabel(source), value: source.value },
    },
    old,
    source,
  );
}
