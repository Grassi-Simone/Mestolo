# Zuccheri, fibre e sale: progetto breve

11 dicembre 2026 · funzione 5.1 del documento di rilascio · approvato da Simone l'11 dicembre

## Perché

Oggi Mestolo dà per porzione calorie, proteine, carboidrati e grassi. Simone vuole anche zuccheri, fibre e sale, come in Avocadish, e nel Piano il totale del giorno di tutti i valori. Le ricette importate finora sono di prova: alla fine dello sviluppo le cancella ed entreranno solo ricette nuove, con tutti i valori.

## Obiettivi

- Per porzione, oltre a calorie, proteine, carboidrati e grassi: zuccheri (una parte dei carboidrati), fibre e sale.
- Il sale è tutto quello che finisce nel piatto: quello contenuto negli ingredienti, calcolato come nelle tabelle nutrizionali (sodio × 2,5), più quello aggiunto in cucina, compresa la parte di sale dell'acqua di cottura che resta nel cibo (scelta di Simone).
- Nel Piano, sotto il giorno, il totale a persona di tutti i valori.
- In Modifica i tre valori nuovi si correggono come gli altri.

## Non obiettivi

- Ricalcolare le ricette salvate prima: l'app conserva solo i totali per porzione, non i valori dei singoli ingredienti.
- Percentuali dei consumi di riferimento, obiettivi giornalieri, avvisi quando un valore è alto.
- Totali per pasto.
- Valori nuovi sulla scheda del Ricettario.

## Anti-obiettivi

- Cambiare la griglia 2x2 della scheda (decisione di Simone del 3 dicembre).
- Avvisi come «manca in una ricetta» nei totali del Piano (decisione di Simone: alla fine entreranno solo ricette con tutti i valori).

## Vincoli

- Costo zero, funziona senza rete, dati solo sul telefono.
- I valori per ingrediente li scrive Claude nella trascrizione, dentro `per100`, con le chiavi `sugars`, `fiber` e `salt`. L'app li somma con `grams` ed `eaten`, come fa oggi per le calorie.
- Un valore che l'ingrediente o il piatto non ha si scrive 0 e si vede come «0 g» (decisione di Simone).
- Prima si pubblica l'app, poi si aggiornano le istruzioni per Claude (`tools/claude-rules.mjs`) dove si trascrivono le ricette: l'app di prima perderebbe i valori nuovi di una ricetta incollata.

## Strade considerate

- **Valori per ingrediente (scelta).** Claude scrive i tre valori per 100 g di ogni ingrediente, come per calorie e macronutrienti, e l'app li somma. È lo stesso meccanismo che oggi dà le calorie «calcolate dagli ingredienti».
- **Solo la stima per porzione di Claude.** È meno precisa: è il motivo per cui oggi l'app calcola dagli ingredienti.
- **Una tabella degli alimenti dentro l'app.** Dovrebbe riconoscere ogni ingrediente dal nome: molto lavoro e risultati meno affidabili.

## Come funziona

Scelte di Claude, approvate da Simone l'11 dicembre.

- **Pagina della ricetta.** Nella sezione «Per porzione»:
  - sotto «Carboidrati» c'è la riga «di cui zuccheri»;
  - dopo «Grassi» ci sono «Fibre» e «Sale»;
  - le tre righe nuove non hanno la barra;
  - zuccheri e fibre sono in grammi interi, il sale ha al massimo un decimale («2,1 g»);
  - nelle ricette salvate prima della 5.1 le tre righe non compaiono, perché lì il valore non è zero ma sconosciuto.
- **Modifica.** In «Valori per porzione» ci sono tre campi in più: «Zuccheri g», «Fibre g» e «Sale g», che accetta i decimali.
- **Piano.** Sotto «circa N kcal a persona, stima» c'è una riga con proteine, carboidrati (con gli zuccheri), grassi, fibre e sale della giornata, a persona.
  - È la somma di una porzione di ogni ricetta del giorno, come per le calorie.
  - Un valore che nessuna ricetta del giorno ha non compare.
  - Non ci sono avvisi per le ricette che non hanno un valore.
- **Istruzioni per Claude.**
  - `per100` ha tutti e sette i valori, con 0 per quello che l'ingrediente non contiene.
  - Il sale degli alimenti è quello delle tabelle nutrizionali (sodio × 2,5); il sale da cucina vale 100.
  - Il sale «q.b.» e quello dell'acqua di cottura sono nella lista degli ingredienti, con la dose stimata e, in `eaten`, la parte che resta nel cibo.
  - Anche la stima per porzione (`nutrition`) ha i tre valori nuovi.
  - L'esempio delle istruzioni mostra tutto questo.
- La scheda nel Ricettario non cambia.

## Lasciato a chi costruisce

I testi per il lettore di schermo e la disposizione della riga del Piano sullo schermo del telefono.

## Collaudo

Sul telefono, dopo l'aggiornamento delle istruzioni per Claude: si importa una ricetta nuova e si vedono zuccheri, fibre e sale per porzione; la si mette nel Piano e si vede il totale del giorno; una ricetta di prima resta senza le tre righe.
