import { useRef, useState } from "react";
import { Check, GitFork, Plus, X } from "lucide-react";
import {
  kinds,
  parents,
  requiredParent,
  type Entry,
  type Kind,
} from "../shared/domain";
import { EntryIcon, labelPeriod, useApp } from "./lib";

function GoalPaths({
  allowed,
  selected,
  toggle,
}: {
  allowed: Kind[];
  selected: string[];
  toggle: (id: string) => void;
}) {
  const { active } = useApp();
  const pillars = active.filter((i) => i.kind === "pillar");
  const goals = active.filter((i) => i.kind === "goal");
  const children = active.filter(
    (i) => ["impact", "objective"].includes(i.kind) && allowed.includes(i.kind),
  );
  function node(i: Entry) {
    const picked = selected.includes(i.id);
    const text = (
      <>
        <EntryIcon item={i} />
        <span>
          <small>
            {kinds[i.kind]} · {labelPeriod(i.period)}
          </small>
          {i.title}
        </span>
      </>
    );
    return allowed.includes(i.kind) ? (
      <button
        key={i.id}
        type="button"
        aria-pressed={picked}
        onClick={() => toggle(i.id)}
      >
        {text}
        {picked ? <Check /> : <Plus />}
      </button>
    ) : (
      <div className="pathNode">{text}</div>
    );
  }
  function branch(goal: Entry) {
    const rows = children.filter((i) => i.links.includes(goal.id));
    return (
      <div key={goal.id}>
        {node(goal)}
        {rows.length > 0 && <div className="pathBranch">{rows.map(node)}</div>}
      </div>
    );
  }
  const detached = goals.filter(
    (g) => !pillars.some((p) => g.links.includes(p.id)),
  );
  return (
    <div className="goalPaths">
      {pillars.map((p) => {
        const rows = goals.filter((g) => g.links.includes(p.id));
        return (
          rows.length > 0 && (
            <details key={p.id}>
              <summary>{p.title}</summary>
              <div className="pathBranch">{rows.map(branch)}</div>
            </details>
          )
        );
      })}
      {detached.map(branch)}
      {!goals.length && <small>Keine strategischen Ziele sichtbar.</small>}
      <small>
        Weitere Einträge findest du über das Plus beim jeweiligen Zieltyp.
      </small>
    </div>
  );
}

export function LinkPicker({
  kind,
  item,
  parent,
  period,
}: {
  kind: Kind;
  item?: Entry;
  parent?: string;
  period: string;
}) {
  const { active, state, filters, locations } = useApp();
  const allowed = parents[kind];
  const [selected, set] = useState(() => {
    if (item) return item.links;
    const source = active.find(
      (i) => i.id === (parent || filters.pillar) && allowed.includes(i.kind),
    );
    if (!source) return [];
    if (kind === "objective" && source.kind === "impact") {
      const goals = active.filter(
        (i) => i.kind === "goal" && source.links.includes(i.id),
      );
      if (goals.length === 1) return [source.id, goals[0].id];
    }
    return [source.id];
  });
  const [adding, add] = useState<Kind>();
  const [tree, show] = useState(false);
  const [query, search] = useState("");
  const [limit, more] = useState(3);
  const root = useRef<HTMLDivElement>(null);
  if (!allowed.length) return null;
  const chosen = state.items.filter((i) => selected.includes(i.id));
  const suggestions = new Set(chosen.flatMap((i) => i.links));
  function start(k?: Kind) {
    add(k);
    search("");
    more(3);
    show(false);
  }
  function toggle(id: string) {
    const form = root.current?.closest("form");
    if (form) form.dataset.changed = "true";
    set(
      selected.includes(id)
        ? selected.filter((s) => s !== id)
        : [...selected, id],
    );
    if (adding) start();
  }
  function results(k: Kind) {
    const byId = new Map(active.map((i) => [i.id, i]));
    function context(i: Entry) {
      const ids = new Set(i.links);
      for (const id of ids) byId.get(id)?.links.forEach((x) => ids.add(x));
      const names = Array.from(ids, (id) => byId.get(id)?.title).filter(
        Boolean,
      );
      return [labelPeriod(i.period), ...names.reverse(), locations(i)].join(
        " · ",
      );
    }
    function rank(i: Entry) {
      return (
        (suggestions.has(i.id) ? 8 : 0) +
        (i.links.some((x) => selected.includes(x)) ? 4 : 0) +
        (i.period === period
          ? 2
          : i.period.slice(0, 4) === period.slice(0, 4)
            ? 1
            : 0)
      );
    }
    const term = query.trim().toLocaleLowerCase("de");
    const rows = active
      .filter((i) => i.kind === k && !selected.includes(i.id))
      .map((i) => ({ i, hint: context(i) }))
      .filter(({ i, hint }) =>
        (i.title + " " + hint).toLocaleLowerCase("de").includes(term),
      )
      .sort(
        (a, b) =>
          rank(b.i) - rank(a.i) || a.i.title.localeCompare(b.i.title, "de"),
      );
    return (
      <div className="linkResults">
        <input
          autoFocus
          type="search"
          value={query}
          aria-label={kinds[k] + " suchen"}
          placeholder="Titel, Handlungsfeld oder Einheit suchen …"
          onChange={(e) => {
            search(e.target.value);
            more(3);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              if (rows.length === 1) toggle(rows[0].i.id);
            }
            if (e.key === "Escape") {
              e.stopPropagation();
              start();
            }
          }}
        />
        {rows.slice(0, limit).map(({ i, hint }) => (
          <button type="button" key={i.id} onClick={() => toggle(i.id)}>
            <EntryIcon item={i} />
            <span>
              {i.title}
              <small>{hint}</small>
            </span>
            <Plus size={16} />
          </button>
        ))}
        {!rows.length && <small>Keine weiteren Treffer.</small>}
        {rows.length > limit && (
          <button
            type="button"
            className="link"
            onClick={() => more(limit + 10)}
          >
            Mehr anzeigen ({rows.length - limit})
          </button>
        )}
      </div>
    );
  }
  return (
    <div className="linkPicker" ref={root}>
      {selected.map((id) => (
        <input type="hidden" name="links" value={id} key={id} />
      ))}
      <div className="linkHead">
        <strong>
          {["project", "objective", "kpi"].includes(kind)
            ? "Zugeordnete Ziele"
            : "Zuordnungen"}
        </strong>
        {allowed.some((k) => k === "goal" || k === "objective") && (
          <button
            className="pathSwitch"
            type="button"
            aria-expanded={tree}
            onClick={() => {
              add(undefined);
              show(!tree);
            }}
          >
            <GitFork size={15} />
            {tree ? "Zielpfade schließen" : "Zielpfade"}
          </button>
        )}
      </div>
      {kind === "impact" && (
        <small>
          Wähle ein strategisches Ziel, damit dieses Wirkungsziel auf der
          Strategiekarte unter „Angestrebte Wirkung“ erscheint.
        </small>
      )}
      {tree && (
        <GoalPaths allowed={allowed} selected={selected} toggle={toggle} />
      )}
      {allowed.map((k) => {
        const linked = chosen.filter((i) => i.kind === k);
        const suggested = active.filter(
          (i) =>
            i.kind === k && suggestions.has(i.id) && !selected.includes(i.id),
        );
        return (
          <div key={k} className="linkGroup">
            <div className="assignLabel">
              <span>
                {kinds[k]}
                {requiredParent[kind] === k ? " *" : ""}
              </span>
              <button
                className="assignAdd"
                type="button"
                aria-expanded={adding === k}
                title={kinds[k] + " hinzufügen"}
                onClick={() => start(adding === k ? undefined : k)}
              >
                {adding === k ? <X size={15} /> : <Plus size={16} />}
              </button>
            </div>
            {linked.map((i) => (
              <div key={i.id} className="pickedLink">
                <EntryIcon item={i} />
                <span>{i.title}</span>
                <button
                  type="button"
                  title={i.title + " entfernen"}
                  onClick={() => toggle(i.id)}
                >
                  <X size={15} />
                </button>
              </div>
            ))}
            {adding === k
              ? results(k)
              : !tree &&
                suggested.length > 0 && (
                  <button
                    type="button"
                    className="linkSuggestion"
                    onClick={() => toggle(suggested[0].id)}
                  >
                    <Plus size={14} />
                    Vorschlag übernehmen · {suggested[0].title}
                  </button>
                )}
          </div>
        );
      })}
    </div>
  );
}
