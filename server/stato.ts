import { z } from "zod";
import {
  annualValue,
  statistic,
  canConnect,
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
  attach: z.uuid().optional(),
  source: z.union([annualValue, statistic]),
  version: z.int().nonnegative(),
});
export async function importStato(db: Db, s: Scope, body: unknown) {
  const { unit, source, version, attach } = request.parse(body);
  allow(["manager", "admin"].includes(s.access[unit]));
  let old = s.items.find(
    (r) => r.unit === unit && r.stato && sameSeries(r.stato, source),
  );
  if (attach) {
    allow(!old, "Diese Statistik ist bereits einer Kennzahl zugeordnet.", 409);
    old = s.items.find((r) => r.id === attach);
    allow(
      old &&
        "kind" in source &&
        canConnect(old, unit, source.period, source.metric),
      "Unpassende Kennzahl für diese Statistik.",
      400,
    );
  }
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
    period: "kind" in source ? source.period : source.year,
    status: "Offen",
    links: [],
    unit,
    title:
      "kind" in source
        ? [source.metric, source.scope].join(" · ")
        : source.title,
    data: {
      category: "Operative KPI",
      level: "Output",
      baseline: 0,
      measure: unitsByMetric[source.metric],
      rhythm: "Nach StatO-Export",
      method:
        "kind" in source
          ? "StatO-Aktivitätenexport · " + source.metric + " · " + source.scope
          : "Kumulierter Istwert der durchgeführten Aktivitäten im Kalenderjahr.",
      limits: source.metric.includes("stunden")
        ? "Die Dauer paralleler Angebote wird mehrfach gezählt."
        : source.metric === "Besuche" ||
            source.metric === "Besuche je Öffnungstag"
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
      data: {
        ...base.data,
        level: "Output",
        measure: defaults.data.measure,
        source:
          sourceLabel(source) +
          ("kind" in source
            ? " · " +
              source.from.split("-").reverse().join(".") +
              " – " +
              source.asOf.split("-").reverse().join(".")
            : ""),
        value: source.value,
      },
    },
    old,
    source,
  );
}
