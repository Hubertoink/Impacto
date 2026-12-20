import { useEffect, useRef, useState } from "react";
import {
  Download,
  ExternalLink,
  FileText,
  Link2,
  Paperclip,
  PenLine,
  Trash2,
  Check,
  X,
} from "lucide-react";
import {
  acceptFiles,
  maxBytes,
  formats,
  type ProjectDocument,
  type Upload,
} from "../shared/documents";
import { api, useApp } from "./lib";
import type { Entry } from "../shared/domain";
import "./documents.css";

export function checkFile(file: File) {
  if (!file.size || file.size > maxBytes)
    throw Error("Bitte eine nicht leere Datei bis 10 MB auswählen.");
  if (!formats.includes(file.name.split(".").at(-1)?.toLowerCase() ?? ""))
    throw Error("Bitte PDF, Office-Datei, Text, CSV oder Bild auswählen.");
}
export async function encodeFile(file: File): Promise<Upload> {
  checkFile(file);
  const bytes = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.onerror = () => reject(Error("Datei konnte nicht gelesen werden."));
    reader.readAsDataURL(file);
  });
  return { name: file.name, bytes };
}
export function NewDocuments() {
  return (
    <details className="addDocuments">
      <summary>
        <Paperclip size={16} /> Dateien & Links
      </summary>
      <label>
        Datei bis 10 MB
        <input type="file" name="projectFile" accept={acceptFiles} />
      </label>
      <label>
        Link
        <input type="url" name="projectUrl" placeholder="https://…" />
      </label>
      <label>
        Linkname (optional)
        <input name="projectLinkTitle" maxLength={200} />
      </label>
    </details>
  );
}
export async function withDocuments(form: FormData, data: unknown) {
  const file = form.get("projectFile"),
    url = String(form.get("projectUrl") || "").trim();
  const additions = [];
  if (file instanceof File && file.name)
    additions.push({
      attachment: { type: "file" },
      file: await encodeFile(file),
    });
  if (url)
    additions.push({
      attachment: {
        type: "link",
        title: String(form.get("projectLinkTitle") || ""),
        url,
      },
    });
  return { ...(data as object), additions };
}
export function Documents({ item }: { item: Entry }) {
  const { editable } = useApp();
  const canEdit = editable(item) && !item.archived,
    path = "documents/" + item.id;
  const [rows, set] = useState<ProjectDocument[]>([]),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [link, show] = useState(false),
    [rename, edit] = useState("");
  const file = useRef<HTMLInputElement>(null);
  async function load() {
    set(await api(path));
  }
  useEffect(() => {
    load().catch((e) => fail(e.message));
  }, [path]);
  async function commit(body: object, upload?: File) {
    wait(true);
    fail("");
    try {
      await api(path, {
        ...body,
        file: upload ? await encodeFile(upload) : undefined,
      });
      show(false);
      edit("");
      await load();
    } catch (e) {
      fail((e as Error).message);
    } finally {
      wait(false);
    }
  }
  return (
    <div className="projectFiles">
      <h2 className="detailHeading">
        <Paperclip /> Dateien & Links{" "}
        {rows.length > 0 && <small>{rows.length}</small>}
      </h2>
      {canEdit && (
        <div className="inline">
          <input
            hidden
            ref={file}
            type="file"
            accept={acceptFiles}
            aria-label="Dokument auswählen"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f)
                void commit({ action: "add", attachment: { type: "file" } }, f);
            }}
          />
          <button
            className="btn"
            disabled={busy}
            onClick={() => file.current?.click()}
          >
            <Paperclip />
            Datei anhängen
          </button>
          <button className="btn" disabled={busy} onClick={() => show(!link)}>
            <Link2 />
            Link ergänzen
          </button>
        </div>
      )}
      {canEdit && (
        <small>PDF, Office, Text oder Bild bis 10 MB · Keine Falldaten</small>
      )}
      {link && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            void commit({
              action: "add",
              attachment: {
                type: "link",
                url: f.get("url"),
                title: f.get("title"),
              },
            });
          }}
        >
          <label>
            Link
            <input
              autoFocus
              type="url"
              required
              name="url"
              placeholder="https://…"
            />
          </label>
          <label>
            Linkname (optional)
            <input name="title" maxLength={200} />
          </label>
          <div className="inline">
            <button disabled={busy} className="btn primary">
              Link speichern
            </button>
            <button type="button" className="btn" onClick={() => show(false)}>
              Abbrechen
            </button>
          </div>
        </form>
      )}
      {error && <p role="alert">{error}</p>}
      {busy && <small role="status">Speichere …</small>}
      {rows.map((d) =>
        rename === d.id ? (
          <form
            className="fileRename"
            key={d.id}
            onSubmit={(e) => {
              e.preventDefault();
              void commit({
                action: "rename",
                id: d.id,
                title: new FormData(e.currentTarget).get("title"),
              });
            }}
          >
            <input
              autoFocus
              aria-label="Neuer Name"
              name="title"
              required
              defaultValue={d.title}
              maxLength={200}
            />
            <button
              className="icon"
              aria-label="Namen speichern"
              disabled={busy}
            >
              <Check />
            </button>
            <button
              className="icon"
              type="button"
              aria-label="Umbenennen abbrechen"
              onClick={() => edit("")}
            >
              <X />
            </button>
          </form>
        ) : (
          <div key={d.id} className="documentRow">
            <a
              href={d.url || "/api/" + path + "/" + d.id}
              download={d.url ? undefined : d.title}
              target={d.url ? "_blank" : undefined}
              rel="noreferrer noopener"
              title={d.url || d.title}
            >
              {d.url ? <Link2 /> : <FileText />}
              <span>
                {d.title}
                <small>
                  {d.url
                    ? new URL(d.url).hostname
                    : Math.ceil(d.size / 1024).toLocaleString("de-DE") +
                      " KB"}{" "}
                  · {new Date(d.created).toLocaleDateString("de-DE")}
                </small>
              </span>
              {d.url ? <ExternalLink /> : <Download />}
            </a>
            {canEdit && (
              <>
                <button
                  className="icon"
                  aria-label={"Umbenennen · " + d.title}
                  title="Umbenennen"
                  disabled={busy}
                  onClick={() => edit(d.id)}
                >
                  <PenLine />
                </button>
                <button
                  className="icon"
                  aria-label={"Entfernen · " + d.title}
                  title="Entfernen"
                  disabled={busy}
                  onClick={() => {
                    if (
                      confirm(
                        "„" + d.title + "“ aus dieser Maßnahme entfernen?",
                      )
                    )
                      void commit({ action: "remove", id: d.id });
                  }}
                >
                  <Trash2 />
                </button>
              </>
            )}
          </div>
        ),
      )}
    </div>
  );
}
