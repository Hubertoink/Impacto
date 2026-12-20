import { useState, useRef } from "react";
import {
  Globe,
  ArrowUpRight,
  BookOpen,
  Check,
  CornerDownLeft,
  Paperclip,
} from "lucide-react";
import { kinds, type Entry } from "../shared/domain";
import { type Answer, type Followup, type Thread } from "../shared/assistant";
import { acceptFiles, type Attachment } from "../shared/documents";
import { useApp } from "./lib";

export async function askStream(
  body: object,
  signal: AbortSignal,
  emit: (delta: string) => void,
): Promise<Thread> {
  const res = await fetch("/api/ai/chat", {
    method: "POST",
    headers: {
      "X-ImpactO": "1",
      "Content-Type": "application/json",
      Accept: "application/x-ndjson",
    },
    signal,
    body: JSON.stringify(body),
  });
  if (res.status === 401) window.dispatchEvent(new Event("expired"));
  if (!res.ok || !res.body)
    throw Error(
      (await res.json().catch(() => ({}))).error ||
        "Frage konnte nicht gesendet werden.",
    );
  if (res.headers.get("content-type")?.includes("application/json"))
    return res.json();
  const reader = res.body.getReader(),
    decoder = new TextDecoder();
  let pending = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const lines = (pending + decoder.decode(value, { stream: true })).split(
        "\n",
      );
      pending = lines.pop()!;
      for (const line of lines) {
        if (!line.trim()) continue;
        const event = JSON.parse(line);
        if (event.error) throw Error(event.error);
        if (event.thread) return event.thread;
        if (event.delta) emit(event.delta);
      }
    }
    throw Error("Antwort unterbrochen. Bitte erneut versuchen.");
  } finally {
    reader.releaseLock();
  }
}

export function References({
  answer,
  entries,
}: {
  answer: Answer;
  entries: (ids: string[]) => Entry[];
}) {
  const { detail } = useApp();
  const applied = answer.applied ?? [];
  // Older conversations only recorded result IDs, with no draft mapping for partial acceptance.
  const actions =
    answer.actions ??
    applied.map((id, i) => ({
      id,
      action:
        answer.drafts.find((d) => d.ref === id)?.action ??
        (answer.drafts.length === applied.length
          ? answer.drafts[i]?.action
          : undefined),
      attachment: undefined,
    }));
  const sections = [
    [
      "Neu angelegt",
      actions.filter((a) => a.action === "create").map((a) => a.id),
    ],
    ["Bearbeitet", actions.filter((a) => a.action === "edit").map((a) => a.id)],
    [
      "Check-in gespeichert",
      actions.filter((a) => a.action === "check").map((a) => a.id),
    ],
    [
      "Anhang ergänzt",
      actions.filter((a) => a.action === "attach").map((a) => a.id),
    ],
    ["Übernommen", actions.filter((a) => !a.action).map((a) => a.id)],
    [
      "Als Grundlage verwendet",
      answer.sources.filter((id) => !applied.includes(id)),
    ],
  ] as const;
  return (
    <div className="aiReferences">
      {sections.map(([title, ids]) => {
        const items = entries(ids);
        if (!items.length) return null;
        const sources = title === "Als Grundlage verwendet";
        return (
          <details key={title} className="aiSources" open={!sources}>
            <summary>
              {sources ? <BookOpen /> : <Check />}
              {title} ({items.length})
            </summary>
            {items.map((i) => {
              const name = actions.find((a) => a.id === i.id)?.attachment;
              return (
                <button key={i.id} onClick={() => detail(i)}>
                  <span>
                    <small>{kinds[i.kind]}</small>
                    {i.title}
                    {name && (
                      <small>
                        <Paperclip /> {name}
                      </small>
                    )}
                  </span>
                  <ArrowUpRight />
                </button>
              );
            })}
          </details>
        );
      })}
    </div>
  );
}

export function InlineQuestions({
  answer,
  send,
  busy,
}: {
  answer: Answer;
  send: (v: string) => void;
  busy: boolean;
}) {
  const [values, set] = useState<Record<number, string>>({});
  const questions: Followup[] = answer.followups?.length
    ? answer.followups
    : answer.text.includes("?")
      ? [{ question: "Direkt antworten" }]
      : [];
  if (!questions.length) return null;
  const reply = questions
    .flatMap((f, i) =>
      values[i]?.trim() ? [f.question + "\n" + values[i].trim()] : [],
    )
    .join("\n\n");
  return (
    <form
      className="aiInline"
      onSubmit={(e) => {
        e.preventDefault();
        if (!busy && reply) send(reply);
      }}
    >
      {questions.map((f, i) => (
        <div key={i}>
          <label htmlFor={"inline-" + i}>{f.question}</label>
          {!!f.choices?.length && (
            <div>
              {f.choices.map((choice, j) => (
                <button
                  type="button"
                  key={j}
                  disabled={busy}
                  aria-pressed={values[i] === choice}
                  onClick={() => set({ ...values, [i]: choice })}
                >
                  {choice}
                </button>
              ))}
            </div>
          )}
          <input
            id={"inline-" + i}
            disabled={busy}
            placeholder={
              f.choices?.length ? "Oder eigene Antwort …" : "Deine Antwort …"
            }
            maxLength={700}
            value={values[i] ?? ""}
            onChange={(e) => set({ ...values, [i]: e.target.value })}
          />
        </div>
      ))}
      {questions.some((f) =>
        /https:|\b(?:url|link|webadresse)\b/i.test(f.question),
      ) && (
        <button
          type="button"
          className="btn"
          disabled={busy}
          onClick={() =>
            send(
              "Bitte bereite eine Websuche nach der fehlenden Quelle zur Freigabe vor. Falls es um eine Maßnahme geht, schlage den gefundenen Link als Anhang vor.",
            )
          }
        >
          <Globe /> Websuche vorbereiten
        </button>
      )}
      <button className="btn primary" disabled={busy || !reply}>
        <CornerDownLeft />
        {questions.length === 1 ? "Antwort senden" : "Antworten senden"}
      </button>
    </form>
  );
}

export function AttachmentEditor({
  attachment: a,
  update,
  file,
  choose,
}: {
  attachment: Attachment;
  update: (a: Attachment) => void;
  file?: File;
  choose: (file?: File) => void;
}) {
  const picker = useRef<HTMLInputElement>(null);
  return (
    <div className="aiAttachment">
      {a.type === "file" && (
        <div className="aiFileSelection">
          {file && <strong>{file.name}</strong>}
          <input
            hidden
            ref={picker}
            type="file"
            accept={acceptFiles}
            aria-label="Lokale Datei auswählen"
            onChange={(e) => {
              if (e.target.files?.[0]) choose(e.target.files[0]);
            }}
          />
          <button
            type="button"
            className="btn"
            onClick={() => picker.current?.click()}
          >
            <Paperclip />
            {file ? "Datei wechseln" : "Datei auswählen"}
          </button>
          <small>
            Bis 10 MB · Nur für ImpactO, keine Übermittlung an OpenAI.
          </small>
        </div>
      )}
      {a.type === "link" && (
        <label>
          HTTPS-Link prüfen
          <input
            type="url"
            value={a.url ?? ""}
            onChange={(e) => update({ ...a, url: e.target.value })}
          />
        </label>
      )}
      <label>
        {a.type === "link" ? "Linktitel" : "Dateiname"}
        <input
          placeholder={a.type === "file" ? file?.name : undefined}
          value={a.title ?? ""}
          maxLength={200}
          onChange={(e) => update({ ...a, title: e.target.value })}
        />
      </label>
      {a.type === "text" && (
        <label>
          Textdokument (.txt)
          <textarea
            rows={7}
            maxLength={8000}
            value={a.content ?? ""}
            onChange={(e) => update({ ...a, content: e.target.value })}
          />
        </label>
      )}
    </div>
  );
}

export function WebApproval({
  query,
  project,
  send,
  busy,
}: {
  query: string;
  project?: string;
  send: (message: string, query: string) => void;
  busy: boolean;
}) {
  const [value, setValue] = useState(query);
  const [hidden, hide] = useState(false);
  const term = value.trim();
  if (hidden)
    return (
      <button className="btn" onClick={() => hide(false)} disabled={busy}>
        <Globe /> Suchauftrag anzeigen
      </button>
    );
  return (
    <section className="aiInline aiResearch">
      <label>
        <strong>
          <Globe /> Websuche
        </strong>
        <textarea
          aria-label="Suchauftrag"
          rows={3}
          maxLength={350}
          disabled={busy}
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
      </label>
      {project && <small>Link vorschlagen für „{project}“</small>}
      <small>
        Nur dieser Suchauftrag geht an die OpenAI-Websuche. Bitte entferne
        interne Angaben. Es können API-Kosten entstehen.
      </small>
      <footer>
        <button
          className="btn ghost"
          disabled={busy}
          onClick={() => hide(true)}
        >
          Überspringen
        </button>
        <button
          className="btn primary"
          disabled={busy || term.length < 2}
          onClick={() => send("Websuche · " + term, term)}
        >
          Suche freigeben
        </button>
      </footer>
    </section>
  );
}

export function AnswerText({ answer }: { answer: Answer }) {
  const sources = answer.web?.sources;
  if (!sources?.length) return <div className="aiAnswer">{answer.text}</div>;
  return (
    <>
      <div className="aiAnswer">
        {answer.text.split(/(\[\d+\])/g).map((part, i) => {
          const source = i % 2 ? sources[Number(part.slice(1, -1)) - 1] : null;
          return source ? (
            <a
              className="aiCitation"
              key={i}
              href={source.url}
              target="_blank"
              rel="noopener noreferrer"
              title={source.title}
            >
              {part}
            </a>
          ) : (
            part
          );
        })}
      </div>
      <section className="aiWebSources">
        <strong>
          <Globe /> Webquellen
        </strong>
        {sources.map((s, i) => (
          <a key={s.url} href={s.url} target="_blank" rel="noopener noreferrer">
            <b>[{i + 1}]</b>
            <span>
              {s.title}
              <small>{new URL(s.url).hostname}</small>
            </span>
            <ArrowUpRight />
          </a>
        ))}
      </section>
    </>
  );
}
