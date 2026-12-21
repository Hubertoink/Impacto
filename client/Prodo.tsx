import { useEffect, useState } from "react";
import { ArrowUpRight, Link2, Unlink, RefreshCw } from "lucide-react";
import { api, useApp } from "./lib";
import { useConfirmation } from "./Confirmation";
import type { Entry } from "../shared/domain";
import "./prodo.css";

type Status = {
  connected: boolean;
  restricted?: boolean;
  suspended?: boolean;
  team?: string;
  origin: string;
};
type Transfer = {
  description?: string;
  goal?: string;
  owner?: string | null;
  title: string;
  period: string;
  due?: string;
};
type Board = {
  project: string;
  group: string;
  id: string;
  name: string;
  free: boolean;
};
type Options = Status & {
  createProject: boolean;
  boards: Board[];
  people: { name: string; id: string }[];
};
type Result = Status & {
  link?: {
    id: string;
    name: string;
    project: string;
    archived: boolean;
    details: Transfer;
  };
  progress?: {
    total: number;
    done: number;
    blocked: number;
    active: number;
    next?: string;
  };
};
const message = (error: unknown) => (error as Error).message;
export function ProdoSettings({
  busy,
  wait,
}: {
  busy: boolean;
  wait: (value: boolean) => void;
}) {
  const [info, set] = useState<Status>();
  const [code, type] = useState(""),
    [error, fail] = useState("");
  const ask = useConfirmation();
  useEffect(() => {
    api<Status>("prodo")
      .then(set)
      .catch((e) => fail(message(e)));
  }, []);
  const remove = info?.connected || info?.suspended;
  async function save() {
    if (
      remove &&
      !(await ask({
        title: "Konto trennen?",
        description:
          "Boards und ihre Zuordnungen bleiben erhalten. Dein Konto zeigt keine ProDo-Daten mehr.",
        action: "Trennen",
      }))
    )
      return;
    wait(true);
    fail("");
    try {
      set(
        await api<Status>(
          "prodo",
          remove
            ? { action: "disconnect" }
            : { action: "pair", code: code.trim() },
        ),
      );
      type("");
      window.dispatchEvent(new Event("prodo-change"));
    } catch (e) {
      fail(message(e));
    } finally {
      wait(false);
    }
  }
  return (
    <>
      <div className="settingsBody">
        <div className="settingsService">
          <h3>ProDo</h3>
          {info && (
            <span className="settingsStatus" data-connected={info.connected}>
              {info.suspended
                ? "Zugriff ausgesetzt"
                : info.connected
                  ? "Verbunden"
                  : "Nicht verbunden"}
            </span>
          )}
        </div>
        {remove ? (
          <>
            {info?.team && (
              <p>
                Verbunden mit dem Team <strong>{info.team}</strong>.
              </p>
            )}
            <p>
              Wenn du dein Konto trennst, bleiben Boards, Karten und Zuordnungen
              erhalten.
            </p>
          </>
        ) : info ? (
          <>
            <p>
              Setze Maßnahmen als Projekte oder Boards in ProDo um und verfolge
              den Fortschritt direkt in ImpactO.
            </p>
            <div className="settingsInstructions">
              <strong>So erhältst du den Code</strong>
              <p>
                Öffne in ProDo <b>Einstellungen → ImpactO verbinden</b> und
                wähle <b>Code erstellen</b>. Der Code gilt 10 Minuten.
              </p>
            </div>
            <label>
              Verbindungscode
              <input
                autoComplete="off"
                type="password"
                placeholder="Einmalcode aus ProDo einfügen"
                maxLength={32}
                disabled={busy}
                value={code}
                onChange={(e) => type(e.target.value.trim())}
              />
            </label>
          </>
        ) : (
          !error && <p role="status">Verbindung wird geprüft …</p>
        )}
        {error && <p role="alert">{error}</p>}
      </div>
      {info && (
        <div className="settingsActions">
          <button
            className={remove ? "btn" : "btn primary"}
            type="button"
            disabled={busy || (!remove && code.length !== 32)}
            onClick={save}
          >
            {busy
              ? "Bitte warten …"
              : remove
                ? "Konto trennen"
                : "Konto verbinden"}
          </button>
        </div>
      )}
    </>
  );
}
type Totals = Record<string, { total: number; done: number }>;
export function useProdoOverview(enabled: boolean) {
  const [totals, set] = useState<Totals>({});
  useEffect(() => {
    if (!enabled) {
      set({});
      return;
    }
    let seq = 0;
    async function refresh() {
      if (document.hidden) return;
      const n = ++seq;
      const data = await api<{ totals: Totals }>("prodo/overview").catch(
        () => undefined,
      );
      if (seq === n) set(data?.totals ?? {});
    }
    void refresh();
    const timer = setInterval(refresh, 30000);
    window.addEventListener("prodo-change", refresh);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      seq++;
      clearInterval(timer);
      window.removeEventListener("prodo-change", refresh);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [enabled]);
  return totals;
}
export function ProdoPanel({ item }: { item: Entry }) {
  const { editable, notify, state } = useApp();
  const [info, set] = useState<Result>(),
    [options, choose] = useState<Options>();
  const [busy, wait] = useState(false),
    [error, fail] = useState("");
  const [mode, pick] = useState("project"),
    [target, select] = useState(""),
    [owner, assign] = useState("");
  const [description, describe] = useState(false),
    [goal, include] = useState(false);
  const path = "prodo/" + item.id;
  const ask = useConfirmation();
  const link = info?.link,
    progress = info?.progress;
  const canEdit = editable(item) && !item.archived;
  const label =
    state.items.find((i) => item.links.includes(i.id) && i.kind === "goal") ||
    state.items.find(
      (i) =>
        item.links.includes(i.id) && ["objective", "impact"].includes(i.kind),
    );
  useEffect(() => {
    let active = true,
      seq = 0;
    async function load() {
      if (document.hidden) return;
      const n = ++seq;
      try {
        const r = await api<Result>(path);
        if (active && seq === n) {
          set(r);
          if (!r.connected || r.restricted || r.link) choose(undefined);
          fail("");
        }
      } catch (e) {
        if (active && seq === n) {
          set(undefined);
          choose(undefined);
          fail(message(e));
        }
      }
    }
    void load();
    const timer = setInterval(load, 30000);
    document.addEventListener("visibilitychange", load);
    window.addEventListener("focus", load);
    window.addEventListener("prodo-change", load);
    return () => {
      active = false;
      clearInterval(timer);
      window.removeEventListener("focus", load);
      window.removeEventListener("prodo-change", load);
      document.removeEventListener("visibilitychange", load);
    };
  }, [path, item.version]);
  async function mutate(action: string) {
    if (
      action === "unlink" &&
      !(await ask({
        title: "Verknüpfung lösen?",
        description:
          "Das Board und alle Karten bleiben in ProDo erhalten. Die Maßnahmenangaben werden dort entfernt.",
        action: "Lösen",
      }))
    )
      return;
    fail("");
    wait(true);
    try {
      if (action === "options") {
        const o = await api<Options>(path + "/options");
        if (!o.connected || o.restricted) {
          set(o);
          return;
        }
        choose(o);
        pick(o.createProject ? "project" : "board");
        select("");
        assign("");
        describe(false);
        include(false);
      } else {
        const data = await api<Result>(path, {
          action,
          target: link?.id || target || undefined,
          version: item.version,
          description:
            action === "refresh" ? !!link?.details.description : description,
          goal: action === "refresh" ? !!link?.details.goal : goal,
          owner:
            action === "refresh" ? link?.details.owner || null : owner || null,
        });
        choose(undefined);
        if (!data.connected) {
          set(data);
          return;
        }
        window.dispatchEvent(new Event("prodo-change"));
        notify(
          action === "unlink"
            ? "Verknüpfung gelöst"
            : action === "refresh"
              ? "Angaben aktualisiert"
              : "Board verknüpft",
        );
      }
    } catch (e) {
      fail(message(e));
    } finally {
      wait(false);
    }
  }
  if (!info?.connected || info.restricted || (!link && !canEdit)) return null;
  const projects = Array.from(
    new Map(options?.boards.map((b) => [b.project, b])).values(),
  );
  const changed =
    link &&
    (link.details.title !== item.title ||
      link.details.period !== item.period ||
      (link.details.due || "") !== (item.data.due || "") ||
      (!!link.details.description &&
        link.details.description !== item.data.description) ||
      (!!link.details.goal && link.details.goal !== label?.title));
  return (
    <section className="pdStack pdPanel" aria-label="Umsetzung in ProDo">
      {link ? (
        <>
          <div className="pdLine">
            <h2>
              <Link2 /> Umsetzung in ProDo
            </h2>
            {!link.archived && (
              <a
                href={info.origin + "/#board=" + link.id}
                target="_blank"
                rel="noreferrer"
              >
                Board öffnen <ArrowUpRight size={15} />
              </a>
            )}
          </div>
          <small>
            {info.team} · {link.project}
            {link.name !== link.project && " / " + link.name}
            {link.archived && " · Archiviert"}
          </small>
          {progress && (
            <>
              <strong>
                {progress.done} von {progress.total} Karten erledigt
              </strong>
              <progress
                aria-label="Erledigte Karten"
                value={progress.done}
                max={progress.total || 1}
              />
              <div className="pdLine">
                <span>
                  {progress.active} in Arbeit · {progress.blocked} blockiert
                </span>
                {progress.next && (
                  <span>
                    Nächste Frist ·{" "}
                    {new Date(progress.next + "T12:00:00").toLocaleDateString(
                      "de-DE",
                    )}
                  </span>
                )}
              </div>
            </>
          )}
          {canEdit && (
            <div className="pdLine">
              {changed && !link.archived && (
                <button
                  className="btn"
                  disabled={busy}
                  onClick={() => mutate("refresh")}
                >
                  <RefreshCw />
                  Angaben aktualisieren
                </button>
              )}
              <button
                className="link"
                disabled={busy}
                onClick={() => mutate("unlink")}
              >
                <Unlink size={14} />
                Verknüpfung lösen
              </button>
            </div>
          )}
        </>
      ) : options ? (
        <>
          <h2>In ProDo umsetzen</h2>
          <label>
            Team · {info.team}
            <select
              value={mode}
              onChange={(e) => {
                pick(e.target.value);
                select("");
              }}
            >
              {options.createProject && (
                <option value="project">Neues Projekt erstellen</option>
              )}
              <option value="board">Neues Board in einem Projekt</option>
              <option value="existing">Bestehendes Board verknüpfen</option>
            </select>
          </label>
          {mode !== "project" && (
            <label>
              {mode === "board" ? "Projekt" : "Board"}
              <select value={target} onChange={(e) => select(e.target.value)}>
                <option value="">Bitte auswählen …</option>
                {mode === "board"
                  ? projects.map((b) => (
                      <option key={b.project} value={b.project}>
                        {b.group}
                      </option>
                    ))
                  : options.boards
                      .filter((b) => b.free)
                      .map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.group} / {b.name}
                        </option>
                      ))}
              </select>
            </label>
          )}
          <label>
            Zuständig in ProDo
            <select value={owner} onChange={(e) => assign(e.target.value)}>
              <option value="">Noch offen</option>
              {options.people.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <small>
            ProDo erhält Titel, Zeitraum und Frist. Die Angaben sind dort für
            verbundene Personen mit Boardzugriff sichtbar.
          </small>
          {item.data.description && (
            <label className="tick">
              <input
                type="checkbox"
                checked={description}
                onChange={(e) => describe(e.target.checked)}
              />
              Beschreibung übernehmen
            </label>
          )}
          {label && (
            <label className="tick">
              <input
                type="checkbox"
                checked={goal}
                onChange={(e) => include(e.target.checked)}
              />
              Ziel übernehmen · {label.title}
            </label>
          )}
          <div className="pdLine">
            <button
              className="btn"
              onClick={() => choose(undefined)}
              disabled={busy}
            >
              Abbrechen
            </button>
            <button
              className="btn primary"
              onClick={() => mutate(mode)}
              disabled={busy || (mode !== "project" && !target)}
            >
              {mode === "project"
                ? "Projekt erstellen"
                : mode === "board"
                  ? "Board erstellen"
                  : "Verknüpfen"}
            </button>
          </div>
        </>
      ) : (
        <button
          className="btn"
          onClick={() => mutate("options")}
          disabled={busy}
        >
          <Link2 />
          In ProDo umsetzen
        </button>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
