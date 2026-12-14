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
  const SOURCES = ["testo", "screenshot", "testo+screenshot", "claude", "gemini", "manuale"];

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

  // ---------- cooking mode: the ingredients each step uses ----------
  // Steps never repeat doses (they change with the servings), so the cooking mode finds in each step the
  // ingredients it names and shows them with the dose from the list, once, at their first mention.
  const COOK_CONTAINERS = new Set("costa coste spicchio spicchi foglia foglie rametto rametti ciuffo ciuffi fetta fette cubetto cubetti gambo gambi mazzetto bustina bustine pizzico filetto filetti".split(" "));
  const COOK_LINKS = new Set("di del dello della dei degli delle d dell l il lo la i gli le".split(" "));
  const COOK_PART_BEFORE = new Set("po poco poca pochi poche filo velo parte meta resto goccio pizzico spolverata terzo terzi quarto quarti mezzo mezza restante restanti rimanente rimanenti noce mestolo mestoli manciata cucchiaio cucchiai cucchiaino cucchiaini qualche".split(" "));
  const COOK_PART_AFTER = new Set("rimasto rimasta rimasti rimaste restante restanti rimanente rimanenti".split(" "));
  // The words of a text, each as written and in the form used to compare ("Metà" → "meta").
  function cookTokens(s) {
    const out = [];
    for (const m of String(s == null ? "" : s).matchAll(/[\p{L}\p{N}]+/gu)) {
      const norm = normText(m[0]).replace(/[^a-z0-9]+/g, "");
      if (norm) out.push({ raw: m[0], norm });
    }
    return out;
  }
  const cookWords = (s) => cookTokens(s).map((t) => t.norm);
  // A part named in front of an ingredient, as the step writes it ("un terzo", "due terzi", "un po'",
  // "una noce", "metà"), with the fraction of the whole when there is one. Leftovers ("la farina rimanente",
  // "il restante zucchero") all read "il resto". "Il terzo uovo" is an ordinal, not a part.
  const COOK_LEFTOVER = new Set("resto restante restanti rimanente rimanenti rimasto rimasta rimasti rimaste".split(" "));
  const COOK_NUMBERS = { un: 1, una: 1, uno: 1, due: 2, tre: 3, quattro: 4, cinque: 5, sei: 6, sette: 7, otto: 8, nove: 9, dieci: 10 };
  const COOK_FRACTIONS = { terzo: 1 / 3, terzi: 1 / 3, quarto: 1 / 4, quarti: 1 / 4 };
  function partPhrase(toks, j) {
    const w = toks[j].norm;
    if (COOK_LEFTOVER.has(w)) return { words: "il resto", frac: null };
    const prev = j > 0 ? toks[j - 1].norm : "";
    const count = COOK_NUMBERS[prev] || (/^\d+$/.test(prev) ? Number(prev) : 0);
    if (w in COOK_FRACTIONS && !count) return null;
    const raw = toks.slice(count ? j - 1 : j, j + 1).map((t) => t.raw).join(" ") + (w === "po" ? "'" : "");
    const frac = w === "meta" ? 1 / 2 : w in COOK_FRACTIONS ? COOK_FRACTIONS[w] * count : null;
    return { words: raw.charAt(0).toLowerCase() + raw.slice(1), frac: frac && frac <= 1 ? frac : null };
  }
  const cookStem = (w) => (w.length > 3 && /[aeio]$/.test(w) ? w.slice(0, -1) : w);
  const lowerFirst = (s) => s.charAt(0).toLowerCase() + s.slice(1);
  // Joins the doses of an ingredient whose preparation stays uncertain; the screen shows one per line.
  const DOSE_SEP = " · ";

  function stepIngredients(recipe, servings) {
    const rows = groupIngredients((recipe && recipe.ingredients) || []).flatMap((g) => g.items);
    const steps = ((recipe && recipe.steps) || []).map((s) => (typeof s === "string" ? s : ""));
    // One entry per distinct name: its stems, the rows that carry it and, for a name of several words,
    // the main word that can find it alone.
    const names = new Map();
    rows.forEach((r, i) => {
      const words = cookWords(r.name);
      if (!words.length) return;
      const stems = words.map(cookStem);
      const key = stems.join(" ");
      if (!names.has(key)) names.set(key, { key, stems, words, rows: [] });
      names.get(key).rows.push(i);
    });
    for (const n of names.values()) {
      let head = null;
      if (n.words.length > 1) {
        let at = 0;
        if (COOK_CONTAINERS.has(n.words[0])) {
          const di = n.words.findIndex((w, k) => k > 0 && (w === "di" || w === "d"));
          at = di > 0 ? di + 1 : -1;
        }
        const w = at >= 0 ? n.words[at] : null;
        if (w && w.length >= 4) {
          const s = cookStem(w);
          const shared = [...names.values()].some((o) => o.key !== n.key && o.stems.includes(s));
          if (!shared) head = s;
        }
      }
      n.head = head;
      n.groups = new Set(n.rows.map((i) => rows[i].group || ""));
    }
    const dose = (r) => formatQty(scaleQty(r.qty, recipe.servings, servings), r.unit);
    // First pass: what each step names, the rows each mention points to, and whether it uses only a part.
    let lastGroup = null;
    const perStep = steps.map((text) => {
      const toks = cookTokens(text);
      const tokens = toks.map((t) => t.norm);
      const stems = tokens.map(cookStem);
      const found = [];
      for (const n of names.values()) {
        const len = n.stems.length;
        for (let i = 0; i + len <= stems.length; i++) {
          if (n.stems.every((s, k) => stems[i + k] === s)) found.push({ n, start: i, end: i + len - 1, len, full: true });
        }
        if (n.head) stems.forEach((s, i) => s === n.head && found.push({ n, start: i, end: i, len: 1, full: false }));
      }
      // Longest match first; at equal length the whole name beats the main word; no overlaps.
      found.sort((a, b) => b.len - a.len || Number(b.full) - Number(a.full) || a.start - b.start);
      const taken = [];
      for (const m of found) if (!taken.some((t) => m.start <= t.end && t.start <= m.end)) taken.push(m);
      taken.sort((a, b) => a.start - b.start);
      const single = new Set(taken.filter((m) => m.n.groups.size === 1).map((m) => [...m.n.groups][0]));
      const stepGroup = single.size === 1 ? [...single][0] : null;
      const mentions = taken.map((m) => {
        let j = m.start - 1;
        for (let skip = 0; j >= 0 && skip < 2 && COOK_LINKS.has(tokens[j]); skip++) j--;
        let part = null;
        if (j >= 0 && COOK_PART_BEFORE.has(tokens[j])) part = partPhrase(toks, j);
        else if (COOK_PART_AFTER.has(tokens[m.end + 1])) part = { words: "il resto", frac: null };
        let pick = m.n.rows;
        if (m.n.groups.size > 1) {
          const g = stepGroup !== null && m.n.groups.has(stepGroup) ? stepGroup : lastGroup !== null && m.n.groups.has(lastGroup) ? lastGroup : null;
          if (g !== null) pick = pick.filter((i) => (rows[i].group || "") === g);
        }
        return { pick, part };
      });
      if (stepGroup !== null) lastGroup = stepGroup;
      return mentions;
    });
    // A row used only in part shows the words of the step with its total ("un terzo (tot 600 ml)"). When only
    // a later step tells ("il parmigiano rimasto"), its first mention shows "una parte (tot 150 g)".
    const inPart = new Set();
    for (const ms of perStep) for (const m of ms) if (m.part) m.pick.forEach((i) => inPart.add(i));
    const label = (i, part) => (part ? part.words : inPart.has(i) ? "una parte" : "");
    // A fraction of the whole is calculated for the servings ("un terzo: 200 ml"); litres and kilos are
    // worked out in millilitres and grams so that a third of 1 l reads "335 ml".
    const fracDose = (r, f) => {
      let q = scaleQty(r.qty, recipe.servings, servings) * f;
      let u = r.unit;
      if (u === "kg" || u === "l") {
        q *= 1000;
        u = u === "kg" ? "g" : "ml";
      }
      return formatQty(q, u);
    };
    const shownDose = (i, part) => {
      const d = dose(rows[i]);
      const words = label(i, part);
      if (!words) return d;
      if (d === "q.b.") return part ? part.words : d;
      if (part && part.frac) return words + ": " + fracDose(rows[i], part.frac);
      return words + " (tot " + d + ")";
    };
    // Second pass: each row once, at its first mention.
    const shown = new Set();
    return perStep.map((ms) => {
      const out = [];
      for (const m of ms) {
        const fresh = m.pick.filter((i) => !shown.has(i));
        if (!fresh.length) continue;
        fresh.forEach((i) => shown.add(i));
        const first = rows[fresh[0]];
        const same = fresh.every((i) => rows[i].qty === first.qty && (rows[i].unit || "") === (first.unit || "") && label(i, m.part) === label(fresh[0], m.part));
        const d = same ? shownDose(fresh[0], m.part) : fresh.map((i) => shownDose(i, m.part) + (rows[i].group ? " " + lowerFirst(rows[i].group) : "")).join(DOSE_SEP);
        out.push({ name: first.name, note: first.note || "", dose: d });
      }
      return out;
    });
  }

  // Times and oven temperatures in a step, to highlight: "circa 10 minuti", "1 ora e mezza", "180 °C".
  // Vague times ("qualche minuto", "un paio di minuti") are left alone.
  const TIME_NUM = "(?:\\d+(?:[.,]\\d+)?(?:\\s*[-–]\\s*\\d+(?:[.,]\\d+)?)?|un['’]|mezz['’]|una|uno|un|due|tre|quattro|cinque|sei|sette|otto|nove|dieci|dodici|quindici|venti|trenta|quaranta|cinquanta)";
  const TIME_RE = new RegExp(
    "(?<![\\p{L}\\d])(?:(?:(?:circa|almeno|altri|ancora)\\s+)?" + TIME_NUM + "\\s*(?:secondi|secondo|minuti|minuto|min|ore|ora)(?![\\p{L}\\d])" +
      "(?:\\s+e\\s+(?:mezzo|mezza|\\d+\\s*minuti)(?![\\p{L}\\d]))?" +
      "|\\d+\\s*(?:°\\s*C(?![\\p{L}\\d])|°|gradi(?![\\p{L}\\d])))",
    "giu"
  );
  function markTimes(text) {
    const s = String(text == null ? "" : text);
    const out = [];
    let at = 0;
    for (const m of s.matchAll(TIME_RE)) {
      if (m.index > at) out.push({ text: s.slice(at, m.index), mark: false });
      out.push({ text: m[0], mark: true });
      at = m.index + m[0].length;
    }
    if (at < s.length) out.push({ text: s.slice(at), mark: false });
    return out;
  }

  // A cooking session saved on the phone is resumed for 6 hours.
  const COOK_TTL = 6 * 60 * 60 * 1000;
  function freshCook(saved, now) {
    return !!saved && typeof saved.at === "number" && now - saved.at <= COOK_TTL;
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

  const whole = (v) => (v == null ? null : Math.round(v));
  // Salt keeps one decimal: a serving often has less than a gram.
  const tenth = (v) => (v == null ? null : Math.round(v * 10) / 10);

  // The four values of every recipe, plus sugars, fibre and salt only when the recipe has them:
  // recipes saved before 11 December have none, and for them the value is unknown, not 0.
  function normNutrition(raw) {
    if (!raw || typeof raw !== "object") return null;
    const read = (...keys) => {
      for (const k of keys) {
        if (raw[k] === 0 || (typeof raw[k] === "string" && ZERO.test(raw[k]))) return 0;
        const n = parseNum(raw[k]);
        if (n != null) return n;
      }
      return null;
    };
    const n = {
      kcal: whole(read("kcal", "calorie", "calories")),
      protein: whole(read("protein", "proteine", "proteins")),
      carbs: whole(read("carbs", "carboidrati", "carbohydrates")),
      fat: whole(read("fat", "grassi", "fats")),
    };
    const more = { sugars: whole(read("sugars", "zuccheri")), fiber: whole(read("fiber", "fibre", "fibra")), salt: tenth(read("salt", "sale")) };
    for (const k of Object.keys(more)) if (more[k] != null) n[k] = more[k];
    return Object.keys(n).every((k) => n[k] == null) ? null : n;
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

  // Where a recipe's calories come from: the site, the ingredients, the transcription's estimate or the user.
  const NUTRITION_SOURCES = ["sito", "calcolate", "stima", "manuale"];
  const METRIC_GRAMS = { g: 1, kg: 1000, ml: 1, l: 1000 };
  const numOf = (v) => (typeof v === "number" ? (Number.isFinite(v) ? v : null) : typeof v === "string" ? parseNum(v) : null);
  // A value per 100 g as the transcription writes it; "0" as text is 0, which parseNum leaves out.
  const per100Of = (v) => (typeof v === "string" && ZERO.test(v) ? 0 : numOf(v));
  const MORE = ["sugars", "fiber", "salt"];

  // Per-serving nutrition from the ingredients. Doses in g, kg, ml or l give the weight (a millilitre
  // counts as a gram); other doses use the transcription's "grams". Each weight is scaled by "eaten", the share
  // that ends up on the plate. Null when an ingredient lacks its values or its weight.
  // An ingredient listed twice (butter for the tin and for the dough) takes the transcription's rows in order.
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
    const tot = { kcal: 0, protein: 0, carbs: 0, fat: 0, sugars: 0, fiber: 0, salt: 0 };
    // Sugars, fibre and salt count only if the transcription has them: one written in an
    // ingredient's values is enough, and an ingredient that leaves one out counts 0, like the macros.
    const seen = {};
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
      for (const k of MORE) {
        const v = per100Of(p[k]);
        if (v == null) continue;
        seen[k] = true;
        tot[k] += g * v;
      }
    }
    const s = Math.max(1, Number(servings) || 1);
    const out = { kcal: Math.round(tot.kcal / s), protein: Math.round(tot.protein / s), carbs: Math.round(tot.carbs / s), fat: Math.round(tot.fat / s) };
    if (seen.sugars) out.sugars = whole(tot.sugars / s);
    if (seen.fiber) out.fiber = whole(tot.fiber / s);
    if (seen.salt) out.salt = tenth(tot.salt / s);
    return out;
  }

  // A planned dish moved to another day and meal of the same week goes after the dishes already there.
  // The list given never changes; an unknown id, or the same day and meal, gives that same list back.
  function moveItem(items, id, day, meal) {
    const i = items.findIndex((x) => x && x.id === id);
    if (i < 0 || (items[i].day === day && items[i].meal === meal)) return items;
    return items.filter((_, j) => j !== i).concat([Object.assign({}, items[i], { day: day, meal: meal })]);
  }

  // Where a serving's calories come from: protein, carbs and fat at 4, 4 and 9 kcal per gram, as whole
  // percents that add up to 100 (the points left by rounding down go to the largest remainders).
  // Only the values the recipe has; null when they give no calories at all.
  const SPLIT = [["protein", 4], ["carbs", 4], ["fat", 9]];
  function calorieSplit(n) {
    if (!n || typeof n !== "object") return null;
    const parts = SPLIT.filter(([k]) => typeof n[k] === "number" && Number.isFinite(n[k]) && n[k] >= 0).map(([k, f]) => [k, n[k] * f]);
    const tot = parts.reduce((s, p) => s + p[1], 0);
    if (!(tot > 0)) return null;
    const exact = parts.map(([k, e]) => [k, (e / tot) * 100]);
    const out = exact.map(([k, x]) => [k, Math.floor(x)]);
    let left = 100 - out.reduce((s, p) => s + p[1], 0);
    const order = exact.map(([, x], i) => [x - Math.floor(x), i]).sort((a, b) => b[0] - a[0]);
    for (let j = 0; left > 0 && j < order.length; j++, left--) out[order[j][1]][1] += 1;
    return out;
  }

  // The day's values per person in the plan: a serving of each planned recipe, value by value.
  // A value that no recipe of the day has is left out; null when the day has no values at all.
  const DAY_VALUES = ["kcal", "protein", "carbs", "fat", "sugars", "fiber", "salt"];
  function dayNutrition(items, byId) {
    const tot = {};
    for (const it of items || []) {
      const r = it && byId[it.recipeId];
      const n = r && r.nutrition;
      if (!n || typeof n !== "object") continue;
      for (const k of DAY_VALUES) if (typeof n[k] === "number" && Number.isFinite(n[k])) tot[k] = (tot[k] || 0) + n[k];
    }
    const keys = DAY_VALUES.filter((k) => k in tot);
    if (!keys.length) return null;
    const out = {};
    for (const k of keys) out[k] = k === "salt" ? tenth(tot[k]) : whole(tot[k]);
    return out;
  }

  // ---------- rating and order ----------
  // The rating is a whole number of stars from 1 to 5; 0 means "not rated yet".
  function normRating(v) {
    return Number.isInteger(v) && v >= 1 && v <= 5 ? v : 0;
  }
  // How the recipe book can be ordered: date added (newest first), rating (best first, unrated last) or
  // name (A to Z, ignoring case and accents). Equal ratings and names fall back to the date added.
  const SORTS = ["recenti", "voto", "nome"];
  function sortRecipes(list, order) {
    const recent = (a, b) => (b.createdAt || 0) - (a.createdAt || 0) || (b.updatedAt || 0) - (a.updatedAt || 0);
    const by =
      order === "voto"
        ? (a, b) => normRating(b.rating) - normRating(a.rating) || recent(a, b)
        : order === "nome"
          ? (a, b) => String(a.title || "").localeCompare(String(b.title || ""), "it", { sensitivity: "base" }) || recent(a, b)
          : recent;
    return list.slice().sort(by);
  }

  // The page or post a recipe came from: only a web address, so the link can never run anything.
  function webLink(v) {
    const s = typeof v === "string" ? v.trim() : "";
    if (!s || s.length > 2000) return "";
    try {
      const u = new URL(s);
      return u.protocol === "https:" || u.protocol === "http:" ? s : "";
    } catch (e) {
      return "";
    }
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
    out.rating = normRating(r.rating);
    out.source = SOURCES.includes(r.source) ? r.source : "manuale";
    out.sourceText = String(r.sourceText == null ? "" : r.sourceText).slice(0, 20000);
    out.link = webLink(r.link);
    out.createdAt = Number.isFinite(r.createdAt) ? r.createdAt : now;
    out.updatedAt = now;
    return out;
  }

  // A long screenshot (a whole post, a page of a site) is cut into overlapping slices that Gemini reads
  // well; normal images stay whole. maxTiles is the budget for this image.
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

  // A recipe Claude has transcribed (tools/claude-rules.mjs says how): the JSON object with "mestolo": 1,
  // pasted as it is or with the code fence and some words around it. Anything else: null.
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
    COURSES, AISLES, MEALS, normalizeRecipe, parseIngredientLine, tilePlan, webLink,
    dateKey, parseKey, addDays, mondayOf, weekDays, weekLabel, dayLabel, MONTHS,
    buildGrocery, groceryLine, groceryText, dayKcal, ingredientKey, groupIngredients,
    authorKey, groupByAuthor, countCourses, ingredientCount, shortTime, computeNutrition, dayNutrition, calorieSplit, moveItem, readyRecipe, stepIngredients, DOSE_SEP, markTimes, freshCook, COOK_TTL, normRating, SORTS, sortRecipes,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.MestoloLogic = api;
})(typeof self !== "undefined" ? self : this);
