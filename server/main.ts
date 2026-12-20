import { pool } from "./db.ts";
import { app } from "./app.ts";
import { initialize } from "./seed.ts";
import { setTimeout as wait } from "node:timers/promises";
for (let attempt = 0; ; attempt++) {
  try {
    await initialize();
    break;
  } catch (e) {
    if (attempt >= 30) throw e;
    await wait(2000);
  }
}
async function expireThreads() {
  await pool
    .query("DELETE FROM ai_thread WHERE touched<=now()-interval '14 days'")
    .catch(() => console.error("Chat-Bereinigung fehlgeschlagen"));
}
void expireThreads();
setInterval(expireThreads, 3600000).unref();
app.listen(5186, process.env.HOST || "127.0.0.1", () =>
  console.log("ImpactO läuft auf Port 5186"),
);
