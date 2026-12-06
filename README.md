# Mestolo

App personale di ricette per Android, in preparazione.

Per ora qui ci sono due cose:

- la **pagina di prova della fase 0** (i file in questa cartella): serve a verificare sul telefono la condivisione dalle altre app e le trascrizioni con Gemini. La chiave di Gemini si incolla nella pagina e resta solo sul telefono: non va mai scritta in questo repository.
- il **ponte** (cartella `ponte`): un piccolo programma che gira su Cloudflare e legge, su richiesta dell'app, la pagina di una ricetta, perché il telefono non può scaricare da solo le pagine di altri siti. Restituisce la ricetta che il sito pubblica per i motori di ricerca (schema.org) o, se manca, la pagina stessa. Risponde solo all'app. Le prove si lanciano con `node --test ponte/test/ponte.test.mjs`.
