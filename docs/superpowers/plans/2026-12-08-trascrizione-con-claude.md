# Mestolo, trascrizioni solo con Claude: piano di lavoro

> **Per chi esegue:** sotto-skill richiesta: superpowers:executing-plans (scelta in questa sessione) o superpowers:subagent-driven-development, un task alla volta. I passi usano le caselle (`- [ ]`).

**Obiettivo:** l'app smette di usare Gemini. Le ricette le trascrive Claude, in una chat dove ci sono le istruzioni per Mestolo, e la sua risposta si incolla in Importa con un tocco.

**Architettura:**
- Importa diventa "incolla e salva". Il pulsante legge gli appunti con `navigator.clipboard.readText()`. `L.readyRecipe` riconosce la risposta di Claude, e la ricetta si salva con le regole di oggi (`normalizeRecipe`, `computeNutrition`).
- Spariscono dal runtime i servizi `sample` (Gemini) e `settings` (chiave e modello).
- Le regole di trascrizione passano da `src/logic.js` a `tools/claude-rules.mjs`, che genera il documento delle istruzioni per Claude. Un test controlla che l'app accetti l'esempio del documento.

**Tecnologie:** JavaScript senza framework, Clipboard API, test runner di Node, Playwright per Python.

**Spec:** il documento "Mestolo su Android: progetto di rilascio", con la decisione dell'8 dicembre (Gemini gratuito inaffidabile, trascrizioni con Claude dentro l'abbonamento).

## Vincoli globali

- I testi dell'interfaccia sono in italiano.
- L'app nomina Claude: questo sostituisce il vincolo del rilascio 1 "nessuno nomina più Claude".
- La struttura dei dati non cambia:
  - le ricette incollate hanno `source: "claude"`;
  - le fonti vecchie (`testo`, `screenshot`, `testo+screenshot`, `manuale`) restano leggibili.
- Calorie per porzione: prima quelle calcolate dagli ingredienti (`grams`, `eaten`, `per100`), altrimenti la stima scritta nel JSON (`nutritionSource: "stima"`).
- Nessuna richiesta parte verso `generativelanguage.googleapis.com` e nell'app non c'è più una chiave.
- All'avvio l'app cancella da `localStorage` solo `gemini-key` e `gemini-model`.
- Il repository è pubblico. Nei file non vanno:
  - dati personali;
  - ricette di Simone;
  - il nome del progetto Claude;
  - il sottodominio del ponte.
- Il costo resta 0 €.
- Si pubblica solo con `npm test` e i controlli Playwright verdi.

## Revisione: dove guardare

1. **Appunti negati o API assente** (permesso rifiutato, Firefox, WebView). Compare un messaggio chiaro e il riquadro di riserva prende il fuoco: il tocco non va mai a vuoto. Test nel task 1.
2. **Cosa c'è negli appunti.** Può esserci:
   - la risposta intera di Claude, con parole intorno al blocco;
   - il solo blocco;
   - un link;
   - un testo qualsiasi;
   - la risposta d'errore di Claude.

   Test nel task 1.
3. **Doppio tocco sul pulsante:** si salva una ricetta sola. Test nel task 1.
4. **Ricette vecchie dopo l'aggiornamento:** le fonti `testo` e `screenshot` e le stime si vedono ancora, con etichette giuste. Test nel task 2.
5. **Pulizia all'avvio:** tocca solo le due voci di Gemini; il promemoria del backup resta. Test nel task 2.

---

### Task 1: Importa solo da Claude

**File:**
- Modifica:
  - `src/app.js`: `mountImport`, `transcribe` → `saveClaude`, `importError`, `emptyHTML`, le azioni `data-act`, `state.can`;
  - `src/styles.css`: via `.drop*`, `.thumb*`, `.work*`, `@keyframes stir`.
- Test:
  - `test/ui_check.py`: `task6` riscritto e prova dell'autore;
  - `test/mock-runtime.js`: appunti finti con `window.__MOCK.clip`.

**Interfacce:**
- Consuma `L.readyRecipe(text)`, `L.normalizeRecipe`, `L.computeNutrition`, `writeDoc`, `go`, `toast` (esistenti).
- Produce le azioni `data-act="imp-paste"` (pulsante principale) e `data-act="imp-save"` (salva il riquadro `#imp-text`), e `async function saveClaude(text, empty)` in `src/app.js`. `empty` è il messaggio per il testo vuoto.

**Testi:**

| Dove | Testo |
|---|---|
| Sottotitolo | "Manda a Claude il testo o gli screenshot della ricetta, copia la sua risposta e incollala qui. Se qualcosa non torna, la correggi con Modifica." |
| Pulsante | "Incolla la ricetta di Claude" |
| Nota sotto il pulsante | "La prima volta Chrome ti chiede il permesso di leggere gli appunti." |
| Riquadro | etichetta "Oppure incolla qui la risposta", segnaposto "Tieni premuto e scegli Incolla" |
| Secondo pulsante | "Salva la ricetta" |

**Messaggi d'errore:**

| Chiave | Testo |
|---|---|
| `notClaude` | "Non trovo una ricetta di Claude in quello che hai incollato. Chiedi a Claude di trascriverla per Mestolo e copia tutta la sua risposta." |
| `denied` | "Non riesco a leggere gli appunti: tieni premuto nel riquadro qui sotto e scegli Incolla." |
| `clipEmpty` | "Gli appunti sono vuoti: copia prima la risposta di Claude." |
| `boxEmpty` | "Incolla prima la risposta di Claude." |
| `noContent` | "Nella risposta di Claude non ci sono ingredienti né passaggi: chiedigli di riprovare." |

**Ricettario vuoto:** "Fai trascrivere una ricetta a Claude e incollala qui, oppure scrivila a mano."

- [ ] **Passo 1: test.** In `task6` sostituisci tutto quello che riguarda Importa con:
  - la pagina mostra `[data-act='imp-paste']` e `#imp-text`, non `#imp-files` né `#imp-author`;
  - riquadro vuoto + `imp-save` → `boxEmpty`;
  - testo qualsiasi e un link → `notClaude`, e il testo resta;
  - `{"mestolo":1,"error":"Non vedo una ricetta."}` → mostra quel testo;
  - risposta di Claude con parole intorno e blocco ```json → si salva: titolo, toast "Ricetta salvata", documento con `source == "claude"`, autore del JSON e `nutritionSource == "calcolate"`;
  - appunti finti con la risposta + `imp-paste` → si salva;
  - appunti negati → `denied` e `#imp-text` ha il fuoco;
  - appunti vuoti → `clipEmpty`;
  - doppio clic su `imp-paste` → una sola ricetta con quel titolo nel mock;
  - il testo scritto nel riquadro resta dopo un giro su `#ricette`;
  - in sola lettura → `.imp-off` e niente `imp-paste`.

  La prova dell'autore (oggi con `#imp-author`) diventa: l'autore del JSON compare in `.by a`.
- [ ] **Passo 2:** `node build.mjs && python3 test/ui_check.py 6 8`. Atteso: FAIL su `imp-paste` assente.
- [ ] **Passo 3:** implementa. Togli screenshot, autore, animazione del lavoro e il pulsante Ferma, `state.can.ai` e `state.can.images`. La sola lettura usa `state.can.write`. `imp.busy` impedisce il doppio salvataggio.
- [ ] **Passo 4:** `node build.mjs && python3 test/ui_check.py`. Atteso: tutti i task ok, nessun errore in console.
- [ ] **Passo 5:** commit "Importa salva la ricetta copiata da Claude con un tocco".

### Task 2: Gemini esce dall'app

**File:**
- Elimina `src/runtime/gemini.js`, `src/runtime/settings.js` e `test/gemini.test.js`.
- Modifica:
  - `src/runtime/index.js`: servizi db, assets, backup, user, più la pulizia delle due chiavi;
  - `build.mjs` (`RUNTIME`);
  - `src/app.js`: `mountSettings` senza la sezione Gemini, via `saveSettings` e `testKey`, `init` senza sample e settings, `NUTRI_LABEL.stima = "stimate dall'IA"`;
  - `src/runtime/backup.js` (commento);
  - `README.md`.
- Test:
  - `test/mock-runtime.js`: via sample e settings;
  - `test/ui_check.py`: `task_gemini` → `task_settings`;
  - `test/e2e_check.py`;
  - `test/pwa_check.py`.

**Interfacce:** `MestoloRuntime.use("sample")` e `use("settings")` rispondono `null`. Le Impostazioni hanno le sezioni Backup e App.

- [ ] **Passo 1: test.**
  - `task_settings`: nessun `#set-key`, la pagina non contiene "Gemini", ci sono `[data-act='backup-export']` e `#set-version`, e il link delle Impostazioni nella barra funziona.
  - Una ricetta vecchia con `source: "screenshot"` e `nutritionSource: "stima"` mostra "Trascritta da screenshot" e "stimate dall'IA".
  - `e2e_check.py`:
    - `flow`: la ricetta si incolla nel riquadro invece di passare da Gemini. Il resto resta: 173 kcal, foto, piano e spesa.
    - `clipboard`: contesto con i permessi, `writeText` e poi `imp-paste` salva; senza permessi compare `denied`.
    - `cleanup`: `gemini-key`, `gemini-model` e `mestolo-last-backup` impostati, poi ricarica: le prime due spariscono, la terza resta.
    - Una route su Gemini che registra le chiamate deve restare vuota.
    - Via `quota`, `busy` e `claude`, che è assorbito in `flow`.
  - `pwa_check.py`: via l'asserzione su `gemini-key`.
- [ ] **Passo 2:** `node build.mjs && python3 test/ui_check.py settings 7 && python3 test/e2e_check.py`. Atteso: FAIL (`#set-key` presente, chiavi non cancellate).
- [ ] **Passo 3:** implementa.
- [ ] **Passo 4:** `npm test && node build.mjs`, poi `ui_check`, `runtime_check`, `e2e_check` e `pwa_check`. Atteso: tutto verde.
- [ ] **Passo 5:** commit "Gemini esce dall'app: niente chiave, niente modello".

### Task 3: le istruzioni per Claude nel repository

**File:**
- Crea `tools/claude-rules.mjs` e `test/claude-rules.test.mjs`.
- Modifica:
  - `src/logic.js`: via `buildTranscribePrompt` e `tilePlan` dall'API; commenti senza Gemini;
  - `test/logic.test.js`: via i test di quelle due funzioni; il test di `readyRecipe` "leaves everything else to Gemini" diventa "refuses everything else".

**Interfacce:**
- `export function claudeRules(): string`: il Markdown del documento, con le regole di oggi.
- Da riga di comando: `node tools/claude-rules.mjs <file.md>`.

**Novità nelle regole:**
- Se arriva un link, Claude apre la pagina e trascrive la ricetta. Se non ci riesce (Instagram, Facebook), risponde con l'errore e chiede lo screenshot della descrizione.
- Le ricette di GialloZafferano hanno come autore "GialloZafferano" (decisione del 4-7 dicembre).
- Il testo non nomina Gemini.

- [ ] **Passo 1: test** in `test/claude-rules.test.mjs`:
  - il documento contiene ogni `COURSES`, ogni `AISLES` e ogni unità di `UNITS`;
  - l'esempio ```json del documento passa da `readyRecipe`, `normalizeRecipe` e `computeNutrition`, con kcal numeriche;
  - le regole di oggi restano: `"group"`, "Non ripetere le dosi", "somma dei tempi di cottura", `"grams"`/`"eaten"`/`"per100"`, la fase solo nominata ("seconda cottura", "valori sono indicativi") e `"author"` con la @;
  - ci sono il link e GialloZafferano, e non c'è /gemini/i.
- [ ] **Passo 2:** `node --test test/claude-rules.test.mjs`. Atteso: FAIL (modulo assente).
- [ ] **Passo 3:** implementa `tools/claude-rules.mjs`, poi togli le due funzioni da `logic.js` e i loro test.
- [ ] **Passo 4:** `npm test`, poi `node build.mjs && python3 test/ui_check.py`. Atteso: verde.
- [ ] **Passo 5:** commit "Le istruzioni per Claude si generano dal repository, con un test di contratto".

### Dopo i task

- Fuori dal repository:
  - `node tools/claude-rules.mjs /tmp/mestolo-trascrizione.md`, poi scrivilo nel progetto al posto di `claude/mestolo-trascrizione.md`;
  - aggiorna `claude/mestolo-progetto.md` e il documento di rilascio.
- Revisione finale di tutto il ramo, merge su `main`, CI verde, controllo della versione pubblicata.
