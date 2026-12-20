import { createParser } from "eventsource-parser";
import { parse } from "partial-json";
import { Failure } from "./access.ts";

// The model streams JSON arguments. Only expose the text of the final answer,
// never reasoning, tool inputs, provisional drafts or raw provider errors.
export async function readResponse(
  body: ReadableStream<Uint8Array>,
  emit: (text: string) => void,
) {
  let answerIndex: number | undefined,
    raw = "",
    sent = "",
    completed: unknown;
  const parser = createParser({
    onEvent({ data }) {
      if (data === "[DONE]") return;
      const event = JSON.parse(data);
      if (event.type === "response.completed") {
        completed = event.response;
        return;
      }
      if (
        event.type === "response.output_item.added" &&
        event.item?.type === "function_call" &&
        event.item.name === "answer"
      ) {
        answerIndex = event.output_index;
        raw = event.item.arguments || "";
      }
      if (
        event.type !== "response.function_call_arguments.delta" ||
        answerIndex === undefined ||
        event.output_index !== answerIndex ||
        typeof event.delta !== "string"
      )
        return;
      raw += event.delta;
      let text;
      try {
        text = parse(raw)?.text;
      } catch {
        return;
      }
      if (
        typeof text !== "string" ||
        text.length > 16000 ||
        !text.startsWith(sent) ||
        text === sent
      )
        return;
      emit(text.slice(sent.length));
      sent = text;
    },
  });
  const reader = body.getReader(),
    decoder = new TextDecoder();
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      parser.feed(decoder.decode(chunk.value, { stream: true }));
    }
    parser.feed(decoder.decode());
    if (!completed)
      throw new Failure("Antwort unterbrochen. Bitte erneut versuchen.", 502);
    return completed;
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
