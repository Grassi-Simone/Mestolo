// Sugars, fibre and salt per serving, from the transcription's values per 100 g, and the day's totals in the plan.
const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("../src/logic.js");

const n = (nutrition) => L.normalizeRecipe({ title: "A", nutrition }, 1).nutrition;

test("normalizeRecipe keeps sugars, fibre and salt, zeros included, salt to one decimal", () => {
  assert.deepEqual(n({ kcal: 500, protein: 20, carbs: 60, fat: 18, sugars: 7.6, fiber: 4.4, salt: 2.14 }),
    { kcal: 500, protein: 20, carbs: 60, fat: 18, sugars: 8, fiber: 4, salt: 2.1 });
  assert.deepEqual(n({ kcal: 300, protein: 25, carbs: 0, fat: 20, sugars: 0, fiber: "0", salt: "0,0" }),
    { kcal: 300, protein: 25, carbs: 0, fat: 20, sugars: 0, fiber: 0, salt: 0 });
  assert.deepEqual(n({ zuccheri: "12", fibre: "3,6", sale: "1,26" }),
    { kcal: null, protein: null, carbs: null, fat: null, sugars: 12, fiber: 4, salt: 1.3 });
});

test("normalizeRecipe leaves out sugars, fibre and salt a recipe does not have", () => {
  assert.deepEqual(n({ kcal: 300, protein: 25, carbs: 0, fat: 20 }), { kcal: 300, protein: 25, carbs: 0, fat: 20 });
  assert.deepEqual(n({ kcal: 300, sugars: "", fiber: null }), { kcal: 300, protein: null, carbs: null, fat: null });
  assert.equal(n({ sugars: "", salt: "" }), null);
});

test("computeNutrition adds sugars, fibre and salt, the salt of the pasta water for the part eaten", () => {
  const ings = [{ qty: 200, unit: "g", name: "spaghetti" }, { qty: null, unit: "", name: "sale grosso" }, { qty: 100, unit: "g", name: "passata" }];
  const raw = [
    { name: "spaghetti", per100: { kcal: 350, protein: 12, carbs: 70, fat: 1.5, sugars: 3, fiber: 3, salt: 0 } },
    { name: "sale grosso", grams: 20, eaten: 0.1, per100: { kcal: 0, protein: 0, carbs: 0, fat: 0, sugars: 0, fiber: 0, salt: 100 } },
    { name: "passata", per100: { kcal: 30, protein: 1.5, carbs: 6, fat: 0.2, sugars: 4, fiber: 1.5, salt: 0.6 } },
  ];
  assert.deepEqual(L.computeNutrition(ings, raw, 2), { kcal: 365, protein: 13, carbs: 73, fat: 2, sugars: 5, fiber: 4, salt: 1.3 });
});

test("computeNutrition leaves out a value no ingredient has and counts a missing one as 0", () => {
  const ings = [{ qty: 100, unit: "g", name: "riso" }, { qty: 100, unit: "g", name: "burro" }];
  const old = [{ name: "riso", per100: { kcal: 350, protein: 7, carbs: 80, fat: 1 } }, { name: "burro", per100: { kcal: 750, protein: 1, carbs: 0, fat: 83 } }];
  assert.deepEqual(L.computeNutrition(ings, old, 1), { kcal: 1100, protein: 8, carbs: 80, fat: 84 });
  const mixed = [{ name: "riso", per100: { kcal: 350, protein: 7, carbs: 80, fat: 1, fiber: "1,4" } }, { name: "burro", per100: { kcal: 750, protein: 1, carbs: 0, fat: 83, sugars: "0" } }];
  assert.deepEqual(L.computeNutrition(ings, mixed, 1), { kcal: 1100, protein: 8, carbs: 80, fat: 84, sugars: 0, fiber: 1 });
});

test("dayNutrition adds a serving of each recipe, value by value, and leaves out what no recipe has", () => {
  const by = {
    A: { nutrition: { kcal: 500, protein: 20, carbs: 60, fat: 18, sugars: 7, fiber: 4, salt: 2.1 } },
    B: { nutrition: { kcal: 300, protein: 10, carbs: 40, fat: 9, sugars: 0, fiber: 6, salt: 1.2 } },
    O: { nutrition: { kcal: 780, protein: 32, carbs: 70, fat: 40 } },
  };
  const it = (id) => ({ recipeId: id, servings: 2 });
  assert.deepEqual(L.dayNutrition([it("A"), it("B")], by), { kcal: 800, protein: 30, carbs: 100, fat: 27, sugars: 7, fiber: 10, salt: 3.3 });
  assert.deepEqual(L.dayNutrition([it("O")], by), { kcal: 780, protein: 32, carbs: 70, fat: 40 });
  assert.deepEqual(L.dayNutrition([it("A"), it("O")], by), { kcal: 1280, protein: 52, carbs: 130, fat: 58, sugars: 7, fiber: 4, salt: 2.1 });
  assert.equal(L.dayNutrition([it("X")], by), null);
  assert.equal(L.dayNutrition([], by), null);
});

test("calorieSplit gives each macronutrient's share of the calories, in whole percents that add up to 100", () => {
  assert.deepEqual(L.calorieSplit({ protein: 35, carbs: 0, fat: 10 }), [["protein", 61], ["carbs", 0], ["fat", 39]]);
  assert.deepEqual(L.calorieSplit({ protein: 19, carbs: 78, fat: 15 }), [["protein", 14], ["carbs", 60], ["fat", 26]]);
  assert.deepEqual(L.calorieSplit({ protein: 10, carbs: 10, fat: null }), [["protein", 50], ["carbs", 50]]);
  assert.equal(L.calorieSplit({ protein: 0, carbs: 0, fat: 0 }), null);
  assert.equal(L.calorieSplit({ kcal: 300 }), null);
  assert.equal(L.calorieSplit(null), null);
});
