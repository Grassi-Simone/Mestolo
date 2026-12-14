# Condivisione da altre app, con Gemini: piano di lavoro

> **Per chi esegue:** sotto-skill richiesta: superpowers:executing-plans, un task alla volta. Alla fine c'è il revisore separato, come ha chiesto Simone.

**Obiettivo:** Mestolo compare nel menu Condividi di Android; ciò che arriva da YouTube, Instagram, Facebook, Chrome/Google e Galleria diventa una ricetta trascritta da Gemini dentro l'app.

**Architettura:**
- Il service worker riceve la condivisione (POST su `./condividi`) e la mette in una cache «condivisioni»; il runtime la espone come servizio `inbox`.
- `src/share.js` capisce cosa è arrivato; `src/rules.js` tiene le regole di trascrizione una volta sola, per Claude e per l'app.
- I servizi `sample` (Gemini) e `settings` tornano nel runtime, ripresi dal rilascio 1 (`git show 91a30c5^:src/runtime/gemini.js` e `settings.js`) e ampliati con video, YouTube, modello di riserva e File API.
- La nuova rotta `#condividi` mostra le condivisioni, le trascrive una alla volta e salva la ricetta con il link d'origine.

**Spec:** `docs/superpowers/specs/2026-12-14-condivisione-gemini-design.md`

## Vincoli globali

- Costo zero di base: piano gratuito di Gemini. Il piano a pagamento lo attiva Simone nel suo account; l'app non cambia.
- La chiave sta solo nel localStorage del telefono: mai nel backup, nei registri, nel repository o in chat. Nei test si usano chiavi finte («CHIAVE-DI-PROVA»).
- Repository pubblico, niente dati personali: l'indirizzo del ponte non va nel codice, si inserisce nelle Impostazioni (chiave localStorage `ponte-url`); ricette di prova inventate.
- Instagram e Facebook: mai leggere il post dal link (niente oEmbed, niente pagine scaricate, niente servizi esterni). Il link resta solo come fonte.
- Un sito che blocca il ponte non si aggira. TikTok e Pinterest restano fuori.
- La ricetta si salva subito, senza bozza, e si apre; «Incolla la ricetta di Claude» resta com'è.
- Testi in italiano semplice; i testi esatti sono nei task.
- Valori fissi: attesa per unire due condivisioni 30 minuti; video dentro la richiesta fino a 14 MiB (14 × 1024 × 1024 byte); modelli predefiniti `gemini-3.8-flash` e, di riserva, `gemini-3.5-flash-lite`.
- Prima di ogni commit: `npm test`, `node build.mjs`, `python3 test/ui_check.py`. Con `task-done`, anche `runtime_check`, `e2e_check` e `pwa_check` quando il task li tocca.

## Punti da controllare nella revisione

1. Un link condiviso in mezzo ad altre parole, con parametri di tracciamento (`?igsh=`, `?si=`) o breve di Google (`share.google`): la fonte riconosciuta è quella giusta. Test: `test/share.test.js`, Task 3.
2. Un aggiornamento dell'app mentre una condivisione aspetta: la condivisione resta. Test: `task_condividi` in `pwa_check.py`, Task 4.
3. Quota del giorno finita sia sul modello principale sia su quello di riserva: un solo messaggio chiaro, nessun giro a vuoto. Test: `test/gemini.test.js`, Task 5.
4. Video sopra il limite quando il caricamento non parte: messaggio chiaro, la condivisione resta. Test: `test/gemini.test.js` (Task 5) e `task_condividi_errori` (Task 6).
5. Gemini risponde con `"error"` o senza `"mestolo": 1`: messaggio, la condivisione resta per riprovare. Test: `task_condividi_errori`, Task 6.

---

### Task 1: Le regole in un solo posto

**File:** crea `src/rules.js`; modifica `tools/claude-rules.mjs`, `build.mjs` (script in ordine: `logic.js`, `rules.js`, poi il resto); test nuovo `test/rules.test.mjs`.

**Interfacce:**
- Usa: `MestoloLogic.COURSES`, `UNITS`, `AISLES`.
- Produce `MestoloRules` (globale nel browser, `require("./src/rules.js")` in Node, modulo UMD che riceve la logica):
  - `EXAMPLE: string`, spostato com'è da `tools/claude-rules.mjs`;
  - `rules(target: "claude" | "app"): string`, cioè l'elenco puntato di oggi;
  - `appPrompt(m: {text?: string, link?: string, page?: {title?: string, recipe?: object|null, text?: string}|null, youtube?: {title: string, channel: string, description: string}|null, images?: number, video?: boolean}): string`.

- [ ] **Passo 1: Fotografa il documento di oggi.** `node tools/claude-rules.mjs /tmp/claude-prima.md`

- [ ] **Passo 2: Scrivi i test che falliscono**

```js
const R = createRequire(import.meta.url)("../src/rules.js");
test("app prompt carries the rules, the example and the material", () => {
  const p = R.appPrompt({ text: "Pasta al forno per 4", link: "https://www.youtube.com/watch?v=AbC123xyz_0", images: 2, video: true });
  assert.match(p, /"mestolo": 1/);
  assert.match(p, /non aprirlo/);
  assert.ok(!/apri la pagina e trascrivi/.test(p));
  assert.match(p, /Pasta al forno per 4/);
  assert.match(p, /2 immagini/);
  assert.match(p, /video allegato/);
});
test("page recipe and YouTube details reach the prompt", () => {
  const p = R.appPrompt({ link: "https://www.example.it/torta", page: { title: "Torta", recipe: { name: "Torta", recipeIngredient: ["200 g farina"] } },
    youtube: { title: "Video", channel: "Canale di prova", description: "Dosi: 3 uova" } });
  for (const s of ["200 g farina", "Canale di prova", "Dosi: 3 uova", "https://www.example.it/torta"]) assert.ok(p.includes(s), s);
});
test("text and page text are cut at 40000 characters", () => {
  assert.ok(R.appPrompt({ text: "x".repeat(50000) }).includes("x".repeat(40000)));
  assert.ok(!R.appPrompt({ text: "x".repeat(50000) }).includes("x".repeat(40001)));
  assert.ok(!R.appPrompt({ page: { text: "y".repeat(50000) } }).includes("y".repeat(40001)));
});
test("Claude keeps its own link rule", () => {
  assert.match(R.rules("claude"), /apri la pagina e trascrivi/);
  assert.ok(!/non aprirlo/.test(R.rules("claude")));
});
```

- [ ] **Passo 3: Verifica che falliscono.** `node --test test/rules.test.mjs`. Atteso: FAIL, non trova `../src/rules.js`.

- [ ] **Passo 4: Scrivi `src/rules.js`.**
  - `EXAMPLE` e il corpo di `rules()` si spostano com'erano.
  - Per `"app"` il punto sui link diventa «Se il materiale contiene un link, non aprirlo: trascrivi dal testo, dalla pagina, dalle immagini e dal video che trovi qui.».
  - Sempre per `"app"` si aggiunge, dopo il punto su `"author"`: «Per un video di YouTube, se non si capisce chi ha creato la ricetta, l'autore è il canale.».
  - `appPrompt` è fatto così:
    - intestazione «Trascrivi in JSON la ricetta contenuta nel materiale qui sotto, per l'app Mestolo. Rispondi solo con l'oggetto JSON.»;
    - poi `## Regole` con `rules("app")`, `## Esempio` con `EXAMPLE`, `## Materiale`;
    - il materiale va in questo ordine: «Link: …»; il blocco «Video di YouTube», con titolo, canale e descrizione; il blocco «Pagina», con il titolo e il JSON della ricetta oppure il testo; «Ci sono N immagini allegate, nell'ordine: leggi la ricetta anche da lì.»; «C'è un video allegato: guardalo e ascoltalo, la ricetta può essere detta a voce o scritta sullo schermo.»; «Testo: …»;
    - testo e testo della pagina si tagliano a 40000 caratteri.
  - `tools/claude-rules.mjs` prende `EXAMPLE` e `rules("claude")` da `src/rules.js` con `createRequire`.

- [ ] **Passo 5: Verifica.** Atteso per ciascun comando:
  - `node --test test/rules.test.mjs`: PASS;
  - `node tools/claude-rules.mjs /tmp/claude-dopo.md && diff /tmp/claude-prima.md /tmp/claude-dopo.md`: nessuna differenza;
  - `npm test`: tutto passa.

- [ ] **Passo 6: Commit** «Le regole di trascrizione in un solo posto, anche per l'app».

### Task 2: Il link d'origine nella ricetta

**File:** `src/logic.js` (`SOURCES`, `normalizeRecipe`), `src/app.js` (pagina della ricetta, Modifica), `src/styles.css`, `test/logic.test.js`, `test/ui_check.py` (`task_originale`).

**Interfacce:**
- Produce il campo `link: string`. Vale `""` oppure un URL http/https di al massimo 2000 caratteri, senza spazi ai lati.
- Aggiunge `"gemini"` a `SOURCES`.
- Testi esatti: «Apri l'originale» (`a.orig`, `target="_blank"`, `rel="noopener"`); in Modifica l'etichetta «Link d'origine» (`#ed-link`, `type="url"`).

- [ ] **Passo 1: Test che falliscono**

```js
test("normalizeRecipe keeps a web link and drops anything else", () => {
  const n = (link) => L.normalizeRecipe({ title: "T", link }, 1).link;
  assert.equal(n(" https://www.instagram.com/reel/C1x/ "), "https://www.instagram.com/reel/C1x/");
  assert.equal(n("http://www.example.it/r"), "http://www.example.it/r");
  for (const bad of ["javascript:alert(1)", "non è un link", undefined, "https://e.it/" + "a".repeat(3000)]) assert.equal(n(bad), "", String(bad));
});
test("gemini is a known source", () => assert.equal(L.normalizeRecipe({ title: "T", source: "gemini" }, 1).source, "gemini"));
```

`task_originale`:
- una ricetta di prova con `link: "https://www.example.it/torta"` mostra `a.orig` con quell'`href`, `target="_blank"` e `rel="noopener"`;
- una ricetta senza link non ha `a.orig`;
- in Modifica `#ed-link` contiene il link; svuotato e salvato, `a.orig` sparisce e il documento salvato ha `link: ""`.

- [ ] **Passo 2: Verifica che falliscono.** Atteso con `npm test` e con `node build.mjs && python3 test/ui_check.py originale`: FAIL.

- [ ] **Passo 3: Implementa.** `normalizeRecipe` accetta il link solo se `new URL(...)` riesce con protocollo `http:` o `https:`. La pagina della ricetta mette «Apri l'originale» sotto l'autore. Modifica legge e salva `#ed-link`.

- [ ] **Passo 4: Verifica.** Atteso con `npm test`, `node build.mjs` e `python3 test/ui_check.py`: tutto ok.

- [ ] **Passo 5: Commit** «La ricetta tiene il link d'origine».

### Task 3: Cosa arriva con una condivisione

**File:** crea `src/share.js` (UMD, globale `MestoloShare`); `build.mjs` (dopo `rules.js`); test nuovo `test/share.test.js`.

**Interfacce:**
- Una condivisione è `Item = {id: string, at: number, title: string, text: string, url: string, files: Array<{name: string, type: string, size: number, blob?: Blob}>}`.
- `MERGE_MS = 30 * 60 * 1000`.
- `kindOf(url: string): "youtube" | "instagram" | "facebook" | "sito"`:
  - YouTube: host `youtube.com`, `m.youtube.com`, `www.youtube.com`, `youtu.be`;
  - Instagram: `instagram.com` con o senza `www.`;
  - Facebook: `facebook.com`, `m.facebook.com`, `www.facebook.com`, `fb.watch`;
  - ogni altro http/https vale `"sito"`.
- `youtubeId(url: string): string | null` riconosce `watch?v=`, `youtu.be/`, `/shorts/` e `/live/`.
- `parse(s: {title?, text?, url?}): {link: string|null, kind: string|null, words: string}`:
  - il link è il primo http/https trovato in `url`, poi in `text`, poi in `title`, preso fino al primo spazio;
  - `words` è `text` senza il link, con gli spazi ripuliti.
- `needsMore(item: Item): boolean` è vero solo se il link è di Instagram o Facebook, non ci sono file e `words` è vuoto.
- `canMerge(waiting: Item, next: Item): boolean` è vero quando:
  - `needsMore(waiting)`;
  - `0 <= next.at - waiting.at <= MERGE_MS`;
  - `next` non ha link.
- `merge(waiting, next): Item` tiene `id`, `at`, `title` e `url` di `waiting`, unisce i testi con un a capo e accoda i file.

- [ ] **Passo 1: Test che falliscono**

```js
test("finds the link in shared text and names its source", () => {
  const p = S.parse({ text: "Guarda questo video su YouTube: https://youtu.be/AbC123xyz_0?si=xx" });
  assert.deepEqual(p, { link: "https://youtu.be/AbC123xyz_0?si=xx", kind: "youtube", words: "Guarda questo video su YouTube:" });
});
test("YouTube ids from every link shape", () => {
  for (const u of ["https://www.youtube.com/watch?v=AbC123xyz_0&t=5s", "https://m.youtube.com/watch?v=AbC123xyz_0", "https://youtu.be/AbC123xyz_0",
    "https://youtube.com/shorts/AbC123xyz_0?si=q", "https://www.youtube.com/live/AbC123xyz_0"]) assert.equal(S.youtubeId(u), "AbC123xyz_0", u);
  assert.equal(S.youtubeId("https://www.youtube.com/@canale"), null);
});
test("sources of the four apps", () => {
  const k = { "https://www.instagram.com/reel/C1x/?igsh=abc": "instagram", "https://instagram.com/p/C1x/": "instagram",
    "https://www.facebook.com/share/r/1AbC/": "facebook", "https://fb.watch/abc/": "facebook", "https://m.facebook.com/story.php?id=1": "facebook",
    "https://share.google/AbCd": "sito", "https://www.example.it/ricetta": "sito" };
  for (const [u, kind] of Object.entries(k)) assert.equal(S.kindOf(u), kind, u);
});
test("Chrome puts the page in url and its title in title", () =>
  assert.deepEqual(S.parse({ title: "Torta di mele", url: "https://www.example.it/torta" }), { link: "https://www.example.it/torta", kind: "sito", words: "" }));
test("plain text has no link", () =>
  assert.deepEqual(S.parse({ text: "200 g farina\n2 uova" }), { link: null, kind: null, words: "200 g farina\n2 uova" }));
test("an Instagram or Facebook link alone needs more", () => {
  const it = (text, files) => ({ id: "a", at: 0, title: "", text, url: "", files: files || [] });
  const video = [{ name: "v.mp4", type: "video/mp4", size: 9 }];
  assert.equal(S.needsMore(it("https://www.instagram.com/reel/C1x/")), true);
  assert.equal(S.needsMore(it("https://www.facebook.com/share/r/1AbC/")), true);
  assert.equal(S.needsMore(it("https://www.instagram.com/reel/C1x/", video)), false);
  assert.equal(S.needsMore(it("Ricetta: 2 uova https://www.instagram.com/reel/C1x/")), false);
  assert.equal(S.needsMore(it("https://youtu.be/AbC123xyz_0")), false);
});
test("what comes within 30 minutes completes a waiting link, and only that", () => {
  const wait = { id: "a", at: 1000, title: "", text: "https://www.instagram.com/reel/C1x/", url: "", files: [] };
  const video = { id: "b", at: 1000 + 29 * 60000, title: "", text: "", url: "", files: [{ name: "v.mp4", type: "video/mp4", size: 9 }] };
  assert.equal(S.canMerge(wait, video), true);
  assert.equal(S.canMerge(wait, Object.assign({}, video, { at: 1000 + 31 * 60000 })), false);
  assert.equal(S.canMerge(wait, Object.assign({}, video, { text: "https://youtu.be/AbC123xyz_0" })), false);
  assert.equal(S.canMerge(Object.assign({}, wait, { files: video.files }), video), false);
  const m = S.merge(wait, video);
  assert.equal(m.id, "a");
  assert.equal(S.parse(m).link, "https://www.instagram.com/reel/C1x/");
  assert.equal(m.files.length, 1);
});
```

- [ ] **Passo 2: Verifica che falliscono.** `node --test test/share.test.js`. Atteso: FAIL, modulo assente.
- [ ] **Passo 3: Scrivi `src/share.js` secondo le interfacce.**
- [ ] **Passo 4: Verifica.** Atteso con `npm test`: tutto passa.
- [ ] **Passo 5: Commit** «Mestolo capisce cosa gli è stato condiviso».

### Task 4: Le condivisioni arrivano e restano sul telefono

**File:**
- crea `src/runtime/inbox.js`;
- modifica `src/runtime/index.js` (servizio `inbox`), `public/sw.js`, `public/manifest.webmanifest`, `build.mjs`;
- in `build.mjs` la lista `RUNTIME` diventa `["db.js", "assets.js", "backup.js", "inbox.js", "settings.js", "gemini.js", "index.js"]`; i file che mancano si saltano già;
- test: `test/mock-runtime.js` (inbox finta), `test/runtime_check.py` (`task_inbox`), `test/pwa_check.py` (`task_condividi`).

**Interfacce:**
- La cache si chiama `"condivisioni"`. Non inizia per `mestolo-`, quindi la pulizia di `activate` la lascia stare.
- Le voci stanno sotto lo scope dell'app:
  - `condivisioni/<id>.json` contiene `{id, at, title, text, url, files: [{n, name, type, size}]}`;
  - `condivisioni/<id>/<n>` contiene i byte del file, con il suo `Content-Type`.
- `MestoloInbox.create(cacheStorage: CacheStorage, base: string)` restituisce `{list(): Promise<Item[]>, save(item: Item): Promise<void>, remove(id: string): Promise<void>}`:
  - `list` è in ordine di `at` e ogni file ha il suo `blob`;
  - `save` sostituisce tutte le voci di quell'`id`.
- `use("inbox")` restituisce quell'oggetto, oppure `null` dove `caches` non c'è.
- Service worker:
  - un `POST` su `<scope>condividi` legge `title`, `text`, `url` e i file `media`;
  - salva con `id = "s" + Date.now().toString(36) + 4 caratteri casuali`;
  - risponde con `Response.redirect(scope + "#condividi", 303)`.
- Manifest:

```json
"share_target": { "action": "./condividi", "method": "POST", "enctype": "multipart/form-data",
  "params": { "title": "title", "text": "text", "url": "url", "files": [{ "name": "media", "accept": ["image/*", "video/*"] }] } }
```

- Inbox finta: `opts.inbox` è un array di `{id, at, title, text, url, files: [{name, type, size, data?}]}`, con i blob creati da `data`. `window.__inbox` mostra lo stato.

- [ ] **Passo 1: Test che falliscono**
  - `task_inbox` in `runtime_check.py`, con il runtime vero servito in http:
    - salva due condivisioni, una con un PNG di 1×1;
    - `list()` le restituisce in ordine e il blob ha tipo e dimensione giusti;
    - dopo `remove` del primo ne resta una, e resta anche dopo il ricaricamento.
  - `task_condividi` in `pwa_check.py`:
    - `Page.getAppManifest` contiene `share_target`;
    - nella pagina controllata si crea un `<form action="condividi" method="post" enctype="multipart/form-data">` con `text = "Ricetta di prova https://www.example.it/r"` e un file PNG in `media`, e lo si invia;
    - l'URL finisce con `#condividi`, e `caches.open("condivisioni")` contiene un `.json` con quel testo e `files[0].type == "image/png"`;
    - dopo un aggiornamento simulato come in `task_update`, la condivisione c'è ancora.
- [ ] **Passo 2: Verifica che falliscono.** `node build.mjs && python3 test/runtime_check.py inbox && python3 test/pwa_check.py condividi`. Atteso: FAIL.
- [ ] **Passo 3: Implementa secondo le interfacce.**
- [ ] **Passo 4: Verifica.** Atteso: tutte le prove ok, comprese le altre di `runtime_check.py` e `pwa_check.py`.
- [ ] **Passo 5: Commit** «Mestolo nel menu Condividi: le condivisioni restano sul telefono».

### Task 5: Gemini e le Impostazioni

**File:**
- crea `src/runtime/settings.js` e `src/runtime/gemini.js`, partendo dalle versioni di `91a30c5^`;
- modifica `src/runtime/index.js`: servizi `sample` e `settings`, e via la cancellazione di `gemini-key` e `gemini-model` all'avvio;
- modifica `src/app.js` (sezione delle Impostazioni) e `src/styles.css`;
- test: `test/gemini.test.js` (nuovo), `test/mock-runtime.js` (`opts.settings`, `opts.gemini`), `test/ui_check.py` (`task_impostazioni_gemini`), `test/e2e_check.py` (`task_cleanup` diventa `task_chiave`).

**Interfacce:**
- `MestoloSettings.get(): {key, model, lite, ponte}` e `set(v)`:
  - chiavi localStorage `gemini-key`, `gemini-model`, `gemini-lite`, `ponte-url`;
  - valori predefiniti `"gemini-3.8-flash"`, `"gemini-3.5-flash-lite"`, `""`.
- `MestoloGemini.create(settings, opts?: {fetch, sleep, waits, busyWaits, pollMs})` restituisce `sample`:
  - `json(prompt, o?: {images?: Blob[], video?: Blob, youtube?: string, signal, onRetry, onModel}): Promise<object>`;
  - `ping(): Promise<{ok: true, ms, model}>`;
  - `models(): Promise<string[]>`, cioè i nomi senza `models/` che supportano `generateContent`;
  - `youtubeInfo(id): Promise<{title, channel, description} | null>`;
  - `youtubeOk(): Promise<boolean>`: vero se `https://www.googleapis.com/youtube/v3/videos?part=id&chart=mostPopular&maxResults=1` risponde 200 con la chiave;
  - `limits(): {inlineBytes: 14 * 1024 * 1024, images: 10}`.
- Funzioni pure esportate:
  - `buildRequest(prompt, media: Array<{mime, base64} | {mime?, uri}>)`: prima i media, poi il testo; `inline_data` oppure `file_data: {file_uri, mime_type?}`; `responseMimeType: "application/json"`;
  - `parseResponse(json)`;
  - `errorFor(status, body)`: il 404 diventa `bad_model`;
  - `pickModels(names): {model: string|null, lite: string|null}`: il `gemini-<numero>-flash` stabile più recente e il `gemini-<numero>-flash-lite` più recente; niente `preview`, `exp` né altre famiglie.
- Errori lanciati come `{code}`: `no_key`, `bad_key`, `rate_limited` (con `reason: "usage_limit"` per la quota del giorno), `busy`, `network`, `cancelled`, `refused`, `invalid_json`, `bad_model`, `video_too_big`, `failed`.
- Regole:
  - Un 429 al minuto riprova con le attese.
  - Un 429 del giorno non riprova: passa una volta a `lite` chiamando `onModel(lite)`. Sul `lite` lancia `rate_limited` con `usage_limit`.
  - Un 404 legge `models()`, sceglie con `pickModels`, salva in `settings` e riprova una volta.
  - YouTube va come `file_data: {file_uri: "https://www.youtube.com/watch?v=<id>"}`.
  - Un video fino a `inlineBytes` va dentro la richiesta. Sopra si usa la File API:
    - start resumable su `https://generativelanguage.googleapis.com/upload/v1beta/files`, con l'intestazione `x-goog-api-key`;
    - legge `x-goog-upload-url`; se manca lancia `video_too_big`;
    - poi upload con finalize;
    - poi un `GET v1beta/<name>` ogni `pollMs` (3000) finché `state` vale `ACTIVE`, per al massimo 40 volte; con `FAILED` lancia `video_too_big`.
  - `youtubeInfo` chiama `https://www.googleapis.com/youtube/v3/videos?part=snippet&id=<id>` con `x-goog-api-key`. Con qualunque risposta che non sia 200 con un elemento restituisce `null`.
- Impostazioni, sezione «Importazione con Gemini»:
  - campi `#set-key` (`type="password"`) e `#set-ponte` (`type="url"`), pulsanti «Salva» (`settings-save`) e «Prova» (`key-test`), esito in `#set-out` (`role="status"`);
  - testi della prova:
    - «La chiave funziona: risponde <model>.», oppure «Incolla prima la chiave.», «La chiave non è valida: copiala di nuovo da Google AI Studio.», «La chiave funziona, ma per oggi le richieste gratuite sono finite.», «Non riesco a raggiungere Gemini: controlla la connessione.»;
    - «Descrizioni di YouTube: attive.» oppure «Descrizioni di YouTube: non attive. Per averle attiva la YouTube Data API v3 nel progetto Google della chiave.»;
    - «Il ponte risponde.», «Il ponte non risponde: controlla l'indirizzo.» oppure, senza indirizzo, «Senza l'indirizzo del ponte i link dei siti non si leggono.».
  - Il ponte si prova con `GET <ponte>?url=https%3A%2F%2Fwww.example.com%2F`: risponde se c'è un JSON con `ok` booleano.
- Gemini finto:
  - `opts.gemini = {replies: [oggetto | {throw: {code, reason?}}], youtube: info|null, ping: risultato|{throw}}`; `youtubeOk()` è vero quando `youtube` non è null;
  - ogni chiamata a `json` si registra in `window.__geminiCalls` come `{prompt, images: n, video: {type, size}|null, youtube}`;
  - l'ultima risposta si ripete.
  - `opts.settings` dà i valori iniziali; `set` li registra in `window.__settings`.

- [ ] **Passo 1: Test che falliscono** in `test/gemini.test.js`, con `fetch` finto e `sleep` immediato:
  - «YouTube goes as a file part before the prompt»: `buildRequest("P", [{uri: "https://www.youtube.com/watch?v=AbC123xyz_0"}]).contents[0].parts` vale `[{file_data: {file_uri: …}}, {text: "P"}]`.
  - «a small video travels inside the request»: un Blob `video/mp4` di 10 byte arriva come `inline_data` con `mime_type` `"video/mp4"`.
  - «a big video is uploaded with the File API and waited for»:
    - `inlineBytes` più piccolo nelle opzioni di prova;
    - lo start risponde con l'intestazione dell'indirizzo, l'upload con `{file: {name: "files/v1", uri: "U", mimeType: "video/mp4", state: "PROCESSING"}}`, il primo GET con `ACTIVE`;
    - la richiesta finale ha `file_data.file_uri` `"U"`.
  - «without the upload address the big video stops with video_too_big».
  - «daily quota on the main model moves once to the lite model»: il 429 ha un corpo senza `PerMinute`; `onModel` riceve `"gemini-3.5-flash-lite"` e il risultato è quello del lite.
  - «daily quota on both models ends with usage_limit and no loop»: `fetch` chiamato esattamente 2 volte.
  - «a model that no longer exists is replaced from the list once»:
    - il 404 porta a `models()`, che risponde `["gemini-4-flash", "gemini-4-flash-lite"]`;
    - si riprova con `gemini-4-flash`;
    - `settings.get().model` diventa `"gemini-4-flash"`.
  - «pickModels prefers the newest stable flash and flash-lite»: con `["gemini-2.5-flash", "gemini-3.8-flash", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-4-hydrogen", "gemini-3-flash-preview", "embedding-001"]` dà `{model: "gemini-3.8-flash", lite: "gemini-3.5-flash-lite"}`; con `[]` dà `{model: null, lite: null}`.
  - «youtubeInfo is null without the YouTube API»: 403 restituisce `null`; 200 con `items[0].snippet` restituisce `{title, channel: channelTitle, description}`.
  - `task_impostazioni_gemini`:
    - si inseriscono «CHIAVE-DI-PROVA» e `https://ponte.example/`, poi «Salva»: `window.__settings` ha quei valori;
    - «Prova», con `page.route("https://ponte.example/**")` che risponde `{"ok": true}`: `#set-out` contiene «La chiave funziona», «Descrizioni di YouTube: attive.» e «Il ponte risponde.»;
    - `#set-key` è di tipo password.
  - `task_chiave` in `e2e_check.py`, con il runtime vero:
    - una chiave salvata dalle Impostazioni resta dopo il ricaricamento;
    - il backup esportato non contiene la chiave.
- [ ] **Passo 2: Verifica che falliscono.** `npm test`; `node build.mjs && python3 test/ui_check.py impostazioni-gemini && python3 test/e2e_check.py chiave`. Atteso: FAIL.
- [ ] **Passo 3: Implementa secondo le interfacce.** Il resto riprende il rilascio 1: attese 3, 8 e 15 secondi; con Gemini occupato si riprova per circa due minuti; `ping` con la stessa domanda breve.
- [ ] **Passo 4: Verifica.** Atteso con `npm test`, `node build.mjs`, `python3 test/ui_check.py`, `python3 test/runtime_check.py` e `python3 test/e2e_check.py`: tutto ok.
- [ ] **Passo 5: Commit** «Gemini torna nell'app: chiave, ponte e prova nelle Impostazioni».

### Task 6: La schermata «Condivisa con Mestolo»

**File:**
- `src/app.js`: rotta `#condividi` sotto la scheda Importa, schermata, coda, materiale, salvataggio, testi; in Importa una riga sulle condivisioni in attesa;
- `src/logic.js`: `tilePlan` ripreso da `763d0fe^`, con i suoi tre test in `test/logic.test.js`;
- `src/styles.css`;
- test: `test/ui_check.py` (`task_condividi_youtube`, `task_condividi_sito`, `task_condividi_instagram`, `task_condividi_errori`, `task_condividi_offline`), `test/e2e_check.py` (`task_condividi`).

**Interfacce:**
- Usa: `MestoloShare` (Task 3), `use("inbox")` (Task 4), `use("sample")` e `use("settings")` (Task 5), `MestoloRules.appPrompt` (Task 1), `link` e `"gemini"` (Task 2).
- Produce:
  - `saveRecipe(out: object, meta: {source, sourceText, link}): Promise<string|null>`, la parte comune con `saveClaude`, che ora la usa;
  - `screenshotBlobs(files, maxCount)`, ripresa da `763d0fe^:src/app.js`.
- Elementi della schermata:
  - `#share`, con un `.share-item[data-id]` per condivisione;
  - dentro: `.share-src` (YouTube, Instagram, Facebook, nome del sito, Testo, Galleria), `.share-what`, `.share-state`;
  - pulsanti «Trascrivi» (`share-go`), «Aggiungi screenshot o video» (`share-add`, apre `#share-file` con `accept="image/*,video/*"` e `multiple`) e «Annulla» (`share-cancel`: ferma il lavoro in corso o toglie la condivisione).
- Comportamento:
  - All'apertura legge l'inbox e unisce con `canMerge` e `merge`, salvando la condivisione unita e togliendo le altre.
  - Poi lavora una condivisione alla volta, in ordine di arrivo. Quelle con `needsMore` mostrano il testo di attesa e non chiamano Gemini.
  - Il materiale dipende dalla fonte:
    - **YouTube:** `youtube = "https://www.youtube.com/watch?v=" + id` e `youtubeInfo(id)`.
    - **Sito, senza file:** `GET <ponte>?url=<link>`. Se arriva `recipe`, la pagina vale `{title, recipe}`. Se arriva `html`, la pagina vale `{title, text}`, con il testo preso da `DOMParser` e tagliato a 40000 caratteri.
    - **Instagram e Facebook:** il link non si apre mai.
    - **Immagini:** passano da `screenshotBlobs(..., 10)`.
    - **Video:** si passa il primo `video/*`.
  - `appPrompt({text: words, link, page, youtube: info, images, video})`, poi `sample.json`.
  - Il risultato passa da `L.readyRecipe(JSON.stringify(result))`. Se vale `null` compare l'errore; con `out.error` compare quel testo, al massimo 300 caratteri. Altrimenti `saveRecipe(out, {source: "gemini", sourceText: words, link: link || ""})`, poi `inbox.remove(id)`.
  - Se non resta altro da trascrivere, si apre `#r-<id>` con l'avviso «Ricetta salvata. Se qualcosa non torna, tocca Modifica.». Se resta qualcosa, solo l'avviso e si continua.
  - Senza rete (`navigator.onLine` falso, o errore `network`) compare il testo offline e si aspetta «Trascrivi».
  - In sola lettura compare il testo della sola lettura e nessuna chiamata.
- Testi esatti, in attesa e durante il lavoro:
  - Attesa per Instagram: «Da Instagram il link da solo non basta. Scarica il reel (Condividi, poi Scarica) e condividilo con Mestolo, oppure condividi gli screenshot della descrizione: si aggiungono qui.»
  - Attesa per Facebook: «Da Facebook il link da solo non basta. Condividi con Mestolo gli screenshot della descrizione, o il video se l'hai scaricato: si aggiungono qui.»
  - Lavoro in corso:
    - «Leggo la pagina…»;
    - «Gemini sta guardando il video…» (YouTube o video);
    - «Gemini sta leggendo la ricetta…»;
    - «Gemini è molto occupato: riprovo tra poco… (tentativo N di M)»;
    - «Le richieste di oggi di <model> sono finite: uso <lite>.».
  - Senza rete: «Serve la rete per trascrivere: tocca Trascrivi quando torna.»
- Testi esatti per gli errori, uno per codice:
  - `no_key`: «Per trascrivere serve la chiave di Gemini: incollala nelle Impostazioni.», con il link «Apri le Impostazioni» (`href="#impostazioni"`).
  - `bad_key`: «La chiave di Gemini non è valida: controllala nelle Impostazioni.»
  - quota del giorno: «Per oggi le richieste gratuite a Gemini sono finite: riprova domani.»
  - `rate_limited`: «Troppe richieste ravvicinate: aspetta un momento e tocca Trascrivi.»
  - `busy`: «Gemini è sovraccarico: riprova tra qualche minuto.»
  - `network`: «Non riesco a raggiungere Gemini: controlla la connessione e tocca Trascrivi.»
  - `refused`: «Gemini non ha voluto trascrivere questo contenuto.»
  - `video_too_big`: «Il video è troppo grande per Gemini da qui: condividi gli screenshot della descrizione.»
  - `bad_model`: «Il modello di Gemini non c'è più: tocca Prova nelle Impostazioni.»
  - ponte assente: «Per leggere i siti serve l'indirizzo del ponte nelle Impostazioni.»
  - ponte che fallisce: «Non riesco a leggere questa pagina: condividi uno screenshot della ricetta.»
  - risposta senza `mestolo`: «Gemini ha risposto in un modo che Mestolo non capisce. Riprova.»
  - nessun ingrediente né passaggio: «Non ho trovato ingredienti né passaggi.»
  - `cancelled`: «Trascrizione fermata.»
  - sola lettura: «In sola lettura Mestolo non può salvare ricette.»
  - ogni altro errore: «La trascrizione non è riuscita. Riprova tra poco.»
- In Importa, con condivisioni in attesa, compaiono «Hai N condivisioni in attesa.» e il link «Vai alle condivisioni» (`#condividi`); con una sola si scrive «Hai 1 condivisione in attesa.».

- [ ] **Passo 1: Test che falliscono.** La ricetta risposta da Gemini è inventata, con `"mestolo": 1`.
  - `task_condividi_youtube`:
    - con `text "https://youtu.be/AbC123xyz_0?si=x"` si apre la ricetta;
    - `__geminiCalls[0].youtube` vale `"https://www.youtube.com/watch?v=AbC123xyz_0"` e il prompt contiene «Canale di prova» (da `opts.gemini.youtube`);
    - il documento salvato ha `link "https://youtu.be/AbC123xyz_0?si=x"` e `source "gemini"`;
    - l'inbox è vuota.
  - `task_condividi_sito`:
    - con `ponte "https://ponte.example/"`, la route risponde `{ok: true, title: "Torta", recipe: {name: "Torta", recipeIngredient: ["200 g farina"]}}`;
    - con `url "https://www.example.it/torta"` il prompt contiene «200 g farina»;
    - la route ha ricevuto `url=https%3A%2F%2Fwww.example.it%2Ftorta`;
    - la ricetta salvata ha quel link.
  - `task_condividi_instagram`:
    - un link Instagram da solo mostra il testo di attesa e `__geminiCalls` resta vuoto;
    - con un video arrivato 1 minuto dopo resta una sola `.share-item`; la chiamata ha `video.type "video/mp4"` e il link salvato è quello di Instagram.
  - `task_condividi_errori`:
    - una risposta `{"mestolo": 1, "error": "Nel video non c'è una ricetta."}` mostra quel testo e lascia la condivisione;
    - «Trascrivi» riprova;
    - senza chiave compaiono il testo `no_key` e il link alle Impostazioni;
    - `{throw: {code: "busy"}}` e `{throw: {code: "video_too_big"}}` mostrano i loro testi;
    - una risposta senza `mestolo` mostra il suo testo.
  - `task_condividi_offline`:
    - con `context.set_offline(True)` compare il testo offline e non c'è nessuna chiamata;
    - tornata la rete, «Trascrivi» salva.
    - In sola lettura compare il testo della sola lettura.
  - `task_condividi` in `e2e_check.py`, con il runtime vero:
    - una condivisione è salvata con `MestoloInbox` e la chiave è salvata;
    - `page.route` su `https://generativelanguage.googleapis.com/**` risponde con un `generateContent` che contiene la ricetta;
    - la ricetta si salva in IndexedDB e la richiesta conteneva le regole.
- [ ] **Passo 2: Verifica che falliscono.** `node build.mjs && python3 test/ui_check.py condividi-youtube` (e gli altri), poi `python3 test/e2e_check.py condividi`. Atteso: FAIL.
- [ ] **Passo 3: Implementa secondo le interfacce.**
- [ ] **Passo 4: Verifica.** Atteso con `npm test`, `node build.mjs`, `python3 test/ui_check.py`, `python3 test/runtime_check.py`, `python3 test/e2e_check.py` e `python3 test/pwa_check.py`: tutto ok, nessun errore in console.
- [ ] **Passo 5: Commit** «Condivisa con Mestolo: Gemini trascrive quello che arriva da YouTube, Instagram, Facebook e dai siti».
