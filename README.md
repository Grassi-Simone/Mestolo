# Mestolo

App personale di ricette per Android: un'app web installabile da Chrome, con i dati sul telefono. Le ricette le trascrive Claude e la sua risposta si incolla in Importa.

- `src/`: l'app (`app.js`, `logic.js`, stili e corpo della pagina) e, in `src/runtime/`, l'ambiente locale che conserva i dati sul telefono.
- `public/`: file copiati così come sono nella pubblicazione.
- `build.mjs`: produce `dist/`, cioè quello che va online.
- `test/`: `npm test` per la logica; `python3 test/ui_check.py` per l'interfaccia, dopo `node build.mjs`.
- `ponte/`: un piccolo programma su Cloudflare che legge la pagina di una ricetta, pensato per la condivisione da altre app; dall'8 dicembre l'app non lo usa. Le prove si lanciano con `npm --prefix ponte test`.
- `tools/`: `claude-rules.mjs` scrive le istruzioni che Claude segue per trascrivere una ricetta (`node tools/claude-rules.mjs mestolo-trascrizione.md`), con un test che controlla che l'app accetti il loro esempio; `claude-export.mjs` è servito per il trasloco da Claude.
- `docs/superpowers/plans/`: i piani di lavoro.

La pubblicazione su GitHub Pages parte da `.github/workflows/pubblica.yml` solo dal ramo `main` e solo se tutti i test passano.

L'app riconosce la risposta di Claude dal campo `"mestolo": 1` e non contiene chiavi né chiamate a un'IA.
