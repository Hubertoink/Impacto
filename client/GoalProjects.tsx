import { ArrowUpRight, Layers } from "lucide-react";
import { states, type Entry } from "../shared/domain";
import { useApp } from "./lib";

export function GoalProjects({
  goal,
  compact = false,
}: {
  goal: Entry;
  compact?: boolean;
}) {
  const { projectsFor, detail, open } = useApp();
  const projects = projectsFor(goal);
  if (!projects.length && compact) return null;
  const label = projects.length === 1 ? "Maßnahme" : "Maßnahmen";
  const showAll = () =>
    open({ mode: "list", title: "Maßnahmen", ids: projects.map((p) => p.id) });
  if (compact)
    return (
      <button
        className="projectCount"
        onClick={() =>
          projects.length === 1 ? detail(projects[0]) : showAll()
        }
      >
        <Layers size={13} />
        {projects.length} {label}
        <ArrowUpRight size={13} />
      </button>
    );
  return (
    <div
      className="goalProjects"
      role="group"
      aria-label={"Maßnahmen für " + goal.title}
    >
      <div className="projectHead">
        <Layers size={14} />
        {label} <b>{projects.length}</b>
        {projects.length > 2 && (
          <button onClick={showAll}>Alle anzeigen</button>
        )}
      </div>
      {projects.slice(0, 2).map((p) => (
        <button
          key={p.id}
          className="projectLink"
          title={p.title + " · " + p.status}
          onClick={() => detail(p)}
        >
          <i
            className={"s" + states.indexOf(p.status)}
            role="img"
            aria-label={p.status}
          />
          <span>{p.title}</span>
          <ArrowUpRight size={14} />
        </button>
      ))}
    </div>
  );
}
