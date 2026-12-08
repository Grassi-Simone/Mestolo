(function (root) {
  "use strict";

  // ---------- text and numbers ----------
  function normText(s) {
    return String(s == null ? "" : s)
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/\s+/g, " ")
      .trim();
  }

  const UNICODE_FRACTIONS = { "½": " 1/2", "¼": " 1/4", "¾": " 3/4", "⅓": " 1/3", "⅔": " 2/3", "⅛": " 1/8" };

  function parseNum(v) {
    if (v == null) return null;
    if (typeof v === "number") return Number.isFinite(v) && v > 0 ? v : null;
    let s = String(v).toLowerCase().replace(/[½¼¾⅓⅔⅛]/g, (c) => UNICODE_FRACTIONS[c]).trim();
    if (/^\d{1,3}(\.\d{3})+(?!\d)/.test(s) && !s.includes(",")) s = s.replace(/\./g, "");
    s = s.replace(/,/g, ".");
    let n = null;
    let m;
    if ((m = s.match(/^(\d+(?:\.\d+)?)\s*(?:-|–|a)\s*(\d+(?:\.\d+)?)/))) n = Math.max(+m[1], +m[2]);
    else if ((m = s.match(/^(\d+)\s+(\d+)\/(\d+)/))) n = +m[1] + +m[2] / +m[3];
    else if ((m = s.match(/^(\d+)\/(\d+)/))) n = +m[1] / +m[2];
    else if ((m = s.match(/^(\d+(?:\.\d+)?)/))) n = +m[1];
    return n != null && Number.isFinite(n) && n > 0 ? n : null;
  }

  // canonical unit -> plural label
  const UNITS = {
    g: "g", kg: "kg", ml: "ml", l: "l",
    cucchiaio: "cucchiai", cucchiaino: "cucchiaini", tazza: "tazze", pizzico: "pizzichi",
    spicchio: "spicchi", fetta: "fette", pz: "pz", foglia: "foglie", rametto: "rametti",
    bustina: "bustine", vasetto: "vasetti", barattolo: "barattoli", lattina: "lattine",
    confezione: "confezioni",
  };
  const UNIT_ALIASES = [
    [/^(q\.?\s?b\.?|quanto basta|-|n\/a)$/, ""],
    [/^(g|gr|grm|grammo|grammi|gram|grams)$/, "g"],
    [/^(kg|chilo|chili|chilogrammo|chilogrammi|kilo|kilogrammi)$/, "kg"],
    [/^(ml|millilitro|millilitri|cc)$/, "ml"],
    [/^(l|lt|litro|litri|liter|liters|litre|litres)$/, "l"],
    [/^(cucchiain\w*|c\.?no|tsp|teaspoons?)$/, "cucchiaino"],
    [/^(cucchiai\w*|cucch\.?|tbsp|tbs|tablespoons?)$/, "cucchiaio"],
    [/^(tazz[ae]|cups?)$/, "tazza"],
    [/^(pizzic\w*|pinch(es)?)$/, "pizzico"],
    [/^(spicch\w*|cloves?)$/, "spicchio"],
    [/^(fett[ae]|slices?)$/, "fetta"],
    [/^(pz\.?|pezz[oi]|n\.?|unita|pieces?|pcs)$/, "pz"],
    [/^(fogli[ae]|leaf|leaves)$/, "foglia"],
    [/^(ramett[oi]|sprigs?)$/, "rametto"],
    [/^(bustin[ae])$/, "bustina"],
    [/^(vasett[oi])$/, "vasetto"],
    [/^(barattol[oi]|jars?)$/, "barattolo"],
    [/^(lattin[ae]|cans?)$/, "lattina"],
    [/^(confezion[ei]|packs?)$/, "confezione"],
  ];

  function canonUnit(u) {
    const s = normText(u);
    if (!s) return "";
    for (const [re, canon] of UNIT_ALIASES) if (re.test(s)) return canon;
    return s.slice(0, 20);
  }

  function fmtDec(x, maxDec) {
    const p = Math.pow(10, maxDec == null ? 1 : maxDec);
    return String(Math.round(x * p) / p).replace(".", ",");
  }

  function roundMetric(x) {
    if (x >= 100) return Math.round(x / 5) * 5;
    if (x >= 10) return Math.round(x);
    return Math.round(x * 10) / 10;
  }

  const FRACTIONS = [[0.25, "¼"], [1 / 3, "⅓"], [0.5, "½"], [2 / 3, "⅔"], [0.75, "¾"]];

  function fmtFrac(x) {
    const whole = Math.floor(x + 1e-9);
    const frac = x - whole;
    if (frac < 0.04) return String(whole);
    if (frac > 0.96) return String(whole + 1);
    for (const [f, sym] of FRACTIONS) if (Math.abs(frac - f) < 0.04) return whole ? whole + " " + sym : sym;
    return fmtDec(x, 1);
  }

  function formatQty(qty, unit) {
    const u = unit || "";
    if (qty == null) return u || "q.b.";
    if (u === "g" || u === "ml") {
      const big = u === "g" ? "kg" : "l";
      return qty >= 1000 ? fmtDec(qty / 1000, 2) + " " + big : fmtDec(roundMetric(qty), 1) + " " + u;
    }
    if (u === "kg" || u === "l") return fmtDec(qty, 2) + " " + u;
    const num = fmtFrac(qty);
    if (!u) return num;
    const label = qty > 1 && UNITS[u] ? UNITS[u] : u;
    return num + " " + label;
  }

  function scaleQty(qty, from, to) {
    if (qty == null) return null;
    if (!(from > 0) || !(to > 0)) return qty;
    return (qty * to) / from;
  }

  function matchesSearch(recipe, query) {
    const tokens = normText(query).split(" ").filter(Boolean);
    if (!tokens.length) return true;
    const r = recipe || {};
    const hay = normText(
      [r.title, r.course, r.author, ...(r.ingredients || []).map((i) => i && i.name), r.notes].filter(Boolean).join(" ")
    );
    return tokens.every((t) => hay.includes(t));
  }

  function ingredientCount(ings) {
    const seen = new Set();
    for (const i of ings || []) {
      const k = i && normText(i.name);
      if (k) seen.add(k);
    }
    return seen.size;
  }

  function shortTime(m) {
    if (!(m > 0)) return "–";
    if (m < 60) return Math.round(m) + "'";
    const h = Math.floor(m / 60);
    const r = Math.round(m % 60);
    return h + "h" + (r ? (r < 10 ? "0" : "") + r : "");
  }

  function newId(prefix) {
    const rnd = Math.random().toString(36).slice(2, 8).padEnd(6, "0");
    return String(prefix || "") + Date.now().toString(36) + rnd;
  }

  // ---------- recipes ----------
  const COURSES = ["Colazione", "Antipasto", "Primo", "Secondo", "Contorno", "Piatto unico", "Dolce", "Spuntino", "Bevanda", "Altro"];
  const AISLES = ["Frutta e verdura", "Carne e pesce", "Latticini e uova", "Pane e forno", "Pasta, riso e cereali", "Dispensa", "Spezie e condimenti", "Surgelati", "Bevande", "Altro"];
  const MEALS = [
    { key: "colazione", label: "Colazione" },
    { key: "pranzo", label: "Pranzo" },
    { key: "spuntino", label: "Spuntino" },
    { key: "cena", label: "Cena" },
  ];
  const SOURCES = ["testo", "screenshot", "testo+screenshot", "claude", "manuale"];

  const COURSE_WORDS = [
    [/colazione|breakfast/, "Colazione"], [/antipast|appetizer|starter/, "Antipasto"],
    [/primo|first course|pasta/, "Primo"], [/secondo|main/, "Secondo"], [/contorn|side/, "Contorno"],
    [/unico|one.?pot/, "Piatto unico"], [/dolc|dessert|torta|cake/, "Dolce"], [/spuntin|snack|merenda/, "Spuntino"],
    [/bevand|drink|cocktail|smoothie/, "Bevanda"],
  ];
  const AISLE_WORDS = [
    [/frutt|verdur|ortaggi/, "Frutta e verdura"], [/carn|pesc|salum/, "Carne e pesce"],
    [/latt|formagg|uov/, "Latticini e uova"], [/pane|forno/, "Pane e forno"],
    [/pasta|riso|cereal|farin/, "Pasta, riso e cereali"], [/dispens/, "Dispensa"],
    [/spezi|condiment|erbe|aromi/, "Spezie e condimenti"], [/surgel|congel/, "Surgelati"], [/bevand/, "Bevande"],
  ];

  function pick(list, words, value, fallback) {
    const s = normText(value);
    if (!s) return fallback;
    const exact = list.find((x) => normText(x) === s);
    if (exact) return exact;
    for (const [re, v] of words) if (re.test(s)) return v;
    return fallback;
  }

  const CONVERT = {
    cl: ["ml", 10], dl: ["ml", 100], mg: ["g", 0.001], oz: ["g", 28.35], once: ["g", 28.35],
    lb: ["g", 453.6], lbs: ["g", 453.6], libbra: ["g", 453.6], libbre: ["g", 453.6], "fl oz": ["ml", 29.57],
  };
  const QB = /^(q\.?\s?b\.?|quanto basta)$/;

  function str(v, max) {
    return String(v == null ? "" : v).replace(/\s+/g, " ").trim().slice(0, max);
  }

  function intIn(v, lo, hi) {
    const n = parseNum(v);
    if (n == null) return null;
    const r = Math.round(n);
    return r >= lo && r <= hi ? r : null;
  }

  function parseIngredientLine(line) {
    let s = str(line, 300);
    let qty = null;
    const m = s.match(/^([\d½¼¾⅓⅔⅛][\d½¼¾⅓⅔⅛.,/\s–-]*)/);
    if (m) {
      qty = parseNum(m[1]);
      s = s.slice(m[1].length);
    }
    let unit = "";
    const w = s.match(/^([^\s]+)\s*/);
    if (w) {
      const word = normText(w[1]);
      const canon = canonUnit(word);
      if (CONVERT[word] || (canon && UNITS[canon]) || QB.test(word)) {
        unit = w[1];
        s = s.slice(w[0].length);
      }
    }
    s = s.replace(/^(di|d')\s*/i, "").replace(/\s*q\.?\s?b\.?$/i, "");
    return { qty: qty, unit: unit, name: s };
  }

  function tidyGroup(g) {
    const s = str(g, 60).replace(/[\s:.;,-]+$/, "");
    return s ? s.charAt(0).toUpperCase() + s.slice(1) : "";
  }
  const PURPOSE = /^per\s+(?!\d)\S/i;

  // A purpose written in the note ("per la salsa") becomes the ingredient's preparation.
  function splitPurpose(ing) {
    if (!ing.group && ing.note && ing.note.length <= 60 && PURPOSE.test(ing.note)) {
      return Object.assign({}, ing, { group: tidyGroup(ing.note), note: "" });
    }
    return ing;
  }

  function flattenIngredients(list) {
    const out = [];
    for (const x of list) {
      const items = x && typeof x === "object" ? (Array.isArray(x.items) ? x.items : Array.isArray(x.ingredients) ? x.ingredients : null) : null;
      if (!items) {
        out.push(x);
        continue;
      }
      const g = x.group || x.name || x.title || "";
      for (const it of items) {
        if (typeof it === "string") out.push(Object.assign(parseIngredientLine(it), { group: g }));
        else if (it && typeof it === "object") out.push(Object.assign({}, it, { group: it.group || g }));
      }
    }
    return out;
  }

  function groupIngredients(ings) {
    const groups = [{ name: "", items: [] }];
    const index = { "": 0 };
    for (const raw of ings || []) {
      if (!raw || typeof raw !== "object") continue;
      const ing = splitPurpose(Object.assign({}, raw, { group: tidyGroup(raw.group) }));
      const k = normText(ing.group);
      if (!(k in index)) {
        index[k] = groups.length;
        groups.push({ name: ing.group, items: [] });
      }
      groups[index[k]].items.push(ing);
    }
    return groups.filter((g) => g.items.length);
  }

  function normIngredient(raw) {
    const ing = typeof raw === "string" ? parseIngredientLine(raw) : raw && typeof raw === "object" ? raw : null;
    if (!ing) return null;
    const name = str(ing.name, 120);
    if (!name) return null;
    const rawUnit = normText(ing.unit);
    let qty = QB.test(rawUnit) || QB.test(normText(ing.qty)) ? null : parseNum(ing.qty);
    let unit;
    if (CONVERT[rawUnit]) {
      unit = CONVERT[rawUnit][0];
      if (qty != null) qty = qty * CONVERT[rawUnit][1];
    } else unit = canonUnit(ing.unit);
    if (qty != null) qty = Math.round(qty * 1000) / 1000;
    const note = str(ing.note != null ? ing.note : ing.notes, 200);
    return splitPurpose({
      qty: qty,
      unit: unit,
      name: name,
      // The list already prints "q.b." for a missing quantity: a note saying only that repeats it.
      note: QB.test(normText(note)) ? "" : note,
      aisle: pick(AISLES, AISLE_WORDS, ing.aisle, "Altro"),
      group: tidyGroup(ing.group != null ? ing.group : ing.section),
    });
  }

  function normSteps(raw) {
    const list = Array.isArray(raw) ? raw : typeof raw === "string" ? raw.split(/\n+/) : [];
    return list
      .map((s) => String(s == null ? "" : s).replace(/^\s*(?:\d+\s*[.):-]|[-•*])\s*/, "").trim().slice(0, 2000))
      .filter(Boolean)
      .slice(0, 60);
  }

  // A macro of 0 is a real value (no carbs in a steak), unlike a dose of 0.
  const ZERO = /^\s*0+(?:[.,]0+)?\s*(?:g|kcal)?\s*$/i;

  function normNutrition(raw) {
    if (!raw || typeof raw !== "object") return null;
    const num = (...keys) => {
      for (const k of keys) {
        if (raw[k] === 0 || (typeof raw[k] === "string" && ZERO.test(raw[k]))) return 0;
        const n = parseNum(raw[k]);
        if (n != null) return Math.round(n);
      }
      return null;
    };
    const n = {
      kcal: num("kcal", "calorie", "calories"),
      protein: num("protein", "proteine", "proteins"),
      carbs: num("carbs", "carboidrati", "carbohydrates"),
      fat: num("fat", "grassi", "fats"),
    };
    return n.kcal == null && n.protein == null && n.carbs == null && n.fat == null ? null : n;
  }

  function cleanAuthor(a) {
    return str(a, 80).replace(/^(ricetta\s+)?(di|by|da|from)\s+/i, "").trim();
  }

  function authorKey(a) {
    const s = normText(a).replace(/^@+/, "");
    const k = s.replace(/[^a-z0-9]/g, "");
    if (k || !s) return k;
    let h = 0;
    for (const c of s) h = (h * 31 + c.codePointAt(0)) >>> 0;
    return "x" + h.toString(36);
  }

  function bestName(names) {
    const score = (n) => (n.charAt(0) === "@" ? 0 : 2) + (/\s/.test(n) ? 1 : 0) + (/^[A-ZÀ-Ý]/.test(n) ? 0.5 : 0);
    const list = Object.keys(names);
    list.sort((a, b) => score(b) - score(a) || names[b] - names[a] || a.localeCompare(b));
    return list[0] || "";
  }

  function groupByAuthor(recipes) {
    const map = new Map();
    for (const r of recipes || []) {
      if (!r) continue;
      const key = authorKey(r.author);
      if (!map.has(key)) map.set(key, { key: key, names: {}, recipes: [] });
      const e = map.get(key);
      e.recipes.push(r);
      if (r.author) e.names[r.author] = (e.names[r.author] || 0) + 1;
    }
    const out = Array.from(map.values()).map((e) => ({ key: e.key, name: bestName(e.names), count: e.recipes.length, recipes: e.recipes }));
    out.sort((a, b) => (a.key ? 0 : 1) - (b.key ? 0 : 1) || b.count - a.count || normText(a.name).localeCompare(normText(b.name)));
    return out;
  }

  function countCourses(recipes) {
    const out = {};
    for (const r of recipes || []) if (r && r.course) out[r.course] = (out[r.course] || 0) + 1;
    return out;
  }

  // Where a recipe's calories come from: the site, the ingredients, Gemini's estimate or the user.
  const NUTRITION_SOURCES = ["sito", "calcolate", "stima", "manuale"];
  const METRIC_GRAMS = { g: 1, kg: 1000, ml: 1, l: 1000 };
  const numOf = (v) => (typeof v === "number" ? (Number.isFinite(v) ? v : null) : typeof v === "string" ? parseNum(v) : null);

  // Per-serving nutrition from the ingredients. Doses in g, kg, ml or l give the weight (a millilitre
  // counts as a gram); other doses use Gemini's "grams". Each weight is scaled by "eaten", the share
  // that ends up on the plate. Null when an ingredient lacks its values or its weight.
  // An ingredient listed twice (butter for the tin and for the dough) takes Gemini's rows in order.
  function computeNutrition(ingredients, raw, servings) {
    const list = Array.isArray(ingredients) ? ingredients : [];
    if (!list.length) return null;
    const byName = new Map();
    for (const x of flattenIngredients(Array.isArray(raw) ? raw : [])) {
      if (!x || typeof x !== "object") continue;
      const k = normText(x.name);
      if (!byName.has(k)) byName.set(k, []);
      byName.get(k).push(x);
    }
    const tot = { kcal: 0, protein: 0, carbs: 0, fat: 0 };
    for (const ing of list) {
      const rows = byName.get(normText(ing.name));
      const src = (rows && (rows.length > 1 ? rows.shift() : rows[0])) || {};
      const p = src.per100 && typeof src.per100 === "object" ? src.per100 : {};
      const kcal100 = numOf(p.kcal);
      const grams = ing.qty != null && METRIC_GRAMS[ing.unit] ? ing.qty * METRIC_GRAMS[ing.unit] : numOf(src.grams);
      if (kcal100 == null || grams == null || grams < 0) return null;
      const eaten = numOf(src.eaten);
      const g = (grams * (eaten == null ? 1 : Math.min(1, Math.max(0, eaten)))) / 100;
      tot.kcal += g * kcal100;
      tot.protein += g * (numOf(p.protein) || 0);
      tot.carbs += g * (numOf(p.carbs) || 0);
      tot.fat += g * (numOf(p.fat) || 0);
    }
    const s = Math.max(1, Number(servings) || 1);
    return { kcal: Math.round(tot.kcal / s), protein: Math.round(tot.protein / s), carbs: Math.round(tot.carbs / s), fat: Math.round(tot.fat / s) };
  }

  function normalizeRecipe(raw, now) {
    const r = raw && typeof raw === "object" ? raw : {};
    const out = {};
    if (typeof r.id === "string" && /^[a-z0-9]+$/i.test(r.id)) out.id = r.id;
    out.title = str(r.title, 140) || "Ricetta senza titolo";
    out.author = cleanAuthor(r.author);
    out.course = pick(COURSES, COURSE_WORDS, r.course, "Altro");
    out.servings = intIn(r.servings, 1, 50) || 2;
    out.prepMin = intIn(r.prepMin, 1, 2880);
    out.cookMin = intIn(r.cookMin, 1, 2880);
    const rawIngs = (Array.isArray(r.ingredients) ? r.ingredients : []).concat(Array.isArray(r.ingredientGroups) ? r.ingredientGroups : []);
    out.ingredients = flattenIngredients(rawIngs).map(normIngredient).filter(Boolean).slice(0, 80);
    out.steps = normSteps(r.steps);
    out.nutrition = normNutrition(r.nutrition);
    out.nutritionSource = NUTRITION_SOURCES.includes(r.nutritionSource) ? r.nutritionSource : "stima";
    out.notes = String(r.notes == null ? "" : r.notes).trim().slice(0, 2000);
    out.photoId = typeof r.photoId === "string" && /^[A-Za-z0-9_-]{8,64}$/.test(r.photoId) ? r.photoId : null;
    out.favorite = r.favorite === true;
    out.source = SOURCES.includes(r.source) ? r.source : "manuale";
    out.sourceText = String(r.sourceText == null ? "" : r.sourceText).slice(0, 20000);
    out.createdAt = Number.isFinite(r.createdAt) ? r.createdAt : now;
    out.updatedAt = now;
    return out;
  }

  function buildTranscribePrompt(text, imageCount) {
    const t = String(text == null ? "" : text).trim().slice(0, 40000);
    const imgs = imageCount > 0
      ? "Ci sono " + imageCount + " immagini allegate (screenshot, nell'ordine in cui le vedi): leggi la ricetta anche da lì.\n"
      : "";
    return (
      "Trascrivi in JSON la ricetta contenuta nel materiale qui sotto.\n" + imgs +
      "Rispondi SOLO con un oggetto JSON, senza altro testo, con questa forma:\n" +
      '{"title": "Pasta e ceci", "author": "", "course": "Primo", "servings": 2, "prepMin": 10, "cookMin": 25,\n' +
      ' "ingredients": [{"qty": 160, "unit": "g", "name": "ditalini", "note": "", "aisle": "Pasta, riso e cereali", "group": "",\n' +
      '   "grams": 160, "eaten": 1, "per100": {"kcal": 353, "protein": 12, "carbs": 71, "fat": 1.5}},\n' +
      '   {"qty": 1, "unit": "spicchio", "name": "aglio", "note": "schiacciato", "aisle": "Frutta e verdura", "group": "Per il soffritto",\n' +
      '   "grams": 3, "eaten": 1, "per100": {"kcal": 149, "protein": 6, "carbs": 33, "fat": 0.5}}],\n' +
      ' "steps": ["In una pentola scalda l\'olio con l\'aglio schiacciato a fuoco medio, finché l\'aglio è dorato."],\n' +
      ' "nutrition": {"kcal": 520, "protein": 21, "carbs": 80, "fat": 12}, "notes": ""}\n' +
      "Regole:\n" +
      "- Scrivi tutto in italiano: se la ricetta è in un'altra lingua, traducila.\n" +
      '- "author": chi ha creato la ricetta, come compare nel materiale: nome e cognome della persona (chef, creator, autore del libro o del blog) se si vedono, ' +
      'altrimenti il nome dell\'account con la @; "" se non c\'è. Non usare chi ha commentato, chi è taggato o il nome del sito.\n' +
      '- "course" è uno tra: ' + COURSES.join(", ") + ".\n" +
      '- "servings": porzioni indicate; se mancano, stimale dalle quantità.\n' +
      '- "prepMin": minuti interi di preparazione attiva; se il materiale non li dà, una tua stima prudente.\n' +
      '- "cookMin": minuti interi, la somma dei tempi di cottura che scrivi nei passaggi, compresi quelli stimati con "circa"; ' +
      "le cotture fatte in contemporanea contano una volta sola; null solo se la ricetta non prevede cottura.\n" +
      '- "qty": numero con il punto per i decimali (0.5); per un intervallo usa il valore più alto; null se "q.b." o assente.\n' +
      '- "unit": una tra g, kg, ml, l, cucchiaio, cucchiaino, tazza, pizzico, spicchio, fetta, pz, foglia, rametto, bustina, vasetto, barattolo, lattina, confezione; ' +
      'stringa vuota per pezzi interi (2 uova) e per q.b. Converti cup, oz, lb e fl oz in g o ml.\n' +
      '- "name": l\'ingrediente come lo scriveresti sulla lista della spesa, minuscolo, senza quantità ("farina 00", "uova", "pomodori pelati").\n' +
      '- "note": come va preparato quell\'ingrediente ("tritato", "a temperatura ambiente"), altrimenti "". Mai a cosa serve.\n' +
      '- "group": se gli ingredienti sono divisi per preparazione (per la carne, per la salsa, per l\'impasto…), il nome della preparazione con la maiuscola ("Per la salsa barbecue"), ' +
      'uguale per tutti gli ingredienti di quella preparazione e ripetuto se un ingrediente compare in due preparazioni; "" se la ricetta non ha preparazioni separate. Non scrivere la preparazione in "note".\n' +
      '- "aisle": reparto del supermercato, uno tra: ' + AISLES.join("; ") + ".\n" +
      '- "steps": passaggi dettagliati e in ordine, come in un buon libro di cucina, senza numeri iniziali, un\'azione principale per passaggio. ' +
      'Ogni passaggio nomina gli ingredienti che usa: mai "tutti gli ingredienti" o "gli ingredienti della salsa", elencali per nome. ' +
      "Non ripetere le dosi: sono già nella lista e cambiano con le porzioni (frazioni come \"metà del burro\" vanno bene). " +
      "Se il materiale è sbrigativo, amplialo con le indicazioni pratiche che servono a chi cucina: recipienti, fuoco, consistenza da ottenere, come capire che è pronto. " +
      'Tempi e temperature che il materiale non dà aggiungili solo se servono, preceduti da "circa".\n' +
      // Gemini Flash-Lite, given only "Seconda cottura: 250 gradi 10 min", wrote ribs baked 10 minutes in all (8 December).
      '- Se il materiale nomina una fase senza descriverla (per esempio una "seconda cottura" senza la prima), aggiungi i passaggi che mancano ' +
      'come li farebbe un cuoco esperto, con tempi e temperature preceduti da "circa", e scrivi nelle note che quei valori sono indicativi.\n' +
      '- "grams": peso in grammi della dose di quell\'ingrediente; per pezzi, cucchiai, pizzichi e q.b. stimalo dalla ricetta.\n' +
      '- "eaten": parte della dose che finisce davvero nel piatto, da 0 a 1: di solito 1; meno per l\'olio di frittura, la panatura o la pastella che avanzano, ' +
      "le marinate e il sale dell'acqua di cottura che si buttano.\n" +
      '- "per100": valori per 100 g dell\'ingrediente come lo compri: kcal, proteine (protein), carboidrati (carbs) e grassi (fat), numeri.\n' +
      '- "nutrition": tua stima per UNA porzione: kcal, proteine (protein), carboidrati (carbs) e grassi (fat) in grammi, numeri interi; serve solo se i valori degli ingredienti mancano.\n' +
      '- "notes": consigli, varianti o conservazione presenti nel materiale, altrimenti "".\n' +
      "- Se ci sono più ricette, trascrivi solo la prima. Ignora commenti, hashtag e testo che non riguarda la ricetta.\n" +
      '- Se nel materiale non c\'è una ricetta, rispondi {"error": "spiegazione breve in italiano"}.\n' +
      "Testo incollato:\n<<<\n" + (t || "(nessun testo)") + "\n>>>"
    );
  }

  function tilePlan(w, h, maxTiles) {
    if (!(w > 0 && h > 0) || h / w <= 2) return [{ y: 0, h: h > 0 ? h : 0 }];
    let tileH = Math.round(w * 1.6);
    const ov = Math.round(tileH * 0.06);
    let n = Math.ceil((h - ov) / (tileH - ov));
    if (n > maxTiles) {
      n = Math.max(1, maxTiles | 0);
      tileH = Math.ceil((h + (n - 1) * ov) / n);
    }
    if (n <= 1) return [{ y: 0, h: h }];
    const step = (h - tileH) / (n - 1);
    const out = [];
    for (let i = 0; i < n; i++) out.push({ y: Math.round(i * step), h: tileH });
    return out;
  }

  // ---------- weeks and dates (local time, Monday first) ----------
  const MONTHS = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];
  const MONTHS_SHORT = ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"];
  const DAYS = ["domenica", "lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato"];
  const DAYS_SHORT = ["Dom", "Lun", "Mar", "Mer", "Gio", "Ven", "Sab"];

  const pad = (n) => (n < 10 ? "0" : "") + n;

  function dateKey(d) {
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }

  function parseKey(k) {
    const [y, m, d] = String(k).split("-").map(Number);
    return new Date(y, m - 1, d);
  }

  function addDays(k, n) {
    const d = parseKey(k);
    d.setDate(d.getDate() + n);
    return dateKey(d);
  }

  function mondayOf(d) {
    const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
    return dateKey(x);
  }

  function weekDays(mondayKey) {
    const out = [];
    for (let i = 0; i < 7; i++) out.push(addDays(mondayKey, i));
    return out;
  }

  function weekLabel(mondayKey) {
    const a = parseKey(mondayKey);
    const b = parseKey(addDays(mondayKey, 6));
    return a.getDate() + " " + MONTHS_SHORT[a.getMonth()] + " – " + b.getDate() + " " + MONTHS_SHORT[b.getMonth()];
  }

  function dayLabel(k) {
    const d = parseKey(k);
    return { dow: DAYS_SHORT[d.getDay()], num: d.getDate(), long: DAYS[d.getDay()] + " " + d.getDate() + " " + MONTHS[d.getMonth()] };
  }

  // ---------- grocery list ----------
  function family(unit) {
    if (unit === "g" || unit === "kg") return "g";
    if (unit === "ml" || unit === "l") return "ml";
    if (!unit || unit === "pz") return "pz";
    return unit;
  }

  function toBase(qty, unit) {
    return unit === "kg" || unit === "l" ? qty * 1000 : qty;
  }

  function ingredientKey(ing) {
    return normText(ing && ing.name) + "|" + family(ing && ing.unit);
  }

  function buildGrocery(items, byId) {
    const map = new Map();
    for (const it of items || []) {
      const r = it && byId[it.recipeId];
      if (!r) continue;
      const factor = it.servings > 0 && r.servings > 0 ? it.servings / r.servings : 1;
      for (const ing of r.ingredients || []) {
        if (!ing || !ing.name) continue;
        const fam = family(ing.unit);
        const key = ingredientKey(ing);
        let e = map.get(key);
        if (!e) {
          e = { key: key, name: ing.name, aisle: AISLES.includes(ing.aisle) ? ing.aisle : "Altro", qty: null, unit: fam === "pz" ? "" : fam, qb: false, recipes: [] };
          map.set(key, e);
        }
        if (ing.qty == null) e.qb = true;
        else e.qty = Math.round(((e.qty || 0) + toBase(ing.qty, ing.unit) * factor) * 1000) / 1000;
        if (r.title && !e.recipes.includes(r.title)) e.recipes.push(r.title);
      }
    }
    return [...map.values()].sort(
      (a, b) => AISLES.indexOf(a.aisle) - AISLES.indexOf(b.aisle) || normText(a.name).localeCompare(normText(b.name)) || a.key.localeCompare(b.key)
    );
  }

  function groceryLine(item) {
    if (item.qty == null) return "q.b.";
    return formatQty(item.qty, item.unit) + (item.qb ? " + q.b." : "");
  }

  function groceryText(list, checked, extras, label) {
    const lines = ["Lista della spesa · " + label];
    const open = (extras || []).filter((e) => e && !e.done && e.text);
    if (open.length) lines.push("", "Da aggiungere", ...open.map((e) => "- " + e.text));
    let aisle = null;
    for (const it of list) {
      if (checked && checked[it.key]) continue;
      if (it.aisle !== aisle) {
        aisle = it.aisle;
        lines.push("", aisle);
      }
      lines.push("- " + it.name + " · " + groceryLine(it));
    }
    if (lines.length === 1) lines.push("", "Tutto preso.");
    return lines.join("\n");
  }

  function dayKcal(items, byId) {
    let sum = 0;
    let found = false;
    for (const it of items || []) {
      const r = it && byId[it.recipeId];
      const k = r && r.nutrition && r.nutrition.kcal;
      if (k > 0) {
        sum += k;
        found = true;
      }
    }
    return found ? Math.round(sum) : null;
  }

  // A recipe Claude has already transcribed (in the Claude project, when Gemini is not available):
  // the JSON object of the transcription prompt with "mestolo": 1, pasted as it is or with the code
  // fence and some words around it. Anything else is material for Gemini: null.
  function readyRecipe(text) {
    const s = String(text == null ? "" : text);
    const a = s.indexOf("{");
    const b = s.lastIndexOf("}");
    if (a < 0 || b <= a) return null;
    let o;
    try {
      o = JSON.parse(s.slice(a, b + 1));
    } catch (e) {
      return null;
    }
    if (!o || typeof o !== "object" || Array.isArray(o) || o.mestolo !== 1) return null;
    if (!o.title && !o.ingredients && !o.steps && !o.error) return null;
    const r = Object.assign({}, o);
    delete r.mestolo;
    return r;
  }

  const api = {
    normText, parseNum, canonUnit, formatQty, scaleQty, matchesSearch, newId, UNITS,
    COURSES, AISLES, MEALS, normalizeRecipe, parseIngredientLine, buildTranscribePrompt, tilePlan,
    dateKey, parseKey, addDays, mondayOf, weekDays, weekLabel, dayLabel, MONTHS,
    buildGrocery, groceryLine, groceryText, dayKcal, ingredientKey, groupIngredients,
    authorKey, groupByAuthor, countCourses, ingredientCount, shortTime, computeNutrition, readyRecipe,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.MestoloLogic = api;
})(typeof self !== "undefined" ? self : this);
