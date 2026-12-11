# Barra delle calorie e porzioni dal Piano: piano di lavoro

> **Per chi esegue:** sotto-skill richiesta: superpowers:executing-plans, un task alla volta. Simone ha chiesto di non usare il revisore separato: alla fine c'è una revisione di chi ha scritto il codice.

**Obiettivo:** sostituire le tre barre gialle con una barra divisa delle calorie, con legenda, e aprire le ricette del Piano con le porzioni del pasto.

**Architettura:** una funzione pura `L.calorieSplit` calcola le quote; `renderDetail` disegna la barra e la legenda. Il link della ricetta nel Piano diventa un'azione `plan-open`, che imposta `state.servings` prima di aprire la ricetta.

**Spec:** `docs/superpowers/specs/2026-12-11-barra-calorie-porzioni-piano-design.md`

## Vincoli globali

- Colori come variabili CSS `--m-protein`, `--m-carbs` e `--m-fat`:
  - tema chiaro: `#cf3227`, `#1f66c8` e `#a87700`;
  - tema scuro: `#e8584c`, `#5b93e6` e `#c99410`, in tutti e due i blocchi del tema scuro di `styles.css`.
- Barra: alta 8 px, estremi arrotondati, 2 px di stacco tra le parti, nessun testo. Una parte a zero non si disegna.
- Legenda: `Proteine N% · Carboidrati N% · Grassi N%`, con un quadratino del colore prima di ogni nome; il testo resta nel colore normale.
- Prima di ogni commit: `npm test`, `node build.mjs` e `python3 test/ui_check.py`.

## Punti da controllare nella revisione

1. Una ricetta di prima, con i soli quattro valori, mostra barra e legenda, perché ha proteine, carboidrati e grassi.
2. Una ricetta senza nessuno dei tre valori, o con tutti a zero, non mostra né la barra né la legenda.
3. Se si apre dal Piano una ricetta eliminata, non c'è nessun errore: nel Piano resta «Ricetta eliminata» senza link.

---

### Task 1: La barra delle calorie

**File:** `src/logic.js` (nuova `calorieSplit`, export), `src/app.js` (`renderDetail`), `src/styles.css`, `test/nutrition.test.js`, `test/ui_check.py` (`task_barra`, `TASKS["barra"]`)

**Interfacce:** produce `L.calorieSplit(nutrition) → null | [[key, pct], ...]`, con le chiavi `protein`, `carbs` e `fat` nell'ordine, solo per i valori presenti.

- [ ] **Passo 1: scrivi il test della funzione** in `test/nutrition.test.js`

```js
test("calorieSplit gives each macronutrient's share of the calories, in whole percents that add up to 100", () => {
  assert.deepEqual(L.calorieSplit({ protein: 35, carbs: 0, fat: 10 }), [["protein", 61], ["carbs", 0], ["fat", 39]]);
  assert.deepEqual(L.calorieSplit({ protein: 19, carbs: 78, fat: 15 }), [["protein", 14], ["carbs", 60], ["fat", 26]]);
  assert.deepEqual(L.calorieSplit({ protein: 10, carbs: 10, fat: null }), [["protein", 50], ["carbs", 50]]);
  assert.equal(L.calorieSplit({ protein: 0, carbs: 0, fat: 0 }), null);
  assert.equal(L.calorieSplit({ kcal: 300 }), null);
  assert.equal(L.calorieSplit(null), null);
});
```

- [ ] **Passo 2:** esegui `node --test test/nutrition.test.js`. Atteso: FAIL, `L.calorieSplit is not a function`.
- [ ] **Passo 3: implementa `calorieSplit`.** Energia per parte: 4, 4 e 9 kcal per grammo. Le percentuali si arrotondano per difetto, poi le unità che mancano a 100 vanno alle parti con il resto più grande. Se l'energia totale è 0, il risultato è `null`.
- [ ] **Passo 4:** esegui `node --test test/nutrition.test.js && npm test`. Atteso: PASS.
- [ ] **Passo 5: scrivi la prova dello schermo**

```python
def task_barra(browser):
    page = open_page(browser, hash_="#r-rpomodoro", opts={"extra": VALORI})
    split = page.locator(".nutri .split")
    expect(split.locator("i")).to_have_count(3, timeout=5000)
    expect(page.locator(".nutri .split-legend")).to_have_text("Proteine 13% · Carboidrati 71% · Grassi 16%")
    expect(page.locator(".nutri .bar")).to_have_count(0)
    expect(page.locator(".nutri .macro")).to_have_count(6)
    expect(page.locator(".nutri .macro").nth(0).locator("b")).to_have_text("14 g")
    w = [split.locator("i").nth(i).bounding_box()["width"] for i in range(3)]
    assert abs(w[1] / sum(w) - 0.71) < 0.03, w
    page.locator(".nutri").screenshot(path=SHOTS + "/barra-chiaro.png")
    # a part at zero is not drawn but stays in the legend
    page.goto(URL + "#r-rbistecca")
    expect(page.locator(".nutri .split-legend")).to_have_text("Proteine 36% · Carboidrati 0% · Grassi 64%", timeout=5000)
    expect(split.locator("i")).to_have_count(2)
    # a recipe saved before 5.1 has the three values the bar needs
    page.goto(URL + "#r-rcarbonara1")
    expect(page.locator(".nutri .split-legend")).to_have_text("Proteine 17% · Carboidrati 36% · Grassi 47%", timeout=5000)
    page.context.close()


TASKS["barra"] = task_barra
```

(`SHOTS` è la cartella delle foto usata da `shot()`: se il nome è diverso, si usa quello.)

- [ ] **Passo 6:** esegui `node build.mjs && python3 test/ui_check.py barra`. Atteso: FAIL, perché `.split` non esiste.
- [ ] **Passo 7: implementa.**
  - In `renderDetail` le tre righe con la barra diventano righe `.macro.plain`.
  - Dopo `.kcal` va `<div class="split" aria-hidden="true">`, con un `<i class="m-protein|m-carbs|m-fat">` per ogni parte maggiore di zero e `flex-grow` pari alla percentuale.
  - Sotto va `<p class="split-legend">`: per ogni parte, `<span><i class="m-…"></i>Nome N%</span>`, unite da « · ».
  - Si tolgono le regole CSS `.macro .bar` e `.macro .bar i`, e il codice che imposta la larghezza delle barre da `data-w`.
- [ ] **Passo 8:** esegui `node build.mjs && python3 test/ui_check.py && npm test`. Atteso: tutto ok, nessun errore in console. Guarda la foto in tema chiaro e in tema scuro.
- [ ] **Passo 9: commit** — «Barra delle calorie: una barra divisa con la legenda al posto delle tre barre».

### Task 2: Le porzioni dal Piano

**File:** `src/app.js` (`planItemHTML`, `ACTIONS`), `test/ui_check.py` (`task_piano_porzioni`, `TASKS["piano-porzioni"]`)

- [ ] **Passo 1: scrivi la prova dello schermo**

```python
def task_piano_porzioni(browser):
    page = open_page(browser, hash_="#piano")
    days = page.locator("#plan .day")
    expect(days).to_have_count(7, timeout=5000)
    days.nth(0).click()
    item = page.locator(".meal[data-meal='cena'] .pitem", has_text="Spaghetti alla carbonara")
    item.locator("[data-act='plan-plus']").click()
    expect(item.locator("output")).to_have_text("3")
    # the recipe opens with the servings of the meal
    item.locator("a").click()
    expect(page.locator("h1.r-title")).to_have_text("Spaghetti alla carbonara", timeout=5000)
    expect(page.locator(".d-body .sec-h .stepper output").first).to_have_text("3")
    expect(page.locator(".d-body")).to_contain_text("270 g")
    # and so does the cooking mode
    page.click("[data-act='cook']")
    expect(page.locator(".cook-serv .stepper output")).to_have_text("3")
    page.click("[data-act='cook-close']")
    # changing the servings in the recipe leaves the plan alone
    expect(page.locator("h1.r-title")).to_have_text("Spaghetti alla carbonara", timeout=5000)
    page.click("[data-act='serv-plus']")
    expect(page.locator(".d-body .sec-h .stepper output").first).to_have_text("4")
    page.goto(URL + "#piano")
    days.nth(0).click()
    expect(item.locator("output")).to_have_text("3")
    page.context.close()


TASKS["piano-porzioni"] = task_piano_porzioni
```

- [ ] **Passo 2:** esegui `node build.mjs && python3 test/ui_check.py piano-porzioni`. Atteso: FAIL, perché la ricetta si apre con 2 porzioni.
- [ ] **Passo 3: implementa.**
  - In `planItemHTML` il link riceve `data-act="plan-open"` e `data-id` (l'id della voce del Piano).
  - L'azione `plan-open` trova la voce. Se la ricetta esiste, imposta `state.servings[recipeId] = voce.servings` e apre `#r-<recipeId>`.
- [ ] **Passo 4:** esegui `node build.mjs && python3 test/ui_check.py && npm test`. Atteso: tutto ok.
- [ ] **Passo 5: commit** — «Piano: la ricetta si apre con le porzioni del pasto».

## Dopo

1. Revisione di chi ha scritto il codice, sul diff completo e sui tre punti qui sopra.
2. Tutta la CI.
3. Unione su main e push: Simone ha autorizzato la pubblicazione quando passano le prove.
4. Controlla che «Pubblica» sia verde.
5. Chiedi a Simone la prova del collaudo.
