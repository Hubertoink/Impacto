import { useConfirmation } from "./Confirmation";
import { useEffect, useRef, useState } from "react";
import { Dialog } from "@mui/material";
import {
  ArrowLeft,
  Save,
  GitCompareArrows,
  Network,
  AlertTriangle,
  Check,
} from "lucide-react";
import { api, useApp } from "./lib";
import { liveVariant, type Project, type Review } from "../shared/planning";
type Stored = { revision: number; project: Project };

export function Planning({ close }: { close: () => void }) {
  const ask = useConfirmation();
  const discard = () =>
    ask({
      title: "Planung verlassen?",
      description: "Ungespeicherte Änderungen der Planung gehen verloren.",
      action: "Verwerfen",
      destructive: true,
    });
  const { state, refresh, notify } = useApp();
  const [stored, load] = useState<Stored>();
  const [ready, setReady] = useState(false),
    [busy, wait] = useState(false),
    [dirty, mark] = useState(false);
  const [editing, setEditing] = useState(false);
  const [error, fail] = useState(""),
    [review, show] = useState<Review>();
  const port = useRef<MessagePort | null>(null),
    revision = useRef(0),
    changes = useRef(0),
    requested = useRef(0),
    savedAt = useRef(0);
  useEffect(() => {
    let active = true;
    api<Stored>("org-planning")
      .then((result) => {
        if (active) {
          revision.current = result.revision;
          load(result);
        }
      })
      .catch((e) => {
        if (active) fail(e.message);
      });
    return () => {
      active = false;
      port.current?.close();
      port.current = null;
    };
  }, []);
  useEffect(() => {
    if (!dirty && !editing) return;
    function warn(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = true;
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, editing]);
  useEffect(() => {
    if (!stored || ready) return;
    const timeout = setTimeout(
      () =>
        fail(
          "OrgadO konnte nicht geladen werden. Bitte die Planung erneut öffnen.",
        ),
      12000,
    );
    return () => clearTimeout(timeout);
  }, [stored, ready]);
  useEffect(() => {
    function guard(e: Event) {
      if (review) {
        e.preventDefault();
        if (!busy) show(undefined);
        return;
      }
      if (busy) e.preventDefault();
      else if (dirty || editing) (e as CustomEvent).detail.confirm = discard;
    }
    window.addEventListener("impacto:leave", guard);
    return () => window.removeEventListener("impacto:leave", guard);
  }, [dirty, editing, busy, review, ask]);
  function leave() {
    if (busy) return;
    if (!ready) close();
    else port.current?.postMessage({ type: "leave" });
  }
  function connect(frame: HTMLIFrameElement) {
    if (port.current || !stored || !frame.contentWindow) return;
    const channel = new MessageChannel();
    port.current = channel.port1;
    channel.port1.onmessage = async ({ data }) => {
      if (data.type === "ready") {
        setReady(true);
        return;
      }
      if (data.type === "editing") {
        setEditing(data.active);
        return;
      }
      if (data.type === "change") {
        changes.current++;
        mark(true);
        show(undefined);
        return;
      }
      if (data.type === "leave") {
        if (changes.current === savedAt.current || (await discard())) close();
        return;
      }
      if (data.type === "preview") {
        if (changes.current === savedAt.current) await check();
        return;
      }
      if (data.type === "blocked") {
        wait(false);
        fail(
          "Bitte zuerst den Dialog schließen und offene Aufgaben speichern.",
        );
        return;
      }
      if (data.type !== "snapshot") return;
      try {
        const saved = await api("org-planning", {
          revision: revision.current,
          project: data.project,
        });
        revision.current = saved.revision;
        if (requested.current === changes.current) {
          savedAt.current = requested.current;
          mark(false);
          channel.port1.postMessage({ type: "saved" });
        }
      } catch (e) {
        fail((e as Error).message);
      } finally {
        wait(false);
      }
    };
    frame.contentWindow.postMessage({ project: stored.project }, "*", [
      channel.port2,
    ]);
  }
  async function check() {
    wait(true);
    fail("");
    const start = changes.current;
    try {
      const r = await api<Review>("org-planning/preview", {
        revision: revision.current,
      });
      if (start === changes.current) show(r);
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  async function apply() {
    if (!review || dirty) return;
    wait(true);
    fail("");
    try {
      const result = await api("org-planning/apply", {
        revision: revision.current,
        stamp: review.stamp,
      });
      close();
      notify(result.count + " Organisationskarten übernommen");
      await refresh();
    } catch (e) {
      show(undefined);
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <Dialog fullScreen open onClose={leave} aria-label="Organisationsplanung">
      <div className="planningBar">
        <button className="btn flat" onClick={leave} disabled={busy}>
          <ArrowLeft />
          Organisation
        </button>
        <strong>Planung</strong>
        <span role="status">
          {!ready
            ? "Laden …"
            : busy
              ? "Bitte warten …"
              : dirty
                ? "Ungespeichert"
                : revision.current
                  ? "Gespeichert"
                  : "Kopie der aktiven Struktur"}
        </span>
        <div className="grow" />
        <button
          className="btn"
          disabled={!ready || busy}
          title="Aktiven Aufbau als weitere Variante hinzufügen"
          onClick={() =>
            port.current?.postMessage({
              type: "live",
              variant: {
                ...liveVariant(state.units),
                name: "ImpactO · " + new Date().toLocaleDateString("de-DE"),
              },
            })
          }
        >
          <Network />
          Aktiven Stand kopieren
        </button>
        <button
          className="btn"
          disabled={!ready || busy || dirty || !revision.current}
          title={
            dirty
              ? "Bitte zuerst die Planung speichern"
              : "Änderungen vor der Übernahme prüfen"
          }
          onClick={() => port.current?.postMessage({ type: "preview" })}
        >
          <GitCompareArrows />
          Übernahme prüfen
        </button>
        <button
          className="btn primary"
          disabled={!ready || busy || (!dirty && revision.current > 0)}
          onClick={() => {
            fail("");
            wait(true);
            requested.current = changes.current;
            port.current?.postMessage({ type: "snapshot" });
          }}
        >
          <Save />
          Planung speichern
        </button>
      </div>
      {error && (
        <p className="planError" role="alert">
          {error}
        </p>
      )}
      {stored && (
        <iframe
          className="planFrame"
          title="OrgadO"
          sandbox="allow-scripts allow-forms allow-downloads allow-modals"
          src="/orgado/index.html"
          onLoad={(e) => connect(e.currentTarget)}
        />
      )}
      <p className="planHint">
        Getrennter Entwurf · Personen, Aufgaben und Notizen sind nach dem
        Speichern für Personen mit Adminrechten sichtbar. Die aktive
        Organisation ändert sich erst nach bestätigter Übernahme.
      </p>
      {review && (
        <Dialog
          open
          onClose={() => !busy && show(undefined)}
          aria-label="Übernahme prüfen"
        >
          <div className="planReview">
            <h2>
              <GitCompareArrows />„{review.name}“ übernehmen
            </h2>
            <p>
              {review.changes.length === 0
                ? "Keine Änderungen im aktiven Organigramm."
                : review.changes.length === 1
                  ? "Eine Änderung im aktiven Organigramm."
                  : review.changes.length +
                    " Änderungen im aktiven Organigramm."}{" "}
              {review.unchanged > 0 &&
                "Einheiten außerhalb dieses Plans bleiben erhalten (" +
                  review.unchanged +
                  "). "}
              Personen, Aufgaben, Sperren und Notizen bleiben in der Planung.
            </p>
            <div className="planDiff">
              {review.changes.map((c, i) => (
                <div key={i}>
                  <strong>{c.name}</strong>
                  <b>{c.action}</b>
                  <small>{c.detail}</small>
                </div>
              ))}
            </div>
            {review.changes.some((c) => c.action.includes("Verschieben")) && (
              <p className="notice">
                <AlertTriangle size={16} /> Durch Verschieben ändern sich
                möglicherweise die geerbten Rechte ganzer Zweige.
              </p>
            )}
            <div className="inline">
              <button
                className="btn"
                disabled={busy}
                onClick={() => show(undefined)}
              >
                Zurück zur Planung
              </button>
              {!!review.changes.length && (
                <button className="btn primary" disabled={busy} onClick={apply}>
                  <Check />
                  Aktive Struktur ändern
                </button>
              )}
            </div>
          </div>
        </Dialog>
      )}
    </Dialog>
  );
}
