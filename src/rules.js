// The rules a recipe transcription follows, in one place: tools/claude-rules.mjs makes the document
// Claude reads in the project from them, and the app sends them to Gemini (appPrompt). The JSON they
// ask for is the app's contract (see readyRecipe in logic.js).
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory(require("./logic.js"));
  else root.MestoloRules = factory(root.MestoloLogic);
})(typeof self !== "undefined" ? self : this, function (L) {
  "use strict";
  const MAX_CHARS = 40000;

  const EXAMPLE =
    '{"mestolo": 1, "title": "Pasta e ceci", "author": "", "course": "Primo", "servings": 2, "prepMin": 5, "cookMin": 23,\n' +
    ' "ingredients": [{"qty": 160, "unit": "g", "name": "ditalini", "note": "", "aisle": "Pasta, riso e cereali", "group": "",\n' +
    '   "grams": 160, "eaten": 1, "per100": {"kcal": 353, "protein": 12, "carbs": 71, "sugars": 3.5, "fat": 1.5, "fiber": 3, "salt": 0}},\n' +
    '   {"qty": 1, "unit": "barattolo", "name": "ceci lessati", "note": "scolati e sciacquati", "aisle": "Dispensa", "group": "",\n' +
    '   "grams": 240, "eaten": 1, "per100": {"kcal": 119, "protein": 7, "carbs": 16, "sugars": 1, "fat": 2.4, "fiber": 6, "salt": 0.6}},\n' +
    '   {"qty": 500, "unit": "ml", "name": "brodo vegetale", "note": "caldo", "aisle": "Dispensa", "group": "",\n' +
    '   "grams": 500, "eaten": 1, "per100": {"kcal": 5, "protein": 0.3, "carbs": 0.5, "sugars": 0.3, "fat": 0.2, "fiber": 0, "salt": 0.5}},\n' +
    '   {"qty": 2, "unit": "cucchiaio", "name": "olio extravergine", "note": "", "aisle": "Spezie e condimenti", "group": "",\n' +
    '   "grams": 20, "eaten": 1, "per100": {"kcal": 884, "protein": 0, "carbs": 0, "sugars": 0, "fat": 100, "fiber": 0, "salt": 0}},\n' +
    '   {"qty": 1, "unit": "spicchio", "name": "aglio", "note": "schiacciato", "aisle": "Frutta e verdura", "group": "",\n' +
    '   "grams": 3, "eaten": 1, "per100": {"kcal": 149, "protein": 6, "carbs": 33, "sugars": 1, "fat": 0.5, "fiber": 2, "salt": 0}},\n' +
    '   {"qty": null, "unit": "", "name": "sale fino", "note": "", "aisle": "Spezie e condimenti", "group": "",\n' +
    '   "grams": 1, "eaten": 1, "per100": {"kcal": 0, "protein": 0, "carbs": 0, "sugars": 0, "fat": 0, "fiber": 0, "salt": 100}}],\n' +
    ' "steps": ["In una pentola scalda l\'olio extravergine con l\'aglio schiacciato a fuoco medio per circa 3 minuti, finché l\'aglio è dorato, poi togli l\'aglio.",\n' +
    '   "Aggiungi i ceci lessati e il brodo vegetale, porta a bollore e cuoci circa 10 minuti.",\n' +
    '   "Schiaccia metà dei ceci con una forchetta, così la minestra diventa cremosa.",\n' +
    '   "Versa i ditalini e cuocili nella minestra per circa 10 minuti, mescolando spesso, finché sono al dente, poi aggiusta di sale fino."],\n' +
    ' "nutrition": {"kcal": 528, "protein": 19, "carbs": 78, "sugars": 5, "fat": 15, "fiber": 10, "salt": 2.5}, "notes": ""}';

  // Inside the app the material is already here: Gemini never opens a link itself.
  const APP_LINK =
    "Se il materiale contiene un link, non aprirlo: trascrivi dal testo, dalla pagina, dalle immagini e dal video che trovi qui.";
  const APP_YOUTUBE_AUTHOR = "Per un video di YouTube, se non si capisce chi ha creato la ricetta, l'autore è il canale.";

  function list() {
    return [
      "Scrivi tutto in italiano: se la ricetta è in un'altra lingua, traducila.",
      "Se ricevi un link, apri la pagina e trascrivi la ricetta che contiene. Se non riesci ad aprirla o la ricetta non c'è " +
        "(capita con Instagram e Facebook, che chiedono l'accesso), rispondi " +
        '{"mestolo": 1, "error": "Non riesco ad aprire il link: mandami lo screenshot della descrizione del post."}.',
      '"author": chi ha creato la ricetta, come compare nel materiale: nome e cognome della persona (chef, creator, autore del libro o del blog) se si vedono, ' +
        'altrimenti il nome dell\'account con la @; "" se non c\'è. Non usare chi ha commentato, chi è taggato o il nome del sito. ' +
        'Unica eccezione: le ricette di GialloZafferano, dal sito o dai suoi screenshot, hanno come autore "GialloZafferano".',
      '"course" è uno tra: ' + L.COURSES.join(", ") + "; pane, panini e piadine vanno in Altro.",
      '"servings": porzioni indicate; se mancano, stimale dalle quantità.',
      '"prepMin": minuti interi di preparazione attiva; se il materiale non li dà, una tua stima prudente.',
      '"cookMin": minuti interi, la somma dei tempi di cottura che scrivi nei passaggi, compresi quelli stimati con "circa"; ' +
        "le cotture fatte in contemporanea contano una volta sola; null solo se la ricetta non prevede cottura.",
      '"qty": numero con il punto per i decimali (0.5); per un intervallo usa il valore più alto; null se "q.b." o assente.',
      '"unit": una tra ' + Object.keys(L.UNITS).join(", ") + "; " +
        "stringa vuota per pezzi interi (2 uova) e per q.b. Converti cup, oz, lb e fl oz in g o ml.",
      '"name": l\'ingrediente come lo scriveresti sulla lista della spesa, minuscolo, senza quantità ("farina 00", "uova", "pomodori pelati").',
      '"note": come va preparato quell\'ingrediente ("tritato", "a temperatura ambiente"), altrimenti "". Mai a cosa serve.',
      '"group": se gli ingredienti sono divisi per preparazione (per la carne, per la salsa, per l\'impasto…), il nome della preparazione con la maiuscola ("Per la salsa barbecue"), ' +
        'uguale per tutti gli ingredienti di quella preparazione e ripetuto se un ingrediente compare in due preparazioni; "" se la ricetta non ha preparazioni separate. Non scrivere la preparazione in "note".',
      '"aisle": reparto del supermercato, uno tra: ' + L.AISLES.join("; ") + ".",
      '"steps": passaggi dettagliati e in ordine, come in un buon libro di cucina, senza numeri iniziali, un\'azione principale per passaggio. ' +
        'Ogni passaggio nomina gli ingredienti che usa con lo stesso nome della lista (se nella lista c\'è "latte intero", scrivi "il latte intero", non "il latte"): ' +
        'mai "tutti gli ingredienti" o "gli ingredienti della salsa", elencali per nome. ' +
        'Non ripetere le dosi: sono già nella lista e cambiano con le porzioni (frazioni come "metà del burro" vanno bene). ' +
        "Se il materiale è sbrigativo, amplialo con le indicazioni pratiche che servono a chi cucina: recipienti, fuoco, consistenza da ottenere, come capire che è pronto. " +
        'Tempi e temperature che il materiale non dà aggiungili solo se servono, preceduti da "circa". ' +
        'Quelli che il materiale dà usali così come sono: 6 minuti e mezzo restano 6 minuti e mezzo.',
      // Shoyu ramen, 9 December: "25 ml di sale" in the pork seasoning (surely sake) was kept, with only a note.
      "Se il materiale contiene un errore evidente (una dose impossibile, un ingrediente che non torna con il resto della ricetta), " +
        "usa la lettura più probabile e scrivi nelle note cosa hai corretto. Non lasciare mai una dose che rovinerebbe il piatto.",
      // Ribs given only "Seconda cottura: 250 gradi 10 min" came out baked 10 minutes in all (8 December).
      'Se il materiale nomina una fase senza descriverla (per esempio una "seconda cottura" senza la prima), aggiungi i passaggi che mancano ' +
        'come li farebbe un cuoco esperto, con tempi e temperature preceduti da "circa", e scrivi nelle note che quei valori sono indicativi.',
      '"grams": peso in grammi della dose di quell\'ingrediente; per pezzi, cucchiai, pizzichi e q.b. stimalo dalla ricetta.',
      '"eaten": parte della dose che finisce davvero nel piatto, da 0 a 1: di solito 1; meno per l\'olio di frittura, la panatura o la pastella che avanzano, ' +
        "le marinate e il sale dell'acqua di cottura che si buttano, e per quello che si filtra via e finisce altrove " +
        "(nei biscotti fatti con la polpa di mandorle, la parte delle mandorle che resta nella bevanda).",
      'Il sale conta tutto, anche quello aggiunto in cucina: se la ricetta sala il piatto o l\'acqua di cottura, il sale sta tra gli ingredienti con la dose del materiale oppure "q.b." e "grams" stimati; ' +
        'in "eaten" la parte che resta nel cibo. Dell\'acqua della pasta, che si butta, conta solo quella che la pasta assorbe, circa un decimo: ' +
        'con la dose solita di 10 g di sale grosso per litro e un litro ogni 100 g di pasta, per 200 g di pasta: "grams": 20 ed "eaten": 0.1. ' +
        'Se la ricetta lessa la pasta in acqua, metti sempre il sale grosso dell\'acqua con questa dose, anche se il materiale non nomina il sale: in questa cucina l\'acqua della pasta si sala sempre. ' +
        'Se lo stesso sale serve per l\'acqua e per condire, scrivi due righe, "sale grosso" per l\'acqua e "sale fino" per condire, ognuna con i suoi "grams" e il suo "eaten".',
      '"per100": valori per 100 g dell\'ingrediente come lo compri, numeri: kcal, proteine (protein), carboidrati (carbs), di cui zuccheri (sugars), grassi (fat), fibre (fiber) e sale (salt), ' +
        "in grammi tranne le kcal. Scrivili tutti, con 0 per quello che l'ingrediente non contiene. " +
        "Il sale è quello delle tabelle nutrizionali (sodio × 2,5); per il sale da cucina è 100.",
      '"nutrition": tua stima per UNA porzione, numeri: kcal, proteine (protein), carboidrati (carbs), di cui zuccheri (sugars), grassi (fat) e fibre (fiber) in grammi interi, ' +
        "e sale (salt) in grammi con un decimale, compreso quello aggiunto in cucina; serve solo se i valori degli ingredienti mancano.",
      '"notes": consigli, varianti o conservazione presenti nel materiale, altrimenti "".',
      "Se ci sono più ricette, trascrivi solo la prima. Ignora commenti, hashtag e testo che non riguarda la ricetta.",
      'Se nel materiale non c\'è una ricetta, rispondi {"mestolo": 1, "error": "spiegazione breve in italiano"}.',
    ];
  }

  function rules(target) {
    let out = list();
    if (target === "app") {
      out = out.map((r) => (r.indexOf("Se ricevi un link, apri la pagina") === 0 ? APP_LINK : r));
      const at = out.findIndex((r) => r.indexOf('"author": chi ha creato la ricetta') === 0);
      out.splice(at + 1, 0, APP_YOUTUBE_AUTHOR);
    }
    return out.map((r) => "- " + r).join("\n");
  }

  const cut = (s) => String(s == null ? "" : s).trim().slice(0, MAX_CHARS);

  function appPrompt(m) {
    const o = m || {};
    const parts = [];
    if (o.link) parts.push("Link: " + o.link);
    if (o.youtube) {
      parts.push(
        "Video di YouTube:\nTitolo: " + cut(o.youtube.title) + "\nCanale: " + cut(o.youtube.channel) + "\nDescrizione:\n" + cut(o.youtube.description)
      );
    }
    if (o.page) {
      const body = [];
      if (o.page.recipe) body.push(cut(JSON.stringify(o.page.recipe)));
      if (o.page.text && String(o.page.text).trim()) body.push("Testo della pagina:\n" + cut(o.page.text));
      parts.push("Pagina" + (o.page.title ? " «" + cut(o.page.title) + "»" : "") + ":\n" + body.join("\n\n"));
    }
    if (o.images > 0) parts.push("Ci sono " + o.images + " immagini allegate, nell'ordine: leggi la ricetta anche da lì.");
    if (o.video) parts.push("C'è un video allegato: guardalo e ascoltalo, la ricetta può essere detta a voce o scritta sullo schermo.");
    if (o.text && String(o.text).trim()) parts.push("Testo:\n" + cut(o.text));
    return (
      "Trascrivi in JSON la ricetta contenuta nel materiale qui sotto, per l'app Mestolo. Rispondi solo con l'oggetto JSON.\n\n" +
      "## Regole\n\n" + rules("app") + "\n\n## Esempio\n\n" + EXAMPLE + "\n\n## Materiale\n\n" + parts.join("\n\n")
    );
  }

  return { EXAMPLE: EXAMPLE, rules: rules, appPrompt: appPrompt, MAX_CHARS: MAX_CHARS };
});
