const test = require("node:test");
const assert = require("node:assert/strict");
const L = require("../src/logic.js");

const ing = (qty, unit, name, note, group) => ({ qty, unit, name, note: note || "", group: group || "" });
const row = (name, dose, note) => ({ name, note: note || "", dose });
const torta = [
  ing(200, "g", "farina", "", "Per l'impasto"), ing(100, "g", "zucchero", "", "Per l'impasto"), ing(2, "", "uova", "", "Per l'impasto"),
  ing(30, "g", "zucchero", "", "Per la copertura"), ing(2, "", "mele", "", "Per la copertura"),
];

test("stepIngredients shows each ingredient in the first step that names it, with the dose for the servings", () => {
  const pasta = {
    servings: 2,
    ingredients: [ing(180, "g", "spaghetti"), ing(150, "g", "guanciale", "a listarelle"), ing(50, "g", "pecorino romano", "grattugiato"), ing(null, "", "pepe nero")],
    steps: ["Rosola il guanciale in padella senza olio.", "Sbatti il pecorino romano con il pepe nero.", "Scola gli spaghetti e uniscili al guanciale."],
  };
  assert.deepEqual(L.stepIngredients(pasta, 2), [
    [row("guanciale", "150 g", "a listarelle")],
    [row("pecorino romano", "50 g", "grattugiato"), row("pepe nero", "q.b.")],
    [row("spaghetti", "180 g")],
  ]);
  assert.equal(L.stepIngredients(pasta, 4)[0][0].dose, "300 g");
});

test("a step that uses only part of an ingredient reports the words of the text with the total", () => {
  const lasagna = {
    servings: 4,
    ingredients: [ing(150, "g", "parmigiano reggiano", "grattugiato"), ing(50, "g", "burro"), ing(2, "cucchiaio", "olio extravergine")],
    steps: ["Copri con la besciamella e un po' di parmigiano reggiano.", "A metà cottura aggiungi il burro.", "Completa con un filo d'olio extravergine."],
  };
  const out = L.stepIngredients(lasagna, 4);
  assert.equal(out[0][0].dose, "un po' (tot 150 g)");
  assert.equal(out[1][0].dose, "50 g");
  assert.equal(out[2][0].dose, "un filo (tot 2 cucchiai)");
  assert.equal(L.stepIngredients(lasagna, 8)[0][0].dose, "un po' (tot 300 g)");
  const resto = { servings: 4, ingredients: [ing(150, "g", "parmigiano reggiano")], steps: ["Spolvera con il parmigiano reggiano rimasto."] };
  assert.deepEqual(L.stepIngredients(resto, 4), [[row("parmigiano reggiano", "il resto (tot 150 g)")]]);
});

test("an ingredient in two preparations takes the preparation of its step, or of the last step that had one", () => {
  const r = { servings: 6, ingredients: torta, steps: ["Monta le uova con lo zucchero.", "Aggiungi la farina.", "Sbuccia le mele e tagliale a fette.", "Cospargi le fette con lo zucchero."] };
  assert.deepEqual(L.stepIngredients(r, 6), [[row("uova", "2"), row("zucchero", "100 g")], [row("farina", "200 g")], [row("mele", "2")], [row("zucchero", "30 g")]]);
});

test("when the preparation stays uncertain the box shows every dose with its preparation, once", () => {
  const r = { servings: 6, ingredients: torta, steps: ["Pesa lo zucchero.", "Monta le uova con lo zucchero."] };
  assert.deepEqual(L.stepIngredients(r, 6), [[row("zucchero", "100 g per l'impasto · 30 g per la copertura")], [row("uova", "2")]]);
});

test("the same name with the same dose in several preparations is shown once, without preparations", () => {
  const r = { servings: 2, ingredients: [ing(null, "", "sale", "", "Per la pasta"), ing(null, "", "sale", "", "Per il sugo")], steps: ["Porta a bollore l'acqua con il sale."] };
  assert.deepEqual(L.stepIngredients(r, 2), [[row("sale", "q.b.")]]);
});

test("names are found in the singular or plural, after an apostrophe and by their main word", () => {
  const forme = {
    servings: 2,
    ingredients: [ing(2, "", "uova"), ing(1, "", "cipolla"), ing(250, "ml", "latte intero"), ing(2, "", "coste di sedano"), ing(2, "cucchiaio", "olio extravergine")],
    steps: ["Sbatti l'uovo.", "Trita le cipolle e il sedano.", "Versa il latte e un goccio dell'olio."],
  };
  assert.deepEqual(L.stepIngredients(forme, 2), [
    [row("uova", "2")],
    [row("cipolla", "1"), row("coste di sedano", "2")],
    [row("latte intero", "250 ml"), row("olio extravergine", "un goccio (tot 2 cucchiai)")],
  ]);
});

test("an adjective alone or a main word shared by two names finds nothing", () => {
  const r = { servings: 2, ingredients: [ing(250, "ml", "latte intero"), ing(200, "ml", "latte di cocco"), ing(1, "", "uovo")], steps: ["Frulla l'uovo intero.", "Versa il latte."] };
  assert.deepEqual(L.stepIngredients(r, 2), [[row("uovo", "1")], []]);
});

test("when two names overlap the longer one wins", () => {
  const r = {
    servings: 4,
    ingredients: [ing(40, "g", "farina", "", "Per la besciamella"), ing(6, "cucchiaio", "farina tipo 2", "", "Per le crespelle"), ing(100, "g", "zucchero"), ing(2, "cucchiaio", "zucchero di canna")],
    steps: ["Setaccia la farina tipo 2.", "Cospargi con lo zucchero di canna."],
  };
  assert.deepEqual(L.stepIngredients(r, 4), [[row("farina tipo 2", "6 cucchiai")], [row("zucchero di canna", "2 cucchiai")]]);
});

test("a recipe without ingredients or without steps gives empty boxes", () => {
  assert.deepEqual(L.stepIngredients({ servings: 2, ingredients: [], steps: ["Servi subito."] }, 2), [[]]);
  assert.deepEqual(L.stepIngredients({ servings: 2, ingredients: [ing(1, "", "mela")], steps: [] }, 2), []);
});

const marked = (t) => L.markTimes(t).filter((s) => s.mark).map((s) => s.text);

test("markTimes marks times and oven temperatures, with circa and almeno", () => {
  assert.deepEqual(marked("Inforna a 180 °C per 45 minuti."), ["180 °C", "45 minuti"]);
  assert.deepEqual(marked("Cuoci per circa 10 minuti, poi per circa 1 ora e 30 minuti."), ["circa 10 minuti", "circa 1 ora e 30 minuti"]);
  assert.deepEqual(marked("Lascia lievitare 1 ora e mezza."), ["1 ora e mezza"]);
  assert.deepEqual(marked("Cuoci 30-40 secondi per lato."), ["30-40 secondi"]);
  assert.deepEqual(marked("Cuoci in pentola a pressione per almeno un'ora."), ["almeno un'ora"]);
  assert.deepEqual(marked("Scalda il forno a 250 gradi."), ["250 gradi"]);
  assert.deepEqual(marked("Cuoci le uova per 6 minuti e mezzo."), ["6 minuti e mezzo"]);
});

test("markTimes leaves vague times alone and keeps the text whole", () => {
  assert.deepEqual(marked("Lascia riposare qualche minuto, poi un paio di minuti ancora. A metà cottura gira."), []);
  const t = "Inforna a 180 °C per circa 20 minuti.";
  assert.equal(L.markTimes(t).map((s) => s.text).join(""), t);
  assert.deepEqual(L.markTimes(""), []);
});

test("freshCook keeps a saved cooking session for 6 hours", () => {
  const now = 1796800000000;
  assert.equal(L.COOK_TTL, 6 * 60 * 60 * 1000);
  assert.equal(L.freshCook({ at: now - L.COOK_TTL + 1000 }, now), true);
  assert.equal(L.freshCook({ at: now - L.COOK_TTL - 1000 }, now), false);
  assert.equal(L.freshCook(null, now), false);
  assert.equal(L.freshCook({}, now), false);
});

test("fractions, leftovers and spoonfuls are reported as the step writes them", () => {
  const r = {
    servings: 4,
    ingredients: [ing(600, "ml", "latte"), ing(300, "ml", "panna"), ing(300, "g", "farina"), ing(100, "g", "zucchero"), ing(80, "g", "burro"), ing(1, "l", "brodo vegetale")],
    steps: ["Scalda un terzo del latte.", "Monta due terzi della panna.", "Aggiungi la farina rimanente.", "Unisci il restante zucchero.", "Sciogli una noce di burro.", "Versa un mestolo di brodo vegetale."],
  };
  assert.deepEqual(L.stepIngredients(r, 4).map((s) => s.map((x) => x.dose)), [
    ["un terzo: 200 ml"], ["due terzi: 200 ml"], ["il resto (tot 300 g)"], ["il resto (tot 100 g)"], ["una noce (tot 80 g)"], ["un mestolo (tot 1 l)"],
  ]);
});

test("a later step that uses the rest makes the first mention a part", () => {
  const r = {
    servings: 4,
    ingredients: [ing(150, "g", "parmigiano"), ing(50, "g", "burro")],
    steps: ["Spolvera la teglia con il parmigiano.", "Sciogli il burro in un pentolino.", "Copri con il parmigiano rimasto e il resto del burro."],
  };
  assert.deepEqual(L.stepIngredients(r, 4), [[row("parmigiano", "una parte (tot 150 g)")], [row("burro", "una parte (tot 50 g)")], []]);
});

test("an uncertain ingredient used only in part reports the words for every preparation", () => {
  const r = { servings: 6, ingredients: torta, steps: ["Pesa un po' di zucchero."] };
  assert.deepEqual(L.stepIngredients(r, 6), [[row("zucchero", "un po' (tot 100 g) per l'impasto · un po' (tot 30 g) per la copertura")]]);
});

test("a part of an ingredient without a quantity shows only the words, in lower case", () => {
  const r = { servings: 2, ingredients: [ing(null, "", "sale"), ing(50, "g", "burro")], steps: ["Aggiungi un pizzico di sale.", "Metà del burro va nella padella."] };
  assert.deepEqual(L.stepIngredients(r, 2), [[row("sale", "un pizzico")], [row("burro", "metà: 25 g")]]);
});

test("fractions of the whole are calculated for the servings, half a piece is not", () => {
  const r = {
    servings: 2,
    ingredients: [ing(4, "", "uova"), ing(1, "l", "brodo vegetale"), ing(200, "ml", "latte"), ing(2, "", "limoni")],
    steps: ["Sbatti un quarto delle uova.", "Versa tre quarti del brodo vegetale.", "Scalda la metà del latte.", "Spremi mezzo limone."],
  };
  assert.deepEqual(L.stepIngredients(r, 2).map((s) => s.map((x) => x.dose)), [["un quarto: 1"], ["tre quarti: 750 ml"], ["metà: 100 ml"], ["mezzo (tot 2)"]]);
  assert.deepEqual(L.stepIngredients(r, 4).map((s) => s.map((x) => x.dose)), [["un quarto: 2"], ["tre quarti: 1,5 l"], ["metà: 200 ml"], ["mezzo (tot 4)"]]);
});
