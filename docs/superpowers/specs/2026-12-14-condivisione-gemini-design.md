# Condivisione da altre app, con Gemini: progetto

14 dicembre 2026 · fase 4 del documento di rilascio · IA scelta da Simone il 14 dicembre: Gemini · approvato da Simone il 14 dicembre («Approvo»)

## Perché

Simone vuole importare le ricette come fa Avocadish: dal menu Condividi di YouTube, Instagram, Facebook e delle pagine trovate con Google, senza passare dalla chat di Claude e senza copiare e incollare. Tre fonti su quattro sono quasi sempre video, e Gemini è l'unica delle IA considerate che li guarda e li ascolta da sola.

## Obiettivi

- Mestolo compare nel menu Condividi di Android e riceve link, testo, immagini e video.
- Una schermata di arrivo mostra cosa è arrivato e fa trascrivere la ricetta a Gemini. Come oggi la ricetta si salva subito, senza bozza, e si apre; gli errori si correggono con Modifica.
- **YouTube**: basta il link. Gemini guarda il video, anche quando la ricetta è detta solo a voce.
- **Instagram e Facebook**: il link da solo non basta, perché i post si leggono solo con l'accesso e Meta vieta di raccoglierli con un programma. La schermata tiene il link come fonte e chiede il video scaricato con il tasto «Scarica» dell'app, se l'autore lo permette, oppure gli screenshot della descrizione. Quello che si condivide subito dopo si aggiunge alla stessa importazione.
- **Pagine trovate con Google** (link condiviso da Chrome o dall'app Google): il ponte su Cloudflare scarica la pagina e ne prende la ricetta pubblicata dal sito o il testo; Gemini la trascrive.
- Anche foto e screenshot dalla Galleria e testo semplice passano dalla stessa schermata.
- Il link d'origine resta nella ricetta, con un collegamento per riaprire il post o la pagina (4.4).

## Non obiettivi

- TikTok e Pinterest, esclusi il 4 dicembre.
- Leggere i post di Instagram e Facebook dal solo link, scaricarli con un programma o con servizi che li raccolgono: viola i termini di Meta.
- La registrazione dello schermo.
- La foto della ricetta presa dallo screenshot, dal video o dal link: è la 5.2, subito dopo, con un suo progetto breve.
- Togliere «Incolla la ricetta di Claude»: resta come strada di riserva.

## Anti-obiettivi

- Costi senza che Simone li scelga: si parte dal piano gratuito di Gemini; il piano a pagamento lo attiva lui nel suo account Google, e l'app non cambia.
- Aggirare un sito che blocca il ponte.
- La chiave fuori dal telefono: niente chiave in chat, nel repository, nei registri o nel backup.

## Vincoli

- App web su GitHub Pages, dati solo sul telefono, costo zero di base. Il repository è pubblico: nessun dato personale, ricette inventate nelle prove.
- Chrome per Android aggiunge Mestolo al menu Condividi solo dopo aver aggiornato l'app installata: succede da solo, oppure si forza da about://webapks.
- Gemini gratuito ha limiti giornalieri per progetto, che Google cambia senza preavviso, e può rispondere «occupato» (errore 503), come l'8 dicembre.
- Gemini accetta un video fino a circa 20 MB dentro la richiesta; oltre va caricato prima con la sua File API.

## Strade considerate

- **Gemini per tutto (scelta da Simone).** Una sola chiave Google, gratuita con limiti o a pagamento con pochi centesimi a ricetta. Guarda da sola i video di YouTube e quelli scaricati. Rischio: l'8 dicembre, con il vecchio Flash-Lite, sbagliava più di Claude sulle ricette scritte come appunti; si verifica con le ricette di Simone nella prova sul telefono.
- **Claude Haiku per lo scritto e Gemini per i video.** Più qualità sullo scritto, ma due chiavi, due conti e due strade nel codice.
- **Solo Claude Haiku.** Niente ricette dette a voce, che sono il motivo della richiesta.

## Come si comporta

### Arrivo

1. Simone sceglie Mestolo nel menu Condividi. Il service worker riceve il contenuto (titolo, testo, link, file), lo salva sul telefono e apre la schermata «Condivisa con Mestolo».
2. La schermata elenca cosa è arrivato: il link con la sua fonte (YouTube, Instagram, Facebook o il nome del sito), un estratto del testo, le miniature delle immagini, il nome e il peso del video.
3. Se il contenuto basta, la trascrizione parte da sola: un link di YouTube o di un sito, un video, una o più immagini, un testo che non è solo un link. «Annulla» la ferma.
4. Se non basta, cioè un link di Instagram o Facebook senza video, immagini o altre parole, la schermata spiega cosa condividere (il video scaricato o gli screenshot della descrizione) e aspetta. Quello che arriva con la condivisione successiva, entro 30 minuti, si aggiunge alla stessa importazione; c'è anche «Aggiungi screenshot o video», che apre la Galleria.
5. Finita la trascrizione la ricetta si salva e si apre. Se Gemini risponde che non c'è una ricetta, la schermata lo dice con le sue parole e propone cosa aggiungere.
6. Senza rete l'importazione resta in attesa sul telefono e riparte con «Trascrivi» quando la rete torna. Le importazioni in attesa restano in elenco e partono una alla volta.
7. Se il ponte non riesce a leggere la pagina, la schermata chiede uno screenshot della ricetta.
8. In sola lettura la schermata spiega che non può salvare.

### Gemini

- La chiave si inserisce nelle Impostazioni, con «Prova la chiave». Resta solo sul telefono e fuori dal backup. All'avvio l'app oggi cancella la vecchia chiave di Gemini: quella pulizia va tolta.
- Modello predefinito: Gemini 3.8 Flash. Se la quota gratuita del giorno è finita, l'app riprova una volta con Gemini 3.5 Flash-Lite e lo dice nel messaggio. I nomi esatti dei modelli si verificano con l'elenco che l'API restituisce.
- Le istruzioni sono quelle che oggi segue Claude (tools/claude-rules.mjs), in un solo posto: lo stesso testo genera il documento per Claude e le istruzioni dentro l'app. Gemini risponde con lo stesso JSON, che l'app controlla come oggi.
- YouTube: il link va a Gemini come video. Se la chiave ha anche la YouTube Data API attiva, l'app aggiunge titolo, canale e descrizione, dove spesso ci sono le dosi; se non ce l'ha, si va avanti senza e le Impostazioni spiegano come attivarla.
- Video condivisi: fino a circa 15 MB dentro la richiesta, che in tutto non supera i 20 MB; oltre con la File API. Se la File API non si può usare dal browser, il limite resta quello e il messaggio lo dice.
- Errori, in italiano semplice: chiave mancante o sbagliata, con un collegamento alle Impostazioni; quota finita, che riparte il giorno dopo; Gemini occupato, con nuovi tentativi per circa due minuti come nel rilascio 1; video troppo lungo; rete assente.

### Ricetta

- Nuovo campo con il link d'origine, nel backup e in Modifica; nella pagina della ricetta, «Apri l'originale».
- La fonte della ricetta dice che l'ha trascritta Gemini; il testo condiviso resta nel testo d'origine, come oggi.

## Lasciato a chi costruisce

L'aspetto della schermata di arrivo, i testi dei messaggi, i tempi di attesa fra un tentativo e l'altro, come si salvano i file in arrivo, come si divide il codice.

## Cosa fa Simone

- Crea la chiave gratuita in Google AI Studio e la incolla nelle Impostazioni di Mestolo, mai in chat.
- Se vuole le descrizioni di YouTube, attiva la YouTube Data API nel progetto della chiave.
- Se il ponte non risponde più, lo ripubblica con il suo account Cloudflare: le istruzioni sono nel piano.

## Prova sul telefono

1. Dopo l'aggiornamento Mestolo compare nel menu Condividi.
2. YouTube: un video con la ricetta detta solo a voce diventa una ricetta con dosi plausibili.
3. Instagram: il link da solo chiede il video o gli screenshot; il reel scaricato, condiviso subito dopo, completa la stessa importazione.
4. Facebook: link più screenshot della descrizione.
5. Google: una pagina di ricetta da Chrome.
6. Galleria: la foto di un ricettario.
7. Ogni prova produce una ricetta o un messaggio chiaro, e la ricetta ha «Apri l'originale».
8. Simone confronta tre ricette scritte come appunti con quelle che faceva Claude.
