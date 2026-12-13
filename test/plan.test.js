// Moving a dish of the weekly plan to another day and meal.
const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("../src/logic.js");

test("moveItem moves a planned dish to another day and meal, after the dishes already there", () => {
  const items = [
    { id: "a", day: "2026-12-14", meal: "pranzo", recipeId: "x", servings: 2 },
    { id: "b", day: "2026-12-15", meal: "cena", recipeId: "y", servings: 1 },
    { id: "c", day: "2026-12-14", meal: "cena", recipeId: "z", servings: 3 },
  ];
  const out = L.moveItem(items, "a", "2026-12-15", "cena");
  assert.deepEqual(out.map((i) => i.id), ["b", "c", "a"]);
  assert.deepEqual(out[2], { id: "a", day: "2026-12-15", meal: "cena", recipeId: "x", servings: 2 });
  assert.equal(items[0].day, "2026-12-14");
  assert.equal(L.moveItem(items, "zz", "2026-12-15", "cena"), items);
  assert.equal(L.moveItem(items, "a", "2026-12-14", "pranzo"), items);
});
