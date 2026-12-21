import { ProdoSettings } from "./Prodo";
import { useConfirmation } from "./Confirmation";
import { Description, Formatted } from "./Description";
import { sourceLink } from "../shared/assistant";
import {
  askStream,
  References,
  InlineQuestions,
  WebApproval,
  AnswerText,
  AttachmentEditor,
} from "./ChatParts";
import { encodeFile, checkFile } from "./Documents";
import { acceptFiles } from "../shared/documents";
import { Paperclip } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Dialog } from "@mui/material";
import {
  ArrowUp,
  ArrowUpRight,
  BookOpen,
  Check,
  ChevronRight,
  History,
  Maximize2,
  Minimize2,
  Plus,
  RefreshCw,
  Settings2,
  Sparkles,
  Square,
  Trash2,
  X,
} from "lucide-react";
import {
  type Options,
  type HistoryItem,
  type Thread,
  type Draft,
  defaults,
} from "../shared/assistant";
import { type Entry, kinds, states } from "../shared/domain";
import { api, derive, useApp, labelPeriod, type Page } from "./lib";
import "./assistant.css";

type Config = {
  ready: boolean;
  configured: boolean;
  options: Options;
  revision?: string;
};
type Catalogue = { automatic?: string; models: string[] };
function Icon({
  label,
  click,
  children,
  disabled,
}: {
  label: string;
  click: () => void;
  children: ReactNode;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      className="icon"
      title={label}
      aria-label={label}
      onClick={click}
      disabled={disabled}
    >
      {children}
    </button>
  );
}
export function AssistantSettings({ close }: { close: () => void }) {
  const { refresh, notify, state } = useApp();
  const [stored, setStored] = useState<Config>(),
    [config, configure] = useState(defaults),
    [key, setKey] = useState(""),
    [list, setList] = useState<Catalogue>(),
    [busy, wait] = useState(false),
    [error, fail] = useState("");
  async function run(fn: () => Promise<void>) {
    wait(true);
    fail("");
    try {
      await fn();
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  async function load() {
    setList(await api("ai/models", { key: key || undefined }));
  }
  useEffect(() => {
    void run(async () => {
      const x = await api<Config>("ai/settings");
      setStored(x);
      configure(x.options);
      if (x.configured) await load();
    });
  }, []);
  const ask = useConfirmation();
  async function save(remove = false) {
    if (
      remove &&
      !(await ask({
        title: "KI-Verbindung trennen?",
        description:
          "Dein API-Schlüssel und alle persönlichen KI-Chats werden gelöscht.",
        action: "Trennen",
        destructive: true,
      }))
    )
      return;
    if (
      !remove &&
      stored &&
      ((stored.options.notes && !config.notes) ||
        (stored.options.names && !config.names)) &&
      !(await ask({
        title: "Freigabe einschränken?",
        description:
          "Wenn du diese Einstellung speicherst, werden deine bisherigen KI-Chats gelöscht.",
        action: "Speichern und löschen",
        destructive: true,
      }))
    )
      return;
    void run(async () => {
      if (remove) await api("ai/remove", {});
      else
        await api("ai/settings", {
          key: key || undefined,
          config,
          revision: stored?.revision,
        });
      setKey("");
      await refresh();
      close();
      notify(remove ? "Verbindung entfernt." : "KI-Assistent verbunden.");
    });
  }
  return (
    <Dialog
      open
      onClose={busy ? undefined : close}
      fullWidth
      maxWidth="xs"
      aria-labelledby="ai-settings"
    >
      <div className="aiSettings">
        <div className="aiLine">
          <h2 id="ai-settings">Einstellungen</h2>
          <Icon label="Schließen" click={close} disabled={busy}>
            <X />
          </Icon>
        </div>
        {state.prodoAvailable && <ProdoSettings />}
        <strong className="aiLine">
          <Sparkles /> KI-Assistent{" "}
          {stored?.configured && <small>Verbunden</small>}
        </strong>
        <p>
          Nur für dein Konto. Ohne Schlüssel bleibt der Assistent ausgeblendet.
        </p>
        {state.tenant.demo && (
          <p>
            Demo-Konto · Wer dieses Konto nutzt, hat Zugriff auf die Chats und
            kann Kosten auslösen.
          </p>
        )}
        {stored && !stored.ready && (
          <p role="alert">
            Auf dem Server fehlt der Verschlüsselungsschlüssel IMPACTO_AI_KEY.
          </p>
        )}
        <fieldset disabled={busy || !stored?.ready}>
          <label>
            Anbieter
            <select value="openai" onChange={() => {}}>
              <option value="openai">OpenAI</option>
              <option disabled>Mittwald KI · geplant</option>
            </select>
          </label>
          <label>
            API-Schlüssel
            <input
              type="password"
              autoComplete="new-password"
              value={key}
              placeholder={
                stored?.configured
                  ? "Gespeichert · zum Ersetzen eingeben"
                  : "OpenAI API-Schlüssel"
              }
              onChange={(e) => {
                setKey(e.target.value.trim());
                setList(undefined);
              }}
            />
          </label>
          <div className="aiLine">
            <label>
              Modell
              <select
                value={config.model}
                onChange={(e) =>
                  configure({ ...config, model: e.target.value })
                }
              >
                <option value="auto">
                  Automatisch{list?.automatic ? " · " + list.automatic : ""}
                </option>
                {config.model !== "auto" &&
                  !list?.models.includes(config.model) && (
                    <option value={config.model}>{config.model}</option>
                  )}
                {list?.models.map((id) => (
                  <option key={id}>{id}</option>
                ))}
              </select>
            </label>
            <Icon
              label="Modelle von OpenAI laden"
              disabled={!key && !stored?.configured}
              click={() => void run(load)}
            >
              <RefreshCw />
            </Icon>
          </div>
          <p>
            Automatisch nutzt bei jeder Frage das neueste passende
            Standardmodell. Für eine feste Auswahl die Modellliste laden.
          </p>
          <details>
            <summary>Denktiefe & Datenfreigabe</summary>
            <label>
              Denktiefe
              <select
                value={config.effort}
                onChange={(e) =>
                  configure({
                    ...config,
                    effort: e.target.value as Options["effort"],
                  })
                }
              >
                <option value="low">Gering</option>
                <option value="medium">Mittel</option>
                <option value="high">Hoch</option>
              </select>
            </label>
            {(["names", "notes"] as const).map((field) => (
              <label key={field} className="tick">
                <input
                  type="checkbox"
                  checked={config[field]}
                  onChange={(e) =>
                    configure({ ...config, [field]: e.target.checked })
                  }
                />
                {field === "names"
                  ? "Namen der Verantwortlichen"
                  : "Vision, Beschreibungen und Check-in-Notizen"}
              </label>
            ))}
          </details>
          <p>
            OpenAI erhält deine Fragen, Chatkontext und passende Daten aus
            deiner gefilterten Ansicht wie Titel, Einheiten, Status und
            Messwerte. Keine Falldaten eingeben. ImpactO speichert Chats bis zu
            14 Tage nach der letzten Frage.
          </p>
          <p>Verbindungstest und Nutzung können API-Kosten verursachen.</p>
        </fieldset>
        {error && <p role="alert">{error}</p>}
        <div className="aiLine">
          {stored?.configured && (
            <button className="btn" disabled={busy} onClick={() => save(true)}>
              Trennen
            </button>
          )}
          <button
            className="btn primary"
            disabled={!stored?.ready || busy || (!key && !stored?.configured)}
            onClick={() => save()}
          >
            {busy
              ? "Bitte warten …"
              : stored?.configured
                ? "Prüfen und speichern"
                : "Prüfen und verbinden"}
          </button>
        </div>
      </div>
    </Dialog>
  );
}
function Review({
  thread,
  index,
  update,
  initialFile,
}: {
  initialFile?: File;
  thread: Thread;
  index: number;
  update: (t: Thread) => void;
}) {
  const { active, state, refresh, notify, editable } = useApp();
  const a = thread.messages[index];
  const [file, choose] = useState<File | undefined>(initialFile);
  const [drafts, set] = useState(a.drafts),
    [skip, omit] = useState<string[]>([]),
    [busy, wait] = useState(false),
    [error, fail] = useState("");
  function patch(i: number, values: Partial<Draft>) {
    set(drafts.map((d, k) => (k === i ? { ...d, ...values } : d)));
  }
  const selected = drafts.filter((d) => !skip.includes(d.ref));
  const missingParent = selected.some(
    (d) => d.action === "create" && d.parent && skip.includes(d.parent),
  );
  async function apply() {
    wait(true);
    fail("");
    try {
      const next = await api<Thread>("ai/apply", {
        id: thread.id,
        index,
        rows: selected,
        file:
          selected.some((d) => d.attachment?.type === "file") && file
            ? await encodeFile(file)
            : undefined,
      });
      update(next);
      await refresh();
      notify("Entwurf übernommen.");
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  if (a.applied) return null;
  return (
    <div className="aiReview">
      {" "}
      {missingParent && (
        <p role="alert">
          Bitte auch das übergeordnete Ziel auswählen oder die zugehörigen
          Einträge abwählen.
        </p>
      )}
      <strong>Entwurf · {labelPeriod(thread.filter.period)}</strong>
      {drafts.map((d, i) => {
        const item = active.find((x) => x.id === d.ref),
          parent =
            active.find((x) => x.id === d.parent)?.title ??
            drafts.find((x) => x.ref === d.parent)?.title;
        const check = d.action === "check",
          create = d.action === "create",
          included = !skip.includes(d.ref);
        const rich = d.kind === "pillar" || d.kind === "goal";
        const numeric =
          ["kr", "kpi"].includes(d.kind) && !item?.data.qualitative;
        const number = (
          field: "baseline" | "target" | "value",
          title: string,
        ) => (
          <label>
            {title}
            <input
              type="number"
              step="any"
              value={d[field] ?? ""}
              onChange={(e) =>
                patch(i, {
                  [field]: e.target.value === "" ? undefined : +e.target.value,
                })
              }
            />
          </label>
        );
        return (
          <div className="aiRow" key={d.ref}>
            <label className="tick">
              <input
                type="checkbox"
                checked={included}
                onChange={() =>
                  omit(
                    included
                      ? [...skip, d.ref]
                      : skip.filter((x) => x !== d.ref),
                  )
                }
              />
              {d.action === "attach"
                ? "Anhang"
                : check
                  ? "Check-in"
                  : create
                    ? "Neu"
                    : "Ändern"}{" "}
              · {kinds[d.kind]}
            </label>
            {parent && <small>↳ {parent}</small>}
            {item && <strong>{item.title}</strong>}

            {included &&
              d.attachment?.type === "link" &&
              a.web &&
              (a.web.sources.length > 1 || !d.attachment.url) && (
                <label>
                  Quelle für den Link
                  <select
                    value={
                      a.web.sources.some((s) => s.url === d.attachment?.url)
                        ? d.attachment.url
                        : ""
                    }
                    onChange={(e) => {
                      const source = a.web?.sources.find(
                        (s) => s.url === e.target.value,
                      );
                      if (source) patch(i, { attachment: sourceLink(source) });
                    }}
                  >
                    <option value="" disabled>
                      Quelle wählen
                    </option>
                    {a.web.sources.map((s, j) => (
                      <option key={s.url} value={s.url}>
                        [{j + 1}] {s.title}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            {included && d.attachment && (
              <AttachmentEditor
                attachment={d.attachment}
                update={(attachment) => patch(i, { attachment })}
                file={file}
                choose={choose}
              />
            )}
            {included && d.action !== "attach" && (
              <>
                {create && (
                  <label>
                    Einheit · verantwortlich bist du
                    <select
                      value={d.unit}
                      onChange={(e) => patch(i, { unit: e.target.value })}
                    >
                      {state.units
                        .filter((u) =>
                          editable({ unit: u.id, kind: d.kind } as Entry),
                        )
                        .map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.name}
                          </option>
                        ))}
                    </select>
                  </label>
                )}
                {!check && (
                  <label>
                    Titel
                    <input
                      value={d.title ?? item?.title ?? ""}
                      onChange={(e) => patch(i, { title: e.target.value })}
                    />
                  </label>
                )}
                {create && numeric && (
                  <>
                    <div className="pair">
                      {number("baseline", "Ausgangswert")}
                      {number("target", "Zielwert")}
                    </div>
                    <label>
                      Maßeinheit
                      <input
                        value={d.measure ?? ""}
                        onChange={(e) => patch(i, { measure: e.target.value })}
                      />
                    </label>
                  </>
                )}
                {check && (
                  <>
                    {numeric && (
                      <>
                        <small>
                          Aktuell {item?.data.value ?? "–"} · Ziel{" "}
                          {item?.data.target ?? "–"} {item?.data.measure}
                        </small>
                        {number("value", "Neuer Wert")}
                      </>
                    )}
                    <label>
                      Status
                      <select
                        value={d.status ?? item?.status}
                        onChange={(e) =>
                          patch(i, {
                            status: e.target.value as Draft["status"],
                          })
                        }
                      >
                        {states.map((x) => (
                          <option key={x}>{x}</option>
                        ))}
                      </select>
                    </label>
                  </>
                )}
                {d.action === "edit" &&
                  d.note !== undefined &&
                  item?.data.description && (
                    <small>
                      Bisher ·{" "}
                      {rich ? (
                        <Formatted text={item.data.description} />
                      ) : (
                        item.data.description
                      )}
                    </small>
                  )}
                {rich ? (
                  <Description
                    initial={d.note ?? item?.data.description}
                    onChange={(note) => patch(i, { note })}
                  />
                ) : (
                  <label>
                    {check ? "Einschätzung" : "Beschreibung"}
                    <textarea
                      value={
                        d.note ??
                        (!create && !check ? item?.data.description : "") ??
                        ""
                      }
                      onChange={(e) => patch(i, { note: e.target.value })}
                    />
                  </label>
                )}
              </>
            )}
          </div>
        );
      })}
      {error && <p role="alert">{error}</p>}
      <button
        className="btn primary"
        disabled={
          busy ||
          !selected.length ||
          missingParent ||
          selected.some(
            (d) => d.attachment?.type === "link" && !d.attachment.url?.trim(),
          ) ||
          (!file && selected.some((d) => d.attachment?.type === "file"))
        }
        onClick={apply}
      >
        <Check />
        Auswahl übernehmen ({selected.length})
      </button>
    </div>
  );
}
function Reply({
  latest,
  send,
  pending,
  thread,
  index,
  update,
  initialFile,
}: {
  latest: boolean;
  send: (v: string, approvedQuery?: string) => void;
  pending: boolean;
  initialFile?: File;
  thread: Thread;
  index: number;
  update: (t: Thread) => void;
}) {
  const a = thread.messages[index];
  const { state, detail } = useApp(),
    app = derive(state, thread.filter);
  const entries = (ids: string[]) =>
    [...new Set(ids)].flatMap((id) => app.active.filter((x) => x.id === id));
  const chart = entries(a.chart).filter((i) => app.score(i) != null);
  return (
    <div className="aiReply">
      <div className="aiQuestion">{a.question}</div>
      <AnswerText answer={a} />
      {!!chart.length && (
        <div className="aiChart">
          <strong>Fortschritt · {labelPeriod(thread.filter.period)}</strong>
          {chart.map((i) => (
            <button key={i.id} onClick={() => detail(i)}>
              <span>{i.title}</span>
              <b>{app.score(i)} %</b>
              <i>
                <i style={{ width: app.score(i) + "%" }} />
              </i>
            </button>
          ))}
        </div>
      )}
      {!!a.drafts.length && (
        <Review
          thread={thread}
          index={index}
          update={update}
          initialFile={initialFile}
        />
      )}
      {latest &&
        !a.web &&
        (a.research ? (
          <WebApproval
            query={a.research.query}
            project={
              app.active.find((x) => x.id === a.research?.project)?.title
            }
            send={send}
            busy={pending}
          />
        ) : (
          <InlineQuestions answer={a} send={send} busy={pending} />
        ))}
      <References answer={a} entries={entries} />
      <small>{a.model}</small>
    </div>
  );
}
export function Assistant({
  page,
  settings,
}: {
  page: Page;
  settings: () => void;
}) {
  const ask = useConfirmation();
  const { filters, view, filtered, state } = useApp();
  const launcher = useRef<HTMLButtonElement>(null);
  const [open, show] = useState(false),
    [wide, expand] = useState(false),
    [thread, setThread] = useState<Thread>(),
    [history, list] = useState<HistoryItem[]>(),
    [text, write] = useState(""),
    [pending, setPending] = useState(""),
    [error, fail] = useState("");
  const [partial, stream] = useState(""),
    [file, choose] = useState<File>();
  const picker = useRef<HTMLInputElement>(null),
    pinned = useRef(true);
  const [provided, provide] = useState<{
    id: string;
    index: number;
    file: File;
  }>();
  const controller = useRef<AbortController | null>(null),
    scroll = useRef<HTMLDivElement>(null),
    input = useRef<HTMLTextAreaElement>(null);
  const focus = filtered.find((i) => i.id === view.target?.goal);
  const [privacy, setPrivacy] = useState<Options>();
  const id = thread?.id;
  const pageFilter = JSON.stringify(filters);
  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => {
    if (open)
      api<Config>("ai/settings")
        .then((c) => {
          if (
            privacy &&
            ((privacy.names && !c.options.names) ||
              (privacy.notes && !c.options.notes))
          ) {
            setThread(undefined);
            list(undefined);
          }
          setPrivacy(c.options);
        })
        .catch((e) => fail(e.message));
  }, [open, state]);
  useEffect(() => {
    controller.current?.abort();
    setThread(undefined);
    choose(undefined);
    provide(undefined);
    fail("");
    list(undefined);
  }, [pageFilter]);
  useEffect(() => {
    if (open && !history && !pending) input.current?.focus();
    const el = scroll.current;
    if (el && (pinned.current || pending || !el.scrollTop)) {
      const last = el.querySelector<HTMLElement>(".aiReply:last-child");
      el.scrollTop = last ? Math.max(0, last.offsetTop - 18) : el.scrollHeight;
    }
  }, [open, history, pending, id]);
  useEffect(() => {
    const el = scroll.current;
    if (el && partial && pinned.current) el.scrollTop = el.scrollHeight;
  }, [partial]);
  async function send(inline?: string, approvedQuery?: string) {
    const question =
      inline ||
      text.trim() ||
      (file ? "Bitte diese Datei einer Maßnahme zuordnen." : "");
    if (controller.current || !question) return;
    const ctrl = new AbortController();
    controller.current = ctrl;
    if (!inline) write("");
    stream("");
    pinned.current = true;
    setPending(question);
    fail("");
    try {
      const next = await askStream(
        {
          id,
          count: thread?.messages.length ?? 0,
          question,
          filter: thread?.filter ?? filters,
          page,
          focus: focus?.id,
          hasFile: !!file,
          web: approvedQuery
            ? { approved: true, query: approvedQuery }
            : undefined,
        },
        ctrl.signal,
        (delta) => {
          if (!ctrl.signal.aborted) stream((v) => v + delta);
        },
      );
      if (!ctrl.signal.aborted) {
        if (
          file &&
          next.messages
            .at(-1)
            ?.drafts.some((d) => d.attachment?.type === "file")
        ) {
          provide({ id: next.id, index: next.messages.length - 1, file });
          choose(undefined);
        }
        setThread(next);
      }
    } catch (e) {
      if (!ctrl.signal.aborted) fail((e as Error).message);
      if (!inline) write(question);
    } finally {
      stream("");
      controller.current = null;
      setPending("");
    }
  }
  async function load(item?: HistoryItem, remove = false) {
    try {
      fail("");
      if (item && !remove) {
        setThread(await api("ai/history?id=" + item.id));
        choose(undefined);
        provide(undefined);
        list(undefined);
        write("");
        return;
      }
      if (item && remove) {
        if (
          !(await ask({
            title: "Chat löschen?",
            description:
              "„" + item.title + "“ wird aus deinem Verlauf entfernt.",
            action: "Löschen",
            destructive: true,
          }))
        )
          return;
        await api("ai/delete", { id: item.id });
        if (item.id === id) setThread(undefined);
      }
      list(await api("ai/history"));
    } catch (e) {
      fail((e as Error).message);
    }
  }
  function fresh() {
    list(undefined);
    setThread(undefined);
    choose(undefined);
    provide(undefined);
    write("");
    fail("");
    input.current?.focus();
  }
  function collapse() {
    show(false);
    requestAnimationFrame(() =>
      launcher.current?.focus({ preventScroll: true }),
    );
  }
  const context = thread?.filter ?? filters;
  const target = [
    focus?.title ?? page,
    context.unit && state.units.find((u) => u.id === context.unit)?.name,
    labelPeriod(context.period),
    context.mine && "Meine Einträge",
    context.status,
    context.level,
    state.items.find((x) => x.id === context.pillar)?.title,
  ]
    .filter(Boolean)
    .join(" · ");
  const dock = (
    <div
      inert={!open}
      className={"aiDock" + (wide ? " aiWide" : "")}
      role="complementary"
      aria-label="KI-Assistent"
      onKeyDown={(e) => {
        if (e.key === "Escape") collapse();
      }}
    >
      <div className="aiHead aiLine">
        <strong>
          <Sparkles />
          KI-Assistent
        </strong>
        <Icon label="Neuer Chat" click={fresh} disabled={!!pending}>
          <Plus />
        </Icon>
        <Icon
          label="Chatverlauf"
          click={() => (history ? list(undefined) : load())}
          disabled={!!pending}
        >
          <History />
        </Icon>
        <Icon label="KI-Einstellungen" click={settings} disabled={!!pending}>
          <Settings2 />
        </Icon>
        <Icon
          label={wide ? "Verkleinern" : "Vergrößern"}
          click={() => expand(!wide)}
        >
          {wide ? <Minimize2 /> : <Maximize2 />}
        </Icon>
        <Icon label="Assistent schließen" click={collapse}>
          <X />
        </Icon>
      </div>
      {history ? (
        <div className="aiScroll">
          <h3>Letzte Chats</h3>
          {!history.length && <p>Noch keine Chats.</p>}
          {history.map((item) => (
            <div key={item.id} className="aiLine aiHist">
              <button onClick={() => load(item)}>
                {item.title}
                <ChevronRight />
              </button>
              <Icon label="Chat löschen" click={() => load(item, true)}>
                <Trash2 />
              </Icon>
            </div>
          ))}
        </div>
      ) : (
        <>
          <div className="aiContext" title={target}>
            {target}
          </div>
          <div
            className="aiScroll"
            ref={scroll}
            onScroll={(e) => {
              const el = e.currentTarget;
              pinned.current =
                el.scrollHeight - el.clientHeight - el.scrollTop < 52;
            }}
          >
            {!thread && !pending && (
              <div className="aiHello">
                <div className="aiStar">
                  <Sparkles />
                </div>
                <h2>Was möchtest du wissen?</h2>
                <p>
                  Ich kann deine Ziele einordnen, Entwicklungen vergleichen und
                  Änderungen für dich vorbereiten.
                </p>
              </div>
            )}
            {thread?.messages.map((a, i) => (
              <Reply
                key={thread.id + i}
                thread={thread}
                index={i}
                update={setThread}
                latest={
                  i === thread.messages.length - 1 &&
                  thread.messages.length < 20
                }
                send={send}
                pending={!!pending}
                initialFile={
                  provided?.id === thread.id && provided.index === i
                    ? provided.file
                    : undefined
                }
              />
            ))}
            {pending && (
              <>
                <div className="aiQuestion">{pending}</div>
                {partial ? (
                  <div className="aiAnswer aiPartial">{partial}</div>
                ) : (
                  <span className="aiThinking" role="status">
                    <Sparkles />{" "}
                    {pending.startsWith("Websuche · ")
                      ? "Ich prüfe öffentliche Quellen …"
                      : "Ich arbeite daran …"}
                  </span>
                )}
              </>
            )}
          </div>
          {thread && thread.messages.length >= 20 ? (
            <button className="btn" onClick={fresh}>
              Neuen Chat starten
            </button>
          ) : (
            <div className="aiComposer">
              {file && (
                <section className="aiChosen">
                  <span>{file.name} · bleibt lokal bis zur Übernahme</span>
                  <Icon
                    label="Datei entfernen"
                    disabled={!!pending}
                    click={() => choose(undefined)}
                  >
                    <X />
                  </Icon>
                </section>
              )}
              <div>
                <input
                  ref={picker}
                  type="file"
                  hidden
                  accept={acceptFiles}
                  aria-label="Datei für Maßnahme"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    if (f) {
                      try {
                        checkFile(f);
                        choose(f);
                        fail("");
                      } catch (err) {
                        fail((err as Error).message);
                      }
                    }
                  }}
                />
                <Icon
                  label="Datei einer Maßnahme zuordnen"
                  disabled={!!pending}
                  click={() => picker.current?.click()}
                >
                  <Paperclip />
                </Icon>
                <textarea
                  rows={2}
                  maxLength={5000}
                  disabled={!!pending}
                  ref={input}
                  aria-label="Nachricht"
                  value={text}
                  placeholder="Frag mich etwas …"
                  onChange={(e) => write(e.target.value)}
                  onKeyDown={(e) => {
                    if (
                      e.key === "Enter" &&
                      !e.shiftKey &&
                      !e.nativeEvent.isComposing
                    ) {
                      e.preventDefault();
                      void send();
                    }
                  }}
                />
                <button
                  className="btn primary"
                  aria-label={pending ? "Antwort stoppen" : "Senden"}
                  disabled={!pending && !text.trim() && !file}
                  onClick={() =>
                    pending ? controller.current?.abort() : send()
                  }
                >
                  {pending ? <Square /> : <ArrowUp />}
                </button>
              </div>
              <small>
                OpenAI · {privacy?.names ? "Mit Namen" : "Ohne Namensfelder"} ·{" "}
                {privacy?.notes ? "Mit Notizen" : "Ohne Notizen"}
                <br />
                Keine Falldaten eingeben. Antworten bitte prüfen.
              </small>
            </div>
          )}
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
  return (
    <>
      <button
        ref={launcher}
        className="btn primary aiFab"
        aria-label="KI-Assistent"
        hidden={open}
        onClick={() => show(true)}
      >
        <Sparkles />
        <span>KI-Assistent</span>
      </button>
      {dock}
    </>
  );
}
