import { z } from "zod";
import { activityTypes, statMetrics, type Statistic } from "../shared/stato";
type Activity = {
  date: string;
  type: string;
  visits: number;
  minutes?: number;
};
const headers = [
  "Datum",
  "Typ",
  "Titel",
  "Projekt",
  "TN ges.",
  "m",
  "w",
  "d",
  "Dauer (min)",
];
function check(ok: unknown): asserts ok {
  if (!ok) throw Error("StatO-Aktivitätenexport prüfen.");
}

// StatO quotes every field and doubles embedded quotes. Only handle that
// dialect, including semicolons and line breaks inside a title.
function csv(text: string) {
  const rows: string[][] = [];
  let row: string[] = [];
  const field = /"((?:[^"]|"")*)"(;|\r?\n|$)/y;
  while (field.lastIndex < text.length) {
    const match = field.exec(text);
    check(match && row.length < 11 && rows.length <= 20000);
    row.push(match[1].replaceAll('""', '"'));
    if (match[2] !== ";") {
      rows.push(row);
      row = [];
    }
  }
  check(!row.length);
  return rows;
}
function excel(docs: Map<string, Document>) {
  const strings = Array.from(
    docs.get("xl/sharedStrings.xml")?.querySelectorAll("si") ?? [],
    (n) => n.textContent ?? "",
  );
  const sheet = docs.get("xl/worksheets/sheet1.xml");
  check(sheet);
  return Array.from(sheet.querySelectorAll("sheetData > row"), (row) => {
    const fields: string[] = [];
    for (const cell of Array.from(row.querySelectorAll("c"))) {
      const col = cell.getAttribute("r")?.match(/^([A-K])\d+$/)?.[1];
      check(col);
      const value = cell.querySelector("v,t")?.textContent ?? "";
      fields[col.charCodeAt(0) - 65] =
        cell.getAttribute("t") === "s" ? strings[+value] : value;
    }
    return fields;
  });
}
export async function statisticsFile(file: File, docs?: Map<string, Document>) {
  check(file.size > 0 && file.size <= 2_000_000);
  const [header, ...raw] = docs
    ? excel(docs)
    : csv(
        new TextDecoder("utf-8", { fatal: true }).decode(
          await file.arrayBuffer(),
        ),
      );
  check(
    header &&
      headers.every((h, i) => h === header[i]) &&
      raw.length > 0 &&
      raw.length <= 20000,
  );
  const team =
    header[10] === "Status" &&
    ["Team-Mitglieder", "Einsatzzeit (min)"].includes(header[9]);
  check(team || header.length === 9);
  const rows: Activity[] = [];
  for (const r of raw) {
    if (team && r[10] !== "Durchgeführt") {
      check(["Geplant", "Ausgefallen"].includes(r[10]));
      continue;
    }
    const date = r[0]?.split(".").reverse().join("-");
    check(z.iso.date().safeParse(date).success && /^20/.test(date));
    check(
      activityTypes.slice(1).some((t) => t === r[1]) &&
        /^\d+$/.test(r[4]) &&
        Number.isSafeInteger(+r[4]),
    );
    check(!r[8] || (/^\d+$/.test(r[8]) && Number.isSafeInteger(+r[8])));
    rows.push({
      date,
      type: r[1],
      visits: +r[4],
      minutes: r[8] ? +r[8] : undefined,
    });
  }
  check(rows.length);
  rows.sort((a, b) => a.date.localeCompare(b.date));
  const match = file.name.match(
    /^stato-(.+)-aktivitaeten-gefiltert-(\d{4}-\d\d-\d\d)-bis-(\d{4}-\d\d-\d\d)/i,
  );
  const validRange =
    match &&
    z.iso.date().safeParse(match[2]).success &&
    z.iso.date().safeParse(match[3]).success &&
    match[2] <= rows[0].date &&
    match[3] >= rows.at(-1)!.date;
  return {
    rows,
    team,
    organization: match?.[1] ?? "",
    recognizedRange: !!validRange,
    from: validRange ? match[2] : rows[0].date,
    asOf: validRange ? match[3] : rows.at(-1)!.date,
  };
}
export type StatisticsFile = Awaited<ReturnType<typeof statisticsFile>>;
export function summarize(
  rows: Activity[],
  from: string,
  asOf: string,
  scope: Statistic["scope"],
) {
  const selected = rows.filter(
    (r) =>
      r.date >= from &&
      r.date <= asOf &&
      (scope === "Alle Angebote" || r.type === scope),
  );
  const days = new Set(selected.map((r) => r.date)).size;
  const visits = selected.reduce((sum, r) => sum + r.visits, 0);
  const hours = selected.every((r) => r.minutes !== undefined)
    ? Number((selected.reduce((sum, r) => sum + r.minutes!, 0) / 60).toFixed(1))
    : undefined;
  const measures: Record<(typeof statMetrics)[number], number | undefined> = {
    Besuche: visits,
    "Anzahl Aktivitäten": selected.length,
    Aktivitätsstunden: hours,
    "Öffnungsstunden (summiert)": hours,
    Öffnungstage: days,
    "Besuche je Öffnungstag": days
      ? Number((visits / days).toFixed(1))
      : undefined,
  };
  return measures;
}
