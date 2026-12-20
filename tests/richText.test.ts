import test from "node:test";
import assert from "node:assert/strict";
import {
  readDescription,
  schema,
  writeDescription,
} from "../shared/richText.ts";

test("Bestehende Beschreibungen werden inklusive markierter Leerzeichen gelesen", () => {
  const doc = readDescription("**Nikolas Häfner **\n\n- _Ergebnis_");
  assert.equal(doc.child(0).textContent, "Nikolas Häfner ");
  assert.equal(doc.child(0).firstChild?.marks[0].type.name, "bold");
  assert.equal(doc.child(1).textContent, "");
  assert.equal(doc.child(2).type.name, "bullet");
  assert.equal(doc.child(2).firstChild?.marks[0].type.name, "italic");
  assert.ok(doc.eq(readDescription(writeDescription(doc))));
});

test("Überschrift, kombinierte Stile, Listen und wörtliche Sonderzeichen bleiben erhalten", () => {
  const bold = schema.marks.bold.create(),
    italic = schema.marks.italic.create();
  const doc = schema.node("doc", null, [
    schema.node("heading", null, [schema.text("Beteiligung")]),
    schema.node("paragraph", null, [
      schema.text("Ziele ", [bold]),
      schema.text("gemeinsam", [bold, italic]),
      schema.text(" entwickeln", [italic]),
    ]),
    schema.node("bullet", null, [schema.text("Plan_A_B & **Text**")]),
    schema.node("paragraph", null, [schema.text("## Entwurf")]),
    schema.node("paragraph", null, [schema.text("- keine Liste")]),
  ]);
  assert.ok(doc.eq(readDescription(writeDescription(doc))));
});
