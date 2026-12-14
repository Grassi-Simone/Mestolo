// The transcription rules live in src/rules.js: the same text makes the document Claude follows
// and the instructions Gemini receives inside the app.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const R = createRequire(import.meta.url)("../src/rules.js");

test("app prompt carries the rules, the example and the material", () => {
  const p = R.appPrompt({ text: "Pasta al forno per 4", link: "https://www.youtube.com/watch?v=AbC123xyz_0", images: 2, video: true });
  assert.match(p, /"mestolo": 1/);
  assert.match(p, /non aprirlo/);
  assert.ok(!/apri la pagina e trascrivi/.test(p));
  assert.match(p, /Pasta al forno per 4/);
  assert.match(p, /2 immagini/);
  assert.match(p, /video allegato/);
});

test("page recipe and YouTube details reach the prompt", () => {
  const p = R.appPrompt({
    link: "https://www.example.it/torta",
    page: { title: "Torta", recipe: { name: "Torta", recipeIngredient: ["200 g farina"] } },
    youtube: { title: "Video", channel: "Canale di prova", description: "Dosi: 3 uova" },
  });
  for (const s of ["200 g farina", "Canale di prova", "Dosi: 3 uova", "https://www.example.it/torta"]) assert.ok(p.includes(s), s);
});

test("text and page text are cut at 40000 characters", () => {
  assert.ok(R.appPrompt({ text: "x".repeat(50000) }).includes("x".repeat(40000)));
  assert.ok(!R.appPrompt({ text: "x".repeat(50000) }).includes("x".repeat(40001)));
  assert.ok(!R.appPrompt({ page: { text: "y".repeat(50000) } }).includes("y".repeat(40001)));
});

test("Claude keeps its own link rule", () => {
  assert.match(R.rules("claude"), /apri la pagina e trascrivi/);
  assert.ok(!/non aprirlo/.test(R.rules("claude")));
});

test("a page with a recipe and its text gives Gemini both", () => {
  const p = R.appPrompt({ link: "https://www.example.it/v", page: { title: "Biscotti", recipe: { name: "Biscotti", recipeIngredient: [] }, text: "250 g burro" } });
  assert.ok(p.includes('"recipeIngredient":[]') && p.includes("250 g burro"), p.slice(-300));
});
