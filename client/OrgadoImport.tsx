import { useState } from "react";
import { Network } from "lucide-react";
import { orgado, plan } from "../shared/orgado";
import { api, useApp } from "./lib";

export function OrgadoImport() {
  const { state, refresh, close, notify } = useApp();
  const [variants, set] = useState<ReturnType<typeof orgado.parse>["variants"]>(
    [],
  );
  const [index, select] = useState(0),
    [parent, setParent] = useState(state.units.find((u) => !u.parent)!.id);
  const [error, fail] = useState(""),
    [busy, wait] = useState(false);
  const units = variants[index]?.units;
  async function read(file?: File) {
    set([]);
    select(0);
    fail("");
    if (!file) return;
    wait(true);
    try {
      if (file.size > 10_000_000) throw Error();
      const project = orgado.parse(JSON.parse(await file.text()));
      set(project.variants);
      select(
        Math.max(
          0,
          project.variants.findIndex((v) => v.id === "ist"),
        ),
      );
    } catch {
      fail("Bitte ein OrgadO-1-Projekt als JSON bis 10 MB auswählen.");
    } finally {
      wait(false);
    }
  }
  let changes: ReturnType<typeof plan> = [];
  let conflict = "";
  if (units)
    try {
      changes = plan(state.units, { units, parent });
    } catch (e) {
      conflict = (e as Error).message;
    }
  async function apply() {
    wait(true);
    fail("");
    try {
      const result = await api("integrations/orgado", {
        units,
        parent,
        count: changes.length,
      });
      await refresh();
      close();
      notify(result.count + " Einheiten ergänzt");
    } catch (e) {
      fail((e as Error).message);
      wait(false);
    }
  }
  return (
    <>
      <h2>
        <Network />
        Organigramm aus OrgadO
      </h2>
      <p>
        Wähle die Projektdatei und einen Stand aus. Nur Namen und Struktur des
        gewählten Stands werden übertragen. Personen, Aufgaben und Chats bleiben
        in der Datei.
      </p>
      <label>
        OrgadO-Projekt
        <input
          type="file"
          accept=".json"
          disabled={busy}
          onChange={(e) => read(e.target.files?.[0])}
        />
      </label>
      {units && (
        <>
          <label>
            Planungsstand
            <select
              disabled={busy}
              value={index}
              onChange={(e) => select(+e.target.value)}
            >
              {variants.map((v, i) => (
                <option key={i} value={i}>
                  {v.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            „{units.find((u) => u.id === "root")?.name}“ entspricht
            <select
              disabled={busy}
              value={parent}
              onChange={(e) => setParent(e.target.value)}
            >
              {state.units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </label>
          <p className="notice">
            Gleichnamige Einheiten unter derselben Leitung werden
            weiterverwendet. Bestehende Einheiten bleiben an ihrem Platz. Die
            Rechte der übergeordneten Einheit gelten auch für neue Zweige.
          </p>
          {!conflict && (
            <>
              <h2>
                {changes.length} neu · {units.length - changes.length}{" "}
                zugeordnet
              </h2>
              <div className="choices">
                {changes.map((c) => (
                  <p key={c.key}>
                    {c.under} → <strong>{c.name}</strong>
                  </p>
                ))}
              </div>
              <button
                className="btn primary"
                disabled={!changes.length || busy}
                onClick={apply}
              >
                Struktur ergänzen
              </button>
            </>
          )}
        </>
      )}
      {(error || conflict) && <p role="alert">{error || conflict}</p>}
    </>
  );
}
