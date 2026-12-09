const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("../src/logic.js");

// updatedAt runs the other way round, so only createdAt can give the "recenti" order
const r = (id, title, createdAt, rating) => ({ id, title, createdAt, updatedAt: 1e6 - createdAt, rating });
const ids = (list) => list.map((x) => x.id);

test("normRating keeps a whole number from 1 to 5 and gives 0 otherwise", () => {
  assert.deepEqual([1, 3, 5].map(L.normRating), [1, 3, 5]);
  assert.deepEqual([0, 6, -1, 3.5, "4", null, undefined, NaN].map(L.normRating), [0, 0, 0, 0, 0, 0, 0, 0]);
});

test("normalizeRecipe keeps the rating and gives 0 to recipes without one", () => {
  assert.equal(L.normalizeRecipe({ title: "A", rating: 4 }, 1).rating, 4);
  assert.equal(L.normalizeRecipe({ title: "A" }, 1).rating, 0);
  assert.equal(L.normalizeRecipe({ title: "A", rating: 9 }, 1).rating, 0);
});

test("sortRecipes by recenti uses the date added, newest first, then the last change", () => {
  assert.deepEqual(ids(L.sortRecipes([r("a", "Zuppa", 100, 0), r("b", "Arancini", 300, 0), r("c", "Mousse", 200, 0)], "recenti")), ["b", "c", "a"]);
  const same = [{ id: "x", createdAt: 5, updatedAt: 1 }, { id: "y", createdAt: 5, updatedAt: 2 }];
  assert.deepEqual(ids(L.sortRecipes(same, "recenti")), ["y", "x"]);
});

test("sortRecipes by voto puts the best first and the unrated last, newest first among equals", () => {
  const list = [r("a", "A", 100, 3), r("b", "B", 200, 0), r("c", "C", 300, 5), r("d", "D", 400, 3), r("e", "E", 500, undefined)];
  assert.deepEqual(ids(L.sortRecipes(list, "voto")), ["c", "d", "a", "e", "b"]);
});

test("sortRecipes by nome ignores case and accents, newest first among equals", () => {
  const list = [r("a", "zuppa di farro", 100, 0), r("b", "Ádobo", 200, 0), r("c", "arancini", 300, 0), r("d", "Arancini", 50, 0)];
  assert.deepEqual(ids(L.sortRecipes(list, "nome")), ["b", "c", "d", "a"]);
});

test("sortRecipes falls back to recenti and leaves the list as it was", () => {
  const list = [r("a", "A", 100, 0), r("b", "B", 200, 0)];
  assert.deepEqual(ids(L.sortRecipes(list, "boh")), ["b", "a"]);
  assert.deepEqual(ids(list), ["a", "b"]);
});
