import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Compass,
  ListChecks,
  X,
} from "lucide-react";
import {
  ancestors,
  kinds,
  ownerIds,
  states,
  writable,
  type Entry,
  type Kind,
} from "../shared/domain";
import { acceptsCheck, personalWork } from "../shared/personal";
import { Avatar, Bar, deadline, Empty, EntryIcon, useApp } from "./lib";
import { coverOf } from "./Media";
import { QuickStatus } from "./StatusPill";
import { StrategyLink } from "./Section";

type Task = ReturnType<typeof personalWork>[number];
const groups: Record<string, Kind[]> = {
  Maßnahmen: ["project"],
  Ziele: ["goal", "objective", "impact"],
  Messwerte: ["kr", "kpi"],
  Weitere: ["decision", "pillar", "observation", "model"],
};
function Action({ item, primary = false }: { item: Entry; primary?: boolean }) {
  const { open, editable } = useApp();
  const mode =
    !editable(item) || item.stato || item.status === "Abgeschlossen"
      ? "detail"
      : acceptsCheck(item)
        ? "check"
        : "edit";
  return (
    <button
      className={primary ? "btn primary" : "taskAction"}
      onClick={() => open({ mode, id: item.id })}
    >
      {mode === "check"
        ? "Check-in"
        : mode === "edit"
          ? "Bearbeiten"
          : "Ansehen"}{" "}
      <ArrowRight size={15} />
    </button>
  );
}
function Focus({ task }: { task?: Task }) {
  const { active, detail, state, editable } = useApp();
  if (!task)
    return (
      <section className="card nextTask clearTask">
        <CheckCircle2 />
        <h2>Keine offenen Aufgaben in dieser Auswahl</h2>
      </section>
    );
  const { item, priority } = task;
  const links = ancestors(item, active);
  const field = active.find((i) => i.kind === "pillar" && links.has(i.id));
  const goal = active.find((i) => i.kind === "goal" && links.has(i.id));
  const cover = [item, goal, field]
    .map((i) => i && coverOf(i, state.tenant.demo))
    .find(Boolean);
  const due = deadline(item);
  const reason = due?.late
    ? "Überfällig seit " + due.date
    : priority === "today"
      ? "Heute fällig"
      : due
        ? "Frist bis " + due.date
        : item.status === "Kritisch" || item.status === "Gefährdet"
          ? "Stand prüfen und nächste Schritte klären"
          : priority === "decision"
            ? "Entscheidung vorbereiten"
            : priority === "firstCheck" && editable(item)
              ? "Ersten Check-in erfassen"
              : "Aktuellen Stand prüfen";
  return (
    <section className="card nextTask">
      <div className="focusText">
        <h2>
          <Compass size={18} />
          Als Nächstes
        </h2>
        <div>
          <small>{kinds[item.kind]}</small>
          <button className="focusTitle" onClick={() => detail(item)}>
            {item.title}
          </button>
          <p className={due?.late ? "late" : ""}>{reason}</p>
        </div>
        <div className="focusButtons">
          <Action item={item} primary />
          <QuickStatus item={item} />
        </div>
      </div>
      {cover ? (
        <img src={cover} alt="" />
      ) : (
        <div className="focusArt" aria-hidden>
          <ListChecks />
        </div>
      )}
    </section>
  );
}

function TaskCard({ task: { item, last } }: { task: Task }) {
  const { detail, locations, owners, score } = useApp();
  const due = deadline(item),
    progress = score(item);
  const { value, target, measure } = item.data;
  const people = ownerIds(item);
  return (
    <article className="card taskCard">
      <div className="taskLine">
        <span className="taskKind">
          <EntryIcon item={item} />
          {kinds[item.kind]}
        </span>
        {writable.includes(item.kind) && <QuickStatus item={item} />}
      </div>
      <div>
        <button className="taskTitle" onClick={() => detail(item)}>
          {item.title}
        </button>
        <small>{locations(item)}</small>
      </div>
      <div className="taskData">
        {progress != null && <Bar v={progress} />}
        {(value != null || target != null) && (
          <small>
            {value?.toLocaleString("de") ?? "–"}{" "}
            {measure === "Anzahl" ? "" : measure}
            {target != null &&
              " · Ziel " +
                target.toLocaleString("de") +
                " " +
                (measure === "Anzahl" ? "" : (measure ?? ""))}
          </small>
        )}
        {due ? (
          <small className={due.late ? "late" : ""}>
            <CalendarClock size={14} />
            {due.late ? "Überfällig seit " : "Frist bis "}
            {due.date}
          </small>
        ) : (
          last && (
            <small>
              Letzter Check-in · {new Date(last).toLocaleDateString("de-DE")}
            </small>
          )
        )}
      </div>
      <div className="taskBottom">
        <span
          className="taskPeople"
          title={owners(item)}
          aria-label={owners(item)}
        >
          {people.slice(0, 2).map((id) => (
            <Avatar key={id} id={id} />
          ))}
          {people.length > 2 && "+" + (people.length - 2)}
        </span>
        <StrategyLink item={item} />
        <Action item={item} />
      </div>
    </article>
  );
}

export default function Personal() {
  const { state, filtered, view, changeView, go } = useApp();
  const tasks = personalWork(filtered, state.me, state.checks);
  if (!tasks.length)
    return (
      <section className="card personalEmpty">
        <ListChecks />
        <h2>Keine eigenen Einträge in dieser Auswahl</h2>
        <p>
          Hier erscheinen deine Maßnahmen, Ziele und Kennzahlen, sobald du als
          verantwortliche Person eingetragen bist. Prüfe auch den Zeitraum und
          die Filter.
        </p>
        <button className="btn" onClick={() => go("Übersicht")}>
          Zur Übersicht <ArrowRight />
        </button>
      </section>
    );
  const statusOf = (t: Task) =>
    writable.includes(t.item.kind) ? t.item.status : "Ohne Status";
  const counts = [...states, "Ohne Status"]
    .map((status, index) => ({
      status,
      index,
      n: tasks.filter((t) => statusOf(t) === status).length,
    }))
    .filter((s) => s.n);
  const status = view.personalStatus;
  const group = view.personalGroup || "Alle",
    limit = view.personalLimit || 6;
  const byStatus = tasks.filter((t) => !status || statusOf(t) === status);
  const forGroup = (g: string) =>
    byStatus.filter((t) => g === "Alle" || groups[g].includes(t.item.kind));
  const visible = forGroup(group);
  const focus = visible.find(
    (t) => writable.includes(t.item.kind) && t.item.status !== "Abgeschlossen",
  );
  function selectStatus(next: string) {
    changeView({
      personalStatus: next === status ? "" : next,
      personalGroup: "Alle",
      personalLimit: 6,
    });
  }
  return (
    <div className="personal">
      <div className="personalIntro">
        <Focus task={focus} />
        <section className="card myStatus">
          <h2>Mein Stand</h2>
          <div>
            <strong>{tasks.length}</strong>{" "}
            {tasks.length === 1 ? "Eintrag" : "Einträge"}
          </div>
          <div className="mySegments" aria-hidden>
            {counts.map(({ status, index, n }) => (
              <i key={status} className={"s" + index} style={{ flex: n }} />
            ))}
          </div>
          <div className="myKeys">
            {counts.map(({ status: s, index, n }) => (
              <button
                key={s}
                aria-pressed={status === s}
                className={"s" + index}
                onClick={() => selectStatus(s)}
              >
                <i />
                {s}
                <b>{n}</b>
              </button>
            ))}
          </div>
        </section>
      </div>
      <div className="taskHeader">
        <h2>Meine Verantwortung</h2>
        {status && (
          <button className="statusReset" onClick={() => selectStatus(status)}>
            {status}
            <X size={14} />
          </button>
        )}
        <div className="taskTabs">
          {["Alle", ...Object.keys(groups)].map((g) => {
            const n = forGroup(g).length;
            return (
              (n > 0 || group === g) && (
                <button
                  key={g}
                  aria-pressed={group === g}
                  onClick={() =>
                    changeView({ personalGroup: g, personalLimit: 6 })
                  }
                >
                  {g} <b>{n}</b>
                </button>
              )
            );
          })}
        </div>
      </div>
      <div className="taskGrid">
        {visible.slice(0, limit).map((task) => (
          <TaskCard task={task} key={task.item.id} />
        ))}
      </div>
      {!visible.length && (
        <Empty>
          Keine passenden Einträge.{" "}
          <button className="link" onClick={() => selectStatus("")}>
            Alle anzeigen
          </button>
        </Empty>
      )}
      {visible.length > limit && (
        <button
          className="btn moreTasks"
          onClick={() => changeView({ personalLimit: limit + 6 })}
        >
          Mehr anzeigen ({visible.length - limit})
        </button>
      )}
    </div>
  );
}
