import { readResponse } from "./stream.ts";
import { Failure, allow } from "./access.ts";
import type { Options } from "../shared/assistant.ts";
import { z } from "zod";

// The catalogue also contains image, audio, fine-tuned and specialist models.
// Rank general-purpose aliases by version, not by upload or snapshot date.
export function catalogue(ids: string[]) {
  const ranked = ids
    .flatMap((id) => {
      const parts =
        /^gpt-([5-9]|[1-9]\d+)(?:\.(\d+))?(?:-([a-z]+))?(-\d{4}-\d{2}-\d{2})?$/.exec(
          id,
        );
      if (!parts) return [];
      const [, major, minor, series = "", date = ""] = parts;
      if (
        [
          "pro",
          "chat",
          "codex",
          "search",
          "preview",
          "audio",
          "realtime",
          "image",
          "latest",
          "instant",
          "transcribe",
        ].includes(series)
      )
        return [];
      const small = ["mini", "nano"].includes(series);
      const family = ["astra", "", "sol", "terra", "luna"].indexOf(series);
      return [
        {
          id,
          major: +major,
          minor: Number(minor || 0),
          family: family === -1 ? 5 : family,
          date,
          small,
        },
      ];
    })
    .sort(
      (a, b) =>
        Number(a.small) - Number(b.small) ||
        b.major - a.major ||
        b.minor - a.minor ||
        a.family - b.family ||
        Number(!!a.date) - Number(!!b.date) ||
        b.date.localeCompare(a.date) ||
        a.id.localeCompare(b.id),
    );
  return {
    models: ranked.map((m) => m.id),
    automatic: ranked.find((m) => !m.small)?.id,
  };
}
export function selected(list: ReturnType<typeof catalogue>, model: string) {
  const id = model === "auto" ? list.automatic : model;
  allow(
    id && list.models.includes(id),
    "Kein passendes Modell verfügbar. Bitte die Modellauswahl in den Einstellungen prüfen.",
    400,
  );
  return id;
}
async function request(
  key: string,
  signal: AbortSignal,
  body?: object,
  emit?: (text: string) => void,
) {
  try {
    const res = await fetch(
      "https://api.openai.com/v1/" + (body ? "responses" : "models"),
      {
        method: body ? "POST" : "GET",
        headers: {
          Authorization: "Bearer " + key,
          "Content-Type": "application/json",
        },
        body: body ? JSON.stringify(body) : undefined,
        signal,
        redirect: "error",
      },
    );
    if (!res.ok) {
      const msg =
        res.status === 401
          ? "Der OpenAI-Schlüssel wurde abgelehnt."
          : res.status === 403
            ? "Der Schlüssel hat keinen Zugriff auf diese Funktion."
            : res.status === 429
              ? "OpenAI-Limit erreicht. Bitte Kontingent prüfen oder später erneut versuchen."
              : res.status === 400 || res.status === 404
                ? "OpenAI unterstützt diese Kombination aus Modell, Werkzeugen und Denktiefe nicht. Bitte Auswahl prüfen."
                : "OpenAI ist gerade nicht erreichbar.";
      throw new Failure(msg, 502);
    }
    if (
      emit &&
      res.body &&
      res.headers.get("content-type")?.includes("text/event-stream")
    )
      return await readResponse(res.body, emit);
    return await res.json();
  } catch (e) {
    if (e instanceof Failure) throw e;
    throw new Failure(
      signal.aborted
        ? "Die Anfrage wurde abgebrochen oder hat zu lange gedauert."
        : "Keine Verbindung zu OpenAI.",
      502,
    );
  }
}
export async function models(key: string, signal: AbortSignal) {
  const list = z
    .object({ data: z.array(z.object({ id: z.string() })) })
    .safeParse(await request(key, signal));
  allow(list.success, "Ungültige Modellliste von OpenAI.", 502);
  return catalogue(list.data.data.map((m) => m.id));
}
const result = z.object({
  status: z.string(),
  output: z.array(z.looseObject({ type: z.string() })),
});
export async function respond(
  key: string,
  model: string,
  effort: Options["effort"],
  signal: AbortSignal,
  params: object,
  emit?: (text: string) => void,
) {
  const response = result.safeParse(
    await request(
      key,
      signal,
      {
        model,
        reasoning: { effort },
        store: false,
        include: ["reasoning.encrypted_content"],
        parallel_tool_calls: false,
        ...params,
        stream: emit ? true : undefined,
      },
      emit,
    ),
  );
  allow(
    response.success && response.data.status === "completed",
    "Die Antwort blieb unvollständig. Bitte die Anfrage eingrenzen.",
    502,
  );
  return response.data.output;
}
export async function connect(
  key: string,
  config: Options,
  signal: AbortSignal,
) {
  const list = await models(key, signal);
  const model = selected(list, config.model);
  const output = await respond(key, model, config.effort, signal, {
    input: "Call ping once.",
    max_output_tokens: 1024,
    tools: [
      {
        type: "function",
        name: "ping",
        parameters: {
          type: "object",
          properties: {},
          additionalProperties: false,
        },
        strict: true,
      },
    ],
    tool_choice: "required",
  });
  allow(
    output.some((o) => o.type === "function_call" && o.name === "ping"),
    "Das Modell unterstützt die benötigten Werkzeuge nicht.",
    400,
  );
  return list;
}
