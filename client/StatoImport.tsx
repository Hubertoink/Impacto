import { useState } from "react";
import { FileSpreadsheet } from "lucide-react";
import { api, useApp, initial } from "./lib";
import {
  blocked,
  sameSeries,
  sourceNote,
  unitsByMetric,
} from "../shared/stato";
import type { readStatoWorkbook } from "./statoWorkbook";

export function StatoImport() {
  const { state, filters, setFilters, refresh, close, notify } = useApp();
  const units = state.units.filter((u) =>
    ["admin", "manager"].includes(state.access[u.id]),
  );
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
    setError("");
    setSelected(0);
    if (!file) return;
    wait(true);
    try {
      const reader = await import("./statoWorkbook");
      setBook(await reader.readStatoWorkbook(file));
    } catch {
      setError(
        "Kein passender StatO-Export. Bitte die unveränderte Jahresziele-Datei auswählen (XLSX, maximal 2 MB).",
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
      close();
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
        Jahresziele aus StatO
      </h2>
      <p>
        Exportiere in StatO die Jahresziele als Excel-Datei. Sie bleibt im
        Browser. Nur der ausgewählte Messstand und die angezeigten Quelldaten
        gelangen beim Bestätigen zu ImpactO.
      </p>
      <label>
        StatO-Export
        <input
          type="file"
          accept=".xlsx"
          disabled={busy}
          onChange={(e) => choose(e.target.files?.[0])}
        />
      </label>
      {book && (
        <>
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
