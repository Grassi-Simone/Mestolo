# Modalità cucina: progetto

9 dicembre 2026 · funzione 5.4 del documento di rilascio · da approvare

## Perché

Simone vuole che Mestolo lo guidi mentre cucina: un passaggio alla volta, con gli ingredienti che servono in quel momento e i tempi da rispettare, senza scorrere avanti e indietro nella pagina della ricetta. I timer li imposta lui con altre app.

## Obiettivi

- Un passaggio per schermata, a caratteri grandi, con «Indietro» e «Avanti».
- In ogni passaggio, il riquadro con gli ingredienti che usa e la dose per le porzioni scelte.
- All'inizio, la lista completa da spuntare mentre si tirano fuori gli ingredienti.
- Tempi e temperature evidenziati nel testo del passaggio.
- Schermo sempre acceso finché si cucina.
- Se Mestolo viene chiuso mentre si cucina, si riprende dallo stesso passaggio.

## Non obiettivi

- Timer, sveglie e suoni: li imposta Simone con altre app (deciso da Simone il 9 dicembre).
- Dosi calcolate per le parti senza una frazione del totale, come «un po' di parmigiano» o «mezzo limone»: il riquadro riporta le parole del passaggio con il totale.
- Lettura ad alta voce, comandi vocali, scorrimento con il dito tra i passaggi.
- Aprire la modalità cucina dal Piano.

## Anti-obiettivi

- Una dose sbagliata mostrata come se fosse sicura. Quando l'app non è sicura, mostra tutte le dosi possibili, oppure le parole del passaggio con il totale.
- Perdere il punto quando si passa a un'altra app per impostare un timer.
- Lo schermo che si spegne mentre si cucina.

## Vincoli

- Come il resto dell'app: costo zero, funziona senza rete, dati solo sul telefono.
- Stile dell'app: riquadri arrotondati e colori della sezione Ricette.
- Nel repository solo ricette inventate: i test non usano le ricette di Simone.
- Le ricette salvate oggi sono di prova. Quando l'app sarà finita Simone le cancella e le reimporta (detto da Simone il 9 dicembre).
- La struttura delle ricette non cambia: niente campi nuovi, il backup resta uguale.

## Strade considerate

Il punto difficile è sapere quali ingredienti usa ogni passaggio, perché i passaggi non riportano le dosi (regola del 3 dicembre: le dosi cambiano con le porzioni, il testo no).

| Strada | Come funziona | Pro | Contro |
| --- | --- | --- | --- |
| A. Lo legge l'app | cerca nel testo del passaggio i nomi della lista ingredienti | vale per ogni ricetta, anche scritta o modificata a mano; nessun cambio al formato | può sbagliare quando un nome è scritto in modo diverso o sta in due preparazioni |
| B. Lo scrive Claude | ogni passaggio arriva dalla trascrizione con i suoi ingredienti | più precisa | cambia il formato delle ricette e le istruzioni; i collegamenti vanno tenuti aggiornati in Modifica; per le ricette scritte a mano serve comunque la A |
| C. Tutte e due | B dove c'è, A per il resto | la più precisa | doppio lavoro e doppio codice da mantenere |

Prova della strada A sulle 12 ricette di prova del 9 dicembre:
- trova il passaggio di 161 ingredienti su 166;
- i 5 mancati hanno nel testo un nome diverso dalla lista, come «il sedano» per «coste di sedano»;
- un nome compare in più preparazioni 61 volte: 17 volte la dose è la stessa, 41 volte la preparazione si capisce dagli altri ingredienti del passaggio o da quello prima, 3 volte resta incerta.

Scelta: la A, scelta da Simone il 9 dicembre. In più, per scelta di Claude, le istruzioni per Claude chiedono di chiamare gli ingredienti nei passaggi con lo stesso nome della lista. Così i casi come «il sedano» spariscono dalle ricette importate dopo la pulizia.

## Come funziona

### Entrata e uscita

- Il pulsante «Cucina» sta nella pagina della ricetta, insieme alle altre azioni. È visibile anche in sola lettura e manca solo se la ricetta non ha passaggi.
- L'indirizzo è `#cucina-<id>` e il colore è quello della sezione Ricette. La barra delle sezioni in basso è nascosta. In alto ci sono la fascia con il titolo della ricetta e una ✕.
- La ✕ torna alla pagina della ricetta, il tasto indietro di Android alla schermata precedente. «Fine», sull'ultimo passaggio, chiude la cottura e torna alla ricetta.
- Se la ricetta non esiste più, compare lo stesso avviso della pagina della ricetta: «Ricetta non trovata».

### Schermata iniziale

- Le porzioni partono da quelle scelte nella pagina della ricetta. Se le cambi qui, cambiano anche lì.
- La lista completa è divisa per preparazione, come nella ricetta. Ogni riga si spunta con un tocco.
- Sotto la lista ci sono le note della ricetta, se ci sono.
- Nella barra in basso c'è «Ingredienti» al centro e il pulsante «Inizia» a destra.

```
Torta di mele          ✕
─────────────────────────
Porzioni    (–)  6  (+)
Per l'impasto
☐ farina           200 g
☐ zucchero         100 g
☐ uova                 2
Per la copertura
☐ zucchero          30 g
☐ mele                 2
─────────────────────────
    Ingredienti  (Inizia ›)
```

### Passaggio

- In alto c'è il riquadro arrotondato con gli ingredienti del passaggio, nell'ordine in cui il testo li nomina e con l'eventuale nota piccola, come nella ricetta. Se il passaggio non ne usa nessuno, il riquadro non c'è.
- Sotto c'è il testo del passaggio a caratteri grandi, con tempi e temperature evidenziati.
- Nella barra in basso ci sono i pulsanti arrotondati «Indietro» e «Avanti», con «2 di 6» in mezzo (scelto da Simone). Sull'ultimo passaggio «Avanti» diventa «Fine».

```
Torta di mele          ✕
─────────────────────────
╭───────────────────────╮
│ zucchero        100 g │
│ uova                2 │
╰───────────────────────╯
Monta le uova con lo
zucchero per [circa 5
minuti], finché il
composto è chiaro.
─────────────────────────
(‹ Indietro) 2 di 6 (Avanti ›)
```

### Regole per il riquadro degli ingredienti

1. Ogni riga della lista compare una volta sola, nel primo passaggio che la nomina. Nei passaggi dopo non si ripete: «unisci le uova montate alla farina» non mostra di nuovo le uova. Quando il riquadro mostra più dosi perché la preparazione è incerta (regola 4), tutte quelle righe contano come già mostrate.
2. La dose è quella della lista, ricalcolata con le porzioni. Se nella lista manca la quantità, la dose è «q.b.».
3. Se il passaggio usa solo una parte dell'ingrediente, il riquadro riporta le parole del passaggio. Le frazioni del totale si calcolano per le porzioni: «un terzo: 200 ml», «metà: 25 g». Le altre parti hanno il totale: «un po' (tot 150 g)», «una noce (tot 80 g)», «mezzo (tot 2)» per «mezzo limone» (scelto da Simone il 9 dicembre). Gli avanzi («rimasto», «rimanente», «il resto») diventano «il resto (tot …)». Se nella lista manca la quantità restano solo le parole, per esempio «un pizzico». Se la parte si capisce solo da un passaggio successivo («il parmigiano rimasto»), la prima menzione mostra «una parte (tot 150 g)». Lo si capisce da parole come «un po' di», «poco», «un filo di», «un velo di», «una parte di», «metà», «il resto», «rimasto», scritte subito prima del nome («un po' di parmigiano», «metà del burro») o subito dopo («il parmigiano rimasto»). «A metà cottura» non conta, perché non è attaccato a un ingrediente.
4. Quando un nome compare in più preparazioni con dosi diverse:
   - decide la preparazione degli altri ingredienti del passaggio, quelli che stanno in una preparazione sola, se indicano tutti la stessa;
   - se non basta, l'ultima preparazione riconosciuta nei passaggi precedenti;
   - se resta incerta, il riquadro mostra tutte le dosi con il nome della preparazione: «zucchero 100 g per l'impasto · 30 g per la copertura».
5. Il nome si riconosce anche al singolare o al plurale («uovo» e «uova»). Un nome di più parole si riconosce anche dalla sola parola principale, purché nessun ingrediente della ricetta con un nome diverso la contenga: «il latte» vale per «latte intero». Due righe con lo stesso nome in preparazioni diverse seguono la regola 4. Di solito la parola principale è la prima. Nei nomi come «coste di sedano» o «spicchi d'aglio» è quella dopo «di». Aggettivi come «intero» o «fresco» da soli non bastano mai: «l'uovo intero» non è il «latte intero».
6. Quando due nomi si sovrappongono nello stesso punto del testo, come «farina» e «farina tipo 2», vale quello più lungo.

### Tempi e temperature

- Durate e temperature nel testo del passaggio sono evidenziate con il colore della sezione. Esempi: «circa 10 minuti», «1 ora e 30 minuti», «1 ora e mezza», «30-40 secondi», «almeno un'ora», «180 °C», «250 gradi».
- Le espressioni vaghe, come «qualche minuto» o «un paio di minuti», restano normali.

### Schermo acceso e ripresa

- In modalità cucina l'app chiede a Chrome di tenere lo schermo acceso, e lo chiede di nuovo quando si torna nell'app da un'altra. Se il telefono non lo permette, si va avanti senza avvisi.
- La cottura in corso si salva sul telefono a ogni tocco: ricetta, passaggio, porzioni e spunte. Non entra nel backup.
- Si salva una cottura alla volta: aprire la modalità cucina di un'altra ricetta sostituisce quella salvata.
- Riaprendo `#cucina-<id>`, o rientrando con «Cucina» entro 6 ore, si riparte dal punto salvato.
- Se all'avvio l'app si apre sul Ricettario e c'è una cottura salvata da meno di 6 ore, compare una striscia «Stai cucinando «Torta di mele» · Riprendi», che riporta al passaggio. La ✕ della striscia cancella la cottura salvata, e lo stesso fa «Fine».

### Istruzioni per Claude

- `tools/claude-rules.mjs`: la regola che fa nominare gli ingredienti nei passaggi aggiunge che il nome deve essere lo stesso della lista. Per esempio si scrive «il latte intero» se nella lista c'è «latte intero».
- L'esempio delle istruzioni rispetta la regola. Il documento delle istruzioni nel progetto Claude si rigenera.

## Lasciato a chi costruisce

- Dove mettere il codice. La proposta: le regole pure in `src/logic.js`, con test node; la schermata in `src/app.js` e in `src/styles.css`.
- Le espressioni regolari, l'elenco completo delle parole che indicano una parte, le dimensioni dei caratteri e le icone.
- I test: test di unità sulle regole, con ricette inventate per ogni caso sopra; in `ui_check`, entrata, passaggi, contatore, «Fine», ripresa dopo una ricarica e richiesta dello schermo acceso, con un finto `navigator.wakeLock`.

## Collaudo

Sul telefono si segue una ricetta dall'inizio alla fine, a schermo acceso. Almeno una volta si esce in un'altra app e, rientrando, si torna allo stesso passaggio.
