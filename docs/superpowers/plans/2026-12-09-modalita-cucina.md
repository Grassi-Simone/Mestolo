# Modalità cucina: piano di lavoro

> **Per chi esegue:** sotto-skill richiesta: superpowers:executing-plans o superpowers:subagent-driven-development, un task alla volta. I passi usano le caselle (`- [ ]`).

**Obiettivo:** la modalità cucina guida un passaggio alla volta, con gli ingredienti di ogni passaggio e i tempi in evidenza, a schermo acceso, e riprende dallo stesso passaggio se Mestolo viene chiuso.

**Architettura:** le regole sono funzioni pure in `src/logic.js` (`stepIngredients`, `markTimes`, `freshCook`), provate con node in `test/cook.test.js`. La schermata è la nuova rotta `#cucina-<id>` in `src/app.js`, con gli stili in `src/styles.css`. La cottura in corso sta in `localStorage` e lo schermo acceso usa la Screen Wake Lock API di Chrome. Le istruzioni per Claude cambiano in `tools/claude-rules.mjs`.

**Tecnologie:** JavaScript senza librerie, `node --test`, Playwright in Python con il runtime finto (`test/ui_check.py`, `test/mock-runtime.js`).

**Spec:** `docs/superpowers/specs/2026-12-09-modalita-cucina-design.md`

## Vincoli globali

- Costo zero, funziona senza rete, dati solo sul telefono. Nessun file nuovo da caricare nell'app: il codice va in `src/logic.js`, `src/app.js` e `src/styles.css`, così `build.mjs` e il service worker non cambiano.
- Nel repository solo ricette inventate, test compresi.
- Le ricette e il backup non cambiano. La cottura in corso sta solo in `localStorage`, chiave `"mestolo-cucina"`, e non entra nel backup.
- Niente timer né suoni.
- Testi esatti: «Cucina», «Porzioni», «Ingredienti», «Inizia», «Indietro», «Avanti», «Fine», «2 di 6» (passaggio di totale), «Note», «Stai cucinando «<titolo>»», «Riprendi», «Ricetta non trovata».
- La cottura salvata vale 6 ore: `L.COOK_TTL = 6 * 60 * 60 * 1000`.
- Stile: riquadri arrotondati come `.btn` (14px) e `.card` (18px); la rotta `cucina` usa i colori della sezione `ricette`.
- Prima di ogni commit: `npm test`, e per i task 3 e 4 anche `node build.mjs && python3 test/ui_check.py`. Alla fine gira tutta la CI: `npm test`, `node build.mjs`, `python3 test/ui_check.py`, `python3 test/runtime_check.py`, `python3 test/e2e_check.py`, `python3 test/pwa_check.py`.

## Punti da controllare nella revisione

1. Nomi attaccati a un apostrofo o a una preposizione articolata, come «l'uovo» o «dell'olio»: si riconoscono come la parola da sola. Test: `forme`, nel Task 1.
2. Porzioni diverse da quelle della ricetta, anche nei «q.b. (tot …)»: le dosi si ricalcolano. Test: `lasagna` a 8 porzioni nel Task 1, 4 porzioni nel Task 3.
3. Una cottura salvata su un passaggio che non c'è più, perché la ricetta ora ha meno passaggi: si riparte dall'ultimo, senza errori. Test: `far`, nel Task 4.
4. Una cottura salvata per una ricetta cancellata: niente striscia, e il suo indirizzo mostra «Ricetta non trovata». Test: `lost` nel Task 4, `gone` nel Task 3.
5. Un telefono che non tiene lo schermo acceso, o che rifiuta la richiesta: la modalità cucina funziona e in console non c'è nessun errore. Test: gli ultimi due casi del Task 4.

---

### Task 1: Gli ingredienti di ogni passaggio

**File:**
- Modifica: `src/logic.js` (nuova funzione `stepIngredients`, aggiunta all'export `api`)
- Test: `test/cook.test.js` (nuovo)

**Interfacce:**
- Usa: `normText`, `groupIngredients`, `scaleQty`, `formatQty` di `src/logic.js`.
- Produce: `L.stepIngredients(recipe, servings)`. `recipe` ha `servings`, `ingredients` (`{qty, unit, name, note?, group?}`) e `steps` (stringhe). Restituisce un array per passaggio, lungo quanto `recipe.steps`. Ogni elemento è `{name, note, dose}`, tre stringhe, nell'ordine in cui il testo nomina gli ingredienti.

- [ ] **Passo 1: scrivi i test**

```js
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

test("a step that uses only part of an ingredient shows q.b. with the total", () => {
  const lasagna = {
    servings: 4,
    ingredients: [ing(150, "g", "parmigiano reggiano", "grattugiato"), ing(50, "g", "burro"), ing(2, "cucchiaio", "olio extravergine")],
    steps: ["Copri con la besciamella e un po' di parmigiano reggiano.", "A metà cottura aggiungi il burro.", "Completa con un filo d'olio extravergine."],
  };
  const out = L.stepIngredients(lasagna, 4);
  assert.equal(out[0][0].dose, "q.b. (tot 150 g)");
  assert.equal(out[1][0].dose, "50 g");
  assert.equal(out[2][0].dose, "q.b. (tot 2 cucchiai)");
  assert.equal(L.stepIngredients(lasagna, 8)[0][0].dose, "q.b. (tot 300 g)");
  const resto = { servings: 4, ingredients: [ing(150, "g", "parmigiano reggiano")], steps: ["Spolvera con il parmigiano reggiano rimasto."] };
  assert.deepEqual(L.stepIngredients(resto, 4), [[row("parmigiano reggiano", "q.b. (tot 150 g)")]]);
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
    [row("latte intero", "250 ml"), row("olio extravergine", "q.b. (tot 2 cucchiai)")],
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
```

- [ ] **Passo 2: verifica che falliscano**

Esegui: `node --test test/cook.test.js`
Atteso: FAIL, `L.stepIngredients is not a function`.

- [ ] **Passo 3: implementa `stepIngredients(recipe, servings)` in `src/logic.js` e aggiungila all'export**

Le regole, nell'ordine in cui si applicano:
- **Parole.** Il testo passa da `normText`. Poi apostrofi e tutto ciò che non è lettera o cifra diventano spazi. Ogni parola di più di 3 lettere perde la vocale finale e resta la radice: «uova» e «uovo» diventano «uov». Nomi e passaggi si confrontano per radici.
- **Righe.** Le righe sono quelle di `groupIngredients(recipe.ingredients)`, nell'ordine della lista, ognuna con la sua preparazione (`group`, oppure `""`). Due righe con le stesse radici sono lo stesso nome.
- **Corrispondenze.** Un nome si trova quando le sue radici compaiono di seguito nel passaggio. Un nome di più parole si trova anche dalla sola parola principale. La parola principale è la prima, oppure quella dopo «di» o «d» se la prima è una di `costa coste spicchio spicchi foglia foglie rametto rametti ciuffo ciuffi fetta fette cubetto cubetti gambo gambi mazzetto bustina bustine pizzico filetto filetti`. Vale solo se ha almeno 4 lettere e se nessuna riga con un nome diverso contiene la stessa radice.
- **Sovrapposizioni.** Tra due corrispondenze che coprono parole in comune vince quella con più parole. A parità di parole vince il nome intero sulla parola principale.
- **Parte.** Una corrispondenza usa solo una parte dell'ingrediente in due casi. Il primo: prima del nome, saltando fino a 2 parole tra `di del dello della dei degli delle d dell l il lo la i gli le`, c'è una di `po poco poca pochi poche filo velo parte meta resto goccio pizzico spolverata`. Il secondo: subito dopo il nome c'è una di `rimasto rimasta rimasti rimaste restante restanti`.
- **Preparazione del passaggio.** Si guardano i nomi trovati nel passaggio che stanno in una preparazione sola. Se indicano tutti la stessa preparazione, quella è la preparazione del passaggio e diventa anche l'ultima riconosciuta. Un nome che sta in più preparazioni prende la riga della preparazione del passaggio. Se lì non c'è, prende quella dell'ultima preparazione riconosciuta nei passaggi precedenti. Se non c'è nemmeno lì, resta incerto.
- **Prima menzione.** Le righe già mostrate si tengono in un insieme. Un nome risolto mostra la sua riga solo se non è già stata mostrata. Un nome incerto prende le sue righe non ancora mostrate:
  - se hanno tutte la stessa quantità e unità, ne mostra una;
  - altrimenti mostra una voce sola, con dose `"<dose> <preparazione con l'iniziale minuscola>"` per ogni riga, unite da `" · "`; una riga senza preparazione ha solo la dose.
  
  In tutti e due i casi le righe prese contano come mostrate.
- **Dose.** La dose è `formatQty(scaleQty(qty, recipe.servings, servings), unit)`. Se il passaggio usa solo una parte, diventa `"q.b. (tot " + dose + ")"`, oppure resta `"q.b."` se la dose era già «q.b.».
- **Ordine.** Le voci compaiono nell'ordine della prima corrispondenza nel testo. `name` e `note` sono quelli della riga, con `note` uguale a `""` se manca.

- [ ] **Passo 4: verifica che passino**

Esegui: `node --test test/cook.test.js && npm test`
Atteso: PASS, 9 test in `cook.test.js` e nessun test rotto negli altri file.

- [ ] **Passo 5: commit**

```bash
git add src/logic.js test/cook.test.js
git commit -m "Modalità cucina: gli ingredienti di ogni passaggio"
```

---

### Task 2: Tempi evidenziati e durata della cottura salvata

**File:**
- Modifica: `src/logic.js` (`markTimes`, `freshCook`, `COOK_TTL`, aggiunti all'export)
- Test: `test/cook.test.js`

**Interfacce:**
- Produce: `L.markTimes(text)`, un array di `{text, mark}`. I pezzi uniti ridanno il testo, e quelli vuoti non ci sono. `L.freshCook(saved, now)` restituisce `true` se `saved.at` è un numero e `now - saved.at <= L.COOK_TTL`. `L.COOK_TTL` vale `21600000`.

- [ ] **Passo 1: aggiungi i test a `test/cook.test.js`**

```js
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
```

- [ ] **Passo 2: verifica che falliscano**

Esegui: `node --test test/cook.test.js`
Atteso: FAIL, `L.markTimes is not a function`.

- [ ] **Passo 3: implementa `markTimes(text)`, `freshCook(saved, now)` e `COOK_TTL` in `src/logic.js`**

`markTimes` usa una sola espressione regolare globale, senza distinguere maiuscole e minuscole, e taglia il testo intorno alle sue corrispondenze. Le corrispondenze sono di due tipi.

Tempi:
- un «circa », «almeno », «altri » o «ancora » facoltativo;
- un numero: cifre con decimali facoltativi, anche come intervallo con «-» o «–». Oppure una di queste parole: `un una uno un' mezz' due tre quattro cinque sei sette otto nove dieci dodici quindici venti trenta quaranta cinquanta`;
- un'unità: `secondi secondo minuti minuto min ore ora`, a parola intera;
- una coda facoltativa: « e mezzo», « e mezza» o « e <cifre> minuti».

Temperature: cifre seguite da «°C», «°» o «gradi».

- [ ] **Passo 4: verifica che passino**

Esegui: `node --test test/cook.test.js && npm test`
Atteso: PASS, 12 test in `cook.test.js`.

- [ ] **Passo 5: commit**

```bash
git add src/logic.js test/cook.test.js
git commit -m "Modalità cucina: tempi e temperature evidenziati, cottura salvata per 6 ore"
```

---

### Task 3: La schermata della modalità cucina

**File:**
- Modifica: `src/app.js`: `parseHash`, `onRoute`, `mount`, `update`, `renderDetail`, la mappa `ACTIONS`, e la nuova funzione `renderCook`.
- Modifica: `src/styles.css`
- Test: `test/ui_check.py` (nuova `task_cucina`, `TASKS["cucina"]`)

**Interfacce:**
- Usa: `L.stepIngredients` del Task 1, `L.markTimes` del Task 2, e inoltre `L.groupIngredients`, `L.scaleQty`, `L.formatQty`, `missingHTML()`, `esc`, `icon`, `go`.
- Produce, usato dal Task 4:
  - la rotta `#cucina-<id>`, con `state.route === "cucina"`, `state.param = id` e `document.body.dataset.route = state.route`;
  - `state.cook = {id, step, servings, checked}`, oppure `null`. `step` vale 0 per la schermata iniziale e da 1 a N per i passaggi. `checked` sono gli indici delle righe spuntate, nell'ordine della lista per preparazione;
  - `enterCook(id)`, che prepara `state.cook` quando si entra;
  - le azioni `cook`, `cook-start`, `cook-prev`, `cook-next`, `cook-close`, `cook-check` (con `data-i`), `cook-minus`, `cook-plus`;
  - le classi usate dai test: `.cook-head`, `.cook-serv output`, `.cook-list h3`, `.cook-list .cook-ing` (`.on` quando è spuntata), `.cook-box .cook-ing` con `.q` per la dose, `.n` per il nome e `small` per la nota, `.cook-text mark`, `.cook-bar`, `.cook-count`.

- [ ] **Passo 1: scrivi il test in `test/ui_check.py` e registralo come `TASKS["cucina"] = task_cucina`**

```python
def task_cucina(browser):
    page = open_page(browser, hash_="#r-rtorta3")
    expect(page.locator("h1.r-title")).to_have_text("Torta di mele della nonna", timeout=5000)
    page.click("[data-act='cook']")
    expect(page).to_have_url(re.compile(r"#cucina-rtorta3$"))
    expect(page.locator("#tabs")).to_be_hidden()
    expect(page.locator("#appbar")).to_be_hidden()
    expect(page.locator(".cook-head")).to_contain_text("Torta di mele della nonna")
    # start screen: servings, the whole list by preparation, ticks
    expect(page.locator(".cook-serv output")).to_have_text("8 porzioni")
    rows = page.locator(".cook-list .cook-ing")
    expect(rows).to_have_count(5)
    expect(page.locator(".cook-list h3")).to_have_text(["Per l'impasto", "Per la copertura"])
    farina = rows.filter(has_text="farina 00")
    expect(farina).to_contain_text("250 g")
    farina.click()
    expect(farina).to_have_class(re.compile(r"\bon\b"))
    expect(page.locator(".cook-count")).to_have_text("Ingredienti")
    for _ in range(4):
        page.click("[data-act='cook-minus']")
    expect(page.locator(".cook-serv output")).to_have_text("4 porzioni")
    expect(farina).to_contain_text("125 g")
    shot(page, "cucina-inizio")
    page.click("[data-act='cook-start']")
    # step 1: what the step uses, in text order, for 4 servings
    expect(page.locator(".cook-count")).to_have_text("1 di 3")
    box = page.locator(".cook-box .cook-ing")
    expect(box.locator(".n")).to_have_text(["uova", "zucchero"])
    expect(box.filter(has_text="zucchero")).to_contain_text("75 g")
    # the step number sits between Indietro and Avanti
    prev, count, nxt = (page.locator(s).bounding_box() for s in ("[data-act='cook-prev']", ".cook-count", "[data-act='cook-next']"))
    assert prev["x"] + prev["width"] <= count["x"] and count["x"] + count["width"] <= nxt["x"], (prev, count, nxt)
    shot(page, "cucina-passaggio")
    page.click("[data-act='cook-next']")
    expect(page.locator(".cook-count")).to_have_text("2 di 3")
    expect(box.locator(".n")).to_have_text(["farina 00", "mele"])
    expect(box.filter(has_text="mele")).to_contain_text("a fette")
    page.click("[data-act='cook-next']")
    # last step: no ingredients, time and temperature marked, Avanti becomes Fine
    expect(page.locator(".cook-count")).to_have_text("3 di 3")
    expect(page.locator(".cook-box")).to_have_count(0)
    expect(page.locator(".cook-text mark")).to_have_text(["180 °C", "45 minuti"])
    expect(page.locator("[data-act='cook-next']")).to_have_text("Fine")
    page.click("[data-act='cook-prev']")
    expect(page.locator(".cook-count")).to_have_text("2 di 3")
    page.click("[data-act='cook-next']")
    page.click("[data-act='cook-next']")
    # Fine: back to the recipe, with the servings chosen while cooking
    expect(page).to_have_url(re.compile(r"#r-rtorta3$"))
    expect(page.locator("#tabs")).to_be_visible()
    expect(page.locator(".stepper output").first).to_have_text("4 porzioni")
    page.click("[data-act='cook']")
    expect(page.locator(".cook-count")).to_have_text("Ingredienti")
    page.click("[data-act='cook-close']")
    expect(page).to_have_url(re.compile(r"#r-rtorta3$"))
    # the status bar keeps the colour of the recipes
    tc = lambda: page.locator('meta[name="theme-color"]').first.get_attribute("content")
    page.goto(URL + "#ricette")
    ricette = tc()
    page.goto(URL + "#cucina-rtorta3")
    expect(page.locator(".cook-head")).to_be_visible()
    assert tc() == ricette, (tc(), ricette)
    page.context.close()
    # read-only: cooking still works
    ro = open_page(browser, opts={"readOnly": True}, hash_="#r-rtorta3")
    expect(ro.locator("[data-act='cook']")).to_be_visible(timeout=5000)
    expect(ro.locator("[data-act='edit']")).to_have_count(0)
    ro.context.close()
    # a recipe that does not exist, and one without steps
    gone = open_page(browser, hash_="#cucina-rnope")
    expect(gone.locator("h1")).to_have_text("Ricetta non trovata", timeout=5000)
    gone.goto(URL + "#nuova")
    gone.fill("#ed-title", "Insalata veloce")
    gone.click("[data-act='save']")
    expect(gone.locator("h1.r-title")).to_have_text("Insalata veloce")
    expect(gone.locator("[data-act='cook']")).to_have_count(0)
    gone.context.close()
```

- [ ] **Passo 2: verifica che fallisca**

Esegui: `node build.mjs && python3 test/ui_check.py cucina`
Atteso: FAIL, il test non trova `[data-act='cook']` nel tempo di attesa.

- [ ] **Passo 3: implementa la rotta e la schermata in `src/app.js`**

**Rotta e pagina della ricetta**
- `parseHash` riconosce `#cucina-<id>`. In `onRoute`, la sezione di `cucina` è `ricette`, e si imposta `document.body.dataset.route`. `mount` e `update` chiamano `renderCook()` per la rotta `cucina`, come fanno con `renderDetail()` per `ricetta`.
- `renderDetail` disegna sempre il blocco `.actions`. Dentro c'è «Cucina» (`data-act="cook"`, icona `chef`) quando la ricetta ha passaggi. «Modifica» e «Aggiungi al piano» restano solo con il permesso di scrittura.

**Entrata e uscita**
- `renderCook()` chiama `enterCook(id)` appena la ricetta è caricata, se `state.cook` non è già di quella ricetta. Così anche l'apertura diretta di `#cucina-<id>` funziona.
- `enterCook(id)` lascia `state.cook` com'è se è già di quella ricetta. Altrimenti lo crea con `{id, step: 0, servings: state.servings[id] || r.servings, checked: []}`.
- `cook-close` torna a `r-<id>` e lascia `state.cook` com'è.
- «Fine» mette `state.cook = null` e torna a `r-<id>`.

**`renderCook()`**
- Se la ricetta manca, si comporta come `renderDetail`: `missingHTML()` a dati caricati, lo scheletro prima.
- In alto, `.cook-head` è la fascia della sezione, con il titolo in `h1` e la ✕ (`data-act="cook-close"`, `aria-label="Chiudi la modalità cucina"`).
- **Passo 0, schermata iniziale:**
  - `.cook-serv`, con lo stepper come nella ricetta: `cook-minus` e `cook-plus` tra 1 e 50. Aggiornano anche `state.servings[id]`, e l'output dice «1 porzione» oppure «N porzioni»;
  - `.cook-list`, con un `h3` per preparazione e le righe `button.cook-ing[data-act=cook-check][data-i]`, ognuna con `.q`, `.n` e la nota in `small`. Un tocco aggiunge o toglie l'indice della riga da `checked`, e la riga spuntata ha la classe `on`;
  - la sezione «Note», se la ricetta ne ha.
- **Passi da 1 a N:**
  - `.cook-box`, presente solo se il passaggio ha ingredienti, con le voci di `L.stepIngredients(r, servings)[step - 1]`;
  - `p.cook-text`, fatto con `L.markTimes`: ogni pezzo passa da `esc`, e i tempi stanno dentro `<mark>`.
- **`.cook-bar`, fissa in basso**, divisa in tre colonne `1fr auto 1fr`:
  - a sinistra «Indietro» (`cook-prev`, icona `left`), solo dal passo 1 in poi;
  - al centro `.cook-count`, con «Ingredienti» al passo 0 e «n di N» nei passaggi;
  - a destra «Inizia» (`cook-start`, icona `right`) al passo 0, «Avanti» (`cook-next`, icona `right`) nei passaggi, e «Fine» (icona `check`) sull'ultimo.
- A ogni cambio di passo la pagina torna in cima.

- [ ] **Passo 4: aggiungi gli stili in `src/styles.css`**

- `body[data-route=cucina] #appbar` e `body[data-route=cucina] #tabs` sono nascosti.
- `.cook-box` ha `border-radius: 18px` e lo sfondo `var(--surface)`. Le righe `.cook-ing` seguono la griglia di `.ing-row`.
- `.cook-text` usa 22px con interlinea 1,45.
- `mark` usa lo sfondo `var(--sec-soft)`, il colore del testo, `border-radius: 6px` e un piccolo margine orizzontale.
- `.cook-bar` è fissa in basso come `#tabs`, con i pulsanti `.btn`.

- [ ] **Passo 5: verifica che passi**

Esegui: `node build.mjs && python3 test/ui_check.py && npm test`
Atteso: in uscita compaiono tutti i `task …: ok`, `task cucina: ok` compreso, e «no console errors»; `npm test` passa.

- [ ] **Passo 6: commit**

```bash
git add src/app.js src/styles.css test/ui_check.py
git commit -m "Modalità cucina: la schermata, dalla lista iniziale all'ultimo passaggio"
```

---

### Task 4: Ripresa, striscia «Stai cucinando» e schermo acceso

**File:**
- Modifica: `src/app.js`: `enterCook`, `onRoute`, `init`, `mountList`, `renderGrid`, `ACTIONS`, con le nuove funzioni `loadCook`, `saveCook`, `forgetCook`, `wakeOn` e `wakeOff`.
- Modifica: `src/styles.css` (solo se la striscia ha bisogno di qualcosa in più di `.nag`)
- Test: `test/ui_check.py`, con il parametro `init` in `open_page`, la costante `WAKE`, la nuova `task_cucina_ripresa` e `TASKS["cucina-ripresa"]`.

**Interfacce:**
- Usa: `state.cook`, `enterCook(id)` e le azioni del Task 3; `L.freshCook` e `L.COOK_TTL` del Task 2.
- Produce:
  - `const COOK_KEY = "mestolo-cucina"`, salvato come `{id, step, servings, checked, at}`;
  - le azioni `cook-resume` e `cook-dismiss`;
  - il contenitore `#cook-nag`, che contiene una `.nag`;
  - `open_page(browser, ..., init="")` in `test/ui_check.py`.

- [ ] **Passo 1: scrivi il test**

In `open_page` aggiungi `init=""`: se non è vuoto, `page.add_init_script(init)` prima di `page.goto`. Poi:

```python
WAKE = """
window.__wl = [];
Object.defineProperty(navigator, "wakeLock", { configurable: true, value: { request: async (type) => {
  const s = new EventTarget(); s.released = false;
  s.release = async () => { if (s.released) return; s.released = true; window.__wl.push("release"); s.dispatchEvent(new Event("release")); };
  window.__wl.push(type); window.__lastLock = s; return s; } } });
"""


def task_cucina_ripresa(browser):
    page = open_page(browser, hash_="#r-rtorta3", init=WAKE)
    wl = lambda: page.evaluate("window.__wl")
    page.click("[data-act='cook']", timeout=5000)
    expect(page.locator(".cook-count")).to_have_text("Ingredienti")
    assert wl() == ["screen"], wl()
    # Chrome drops the lock while Mestolo is in the background: coming back asks again
    page.evaluate("window.__lastLock.release()")
    page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
    page.wait_for_function("window.__wl.length === 3")
    assert wl() == ["screen", "release", "screen"], wl()
    page.click("[data-act='cook-start']")
    page.click("[data-act='cook-next']")
    expect(page.locator(".cook-count")).to_have_text("2 di 3")
    # Android closes Mestolo while a timer is set elsewhere: it reopens on the same step
    page.reload()
    expect(page.locator(".cook-count")).to_have_text("2 di 3", timeout=5000)
    # leaving lets the screen sleep; Cucina brings back the same step
    page.click("[data-act='cook-close']")
    page.wait_for_function("window.__wl.includes('release')")
    page.click("[data-act='cook']")
    expect(page.locator(".cook-count")).to_have_text("2 di 3")
    # reopening the app on the recipe list offers to resume
    page.goto(URL + "#ricette")
    page.reload()
    nag = page.locator("#cook-nag .nag")
    expect(nag).to_contain_text("Stai cucinando «Torta di mele della nonna»", timeout=5000)
    nag.locator("[data-act='cook-resume']").click()
    expect(page.locator(".cook-count")).to_have_text("2 di 3")
    # Fine forgets the cooking
    page.click("[data-act='cook-next']")
    page.click("[data-act='cook-next']")
    expect(page).to_have_url(re.compile(r"#r-rtorta3$"))
    page.goto(URL + "#ricette")
    page.reload()
    expect(page.locator(".card").first).to_be_visible(timeout=5000)
    expect(page.locator("#cook-nag .nag")).to_have_count(0)
    # so does the strip's ✕
    page.goto(URL + "#cucina-rtorta3")
    expect(page.locator(".cook-count")).to_have_text("Ingredienti", timeout=5000)
    page.goto(URL + "#ricette")
    page.reload()
    page.locator("#cook-nag [data-act='cook-dismiss']").click(timeout=5000)
    expect(page.locator("#cook-nag .nag")).to_have_count(0)
    page.reload()
    expect(page.locator(".card").first).to_be_visible(timeout=5000)
    expect(page.locator("#cook-nag .nag")).to_have_count(0)
    page.context.close()
    saved = "localStorage.setItem('mestolo-cucina', JSON.stringify(%s));"
    # older than 6 hours: no strip, and Cucina starts again from the list
    old = open_page(browser, hash_="#ricette", init=saved % "{id: 'rtorta3', step: 2, servings: 8, checked: [], at: Date.now() - 7 * 3600 * 1000}")
    expect(old.locator(".card").first).to_be_visible(timeout=5000)
    expect(old.locator("#cook-nag .nag")).to_have_count(0)
    old.goto(URL + "#cucina-rtorta3")
    expect(old.locator(".cook-count")).to_have_text("Ingredienti")
    old.context.close()
    # a saved step the recipe no longer has: the last one
    far = open_page(browser, hash_="#cucina-rtorta3", init=saved % "{id: 'rtorta3', step: 9, servings: 8, checked: [], at: Date.now()}")
    expect(far.locator(".cook-count")).to_have_text("3 di 3", timeout=5000)
    far.context.close()
    # a recipe deleted since: no strip
    lost = open_page(browser, hash_="#ricette", init=saved % "{id: 'rgone', step: 1, servings: 2, checked: [], at: Date.now()}")
    expect(lost.locator(".card").first).to_be_visible(timeout=5000)
    expect(lost.locator("#cook-nag .nag")).to_have_count(0)
    lost.context.close()
    # a phone without the screen lock, or one that refuses it: cooking works, no console errors
    for init in (
        "Object.defineProperty(navigator, 'wakeLock', {configurable: true, value: undefined});",
        "Object.defineProperty(navigator, 'wakeLock', {configurable: true, value: {request: async () => { throw new DOMException('no', 'NotAllowedError'); }}});",
    ):
        p = open_page(browser, hash_="#cucina-rtorta3", init=init)
        p.click("[data-act='cook-start']", timeout=5000)
        expect(p.locator(".cook-count")).to_have_text("1 di 3")
        p.context.close()
```

- [ ] **Passo 2: verifica che fallisca**

Esegui: `node build.mjs && python3 test/ui_check.py cucina-ripresa`
Atteso: FAIL, con `AssertionError: []`, perché lo schermo acceso non è mai stato chiesto.

- [ ] **Passo 3: implementa in `src/app.js`**

**Salvataggio della cottura**
- `loadCook()` legge e interpreta `COOK_KEY` dentro un try/catch, e restituisce `null` se manca o non si legge.
- `saveCook()` scrive `state.cook` con `at: Date.now()` dopo ogni cambio: entrata, passo, porzioni, spunte.
- `forgetCook()` cancella la chiave. Anche gli errori di `localStorage` si ignorano.

**Entrata, «Fine» e ✕**
- `enterCook(id)` legge `loadCook()`. Se la cottura salvata è di `id` ed è ancora valida per `L.freshCook(saved, Date.now())`, riparte da lì: `step` viene limitato tra 0 e il numero di passaggi, e `state.servings[id]` prende le porzioni salvate. Altrimenti inizia una cottura nuova. In tutti e due i casi chiama `saveCook()`, che sostituisce la cottura di un'altra ricetta.
- «Fine» chiama `forgetCook()`. La ✕ lascia la cottura salvata.

**Striscia «Stai cucinando»**
- In `init`, prima di caricare i dati, si fa una cosa sola: se la rotta è `ricette` e la cottura salvata è ancora valida, si mette `state.cookNag = saved`; altrimenti `null`.
- `mountList` aggiunge `<div id="cook-nag"></div>` prima di `#backup-nag`.
- `renderGrid` mostra la striscia quando `state.loaded`, `state.cookNag` e `rec(state.cookNag.id)` ci sono tutti. La striscia è una `.nag` con:
  - il testo «Stai cucinando «<titolo>»»;
  - il pulsante `.btn.sm` «Riprendi» (`cook-resume`);
  - un `icon-btn` con l'icona `x` (`cook-dismiss`, `aria-label="Non riprendere"`).
- `cook-resume` mette `state.cookNag = null` e va a `cucina-<id>`.
- `cook-dismiss` chiama `forgetCook()`, mette `state.cookNag = null` e chiama `renderGrid()`.

**Schermo acceso**
- `wakeOn()` agisce solo se c'è `navigator.wakeLock` e non c'è già un blocco o una richiesta in corso. Chiede `request("screen")`, tiene il blocco ricevuto e lo azzera sul suo evento `release`. Ogni errore si ignora in silenzio, senza `console.error`.
- `wakeOff()` rilascia il blocco se c'è.
- Si chiama `wakeOn()` quando la rotta diventa `cucina`, e `wakeOff()` in `onRoute` quando la si lascia.
- Un ascoltatore di `visibilitychange` chiama `wakeOn()` se la pagina è visibile e la rotta è `cucina`.

- [ ] **Passo 4: verifica che passi**

Esegui: `node build.mjs && python3 test/ui_check.py && npm test`
Atteso: in uscita compaiono tutti i `task …: ok`, `task cucina-ripresa: ok` compreso, e «no console errors».

- [ ] **Passo 5: commit**

```bash
git add src/app.js src/styles.css test/ui_check.py
git commit -m "Modalità cucina: ripresa dallo stesso passaggio e schermo acceso"
```

---

### Task 5: Istruzioni per Claude, nomi uguali alla lista

**File:**
- Modifica: `tools/claude-rules.mjs` (la regola su `"steps"`)
- Test: `test/claude-rules.test.mjs`

**Interfacce:**
- Usa: `L.stepIngredients` del Task 1, e inoltre `doc` ed `example()` già presenti nel file di test.

- [ ] **Passo 1: aggiungi i test**

```js
test("the instructions ask to call ingredients in the steps by their name in the list", () => {
  assert.ok(doc.includes("con lo stesso nome della lista"));
});

test("the cooking mode finds every ingredient of the example in its steps", () => {
  const out = JSON.parse(example());
  const r = L.normalizeRecipe(Object.assign({}, out, { source: "claude" }), 1);
  const found = L.stepIngredients(r, r.servings).flat().map((x) => x.name);
  assert.deepEqual(found.slice().sort(), r.ingredients.map((i) => i.name).sort());
});
```

- [ ] **Passo 2: verifica**

Esegui: `node --test test/claude-rules.test.mjs`
Atteso: il primo test fallisce. Il secondo passa già, perché l'esempio usa i nomi della lista: resta come contratto tra le istruzioni e la modalità cucina.

- [ ] **Passo 3: cambia la regola in `tools/claude-rules.mjs`**

La frase sui passaggi diventa: `Ogni passaggio nomina gli ingredienti che usa con lo stesso nome della lista (se nella lista c'è "latte intero", scrivi "il latte intero", non "il latte"): mai "tutti gli ingredienti" o "gli ingredienti della salsa", elencali per nome.`

- [ ] **Passo 4: verifica che passino**

Esegui: `npm test`
Atteso: PASS, con 11 test in `claude-rules.test.mjs`.

- [ ] **Passo 5: commit**

```bash
git add tools/claude-rules.mjs test/claude-rules.test.mjs
git commit -m "Istruzioni per Claude: nei passaggi gli ingredienti si chiamano come nella lista"
```

---

## Dopo l'unione su main

Questi passi non sono codice. Li fa chi chiude il ramo, dopo la revisione finale e il push.

1. Controlla che il workflow «Pubblica» sia verde sul commit unito.
2. Rigenera le istruzioni con `node tools/claude-rules.mjs <file>` e carica il file al posto di `claude/mestolo-trascrizione.md` nel progetto Claude.
3. Aggiorna il documento di rilascio:
   - riga 5.4: niente timer, ingredienti in ogni passaggio, tempi in evidenza;
   - voce del collaudo sulla modalità cucina: quella della spec;
   - riga «Modalità cucina con timer» nella tabella con Avocadish;
   - rischio «Il timer non suona a schermo spento», che non vale più.
4. Aggiorna `claude/mestolo-progetto.md` con le decisioni del 9 dicembre.
5. Chiedi a Simone la prova sul telefono descritta nel collaudo della spec. La 5.4 si spunta solo dopo quella prova.
