# Voto e ordinamento: progetto breve

9 dicembre 2026 · funzione 5.6 del documento di rilascio · approvato da Simone il 9 dicembre

## Perché

Simone sceglie cosa cucinare in due modi: filtra una portata («se devo mangiare un secondo scelgo la sezione dei secondi») oppure scorre tutto il Ricettario per decidere cosa fare la settimana dopo. Vuole dare un voto alle ricette che ha cucinato e ritrovare in cima quelle venute meglio. Il resto delle scelte l'ha lasciato a Claude.

## Obiettivi

- Un voto da 1 a 5 stelle per ogni ricetta.
- Il voto visibile sulla scheda nel Ricettario.
- Il Ricettario ordinabile per «Recenti», «Voto» e «Nome», anche dentro il filtro di una portata.

## Non obiettivi

- Mezze stelle, statistiche o medie dei voti.
- Voti scritti da Claude nella trascrizione.
- Ordinamento per tempo o per calorie.

## Anti-obiettivi

- Cambiare la griglia 2x2 dei dati sulla scheda (decisione di Simone del 3 dicembre).
- Togliere il cuore delle preferite.
- Obbligare a dare un voto alla fine della cottura.

## Vincoli

- Costo zero, funziona senza rete, dati solo sul telefono.
- Il voto è il campo `rating` della ricetta: un intero da 1 a 5, oppure 0 se non c'è. Le ricette salvate prima, senza il campo, valgono 0. Il voto entra nel backup.
- Le ricette di oggi sono di prova: i loro voti spariranno con la pulizia finale.

## Strade considerate

- **Voto dentro la ricetta (scelta).** Si salva e si ripristina con il resto della ricetta, e l'app ordina le schede.
- **Elenco dei voti separato dalle ricette.** Non dà nessun vantaggio, perché una ricetta reimportata è comunque una ricetta nuova, e complica il backup.

## Come funziona

Scelte di Claude, approvate da Simone il 9 dicembre.

- **Pagina della ricetta.** Cinque stelle sotto il titolo e l'autore. Toccare una stella dà quel voto; toccare di nuovo la stessa stella lo toglie. In sola lettura le stelle si vedono solo se c'è un voto, e non si toccano.
- **Modalità cucina.** Sull'ultimo passaggio, sotto il testo, compare «Com'è venuta?» con le stesse cinque stelle. È facoltativo: «Fine» funziona sempre.
- **Scheda nel Ricettario.** Il voto è una pillola «★ 4» in alto a sinistra sulla foto, come quella del cuore che sta a destra. La griglia 2x2 non cambia.
- **Ricettario.** Sotto le portate c'è la riga «Ordina:» con «Recenti», «Voto» e «Nome».
  - «Recenti» usa la data di aggiunta, dalla più nuova. Oggi l'ordine è per ultima modifica, così una ricetta corretta con Modifica sale in cima: con «Recenti» resta al suo posto.
  - «Voto» va dal voto più alto al più basso; le ricette senza voto stanno in fondo; a parità di voto vale «Recenti».
  - «Nome» va dalla A alla Z, senza distinguere maiuscole e accenti; a parità di nome vale «Recenti».
  - L'ordine scelto resta salvato sul telefono, fuori dal backup. Vale anche dentro il filtro di una portata o delle preferite, nelle cartelle degli autori e nella scelta della ricetta per il Piano.
- Il cuore e il filtro «Preferite» restano come sono.
- Claude non scrive il voto: una ricetta incollata parte senza voto, e Modifica non lo cambia.

## Lasciato a chi costruisce

Il disegno delle stelle, le dimensioni, il colore (l'ocra delle calorie va bene) e i testi per il lettore di schermo.

## Collaudo

Sul telefono si dà un voto a due ricette, si ordina per voto dentro una portata, si chiude e si riapre l'app ritrovando lo stesso ordine, e si dà un voto alla fine della modalità cucina.
