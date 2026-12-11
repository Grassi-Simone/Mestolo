# La barra delle calorie e le porzioni dal Piano: progetto breve

11 dicembre 2026 · ritocchi alla 5.1 e al Piano · approvato da Simone l'11 dicembre («Barra e senza revisore»)

## Perché

- **Le barre gialle.** In «Per porzione» ogni riga di proteine, carboidrati e grassi ha una barra gialla, che indica la parte delle calorie che viene da quel nutriente. Le barre però si capiscono male:
  - sullo schermo niente dice cosa misurano;
  - tre barre separate non fanno capire che sono parti di un unico totale;
  - le barre hanno lunghezze diverse, perché si accorciano quando il numero accanto è più lungo.
- **Le porzioni dal Piano.** Se apri una ricetta dal Piano, le dosi non seguono le porzioni di quel pasto.

## Obiettivi

- Sotto le calorie c'è una sola barra sottile, divisa in proteine, carboidrati e grassi. Ogni parte è larga quanto la sua quota di calorie, calcolata con 4, 4 e 9 kcal per grammo.
- Sotto la barra c'è la legenda «Proteine 61% · Carboidrati 0% · Grassi 39%».
- Le righe dei grammi restano, senza barre.
- Se apri una ricetta dal Piano, le porzioni sono quelle del pasto, e anche «Cucina» parte da quelle. Se cambi le porzioni nella ricetta, il Piano non cambia.

## Non obiettivi

- Una torta o un anello: Simone ha scelto la barra.
- Un'etichetta che compare toccando la barra: la legenda scrive già nomi e percentuali.

## Vincoli

- **Colori.** Sono controllati con lo strumento della skill dataviz sullo sfondo della sezione (#fbefc9 nel tema chiaro, #3a3014 nello scuro), e passano tutti i controlli.

  | Parte | Tema chiaro | Tema scuro |
  | --- | --- | --- |
  | Proteine | #cf3227 | #e8584c |
  | Carboidrati | #1f66c8 | #5b93e6 |
  | Grassi | #a87700 | #c99410 |

- **Barra.**
  - È alta 8 px, con gli estremi arrotondati e 2 px di stacco tra una parte e l'altra.
  - Una parte che vale zero non si disegna, ma resta nella legenda con 0%.
  - Le percentuali sono numeri interi e sommano sempre a 100: l'unità che avanza va alla parte con il resto più grande.
- **Prove.** Nessun revisore separato, per decisione di Simone. Si pubblica quando passano le prove automatiche e quelle sullo schermo.

## Come funziona

- **Barra.**
  - Compare quando almeno uno dei tre valori è maggiore di zero.
  - Un valore che manca non compare né nella barra né nella legenda.
  - Il lettore di schermo salta la barra e legge la legenda.
- **Porzioni dal Piano.** Il nome della ricetta nel Piano apre la ricetta con le porzioni del pasto. Quelle porzioni restano finché non le cambi o non chiudi l'app, come succede quando le cambi dentro la ricetta.

## Collaudo

Sul telefono:
- nella ricetta si vedono la barra e la legenda, nel tema chiaro e in quello scuro;
- dal Piano, una ricetta messa per 3 porzioni si apre con 3 porzioni e le dosi giuste, e «Cucina» parte da 3;
- una ricetta di prima non ha le righe nuove della 5.1.
