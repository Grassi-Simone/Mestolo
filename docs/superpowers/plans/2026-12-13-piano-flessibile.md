# Piano più flessibile: piano di lavoro

> **Per chi esegue:** sotto-skill richiesta: superpowers:executing-plans, un task alla volta. Alla fine c'è il revisore separato, come ha chiesto Simone.

**Obiettivo:** spostare un piatto del Piano in un altro giorno o pasto della stessa settimana; vedere tutta la settimana su una pagina e stamparla o salvarla in PDF.

**Architettura:**
- La funzione pura `L.moveItem` sposta una voce del Piano; un foglio sul modello di «Aggiungi al piano» sceglie giorno e pasto.
- La nuova rotta `#settimana` mostra `state.plan` di `state.week`, già caricato all'avvio da `subscribeWeek`. Sul telefono è un elenco per giorno, in stampa una tabella.
- La stampa usa `window.print()` e regole `@media print`.

**Spec:** `docs/superpowers/specs/2026-12-13-piano-flessibile-design.md`

## Vincoli globali

- Testi esatti:
  - «Sposta» sul piatto; nel foglio il titolo «Sposta» e il pulsante «Sposta a <giorno lungo>, <pasto minuscolo>»;
  - l'avviso «Spostato a <giorno lungo>, <pasto minuscolo>»;
  - il link «Tutta la settimana»;
  - nella pagina il titolo «Settimana <L.weekLabel(week)>», il pulsante «Stampa o PDF» e il testo «Niente in programma» per un giorno vuoto;
  - nella stampa il titolo del documento «Mestolo – Settimana <L.weekLabel(week)>».
- Una porzione si scrive «Nome · N» nella pagina e «Nome (N)» nella tabella. Una ricetta che non c'è più si scrive «Ricetta eliminata».
- In sola lettura non c'è «Sposta»; pagina e stampa ci sono.
- Prima di ogni commit: `npm test`, `node build.mjs` e `python3 test/ui_check.py`.

## Punti da controllare nella revisione

1. Una settimana molto piena (due piatti in ogni pasto, titoli lunghi): il PDF va a capo tra un giorno e l'altro, mai dentro un giorno, e i titoli vanno a capo dentro la cella. Test: `task_stampa`, Task 3.
2. Con il telefono in tema scuro la stampa resta nera su bianco. Test: `task_stampa`.
3. In sola lettura ci sono pagina e stampa, ma non «Sposta». Test: `task_sposta` e `task_settimana`.
4. Una ricetta eliminata nel Piano compare come «Ricetta eliminata» nella pagina e nella tabella, e non ha «Sposta». Test: `task_sposta` e `task_settimana`.
5. Spostare un piatto nello stesso giorno e pasto in cui già si trova non cambia niente. Test: Task 1.

---

### Task 1: Sposta

**File:** `src/logic.js` (nuova `moveItem`, export), `src/app.js` (`planItemHTML`, foglio dello spostamento, `ACTIONS`), `src/styles.css`, `test/plan.test.js` (nuovo), `test/ui_check.py` (`task_sposta`, `TASKS["sposta"]`)

**Interfacce:**
- Produce `L.moveItem(items, id, day, meal) → items`, un array nuovo.
  - La voce `id` passa al giorno e pasto indicati e va in fondo all'array.
  - Se `id` non esiste, o se giorno e pasto sono quelli di prima, restituisce l'array dato così com'è.
  - L'array dato non cambia mai.

- [ ] **Passo 1: scrivi il test della funzione** (`test/plan.test.js`)

```js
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
```

- [ ] **Passo 2:** esegui `node --test test/plan.test.js`. Atteso: FAIL, `L.moveItem is not a function`.
- [ ] **Passo 3:** implementa `moveItem` in `src/logic.js` e mettila negli export.
- [ ] **Passo 4:** esegui `node --test test/plan.test.js && npm test`. Atteso: PASS.
- [ ] **Passo 5: scrivi la prova dello schermo**

```python
def task_sposta(browser):
    page = open_page(browser, hash_="#piano")
    days = page.locator("#plan .day")
    expect(days).to_have_count(7, timeout=5000)
    days.nth(0).click()
    item = page.locator(".meal[data-meal='cena'] .pitem", has_text="Spaghetti alla carbonara")
    item.locator("[data-act='plan-move']").click()
    sheet = page.locator("#sheet")
    expect(sheet).to_contain_text("Spaghetti alla carbonara")
    tuesday = sheet.locator("[data-act='mv-day']").nth(1)
    tuesday_key = tuesday.get_attribute("data-day")
    tuesday.click()
    sheet.locator("[data-act='mv-meal'][data-meal='pranzo']").click()
    confirm = sheet.locator("[data-act='move-confirm']")
    expect(confirm).to_have_text(re.compile(r"Sposta a martedì .*, pranzo"))
    shot(page, "sposta-foglio")
    confirm.click()
    expect(page.locator("#toast")).to_contain_text("Spostato a martedì")
    expect(page.locator(".meal[data-meal='cena'] .pitem", has_text="Spaghetti alla carbonara")).to_have_count(0)
    days.nth(1).click()
    expect(page.locator(".meal[data-meal='pranzo'] .pitem a")).to_have_text(["Pasta e ceci", "Spaghetti alla carbonara"])
    p1 = [i for i in stored_plan(page)["items"] if i["id"] == "p1"][0]
    assert p1["day"] == tuesday_key and p1["meal"] == "pranzo", p1
    # a deleted recipe can only be removed
    days.nth(2).click()
    gone = page.locator(".pitem", has_text="Ricetta eliminata")
    expect(gone).to_have_count(1)
    expect(gone.locator("[data-act='plan-move']")).to_have_count(0)
    page.context.close()
    ro = open_page(browser, hash_="#piano", opts={"readOnly": True})
    expect(ro.locator("#plan .day")).to_have_count(7, timeout=5000)
    ro.locator("#plan .day").nth(0).click()
    expect(ro.locator(".pitem", has_text="Spaghetti alla carbonara")).to_have_count(1)
    expect(ro.locator("[data-act='plan-move']")).to_have_count(0)
    ro.context.close()


TASKS["sposta"] = task_sposta
```

(Se `stored_plan` restituisce già l'elenco delle voci e non il documento, si usa quello.)

- [ ] **Passo 6:** esegui `node build.mjs && python3 test/ui_check.py sposta`. Atteso: FAIL, `plan-move` non esiste.
- [ ] **Passo 7: implementa.**
  - In `planItemHTML`, se si può scrivere e la ricetta esiste, il titolo e un pulsante piccolo «Sposta» (`data-act="plan-move" data-id`) stanno uno sotto l'altro nella stessa colonna. La griglia di `.pitem` non cambia.
  - `plan-move` apre il foglio con:
    - il titolo «Sposta» e il nome della ricetta;
    - i giorni con `daysHTML(state.week, giorno, "mv-day")`;
    - i pasti come `sh-meal`, con `data-act="mv-meal"`;
    - il pulsante `move-confirm`.
  - Lo stato del foglio parte dal giorno e dal pasto attuali del piatto.
  - `move-confirm` salva con `savePlan(L.moveItem(state.plan, id, giorno, pasto))`, chiude il foglio e mostra l'avviso. Se giorno e pasto non sono cambiati, chiude soltanto.
  - Il Piano resta sul giorno che stavi guardando.
- [ ] **Passo 8:** esegui `node build.mjs && python3 test/ui_check.py && npm test`. Atteso: tutto ok, nessun errore in console. Guarda `sposta-foglio.png` e il Piano su un telefono stretto (360 px).
- [ ] **Passo 9: commit** — «Piano: spostare un piatto in un altro giorno o pasto».

### Task 2: La pagina della settimana

**File:** `src/app.js` (`parseHash`, `onRoute`, `mount`/`update`, `renderPlan`, nuove `mountWeek` e `renderWeek`), `src/styles.css`, `test/ui_check.py` (`task_settimana`, `TASKS["settimana"]`)

**Interfacce:** produce la rotta `settimana`, che usa la scheda e la fascia del Piano, e `<div class="week-page">` con `.week-list` e un `.wday` per ogni giorno.

- [ ] **Passo 1: scrivi la prova dello schermo**

```python
def task_settimana(browser):
    page = open_page(browser, hash_="#piano")
    expect(page.locator("#plan .day")).to_have_count(7, timeout=5000)
    page.click(".week-all")
    expect(page).to_have_url(re.compile(r"#settimana$"))
    expect(page.locator(".week-page h1")).to_have_text(re.compile(r"^Settimana "))
    expect(page.locator("#tabs a.on")).to_have_attribute("data-tab", "piano")
    days = page.locator(".week-list .wday")
    expect(days).to_have_count(7)
    expect(days.nth(0)).to_contain_text("Cena")
    expect(days.nth(0)).to_contain_text("Spaghetti alla carbonara · 2")
    expect(days.nth(1)).to_contain_text("Porridge alla cannella · 2")
    expect(days.nth(1)).to_contain_text("Pasta e ceci · 2")
    expect(days.nth(2)).to_contain_text("Ricetta eliminata")
    expect(days.nth(4)).to_contain_text("Niente in programma")
    shot(page, "settimana")
    page.context.close()
    ro = open_page(browser, hash_="#settimana", opts={"readOnly": True})
    expect(ro.locator(".week-list .wday")).to_have_count(7, timeout=5000)
    expect(ro.locator("[data-act='week-print']")).to_have_count(1)
    ro.context.close()


TASKS["settimana"] = task_settimana
```

- [ ] **Passo 2:** esegui `node build.mjs && python3 test/ui_check.py settimana`. Atteso: FAIL, perché non trova `.week-all`.
- [ ] **Passo 3: implementa.**
  - `parseHash` riconosce `settimana`; la scheda attiva e la fascia sono quelle del Piano.
  - Nella barra della settimana del Piano, accanto al titolo, c'è il link `<a class="week-all" href="#settimana">Tutta la settimana</a>`, con lo stile del pulsante «Questa settimana».
  - `mountWeek` disegna l'intestazione del Piano e `.week-page`, con:
    - `h1` «Settimana …»;
    - il pulsante `week-print` «Stampa o PDF», che in questo task non fa ancora niente;
    - `.week-list`, con un `.wday` per giorno: il titolo con il giorno lungo e la maiuscola, poi per ogni pasto con piatti una riga «Pasto» seguita dalle voci «Nome · N»; un giorno senza piatti ha «Niente in programma».
  - La pagina si ridisegna quando cambia il Piano, come `renderPlan`.
- [ ] **Passo 4:** esegui `node build.mjs && python3 test/ui_check.py && npm test`. Atteso: tutto ok.
- [ ] **Passo 5: commit** — «Piano: la pagina con tutta la settimana».

### Task 3: La stampa

**File:** `src/app.js` (`renderWeek` con la tabella, azione `week-print`), `src/styles.css` (`@media print`), `test/mock-runtime.js` (opzione `fullWeek`), `test/ui_check.py` (`task_stampa`, `TASKS["stampa"]`)

- [ ] **Passo 1: aggiungi al runtime finto l'opzione `fullWeek: n`.** Riempie ogni giorno e ogni pasto della settimana corrente con `n` piatti presi a rotazione dalle quattro ricette finte, con id `f<giorno><pasto><k>` e 2 porzioni. Sostituisce le voci del Piano di prova.
- [ ] **Passo 2: scrivi la prova dello schermo**

```python
def task_stampa(browser):
    stub = "window.print = () => { window.__printed = (window.__printed || 0) + 1; };"
    page = open_page(browser, hash_="#settimana", init=stub)
    expect(page.locator(".week-list .wday")).to_have_count(7, timeout=5000)
    page.click("[data-act='week-print']")
    assert page.evaluate("window.__printed") == 1
    assert page.evaluate("document.title") == "Mestolo – Settimana " + page.evaluate("document.querySelector('.week-page h1').textContent.replace(/^Settimana /, '')")
    page.emulate_media(media="print")
    expect(page.locator(".week-table")).to_be_visible()
    expect(page.locator(".week-list")).to_be_hidden()
    expect(page.locator("#tabs")).to_be_hidden()
    expect(page.locator("[data-act='week-print']")).to_be_hidden()
    rows = page.locator(".week-table tbody tr")
    expect(rows).to_have_count(7)
    expect(rows.nth(0).locator("td").nth(3)).to_contain_text("Spaghetti alla carbonara (2)")
    expect(rows.nth(2)).to_contain_text("Ricetta eliminata")
    pdf = page.pdf(prefer_css_page_size=True, print_background=True)
    (SHOTS / "settimana.pdf").write_bytes(pdf)
    assert pdf.count(b"/Type /Page") - pdf.count(b"/Type /Pages") == 1
    page.context.close()
    # dark phone: still black on white; a very full week breaks between days, never inside one
    full = open_page(browser, hash_="#settimana", opts={"fullWeek": 2})
    full.emulate_media(media="print", color_scheme="dark")
    expect(full.locator(".week-table tbody tr")).to_have_count(7, timeout=5000)
    assert full.evaluate("getComputedStyle(document.querySelector('.week-table')).color") == "rgb(0, 0, 0)"
    assert full.evaluate("getComputedStyle(document.body).backgroundColor") in ("rgb(255, 255, 255)", "rgba(0, 0, 0, 0)")
    assert full.evaluate("getComputedStyle(document.querySelector('.week-table tbody tr')).breakInside") == "avoid"
    pdf = full.pdf(prefer_css_page_size=True, print_background=True)
    (SHOTS / "settimana-piena.pdf").write_bytes(pdf)
    assert pdf.count(b"/Type /Page") - pdf.count(b"/Type /Pages") <= 2
    full.context.close()


TASKS["stampa"] = task_stampa
```

- [ ] **Passo 3:** esegui `node build.mjs && python3 test/ui_check.py stampa`. Atteso: FAIL, perché il pulsante non stampa.
- [ ] **Passo 4: implementa.**
  - `renderWeek` aggiunge `<table class="week-table">`:
    - in testa, il giorno e i quattro pasti;
    - una riga per giorno, con `th` per il giorno («Lun 14») e una `td` per ogni pasto, con le voci «Nome (N)» una sotto l'altra.
  - `week-print` imposta `document.title` a «Mestolo – Settimana …», chiama `window.print()` e rimette il titolo dopo l'evento `afterprint`.
  - Sullo schermo `.week-table` è nascosta.
  - `@media print`:
    - nasconde barra, schede, avviso, pulsanti e `.week-list`, e mostra la tabella;
    - nero su bianco anche col tema scuro;
    - `@page { size: A4 landscape; margin: 12mm }`;
    - `tr { break-inside: avoid }`;
    - i titoli vanno a capo dentro la cella.
- [ ] **Passo 5:** esegui `node build.mjs && python3 test/ui_check.py && npm test`. Atteso: tutto ok. Apri `settimana.pdf` e `settimana-piena.pdf` come immagini (`pdftoppm`) e guardale.
- [ ] **Passo 6: commit** — «Piano: stampa o PDF della settimana».

## Dopo

1. Revisione finale del revisore separato, poi un solo giro di correzioni.
2. Tutta la CI.
3. Unione su main e push: Simone ha autorizzato la pubblicazione quando passano le prove.
4. Controlla che «Pubblica» sia verde.
5. Nel documento di rilascio segna la 5.3 come «pubblicata, da provare sul telefono».
6. Chiedi a Simone la prova del collaudo. La 5.3 si spunta solo dopo la prova.
