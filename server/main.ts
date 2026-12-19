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
app.listen(5186, process.env.HOST || "127.0.0.1", () =>
  console.log("ImpactO läuft auf Port 5186"),
);
