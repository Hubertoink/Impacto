import { Popover } from "@mui/material";
import { useEffect, useRef, useState } from "react";
import {
  Download,
  UploadCloud,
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
import { api, useApp, OptionalFields } from "./lib";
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
function ProjectFilePicker() {
  const input = useRef<HTMLInputElement>(null),
    browse = useRef<HTMLButtonElement>(null);
  const [file, select] = useState<File>(),
    [dragging, drag] = useState(false),
    [error, fail] = useState("");
  function setFiles(files?: FileList) {
    const field = input.current!;
    if (files) field.files = files;
    else field.value = "";
    field.dispatchEvent(new Event("change", { bubbles: true }));
  }
  function changed(field: HTMLInputElement) {
    const next = field.files?.[0];
    fail("");
    try {
      if (next) {
        if (field.files!.length > 1)
          throw Error("Bitte nur eine Datei auf einmal auswählen.");
        checkFile(next);
      }
      select(next);
    } catch (e) {
      field.value = "";
      select(undefined);
      fail((e as Error).message);
    }
  }
  return (
    <div>
      <input
        hidden
        ref={input}
        name="projectFile"
        type="file"
        accept={acceptFiles}
        aria-label="Dokument für die Maßnahme"
        onChange={(e) => changed(e.currentTarget)}
      />
      <div
        className={"projectFilePicker" + (dragging ? " dragging" : "")}
        onDragOver={(e) => {
          e.preventDefault();
          drag(true);
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null))
            drag(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          drag(false);
          if (e.dataTransfer.files.length) setFiles(e.dataTransfer.files);
        }}
      >
        <button
          type="button"
          ref={browse}
          className="fileBrowse"
          onClick={() => input.current?.click()}
          aria-label={file ? "Datei wechseln" : "Datei auswählen"}
        >
          {file ? <FileText /> : <UploadCloud />}
          <span aria-live="polite">
            <strong>
              {file
                ? file.name
                : dragging
                  ? "Datei hier ablegen"
                  : "Datei auswählen"}
            </strong>
            <small>
              {file ? (
                Math.ceil(file.size / 1024).toLocaleString("de-DE") +
                " KB · Datei wechseln"
              ) : (
                <>
                  <span className="dragHint">oder hier hineinziehen · </span>bis
                  10 MB
                </>
              )}
            </small>
          </span>
        </button>
        {file && (
          <button
            type="button"
            className="icon"
            aria-label="Datei entfernen"
            title="Datei entfernen"
            onClick={() => {
              setFiles();
              browse.current?.focus();
            }}
          >
            <X />
          </button>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
export function NewDocuments() {
  return (
    <OptionalFields label="Dateien & Links">
      <ProjectFilePicker />
      <label>
        Link
        <input type="url" name="projectUrl" placeholder="https://…" />
      </label>
      <label>
        Linkname (optional)
        <input name="projectLinkTitle" maxLength={200} />
      </label>
    </OptionalFields>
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
function RemoveDocument({
  row,
  disabled,
  remove,
}: {
  row: ProjectDocument;
  disabled: boolean;
  remove: () => void;
}) {
  const [anchor, setAnchor] = useState<HTMLButtonElement | null>(null);
  const above =
    !!anchor &&
    window.innerHeight - anchor.getBoundingClientRect().bottom < 128;
  const close = () => setAnchor(null);
  const title = row.url ? "Link entfernen?" : "Datei entfernen?";
  return (
    <>
      <button
        className="icon"
        aria-label={"Entfernen · " + row.title}
        title="Entfernen"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={!!anchor}
        onClick={(e) => setAnchor(e.currentTarget)}
      >
        <Trash2 />
      </button>
      {anchor && (
        <Popover
          open
          anchorEl={anchor}
          onClose={close}
          anchorOrigin={{
            horizontal: "right",
            vertical: above ? -5 : anchor.offsetHeight + 5,
          }}
          transformOrigin={{
            horizontal: "right",
            vertical: above ? "bottom" : "top",
          }}
          slotProps={{
            paper: {
              className: "documentRemove",
              role: "dialog",
              "aria-label": title,
              "aria-describedby": "remove-document-title",
            },
          }}
        >
          <strong>{title}</strong>
          <small id="remove-document-title" title={row.title}>
            {row.title}
          </small>
          <div>
            <button className="btn" autoFocus onClick={close}>
              Abbrechen
            </button>
            <button
              className="btn removeAction"
              disabled={disabled}
              onClick={() => {
                close();
                remove();
              }}
            >
              Entfernen
            </button>
          </div>
        </Popover>
      )}
    </>
  );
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
                url: d.url
                  ? new FormData(e.currentTarget).get("url")
                  : undefined,
                id: d.id,
                title: new FormData(e.currentTarget).get("title"),
              });
            }}
          >
            <div className="documentEdit">
              <input
                autoFocus
                aria-label="Neuer Name"
                name="title"
                required
                defaultValue={d.title}
                maxLength={200}
              />
              {d.url && (
                <input
                  type="url"
                  required
                  name="url"
                  aria-label="Linkadresse"
                  maxLength={2048}
                  defaultValue={d.url}
                />
              )}
            </div>
            <button
              className="icon"
              aria-label={d.url ? "Link speichern" : "Namen speichern"}
              disabled={busy}
            >
              <Check />
            </button>
            <button
              className="icon"
              type="button"
              aria-label={
                d.url ? "Bearbeiten abbrechen" : "Umbenennen abbrechen"
              }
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
                  aria-label={
                    (d.url ? "Link bearbeiten · " : "Umbenennen · ") + d.title
                  }
                  title={d.url ? "Link bearbeiten" : "Umbenennen"}
                  disabled={busy}
                  onClick={() => edit(d.id)}
                >
                  <PenLine />
                </button>
                <RemoveDocument
                  row={d}
                  disabled={busy}
                  remove={() => void commit({ action: "remove", id: d.id })}
                />
              </>
            )}
          </div>
        ),
      )}
    </div>
  );
}
