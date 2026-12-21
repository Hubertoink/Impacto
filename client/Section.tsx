import { useProdoOverview } from "./Prodo";
import { useConfirmation } from "./Confirmation";
import { QuickStatus } from "./StatusPill";
import { StrategyCards } from "./StrategyCards";
import { ImpactChain, StageLabel } from "./ImpactChain";
import { OrgMap } from "./OrgMap";
import { StrategyMap } from "./StrategyMap";
import { ViewSwitch } from "./MapStage";

import {
  Archive,
  MapPinned,
  FileInput,
  ChevronRight,
  Plus,
  Download,
  FileClock,
  Building2,
  Users,
  Printer,
} from "lucide-react";
import {
  ancestors,
  kinds,
  roles,
  type Kind,
  type Unit,
  type Entry,
} from "../shared/domain";
import {
  api,
  Drop,
  type MapTarget,
  Bar,
  Create,
  Empty,
  FieldIcon,
  Avatar,
  pageKinds,
  deadline,
  labelPeriod,
  type Page,
  useApp,
  writable,
} from "./lib";
function Organization({ setList }: { setList: (v: boolean) => void }) {
  const { state, open } = useApp();
  function branch(unit: Unit): React.ReactNode {
    const children = state.units.filter((u) => u.parent === unit.id);
    return (
      <div key={unit.id}>
        <button
          className="row"
          disabled={!state.admin}
          onClick={() => open({ mode: "unit", id: unit.id })}
        >
          <Building2 />
          <strong className="grow">{unit.name}</strong>
          <Users />
          {state.memberships.filter((m) => m.unit === unit.id).length}
          {state.admin && <ChevronRight />}
        </button>
        <div className="tree">{children.map(branch)}</div>
      </div>
    );
  }
  return (
    <section className="card">
      <div className="cardHead">
        <ViewSwitch list org onChange={setList} />
        <div className="grow" />
        {state.admin && (
          <button
            className="btn primary"
            onClick={() => open({ mode: "unit" })}
          >
            <Plus />
            Einheit anlegen
          </button>
        )}
      </div>
      {state.units
        .filter((u) => !u.parent || !state.access[u.parent])
        .map(branch)}
    </section>
  );
}
function Team() {
  const ask = useConfirmation();
  const { state, open, unit, refresh, notify } = useApp();
  return (
    <div className="stack">
      {state.platform && (
        <section className="card">
          <div className="cardHead">
            <h2>Mandanten</h2>
            <button
              className="btn primary"
              onClick={() => open({ mode: "tenant" })}
            >
              <Plus />
              Mandant anlegen
            </button>
          </div>
          {state.tenants.map((t) => (
            <div className="row" key={t.id}>
              <div className="grow">
                {t.name}
                <small>{t.slug}</small>
              </div>
              <button
                className="btn"
                onClick={async () => {
                  if (
                    await ask({
                      title: t.active
                        ? "Mandant sperren?"
                        : "Mandant freigeben?",
                      description: t.active
                        ? "Alle laufenden Sitzungen für „" +
                          t.name +
                          "“ werden beendet."
                        : "Zugriff auf „" + t.name + "“ wieder erlauben?",
                      action: t.active ? "Sperren" : "Freigeben",
                      destructive: t.active,
                    })
                  )
                    try {
                      await api("admin/toggle", {
                        id: t.id,
                        active: !t.active,
                      });
                      await refresh();
                    } catch (e) {
                      notify((e as Error).message);
                    }
                }}
              >
                {t.active ? "Sperren" : "Freigeben"}
              </button>
            </div>
          ))}
        </section>
      )}
      <section className="card">
        <div className="cardHead">
          <h2>Mitglieder & Rollen</h2>
          <button
            className="btn primary"
            onClick={() => open({ mode: "person" })}
          >
            <Plus />
            Mitglied anlegen
          </button>
        </div>
        {state.people.map((p) => (
          <button
            key={p.id}
            className="row"
            onClick={() =>
              open(
                state.me === p.id
                  ? { mode: "avatar" }
                  : { mode: "person", id: p.id },
              )
            }
          >
            <Avatar id={p.id} />
            <div className="grow">
              <strong>
                {p.name}
                {!p.active && " · Gesperrt"}
              </strong>
              <small>{p.email}</small>
              <small>
                {state.memberships
                  .filter((m) => m.person === p.id)
                  .map((m) => roles[m.role] + " · " + unit(m.unit))
                  .join(" / ")}
              </small>
            </div>
            {p.id === state.me && <small>Profilbild ändern</small>}
            <ChevronRight />
          </button>
        ))}
      </section>
      <button className="btn" onClick={() => open({ mode: "audit" })}>
        <FileClock />
        Änderungsprotokoll
      </button>
    </div>
  );
}
function Report() {
  const { filtered, state, filters, locations, owners, score } = useApp();
  const table = [
    [
      "Typ",
      "Titel",
      "Organisation",
      "Berichtszeitraum",
      "Frist bis",
      "Verantwortlich",
      "Status",
      "Fortschritt",
      "Ist",
      "Ziel",
      "Einheit",
      "Einschätzung",
    ],
    ...filtered.map((i) => [
      kinds[i.kind],
      i.title,
      locations(i),
      i.period,
      deadline(i)?.date ?? "",
      owners(i),
      i.status,
      score(i) == null ? "" : score(i) + " %",
      i.data.value ?? "",
      i.data.target ?? "",
      i.data.measure || "",
      i.data.interpretation || "",
    ]),
  ];
  function csv() {
    const output = table
      .map((line) =>
        line
          .map(
            (v) =>
              '"' +
              String(v)
                .replace(/^[\s]*[=@+\-]/, "'$&")
                .replaceAll('"', '""') +
              '"',
          )
          .join(";"),
      )
      .join("\r\n");
    const href = URL.createObjectURL(
      new Blob(
        [
          "\ufeff",
          state.tenant.demo ? "Fiktive Beispieldaten\r\n" : "",
          output,
        ],
        { type: "text/csv;charset=utf-8" },
      ),
    );
    const a = document.createElement("a");
    a.href = href;
    a.download = "ImpactO-" + filters.period + ".csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
  }
  return (
    <section className="card">
      <div className="cardHead">
        <h2>
          {state.tenant.name} · {filters.period}
        </h2>
        <button className="btn" onClick={() => window.print()}>
          <Printer />
          Drucken
        </button>
        <button className="btn primary" onClick={csv}>
          <Download />
          CSV
        </button>
      </div>
      <p className="notice">
        {state.tenant.demo ? "Fiktive Beispieldaten. " : ""}Fortschritt
        beschreibt die Zielerreichung. Beobachtungen allein belegen keine
        ursächliche Wirkung.
      </p>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              {table[0].map((t) => (
                <th key={t}>{t}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {table.slice(1).map((row, i) => (
              <tr key={i}>
                {row.map((v, j) => (
                  <td key={j}>{v}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
export function StrategyLink({ item }: { item: Entry }) {
  const { active, filtered, pillars, go } = useApp();
  const links = ancestors(item, active);
  links.add(item.id);
  const objectives = filtered.filter(
    (i) => i.kind === "objective" && links.has(i.id),
  );
  const paths = active
    .filter((i) => i.kind === "goal" && links.has(i.id))
    .flatMap((goal) =>
      pillars
        .filter((root) => goal.links.includes(root.id))
        .map((root) => ({
          label: root.title + " → " + goal.title,
          title: goal.title,
          target: {
            root: root.id,
            goal: goal.id,
            objective: objectives.find((o) => o.links.includes(goal.id))?.id,
          } satisfies MapTarget,
        })),
    );
  if (!paths.length) return null;
  const first = paths[0];
  if (paths.length > 1)
    return (
      <Drop
        variant="flat strategyLink"
        label={
          <>
            <MapPinned />
            {paths.length} Zielpfade
          </>
        }
        items={paths.map((p) => [p.label, () => go("Strategie", p.target)])}
      />
    );
  return (
    <button
      className="btn flat strategyLink"
      title={"Auf der Karte zeigen · " + first.label}
      aria-label={"Auf der Karte zeigen · " + first.label}
      onClick={() => go("Strategie", first.target)}
    >
      <MapPinned />
      <span>{item.kind === "goal" ? "Zur Karte" : first.title}</span>
    </button>
  );
}
export default function Section({ page }: { page: Page }) {
  const { filtered, detail, state, score, owners, locations, open } = useApp();
  const types = pageKinds[page] || [];
  const { view, changeView } = useApp();
  const kind = view.kind ?? types[0],
    archive = view.archive,
    list = view.list;
  const boards = useProdoOverview(
    !!state.prodoAvailable && kind === "project" && !archive,
  );
  const setList = (value: boolean) =>
    changeView({ list: value, full: false, gallery: false });
  if (page === "Strategie" && view.gallery)
    return <StrategyCards setList={setList} />;
  if (page === "Strategie" && !list) return <StrategyMap setList={setList} />;
  if (page === "Organisation")
    return list ? (
      <Organization setList={setList} />
    ) : (
      <OrgMap setList={setList} />
    );
  if (page === "Team") return <Team />;
  if (page === "Berichte") return <Report />;
  const items = (
    archive ? state.items.filter((i) => i.archived) : filtered
  ).filter((i) => i.kind === kind);
  return (
    <>
      {page === "Wirkung" && <ImpactChain />}
      <section className="card">
        <div className="cardHead tabs">
          {page === "Strategie" && (
            <ViewSwitch org={false} list onChange={setList} />
          )}
          {types.map((k) => (
            <button
              key={k}
              className={kind === k ? "active" : ""}
              onClick={() => changeView({ kind: k })}
            >
              {
                {
                  pillar: "Handlungsfelder",
                  goal: "Strategische Ziele",
                  objective: "Arbeitsziele",
                  kr: "Schlüsselergebnisse",
                  impact: "Wirkungsziele",
                  project: "Maßnahmen",
                  decision: "Entscheidungen",
                  model: "Wirkungsmodelle",
                  observation: "Beobachtungen",
                  kpi: "Kennzahlen",
                }[k]
              }
            </button>
          ))}
          <div className="grow" />
          {kind === "kpi" &&
            !archive &&
            Object.values(state.access).some((role) =>
              ["manager", "admin"].includes(role),
            ) && (
              <button className="btn" onClick={() => open({ mode: "stato" })}>
                <FileInput />
                Aus StatO
              </button>
            )}
          {writable.includes(kind) && (
            <>
              <button
                className={"btn " + (archive ? "on" : "")}
                onClick={() => changeView({ archive: !archive })}
              >
                <Archive />
                Archiv
              </button>
              {!archive && <Create kind={kind} />}
            </>
          )}
        </div>
        {!writable.includes(kind) && (
          <p className="notice">
            Fachlicher Kontext · Leseansicht
            {page === "Wirkung" &&
              " · Beobachtungen allein belegen keine ursächliche Wirkung."}
          </p>
        )}
        {items.length ? (
          items.map((i) => (
            <div className="recordLine" key={i.id}>
              <button className="row record" onClick={() => detail(i)}>
                {kind === "pillar" && <FieldIcon item={i} />}
                <div className="grow">
                  <strong>{i.title}</strong>
                  <small>
                    <StageLabel item={i} /> {locations(i)} · {owners(i)} ·{" "}
                    {labelPeriod(i.period)}
                    {boards[i.id] &&
                      ` · ProDo ${boards[i.id].done}/${boards[i.id].total} erledigt`}
                    {i.data.due && (
                      <span className={deadline(i)?.late ? "late" : undefined}>
                        {" "}
                        · Frist bis {deadline(i)?.date}
                        {deadline(i)?.late ? " (überfällig)" : ""}
                      </span>
                    )}
                  </small>
                </div>
                {i.data.value != null && (
                  <span>
                    {i.data.value} {i.data.measure}
                  </span>
                )}
                {score(i) != null && <Bar v={score(i)} />}

                <ChevronRight />
              </button>
              {writable.includes(kind) && <QuickStatus item={i} />}
              {!archive && <StrategyLink item={i} />}
            </div>
          ))
        ) : (
          <Empty />
        )}
      </section>
    </>
  );
}
