# Zuccheri, fibre e sale: piano di lavoro

> **Per chi esegue:** sotto-skill richiesta: superpowers:executing-plans o superpowers:subagent-driven-development, un task alla volta. I passi usano le caselle (`- [ ]`).

**Obiettivo:** aggiungere zuccheri, fibre e sale ai valori per porzione delle ricette, a Modifica e al totale del giorno nel Piano.

**Architettura:** Claude scrive i tre valori per 100 g di ogni ingrediente in `per100`; `L.computeNutrition` li somma come le calorie; `L.normalizeRecipe` li conserva in `nutrition`. La pagina della ricetta, Modifica e il Piano li leggono da `nutrition`. Il totale del giorno è la funzione pura `L.dayNutrition`.

**Tecnologie:** JavaScript senza librerie, `node --test`, Playwright in Python con il runtime finto.

**Spec:** `docs/superpowers/specs/2026-12-11-zuccheri-fibre-sale-design.md`

## Vincoli globali

- Costo zero, funziona senza rete, dati solo sul telefono. Il codice va in `src/logic.js`, `src/app.js` e `src/styles.css`; le istruzioni per Claude in `tools/claude-rules.mjs`.
- Chiavi: `sugars`, `fiber` e `salt`, in `per100` (per 100 g) e in `nutrition` (per porzione). Nei dati si accettano anche i nomi italiani `zuccheri`, `fibre`, `fibra` e `sale`.
- Zuccheri e fibre in grammi interi; il sale ha al massimo un decimale e si scrive con la virgola («2,1 g», «0,4 g», «0 g»).
- Un valore pari a 0 si mostra come «0 g». Un valore assente (ricetta salvata prima della 5.1) non si mostra.
- Testi esatti: «di cui zuccheri», «Fibre», «Sale», «Zuccheri g», «Fibre g», «Sale g». La riga del Piano è `Proteine N g · Carboidrati N g (zuccheri N g) · Grassi N g · Fibre N g · Sale N g`.
- La griglia 2x2 della scheda non cambia. Nel Piano non ci sono avvisi per le ricette senza un valore.
- Repository pubblico: le ricette delle prove sono inventate, e non si scrivono dati personali né il nome del progetto Claude.
- Prima di ogni commit: `npm test`; per i task 3 e 4 anche `node build.mjs && python3 test/ui_check.py`.

## Punti da controllare nella revisione

1. Una ricetta salvata prima, con quattro valori: nessuna riga nuova, campi vuoti in Modifica, e salvarla senza toccare i valori non aggiunge zeri né cambia la provenienza («stimate dall'IA»). Test: `task_valori`, Task 3.
2. Una trascrizione col vecchio formato, senza i tre valori in `per100`, incollata dopo l'aggiornamento: la ricetta resta senza le tre righe, non con tre zeri. Test: Task 1.
3. Il sale scritto con la virgola in Modifica («1,8») e i valori zero: si salvano come 1.8 e 0 e si vedono «1,8 g» e «0 g». Test: Task 3.
4. Un giorno del Piano con sole ricette di prima mostra solo i valori che hanno; un giorno misto somma quello che c'è, senza avvisi. Test: Task 4.
5. Valori scritti come testo o con i nomi italiani (`"sale": "1,25"`, `"sugars": "0"`): letti bene, zero compreso. Test: Task 1.

---

### Task 1: I tre valori nei dati e nei calcoli

**File:**
- Modifica: `src/logic.js` (`normNutrition`, `computeNutrition`, nuova `dayNutrition`, export)
- Test: `test/nutrition.test.js` (nuovo)

**Interfacce:**
- Produce:
  - `nutrition` di `L.normalizeRecipe(...)`: ha sempre `kcal`, `protein`, `carbs` e `fat` (anche `null`), e in più `sugars`, `fiber` e `salt` solo quando hanno un valore, zero compreso. Vale `null` quando mancano tutti e sette.
  - `L.computeNutrition(ingredients, raw, servings)`: come oggi, più `sugars`, `fiber` e `salt`. Ognuno c'è solo se almeno una riga della trascrizione lo ha in `per100` come numero, o come testo che è un numero, `"0"` compreso. Una riga che non lo ha conta 0.
  - `L.dayNutrition(items, byId)`: `null` se nessuna ricetta del giorno ha `nutrition`. Altrimenti un oggetto con soli i valori che almeno una ricetta del giorno ha, ognuno somma di una porzione per ricetta.

- [ ] **Passo 1: scrivi i test**

```js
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
```

- [ ] **Passo 2: verifica che falliscano**

Esegui: `node --test test/nutrition.test.js`
Atteso: FAIL. Il primo test riceve un oggetto senza `sugars`, e `L.dayNutrition is not a function`.

- [ ] **Passo 3: implementa in `src/logic.js`**

- `normNutrition`:
  - legge `sugars` (o `zuccheri`), `fiber` (o `fibre`, `fibra`) e `salt` (o `sale`) con la stessa regola dello zero dei quattro valori di oggi;
  - zuccheri e fibre li arrotonda all'intero, il sale a un decimale (`Math.round(x * 10) / 10`);
  - aggiunge una chiave nuova solo se ha un valore;
  - restituisce `null` solo quando mancano tutti e sette.
- `computeNutrition` somma i tre valori come `protein`, con `grams` ed `eaten`. Le chiavi escono nell'ordine `kcal, protein, carbs, fat, sugars, fiber, salt`, così `JSON.stringify` resta uguale tra un calcolo e un salvataggio da Modifica. Il valore di `per100` si legge con la regola dello zero, perché `numOf("0")` oggi dà `null`.
- `dayNutrition(items, byId)` somma per ogni chiave i valori non `null` delle ricette del giorno, ignorando le voci la cui ricetta non c'è più. `kcal`, `protein`, `carbs`, `fat`, `sugars` e `fiber` sono interi; `salt` è arrotondato a un decimale dopo la somma.
- `dayNutrition` va negli export. `dayKcal` resta com'è.

- [ ] **Passo 4: verifica che passino**

Esegui: `node --test test/nutrition.test.js && npm test`
Atteso: PASS, 5 test in `nutrition.test.js` e nessun test rotto negli altri file.

- [ ] **Passo 5: commit** — «Zuccheri, fibre e sale: i tre valori nei dati e nei calcoli».

---

### Task 2: Le istruzioni per Claude

**File:**
- Modifica: `tools/claude-rules.mjs` (`EXAMPLE`, `rules()`, il paragrafo finale di `claudeRules()`)
- Test: `test/claude-rules.test.mjs`

**Interfacce:**
- Usa: `L.computeNutrition` del Task 1.
- Produce: un esempio che l'app accetta, con i sette valori per ingrediente e il sale fino «q.b.».

- [ ] **Passo 1: scrivi i test**

In `test/claude-rules.test.mjs`:
- nell'elenco del test «the instructions keep the transcription rules» aggiungi `'"sugars"'`, `'"fiber"'`, `'"salt"'`, `"sodio × 2,5"`, `"acqua di cottura"` e `"compreso quello aggiunto in cucina"`;
- aggiungi questo test:

```js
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
```

- [ ] **Passo 2: verifica che falliscano**

Esegui: `node --test test/claude-rules.test.mjs`
Atteso: FAIL, `ditalini sugars` (e nell'altro test `"sugars"`).

- [ ] **Passo 3: aggiorna `tools/claude-rules.mjs`**

- **`EXAMPLE`.** Ogni `per100` ha le chiavi nell'ordine `kcal, protein, carbs, sugars, fat, fiber, salt`:
  - ditalini: `3.5, 3, 0` (zuccheri, fibre, sale);
  - ceci lessati: `1, 6, 0.6`;
  - brodo vegetale: `0.3, 0, 0.5`;
  - olio extravergine: `0, 0, 0`;
  - aglio: `1, 2, 0`.
  - Dopo l'aglio c'è il sale fino: `{"qty": null, "unit": "", "name": "sale fino", "note": "", "aisle": "Spezie e condimenti", "group": "", "grams": 1, "eaten": 1, "per100": {"kcal": 0, "protein": 0, "carbs": 0, "sugars": 0, "fat": 0, "fiber": 0, "salt": 100}}`.
  - L'ultimo passaggio finisce con «, finché sono al dente, poi aggiusta di sale fino.».
  - `nutrition` diventa `{"kcal": 528, "protein": 19, "carbs": 78, "sugars": 5, "fat": 15, "fiber": 10, "salt": 2.5}`. Sono i valori calcolati: kcal 528,3, zuccheri 4,77, fibre 9,63, sale 2,47.
- **Regola `"per100"`.** Il nuovo testo è: `'"per100": valori per 100 g dell\'ingrediente come lo compri, numeri: kcal, proteine (protein), carboidrati (carbs), di cui zuccheri (sugars), grassi (fat), fibre (fiber) e sale (salt), in grammi tranne le kcal. Scrivili tutti, con 0 per quello che l\'ingrediente non contiene. Il sale è quello delle tabelle nutrizionali (sodio × 2,5); per il sale da cucina è 100.'`
- **Regola nuova sul sale**, subito dopo `"eaten"`: `'Il sale conta tutto, anche quello aggiunto in cucina: se la ricetta sala il piatto o l\'acqua di cottura, il sale sta tra gli ingredienti con la dose del materiale oppure "q.b." e "grams" stimati; in "eaten" la parte che resta nel cibo (per l\'acqua della pasta, che si butta, solo quella che la pasta assorbe).'`
- **Regola `"nutrition"`.** Il nuovo testo è: `'"nutrition": tua stima per UNA porzione, numeri: kcal, proteine (protein), carboidrati (carbs), di cui zuccheri (sugars), grassi (fat) e fibre (fiber) in grammi interi, e sale (salt) in grammi con un decimale, compreso quello aggiunto in cucina; serve solo se i valori degli ingredienti mancano.'`
- **Paragrafo finale.** Il nuovo testo è: `I valori per porzione (calorie, proteine, carboidrati, zuccheri, grassi, fibre e sale) li calcola l'app da "grams", "eaten" e "per100": scrivili per ogni ingrediente, anche quando la dose è "q.b." (stima una quantità ragionevole).`

- [ ] **Passo 4: verifica che passino**

Esegui: `node --test test/claude-rules.test.mjs && npm test`
Atteso: PASS. Passano anche i test che già c'erano: il sale fino è nominato nei passaggi, la modalità cucina lo trova e le calorie restano 528.

- [ ] **Passo 5: commit** — «Zuccheri, fibre e sale: le istruzioni per Claude».

---

### Task 3: La ricetta e Modifica

**File:**
- Modifica: `src/app.js` (`renderDetail`, `mountEditor`, `collectEditor`)
- Modifica: `src/styles.css`
- Modifica: `test/ui_check.py` (nuova `task_valori`, `TASKS["valori"]`)

**Interfacce:**
- Usa: `nutrition` con `sugars`, `fiber` e `salt` (Task 1).
- Produce:
  - `VALORI`, le ricette finte del test, usate anche dal Task 4;
  - nella sezione `.nutri` le righe `.macro`, una per valore e nell'ordine Proteine, Carboidrati, di cui zuccheri, Grassi, Fibre, Sale (le tre nuove senza `.bar`);
  - in Modifica i campi `#ed-sug`, `#ed-fib` e `#ed-salt`.

- [ ] **Passo 1: scrivi il test**

```python
VALORI = {
    "rpomodoro": {"title": "Pasta al pomodoro", "course": "Primo", "servings": 2, "nutritionSource": "calcolate",
                  "ingredients": [{"qty": 160, "unit": "g", "name": "spaghetti", "note": "", "aisle": "Pasta, riso e cereali", "group": ""}],
                  "steps": ["Cuoci gli spaghetti."],
                  "nutrition": {"kcal": 450, "protein": 14, "carbs": 80, "fat": 8, "sugars": 9, "fiber": 6, "salt": 2.1}},
    "rbistecca": {"title": "Bistecca ai ferri", "course": "Secondo", "servings": 1, "nutritionSource": "calcolate",
                  "ingredients": [{"qty": 250, "unit": "g", "name": "bistecca", "note": "", "aisle": "Carne e pesce", "group": ""}],
                  "steps": ["Cuoci la bistecca sulla griglia."],
                  "nutrition": {"kcal": 300, "protein": 25, "carbs": 0, "fat": 20, "sugars": 0, "fiber": 0, "salt": 0.4}},
}
SALATA = {
    "mestolo": 1, "title": "Spaghetti aglio e olio", "author": "", "course": "Primo", "servings": 2, "prepMin": 5, "cookMin": 10,
    "ingredients": [
        {"qty": 200, "unit": "g", "name": "spaghetti", "note": "", "aisle": "Pasta, riso e cereali", "group": "",
         "grams": 200, "eaten": 1, "per100": {"kcal": 350, "protein": 12, "carbs": 70, "sugars": 3, "fat": 1.5, "fiber": 3, "salt": 0}},
        {"qty": 3, "unit": "cucchiaio", "name": "olio extravergine", "note": "", "aisle": "Spezie e condimenti", "group": "",
         "grams": 30, "eaten": 1, "per100": {"kcal": 884, "protein": 0, "carbs": 0, "sugars": 0, "fat": 100, "fiber": 0, "salt": 0}},
        {"qty": None, "unit": "", "name": "sale grosso", "note": "", "aisle": "Spezie e condimenti", "group": "",
         "grams": 22, "eaten": 0.1, "per100": {"kcal": 0, "protein": 0, "carbs": 0, "sugars": 0, "fat": 0, "fiber": 0, "salt": 100}},
    ],
    "steps": ["Lessa gli spaghetti in acqua con il sale grosso.", "Condisci con l'olio extravergine."],
    "nutrition": {"kcal": 999, "protein": 1, "carbs": 1, "sugars": 1, "fat": 1, "fiber": 1, "salt": 9}, "notes": "",
}


def task_valori(browser):
    page = open_page(browser, hash_="#r-rpomodoro", opts={"extra": VALORI})
    rows = page.locator(".nutri .macro")
    expect(rows).to_have_count(6, timeout=5000)
    want = [("Proteine", "14 g"), ("Carboidrati", "80 g"), ("di cui zuccheri", "9 g"), ("Grassi", "8 g"), ("Fibre", "6 g"), ("Sale", "2,1 g")]
    for i, (label, value) in enumerate(want):
        expect(rows.nth(i)).to_contain_text(label)
        expect(rows.nth(i).locator("b")).to_have_text(value)
    for i in (2, 4, 5):
        expect(rows.nth(i).locator(".bar")).to_have_count(0)
    # «di cui zuccheri» stays on one line, as tall as «Fibre»
    assert abs(rows.nth(2).bounding_box()["height"] - rows.nth(4).bounding_box()["height"]) < 2
    shot(page, "valori-ricetta")
    # a value the dish does not have shows as 0
    page.goto(URL + "#r-rbistecca")
    expect(rows.nth(2).locator("b")).to_have_text("0 g", timeout=5000)
    expect(rows.nth(4).locator("b")).to_have_text("0 g")
    expect(rows.nth(5).locator("b")).to_have_text("0,4 g")
    # Modifica shows the three values and saves a salt typed with the comma
    page.goto(URL + "#r-rpomodoro")
    page.click("[data-act='edit']")
    expect(page.locator("#ed-sug")).to_have_value("9")
    expect(page.locator("#ed-fib")).to_have_value("6")
    expect(page.locator("#ed-salt")).to_have_value("2,1")
    shot(page, "valori-modifica")
    page.fill("#ed-salt", "1,8")
    page.click("[data-act='save']")
    expect(rows.nth(5).locator("b")).to_have_text("1,8 g", timeout=5000)
    expect(page.locator(".nutri")).to_contain_text("inserite a mano")
    # a recipe saved before 5.1: no new rows, empty fields, and saving it adds nothing
    page.goto(URL + "#r-rcarbonara1")
    expect(rows).to_have_count(3, timeout=5000)
    page.click("[data-act='edit']")
    expect(page.locator("#ed-sug")).to_have_value("")
    expect(page.locator("#ed-fib")).to_have_value("")
    expect(page.locator("#ed-salt")).to_have_value("")
    page.click("[data-act='save']")
    expect(page.locator("h1.r-title")).to_have_text("Spaghetti alla carbonara", timeout=5000)
    expect(rows).to_have_count(3)
    expect(page.locator(".nutri")).to_contain_text("stimate dall'IA")
    # pasted from Claude: the values come from the ingredients, the salt of the pasta water for the part eaten
    page.goto(URL + "#importa")
    page.fill("#imp-text", json.dumps(SALATA, ensure_ascii=False))
    page.click("[data-act='imp-save']")
    expect(page.locator("h1.r-title")).to_have_text("Spaghetti aglio e olio", timeout=5000)
    expect(rows.nth(2).locator("b")).to_have_text("3 g")
    expect(rows.nth(4).locator("b")).to_have_text("3 g")
    expect(rows.nth(5).locator("b")).to_have_text("1,1 g")
    page.context.close()


TASKS["valori"] = task_valori
```

- [ ] **Passo 2: verifica che fallisca**

Esegui: `node build.mjs && python3 test/ui_check.py valori`
Atteso: FAIL, perché `.nutri .macro` conta 3 righe e non 6.

- [ ] **Passo 3: implementa**

- **`renderDetail`.**
  - Dopo la riga «Carboidrati» va la riga «di cui zuccheri»; dopo «Grassi» vanno «Fibre» e «Sale».
  - Ognuna c'è solo se il valore non è `null`.
  - Sono `<div class="macro plain">` con due figli: l'etichetta e `<b>`.
  - Il sale si scrive con `Intl.NumberFormat("it-IT", { maximumFractionDigits: 1 })`, gli altri valori con `fmtInt`.
- **Modifica.**
  - In «Valori per porzione», dopo i quattro campi di oggi, vengono «Zuccheri g» (`#ed-sug`), «Fibre g» (`#ed-fib`) e «Sale g» (`#ed-salt`, `inputmode="decimal"`).
  - Il valore del sale si mostra con la virgola.
  - Il salvataggio passa `sugars`, `fiber` e `salt` dentro `nutrition`.
  - Un campo vuoto non crea la chiave (lo fa `normNutrition`, Task 1). Così una ricetta salvata prima mantiene la provenienza dei valori.
- **CSS.**
  - Nelle righe `.macro.plain` l'etichetta occupa le prime due colonne della griglia, e quella di «di cui zuccheri» rientra un poco ed è in grigio.
  - `.nut-grid` resta a quattro colonne, e a due sotto i 420 px.

- [ ] **Passo 4: verifica che passi**

Esegui: `node build.mjs && python3 test/ui_check.py && npm test`
Atteso: in uscita compaiono tutti i `task …: ok`, `task valori: ok` compreso, e «no console errors». Guarda `test/shots/valori-ricetta.png` e `valori-modifica.png`.

- [ ] **Passo 5: commit** — «Zuccheri, fibre e sale: la ricetta e Modifica».

---

### Task 4: Il totale del giorno nel Piano

**File:**
- Modifica: `src/app.js` (`renderPlan`)
- Modifica: `src/styles.css`
- Modifica: `test/ui_check.py` (nuova `task_piano_valori`, `TASKS["piano-valori"]`)

**Interfacce:**
- Usa: `L.dayNutrition` (Task 1) e `VALORI` (Task 3).
- Produce: nella testata del giorno, `<p class="day-n">` con la riga dei valori, solo quando c'è almeno un valore oltre alle calorie.

- [ ] **Passo 1: scrivi il test**

```python
def task_piano_valori(browser):
    page = open_page(browser, hash_="#piano", opts={"extra": VALORI})
    days = page.locator("#plan .day")
    expect(days).to_have_count(7, timeout=5000)
    # recipes saved before 5.1: only the values they have
    days.nth(1).click()
    expect(page.locator(".day-n")).to_have_text("Proteine 33 g · Carboidrati 125 g · Grassi 20 g")
    # new recipes: a serving of each, value by value
    days.nth(3).click()
    expect(page.locator(".day-n")).to_have_count(0)
    for meal, title in (("pranzo", "Pasta al pomodoro"), ("cena", "Bistecca ai ferri")):
        page.click(".meal[data-meal='%s'] [data-act='plan-add']" % meal)
        page.fill("#pick-q", title)
        page.locator(".pick button", has_text=title).click()
        expect(page.locator(".meal[data-meal='%s'] .pitem" % meal)).to_contain_text(title)
    expect(page.locator(".day-k")).to_contain_text("750")
    expect(page.locator(".day-n")).to_have_text("Proteine 39 g · Carboidrati 80 g (zuccheri 9 g) · Grassi 28 g · Fibre 6 g · Sale 2,5 g")
    shot(page, "valori-piano")
    # old and new recipes on the same day: what there is, with no warning
    days.nth(0).click()
    page.click(".meal[data-meal='pranzo'] [data-act='plan-add']")
    page.fill("#pick-q", "Pasta al pomodoro")
    page.locator(".pick button", has_text="Pasta al pomodoro").click()
    expect(page.locator(".day-n")).to_have_text("Proteine 46 g · Carboidrati 150 g (zuccheri 9 g) · Grassi 48 g · Fibre 6 g · Sale 2,1 g")
    page.context.close()


TASKS["piano-valori"] = task_piano_valori
```

- [ ] **Passo 2: verifica che fallisca**

Esegui: `node build.mjs && python3 test/ui_check.py piano-valori`
Atteso: FAIL, perché non trova `.day-n`.

- [ ] **Passo 3: implementa**

- **`renderPlan`.** Calcola `L.dayNutrition` sulle voci del giorno.
  - Sotto `.day-k`, che non cambia, va `<p class="day-n">` con le parti presenti nell'ordine Proteine, Carboidrati, Grassi, Fibre, Sale, unite da « · ».
  - Gli zuccheri stanno tra parentesi dopo i carboidrati («Carboidrati 80 g (zuccheri 9 g)»); se mancano i carboidrati sono una parte a sé, «Zuccheri N g».
  - Il sale si scrive come nella ricetta.
  - Senza nessuna di queste parti il paragrafo non c'è.
- **CSS.** `.day-n` occupa tutta la riga della testata, sotto il nome del giorno, in grigio come `.day-k` e a 14px.

- [ ] **Passo 4: verifica che passi**

Esegui: `node build.mjs && python3 test/ui_check.py && npm test`
Atteso: in uscita compaiono tutti i `task …: ok`, `task piano-valori: ok` compreso, e «no console errors». Guarda `test/shots/valori-piano.png`.

- [ ] **Passo 5: commit** — «Zuccheri, fibre e sale: il totale del giorno nel Piano».

---

## Dopo l'unione su main

Questi passi li fa chi chiude il ramo, dopo la revisione finale.

1. Esegui tutta la CI: `npm test`, `npm --prefix ponte test`, `node build.mjs`, `ui_check`, `runtime_check`, `e2e_check` e `pwa_check`.
2. Unisci su main e fai il push. Simone l'ha già autorizzato l'11 dicembre, se le prove passano.
3. Controlla che il workflow «Pubblica» sia verde.
4. Solo dopo, rigenera le istruzioni (`node tools/claude-rules.mjs <file>.md`) e sostituisci il documento delle istruzioni nel progetto Claude dove si trascrivono le ricette.
5. Nel documento di rilascio aggiorna la riga 5.1 con «pubblicata, da provare sul telefono».
6. Chiedi a Simone la prova descritta nel collaudo della spec. La 5.1 si spunta solo dopo quella prova.
