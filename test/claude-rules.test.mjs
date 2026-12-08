// The instructions Claude follows to transcribe a recipe, checked against what the app accepts.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { test } from "node:test";
import { claudeRules } from "../tools/claude-rules.mjs";

const L = createRequire(import.meta.url)("../src/logic.js");
const doc = claudeRules();
const example = () => {
  const m = doc.match(/```json\n([\s\S]*?)\n```/);
  assert.ok(m, "the json example");
  return m[1];
};

test("the instructions for Claude list every course, aisle and unit the app knows", () => {
  for (const c of L.COURSES) assert.ok(doc.includes(c), c);
  for (const a of L.AISLES) assert.ok(doc.includes(a), a);
  for (const u of Object.keys(L.UNITS)) assert.ok(doc.includes(u), u);
});

test("the example in the instructions is a recipe the app saves, with calculated calories", () => {
  const out = L.readyRecipe(example());
  assert.ok(out && !out.error, "readyRecipe");
  const r = L.normalizeRecipe(Object.assign({}, out, { source: "claude" }), 1);
  assert.equal(r.source, "claude");
  assert.equal(r.ingredients.length, 2);
  const n = L.computeNutrition(r.ingredients, out.ingredients, r.servings);
  assert.ok(n && Number.isFinite(n.kcal) && n.kcal > 0, JSON.stringify(n));
});

test("the instructions keep the transcription rules", () => {
  for (const w of ['"group"', "tutti gli ingredienti", "Non ripetere le dosi", '"circa"', "somma dei tempi di cottura",
    "null solo se la ricetta non prevede cottura", '"grams"', '"eaten"', '"per100"', '"author"', "con la @"]) assert.ok(doc.includes(w), w);
  assert.match(doc, /nomina una fase senza descriverla/);
  assert.match(doc, /seconda cottura/);
  assert.match(doc, /valori sono indicativi/);
});

test('the instructions ask for one json block with "mestolo": 1, errors included', () => {
  assert.match(doc, /\{"mestolo": 1, "title"/);
  assert.match(doc, /\{"mestolo": 1, "error": /);
  assert.match(doc, /Incolla la ricetta di Claude/);
});

test("the instructions cover links and GialloZafferano, and no longer mention Gemini", () => {
  assert.match(doc, /Se ricevi un link/);
  assert.match(doc, /Instagram e Facebook/);
  assert.match(doc, /"GialloZafferano"/);
  assert.doesNotMatch(doc, /gemini/i);
});
