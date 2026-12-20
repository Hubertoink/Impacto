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
