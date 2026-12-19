import { useState } from "react";
import { FileSpreadsheet, ExternalLink } from "lucide-react";
import { api, useApp, initial } from "./lib";
import {
  blocked,
  sameSeries,
  sourceNote,
  unitsByMetric,
} from "../shared/stato";
import { StatisticsPicker } from "./StatisticsPicker";
import { statisticsFile, type StatisticsFile } from "./statoStatistics";
import type { readStatoWorkbook } from "./statoWorkbook";

export function StatoImport() {
  const { state, filters, setFilters, refresh, notify } = useApp();
  const units = state.units.filter((u) =>
    ["admin", "manager"].includes(state.access[u.id]),
  );
  const [stats, setStats] = useState<StatisticsFile>();
  const [book, setBook] =
    useState<Awaited<ReturnType<typeof readStatoWorkbook>>>();
  const [selected, setSelected] = useState(0),
    [unit, setUnit] = useState(
      units.find((u) => u.id === filters.unit)?.id || "",
    );
  const [error, setError] = useState(""),
    [busy, wait] = useState(false);
  const source = book?.valid[selected];
  const old =
    source &&
    state.items.find(
      (i) => i.stato && i.unit === unit && sameSeries(i.stato, source),
    );
  const warning = old?.archived
    ? "Kennzahl ist archiviert. Bitte zuerst wiederherstellen."
    : old?.stato && blocked(old.stato, source!);
  async function choose(file?: File) {
    setBook(undefined);
    setStats(undefined);
    setError("");
    setSelected(0);
    if (!file) return;
    wait(true);
    try {
      const reader = await import("./statoWorkbook");
      if (/\.csv$/i.test(file.name)) setStats(await statisticsFile(file));
      else {
        const docs = await reader.documents(file);
        if (
          docs
            .get("xl/workbook.xml")
            ?.querySelector("sheet")
            ?.getAttribute("name") === "Aktivitäten"
        )
          setStats(await statisticsFile(file, docs));
        else setBook(await reader.readStatoWorkbook(file, docs));
      }
    } catch {
      setError(
        "Kein passender StatO-Export. Bitte die deutsche Aktivitätenliste ohne Zusatzmerkmale (CSV, XLSX) oder Jahresziele (XLSX) auswählen, maximal 2 MB.",
      );
    } finally {
      wait(false);
    }
  }
  async function save() {
    if (!source || !unit || warning || busy) return;
    wait(true);
    setError("");
    try {
      await api("integrations/stato", {
        unit,
        source,
        version: old?.version ?? 0,
      });
      await refresh();
      setFilters({ ...initial, unit, period: source.year });
      notify(
        old ? "StatO-Messstand aktualisiert" : "Kennzahl aus StatO angelegt",
      );
    } catch (e) {
      setError((e as Error).message);
      wait(false);
    }
  }
  return (
    <>
      <h2>
        <FileSpreadsheet />
        Statistik aus StatO
      </h2>
      <p>
        Wähle in StatO die Einrichtung, den Zeitraum und nur durchgeführte
        Aktivitäten aus. Exportiere die Aktivitätenliste als CSV oder Excel. Ein
        Jahresziel ist dafür nicht nötig.
      </p>
      <a
        className="btn statoLink"
        target="_blank"
        rel="noopener noreferrer"
        href="https://app.stato-okja.de/statistics"
      >
        <ExternalLink />
        Statistik in StatO öffnen
      </a>
      <label>
        StatO-Export
        <input
          type="file"
          accept=".xlsx,.csv"
          disabled={busy}
          onChange={(e) => choose(e.target.files?.[0])}
        />
      </label>
      {stats ? (
        <StatisticsPicker
          book={stats}
          busy={busy}
          wait={wait}
          fail={setError}
        />
      ) : (
        !book && (
          <small>
            Auch Jahresziele aus Excel werden unterstützt. Die Datei bleibt im
            Browser. Nur die bestätigte Kennzahl mit Quellenangaben wird
            gespeichert.
          </small>
        )
      )}
      {book && (
        <>
          <h2>Jahresziele aus StatO</h2>
          <small>
            {book.organization} · {book.year} · {book.valid.length} geeignet ·{" "}
            {book.skipped} ausgelassen
          </small>
          {book.skipped > 0 && (
            <p>
              Es zählen eindeutige, festgelegte oder abgeschlossene
              Kalenderjahresziele mit Istwert für Besuche, Aktivitäten oder
              Stunden.
            </p>
          )}
        </>
      )}
      {source && (
        <>
          <label>
            Jahresziel
            <select
              disabled={busy}
              value={selected}
              onChange={(e) => setSelected(+e.target.value)}
            >
              {book!.valid.map((row, i) => (
                <option key={i} value={i}>
                  {row.title} · {row.scope} · {row.metric}
                </option>
              ))}
            </select>
          </label>
          <label>
            In {state.tenant.name} zuordnen
            <select
              disabled={busy}
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
            >
              <option value="">Einheit auswählen</option>
              {units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </label>
          <dl>
            <dt>Bezug</dt>
            <dd>{source.scope}</dd>
            <dt>Kennzahl</dt>
            <dd>{source.metric}</dd>
            <dt>Vorgabe</dt>
            <dd>{source.requirement}</dd>
            {old && (
              <>
                <dt>Bisher</dt>
                <dd>
                  {old.title} · {old.data.value} {old.data.measure}
                </dd>
              </>
            )}
            <dt>Istwert</dt>
            <dd>
              <strong>
                {source.value.toLocaleString("de-DE")}{" "}
                {unitsByMetric[source.metric]}
              </strong>
            </dd>
            <dt>Quelle</dt>
            <dd>{sourceNote(source)}</dd>
          </dl>
          <p className="notice">
            {source.metric === "Besuche"
              ? "Mehrfachbesuche zählen mehrfach. "
              : ""}
            Die Kennzahl dokumentiert eine Leistung (Output). Die StatO-Vorgabe
            bleibt als Quellenangabe erhalten. Prüfe vor dem Import, dass die
            Bezeichnungen keine personenbezogenen Daten enthalten.
          </p>
          {warning && <p role="alert">{warning}</p>}
          <button
            type="button"
            className="btn primary"
            disabled={!unit || busy || !!warning}
            onClick={save}
          >
            {old ? "Messstand übernehmen" : "Als Kennzahl anlegen"}
          </button>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </>
  );
}
