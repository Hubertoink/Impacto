import test from "node:test";
import assert from "node:assert/strict";
import { catalogue, selected } from "../server/openai.ts";
test("Modellliste priorisiert aktuelle Standardmodelle und respektiert feste Auswahl", () => {
  const list = catalogue([
    "gpt-6.3-astra",
    "gpt-6.3-astra-2026-10-10",
    "gpt-6.2-sol",
    "gpt-6.3-pro",
    "gpt-7-mini",
    "gpt-image-1",
    "gpt-6-codex",
    "gpt-6.3-sol",
    "gpt-5.5",
  ]);
  assert.equal(selected(list, "auto"), "gpt-6.3-astra");
  assert.equal(selected(list, "gpt-6.2-sol"), "gpt-6.2-sol");
  assert.throws(() => selected(list, "gpt-6.3-pro"));
  assert.throws(() => selected(catalogue(["gpt-7-mini"]), "auto"));
  assert.equal(
    selected(catalogue(["gpt-6.9", "gpt-6.10"]), "auto"),
    "gpt-6.10",
  );
});

import { readResponse } from "../server/stream.ts";
test("Stream trennt Werkzeuge, UTF-8 und Entwürfe vom sichtbaren Text", async () => {
  const event = (v: unknown) => "data: " + JSON.stringify(v) + "\r\n\r\n";
  const begin = (name: string, index: number) =>
    event({
      type: "response.output_item.added",
      output_index: index,
      item: { type: "function_call", name },
    });
  const delta = (delta: string, index = 1) =>
    event({
      type: "response.function_call_arguments.delta",
      output_index: index,
      delta,
    });
  const raw = JSON.stringify({
    text: 'Grüße "Nord"\nund Süd',
    drafts: [{ note: "privat" }],
  });
  const wire =
    begin("detail", 0) +
    delta(raw, 0) +
    begin("answer", 1) +
    delta(raw.slice(0, 14)) +
    delta(raw.slice(14, 22)) +
    delta(raw.slice(22)) +
    event({ type: "response.completed", response: { status: "completed" } });
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const b of Buffer.from(wire)) controller.enqueue(Uint8Array.of(b));
      controller.close();
    },
  });
  const parts: string[] = [];
  assert.deepEqual(await readResponse(body, (t) => parts.push(t)), {
    status: "completed",
  });
  assert.ok(parts.length > 1);
  assert.equal(parts.join(""), JSON.parse(raw).text);
  await assert.rejects(
    readResponse(new Response(begin("answer", 1) + delta(raw)).body!, () => {}),
    /unterbrochen/,
  );
});
