import { QuickStatus } from "./StatusPill";
import { useState } from "react";
import {
  ArrowRight,
  ArrowUpRight,
  ArrowDownRight,
  ChevronRight,
  Ellipsis,
  TriangleAlert,
  Lightbulb,
  Network,
  ScanEye,
} from "lucide-react";
import { mean, states, below, unitIds } from "../shared/domain";
import {
  useApp,
  FieldIcon,
  Avatar,
  Empty,
  Bar,
  Hint,
  Drop,
  Rows,
  type Page,
} from "./lib";
const months = [
  "Jan",
  "Feb",
  "Mär",
  "Apr",
  "Mai",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Okt",
  "Nov",
  "Dez",
];
function Chart() {
  const { objectives, percent, filters, open } = useApp();
  const [hover, setHover] = useState<number | null>(null);
  const [plan, setPlan] = useState(true);
  const q = Number(filters.period[6]);
  const start = q ? (q - 1) * 3 : 0;
  const labels = q ? months.slice(start, start + 3) : months;
  const y = Number(filters.period.slice(0, 4));
  const points = labels.map((_, i) => {
    const time = +new Date(y, start + i + 1, 1);
    return +new Date(y, start + i, 1) > Date.now()
      ? null
      : mean(objectives.map((o) => percent(o, time)));
  });
  const v = mean(objectives.map((o) => percent(o)));
  const values = points.flatMap((v, i) =>
    v === null
      ? []
      : [{ x: (600 * i) / (points.length - 1), y: 150 - v * 1.5, v, i }],
  );
  const previous = points[(values.at(-1)?.i ?? 0) - 1];
  const diff = v != null && previous != null ? v - previous : null;
  const line = values
    .map(({ x, y }, i) => {
      if (!i) return "M" + x + " " + y;
      const p = values[i - 1],
        d = (x - p.x) * 0.38;
      return "C" + [p.x + d, p.y, x - d, y, x, y].join(" ");
    })
    .join(" ");
  const last = values.at(-1);
  const show = () =>
    open({
      mode: "list",
      title: "Arbeitsziele",
      ids: objectives.map((i) => i.id),
    });
  return (
    <section className="card chart">
      <div className="chartHeader">
        <h2>
          Zielerreichung{" "}
          <Hint text="Mittelwert der Arbeitsziele mit Messwert. Jedes Arbeitsziel zählt gleich. Der Sollverlauf zeigt einen linearen Jahresfortschritt." />
        </h2>
        <Drop
          label={<Ellipsis />}
          title="Diagrammoptionen"
          arrow={false}
          variant="flat square"
          items={[
            [
              plan ? "Soll ausblenden" : "Soll einblenden",
              () => setPlan(!plan),
            ],
            ["Arbeitsziele ansehen", show],
          ]}
        />
      </div>
      <div className="metric">
        <button onClick={show}>{v == null ? "–" : v + " %"}</button>
        {diff != null && (
          <>
            <span className={diff < 0 ? "negative" : ""}>
              {diff >= 0 ? <ArrowUpRight /> : <ArrowDownRight />}
              {Math.abs(diff)} %-Pkt.
            </span>
            <small>zum Vormonat</small>
          </>
        )}
      </div>
      <div className="graph">
        <div className="axis">
          {[100, 75, 50, 25, 0].map((t) => (
            <span key={t}>{t} %</span>
          ))}
        </div>
        <div className="plot" onMouseLeave={() => setHover(null)}>
          <svg
            width="100%"
            height="100%"
            viewBox="0 0 600 150"
            preserveAspectRatio="none"
            aria-label="Monatliche Zielerreichung"
            role="img"
          >
            <defs>
              <linearGradient id="wash" x1="0" y1="0" x2="0" y2="1">
                <stop stopColor="#7547f6" stopOpacity=".23" />
                <stop offset="1" stopColor="#9565fc" stopOpacity=".015" />
              </linearGradient>
            </defs>
            {[0, 1, 2, 3, 4].map((t) => (
              <path
                key={t}
                d={"M0 " + t * 37.5 + "h600"}
                stroke="#e8e8ef"
                strokeDasharray={t === 4 ? "" : "3 4"}
              />
            ))}
            {plan && (
              <path
                d={
                  "M0 " +
                  (150 - (start / 12) * 150) +
                  "L600 " +
                  (150 - ((start + labels.length) / 12) * 150)
                }
                stroke="#b3b4c3"
                strokeWidth="1.6"
                strokeDasharray="5 5"
                vectorEffect="non-scaling-stroke"
              />
            )}
            {last && (
              <>
                <path
                  d={line + "V150H" + values[0].x + "Z"}
                  fill="url(#wash)"
                />
                <path
                  d={line}
                  className="curve"
                  stroke="#7144ee"
                  fill="none"
                  strokeWidth="2.8"
                  vectorEffect="non-scaling-stroke"
                />
              </>
            )}
          </svg>
          {labels.map((l, i) => {
            const value = points[i],
              x = (i / (labels.length - 1)) * 100;
            return (
              <button
                aria-label={
                  l + " " + (value == null ? "ohne Messwert" : value + " %")
                }
                key={l}
                style={{
                  left: x + "%",
                  width: 100 / (labels.length - 1) + "%",
                }}
                onMouseEnter={() => setHover(i)}
                onClick={() => setHover(i)}
                onFocus={() => setHover(i)}
                onBlur={() => setHover(null)}
              >
                {value != null && (
                  <i
                    className={i === last?.i ? "end" : ""}
                    style={{ top: 100 - value + "%" }}
                  />
                )}
                <span>{l}</span>
                {hover === i && (
                  <b style={{ top: 100 - (value ?? 50) + "%" }}>
                    {value == null ? "–" : value + " %"}
                  </b>
                )}
              </button>
            );
          })}
          {!values.length && <div className="noData">Noch keine Messwerte</div>}
        </div>
      </div>
      <div className="legend">
        <span />
        Ist-Fortschritt
        {plan && (
          <>
            <span />
            Soll-Verlauf
          </>
        )}
      </div>
    </section>
  );
}
function Status() {
  const { objectives, open, go } = useApp();
  const size = objectives.length;
  const data = states
    .map((s, i) => ({ s, i, rows: objectives.filter((o) => o.status === s) }))
    .filter((d) => d.rows.length || d.i < 4);
  let offset = 0;
  const show = (d: (typeof data)[number]) =>
    open({ mode: "list", title: d.s, ids: d.rows.map((o) => o.id) });
  return (
    <section className="card status">
      <div className="chartHeader">
        <h2>
          Zielstatus{" "}
          <Hint text="Fachliche Einschätzung der Verantwortlichen, unabhängig vom rechnerischen Fortschritt." />
        </h2>
        <button
          className="icon"
          aria-label="Zu den Zielen"
          onClick={() => go("Ziele")}
        >
          <ArrowUpRight />
        </button>
      </div>
      <div className="statusBody">
        <button className="ring" onClick={() => go("Ziele")}>
          <svg viewBox="0 0 130 130" aria-hidden>
            <circle
              cx="65"
              cy="65"
              r="54"
              stroke="#f1f1f5"
              fill="none"
              strokeWidth="15"
            />
            {data.map((d) => {
              const length = size ? (d.rows.length / size) * 100 : 0;
              const pos = offset;
              offset += length;
              return length ? (
                <circle
                  key={d.i}
                  className={"s" + d.i}
                  cx="65"
                  cy="65"
                  r="54"
                  pathLength="100"
                  stroke="var(--tone)"
                  strokeWidth="15"
                  strokeDasharray={
                    Math.max(0, length - (length === 100 ? 0 : 0.65)) + " 100"
                  }
                  strokeDashoffset={-pos}
                  fill="none"
                />
              ) : null;
            })}
          </svg>
          <strong>{size}</strong>
          <small>Arbeitsziele</small>
        </button>
        <div className="statusKeys">
          {data.map((d) => (
            <button key={d.i} className={"s" + d.i} onClick={() => show(d)}>
              <i />
              {d.s}
              <b>{d.rows.length}</b>
              <small>
                {size ? Math.round((d.rows.length / size) * 100) : 0} %
              </small>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
function Link({ page, children }: { page: Page; children: string }) {
  const { go } = useApp();
  return (
    <button className="link" onClick={() => go(page)}>
      {children}
      <ArrowRight size={15} />
    </button>
  );
}
function UnitStatus() {
  const { state, objectives, filters, setFilters } = useApp();
  const root = filters.unit || state.units.find((u) => !u.parent)?.id;
  const groups = state.units
    .filter((u) =>
      root
        ? u.parent === root || u.id === filters.unit
        : !u.parent || !state.access[u.parent],
    )
    .map((u) => {
      const scope = below(state.units, u.id);
      const rows = objectives.filter((item) =>
        unitIds(item).some((id) => scope.has(id)),
      );
      const parts = states.map(
        (status) => rows.filter((i) => i.status === status).length,
      );
      return { u, parts, total: rows.length };
    });
  const highest = Math.max(1, ...groups.map((g) => g.total));
  return (
    <section className="card">
      <div className="cardHead">
        <h2>
          <Network />
          Arbeitsziele je Einheit
          <Hint text="Jede Einheit umfasst ihre Untereinheiten. Ein gemeinsames Ziel erscheint in jeder beteiligten Einheit einmal. In der Gesamtzahl zählt es einmal." />
        </h2>
        <Link page="Organisation">Alle</Link>
      </div>
      {groups.map(({ u, parts, total }) => (
        <button
          key={u.id}
          className="row unitStatus"
          onClick={() =>
            setFilters({ ...filters, unit: filters.unit === u.id ? "" : u.id })
          }
        >
          <strong>
            {u.name}
            {filters.unit === u.id && <small>Filter aufheben</small>}
          </strong>
          <span
            className="unitBar"
            aria-label={parts.map((n, i) => states[i] + " " + n).join(", ")}
          >
            {parts.map(
              (n, i) =>
                n > 0 && (
                  <span
                    key={i}
                    className={"s" + i}
                    title={states[i] + " · " + n}
                    style={{ width: (n * 100) / highest + "%" }}
                  />
                ),
            )}
          </span>
          <b>{total}</b>
          <ChevronRight />
        </button>
      ))}
      <div className="unitLegend">
        {states.map(
          (s, i) =>
            groups.some((g) => g.parts[i]) && (
              <span key={i} className={"s" + i}>
                <i />
                {s}
              </span>
            ),
        )}
      </div>
    </section>
  );
}
export default function Dashboard() {
  const {
    pillars,
    detail,
    group,
    score,
    owners,
    filtered,
    decisions,
    attention,
  } = useApp();
  return (
    <div className="dashboard">
      <div className="charts">
        <Chart />
        <Status />
      </div>
      <section className="card fields">
        <div className="cardHead">
          <h2>Handlungsfelder</h2>
          <Link page="Strategie">Zur Strategie</Link>
        </div>
        <div className="fieldsHead fieldRow">
          <span>Handlungsfeld</span>
          <span>Arbeitsziele</span>
          <span>Fortschritt</span>
          <span>Status</span>
          <span>Verantwortlich</span>
          <span />
        </div>
        {pillars.map((i) => (
          <div className="fieldRow fieldItem" key={i.id}>
            <button onClick={() => detail(i)}>
              <strong>
                <FieldIcon item={i} />
                {i.title}
              </strong>
            </button>
            <span>{group(i).length}</span>
            <Bar v={score(i)} />
            <QuickStatus item={i} />
            <span className="person">
              <Avatar id={i.owner} />
              <span title={owners(i)}>{owners(i)}</span>
            </span>
            <ChevronRight size={16} />
          </div>
        ))}
        {!pillars.length && <Empty />}
      </section>
      <div className="lower">
        {(
          [
            ["Aufmerksamkeit erforderlich", TriangleAlert, attention, "Ziele"],
            [
              "Wirkungsentwicklung",
              ScanEye,
              filtered.filter((i) =>
                ["observation", "impact"].includes(i.kind),
              ),
              "Wirkung",
            ],
            ["Offene Entscheidungen", Lightbulb, decisions, "Entscheidungen"],
          ] as const
        ).map(([title, Icon, rows, page]) => (
          <section className="card" key={title}>
            <div className="cardHead">
              <h2>
                <Icon />
                {title}
              </h2>
              <Link page={page}>Alle</Link>
            </div>
            <Rows rows={rows.slice(0, 3)} />
          </section>
        ))}
        <UnitStatus />
      </div>
    </div>
  );
}
