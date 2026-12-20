import { Router } from "express";
import { z } from "zod";
import { transaction, audit, type Db } from "./db.ts";
import { allow, context, type Scope } from "./access.ts";
import {
  attachment,
  documentTitle,
  httpsLink,
  formats,
  maxBytes,
  upload,
  type Attachment,
  type Upload,
} from "../shared/documents.ts";

function project(s: Scope, id: string, write = false) {
  const row = s.items.find((i) => i.id === id && i.kind === "project");
  allow(row);
  if (write) {
    s.write(row.unit);
    allow(
      !row.archived,
      "Archivierte Maßnahmen können nicht geändert werden.",
      409,
    );
  }
  return row;
}
function extension(name: string) {
  return name.includes(".") ? name.split(".").at(-1)!.toLowerCase() : "";
}
function fileData(file: Upload) {
  const ext = extension(file.name),
    bytes = Buffer.from(file.bytes, "base64");
  allow(
    bytes.length > 0 && bytes.length <= maxBytes,
    "Die Datei darf maximal 10 MB groß sein.",
    400,
  );
  const starts = (s: string) =>
    bytes.subarray(0, s.length).toString("latin1") === s;
  const valid =
    ext === "pdf"
      ? starts("%PDF-")
      : ext === "png"
        ? starts("\x89PNG\r\n\x1a\n")
        : ["jpg", "jpeg"].includes(ext)
          ? starts("\xff\xd8\xff")
          : ext === "webp"
            ? starts("RIFF") && bytes.subarray(8, 12).toString() === "WEBP"
            : ["txt", "csv"].includes(ext)
              ? !bytes.includes(0)
              : starts("PK\x03\x04");
  allow(
    formats.includes(ext) && valid,
    "Dateiformat oder Dateiendung nicht unterstützt.",
    400,
  );
  return { bytes, ext };
}
function titled(name: string, ext: string) {
  return documentTitle.parse(
    !ext || extension(name) === ext ? name : name + "." + ext,
  );
}
export async function attach(
  db: Db,
  s: Scope,
  id: string,
  a: Attachment,
  file?: Upload,
) {
  project(s, id, true);
  let url: string | null = null,
    contents: Buffer | null = null,
    title: string;
  if (a.type === "link") {
    const result = httpsLink.safeParse(a.url?.trim());
    allow(
      result.success,
      "Bitte einen gültigen HTTPS-Link ohne Zugangsdaten eingeben.",
      400,
    );
    url = new URL(result.data).href;
    title = documentTitle.parse(a.title?.trim() || new URL(url).hostname);
  } else if (a.type === "text") {
    allow(a.content && a.content.trim(), "Bitte Dokumenttext ergänzen.", 400);
    contents = Buffer.from(a.content, "utf8");
    title = titled(a.title?.trim() || "Notiz", "txt");
  } else {
    allow(file, "Bitte eine Datei auswählen.", 400);
    const data = fileData(file);
    contents = data.bytes;
    title = titled(a.title?.trim() || file.name, data.ext);
  }
  const count = await db.query(
    "SELECT count(*)::int AS n FROM project_document WHERE tenant=$1 AND project=$2",
    [s.t, id],
  );
  allow(
    count.rows[0].n < 100,
    "Pro Maßnahme sind bis zu 100 Anhänge möglich.",
    400,
  );
  await db.query(
    "INSERT INTO project_document(tenant,project,title,url,contents) VALUES($1,$2,$3,$4,$5)",
    [s.t, id, title, url, contents],
  );
  await audit(db, s.t, s.me, url ? "Link ergänzt" : "Datei angehängt", id, {
    title,
  });
  return title;
}
export const documents = Router();
documents.get("/:project", async (req, res) => {
  res.json(
    await transaction(async (db) => {
      const s = await context(db, req);
      const row = project(s, req.params.project);
      return (
        await db.query(
          "SELECT id,title,url,octet_length(contents) AS size,created FROM project_document WHERE tenant=$1 AND project=$2 ORDER BY created DESC",
          [s.t, row.id],
        )
      ).rows;
    }),
  );
});
documents.get("/:project/:file", async (req, res) => {
  const file = await transaction(async (db) => {
    const s = await context(db, req);
    const row = project(s, req.params.project);
    const result = await db.query(
      "SELECT title,contents FROM project_document WHERE tenant=$1 AND project=$2 AND id=$3 AND contents IS NOT NULL",
      [s.t, row.id, z.uuid().parse(req.params.file)],
    );
    allow(result.rowCount);
    return result.rows[0];
  });
  res
    .attachment(file.title)
    .type("application/octet-stream")
    .send(file.contents);
});
documents.post("/:project", async (req, res) => {
  await transaction(async (db) => {
    const s = await context(db, req);
    const row = project(s, req.params.project, true);
    const data = z
      .discriminatedUnion("action", [
        z.object({
          action: z.literal("add"),
          attachment,
          file: upload.optional(),
        }),
        z.object({
          action: z.literal("rename"),
          url: httpsLink.optional(),
          id: z.uuid(),
          title: documentTitle,
        }),
        z.object({ action: z.literal("remove"), id: z.uuid() }),
      ])
      .parse(req.body);
    if (data.action === "add")
      return attach(db, s, row.id, data.attachment, data.file);
    const ids = [s.t, row.id, data.id];
    const entry = (
      await db.query(
        "SELECT title,url FROM project_document WHERE tenant=$1 AND project=$2 AND id=$3",
        ids,
      )
    ).rows[0];
    allow(entry, "Anhang nicht mehr verfügbar.", 404);
    if (data.action === "remove")
      await db.query(
        "DELETE FROM project_document WHERE tenant=$1 AND project=$2 AND id=$3",
        ids,
      );
    else {
      allow(
        !data.url || entry.url,
        "Nur bei Links kann die Adresse geändert werden.",
        400,
      );
      await db.query(
        "UPDATE project_document SET title=$4,url=$5 WHERE tenant=$1 AND project=$2 AND id=$3",
        [
          ...ids,
          titled(data.title, entry.url ? "" : extension(entry.title)),
          data.url ? new URL(data.url).href : entry.url,
        ],
      );
    }
    await audit(
      db,
      s.t,
      s.me,
      data.action === "remove"
        ? "Anhang entfernt"
        : data.url && data.url !== entry.url
          ? "Link geändert"
          : "Anhang umbenannt",
      row.id,
      { title: entry.title },
    );
  });
  res.json({ ok: true });
});
