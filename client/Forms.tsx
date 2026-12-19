import { useState } from "react";
import {
  kinds,
  parents,
  states,
  categories,
  roles,
  type Kind,
  type Entry,
  type Role,
  type Membership,
} from "../shared/domain";
import { useApp, cycles, year, type Panel, labelPeriod } from "./lib";
export function Options({ values }: { values: readonly string[] }) {
  return (
    <>
      {values.map((v) => (
        <option key={v}>{v}</option>
      ))}
    </>
  );
}
export function Edit({
  item,
  kind,
  check,
  parent,
}: {
  parent?: string;
  item?: Entry;
  kind: Kind;
  check: boolean;
}) {
  const { state, active, filters } = useApp();
  const d = item?.data;
  const linkedUnit = active.find((r) => r.id === parent)?.unit;
  const [qual, set] = useState(!!d?.qualitative);
  const numeric = kind === "kr" || kind === "kpi";
  const units = state.units.filter(
    (u) =>
      state.access[u.id] !== "reader" &&
      (!["pillar", "goal", "decision"].includes(kind) ||
        state.access[u.id] !== "editor"),
  );
  const periods = [
    ...new Set([
      item?.period || filters.period,
      ...[year, year + 1, year - 1, year + 2].flatMap(cycles),
    ]),
  ];
  const metrics = (
    <>
      {!qual && numeric && (
        <label>
          Aktueller Wert
          <input
            name="value"
            readOnly={!!item?.stato}
            type="number"
            step="any"
            defaultValue={d?.value ?? ""}
            required={check}
          />
        </label>
      )}
      <label>
        Status
        <select name="status" defaultValue={item?.status || "Offen"}>
          <Options values={states} />
        </select>
      </label>
      {kind !== "kpi" && (
        <label>
          Konfidenz in %
          <input
            type="number"
            name="confidence"
            min="0"
            max="100"
            defaultValue={d?.confidence ?? ""}
          />
        </label>
      )}
    </>
  );
  if (check)
    return (
      <>
        <h2>{item?.title}</h2>
        <p>
          {numeric && !qual
            ? "Messwert und Einschätzung werden im Verlauf gespeichert."
            : "Dokumentiere die Entwicklung in eigenen Worten."}
        </p>
        {metrics}
        <label>
          Fachliche Einschätzung
          <textarea name="note" required={qual || !numeric} />
        </label>
      </>
    );
  return (
    <>
      {item?.stato && (
        <p>
          Die Messung ist mit StatO verknüpft. Aktualisiere sie unter
          „Kennzahlen → Aus StatO“.
        </p>
      )}
      <label>
        Titel
        <input
          name="title"
          defaultValue={item?.title}
          required
          maxLength={200}
        />
      </label>
      <label>
        Beschreibung
        <textarea name="description" defaultValue={d?.description} />
      </label>
      <label>
        Organisationseinheit
        <select
          name="unit"
          disabled={!!item?.stato}
          defaultValue={
            item?.unit ||
            (units.some((u) => u.id === linkedUnit) ? linkedUnit : undefined) ||
            filters.unit ||
            units.find((u) => !u.parent)?.id
          }
        >
          {units.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name}
            </option>
          ))}
        </select>
      </label>
      <div className="pair">
        <label>
          Verantwortlich
          <select name="owner" defaultValue={item?.owner || state.me}>
            {state.people
              .filter((p) => p.active)
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
          </select>
        </label>
        <label>
          Zeitraum
          <select
            name="period"
            disabled={!!item?.stato}
            defaultValue={item?.period || filters.period}
          >
            {periods.map((p) => (
              <option value={p} key={p}>
                {labelPeriod(p)}
              </option>
            ))}
          </select>
        </label>
      </div>
      {kind === "objective" && (
        <label>
          Priorität
          <select name="priority" defaultValue={d?.priority || "Normal"}>
            <Options values={["Hoch", "Normal", "Niedrig"]} />
          </select>
        </label>
      )}
      {parents[kind].map((k, index) => {
        const choices = active.filter((i) => i.kind === k);
        const required =
          index === 0 && ["kr", "objective", "goal"].includes(kind);
        return (
          <details
            key={k}
            open={
              required ||
              choices.some((c) => c.id === parent || item?.links.includes(c.id))
            }
          >
            <summary>
              {kinds[k]} zuordnen {required ? "*" : "(optional)"}
            </summary>
            <div className="choices">
              {choices.map((i) => (
                <label key={i.id} className="tick">
                  <input
                    name="links"
                    type="checkbox"
                    value={i.id}
                    defaultChecked={
                      item?.links.includes(i.id) ||
                      (!item && (parent || filters.pillar) === i.id)
                    }
                  />
                  {i.title}
                </label>
              ))}
              {!choices.length && <p>Noch kein Eintrag vorhanden.</p>}
            </div>
          </details>
        );
      })}
      {kind === "kpi" && (
        <>
          <label>
            Kategorie
            <select name="category" defaultValue={d?.category}>
              <Options values={categories} />
            </select>
          </label>
          <label>
            Wirkungsebene
            <select
              name="level"
              disabled={!!item?.stato}
              defaultValue={d?.level}
            >
              <option value="">Ohne Zuordnung</option>
              <Options values={["Input", "Output", "Outcome", "Impact"]} />
            </select>
          </label>
          <label className="tick">
            <input
              type="checkbox"
              name="qualitative"
              disabled={!!item?.stato}
              checked={qual}
              onChange={(e) => set(e.target.checked)}
            />
            Qualitativ erfassen
          </label>
          <label className="tick">
            <input type="checkbox" name="proxy" defaultChecked={d?.proxy} />
            Indirekter Proxy-Indikator
          </label>
        </>
      )}
      {numeric && !qual && (
        <>
          <div className="pair">
            <label>
              Baseline
              <input
                name="baseline"
                type="number"
                step="any"
                required
                defaultValue={d?.baseline ?? 0}
              />
            </label>
            <label>
              Zielwert
              <input
                name="target"
                type="number"
                step="any"
                required={kind === "kr"}
                defaultValue={d?.target ?? ""}
              />
            </label>
          </div>
          <label>
            Einheit
            <input
              name="measure"
              readOnly={!!item?.stato}
              defaultValue={d?.measure}
              placeholder="z. B. Einrichtungen"
            />
          </label>
        </>
      )}
      {metrics}
      {numeric && (
        <details>
          <summary>Messung & Datenqualität</summary>
          <label>
            Messmethode
            <input name="method" defaultValue={d?.method} />
          </label>
          <label>
            Datenquelle
            <input
              name="source"
              readOnly={!!item?.stato}
              defaultValue={d?.source}
            />
          </label>
          <label>
            Rhythmus
            <input
              name="rhythm"
              defaultValue={d?.rhythm}
              placeholder="Monatlich"
            />
          </label>
          <label>
            Datenqualität
            <input name="quality" defaultValue={d?.quality} />
          </label>
          <label>
            Aussagegrenzen
            <textarea name="limits" defaultValue={d?.limits} />
          </label>
        </details>
      )}
      <label>
        Fachliche Einschätzung
        <textarea name="interpretation" defaultValue={d?.interpretation} />
      </label>
    </>
  );
}
export function AdminForm({ panel }: { panel: Panel }) {
  const { state } = useApp();
  const { mode, id } = panel;
  const unit = state.units.find((u) => u.id === id);
  const person = state.people.find((p) => p.id === id);
  const root = state.units.find((u) => !u.parent)!;
  const [members, set] = useState<Partial<Membership>[]>(
    person
      ? state.memberships.filter((m) => m.person === id)
      : [{ unit: root?.id, role: "reader" }],
  );
  if (mode === "vision")
    return (
      <>
        <label>
          Unsere Vision
          <textarea
            required
            maxLength={400}
            rows={5}
            name="vision"
            defaultValue={state.tenant.vision ?? ""}
          />
        </label>
        <p>
          Das gemeinsame Zukunftsbild steht über den Handlungsfeldern und gilt
          für den gesamten Mandanten.
        </p>
      </>
    );
  if (mode === "password")
    return (
      <>
        <label>
          Aktuelles Passwort
          <input
            type="password"
            autoComplete="current-password"
            name="current"
            required
          />
        </label>
        <label>
          Neues Passwort
          <input
            type="password"
            autoComplete="new-password"
            name="next"
            required
            minLength={14}
          />
        </label>
        <small>Mindestens 14 Zeichen</small>
      </>
    );
  return (
    <>
      <label>
        Name
        <input name="name" defaultValue={unit?.name || person?.name} required />
      </label>
      {mode === "unit" ? (
        <>
          {unit?.parent !== null && (
            <label>
              Übergeordnete Einheit
              <select
                name="parent"
                defaultValue={unit?.parent || panel.parent || root.id}
              >
                {state.units
                  .filter((u) => u.id !== id)
                  .map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
              </select>
            </label>
          )}
          {unit?.parent && (
            <label className="tick">
              <input type="checkbox" name="remove" />
              Leere Einheit löschen
            </label>
          )}
        </>
      ) : (
        <>
          {mode === "tenant" && (
            <>
              <label>
                Mandantenkürzel
                <input
                  name="slug"
                  required
                  pattern="[a-z0-9][a-z0-9\-]{2,40}"
                  placeholder="z. B. jugend-nord"
                />
              </label>
              <label>
                Name der Administration
                <input name="admin" required />
              </label>
            </>
          )}
          <label>
            E-Mail
            <input
              type="email"
              name="email"
              defaultValue={person?.email}
              required
            />
          </label>
          <label>
            {person ? "Passwort ersetzen (optional)" : "Startpasswort"}
            <input
              type="password"
              name="password"
              autoComplete="new-password"
              minLength={14}
              required={!person}
              placeholder="Mindestens 14 Zeichen"
            />
          </label>
          {mode === "person" && (
            <>
              <label className="tick">
                <input
                  type="checkbox"
                  name="active"
                  defaultChecked={person?.active ?? true}
                />
                Konto aktiv
              </label>
              <h2>Mitgliedschaften</h2>
              <p>
                Rollen gelten auch für Untereinheiten. Die Administration gilt
                für den gesamten Mandanten.
              </p>
              {members.map((m, i) => (
                <div className="pair" key={i}>
                  <label>
                    Einheit
                    <select name="assigned" defaultValue={m.unit}>
                      {state.units.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Rolle
                    <select name="role" defaultValue={m.role}>
                      {Object.keys(roles).map((r) => (
                        <option key={r} value={r}>
                          {roles[r as Role]}
                        </option>
                      ))}
                      <option value="">Entfernen</option>
                    </select>
                  </label>
                </div>
              ))}
              <button
                type="button"
                className="btn"
                onClick={() => set([...members, { role: "reader" }])}
              >
                Einheit hinzufügen
              </button>
            </>
          )}
        </>
      )}
    </>
  );
}
export function payload(
  panel: Panel,
  row: Entry | undefined,
  form: FormData,
): [string, unknown] {
  const { id, mode, kind } = panel;
  const f = Object.fromEntries(form) as Record<string, string>;
  const num = (key: string) => (f[key]?.trim() ? Number(f[key]) : null);
  if (mode === "check")
    return [
      "items/" + id + "/check",
      {
        ...f,
        value: num("value"),
        confidence: num("confidence"),
        version: row?.version,
      },
    ];
  if (mode === "new" || mode === "edit") {
    if (row?.stato) {
      f.unit = row.unit;
      f.period = row.period;
      f.level = "Output";
    }
    const { title, owner, unit, period, status, ...data } = f;
    return [
      id ? "items/" + id + "/edit" : "items",
      {
        title,
        owner,
        unit,
        period,
        status,
        kind: row?.kind || kind,
        version: row?.version,
        links: form.getAll("links"),
        data: {
          ...data,
          baseline: num("baseline") ?? undefined,
          target: num("target"),
          value: num("value"),
          confidence: num("confidence"),
          qualitative: !!f.qualitative,
          proxy: !!f.proxy,
        },
      },
    ];
  }
  if (mode === "person") {
    const roles = form.getAll("role");
    return [
      "admin/person",
      {
        id,
        ...f,
        password: f.password || undefined,
        active: !!f.active,
        memberships: form
          .getAll("assigned")
          .map((unit, i) => ({ unit, role: roles[i] }))
          .filter((m) => m.role),
      },
    ];
  }
  if (mode === "unit")
    return [
      "admin/unit",
      { ...f, id, remove: !!f.remove, parent: f.parent || null },
    ];
  return [mode === "password" ? "password" : "admin/tenant", f];
}
