import { useConfirmation } from "./Confirmation";
import { Documents, NewDocuments, withDocuments } from "./Documents";
import { acceptsCheck } from "../shared/personal";
import { QuickStatus } from "./StatusPill";
import { coverOf } from "./Media";
import { Formatted } from "./Description";
import { ImpactChain, LevelOptions } from "./ImpactChain";
import { useEffect, useState, type FormEvent } from "react";
import {
  UserRound,
  Building2,
  CalendarDays,
  CalendarClock,
  Link2,
  Unlink,
  Activity,
  FileText,
  Flag,
  Gauge,
  ChartNoAxesCombined,
  Target,
  Ruler,
  Tags,
  ShieldCheck,
  Database,
  Repeat2,
  ClipboardList,
  Orbit,
  MessageSquareText,
  Lightbulb,
  Quote,
  TriangleAlert,
  ScanSearch,
  Waypoints,
  ChartNoAxesColumn,
  type LucideIcon,
  Archive,
  ArrowLeft,
  History,
  PenLine,
  Plus,
  RotateCcw,
  X,
} from "lucide-react";
import {
  api,
  Avatar,
  Badge,
  Bar,
  initial,
  Rows,
  EntryIcon,
  deadline,
  labelPeriod,
  useApp,
  type Panel,
  writable,
} from "./lib";
import { states, kinds, ownerIds, type Entry } from "../shared/domain";
import { OrgadoImport } from "./OrgadoImport";
import { StatoImport } from "./StatoImport";
import { AdminForm, Edit, Options, payload } from "./Forms";
const labels: Record<string, string> = {
  description: "Beschreibung",
  priority: "Priorität",
  confidence: "Zuversicht",
  baseline: "Ausgangswert",
  value: "Aktueller Wert",
  target: "Zielwert",
  measure: "Einheit",
  interpretation: "Fachliche Einschätzung",
  category: "Kategorie",
  quality: "Datenqualität",
  source: "Datenquelle",
  rhythm: "Rhythmus",
  method: "Messmethode",
  level: "Wirkungsebene",
  assumption: "Wirkungsannahme",
  evidence: "Aussage",
  limits: "Aussagegrenzen",
  qualitative: "Qualitativ",
  proxy: "Proxy-Indikator",
};
const factIcons: Record<string, LucideIcon> = {
  description: FileText,
  priority: Flag,
  confidence: Gauge,
  baseline: ChartNoAxesColumn,
  value: ChartNoAxesCombined,
  target: Target,
  measure: Ruler,
  interpretation: MessageSquareText,
  category: Tags,
  quality: ShieldCheck,
  source: Database,
  rhythm: Repeat2,
  method: ClipboardList,
  level: Orbit,
  assumption: Lightbulb,
  evidence: Quote,
  limits: TriangleAlert,
  qualitative: ScanSearch,
  proxy: Waypoints,
};
const date = (v: string) =>
  new Date(v).toLocaleDateString("de-DE", { dateStyle: "medium" });
function Facts({ row }: { row: Entry }) {
  const { locations, name, state } = useApp();
  const due = deadline(row);
  return (
    <>
      {coverOf(row, state.tenant.demo) && (
        <div>
          <img
            className="cover"
            alt=""
            src={coverOf(row, state.tenant.demo)!}
          />
          {row.data.credit && <small>{row.data.credit}</small>}
        </div>
      )}
      <dl className="facts">
        <dt>
          <UserRound />
          Verantwortlich
        </dt>
        <dd>
          {ownerIds(row).map((id) => (
            <span className="factPerson" key={id}>
              <Avatar id={id} />
              {name(id)}
            </span>
          ))}
        </dd>
        <dt>
          <Building2 />
          Einheiten
        </dt>
        <dd>{locations(row)}</dd>
        {due && (
          <>
            <dt>
              <CalendarClock />
              Frist bis
            </dt>
            <dd className={due.late ? "late" : undefined}>
              {due.date}
              {due.late ? " · Überfällig" : ""}
            </dd>
          </>
        )}
        <dt>
          <CalendarDays />
          Berichtszeitraum
        </dt>
        <dd>{labelPeriod(row.period)}</dd>
        {Object.entries(row.data)
          .filter(
            ([k, v]) => v !== null && v !== false && v !== "" && labels[k],
          )
          .map(([k, v]) => {
            const Icon = factIcons[k] ?? FileText;
            return (
              <div key={k}>
                <dt>
                  <Icon />
                  {labels[k]}
                </dt>
                <dd>
                  {k === "description" &&
                  ["pillar", "goal"].includes(row.kind) ? (
                    <Formatted text={String(v)} />
                  ) : v === true ? (
                    "Ja"
                  ) : (
                    v
                  )}
                  {k === "confidence" ? " %" : ""}
                </dd>
              </div>
            );
          })}
      </dl>
    </>
  );
}
function Detail({ row }: { row: Entry }) {
  const { state, open, score, name, editable, refresh, close, notify } =
    useApp();
  const checks = state.checks.filter((c) => c.item === row.id);
  const links = state.items.filter(
    (i) => i.links.includes(row.id) || row.links.includes(i.id),
  );
  const ask = useConfirmation();
  async function unlink() {
    if (
      !(await ask({
        title: "StatO-Verknüpfung lösen?",
        description:
          "Manuelle Check-ins werden wieder aktiviert. Der letzte Messwert, seine Quellenangabe und der bisherige Verlauf bleiben erhalten.",
        action: "Verknüpfung lösen",
      }))
    )
      return;
    try {
      await api("items/" + row.id + "/unlink-stato", { version: row.version });
      await refresh();
      notify("StatO-Verknüpfung gelöst");
    } catch (e) {
      notify((e as Error).message);
    }
  }
  async function archive() {
    try {
      await api("items/" + row.id + (row.archived ? "/restore" : "/archive"), {
        version: row.version,
      });
      await refresh();
      close();
      notify(row.archived ? "Wiederhergestellt" : "Archiviert");
    } catch (e) {
      notify((e as Error).message);
    }
  }
  return (
    <>
      <h1>{row.title}</h1>
      <div className="inline">
        {writable.includes(row.kind) && <QuickStatus item={row} />}
        {score(row) != null && <Bar v={score(row)} />}
      </div>
      <div className="inline">
        {editable(row) && !row.archived && (
          <>
            {acceptsCheck(row) && (
              <button
                className="btn primary"
                onClick={() => open({ mode: "check", id: row.id })}
              >
                <Plus />
                Check-in
              </button>
            )}
            <button
              className="btn"
              onClick={() => open({ mode: "edit", id: row.id })}
            >
              <PenLine />
              Bearbeiten
            </button>
          </>
        )}
        {state.access[row.unit] && (
          <button
            className="btn"
            onClick={() => open({ mode: "history", id: row.id })}
          >
            <History />
            Verlauf
          </button>
        )}
      </div>
      <ImpactChain current={row} />
      <Facts row={row} />
      {row.kind === "project" && <Documents item={row} />}
      {!!links.length && (
        <>
          <h2 className="detailHeading">
            <Link2 />
            Verknüpfungen
          </h2>
          <Rows rows={links} />
        </>
      )}
      {!!checks.length && (
        <>
          <h2 className="detailHeading">
            <Activity />
            Check-ins
          </h2>
          {checks.map((c) => (
            <div key={c.id} className="timeline">
              <small>
                {date(c.at)} · {name(c.author)}
              </small>
              <div className="inline">
                <Badge s={c.status} />
                {c.value != null && (
                  <strong>
                    {c.value} {c.definition?.measure ?? row.data.measure}
                  </strong>
                )}
                {c.confidence != null && (
                  <small>Zuversicht {c.confidence} %</small>
                )}
              </div>
              <p>{c.note}</p>
            </div>
          ))}
        </>
      )}
      {!row.archived &&
        row.stato &&
        "kind" in row.stato &&
        ["manager", "admin"].includes(state.access[row.unit]) && (
          <button className="btn" onClick={unlink}>
            <Unlink />
            StatO-Verknüpfung lösen
          </button>
        )}
      {editable(row) && (
        <button className="btn" onClick={archive}>
          {row.archived ? (
            <>
              <RotateCcw />
              Wiederherstellen
            </>
          ) : (
            <>
              <Archive />
              Archivieren
            </>
          )}
        </button>
      )}
    </>
  );
}
function HistoryList({ id }: { id?: string }) {
  const { name, state } = useApp();
  const [data, set] = useState<
      {
        at: string;
        actor: string;
        action: string;
        snapshot: Entry;
        subject: string;
      }[]
    >([]),
    [error, fail] = useState("");
  useEffect(() => {
    api(id ? "history/" + id : "audit")
      .then(set)
      .catch((e) => fail(e.message));
  }, [id]);
  return (
    <>
      {error && <p role="alert">{error}</p>}
      {data.map((r, i) => (
        <div className="timeline" key={i}>
          <small>
            {new Date(r.at).toLocaleString("de-DE")} · {name(r.actor)}
          </small>
          <b>{r.action}</b>
          {r.snapshot ? (
            <details>
              <summary>
                Version {r.snapshot.version} · {r.snapshot.title}
              </summary>
              <Badge s={r.snapshot.status} />
              <Facts row={r.snapshot} />
              {r.snapshot.links?.map((key) => (
                <p key={key}>{state.items.find((i) => i.id === key)?.title}</p>
              ))}
            </details>
          ) : (
            <p>
              {state.items.find((i) => i.id === r.subject)?.title ||
                state.people.find((p) => p.id === r.subject)?.name ||
                state.units.find((u) => u.id === r.subject)?.name ||
                r.subject}
            </p>
          )}
        </div>
      ))}
    </>
  );
}
function Search({ q: term = "" }: { q?: string }) {
  const [q, set] = useState(term);
  const { active, owners, locations, setQuery } = useApp();
  return (
    <>
      <input
        placeholder="Titel, Person, Organisation…"
        aria-label="Suche"
        autoFocus
        type="search"
        value={q}
        onChange={(e) => {
          set(e.target.value);
          setQuery(e.target.value);
        }}
      />
      <Rows
        rows={active.filter((i) =>
          [i.title, i.data.description, owners(i), locations(i), kinds[i.kind]]
            .join(" ")
            .toLowerCase()
            .includes(q.trim().toLowerCase()),
        )}
      />
    </>
  );
}
function Filter() {
  const { filters, setFilters, active, state } = useApp();
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        const f = Object.fromEntries(new FormData(e.currentTarget));
        setFilters({
          ...filters,
          unit: String(f.unit),
          pillar: String(f.pillar),
          status: String(f.status),
          level: String(f.level),
          mine: !!f.mine,
        });
      }}
    >
      <label>
        Organisationseinheit
        <select name="unit" defaultValue={filters.unit}>
          <option value="">Alle Einheiten</option>
          {state.units.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Handlungsfeld
        <select name="pillar" defaultValue={filters.pillar}>
          <option value="">Alle Handlungsfelder</option>
          {active
            .filter((i) => i.kind === "pillar")
            .map((i) => (
              <option key={i.id} value={i.id}>
                {i.title}
              </option>
            ))}
        </select>
      </label>
      <label>
        Zielstatus
        <select name="status" defaultValue={filters.status}>
          <option value="">Alle</option>
          <Options values={states} />
        </select>
      </label>
      <label>
        Wirkungsebene
        <select name="level" defaultValue={filters.level}>
          <option value="">Alle</option>
          <LevelOptions />
        </select>
      </label>
      <label className="tick">
        <input type="checkbox" name="mine" defaultChecked={filters.mine} />
        Nur meine Verantwortlichkeiten
      </label>
      <div className="inline">
        <button className="btn primary">Anwenden</button>
        <button
          type="button"
          className="btn"
          onClick={() => {
            setFilters({ ...initial, period: filters.period });
          }}
        >
          Zurücksetzen
        </button>
      </div>
    </form>
  );
}
export default function Panels({
  panel,
  back,
  dismiss,
}: {
  panel: Panel;
  back: boolean;
  dismiss: () => void;
}) {
  const { mode, id } = panel;
  const { close, state, refresh, attention, overdue, decisions, notify } =
    useApp();
  const [error, fail] = useState(""),
    [busy, wait] = useState(false);
  const row = state.items.find((i) => i.id === id);
  const kind = row?.kind || panel.kind || "pillar";
  const title =
    panel.title ||
    {
      detail: kinds[kind],
      new: kinds[kind] + " erstellen",
      edit: kinds[kind] + " bearbeiten",
      check: "Check-in",
      unit: "Organisationseinheit",
      person: "Mitglied",
      tenant: "Mandant anlegen",
      search: "Globale Suche",
      notifications: "Hinweise",
      vision: "Vision bearbeiten",
      orgado: "OrgadO-Projekt übernehmen",
      stato: "Aus StatO übernehmen",
      filters: "Filter",
      history: "Versionsverlauf",
      audit: "Änderungsprotokoll",
      password: "Passwort ändern",
      avatar: "Profilbild ändern",
      help: "Hilfe & Anleitung",
      list: "Einträge",
    }[mode];
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (e.currentTarget.querySelector(".imagePicker [role=status]")) {
      fail("Bitte warten, bis das Bild geladen ist.");
      return;
    }
    wait(true);
    fail("");
    try {
      const [path, data] = payload(panel, row, new FormData(e.currentTarget));
      if (mode === "vision")
        await api("admin/vision", {
          vision: new FormData(e.currentTarget).get("vision"),
          before: state.tenant.vision,
        });
      else if (kind === "project" && (mode === "edit" || mode === "new"))
        await api(
          path,
          await withDocuments(new FormData(e.currentTarget), data),
        );
      else await api(path, data);
      await refresh();
      close();
      notify("Gespeichert");
    } catch (e) {
      fail((e as Error).message);
      wait(false);
    }
  }
  return (
    <>
      <div className="cardHead">
        {back && (
          <button className="icon" aria-label="Zurück" onClick={close}>
            <ArrowLeft />
          </button>
        )}
        <h2>
          {mode === "detail" && row && <EntryIcon item={row} />}
          {title}
        </h2>
        <button className="icon" aria-label="Schließen" onClick={dismiss}>
          <X />
        </button>
      </div>
      <div className={"panelBody" + (mode === "check" ? " checking" : "")}>
        {state.tenant.demo && <small>Fiktive Beispieldaten</small>}
        {mode === "orgado" ? (
          <OrgadoImport />
        ) : mode === "stato" ? (
          <StatoImport />
        ) : mode === "detail" && row ? (
          <Detail row={row} />
        ) : mode === "filters" ? (
          <Filter />
        ) : mode === "search" ? (
          <Search q={panel.query} />
        ) : mode === "list" ? (
          <Rows rows={state.items.filter((i) => panel.ids?.includes(i.id))} />
        ) : mode === "history" || mode === "audit" ? (
          <HistoryList id={id} />
        ) : mode === "notifications" ? (
          <>
            {!!overdue.length && (
              <>
                <h2 className="detailHeading">
                  <CalendarClock />
                  Frist überschritten
                </h2>
                <Rows rows={overdue} />
              </>
            )}
            <h2>Aufmerksamkeit erforderlich</h2>
            <Rows rows={attention} />
            <h2>Offene Entscheidungen</h2>
            <Rows rows={decisions} />
          </>
        ) : mode === "help" ? (
          <>
            <h2>Mein Bereich</h2>
            <p>
              Hier findest du alles, wofür du allein oder gemeinsam
              verantwortlich bist. Prüfe zuerst überfällige Fristen und
              anstehende Termine. Mit einem Check-in hältst du den Stand fest.
              Über die farbige Statusanzeige kannst du auch nur den Status
              ändern.
            </p>
            <h2>Ziele zuordnen</h2>
            <p>
              Suche über das Plus nach einem Titel oder Handlungsfeld.
              „Zielpfade“ zeigt, wie die Ziele zusammenhängen. Vorschläge
              übernimmst du einzeln. Mit dem Kreuz löst du die Zuordnung.
            </p>
            <h2>Von der Vision zur Maßnahme</h2>
            <p>
              Öffne „Strategie“. Über das Plus an der Vision legst du ein
              Handlungsfeld an. Das Plus darunter ergänzt ein strategisches
              Ziel. Über „Arbeitsziele“ öffnest du den Zweig direkt unter dem
              Ziel. Ziehe die Karte an einer freien Stelle, um weitere
              Handlungsfelder zu sehen. Wähle eine Karte für die zugehörigen
              Maßnahmen und Schlüsselergebnisse. Der Fortschritt zeigt den
              Durchschnitt der messbaren Arbeitsziele. Die angestrebte Wirkung
              und ihre Kennzahlen findest du darunter. Profilbilder oder
              Initialen zeigen, wer verantwortlich ist. Um das Ziel zu wechseln,
              öffne die Arbeitsziele einer Nachbarkarte. Mit dem Pfeil am Ziel,
              „Ziel einklappen“ oder Esc schließt du den Zweig.
            </p>
            <h2>Strategie als Galerie</h2>
            <p>
              Über „Galerie“ siehst du die Handlungsfelder und strategischen
              Ziele als Bildkarten. Öffne eine Karte und wähle „Bearbeiten“, um
              ein Bild und eine formatierte Beschreibung zu ergänzen.
            </p>
            <h2>Gemeinsame Aufgaben</h2>
            <p>
              Mit dem Plus neben „Verantwortlich“ und „Organisationseinheit“
              fügst du Personen oder Sachgebiete hinzu. Die erste Einheit
              bestimmt die Zugriffsrechte. Änderungen im Check-in gelten auch
              für den Eintrag selbst.
            </p>
            <h2>Von der Liste zur Strategie</h2>
            <p>
              Unter „Listenansichten“ siehst du die Einträge aller ausgewählten
              Handlungsfelder zusammen. Das Kartensymbol neben einem Eintrag
              öffnet den zugehörigen Zielstrang. Bei mehreren Zuordnungen kannst
              du den Zielpfad wählen.
            </p>
            <h2>Organigramm bearbeiten</h2>
            <p>
              Mit Administrationsrechten kannst du Karten anklicken und
              bearbeiten. Ziehe eine Einheit auf eine andere oder wähle die
              übergeordnete Einheit im Formular. Prüfe vor dem Speichern die
              vererbten Rechte. VK zeigt die erfassten Vollzeitkräfte im
              sichtbaren Zweig an.
            </p>
            <h2>Organisation planen</h2>
            <p>
              Mit Adminrechten öffnest du unter „Organisation“ die „Planung mit
              OrgadO“. Dort lassen sich Varianten anlegen und vergleichen.
              „Planung speichern“ sichert den Entwurf. Mit „Übernahme prüfen“
              siehst du vor der Bestätigung, was sich im aktiven Organigramm
              ändern würde.
            </p>
            <p>
              Stabsstellen direkt unter der Abteilungsleitung erscheinen links
              am Leitungsstrang. Über die Karte kannst du sie in die Reihe der
              Sachgebiete setzen.
            </p>
            <h2>Daten übernehmen</h2>
            <p>
              Mit Adminrechten kannst du unter „Organisation“ einen OrgadO-Stand
              ergänzen. Mit Leitungs- oder Adminrechten kannst du unter
              „Kennzahlen → Aus StatO“ Aktivitätenlisten aus CSV oder Excel
              auswerten, einen Messwert mit einer Kennzahl verknüpfen oder ein
              Jahresziel übernehmen. Zum Aktualisieren dieselbe Auswahl ab dem
              gleichen Startdatum erneut importieren.
            </p>
            <h2>Strategie und Ziele anlegen</h2>
            <p>
              Beginne unter „Erstellen“ mit einem Handlungsfeld. Verknüpfe ein
              strategisches Ziel damit und lege darunter ein Arbeitsziel mit
              messbaren Schlüsselergebnissen an.
            </p>
            <h2>Fristen und Berichte</h2>
            <p>
              Der Berichtszeitraum steuert die Jahres- und Quartalsfilter. Unter
              „Frist bis“ kannst du ein unabhängiges Fälligkeitsdatum setzen.
              Offene Einträge mit abgelaufener Frist stehen unter „Hinweise“.
            </p>
            <h2>Fortschritt aktualisieren</h2>
            <p>
              Öffne ein Schlüsselergebnis und erfasse im Check-in den Ist-Wert.
              Der Fortschritt basiert auf der Veränderung zwischen Ausgangswert
              und Zielwert. Der Status ist deine fachliche Einschätzung. Die
              Zuversicht beschreibt die erwartete Zielerreichung.
            </p>
            <h2>Wirkung einordnen</h2>
            <p>
              Ein erreichtes Ziel belegt noch keine Wirkung. Fehlende Nachweise
              lassen die Wirkung offen. Dokumentiere nur aggregierte oder
              anonyme Angaben. Verzichte auf personenbezogene Falldaten.
            </p>
            <h2>Überblick behalten</h2>
            <p>
              Mit Strg + K findest du Einträge unabhängig von Filtern. Die
              Organisationsauswahl schließt untergeordnete Einheiten ein. Im
              Archiv lassen sich Einträge wiederherstellen.
            </p>
          </>
        ) : (
          <form
            onSubmit={submit}
            onChange={(e) => {
              e.currentTarget.dataset.changed = "true";
            }}
          >
            {["edit", "new", "check"].includes(mode) ? (
              <>
                <p className="notice">
                  Bitte nur anonymisierte oder aggregierte Angaben erfassen.
                </p>
                <Edit
                  parent={panel.parent}
                  item={row}
                  kind={kind}
                  check={mode === "check"}
                />
                {kind === "project" && <NewDocuments />}
              </>
            ) : (
              <AdminForm panel={panel} />
            )}
            <div className="actions">
              {error && <p role="alert">{error}</p>}
              <div className="inline">
                <button disabled={busy} className="btn primary">
                  {mode === "check" ? "Check-in speichern" : "Speichern"}
                </button>
                <button type="button" className="btn" onClick={close}>
                  Abbrechen
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </>
  );
}
