# Voto e ordinamento: piano di lavoro

> **Per chi esegue:** sotto-skill richiesta: superpowers:executing-plans o superpowers:subagent-driven-development, un task alla volta. I passi usano le caselle (`- [ ]`).

**Obiettivo:** dare un voto da 1 a 5 stelle alle ricette, mostrarlo sulle schede e ordinare il Ricettario per «Recenti», «Voto» o «Nome».

**Architettura:** il voto è il campo `rating` della ricetta, ripulito da `L.normRating`. L'ordine è la funzione pura `L.sortRecipes`, che `sortedRecipes()` in `src/app.js` usa per tutte le liste di ricette. La scelta dell'ordine sta in `localStorage`.

**Tecnologie:** JavaScript senza librerie, `node --test`, Playwright in Python con il runtime finto.

**Spec:** `docs/superpowers/specs/2026-12-09-voto-ordinamento-design.md`

## Vincoli globali

- Costo zero, funziona senza rete, dati solo sul telefono. Il codice va in `src/logic.js`, `src/app.js`, `src/styles.css` e `src/body.html`.
- `rating`: intero da 1 a 5, oppure 0 se non c'è voto. Le ricette senza il campo valgono 0.
- Ordini: `"recenti"`, `"voto"`, `"nome"`, salvati in `localStorage` alla chiave `"mestolo-ordine"`, fuori dal backup. Senza una scelta valida vale `"recenti"`.
- Testi esatti: «Ordina:», «Recenti», «Voto», «Nome», «Com'è venuta?», «Voto: N su 5».
- La griglia 2x2 della scheda non cambia. Il cuore e il filtro «Preferite» restano come sono.
- Prima di ogni commit: `npm test`, e per i task 2 e 3 anche `node build.mjs && python3 test/ui_check.py`.

## Punti da controllare nella revisione

1. Ricette salvate prima, senza voto: nessuna stella accesa, nessuna pillola, in fondo all'ordine per voto. Test: le ricette finte, nei Task 2 e 3.
2. Un voto strano in un backup, come 7: si comporta come «nessun voto», senza errori. Test: `rstrana` nel Task 2.
3. Una scelta d'ordine salvata male in `localStorage`: vale «Recenti». Test: l'ultimo caso del Task 3.
4. Un voto cambiato mentre il Ricettario è ordinato per voto: tornando alla lista l'ordine è già aggiornato. Test: il Task 3.
5. Sola lettura: il voto si vede ma non si tocca, e in cucina non compare «Com'è venuta?». Test: `ro` nel Task 2.

---

### Task 1: Il voto nella ricetta e l'ordine delle ricette

**File:**
- Modifica: `src/logic.js` (`normRating`, `SORTS`, `sortRecipes`, il campo `rating` in `normalizeRecipe`, export)
- Test: `test/rating.test.js` (nuovo)

**Interfacce:**
- Produce:
  - `L.normRating(v)`: restituisce `v` se è un intero da 1 a 5, altrimenti 0;
  - `L.SORTS = ["recenti", "voto", "nome"]`;
  - `L.sortRecipes(list, order)`: restituisce un array nuovo e lascia `list` com'era.

- [ ] **Passo 1: scrivi i test**

```js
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
```

- [ ] **Passo 2: verifica che falliscano**

Esegui: `node --test test/rating.test.js`
Atteso: FAIL, `L.normRating is not a function`.

- [ ] **Passo 3: implementa in `src/logic.js`**

- `normalizeRecipe` aggiunge `out.rating = normRating(r.rating)`.
- `sortRecipes` confronta:
  - per «Recenti»: `createdAt` decrescente, poi `updatedAt` decrescente, con 0 al posto di un valore mancante;
  - per «Voto»: `normRating` decrescente, poi l'ordine «Recenti»;
  - per «Nome»: `title.localeCompare(altro, "it", { sensitivity: "base" })`, poi l'ordine «Recenti».

- [ ] **Passo 4: verifica che passino**

Esegui: `node --test test/rating.test.js && npm test`
Atteso: PASS, 6 test in `rating.test.js` e nessun test rotto negli altri file.

- [ ] **Passo 5: commit** — «Voto e ordinamento: il voto nella ricetta e l'ordine delle ricette».

---

### Task 2: Le stelle nella ricetta, sulla scheda e alla fine della cottura

**File:**
- Modifica: `src/app.js`, cioè `sane`, `renderDetail`, `cardHTML`, `renderCook`, `saveEditor`, l'importazione da Claude, la mappa `ACTIONS` e la nuova funzione `setRating`.
- Modifica: `src/body.html` (nuovo simbolo `i-star`), `src/styles.css`
- Modifica: `test/ui_check.py` (nuova `task_voto`, `TASKS["voto"]`)

**Interfacce:**
- Usa: `L.normRating` del Task 1.
- Produce:
  - l'azione `rate` con `data-v` da 1 a 5;
  - l'HTML delle stelle `starsHTML(r, editable)`: un `.stars` con `data-v` uguale al voto, e cinque `.star` (pulsanti se `editable`, altrimenti `span`), con la classe `on` fino al voto;
  - la pillola `.rate-dot` sulla scheda.

- [ ] **Passo 1: scrivi il test**

```python
VOTI = {
    "rvoto": {"title": "Zuppa di farro", "course": "Primo", "servings": 2, "rating": 3,
              "ingredients": [{"qty": 200, "unit": "g", "name": "farro", "note": "", "aisle": "Pasta, riso e cereali", "group": ""}],
              "steps": ["Cuoci il farro."]},
    "rstrana": {"title": "Insalata di finocchi", "course": "Contorno", "servings": 2, "rating": 7,
                "ingredients": [{"qty": 1, "unit": "", "name": "finocchio", "note": "", "aisle": "Frutta e verdura", "group": ""}],
                "steps": ["Affetta il finocchio."]},
}


def task_voto(browser):
    page = open_page(browser, hash_="#r-rtorta3", opts={"extra": VOTI})
    stars = page.locator(".d-body .stars")
    expect(stars).to_have_attribute("data-v", "0", timeout=5000)
    expect(stars.locator("button.star")).to_have_count(5)
    stars.locator("button.star").nth(3).click()
    expect(stars).to_have_attribute("data-v", "4")
    expect(stars.locator(".star.on")).to_have_count(4)
    # the card shows the rating on the photo, the other cards nothing
    page.goto(URL + "#ricette")
    card = page.locator(".card", has_text="Torta di mele della nonna")
    expect(card.locator(".rate-dot")).to_have_text("4")
    expect(page.locator(".card", has_text="Spaghetti alla carbonara").locator(".rate-dot")).to_have_count(0)
    expect(page.locator(".card", has_text="Insalata di finocchi").locator(".rate-dot")).to_have_count(0)
    # the same star again takes the rating away
    page.goto(URL + "#r-rtorta3")
    stars.locator("button.star").nth(3).click()
    expect(stars).to_have_attribute("data-v", "0")
    # Modifica keeps the rating
    stars.locator("button.star").nth(1).click()
    page.click("[data-act='edit']")
    page.click("[data-act='save']")
    expect(page.locator("h1.r-title")).to_have_text("Torta di mele della nonna")
    expect(stars).to_have_attribute("data-v", "2")
    # cooking: «Com'è venuta?» on the last step only
    page.goto(URL + "#cucina-rtorta3")
    page.click("[data-act='cook-start']")
    expect(page.locator(".cook-rate")).to_have_count(0)
    page.click("[data-act='cook-next']")
    page.click("[data-act='cook-next']")
    rate = page.locator(".cook-rate")
    expect(rate).to_contain_text("Com'è venuta?")
    rate.locator("button.star").nth(4).click()
    expect(rate.locator(".stars")).to_have_attribute("data-v", "5")
    page.click("[data-act='cook-next']")
    expect(page).to_have_url(re.compile(r"#r-rtorta3$"))
    expect(stars).to_have_attribute("data-v", "5")
    # a rating that makes no sense counts as none
    page.goto(URL + "#r-rstrana")
    expect(stars).to_have_attribute("data-v", "0")
    # a recipe pasted from Claude starts without a rating
    page.goto(URL + "#importa")
    page.fill("#imp-text", '{"mestolo": 1, "title": "Riso in bianco", "rating": 5, "ingredients": [{"qty": 80, "unit": "g", "name": "riso"}], "steps": ["Lessa il riso."]}')
    page.click("[data-act='imp-save']")
    expect(page.locator("h1.r-title")).to_have_text("Riso in bianco")
    expect(stars).to_have_attribute("data-v", "0")
    page.context.close()
    # read-only: the rating shows but cannot be changed; no rating, no stars; no question in cooking
    ro = open_page(browser, hash_="#r-rvoto", opts={"readOnly": True, "extra": VOTI})
    rs = ro.locator(".d-body .stars")
    expect(rs).to_have_attribute("data-v", "3", timeout=5000)
    expect(rs).to_have_attribute("aria-label", "Voto: 3 su 5")
    expect(rs.locator("button")).to_have_count(0)
    ro.goto(URL + "#r-rtorta3")
    expect(ro.locator("h1.r-title")).to_have_text("Torta di mele della nonna")
    expect(ro.locator(".d-body .stars")).to_have_count(0)
    ro.goto(URL + "#cucina-rvoto")
    ro.click("[data-act='cook-start']")
    expect(ro.locator(".cook-count")).to_have_text("1 di 1")
    expect(ro.locator(".cook-rate")).to_have_count(0)
    ro.context.close()
```

- [ ] **Passo 2: verifica che fallisca**

Esegui: `node build.mjs && python3 test/ui_check.py voto`
Atteso: FAIL, perché non trova `.d-body .stars`.

- [ ] **Passo 3: implementa**

**Dati**
- `sane` rimette `r.rating = L.normRating(r.rating)`.
- `saveEditor` passa a `normalizeRecipe` anche `rating: old ? old.rating : 0`.
- L'importazione da Claude passa `rating: 0` insieme a `favorite: false`.

**Voto**
- `setRating(v)` funziona come `toggleFav`: con il permesso di scrittura, il voto diventa `v`, oppure 0 se era già `v`. Aggiorna subito `state.recipes`, ridisegna la vista aperta (`renderDetail` o `renderCook`) e salva con `writeDoc` senza toccare `createdAt`. Se il salvataggio fallisce, torna al voto di prima come fa `toggleFav`.

**Disegno**
- `starsHTML(r, editable)`:
  - se è modificabile, è un gruppo `role="group" aria-label="Voto"` di pulsanti `data-act="rate" data-v="1..5"`, con `aria-label="1 stella"`, `"2 stelle"` e così via, e `aria-pressed` vero solo sulla stella del voto;
  - altrimenti è `role="img" aria-label="Voto: N su 5"` con cinque `span`.
  
  Le stelle sono l'icona `star` del nuovo simbolo `i-star` in `src/body.html`: piena quando è `on`, vuota altrimenti, color ocra come le calorie, con pulsanti di almeno 44px.
- `renderDetail` mette `starsHTML` nel `header` della ricetta, dopo l'autore:
  - modificabile, se c'è il permesso di scrittura;
  - in sola lettura, solo se il voto è maggiore di 0.
- `cardHTML` aggiunge, se il voto è maggiore di 0, `<span class="rate-dot" aria-label="Voto: N su 5">` con l'icona `star` e il numero. La pillola sta in alto a sinistra, come `.fav-dot` sta a destra.
- `renderCook`, sull'ultimo passaggio e solo con il permesso di scrittura, aggiunge sotto `.cook-text` una `section.cook-rate` con «Com'è venuta?» e `starsHTML(r, true)`.

- [ ] **Passo 4: verifica che passi**

Esegui: `node build.mjs && python3 test/ui_check.py && npm test`
Atteso: in uscita compaiono tutti i `task …: ok`, `task voto: ok` compreso, e «no console errors».

- [ ] **Passo 5: commit** — «Voto e ordinamento: le stelle nella ricetta, sulla scheda e alla fine della cottura».

---

### Task 3: L'ordine nel Ricettario

**File:**
- Modifica: `src/app.js`, cioè `state`, `sortedRecipes`, `mountList`, `renderGrid` e `ACTIONS`.
- Modifica: `src/styles.css`
- Modifica: `test/ui_check.py` (nuova `task_ordine`, `TASKS["ordine"]`)

**Interfacce:**
- Usa: `L.SORTS` e `L.sortRecipes` del Task 1, e `VOTI` del Task 2.
- Produce:
  - `state.order`, letto all'avvio da `localStorage["mestolo-ordine"]`;
  - l'azione `sort` con `data-o`;
  - la riga `#sort.sort-row`, con un pulsante `.chip` per ordine, che ha la classe `on` quando è attivo.

- [ ] **Passo 1: scrivi il test**

```python
def task_ordine(browser):
    page = open_page(browser, hash_="#ricette", opts={"extra": VOTI})
    titles = lambda: page.locator(".card h3").all_inner_texts()
    sort = page.locator("#sort")
    expect(sort).to_contain_text("Ordina:", timeout=5000)
    expect(sort.locator(".chip.on")).to_have_text("Recenti")
    sort.locator(".chip", has_text="Voto").click()
    expect(page.locator(".card h3").first).to_have_text("Zuppa di farro")
    # the unrated follow by recenti; the impossible rating 7 counts as none
    assert titles()[:3] == ["Zuppa di farro", "Insalata di finocchi", "Spaghetti alla carbonara"], titles()
    # the order holds inside a course
    page.locator("#chips .chip", has_text="Primo").click()
    expect(page.locator(".card h3")).to_have_text(["Zuppa di farro", "Spaghetti alla carbonara", "Pasta e ceci"])
    sort.locator(".chip", has_text="Nome").click()
    expect(page.locator(".card h3")).to_have_text(["Pasta e ceci", "Spaghetti alla carbonara", "Zuppa di farro"])
    # a rating changed while sorted by voto shows on the way back
    sort.locator(".chip", has_text="Voto").click()
    page.goto(URL + "#r-rceci2")
    page.locator(".d-body .stars button.star").nth(4).click()
    page.goto(URL + "#ricette")
    expect(page.locator(".card h3").first).to_have_text("Pasta e ceci")
    # the choice stays after closing the app
    sort.locator(".chip", has_text="Nome").click()
    page.reload()
    expect(page.locator("#sort .chip.on")).to_have_text("Nome", timeout=5000)
    expect(page.locator(".card h3").first).to_have_text("Insalata di finocchi")
    # an author's folder follows the same order
    page.goto(URL + "#autori")
    page.locator("a", has_text="Simone Francioni").first.click()
    expect(page.locator(".card h3")).to_have_text(["Pasta e ceci", "Spaghetti alla carbonara"])
    page.context.close()
    # a broken saved choice means Recenti
    odd = open_page(browser, hash_="#ricette", init="localStorage.setItem('mestolo-ordine', 'boh');")
    expect(odd.locator("#sort .chip.on")).to_have_text("Recenti", timeout=5000)
    odd.context.close()
```

- [ ] **Passo 2: verifica che fallisca**

Esegui: `node build.mjs && python3 test/ui_check.py ordine`
Atteso: FAIL, perché non trova «Ordina:».

- [ ] **Passo 3: implementa**

- `sortedRecipes()` restituisce `L.sortRecipes(Array.from(state.recipes.values()), state.order)`.
- `state.order` si legge all'avvio, dentro un try/catch, ed è valido solo se `L.SORTS` lo contiene.
- L'azione `sort` cambia `state.order`, lo salva in un try/catch e chiama `renderGrid()`.
- `mountList` aggiunge `<div class="sort-row" id="sort" role="group" aria-label="Ordina"></div>` subito dopo `#chips`.
- `renderGrid` disegna «Ordina:» e i tre pulsanti solo quando ci sono ricette.
- `.sort-row` è in riga, con la spaziatura di `.chips`. I pulsanti sono chip più bassi, con `min-height` 34px.

- [ ] **Passo 4: verifica che passi**

Esegui: `node build.mjs && python3 test/ui_check.py && npm test`
Atteso: in uscita compaiono tutti i `task …: ok`, `task ordine: ok` compreso, e «no console errors».

- [ ] **Passo 5: commit** — «Voto e ordinamento: l'ordine nel Ricettario».

---

## Dopo l'unione su main

Questi passi li fa chi chiude il ramo, dopo la revisione finale.

1. Esegui tutta la CI: `npm test`, `node build.mjs`, `ui_check`, `runtime_check`, `e2e_check` e `pwa_check`.
2. Unisci su main e fai il push. Simone l'ha già autorizzato il 9 dicembre, se le prove passano.
3. Controlla che il workflow «Pubblica» sia verde.
4. Nel documento di rilascio aggiorna la riga 5.6 con «pubblicata, da provare sul telefono».
5. Chiedi a Simone la prova descritta nel collaudo della spec. La 5.6 si spunta solo dopo quella prova.
