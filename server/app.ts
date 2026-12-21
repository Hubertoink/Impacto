import { attachment, upload } from "../shared/documents.ts";
import { attach, documents } from "./documents.ts";
import { prodo } from "./prodo.ts";
import { assistant } from "./assistant.ts";
import { searchPhotos } from "./photos.ts";
import express from "express";
import { rateLimit } from "express-rate-limit";
import helmet from "helmet";
import { avatar } from "../shared/domain.ts";
import { z } from "zod";
import { randomBytes } from "node:crypto";
import { transaction, tokenHash, matches, audit, password } from "./db.ts";
import { Failure, allow, context, cookie, type Scope } from "./access.ts";
import { planning } from "./planning.ts";
import { importOrgado } from "./orgado.ts";
import { importStato } from "./stato.ts";
import { administer } from "./admin.ts";
import { save, change } from "./items.ts";
const planJSON = express.json({ limit: "15mb" }),
  normalJSON = express.json({ limit: "1mb" });
const dummy = await password(randomBytes(32).toString("hex"));
export const app = express();
const origin = process.env.APP_ORIGIN || "http://localhost:5186";
const secure = origin.startsWith("https://");
const demo = process.env.ENABLE_DEMO === "true" && !secure;
if (secure) app.set("trust proxy", 1);
app.use(
  helmet({
    strictTransportSecurity: secure
      ? { includeSubDomains: false, maxAge: 86400 }
      : false,
    contentSecurityPolicy: {
      directives: {
        "upgrade-insecure-requests": secure ? [] : null,
        "img-src": [
          "'self'",
          "data:",
          "https://images.pexels.com",
          "https://images.unsplash.com",
          "https://cdn.pixabay.com",
        ],
        "frame-ancestors": ["'none'"],
      },
    },
  }),
);
// Only static OrgadO modules may be read by the opaque sandbox. The main
// application and every API response keep their original framing policy.
app.use("/orgado", (req, res, next) => {
  res.set(
    "Content-Security-Policy",
    "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; frame-ancestors 'self'; base-uri 'none'; form-action 'none'",
  );
  res.set("X-Frame-Options", "SAMEORIGIN");
  res.set("Cross-Origin-Resource-Policy", "cross-origin");
  res.set("Access-Control-Allow-Origin", "*");
  next();
});
app.use(
  "/api",
  (req, res, next) => {
    res.set("Cache-Control", "no-store");
    if (req.method !== "GET") {
      const from = req.get("Origin");
      allow(
        req.is("application/json") &&
          req.get("X-ImpactO") === "1" &&
          (!from ||
            from === origin ||
            (!secure && from === "http://localhost:5187")),
        "Ungültige Anfrage.",
      );
    }
    next();
  },
  (req, res, next) =>
    (req.path === "/org-planning" ||
      req.path === "/ai/apply" ||
      req.path === "/items" ||
      /^\/items\/[^/]+\/edit$/.test(req.path) ||
      req.path.startsWith("/documents/")
      ? planJSON
      : normalJSON)(req, res, next),
);
app.get("/api/config", (req, res) =>
  res.json({ demo, session: !!req.headers.cookie?.match(/(?:^|; *)impacto=/) }),
);
app.post(
  "/api/login",
  rateLimit({
    limit: 25,
    windowMs: 600000,
    message: { error: "Zu viele Anmeldungen. Bitte später erneut versuchen." },
  }),
  async (req, res) => {
    const info = z
      .object({
        demo: z.boolean().optional(),
        slug: z.string().max(64).optional(),
        email: z.string().max(254).optional(),
        password: z.string().max(128).optional(),
      })
      .parse(req.body);
    const local = demo && info.demo;
    const token = randomBytes(32).toString("hex");
    await transaction(async (db) => {
      const p = (
        await db.query(
          "SELECT a.* FROM account a JOIN tenant t ON t.id=a.tenant WHERE t.slug=$1 AND a.email=$2 AND a.active AND t.active",
          [
            local ? "demo" : info.slug?.trim().toLowerCase(),
            local ? "demo@impacto.local" : info.email?.trim().toLowerCase(),
          ],
        )
      ).rows[0];
      const valid =
        local || (await matches(info.password || "", p?.password || dummy));
      allow(p && valid, "Mandant, E-Mail oder Passwort stimmt nicht.", 401);
      await db.query("DELETE FROM session WHERE expires<=now() OR token=$1", [
        cookie(req),
      ]);
      await db.query(
        "INSERT INTO session VALUES($1,$2,now()+interval '8 hours')",
        [tokenHash(token), p.id],
      );
      await audit(db, p.tenant, p.id, "Angemeldet", p.id, {});
    });
    res
      .cookie("impacto", token, {
        httpOnly: true,
        secure,
        sameSite: "lax",
        maxAge: 28800000,
      })
      .json({ ok: true });
  },
);
app.post("/api/logout", async (req, res) => {
  await transaction((db) =>
    db.query("DELETE FROM session WHERE token=$1", [cookie(req)]),
  );
  res.clearCookie("impacto").json({ ok: true });
});
app.post(
  "/api/photos",
  rateLimit({
    limit: 20,
    windowMs: 60000,
    message: { error: "Bitte vor der nächsten Bildsuche kurz warten." },
  }),
  async (req, res) => {
    await transaction(async (db) => {
      const s = await context(db, req);
      allow(
        Object.values(s.access).some(
          (role) => role === "admin" || role === "manager",
        ),
      );
    });
    res.json(await searchPhotos(req.body));
  },
);
app.use("/api/prodo", prodo);
app.use("/api/documents", documents);
app.use("/api/ai", assistant);
app.use("/api", async (req, res) => {
  const result = await transaction(async (db) => {
    if (req.method === "GET")
      await db.query(
        "SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY",
      );
    const s: Scope = await context(db, req);
    const [, resource, id, mode, extra] = req.path.split("/");
    allow(!extra);
    if (req.method === "GET") {
      if (req.path === "/org-planning") return planning(db, s, "read");
      if (resource === "state") return s.state;
      if (resource === "history") {
        const item = s.items.find((r) => r.id === id);
        allow(item && s.access[item.unit]);
        const rows = (
          await db.query(
            "SELECT at,action,actor,snapshot FROM audit WHERE tenant=$1 AND subject=$2 ORDER BY at DESC",
            [s.t, id],
          )
        ).rows;
        return rows
          .filter((r) => s.access[r.snapshot.unit])
          .map((r) => ({
            ...r,
            snapshot: {
              ...r.snapshot,
              extraUnits: r.snapshot.extraUnits?.filter(
                (id: string) => s.access[id],
              ),
              links: r.snapshot.links?.filter((key: string) =>
                s.items.some((x) => x.id === key),
              ),
            },
          }));
      }
      if (resource === "audit" && s.admin)
        return (
          await db.query(
            "SELECT at,actor,action,subject FROM audit WHERE tenant=$1 ORDER BY at DESC LIMIT 200",
            [s.t],
          )
        ).rows;
    }
    if (req.method === "POST") {
      if (req.path === "/org-planning")
        return planning(db, s, "save", req.body);
      if (
        req.path === "/org-planning/preview" ||
        req.path === "/org-planning/apply"
      )
        return planning(db, s, id, req.body);
      if (req.path === "/integrations/orgado")
        return importOrgado(db, s, req.body);
      if (req.path === "/integrations/stato")
        return importStato(db, s, req.body);
      if (resource === "items") {
        const result = id
          ? await change(db, s, id, mode, req.body)
          : await save(db, s, req.body);
        if (
          req.body.kind === "project" &&
          (!id || mode === "edit") &&
          req.body.additions?.length
        ) {
          const additions = z
            .array(z.object({ attachment, file: upload.optional() }))
            .max(2)
            .parse(req.body.additions);
          const current = await context(db, req);
          for (const a of additions)
            await attach(db, current, id || result.id, a.attachment, a.file);
        }
        return result;
      }
      if (resource === "admin") return administer(db, s, id, req.body);
      if (resource === "avatar") {
        const image = avatar.parse(req.body.avatar);
        await db.query(
          "UPDATE account SET avatar=$3 WHERE tenant=$1 AND id=$2",
          [s.t, s.me, image],
        );
        await audit(db, s.t, s.me, "Profilbild geändert", s.me, {});
        return { ok: true };
      }
      if (resource === "password") {
        const data = z
          .object({
            current: z.string().max(128),
            next: z.string().min(14).max(128),
          })
          .parse(req.body);
        const old = (
          await db.query(
            "SELECT password FROM account WHERE id=$1 AND tenant=$2",
            [s.me, s.t],
          )
        ).rows[0];
        allow(
          await matches(data.current, old.password),
          "Aktuelles Passwort stimmt nicht.",
        );
        await db.query(
          "UPDATE account SET password=$1 WHERE tenant=$2 AND id=$3",
          [await password(data.next), s.t, s.me],
        );
        await db.query("DELETE FROM session WHERE person=$1 AND token<>$2", [
          s.me,
          cookie(req),
        ]);
        await audit(db, s.t, s.me, "Passwort geändert", s.me, {});
        return { ok: true };
      }
    }
    throw new Failure("Unbekannte Route", 404);
  });
  res.json(result);
});
app.use(express.static("dist", { etag: true }));
const errors: express.ErrorRequestHandler = (e, req, res, next) => {
  if (e instanceof Failure)
    return void res.status(e.status).json({ error: e.message });
  if (e instanceof z.ZodError)
    return void res.status(400).json({
      error:
        e.issues[0].code === "custom"
          ? e.issues[0].message
          : "Eingaben prüfen. Pflichtfelder und gültige Werte erforderlich.",
    });
  if (e.code === "23505")
    return void res
      .status(409)
      .json({ error: "Dieser Eintrag ist bereits vergeben." });
  if (e.code === "23503")
    return void res
      .status(409)
      .json({ error: "Es bestehen Verknüpfungen zu weiteren Einträgen." });
  if (e.status === 400 || e.status === 413 || e.code === "22P02")
    return void res.status(400).json({ error: "Ungültige Daten." });
  console.error("Request error", e.code || e.name);
  res.status(500).json({ error: "Interner Fehler. Bitte erneut versuchen." });
};
app.use(errors);
