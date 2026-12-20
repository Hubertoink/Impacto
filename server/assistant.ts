import { attachmentSource, researchWeb } from "./research.ts";
import { attach } from "./documents.ts";
import { upload } from "../shared/documents.ts";
import { derive } from "../shared/workspace.ts";
import { Router, type Request } from "express";
import { rateLimit } from "express-rate-limit";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { z } from "zod";
import { context, allow, Failure, type Scope } from "./access.ts";
import { transaction, tokenHash, type Db, audit } from "./db.ts";
import { change, save } from "./items.ts";
import {
  options,
  research,
  searchQuery,
  sourceLink,
  followup,
  defaults,
  selection,
  draft,
  type Options,
  type Answer,
  type Selection,
} from "../shared/assistant.ts";
import { connect, models, respond, selected } from "./openai.ts";
import { finalTool, instructions, workspaceTools } from "./aiTools.ts";

const master = () => Buffer.from(process.env.IMPACTO_AI_KEY || "", "base64");
function secret(s: Scope, value: string, encrypt = false) {
  const key = master();
  allow(
    key.length === 32,
    "Der Server benötigt einen gültigen IMPACTO_AI_KEY.",
    503,
  );
  const aad = Buffer.from(s.t + ":" + s.me);
  if (encrypt) {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", key, iv);
    cipher.setAAD(aad);
    return Buffer.concat([
      iv,
      cipher.update(value, "utf8"),
      cipher.final(),
      cipher.getAuthTag(),
    ]).toString("base64");
  }
  try {
    const data = Buffer.from(value, "base64"),
      decipher = createDecipheriv("aes-256-gcm", key, data.subarray(0, 12));
    decipher.setAAD(aad);
    decipher.setAuthTag(data.subarray(-16));
    return Buffer.concat([
      decipher.update(data.subarray(12, -16)),
      decipher.final(),
    ]).toString();
  } catch {
    throw new Failure("Schlüssel bitte erneut hinterlegen.", 409);
  }
}
type Config = { secret: string; revision: string; options: Options };
const owner = (s: Scope) => [s.t, s.me];
async function settings(db: Db, s: Scope) {
  return (
    await db.query<Config>(
      "SELECT * FROM ai_settings WHERE tenant=$1 AND person=$2",
      owner(s),
    )
  ).rows.at(0);
}
const keyInput = z
  .string()
  .trim()
  .regex(/^[!-~]{12,500}$/)
  .optional();
function getKey(s: Scope, c?: Config, key?: string) {
  if (key) return key;
  allow(c, "Bitte zuerst einen Schlüssel hinterlegen.", 409);
  return secret(s, c.secret);
}
function permissions(s: Scope) {
  return tokenHash(JSON.stringify(Object.entries(s.access).sort()));
}
type Stored = {
  id: string;
  context: { filter: Selection; access: string; items: string[] };
  messages: Answer[];
};
function readable(s: Scope, c: Stored["context"]) {
  const ids = new Set(s.items.filter((i) => !i.archived).map((i) => i.id));
  return c.access === permissions(s) && c.items.every((id) => ids.has(id));
}
async function thread(db: Db, s: Scope, id: string) {
  const row = (
    await db.query<Stored>(
      "SELECT * FROM ai_thread WHERE tenant=$1 AND person=$2 AND id=$3 AND touched>now()-interval '14 days'",
      [...owner(s), id],
    )
  ).rows[0];
  allow(
    row && readable(s, row.context),
    "Dieser Chat ist nicht mehr verfügbar. Bitte neu starten.",
    409,
  );
  return row;
}
const expose = (t: Stored) => ({
  id: t.id,
  filter: t.context.filter,
  messages: t.messages,
});
const assistant = Router();
export { assistant };
assistant.use(
  rateLimit({
    limit: 40,
    windowMs: 60000,
    message: { error: "Bitte kurz warten und erneut versuchen." },
  }),
);
assistant.get("/settings", async (req, res) => {
  res.json(
    await transaction(async (db) => {
      const s = await context(db, req),
        c = await settings(db, s);
      return {
        ready: master().length === 32,
        configured: !!c,
        options: c?.options ?? defaults,
        revision: c?.revision,
      };
    }),
  );
});
assistant.post("/remove", async (req, res) => {
  await transaction(async (db) => {
    const s = await context(db, req);
    await db.query(
      "DELETE FROM ai_settings WHERE tenant=$1 AND person=$2",
      owner(s),
    );
    await audit(db, s.t, s.me, "KI-Verbindung entfernt", s.me, {});
  });
  res.json({ ok: true });
});
assistant.post(["/models", "/settings"], async (req, res) => {
  const { key, revision, config } = z
    .object({
      key: keyInput,
      revision: z.uuid().optional(),
      config: options.optional(),
    })
    .parse(req.body);
  const { s, c } = await transaction(async (db) => {
    const s = await context(db, req);
    return { s, c: await settings(db, s) };
  });
  const apiKey = getKey(s, c, key);
  const signal = AbortSignal.timeout(45000);
  if (req.path === "/models")
    return void res.json(await models(apiKey, signal));
  allow(
    revision === c?.revision && config,
    "Einstellungen haben sich geändert. Bitte neu öffnen.",
    409,
  );
  const encrypted = secret(s, apiKey, true);
  const list = await connect(apiKey, config, signal);
  await transaction(async (db) => {
    const next = await context(db, req);
    allow(
      next.me === s.me && (await settings(db, next))?.revision === revision,
      "Einstellungen haben sich geändert.",
      409,
    );
    await db.query(
      `INSERT INTO ai_settings(tenant,person,secret,options) VALUES($1,$2,$3,$4)
 ON CONFLICT(tenant,person) DO UPDATE SET secret=$3,options=$4,revision=gen_random_uuid()`,
      [...owner(s), encrypted, config],
    );
    if (
      c &&
      ((c.options.names && !config.names) || (c.options.notes && !config.notes))
    )
      await db.query(
        "DELETE FROM ai_thread WHERE tenant=$1 AND person=$2",
        owner(s),
      );
    await audit(db, s.t, s.me, "KI-Verbindung gespeichert", s.me, {
      model: config.model,
    });
  });
  res.json(list);
});
assistant.get("/history", async (req, res) => {
  res.json(
    await transaction(async (db) => {
      const s = await context(db, req);
      allow(s.state.aiEnabled);
      if (req.query.id)
        return expose(await thread(db, s, z.uuid().parse(req.query.id)));
      const { rows } = await db.query(
        "SELECT id,context,left(messages->0->>'question',100) AS title FROM ai_thread WHERE tenant=$1 AND person=$2 AND touched>now()-interval '14 days' ORDER BY touched DESC LIMIT 40",
        owner(s),
      );
      return rows
        .filter((r) => readable(s, r.context))
        .map(({ id, title }) => ({ id, title }));
    }),
  );
});
assistant.post("/delete", async (req, res) => {
  await transaction(async (db) => {
    const s = await context(db, req);
    await db.query(
      "DELETE FROM ai_thread WHERE tenant=$1 AND person=$2 AND id=$3",
      [...owner(s), z.uuid().parse(req.body.id)],
    );
  });
  res.json({ ok: true });
});
const chat = z.object({
  id: z.uuid().optional(),
  count: z.int().min(0).max(19),
  filter: selection,
  question: z.string().trim().min(1).max(5000),
  page: z.string().max(80),
  focus: z.uuid().optional(),
  hasFile: z.boolean().optional(),
  web: z.object({ approved: z.literal(true), query: searchQuery }).optional(),
});
const args = z.object({
  text: z.string().trim().min(1).max(16000),
  research: research.nullish(),
  sources: z.array(z.string()).default([]),
  chart: z.array(z.string()).default([]),
  followups: z.array(followup).max(4).optional(),
  drafts: z.array(z.unknown()).max(12).default([]),
});
async function ask(
  s: Scope,
  c: Config,
  q: z.infer<typeof chat>,
  prior: Answer[],
  signal: AbortSignal,
  emit?: (text: string) => void,
): Promise<Answer> {
  const key = getKey(s, c),
    { effort } = c.options;
  const model =
    c.options.model === "auto"
      ? selected(await models(key, signal), "auto")
      : c.options.model;
  const tools = workspaceTools(s.state, q.filter, c.options);
  if (q.web) {
    const proposal = prior.at(-1)?.research;
    allow(proposal, "Bitte zuerst die Websuche vorbereiten.", 409);
    const { query } = q.web;
    const { text, sources } = await researchWeb(
      key,
      model,
      effort,
      signal,
      query,
    );
    const project = proposal.project;
    const preferred = attachmentSource(query, text, sources);
    const drafts =
      project && sources.length
        ? tools.prepare([
            {
              action: "attach",
              ref: project,
              kind: "project",
              attachment: preferred
                ? sourceLink(preferred)
                : { type: "link", url: "" },
            },
          ])
        : [];
    return {
      question: "Websuche · " + query,
      text,
      model,
      sources: project && tools.visible(project) ? [project] : [],
      chart: [],
      web: { query, sources },
      drafts,
    };
  }
  const input: unknown[] = [
    ...prior.slice(-4).flatMap((a) => [
      { role: "user", content: a.question },
      {
        role: "assistant",
        content: JSON.stringify({
          answer: a.web ? "Websuche abgeschlossen" : a.text,
          webSources: a.web?.sources,
          research: a.research,
          followups: a.followups,
          sources: a.sources,
          drafts: a.drafts.map(({ attachment, ...rest }) => ({
            ...rest,
            attachment: attachment?.type,
          })),
          applied: a.applied,
        }).slice(0, 6000),
      },
    ]),
    {
      role: "user",
      content: JSON.stringify({
        today: new Date().toISOString().slice(0, 10),
        page: q.page,
        period: q.filter.period,
        focus: q.focus ? tools.focus(q.focus) : undefined,
        overview: tools.overview,
        question: q.question,
        hasFile: q.hasFile,
      }),
    },
  ];
  try {
    const available = await tools.start();
    for (let n = 0; n < 6; n++) {
      const output = await respond(
        key,
        model,
        effort,
        signal,
        {
          instructions,
          input,
          tools: [...available, finalTool],
          tool_choice:
            n === 5 ? { type: "function", name: "answer" } : "required",
          max_output_tokens: 6000,
        },
        emit,
      );
      const fn = output.find((t) => t.type === "function_call");
      allow(
        fn && typeof fn.arguments === "string" && typeof fn.name === "string",
        "Keine verwertbare Antwort erhalten.",
        502,
      );
      let data;
      try {
        data = JSON.parse(fn.arguments);
      } catch {
        throw new Failure("Fehlerhafte Antwort. Bitte erneut versuchen.", 502);
      }
      if (fn.name === "answer") {
        const a = args.safeParse(data);
        allow(
          a.success,
          "Entwurf unvollständig. Bitte Anfrage eingrenzen.",
          502,
        );
        const ids = (list: string[], n: number) =>
          [...new Set(list.filter(tools.visible))].slice(0, n);
        const search = a.data.research;
        if (
          search?.project &&
          !s.items.some(
            (i) =>
              i.kind === "project" &&
              i.id === search.project &&
              tools.visible(i.id),
          )
        )
          delete search.project;
        const drafts = search ? [] : tools.prepare(a.data.drafts);
        const provided = new Set([
          ...prior.flatMap(
            (m) => m.web?.sources.map((source) => source.url) ?? [],
          ),
          ...[...prior.map((m) => m.question), q.question].flatMap((input) =>
            (input.match(/https:\/\/[^\s<>"„“]+/gi) ?? []).flatMap((url) => [
              url,
              url.replace(/[).,!?]+$/, ""),
            ]),
          ),
        ]);
        const safeDrafts = drafts.filter((d) => {
          if (d.attachment?.type !== "link") return true;
          const url = d.attachment.url;
          return !!url && provided.has(url);
        });
        return {
          question: q.question,
          text:
            a.data.text +
            (!search && safeDrafts.length < a.data.drafts.length
              ? "\n\nEinige Entwürfe fehlen wegen unklarer Zuordnung, fehlender Rechte oder unbelegter Links."
              : ""),
          model,
          followups: search ? undefined : a.data.followups,
          research: search ?? undefined,
          sources: ids(a.data.sources, 16),
          chart: ids(a.data.chart, 8),
          drafts: safeDrafts,
        };
      }
      input.push(...output, {
        type: "function_call_output",
        call_id: fn.call_id,
        output: await tools.call(fn.name, data),
      });
    }
    throw new Failure("Bitte Frage weiter eingrenzen.", 502);
  } finally {
    await tools.close();
  }
}
async function session(db: Db, req: Request, q: z.infer<typeof chat>) {
  const s = await context(db, req),
    c = await settings(db, s);
  allow(c && s.state.aiEnabled, "Keine KI-Verbindung eingerichtet.", 409);
  const old = q.id ? await thread(db, s, q.id) : undefined;
  if (q.web)
    allow(
      old?.messages.at(-1)?.research,
      "Diese Websuche ist nicht mehr offen.",
      409,
    );
  allow(
    (old?.messages.length ?? 0) === q.count &&
      (!old ||
        JSON.stringify(selection.parse(old.context.filter)) ===
          JSON.stringify(q.filter)),
    "Bitte Chat neu öffnen.",
    409,
  );
  return { s, c, old };
}
assistant.post(
  "/chat",
  rateLimit({
    limit: 10,
    windowMs: 60000,
    message: { error: "Bitte vor der nächsten Frage kurz warten." },
  }),
  async (req, res) => {
    const q = chat.parse(req.body);
    const controller = new AbortController();
    res.on("close", () => controller.abort());
    const signal = AbortSignal.any([
      controller.signal,
      AbortSignal.timeout(120000),
    ]);
    const { s, c, old } = await transaction((db) => session(db, req, q));
    const scope = {
      filter: q.filter,
      access: permissions(s),
      items: [
        ...new Set([
          ...(old?.context.items ?? []),
          ...derive(s.state, q.filter).filtered.map((i) => i.id),
        ]),
      ],
    };
    const stream = req.get("accept") === "application/x-ndjson";
    const send = (event: object) => {
      if (!res.destroyed) res.write(JSON.stringify(event) + "\n");
    };
    if (stream) {
      res.set({
        "Content-Type": "application/x-ndjson; charset=utf-8",
        "Cache-Control": "no-store, no-transform",
        "X-Accel-Buffering": "no",
      });
      res.flushHeaders();
    }
    try {
      const answer = await ask(
        s,
        c,
        q,
        old?.messages ?? [],
        signal,
        stream ? (delta) => send({ delta }) : undefined,
      );
      const result = await transaction(async (db) => {
        const next = await session(db, req, q);
        allow(
          !signal.aborted &&
            next.c.revision === c.revision &&
            readable(next.s, scope),
          "Verbindung oder Berechtigungen geändert. Bitte neu starten.",
          409,
        );
        const messages = [...(next.old?.messages ?? []), answer];
        const params = [...owner(s), scope, JSON.stringify(messages)];
        const row = await db.query<Stored>(
          q.id
            ? "UPDATE ai_thread SET context=$3,messages=$4,touched=now() WHERE tenant=$1 AND person=$2 AND id=$5 RETURNING *"
            : "INSERT INTO ai_thread(tenant,person,context,messages) VALUES($1,$2,$3,$4) RETURNING *",
          q.id ? [...params, q.id] : params,
        );
        return expose(row.rows[0]);
      });
      if (stream) {
        send({ thread: result });
        res.end();
      } else res.json(result);
    } catch (e) {
      if (!stream) throw e;
      send({
        error:
          e instanceof Failure
            ? e.message
            : "Antwort nicht verfügbar. Bitte erneut versuchen.",
      });
      res.end();
    }
  },
);

assistant.post("/apply", async (req, res) => {
  const { id, index, rows, file } = z
    .object({
      id: z.uuid(),
      index: z.int().nonnegative(),
      file: upload.optional(),
      rows: z
        .array(draft.extend({ unit: z.uuid() }))
        .min(1)
        .max(12),
    })
    .parse(req.body);
  const result = await transaction(async (db) => {
    const s = await context(db, req);
    allow(s.state.aiEnabled);
    const chat = await thread(db, s, id);
    const answer = chat.messages[index];
    allow(
      answer && !answer.applied,
      "Dieser Entwurf wurde schon übernommen oder ist nicht verfügbar.",
      409,
    );
    const created = new Map<string, string>();
    answer.actions = [];
    allow(
      rows.filter((r) => r.attachment?.type === "file").length <= 1,
      "Bitte je Anfrage eine Datei zuordnen.",
      400,
    );
    for (const row of rows) {
      const d = answer.drafts.find(
        (r) =>
          r.ref === row.ref && r.kind === row.kind && r.action === row.action,
      );
      allow(
        d &&
          !created.has(d.ref) &&
          d.parent === row.parent &&
          d.attachment?.type === row.attachment?.type,
        "Bitte Entwurf prüfen.",
        400,
      );
      if (row.action === "create") {
        const parent = row.parent && (created.get(row.parent) ?? row.parent);
        const numeric = ["kpi", "kr"].includes(row.kind);
        const data = {
          description: row.note,
          ...(numeric
            ? {
                baseline: row.baseline,
                target: row.target,
                measure: row.measure,
              }
            : {}),
        };
        const { id } = await save(db, s, {
          title: row.title,
          kind: row.kind,
          period: chat.context.filter.period,
          owner: s.me,
          unit: row.unit,
          status: "Offen",
          data,
          links: parent ? [parent] : [],
        });
        created.set(d.ref, id);
        // Subsequent rows may link to this parent within the same transaction.
        s.items.push({
          id,
          kind: row.kind,
          unit: row.unit,
          archived: false,
        } as Scope["items"][number]);
      } else {
        const item = s.items.find((i) => i.id === d.ref);
        allow(
          item && item.version === d.version,
          "Eintrag wurde zwischenzeitlich geändert. Bitte neu anfragen.",
          409,
        );
        if (row.action === "check") {
          const numeric = item.kind !== "objective" && !item.data.qualitative;
          await change(db, s, item.id, "check", {
            version: d.version,
            status: row.status ?? item.status,
            value: numeric ? row.value : null,
            confidence: item.data.confidence ?? null,
            note: row.note ?? "",
          });
        } else if (row.action === "edit") {
          await save(
            db,
            s,
            {
              ...item,
              title: row.title ?? item.title,
              data: {
                ...item.data,
                description: row.note ?? item.data.description,
              },
            },
            item,
          );
        }
        created.set(d.ref, item.id);
      }
      const resultId = created.get(d.ref)!;
      const name = row.attachment
        ? await attach(db, s, resultId, row.attachment, file)
        : undefined;
      answer.actions.push({ id: resultId, action: d.action, attachment: name });
    }
    answer.applied = [...created.values()];
    await db.query(
      "UPDATE ai_thread SET messages=$1 WHERE tenant=$2 AND person=$3 AND id=$4",
      [JSON.stringify(chat.messages), s.t, s.me, id],
    );
    await audit(db, s.t, s.me, "KI-Entwurf übernommen", id, {
      items: answer.applied,
    });
    return expose(chat);
  });
  res.json(result);
});
