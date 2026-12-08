const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("../src/logic.js");

test("normText lowercases, strips accents and collapses spaces", () => {
  assert.equal(L.normText("Città  Già"), "citta gia");
});

test("parseNum reads Italian decimals, fractions, unicode fractions and ranges", () => {
  assert.equal(L.parseNum("1,5"), 1.5);
  assert.equal(L.parseNum("1/2"), 0.5);
  assert.equal(L.parseNum("1 1/2"), 1.5);
  assert.equal(L.parseNum("½"), 0.5);
  assert.equal(L.parseNum("2-3"), 3);
  assert.equal(L.parseNum(250), 250);
});

test("parseNum returns null for q.b., zero and garbage", () => {
  assert.equal(L.parseNum("q.b."), null);
  assert.equal(L.parseNum(0), null);
  assert.equal(L.parseNum(null), null);
  assert.equal(L.parseNum("abc"), null);
});

test("canonUnit maps aliases to canonical units", () => {
  assert.equal(L.canonUnit("gr"), "g");
  assert.equal(L.canonUnit("Grammi"), "g");
  assert.equal(L.canonUnit("Cucchiai"), "cucchiaio");
  assert.equal(L.canonUnit("tbsp"), "cucchiaio");
  assert.equal(L.canonUnit("tsp"), "cucchiaino");
  assert.equal(L.canonUnit("q.b."), "");
  assert.equal(L.canonUnit("pezzi"), "pz");
  assert.equal(L.canonUnit("litri"), "l");
});

test("formatQty formats metric amounts the Italian way", () => {
  assert.equal(L.formatQty(1250, "g"), "1,25 kg");
  assert.equal(L.formatQty(7.5, "g"), "7,5 g");
  assert.equal(L.formatQty(123, "g"), "125 g");
  assert.equal(L.formatQty(1500, "ml"), "1,5 l");
  assert.equal(L.formatQty(0.25, "l"), "0,25 l");
});

test("formatQty uses fractions and plurals for kitchen units", () => {
  assert.equal(L.formatQty(0.5, "cucchiaio"), "½ cucchiaio");
  assert.equal(L.formatQty(2, "cucchiaio"), "2 cucchiai");
  assert.equal(L.formatQty(1.5, ""), "1 ½");
  assert.equal(L.formatQty(3, "spicchio"), "3 spicchi");
  assert.equal(L.formatQty(2.2, "tazza"), "2,2 tazze");
});

test("formatQty shows q.b. or the bare unit when there is no quantity", () => {
  assert.equal(L.formatQty(null, ""), "q.b.");
  assert.equal(L.formatQty(null, "pizzico"), "pizzico");
});

test("scaleQty scales by servings and keeps null", () => {
  assert.equal(L.scaleQty(200, 4, 2), 100);
  assert.equal(L.scaleQty(null, 4, 2), null);
  assert.equal(L.scaleQty(3, 0, 2), 3);
});

test("matchesSearch finds every token across title, course and ingredients", () => {
  const r = { title: "Pasta alla Norma", course: "Primo", ingredients: [{ name: "melanzane" }], notes: "" };
  assert.equal(L.matchesSearch(r, "norma melanzane"), true);
  assert.equal(L.matchesSearch(r, "primo"), true);
  assert.equal(L.matchesSearch(r, "norma pollo"), false);
  assert.equal(L.matchesSearch(r, "  "), true);
});

test("newId has a prefix and only lowercase letters and digits", () => {
  const a = L.newId("r");
  assert.match(a, /^r[a-z0-9]{8,}$/);
  assert.notEqual(a, L.newId("r"));
});

// ---------- Task 2 ----------
test("constants list courses, aisles and meals in the agreed order", () => {
  assert.deepEqual(L.COURSES, ["Colazione", "Antipasto", "Primo", "Secondo", "Contorno", "Piatto unico", "Dolce", "Spuntino", "Bevanda", "Altro"]);
  assert.deepEqual(L.AISLES, ["Frutta e verdura", "Carne e pesce", "Latticini e uova", "Pane e forno", "Pasta, riso e cereali", "Dispensa", "Spezie e condimenti", "Surgelati", "Bevande", "Altro"]);
  assert.deepEqual(L.MEALS.map((m) => m.key), ["colazione", "pranzo", "spuntino", "cena"]);
});

test("normalizeRecipe cleans a messy Claude reply", () => {
  const r = L.normalizeRecipe({
    title: " Carbonara ", course: "primo", servings: "4",
    ingredients: [{ qty: "200", unit: "gr", name: "Guanciale", aisle: "carne e pesce" }, { name: "" }, "2 uova", "200 g di farina 00"],
    steps: ["1. Taglia", "", "2) Cuoci"], nutrition: { kcal: "612.4" },
  }, 1);
  assert.equal(r.title, "Carbonara");
  assert.equal(r.course, "Primo");
  assert.equal(r.servings, 4);
  assert.equal(r.ingredients.length, 3);
  assert.deepEqual(r.ingredients[0], { qty: 200, unit: "g", name: "Guanciale", note: "", aisle: "Carne e pesce", group: "" });
  assert.deepEqual(r.ingredients[1], { qty: 2, unit: "", name: "uova", note: "", aisle: "Altro", group: "" });
  assert.deepEqual(r.ingredients[2], { qty: 200, unit: "g", name: "farina 00", note: "", aisle: "Altro", group: "" });
  assert.deepEqual(r.steps, ["Taglia", "Cuoci"]);
  assert.equal(r.nutrition.kcal, 612);
  assert.equal(r.nutrition.protein, null);
});

test("normalizeRecipe fills defaults for an empty object", () => {
  const r = L.normalizeRecipe({}, 5);
  assert.equal(r.title, "Ricetta senza titolo");
  assert.equal(r.course, "Altro");
  assert.equal(r.servings, 2);
  assert.equal(r.prepMin, null);
  assert.deepEqual(r.ingredients, []);
  assert.equal(r.nutrition, null);
  assert.equal(r.createdAt, 5);
  assert.equal(r.updatedAt, 5);
  assert.equal(r.favorite, false);
  assert.equal(r.photoId, null);
});

test("normalizeRecipe converts cl, dl and q.b. and keeps existing ids and dates", () => {
  const r = L.normalizeRecipe({ id: "rabc", createdAt: 3, ingredients: [
    { qty: 5, unit: "cl", name: "latte", aisle: "Latticini e uova" },
    { qty: "q.b.", unit: "q.b.", name: "sale" },
    { qty: 1, unit: "manciata", name: "spinaci" },
  ] }, 9);
  assert.equal(r.id, "rabc");
  assert.equal(r.createdAt, 3);
  assert.equal(r.updatedAt, 9);
  assert.deepEqual(r.ingredients.map((i) => [i.qty, i.unit]), [[50, "ml"], [null, ""], [1, "manciata"]]);
  assert.equal(r.ingredients[1].aisle, "Altro");
});

test("normalizeRecipe drops a note that only repeats q.b.", () => {
  const r = L.normalizeRecipe({ ingredients: [
    { qty: null, unit: "", name: "sale", note: "q.b." },
    { qty: null, unit: "", name: "pepe", note: "Quanto basta" },
    { qty: null, unit: "", name: "olio", note: "q.b. per friggere" },
  ] }, 1);
  assert.deepEqual(r.ingredients.map((i) => i.note), ["", "", "q.b. per friggere"]);
});

test("buildTranscribePrompt carries the rules, the lists and the text", () => {
  const p = L.buildTranscribePrompt("Pasta e ceci per 2", 0);
  for (const c of L.COURSES) assert.ok(p.includes(c), c);
  for (const a of L.AISLES) assert.ok(p.includes(a), a);
  assert.ok(p.includes("<<<\nPasta e ceci per 2\n>>>"));
  assert.ok(p.includes('"ingredients"'));
  assert.ok(!p.includes("immagini allegate"));
  assert.ok(L.buildTranscribePrompt("", 2).includes("immagini allegate"));
});

test("tilePlan keeps normal images whole", () => {
  assert.deepEqual(L.tilePlan(1000, 1500, 5), [{ y: 0, h: 1500 }]);
});

test("tilePlan cuts tall screenshots into overlapping slices that cover the image", () => {
  const t = L.tilePlan(1000, 4000, 5);
  assert.equal(t[0].y, 0);
  assert.equal(t[t.length - 1].y + t[t.length - 1].h, 4000);
  for (const s of t) assert.equal(s.h, 1600);
  for (let i = 1; i < t.length; i++) assert.ok(t[i].y < t[i - 1].y + t[i - 1].h, "overlap");
});

test("tilePlan never exceeds the tile budget", () => {
  const t = L.tilePlan(1000, 20000, 4);
  assert.equal(t.length, 4);
  assert.equal(t[3].y + t[3].h, 20000);
});

// ---------- Task 3 ----------
test("mondayOf finds the Monday of the week, Sunday included", () => {
  assert.equal(L.mondayOf(new Date(2026, 11, 3)), "2026-11-30");
  assert.equal(L.mondayOf(new Date(2026, 11, 6)), "2026-11-30");
  assert.equal(L.mondayOf(new Date(2026, 10, 30)), "2026-11-30");
});

test("dateKey and parseKey round-trip in local time", () => {
  assert.equal(L.dateKey(new Date(2027, 0, 4, 23, 30)), "2027-01-04");
  assert.equal(L.dateKey(L.parseKey("2026-03-29")), "2026-03-29");
});

test("addDays and weekDays cross months and years", () => {
  assert.equal(L.addDays("2026-12-28", 7), "2027-01-04");
  const w = L.weekDays("2026-11-30");
  assert.equal(w.length, 7);
  assert.equal(w[0], "2026-11-30");
  assert.equal(w[6], "2026-12-06");
});

test("weekLabel and dayLabel speak Italian", () => {
  assert.equal(L.weekLabel("2026-11-30"), "30 nov – 6 dic");
  assert.equal(L.weekLabel("2026-12-28"), "28 dic – 3 gen");
  assert.deepEqual(L.dayLabel("2026-12-03"), { dow: "Gio", num: 3, long: "giovedì 3 dicembre" });
});

// ---------- Task 4 ----------
const RA = { title: "Pane A", servings: 2, nutrition: { kcal: 500 }, ingredients: [
  { qty: 200, unit: "g", name: "Farina", aisle: "Pasta, riso e cereali" },
  { qty: null, unit: "", name: "sale", aisle: "Spezie e condimenti" },
] };
const RB = { title: "Pizza B", servings: 4, nutrition: { kcal: 300 }, ingredients: [
  { qty: 0.5, unit: "kg", name: "farina", aisle: "Pasta, riso e cereali" },
  { qty: 2, unit: "cucchiaio", name: "olio", aisle: "Dispensa" },
  { qty: 100, unit: "g", name: "olio", aisle: "Dispensa" },
] };
const BY = { A: RA, B: RB };
const PLAN = [
  { id: "p1", day: "2026-12-01", meal: "cena", recipeId: "A", servings: 4 },
  { id: "p2", day: "2026-12-02", meal: "pranzo", recipeId: "B", servings: 2 },
  { id: "p3", day: "2026-12-02", meal: "cena", recipeId: "X", servings: 2 },
];

test("buildGrocery sums compatible units after scaling by servings", () => {
  const g = L.buildGrocery(PLAN, BY);
  const farina = g.filter((i) => L.normText(i.name) === "farina");
  assert.equal(farina.length, 1);
  assert.equal(farina[0].qty, 650);
  assert.equal(farina[0].unit, "g");
  assert.equal(farina[0].key, "farina|g");
  assert.deepEqual(farina[0].recipes, ["Pane A", "Pizza B"]);
});

test("buildGrocery keeps incompatible units apart and keeps q.b.", () => {
  const g = L.buildGrocery(PLAN, BY);
  const olio = g.filter((i) => i.name === "olio");
  assert.deepEqual(olio.map((i) => [i.qty, i.unit]).sort(), [[1, "cucchiaio"], [50, "g"]].sort());
  const sale = g.find((i) => i.name === "sale");
  assert.equal(sale.qty, null);
  assert.equal(sale.qb, true);
});

test("buildGrocery skips missing recipes and sorts by aisle", () => {
  const g = L.buildGrocery(PLAN, BY);
  assert.deepEqual(g.map((i) => L.normText(i.name)), ["farina", "olio", "olio", "sale"]);
  assert.deepEqual(L.buildGrocery([{ recipeId: "X", servings: 2 }], BY), []);
});

test("groceryLine prints quantity, plural units and q.b.", () => {
  assert.equal(L.groceryLine({ qty: 650, unit: "g", qb: false }), "650 g");
  assert.equal(L.groceryLine({ qty: 2, unit: "cucchiaio", qb: true }), "2 cucchiai + q.b.");
  assert.equal(L.groceryLine({ qty: null, unit: "", qb: true }), "q.b.");
});

test("groceryText lists extras and unchecked items grouped by aisle", () => {
  const g = L.buildGrocery(PLAN, BY);
  const t = L.groceryText(g, { "farina|g": true }, [{ id: "e1", text: "carta forno", done: false }, { id: "e2", text: "caffè", done: true }], "30 nov – 6 dic");
  assert.ok(t.startsWith("Lista della spesa · 30 nov – 6 dic"));
  assert.ok(t.includes("- carta forno"));
  assert.ok(!t.includes("caffè"));
  assert.ok(!t.includes("Farina"));
  assert.ok(t.includes("Dispensa\n- olio · 1 cucchiaio"));
});

test("dayKcal adds per-serving calories and returns null without data", () => {
  assert.equal(L.dayKcal(PLAN.slice(0, 2), BY), 800);
  assert.equal(L.dayKcal([{ recipeId: "X" }], BY), null);
});

// ---------- Task 8 ----------
test("ingredientKey matches the grocery list keys", () => {
  assert.equal(L.ingredientKey({ name: "Farina", unit: "kg" }), "farina|g");
  assert.equal(L.ingredientKey({ name: "uova", unit: "" }), "uova|pz");
  assert.equal(L.ingredientKey({ name: "olio", unit: "cucchiaio" }), "olio|cucchiaio");
  const g = L.buildGrocery(PLAN, BY);
  for (const r of [RA, RB]) for (const i of r.ingredients) assert.ok(g.some((x) => x.key === L.ingredientKey(i)), i.name);
});

// ---------- gruppi e passaggi dettagliati ----------
test("normalizeRecipe keeps ingredient groups and tidies the label", () => {
  const r = L.normalizeRecipe({ ingredients: [
    { name: "paprika", group: "per condire la carne:" },
    { name: "miele", group: " Per la salsa " },
  ] }, 1);
  assert.deepEqual(r.ingredients.map((i) => i.group), ["Per condire la carne", "Per la salsa"]);
});

test("normalizeRecipe flattens ingredients nested under a preparation", () => {
  const r = L.normalizeRecipe({ ingredients: [
    { name: "Per la salsa", items: ["100 g passata", { qty: 2, unit: "cucchiaio", name: "miele" }] },
    { qty: 800, unit: "g", name: "costine" },
  ] }, 1);
  assert.deepEqual(r.ingredients.map((i) => [i.name, i.qty, i.unit, i.group]), [
    ["passata", 100, "g", "Per la salsa"], ["miele", 2, "cucchiaio", "Per la salsa"], ["costine", 800, "g", ""],
  ]);
});

test("normalizeRecipe moves a purpose written in the note into the group", () => {
  const r = L.normalizeRecipe({ ingredients: [
    { name: "paprika", note: "per condire la carne" },
    { name: "cipolla", note: "tritata" },
  ] }, 1);
  assert.deepEqual(r.ingredients.map((i) => [i.group, i.note]), [["Per condire la carne", ""], ["", "tritata"]]);
});

test("groupIngredients puts ungrouped items first, then each preparation in order", () => {
  const input = Object.freeze([
    Object.freeze({ name: "a", group: "Per B" }),
    Object.freeze({ name: "c", group: "" }),
    Object.freeze({ name: "d", note: "per la salsa" }),
    Object.freeze({ name: "e", group: "per b" }),
  ]);
  const g = L.groupIngredients(input);
  assert.deepEqual(g.map((x) => [x.name, x.items.map((i) => i.name)]), [["", ["c"]], ["Per B", ["a", "e"]], ["Per la salsa", ["d"]]]);
  assert.equal(g[2].items[0].note, "");
  assert.deepEqual(L.groupIngredients([]), []);
});

test("buildTranscribePrompt asks for preparations and detailed steps", () => {
  const p = L.buildTranscribePrompt("x", 0);
  assert.ok(p.includes('"group"'));
  assert.ok(p.includes("tutti gli ingredienti"));
  assert.ok(p.includes("Non ripetere le dosi"));
  assert.ok(p.includes('"circa"'));
  assert.ok(!p.includes("frasi brevi"));
});

// ---------- autori e conteggi ----------
test("normalizeRecipe keeps the author and drops 'di'/'by' prefixes", () => {
  assert.equal(L.normalizeRecipe({ author: "  di Simone Francioni " }, 1).author, "Simone Francioni");
  assert.equal(L.normalizeRecipe({ author: "Ricetta di Nonna Pina" }, 1).author, "Nonna Pina");
  assert.equal(L.normalizeRecipe({}, 1).author, "");
});

test("authorKey matches a name and its social handle", () => {
  assert.equal(L.authorKey("Simone Francioni"), "simonefrancioni");
  assert.equal(L.authorKey("@SimoneFrancioni"), "simonefrancioni");
  assert.equal(L.authorKey("simone.francioni"), "simonefrancioni");
  assert.equal(L.authorKey("Città Né"), "cittane");
  assert.equal(L.authorKey(""), "");
  assert.match(L.authorKey("王小明"), /^x[a-z0-9]+$/);
});

test("groupByAuthor builds one folder per author, best name first, no-author last", () => {
  const g = L.groupByAuthor([
    { id: "1", author: "@simonefrancioni" },
    { id: "2", author: "Nonna Pina" },
    { id: "3", author: "" },
    { id: "4", author: "Simone Francioni" },
    { id: "5" },
  ]);
  assert.deepEqual(g.map((x) => [x.key, x.name, x.count]), [["simonefrancioni", "Simone Francioni", 2], ["nonnapina", "Nonna Pina", 1], ["", "", 2]]);
  assert.deepEqual(g[0].recipes.map((r) => r.id), ["1", "4"]);
});

test("countCourses counts recipes per course", () => {
  assert.deepEqual(L.countCourses([{ course: "Primo" }, { course: "Primo" }, { course: "Dolce" }]), { Primo: 2, Dolce: 1 });
});

test("matchesSearch also looks at the author", () => {
  assert.equal(L.matchesSearch({ title: "Costine", author: "Simone Francioni" }, "francioni"), true);
});

test("buildTranscribePrompt asks for the author", () => {
  const p = L.buildTranscribePrompt("x", 1);
  assert.ok(p.includes('"author"'));
  assert.ok(p.includes("@"));
});

// ---------- statistiche della scheda ----------
test("ingredientCount counts distinct ingredients across preparations", () => {
  assert.equal(L.ingredientCount([{ name: "Sale" }, { name: "sale" }, { name: "pepe" }, { name: "" }, null]), 2);
  assert.equal(L.ingredientCount([]), 0);
  assert.equal(L.ingredientCount(undefined), 0);
});

test("shortTime writes minutes with an apostrophe and hours compactly", () => {
  assert.equal(L.shortTime(15), "15'");
  assert.equal(L.shortTime(60), "1h");
  assert.equal(L.shortTime(65), "1h05");
  assert.equal(L.shortTime(100), "1h40");
  assert.equal(L.shortTime(null), "–");
});

// ---------- tempo di cottura dai passaggi ----------
test("buildTranscribePrompt derives cookMin from the times in the steps", () => {
  const p = L.buildTranscribePrompt("x", 0);
  assert.ok(p.includes("somma dei tempi di cottura"));
  assert.ok(p.includes("null solo se la ricetta non prevede cottura"));
  assert.ok(!p.includes("null se non si capiscono"));
});

test("computeNutrition counts only the part that is eaten (cauliflower nuggets, 7 December)", () => {
  const ings = [
    { qty: 150, unit: "g", name: "farina" },
    { qty: 500, unit: "g", name: "cavolfiore" },
    { qty: 150, unit: "ml", name: "acqua" },
    { qty: null, unit: "", name: "cornflakes" },
    { qty: 10, unit: "g", name: "olio di semi spray" },
    { qty: 1, unit: "pizzico", name: "sale fino" },
  ];
  const raw = [
    { name: "farina", grams: 150, per100: { kcal: 364, protein: 10, carbs: 76, fat: 1 } },
    { name: "Cavolfiore", grams: 500, per100: { kcal: 25, protein: 1.9, carbs: 5, fat: 0.3 } },
    { name: "acqua", grams: 150, per100: { kcal: 0, protein: 0, carbs: 0, fat: 0 } },
    { name: "cornflakes", grams: 100, eaten: 0.7, per100: { kcal: 357, protein: 7, carbs: 84, fat: 0.9 } },
    { name: "olio di semi spray", grams: 10, per100: { kcal: 900, protein: 0, carbs: 0, fat: 100 } },
    { name: "sale fino", grams: 1, per100: { kcal: 0 } },
  ];
  assert.deepEqual(L.computeNutrition(ings, raw, 4), { kcal: 253, protein: 7, carbs: 49, fat: 3 });
});

test("computeNutrition takes metric doses from the recipe, not from Gemini's grams", () => {
  const ings = [{ qty: 500, unit: "g", name: "zucca" }, { qty: 0.25, unit: "l", name: "latte" }];
  const raw = [{ name: "zucca", grams: 10, per100: { kcal: 26 } }, { name: "latte", grams: 500, per100: { kcal: 64 } }];
  assert.equal(L.computeNutrition(ings, raw, 1).kcal, 290);
});

test("computeNutrition gives up when an ingredient has no values or no weight", () => {
  assert.equal(L.computeNutrition([{ qty: 100, unit: "g", name: "farina" }], [{ name: "farina", grams: 100 }], 2), null);
  assert.equal(L.computeNutrition([{ qty: 2, unit: "", name: "uova" }], [{ name: "uova", per100: { kcal: 128 } }], 2), null);
  assert.equal(L.computeNutrition([], [], 2), null);
});

test("computeNutrition keeps the eaten share between 0 and 1", () => {
  const ing = [{ qty: 100, unit: "g", name: "olio" }];
  assert.equal(L.computeNutrition(ing, [{ name: "olio", eaten: 1.5, per100: { kcal: 900 } }], 1).kcal, 900);
  assert.equal(L.computeNutrition(ing, [{ name: "olio", eaten: -1, per100: { kcal: 900 } }], 1).kcal, 0);
});

test("normalizeRecipe keeps the source of the calories", () => {
  assert.equal(L.normalizeRecipe({ nutritionSource: "calcolate" }, 1).nutritionSource, "calcolate");
  assert.equal(L.normalizeRecipe({ nutritionSource: "manuale" }, 1).nutritionSource, "manuale");
  assert.equal(L.normalizeRecipe({ nutritionSource: "boh" }, 1).nutritionSource, "stima");
  assert.equal(L.normalizeRecipe({}, 1).nutritionSource, "stima");
});

test("buildTranscribePrompt asks for each ingredient's weight, eaten share and values per 100 g", () => {
  const p = L.buildTranscribePrompt("x", 0);
  for (const w of ['"grams"', '"eaten"', '"per100"']) assert.ok(p.includes(w), w);
});

test("computeNutrition pairs a repeated ingredient with its own row, in order", () => {
  const butter = { kcal: 717, protein: 0.9, carbs: 0.1, fat: 81 };
  const ings = [
    { qty: 1, unit: "cucchiaio", name: "burro", group: "Per lo stampo" },
    { qty: 100, unit: "g", name: "burro", group: "Per l'impasto" },
    { qty: 200, unit: "g", name: "farina", group: "Per l'impasto" },
  ];
  const raw = [
    { name: "burro", grams: 10, per100: butter },
    { name: "burro", grams: 100, per100: butter },
    { name: "farina", grams: 200, per100: { kcal: 364, protein: 10, carbs: 76, fat: 1 } },
  ];
  // 10 g + 100 g of butter and 200 g of flour, not 100 g + 100 g of butter
  assert.equal(L.computeNutrition(ings, raw, 1).kcal, 1517);
});

test("normalizeRecipe keeps a macro of zero, as a number or as the editor's text", () => {
  const want = { kcal: 300, protein: 25, carbs: 0, fat: 20 };
  assert.deepEqual(L.normalizeRecipe({ title: "Bistecca", nutrition: { kcal: 300, protein: 25, carbs: 0, fat: 20 } }, 1).nutrition, want);
  assert.deepEqual(L.normalizeRecipe({ title: "Bistecca", nutrition: { kcal: "300", protein: "25", carbs: "0", fat: "20" } }, 1).nutrition, want);
  assert.equal(L.normalizeRecipe({ title: "Bistecca", nutrition: { kcal: "", protein: "", carbs: "", fat: "" } }, 1).nutrition, null);
});

test("readyRecipe takes a recipe already transcribed by Claude, with or without the code fence", () => {
  const json = '{"mestolo": 1, "title": "Torta di mele", "ingredients": [{"qty": 3, "unit": "", "name": "mele"}], "steps": ["Taglia le mele."]}';
  const want = { title: "Torta di mele", ingredients: [{ qty: 3, unit: "", name: "mele" }], steps: ["Taglia le mele."] };
  assert.deepEqual(L.readyRecipe(json), want);
  assert.deepEqual(L.readyRecipe("```json\n" + json + "\n```"), want);
  assert.deepEqual(L.readyRecipe("Ecco la ricetta per Mestolo:\n```json\n" + json + "\n```\nBuon appetito"), want);
  assert.deepEqual(L.readyRecipe('{"mestolo": 1, "error": "Qui non c\'è una ricetta."}'), { error: "Qui non c'è una ricetta." });
});

test("readyRecipe leaves everything else to Gemini", () => {
  assert.equal(L.readyRecipe("Torta di mele: 3 mele, 200 g di farina. Inforna a 180 gradi."), null);
  assert.equal(L.readyRecipe('{"title": "Torta di mele", "ingredients": []}'), null);
  assert.equal(L.readyRecipe('{"mestolo": 1, "title": "Torta di mele",'), null);
  assert.equal(L.readyRecipe('[{"mestolo": 1}]'), null);
  assert.equal(L.readyRecipe(""), null);
});

test("normalizeRecipe keeps the Claude source", () => {
  assert.equal(L.normalizeRecipe({ title: "Torta", source: "claude" }, 1).source, "claude");
});

test("the transcription prompt asks to rebuild a phase the material only names, like a second cooking without the first", () => {
  const p = L.buildTranscribePrompt("Seconda cottura: 250 gradi 10 minuti", 0);
  assert.match(p, /nomina una fase senza descriverla/);
  assert.match(p, /seconda cottura/);
  assert.match(p, /valori sono indicativi/);
});
