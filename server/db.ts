import pg from "pg";
import { randomBytes, scrypt, timingSafeEqual, createHash } from "node:crypto";
import { promisify } from "node:util";
export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
export type Db = pg.PoolClient;
export async function transaction<T>(work: (db: Db) => Promise<T>) {
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    const value = await work(db);
    await db.query("COMMIT");
    return value;
  } catch (e) {
    await db.query("ROLLBACK");
    throw e;
  } finally {
    db.release();
  }
}
export const tokenHash = (v: string) =>
  createHash("sha256").update(v).digest("hex");
const derive = promisify(scrypt);
export async function password(
  text: string,
  salt = randomBytes(16).toString("hex"),
) {
  const key = (await derive(text, salt, 64)) as Buffer;
  return salt + ":" + key.toString("hex");
}
export async function matches(text: string, stored: string) {
  const key = await password(text, stored.split(":")[0]);
  return timingSafeEqual(Buffer.from(key), Buffer.from(stored));
}
export async function audit(
  db: Db,
  tenant: string,
  actor: string,
  action: string,
  subject: string,
  snapshot: unknown,
) {
  await db.query(
    "INSERT INTO audit(tenant,actor,action,subject,snapshot) VALUES($1,$2,$3,$4,$5)",
    [tenant, actor, action, subject, snapshot],
  );
}
