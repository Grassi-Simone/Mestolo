# Mestolo

App personale di ricette per Android: un'app web installabile da Chrome, con i dati sul telefono e le trascrizioni fatte da Gemini.

- `src/`: l'app (`app.js`, `logic.js`, stili e corpo della pagina) e, in `src/runtime/`, l'ambiente locale che conserva i dati sul telefono e parla con Gemini.
- `public/`: file copiati così come sono nella pubblicazione.
- `build.mjs`: produce `dist/`, cioè quello che va online.
- `test/`: `npm test` per la logica; `python3 test/ui_check.py` per l'interfaccia, dopo `node build.mjs`.
- `ponte/`: un piccolo programma su Cloudflare che legge, su richiesta dell'app, la pagina di una ricetta, perché il telefono non può scaricare da solo le pagine di altri siti. Le prove si lanciano con `npm --prefix ponte test`.
- `docs/superpowers/plans/`: i piani di lavoro.

La pubblicazione su GitHub Pages parte da `.github/workflows/pubblica.yml` solo dal ramo `main` e solo se tutti i test passano.

La chiave di Gemini si incolla nelle Impostazioni dell'app e resta solo sul telefono: non va mai scritta in questo repository.
