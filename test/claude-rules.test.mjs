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
  assert.equal(r.ingredients.length, out.ingredients.length);
  const n = L.computeNutrition(r.ingredients, out.ingredients, r.servings);
  assert.ok(n && Number.isFinite(n.kcal) && n.kcal > 0, JSON.stringify(n));
});

test("the instructions keep the transcription rules", () => {
  for (const w of ['"group"', "tutti gli ingredienti", "Non ripetere le dosi", '"circa"', "somma dei tempi di cottura",
    "null solo se la ricetta non prevede cottura", '"grams"', '"eaten"', '"per100"', '"author"', "con la @",
    '"sugars"', '"fiber"', '"salt"', "sodio × 2,5", "acqua di cottura", "compreso quello aggiunto in cucina"]) assert.ok(doc.includes(w), w);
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

test("the example uses every ingredient it lists, lists what its steps use, and its nutrition matches its values", () => {
  const out = JSON.parse(example());
  const steps = out.steps.join(" ").toLowerCase();
  for (const i of out.ingredients) assert.ok(steps.includes(i.name.split(" ")[0]), "unused: " + i.name);
  for (const w of ["olio", "burro", "sale", "acqua", "pepe"]) {
    if (steps.includes(w)) assert.ok(out.ingredients.some((i) => i.name.includes(w)), "not listed: " + w);
  }
  const r = L.normalizeRecipe(Object.assign({}, out, { source: "claude" }), 1);
  const n = L.computeNutrition(r.ingredients, out.ingredients, r.servings);
  assert.ok(Math.abs(n.kcal - out.nutrition.kcal) <= out.nutrition.kcal * 0.05, n.kcal + " vs " + out.nutrition.kcal);
});

test("a link that does not open gets its error inside the json block, and the block is never an artifact", () => {
  assert.match(doc, /\{"mestolo": 1, "error": "Non riesco ad aprire il link/);
  assert.match(doc, /mai in un artifact/);
});

test("the instructions fix obvious mistakes in the material and keep the times it gives", () => {
  // Shoyu ramen, 9 December: "25 ml di sale" (sake) was kept and the 6 and a half minutes became "circa 7".
  assert.match(doc, /errore evidente/);
  assert.match(doc, /lettura più probabile/);
  assert.match(doc, /dose che rovinerebbe il piatto/);
  assert.match(doc, /6 minuti e mezzo restano 6 minuti e mezzo/);
});

test("the instructions put bread in Altro and leave out what is filtered away into something else", () => {
  // 9 December: panini filed as "Piatto unico"; almond biscuits counted all the almonds, though the drink is filtered off.
  assert.match(doc, /pane, panini e piadine vanno in Altro/);
  assert.match(doc, /si filtra via/);
});

test("the example gives every ingredient the seven values per 100 g, and its nutrition is what the app calculates", () => {
  const out = JSON.parse(example());
  const keys = ["kcal", "protein", "carbs", "sugars", "fat", "fiber", "salt"];
  for (const i of out.ingredients) for (const k of keys) assert.equal(typeof i.per100[k], "number", i.name + " " + k);
  const salt = out.ingredients.find((i) => i.name === "sale fino");
  assert.ok(salt && salt.qty === null && salt.per100.salt === 100 && salt.grams > 0, "sale fino q.b.");
  const r = L.normalizeRecipe(Object.assign({}, out, { source: "claude" }), 1);
  assert.deepEqual(L.computeNutrition(r.ingredients, out.ingredients, r.servings), out.nutrition);
  assert.deepEqual(r.nutrition, out.nutrition);
});

test("the instructions give numbers for the salt of the pasta water and split salt used for the water and for seasoning", () => {
  assert.ok(doc.includes("solo quella che la pasta assorbe"), "absorbed part");
  assert.ok(doc.includes('per 200 g di pasta: "grams": 20 ed "eaten": 0.1'), "worked case");
  assert.ok(doc.includes('due righe, "sale grosso" per l\'acqua e "sale fino" per condire'), "two rows");
});

test("the instructions always count the salt of the pasta water, with the usual dose, even when the material does not name it", () => {
  assert.ok(doc.includes("anche se il materiale non nomina il sale"));
});

test("the instructions ask to call ingredients in the steps by their name in the list", () => {
  assert.ok(doc.includes("con lo stesso nome della lista"));
});

test("the cooking mode finds every ingredient of the example in its steps", () => {
  const out = JSON.parse(example());
  const r = L.normalizeRecipe(Object.assign({}, out, { source: "claude" }), 1);
  const found = L.stepIngredients(r, r.servings).flat().map((x) => x.name);
  assert.deepEqual(found.slice().sort(), r.ingredients.map((i) => i.name).sort());
});
