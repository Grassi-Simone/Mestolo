# Piano più flessibile: progetto breve

13 dicembre 2026 · funzione 5.3 del documento di rilascio · approvato da Simone il 13 dicembre («Procedi e fai vedere al revisore»)

## Perché

Simone vuole vedere tutta la settimana del Piano in un colpo solo, per stamparla o mandarla come PDF. Vuole anche poter spostare un piatto in un altro giorno o in un altro pasto: oggi deve toglierlo e rimetterlo.

## Obiettivi

- Dal Piano si apre una pagina «Settimana» con i sette giorni, i quattro pasti, le ricette e le porzioni.
- «Stampa o PDF» apre la stampa di Android: su un A4 orizzontale i giorni stanno nelle righe e i pasti nelle colonne.
- Ogni piatto del Piano ha «Sposta», che fa scegliere il giorno e il pasto nella stessa settimana.

## Non obiettivi

- Spostare un piatto in un'altra settimana.
- Condividere la settimana come testo o come immagine, o creare il PDF dentro l'app.
- Mettere nella stampa la spesa, le calorie o gli altri valori.

## Vincoli

- Costo zero, funzionamento senza rete, dati solo sul telefono. La stampa usa la funzione del sistema (`window.print`).
- In sola lettura la pagina «Settimana» e la stampa ci sono, «Sposta» no.
- Il repository è pubblico: nessun dato personale, e le ricette delle prove sono inventate.

## Strade considerate

- **Pagina della settimana con la stampa di Android (scelta).** La stessa pagina serve per guardare, per stampare e per salvare in PDF.
- **Testo da condividere.** È comodo su WhatsApp, ma non si vede tutto d'un colpo come in una tabella.
- **PDF creato dall'app.** Servirebbero una libreria e molto codice, e la stampa di Android lo fa già.
- **Per spostare, trascinare il piatto.** Sul telefono è scomodo e chi non vede bene fa fatica a usarlo. Un pulsante con la scelta del giorno e del pasto, come in «Aggiungi al piano», è più semplice.

## Come funziona

Scelte di Claude, approvate da Simone il 13 dicembre.

- **Pulsante.** Nel Piano, accanto alla settimana, «Tutta la settimana» apre la pagina della settimana che il Piano sta mostrando.
- **La pagina sul telefono.**
  - In alto ci sono il titolo («Settimana 14 dic – 20 dic») e il pulsante «Stampa o PDF».
  - Sotto ci sono i sette giorni, uno sotto l'altro. Ogni giorno elenca i pasti con le ricette e le porzioni («Pasta e ceci · 2»).
  - Un giorno vuoto dice «Niente in programma». Una ricetta eliminata compare come «Ricetta eliminata».
- **La stampa.**
  - C'è solo la tabella: il titolo in alto, una riga per ogni giorno e una colonna per ogni pasto.
  - È in nero su bianco, su un A4 orizzontale, senza barre, pulsanti e menu dell'app.
  - Una settimana normale sta su una pagina. Se la settimana è molto piena, va su più pagine senza spezzare un giorno.
  - Il PDF prende il nome della settimana.
- **Sposta.**
  - Sotto il nome di ogni piatto del Piano c'è «Sposta». Apre un foglio con i giorni della settimana e i quattro pasti, come in «Aggiungi al piano», e il pulsante «Sposta a martedì 15 dicembre, pranzo».
  - Il piatto va in fondo al pasto scelto. Il Piano resta sul giorno che stavi guardando, e un avviso dice dove è andato il piatto.
  - Una ricetta eliminata non ha «Sposta»: si può solo togliere.

## Lasciato a chi costruisce

L'aspetto del pulsante e del foglio, le dimensioni dei caratteri nella stampa e i testi per il lettore di schermo.

## Collaudo

Sul telefono:
- «Tutta la settimana» mostra i sette giorni;
- «Stampa o PDF» apre la stampa di Android, e il PDF salvato sta su una pagina;
- «Sposta» porta un piatto in un altro giorno e in un altro pasto, e lo spostamento resta dopo aver riaperto l'app.
