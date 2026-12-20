import { ImagePicker, Description } from "./Media";
import { LevelOptions } from "./ImpactChain";
import { Assignments, readAssignments } from "./Assignments";
import { CheckSummary } from "./CheckSummary";
import { useState } from "react";
import {
  kinds,
  below,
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
import { unitTypes, scopes, colors } from "../shared/orgado";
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
  const [value, setValue] = useState(d?.value ?? null);
  const linked = active.find((r) => r.id === parent);
  const linkedUnit = linked?.unit;
  const period =
    item?.period ??
    (linked?.period.startsWith(filters.period)
      ? linked.period
      : filters.period);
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
      period,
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
            onChange={
              check
                ? (e) =>
                    setValue(e.target.value ? e.target.valueAsNumber : null)
                : undefined
            }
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
      {["objective", "kr"].includes(kind) && (
        <details>
          <summary>Zuversicht einschätzen (optional)</summary>
          <label>
            Wie sicher bist du, dass ihr das Ziel erreicht? (in %)
            <input
              type="number"
              name="confidence"
              min="0"
              max="100"
              defaultValue={d?.confidence ?? ""}
            />
          </label>
        </details>
      )}
    </>
  );
  if (check)
    return (
      <>
        <CheckSummary item={item!} value={value} />
        <div className="checkFields">{metrics}</div>
        <Assignments item={item} units={units} />
        <label>
          Fachliche Einschätzung
          <textarea
            name="note"
            placeholder={
              qual || !numeric
                ? "Was hat sich verändert?"
                : "Was erklärt den Messwert? (optional)"
            }
            required={qual || !numeric}
          />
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
      {kind === "pillar" || kind === "goal" ? (
        <>
          <ImagePicker item={item} />
          <Description initial={d?.description} />
        </>
      ) : (
        <label>
          Beschreibung
          <textarea name="description" defaultValue={d?.description} />
        </label>
      )}
      <Assignments item={item} units={units} linkedUnit={linkedUnit} />
      <div className="pair">
        <label>
          Frist bis
          <input type="date" name="due" defaultValue={d?.due ?? ""} />
        </label>
        <label>
          Berichtszeitraum
          <select name="period" disabled={!!item?.stato} defaultValue={period}>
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
      {numeric && (
        <label>
          Wirkungsebene
          <select name="level" disabled={!!item?.stato} defaultValue={d?.level}>
            <option value="">Ohne Zuordnung</option>
            <LevelOptions />
          </select>
        </label>
      )}
      {kind === "kpi" && (
        <label className="tick">
          <input
            type="checkbox"
            name="qualitative"
            disabled={!!item?.stato}
            checked={qual}
            onChange={(e) => set(e.target.checked)}
          />
          Entwicklung in Worten statt als Zahl erfassen
        </label>
      )}
      {numeric && !qual && (
        <>
          <div className="pair">
            <label>
              Ausgangswert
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
          <summary>Messung & Datenqualität (optional)</summary>
          {kind === "kpi" && (
            <>
              <label>
                Kategorie
                <select name="category" defaultValue={d?.category}>
                  <Options values={categories} />
                </select>
              </label>
              <label className="tick">
                <input type="checkbox" name="proxy" defaultChecked={d?.proxy} />
                Misst die Veränderung nur indirekt
              </label>
            </>
          )}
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
  const [parent, move] = useState(panel.parent || unit?.parent || root?.id);
  const blocked = unit ? below(state.units, unit.id) : new Set();
  const defaultType =
    unit?.parent === null
      ? "Abteilung"
      : (unit?.parent ?? parent) === root?.id
        ? "Sachgebiet"
        : "Sonstige Einheit";
  const [type, setType] = useState<string>(unit?.display?.type || defaultType);
  const [members, set] = useState<Partial<Membership>[]>(
    person
      ? state.memberships.filter((m) => m.person === id)
      : [{ unit: root?.id, role: "reader" }],
  );
  if (mode === "avatar")
    return (
      <ImagePicker
        portrait
        avatar={state.people.find((p) => p.id === state.me)?.avatar}
      />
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
        <p>Die Vision gilt für alle Handlungsfelder eurer Organisation.</p>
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
      {mode === "person" && <ImagePicker portrait avatar={person?.avatar} />}
      {mode === "unit" ? (
        <>
          {unit?.parent !== null && (
            <label>
              Übergeordnete Einheit
              <select
                name="parent"
                value={parent}
                onChange={(e) => move(e.target.value)}
              >
                {state.units
                  .filter((u) => !blocked.has(u.id))
                  .map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
              </select>
            </label>
          )}
          {unit?.parent && unit.parent !== parent && (
            <p className="notice">
              Der gesamte Zweig wird beim Speichern verschoben. Dadurch ändern
              sich möglicherweise die geerbten Zugriffsrechte.
            </p>
          )}
          <input
            type="hidden"
            name="order"
            value={unit?.display?.order ?? ""}
          />
          <div className="unitFields">
            <label>
              Einheitstyp
              <select
                name="unitType"
                value={type}
                onChange={(e) => setType(e.target.value)}
              >
                {unitTypes.map((t) => (
                  <option key={t} value={t}>
                    {t === "Team" ? "Organisationseinheit" : t}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Kürzel
              <input
                name="code"
                maxLength={110}
                defaultValue={unit?.display?.code}
                placeholder={
                  type === "Sachgebiet"
                    ? "z. B. SG 01"
                    : type === "Team"
                      ? "Organisationseinheit"
                      : type
                }
              />
            </label>
            <label>
              Zuordnung
              <select name="scope" defaultValue={unit?.display?.scope}>
                <Options values={scopes} />
              </select>
            </label>
            <label>
              Eigene Vollzeitkräfte (VK)
              <input
                type="number"
                step="0.0001"
                min="0"
                max="999999.9999"
                name="vk"
                defaultValue={unit?.display?.vk}
              />
            </label>
          </div>
          {type === "Stabsstelle" && parent === root.id && (
            <label>
              Position unter der Abteilungsleitung
              <select
                name="staffLayout"
                defaultValue={unit?.display?.staffLayout || "side"}
              >
                <option value="side">
                  Seitlich links am Verbindungsstrang
                </option>
                <option value="line">In der Reihe der Sachgebiete</option>
              </select>
            </label>
          )}
          <fieldset className="unitColors">
            <legend>Kartenfarbe</legend>
            {["", ...Object.keys(colors)].map((c) => (
              <label key={c} title={c || "Automatisch"}>
                <input
                  name="color"
                  type="radio"
                  value={c}
                  aria-label={c || "Automatisch"}
                  defaultChecked={(unit?.display?.color || "") === c}
                />
                <span
                  style={{ backgroundColor: colors[c as keyof typeof colors] }}
                >
                  {!c && "Auto"}
                </span>
              </label>
            ))}
          </fieldset>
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
                Name der Person mit Adminrechten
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
                Rollen gelten auch für Untereinheiten. Adminrechte gelten für
                die gesamte Organisation.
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
  if (mode === "avatar") return ["avatar", { avatar: f.avatar || null }];
  if (mode === "check")
    return [
      "items/" + id + "/check",
      {
        assignments: readAssignments(form),
        note: f.note,
        status: f.status,
        value: num("value"),
        confidence: num("confidence"),
        version: row?.version,
      },
    ];
  if (mode === "new" || mode === "edit") {
    if (row?.stato) {
      f.period = row.period;
      f.level = "Output";
    }
    const { title, owner, unit, period, status, ...data } = f;
    return [
      id ? "items/" + id + "/edit" : "items",
      {
        title,
        ...readAssignments(form),
        period,
        status,
        kind: row?.kind || kind,
        version: row?.version,
        links: form.getAll("links"),
        data: {
          ...data,
          cover: f.cover === "" ? null : f.cover,
          due: f.due || undefined,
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
        avatar: f.avatar || null,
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
      {
        name: f.name,
        id,
        remove: !!f.remove,
        parent: f.parent || null,
        display: {
          type: f.unitType,
          order: f.order ? Number(f.order) : undefined,
          staffLayout: f.staffLayout,
          code: f.code,
          scope: f.scope,
          color: f.color || undefined,
          vk: f.vk ? Number(f.vk) : undefined,
        },
      },
    ];
  return [mode === "password" ? "password" : "admin/tenant", f];
}
