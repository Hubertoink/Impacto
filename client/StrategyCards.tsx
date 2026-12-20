import { GoalProjects } from "./GoalProjects";
import { ArrowRight, Image, Compass } from "lucide-react";
import { ancestors } from "../shared/domain";
import { useApp, Bar, Empty } from "./lib";
import { ViewSwitch } from "./MapStage";
import { coverOf } from "./Media";
import { Formatted } from "./Description";

export function StrategyCards({ setList }: { setList: (v: boolean) => void }) {
  const {
    active,
    filtered,
    state,
    view,
    pillars,
    score,
    detail,
    go,
    changeView,
    locations,
  } = useApp();
  const goals = view.kind === "goal";
  const path = new Set(
    filtered.flatMap((item) => [item.id, ...ancestors(item, active)]),
  );
  const targets = active.filter((i) => i.kind === "goal" && path.has(i.id));
  const entries = goals ? targets : pillars;
  return (
    <section className="stack">
      <div className="inline">
        <ViewSwitch list={false} org={false} onChange={setList} />
        <div className="grow" />
        <div className="switch">
          <button
            aria-pressed={!goals}
            onClick={() => changeView({ kind: "pillar" })}
          >
            Handlungsfelder
          </button>
          <button
            aria-pressed={goals}
            onClick={() => changeView({ kind: "goal" })}
          >
            Strategische Ziele
          </button>
        </div>
      </div>
      {state.tenant.vision && (
        <div className="galleryVision">
          <Compass size={20} />
          {state.tenant.vision}
        </div>
      )}
      <div className="strategyCards">
        {entries.map((item) => {
          const children = goals
            ? [item]
            : targets.filter((g) => g.links.includes(item.id));
          const parent = goals
            ? pillars.find((p) => item.links.includes(p.id))
            : item;
          const image =
            coverOf(item, state.tenant.demo) ??
            (goals && parent && item.data.cover !== null
              ? coverOf(parent, state.tenant.demo)
              : null);
          const text =
            item.data.description ||
            active
              .filter(
                (i) =>
                  i.kind === "impact" &&
                  path.has(i.id) &&
                  children.some((c) => i.links.includes(c.id)),
              )
              .map((i) => i.title + ".")
              .join(" ");
          const percent = score(item);
          return (
            <article className="card story" key={item.id}>
              <button onClick={() => detail(item)}>
                {image ? (
                  <img className="cover" src={image} alt="" />
                ) : (
                  <span className="cover art">
                    <Image size={34} />
                  </span>
                )}
                <span className="storyBody">
                  <small>{locations(item)}</small>
                  <strong>{item.title}</strong>
                  {text && <Formatted text={text} />}
                </span>
              </button>
              {goals && <GoalProjects goal={item} />}
              <div className="storyLinks">
                {percent !== null && (
                  <div className="storyProgress">
                    <small>Arbeitsziele</small>
                    <Bar v={percent} />
                  </div>
                )}
                {parent &&
                  children.map((goal) => (
                    <button
                      key={goal.id}
                      onClick={() =>
                        go("Strategie", { root: parent.id, goal: goal.id })
                      }
                    >
                      {goals ? "Ziel auf der Karte zeigen" : goal.title}
                      <ArrowRight size={16} />
                    </button>
                  ))}
              </div>
            </article>
          );
        })}
      </div>
      {!entries.length && <Empty />}
    </section>
  );
}
