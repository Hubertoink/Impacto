import { useState } from "react";
import { ArrowRight, CalendarRange, ChartNoAxesCombined } from "lucide-react";
import {
  activityTypes,
  canConnect,
  statMetrics,
  statistic,
  blocked,
  sameSeries,
  unitsByMetric,
  isOpening,
  type Statistic,
} from "../shared/stato";
import { api, useApp, initial, cycles, labelPeriod } from "./lib";
import { summarize, type StatisticsFile } from "./statoStatistics";
export function StatisticsPicker({
  book,
  busy,
  wait,
  fail,
}: {
  book: StatisticsFile;
  busy: boolean;
  wait: (value: boolean) => void;
  fail: (msg: string) => void;
}) {
  const { state, filters, refresh, setFilters, notify } = useApp();
  const units = state.units.filter((u) =>
    ["admin", "manager"].includes(state.access[u.id]),
  );
  const [unit, setUnit] = useState(
    units.find((u) => u.id === filters.unit)?.id ?? "",
  );
  const [metric, select] = useState<Statistic["metric"]>("Besuche");
  const [type, choose] = useState<Statistic["scope"]>("Alle Angebote");
  const [org, rename] = useState(book.organization);
  const [from, start] = useState(book.from),
    [asOf, end] = useState(book.asOf);
  const [attach, connect] = useState("");
  const [confirmed, confirm] = useState(false);
  const year = from.slice(0, 4);
  const [period, assign] = useState(book.from.slice(0, 4));
  const opening = isOpening(metric);
  const scope = opening ? "Offene Tür" : type;
  const values = summarize(book.rows, from, asOf, scope);
  const value = values[metric];
  const parsed = statistic.safeParse({
    kind: "statistics",
    metric,
    scope,
    value,
    period,
    organization: org,
    from,
    asOf,
  });
  const source = parsed.data;
  const known =
    source &&
    state.items.find(
      (i) => i.unit === unit && i.stato && sameSeries(i.stato, source),
    );
  const candidates = state.items.filter((i) =>
    canConnect(i, unit, period, metric),
  );
  const target = known ? undefined : candidates.find((i) => i.id === attach);
  const old = known ?? target;
  const warning =
    !from ||
    !asOf ||
    from > asOf ||
    !period.startsWith(year) ||
    asOf.slice(0, 4) !== year ||
    (period.includes("-") &&
      [from, asOf].some((d) => Math.ceil(+d.slice(5, 7) / 3) !== +period[6]))
      ? "Wähle einen Messzeitraum innerhalb des Berichtsjahres oder Quartals."
      : book.recognizedRange && (from < book.from || asOf > book.asOf)
        ? "Der Messzeitraum liegt außerhalb des StatO-Exports."
        : !values["Anzahl Aktivitäten"]
          ? "Keine passenden Aktivitäten in der Auswahl."
          : value === undefined
            ? "Bei mindestens einem Angebot fehlt die Dauer. Eine Stundensumme wäre unvollständig."
            : old?.archived
              ? "Die zugehörige Kennzahl ist archiviert. Bitte zuerst wiederherstellen."
              : source && old?.stato
                ? blocked(old.stato, source)
                : "";
  async function save() {
    if (!unit || !source || warning || busy || !confirmed) return;
    wait(true);
    fail("");
    try {
      await api("integrations/stato", {
        source,
        unit,
        attach: target?.id,
        version: old?.version ?? 0,
      });
      await refresh();
      setFilters({ ...initial, unit, period });
      notify(
        old
          ? "StatO-Messstand aktualisiert"
          : "Statistik als Kennzahl angelegt",
      );
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <div
      className="statsPicker"
      onChange={(e) => {
        if ((e.target as HTMLInputElement).type !== "checkbox") confirm(false);
      }}
    >
      <h2 className="detailHeading">
        <ChartNoAxesCombined />
        Statistik als Kennzahl
      </h2>
      <div className="pair">
        <label>
          StatO-Einrichtung
          <input
            value={org}
            maxLength={200}
            onChange={(e) => rename(e.target.value)}
            placeholder="Eindeutiger Name"
          />
        </label>
        <label>
          ImpactO-Einheit
          <select value={unit} onChange={(e) => setUnit(e.target.value)}>
            <option value="">Einheit auswählen</option>
            {units.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label>
        Messgröße
        <select
          value={metric}
          onChange={(e) => select(e.target.value as typeof metric)}
        >
          {statMetrics.map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
      </label>
      <div className="pair">
        <label>
          Angebotsart
          <select
            disabled={opening}
            value={scope}
            onChange={(e) => choose(e.target.value as typeof scope)}
          >
            {activityTypes.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
        <label>
          Berichtszeitraum
          <select value={period} onChange={(e) => assign(e.target.value)}>
            {cycles(+year).map((p) => (
              <option value={p} key={p}>
                {labelPeriod(p)}
              </option>
            ))}
          </select>
        </label>
      </div>
      {!book.recognizedRange && (
        <small>
          Der Dateiname enthält keinen eindeutigen Zeitraum. Bitte prüfe Beginn
          und Ende. Vorgeschlagen sind der erste und letzte Aktivitätstag.
        </small>
      )}
      <div className="pair">
        <label>
          Messung von
          <input
            type="date"
            value={from}
            onChange={(e) => {
              const d = e.target.value;
              start(d);
              if (d.slice(0, 4) !== year) assign(d.slice(0, 4));
            }}
          />
        </label>
        <label>
          Messung bis
          <input
            type="date"
            value={asOf}
            onChange={(e) => end(e.target.value)}
          />
        </label>
      </div>
      {!known && !!candidates.length && (
        <label>
          In ImpactO übernehmen
          <select
            value={target?.id ?? ""}
            onChange={(e) => connect(e.target.value)}
          >
            <option value="">Neue Kennzahl anlegen</option>
            {candidates.map((i) => (
              <option key={i.id} value={i.id}>
                {i.title}
              </option>
            ))}
          </select>
          <small>
            Passende quantitative Kennzahlen dieser Einheit und Periode mit
            gleicher oder offener Maßeinheit und Wirkungsebene „Output“ oder
            ohne Zuordnung.
          </small>
        </label>
      )}
      <div className="statPreview" aria-live="polite">
        <small>
          <CalendarRange size={15} />
          {values["Anzahl Aktivitäten"]} von {book.rows.length} Aktivitäten ·{" "}
          {scope}
        </small>
        <strong>
          {old && (
            <>
              {old.data.value ?? "–"} <ArrowRight size={16} />{" "}
            </>
          )}
          {value?.toLocaleString("de-DE") ?? "–"} {unitsByMetric[metric]}
        </strong>
        {old && <span>Aktualisiert „{old.title}“</span>}
      </div>
      <small>
        {metric.includes("stunden")
          ? "Parallele Angebote zählen mehrfach. Die Summe misst Angebotsstunden, auch bei „Offene Tür“."
          : metric === "Öffnungstage"
            ? "Jeder Kalendertag mit mindestens einem Angebot „Offene Tür“ zählt einmal."
            : metric.startsWith("Besuche")
              ? "Wiederholte Besuche zählen mehrfach. Es werden keine eindeutigen Personen ermittelt."
              : "Jede ausgewählte Aktivität zählt einmal."}{" "}
        {book.team
          ? "Geplante und ausgefallene Aktivitäten wurden ausgeschlossen."
          : "Der Export enthält keinen Durchführungsstatus."}
      </small>
      {target && (
        <p className="notice">
          Der Import ersetzt Istwert, Quelle und Maßeinheit und setzt die
          Wirkungsebene auf Output. Zielwert und Frist bleiben erhalten.
          Künftige Messwerte übernimmst du über „Aus StatO“.
        </p>
      )}
      <label className="tick">
        <input
          type="checkbox"
          checked={confirmed}
          onChange={(e) => confirm(e.target.checked)}
        />
        Die Datei enthält für diese Einrichtung und den Messzeitraum alle
        durchgeführten Angebote der Auswahl und keine Ausfälle.
      </label>
      {warning && <p role="alert">{warning}</p>}
      <button
        type="button"
        className="btn primary"
        disabled={!source || !unit || !!warning || busy || !confirmed}
        onClick={save}
      >
        {target
          ? "Kennzahl verknüpfen"
          : old
            ? "Messstand übernehmen"
            : "Als Kennzahl anlegen"}
      </button>
    </div>
  );
}
