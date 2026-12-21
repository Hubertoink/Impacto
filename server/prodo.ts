import { z } from "zod";
import { rateLimit } from "express-rate-limit";
import { Router } from "express";
import { allow, context, Failure } from "./access.ts";
import { audit, transaction } from "./db.ts";

import { prodoOrigin } from "./prodoConfig.ts";
const command = z
  .object({
    action: z.enum([
      "pair",
      "disconnect",
      "project",
      "board",
      "existing",
      "unlink",
      "refresh",
    ]),
    code: z
      .string()
      .regex(/^[0-9a-f]{32}$/)
      .optional(),
    target: z.uuid().optional(),
    owner: z.uuid().nullable().optional(),
    description: z.boolean().optional(),
    goal: z.boolean().optional(),
    version: z.number().int().optional(),
  })
  .strict();

async function send(origin: string, payload: unknown) {
  try {
    const response = await fetch(origin + "/api/impacto/bridge", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + process.env.PRODO_BRIDGE_KEY,
        "Content-Type": "application/json",
      },
      redirect: "error",
      signal: AbortSignal.timeout(6000),
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      if (response.status === 409)
        throw new Failure(
          "Bereits verknüpft. Bitte die Ansicht aktualisieren.",
          409,
        );
      if (response.status === 400)
        throw new Failure("Eingaben oder Verbindungscode prüfen.", 400);
      if (response.status === 403)
        throw new Failure("Kein Zugriff auf dieses Ziel in ProDo.", 403);
      throw new Error();
    }
    const result = await response.json();
    if (typeof result.connected !== "boolean") throw new Error();
    return { ...result, origin };
  } catch (e) {
    if (e instanceof Failure) throw e;
    throw new Failure("ProDo ist gerade nicht erreichbar.", 503);
  }
}

export const prodo = Router();
prodo.use(
  rateLimit({
    limit: 120,
    windowMs: 60000,
    message: { error: "Bitte kurz warten." },
  }),
);
prodo.all(["/", "/:id", "/:id/options"], async (req, res) => {
  const origin = prodoOrigin();
  allow(origin, "Verbindung nicht eingerichtet.", 404);
  const overview = req.path === "/overview" && req.method === "GET";
  const item =
    !overview && req.params.id ? z.uuid().parse(req.params.id) : undefined;
  const post = req.method === "POST";
  allow(post || req.method === "GET");
  const input = post ? command.parse(req.body) : undefined;
  const action = overview
    ? "overview"
    : (input?.action ??
      (!item ? "status" : req.path.endsWith("/options") ? "options" : "read"));
  allow(
    !!item === !["status", "pair", "disconnect", "overview"].includes(action),
  );
  if (action === "pair") allow(input?.code, "Code fehlt.", 400);
  if (["existing", "board", "refresh", "unlink"].includes(action))
    allow(input?.target, "Ziel fehlt.", 400);
  // Only derive identity, permissions and measure content from the local session.
  // Never hold the tenant lock across the remote request.
  const visible = new Set<string>();
  const payload = await transaction(async (db) => {
    const s = await context(db, req);
    const identity = { tenant: s.t, person: s.me, action };
    if (overview) {
      for (const row of s.items)
        if (row.kind === "project" && !row.archived) visible.add(row.id);
      return identity;
    }
    if (!item) return { ...identity, code: input?.code };
    const row = s.items.find((r) => r.id === item && r.kind === "project");
    allow(row && s.access[row.unit]);
    if (action !== "read") {
      s.write(row.unit);
      allow(!row.archived || action === "unlink");
      if (post)
        allow(
          input?.version === row.version,
          "Die Maßnahme wurde geändert. Bitte neu laden.",
          409,
        );
    }
    const goal =
      s.items.find((x) => row.links.includes(x.id) && x.kind === "goal") ||
      s.items.find(
        (x) =>
          row.links.includes(x.id) && ["objective", "impact"].includes(x.kind),
      );
    const details =
      post && action !== "unlink"
        ? {
            title: row.title,
            period: row.period,
            due: row.data.due || null,
            owner: input?.owner ?? null,
            description: input?.description ? row.data.description || "" : "",
            goal: input?.goal ? goal?.title || "" : "",
          }
        : undefined;
    return { ...identity, item, target: input?.target, details };
  });
  const result = await send(origin, payload);
  if (overview) {
    const totals = result.connected ? (result.totals ?? {}) : {};
    res.json({
      totals: Object.fromEntries(
        Object.entries(totals).filter(([id]) => visible.has(id)),
      ),
    });
    return;
  }
  if (post) {
    allow(
      result.connected || action === "disconnect",
      "Bitte zuerst verbinden.",
      409,
    );
    allow(!result.restricted);
    await transaction((db) =>
      audit(
        db,
        payload.tenant,
        payload.person,
        "ProDo · " + action,
        item || payload.person,
        {},
      ),
    );
  }
  res.json(result);
});
