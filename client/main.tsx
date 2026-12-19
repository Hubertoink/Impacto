import { createRoot } from "react-dom/client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ThemeProvider, createTheme, Drawer, Snackbar } from "@mui/material";
import {
  ChevronDown,
  LayoutDashboard,
  Map,
  Target,
  ChartNoAxesCombined,
  Layers,
  Files,
  Network,
  Settings2,
  Gavel,
  PanelLeft,
  Search,
  Bell,
  CalendarDays,
  SlidersHorizontal,
  LogOut,
  Building2,
  KeyRound,
  Menu,
  Orbit,
  HelpCircle,
  Database,
  ArrowRight,
  X,
  PanelLeftClose,
} from "lucide-react";
import "@fontsource-variable/inter/index.css";
import "./styles.css";
import { type State } from "../shared/domain";
import {
  api,
  type Page,
  type MapTarget,
  type Panel,
  Brand,
  Avatar,
  Ctx,
  initial,
  derive,
  Drop,
  Create,
  labelPeriod,
  year,
  cycles,
} from "./lib";
import { mountLivingField } from "./livingField/mount";
import { fieldAppearance } from "./livingField/appearance";
import Dashboard from "./Dashboard";
import Section from "./Section";
import Panels from "./Panels";
const theme = createTheme({
  typography: { fontFamily: '"Inter Variable",sans-serif', fontSize: 13 },
  shape: { borderRadius: 7 },
  palette: { primary: { main: "#6840dc" } },
});
const icons = {
  Übersicht: LayoutDashboard,
  Strategie: Map,
  Ziele: Target,
  Wirkung: Orbit,
  Kennzahlen: ChartNoAxesCombined,
  Initiativen: Layers,
  Berichte: Files,
  Entscheidungen: Gavel,
  Organisation: Network,
  Administration: Settings2,
};
const collections: Page[] = [
  "Ziele",
  "Initiativen",
  "Kennzahlen",
  "Wirkung",
  "Entscheidungen",
];
function Login({
  reload,
  demo,
}: {
  reload: () => Promise<void>;
  demo: boolean | undefined;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(
      demo === undefined ? "Der Dienst ist nicht erreichbar." : "",
    );
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    return mountLivingField(canvas.current!, fieldAppearance(), false, false)
      .destroy;
  }, []);
  async function login(e?: FormEvent<HTMLFormElement>) {
    e?.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api(
        "login",
        e ? Object.fromEntries(new FormData(e.currentTarget)) : { demo: true },
      );
      await reload();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }
  return (
    <div className="login">
      <canvas ref={canvas} aria-hidden />
      <form onSubmit={login}>
        <Brand />
        <h1>Anmelden</h1>
        <p>Willkommen zurück bei ImpactO.</p>
        <label>
          Mandant
          <input
            name="slug"
            placeholder="Organisationskürzel"
            required
            autoCapitalize="none"
          />
        </label>
        <label>
          E-Mail
          <input type="email" name="email" autoComplete="username" required />
        </label>
        <label>
          Passwort
          <input
            type="password"
            name="password"
            autoComplete="current-password"
            required
          />
        </label>
        {error && <p role="alert">{error}</p>}
        <button disabled={busy} className="btn primary">
          Anmelden <ArrowRight />
        </button>
        {demo && (
          <>
            <button
              className="btn"
              type="button"
              disabled={busy}
              onClick={() => login()}
            >
              Demo öffnen
            </button>
            <small>Alle Zahlen der Demo sind fiktive Beispieldaten.</small>
          </>
        )}
      </form>
    </div>
  );
}
function Workspace({
  state,
  refresh,
  exit,
}: {
  state: State;
  refresh: () => Promise<void>;
  exit: () => void;
}) {
  const [page, setPage] = useState<Page>("Übersicht"),
    [mobile, show] = useState(false),
    [compact, toggle] = useState(false);
  const [route, reroute] = useState(0);
  const [mapTarget, locate] = useState<MapTarget>();
  const [listsOpen, expandLists] = useState<boolean>();
  const expanded = listsOpen ?? page !== "Strategie";
  const [panels, set] = useState<Panel[]>([]),
    [message, notify] = useState(""),
    [filters, setFilters] = useState(() => {
      const example =
        state.tenant.demo && state.items.find((i) => i.kind === "objective");
      return example
        ? { ...initial, period: example.period.slice(0, 4) }
        : initial;
    });
  const app = derive(state, filters);
  const go = (p: Page, target?: MapTarget) => {
    locate(target);
    if (p === page && page === "Strategie") reroute((n) => n + 1);
    if (collections.includes(p)) expandLists(true);
    if (p === "Strategie") expandLists(undefined);
    setPage(p);
    show(false);
    set([]);
    window.scrollTo(0, 0);
  };
  const open = (p: Panel) => {
    show(false);
    set((stack) => [...stack, p]);
  };
  const close = () => set((stack) => stack.slice(0, -1));
  const panel = panels.at(-1);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        open({ mode: "search" });
      }
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  const me = app.name(state.me);
  const filtered =
    filters.mine || filters.level || filters.status || filters.pillar;
  function navItem(p: Page) {
    if (p === "Administration" && !state.admin) return null;
    const Icon = icons[p];
    return (
      <button
        key={p}
        title={p}
        onClick={() => go(p)}
        aria-current={page === p ? "page" : undefined}
      >
        <Icon />
        <span>{p}</span>
        {p === "Entscheidungen" && app.decisions.length > 0 && (
          <b>{app.decisions.length}</b>
        )}
      </button>
    );
  }
  const sidebar = (
    <aside>
      <div className="sideHeader">
        <Brand />
        <button
          aria-label="Menü schließen"
          className="icon mobile"
          onClick={() => show(false)}
        >
          <X />
        </button>
      </div>
      <nav aria-label="Hauptnavigation">
        <h3>Arbeitsbereich</h3>
        {navItem("Übersicht")}
        {navItem("Strategie")}
        {navItem("Berichte")}
        <div className="navGroup">
          <h3>
            <button
              className="collectionToggle"
              aria-expanded={expanded}
              onClick={() => expandLists(!expanded)}
            >
              Listenansichten <ChevronDown />
            </button>
          </h3>
          <div className={"collections" + (expanded ? "" : " folded")}>
            {collections.map(navItem)}
          </div>
        </div>
        <div className="navGroup">
          <h3>Verwaltung</h3>
          {navItem("Organisation")}
          {navItem("Administration")}
        </div>
      </nav>
      <div className="sideBase">
        <button onClick={() => open({ mode: "help" })} title="Hilfe">
          <HelpCircle /> <span>Hilfe & Anleitung</span>
        </button>
        {state.tenant.demo && (
          <div className="demo">
            <Database /> <span>Fiktive Beispieldaten</span>
          </div>
        )}
      </div>
      <div className="splash" />
    </aside>
  );
  const periods = [
    ...new Set([
      year,
      year + 1,
      year - 1,
      ...app.active.map((i) => +i.period.slice(0, 4)),
    ]),
  ].flatMap(cycles);
  return (
    <Ctx.Provider
      value={{
        ...app,
        mapTarget,
        open,
        go,
        close,
        detail: (i) => open({ mode: "detail", id: i.id }),
        filters,
        setFilters,
        refresh,
        notify,
      }}
    >
      <div className={"shell" + (compact ? " compact" : "")}>
        <div className="rail">{sidebar}</div>
        <Drawer open={mobile} onClose={() => show(false)}>
          {sidebar}
        </Drawer>
        <div className="workspace">
          <header>
            <button
              className="icon desktop"
              aria-label="Seitenleiste umschalten"
              onClick={() => toggle(!compact)}
            >
              {compact ? <PanelLeft /> : <PanelLeftClose />}
            </button>
            <button
              className="icon mobile"
              aria-label="Menü"
              onClick={() => show(true)}
            >
              <Menu />
            </button>
            <i />
            <Drop
              variant="flat org"
              label={
                <>
                  <Building2 />
                  <strong>
                    {filters.unit ? app.unit(filters.unit) : state.tenant.name}
                  </strong>
                </>
              }
              items={[
                [
                  state.tenant.name + " · Gesamt",
                  () => setFilters({ ...filters, unit: "" }),
                  !filters.unit,
                ],
                ...state.units
                  .filter((u) => u.parent || u.name !== state.tenant.name)
                  .map(
                    (u) =>
                      [
                        u.name,
                        () => setFilters({ ...filters, unit: u.id }),
                        filters.unit === u.id,
                      ] as [string, () => void, boolean],
                  ),
              ]}
            />
            <h1 className="canvasTitle">{page}</h1>
            <div className="grow" />
            <button
              className="search"
              aria-label="Suchen"
              onClick={() => open({ mode: "search" })}
            >
              <Search />
              <span>Suchen…</span>
              <kbd>Strg K</kbd>
            </button>
            <button
              className="icon bell"
              aria-label="Hinweise"
              onClick={() => open({ mode: "notifications" })}
            >
              <Bell />
              {!!(app.attention.length + app.decisions.length) && <i />}
            </button>
            <i />
            <Drop
              label={
                <>
                  <Avatar name={me} />
                  <strong>{me}</strong>
                </>
              }
              title="Mein Konto"
              variant="flat account"
              items={[
                [
                  <>
                    <KeyRound /> Passwort ändern
                  </>,
                  () => open({ mode: "password" }),
                ],
                [
                  <>
                    <LogOut /> Abmelden
                  </>,
                  exit,
                ],
              ]}
            />
          </header>
          <main>
            <div className="heading">
              <h1>{page === "Ziele" ? "Objectives & Key Results" : page}</h1>
              {state.tenant.demo && (
                <small className="sample">Fiktive Beispieldaten</small>
              )}
              <div className="grow" />
              {!["Organisation", "Administration"].includes(page) && (
                <div className="tools">
                  <Drop
                    label={
                      <>
                        <CalendarDays />
                        {labelPeriod(filters.period)}
                      </>
                    }
                    items={periods.map((p) => [
                      labelPeriod(p),
                      () => setFilters({ ...filters, period: p }),
                      filters.period === p,
                    ])}
                  />
                  <button
                    className={"btn" + (filtered ? " on" : "")}
                    onClick={() => open({ mode: "filters" })}
                  >
                    <SlidersHorizontal />
                    Filter{filtered ? " •" : ""}
                  </button>
                  <Create />
                </div>
              )}
            </div>
            {(filtered || filters.unit) &&
              !["Organisation", "Administration"].includes(page) && (
                <div className="chips">
                  <button
                    onClick={() =>
                      setFilters({ ...initial, period: filters.period })
                    }
                  >
                    {[
                      filters.unit && app.unit(filters.unit),
                      filters.status,
                      filters.level,
                      filters.mine && "Meine Einträge",
                      app.active.find((i) => i.id === filters.pillar)?.title,
                    ]
                      .filter(Boolean)
                      .join(" · ")}{" "}
                    <X size={14} />
                  </button>
                </div>
              )}
            {page === "Übersicht" ? (
              <Dashboard />
            ) : (
              <Section key={page + route} page={page} />
            )}
          </main>
        </div>
      </div>
      <Drawer
        anchor="right"
        open={!!panel}
        onClose={close}
        slotProps={{
          paper: {
            className: "panel",
            role: "dialog",
            "aria-label": panel?.title || "Details",
          },
        }}
      >
        {panel && (
          <Panels
            key={panels.length + panel.mode}
            panel={panel}
            back={panels.length > 1}
            dismiss={() => set([])}
          />
        )}
      </Drawer>
      <Snackbar
        open={!!message}
        message={message}
        autoHideDuration={3500}
        onClose={() => notify("")}
      />
    </Ctx.Provider>
  );
}
function App() {
  const [demo, setDemo] = useState<boolean>();
  const [state, set] = useState<State | null>(),
    [error, fail] = useState(false);
  const refresh = async () => set(await api<State>("state"));
  useEffect(() => {
    const logout = () => set(null);
    window.addEventListener("expired", logout);
    api<{ demo: boolean; session: boolean }>("config")
      .then((config) => {
        setDemo(config.demo);
        return config.session ? refresh() : logout();
      })
      .catch(logout);
    return () => window.removeEventListener("expired", logout);
  }, []);
  return state ? (
    <>
      <Snackbar
        open={error}
        message="Abmeldung fehlgeschlagen. Bitte erneut versuchen."
        onClose={() => fail(false)}
      />
      <Workspace
        state={state}
        refresh={refresh}
        exit={() =>
          api("logout", {})
            .then(() => set(null))
            .catch(() => fail(true))
        }
      />
    </>
  ) : state === null ? (
    <Login reload={refresh} demo={demo} />
  ) : (
    <div className="loading">
      <Brand />
    </div>
  );
}
createRoot(document.getElementById("root")!).render(
  <ThemeProvider theme={theme}>
    <App />
  </ThemeProvider>,
);
