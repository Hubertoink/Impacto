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

import { attachmentSource, researchWeb } from "../server/research.ts";
test("Websuche verwirft unbelegte Links und meldet eine fehlende Suche", async (t) => {
  const run = () =>
    researchWeb(
      "test",
      "gpt-6.3-astra",
      "medium",
      new AbortController().signal,
      "Handbuch",
    );
  const cite = {
    type: "url_citation",
    start_index: 0,
    end_index: 1,
    url: "https://example.org/",
    title: "Handbuch",
  };
  let complete = true;
  let text = "PDF https://example.org/";
  let annotations: object[] = [];
  t.mock.method(globalThis, "fetch", async () =>
    Response.json({
      status: "completed",
      output: [
        { type: "web_search_call", status: complete ? "completed" : "failed" },
        {
          type: "message",
          content: [{ type: "output_text", text, annotations }],
        },
      ],
    }),
  );
  assert.deepEqual((await run()).sources, []);
  annotations = [
    { ...cite, url: "https://user:pass@example.org/" },
    { ...cite, end_index: 999 },
  ];
  assert.deepEqual((await run()).sources, []);
  annotations = [cite];
  text = "KEIN_TREFFER";
  assert.deepEqual((await run()).sources, []);
  complete = false;
  await assert.rejects(run, /Keine Websuche abgeschlossen/);
});

test("Dokumentensuche bevorzugt Direktlinks und lässt unklare Zuordnungen offen", () => {
  const listing = {
    title: "Publikationen",
    url: "https://example.org/katalog",
  };
  const direct = {
    title: "Handbuch",
    url: "https://example.org/handbuch.PDF?src=abc#page=1",
  };
  const other = {
    title: "Weiteres Handbuch",
    url: "https://example.org/zweites.pdf",
  };
  assert.equal(attachmentSource("Handbuch", "", [listing, direct]), direct);
  assert.equal(attachmentSource("Handbuch PDF", "", [listing]), undefined);
  assert.equal(
    attachmentSource("Handbuch PDF", "", [direct, other]),
    undefined,
  );
  assert.equal(
    attachmentSource("Handbuch PDF", "Direktdownload " + other.url, [
      direct,
      other,
    ]),
    other,
  );
  assert.equal(
    attachmentSource("Webseite Publikationen", "", [listing]),
    listing,
  );
});
