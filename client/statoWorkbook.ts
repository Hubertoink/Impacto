import { Unzip, UnzipInflate } from "fflate";
import { annualValue, sameSeries, type AnnualValue } from "../shared/stato";

const invalid =
  "Bitte den unveränderten StatO-Export „Jahresziele“ im XLSX-Format auswählen.";
function ensure(ok: unknown): asserts ok {
  if (!ok) throw new Error(invalid);
}

// Read only the workbook name, shared strings and the first worksheet. Never
// execute formulas, follow workbook links or upload the workbook itself.
export async function documents(file: File) {
  ensure(file.size > 0 && file.size <= 2_000_000);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const result = new Map<string, Document>();
  let total = 0,
    entries = 0;
  const zip = new Unzip((part) => {
    ensure(++entries <= 80);
    if (
      ![
        "xl/workbook.xml",
        "xl/sharedStrings.xml",
        "xl/worksheets/sheet1.xml",
      ].includes(part.name)
    )
      return;
    ensure(!result.has(part.name));
    const decoder = new TextDecoder("utf-8", { fatal: true });
    let xml = "";
    part.ondata = (err, chunk, last) => {
      ensure(!err && (total += chunk.byteLength) <= 4_000_000);
      xml += decoder.decode(chunk, { stream: !last });
      if (last) {
        ensure(!/<!DOCTYPE|<!ENTITY/i.test(xml));
        const doc = new DOMParser().parseFromString(xml, "application/xml");
        ensure(!doc.querySelector("parsererror, f"));
        result.set(part.name, doc);
      }
    };
    part.start();
  });
  zip.register(UnzipInflate);
  for (let i = 0; i < bytes.length; i += 2048)
    zip.push(bytes.subarray(i, i + 2048), i + 2048 >= bytes.length);
  return result;
}
function parseRow(
  r: Record<string, string>,
  organization: string,
  year: string,
) {
  const {
    A: title,
    B: scope,
    C: metric,
    D: requirement,
    E: raw,
    G: status,
    H: date,
    J: changes,
    M: period,
  } = r;
  if (
    period !== "01.01." + year + " – 31.12." + year ||
    !["Ja", "Nein"].includes(changes)
  )
    return;
  if (!/^(?:\d{1,3}(?:\.\d{3})*|\d+)(?:,\d)?(?: h)?$/.test(raw)) return;
  const parsed = annualValue.safeParse({
    title,
    scope,
    metric,
    requirement,
    organization,
    year,
    status,
    changed: changes === "Ja",
    asOf: date?.split(".").reverse().join("-"),
    value: Number(raw.replaceAll(".", "").replace(",", ".").replace(/ h$/, "")),
  });
  return parsed.success ? parsed.data : undefined;
}
export async function readStatoWorkbook(
  file: File,
  docs?: Map<string, Document>,
) {
  docs ??= await documents(file);
  ensure(
    docs
      .get("xl/workbook.xml")
      ?.querySelector("sheet")
      ?.getAttribute("name") === "Jahresziele",
  );
  const strings = Array.from(
    docs.get("xl/sharedStrings.xml")?.querySelectorAll("si") ?? [],
    (node) => node.textContent ?? "",
  );
  const sheet = docs.get("xl/worksheets/sheet1.xml");
  ensure(sheet);
  const rows = Array.from(sheet.querySelectorAll("sheetData > row"), (row) => {
    const fields: Record<string, string> = {};
    for (const cell of Array.from(row.querySelectorAll("c"))) {
      const column = cell.getAttribute("r")?.match(/^([A-HJM])\d+$/)?.[1];
      if (!column) continue;
      const v = cell.querySelector("v, t")?.textContent ?? "";
      fields[column] = (
        cell.getAttribute("t") === "s" ? (strings[Number(v)] ?? "") : v
      ).trim();
    }
    return fields;
  });
  const year = rows[0]?.A?.match(/^Jahresziele (20\d\d)$/)?.[1],
    organization = rows[0]?.B;
  const header = rows.findIndex(
    (r) =>
      r.A === "Ziel" &&
      r.C === "Kennzahl" &&
      r.D === "Vorgabe" &&
      r.E === "Istwert" &&
      r.H === "Stichtag" &&
      r.M === "Zielzeitraum",
  );
  ensure(year && organization && header > 0 && rows.length <= 1003);
  const all = rows.slice(header + 1);
  const candidates = all
    .map((r) => parseRow(r, organization, year))
    .filter((v): v is AnnualValue => !!v);
  const valid = candidates.filter(
    (r) => candidates.filter((o) => sameSeries(o, r)).length === 1,
  );
  return { valid, skipped: all.length - valid.length, organization, year };
}
