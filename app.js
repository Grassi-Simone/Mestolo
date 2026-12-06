// Pagina di prova della fase 0 di Mestolo su Android, versione 3.
// Resta da capire se il ponte su Cloudflare riesce a leggere le ricette dei siti
// (GialloZafferano e almeno un altro) quando Gemini da solo non ci riesce.
(() => {
  "use strict";
  const L = window.MestoloLogic;
  const DB = window.MestoloProvaDB;
  const $ = (s) => document.querySelector(s);
  const API = "https://generativelanguage.googleapis.com";
  const DEFAULT_MODEL = "gemini-flash-lite-latest";
  const PAGE_VERSION = 3;
  let reg = null;

  const esc = (s) =>
    String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const mb = (n) => (n < 1048576 ? Math.max(1, Math.round(n / 1024)) + " KB" : (n / 1048576).toFixed(1) + " MB");
  const when = (t) => new Date(t).toLocaleString("it-IT");
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const isStandalone = () => matchMedia("(display-mode: standalone)").matches;

  function banner(text) {
    const b = $("#banner");
    b.textContent = text;
    b.hidden = false;
    clearTimeout(banner.t);
    banner.t = setTimeout(() => (b.hidden = true), 4000);
  }

  // ---------- report e lista delle prove ----------
  async function log(kind, text) {
    await DB.add("log", { at: Date.now(), kind: kind, text: text });
    await renderReport();
  }

  async function renderReport() {
    const items = (await DB.all("log")).sort((a, b) => a.at - b.at);
    const head = [
      "MESTOLO · REPORT PROVE FASE 0 (pagina versione " + PAGE_VERSION + ")",
      "Data: " + when(Date.now()),
      "Browser: " + navigator.userAgent,
      "Aperta come app installata: " + (isStandalone() ? "sì" : "no"),
      "Note di Simone: " + ($("#note").value.trim() || "(nessuna)"),
      "",
    ];
    $("#report").value = head.concat(items.map((e) => "[" + when(e.at) + "] " + String(e.kind).toUpperCase() + "\n" + e.text + "\n")).join("\n");
    renderTodo(items);
  }

  const TODO = [
    { id: "clear", title: "Svuota il report", how: "In fondo alla pagina premi \"Svuota report\": il report della versione 2 l'ho già letto." },
    { id: "ponte", title: "Collega il ponte", how: "Nella sezione 1 incolla l'indirizzo che ti ha dato Cloudflare e premi \"Prova il ponte\"." },
    { id: "gz", title: "Una ricetta di GialloZafferano", how: "In Chrome apri una ricetta su GialloZafferano, premi Condividi e scegli Mestolo prova. Poi qui premi \"Trascrivi con Gemini\"." },
    { id: "sito2", title: "Una ricetta da un altro sito", how: "Fai la stessa cosa con un altro sito di ricette, per esempio Fatto in casa da Benedetta, Misya o Cookist." },
    { id: "report", title: "Mandami il report", how: "Premi \"Copia report\" e incollalo nella chat con Claude." },
  ];

  function todoDone(items) {
    const tr = items.filter((e) => e.kind === "trascrizione").map((e) => String(e.text));
    // A transcription that ended (with a recipe, a warning or "no recipe") answers the question for that site.
    const ended = (t) => /^(ok ·|ATTENZIONE|nessuna ricetta)/.test(t);
    const site = (t) => (t.match(/link sito \(([^)]+)\)/) || [])[1] || "";
    return {
      clear: localStorage.getItem("cleared-v" + PAGE_VERSION) === "1",
      ponte: items.some((e) => e.kind === "ponte" && String(e.text).indexOf("ok") === 0),
      gz: tr.some((t) => ended(t) && /giallozafferano/i.test(site(t))),
      sito2: tr.some((t) => ended(t) && site(t) !== "" && !/giallozafferano/i.test(site(t))),
      report: localStorage.getItem("copied-v" + PAGE_VERSION) === "1",
    };
  }

  function renderTodo(items) {
    const done = todoDone(items);
    $("#todo").innerHTML = TODO.map(
      (t) =>
        "<li><b>" + esc(t.title) + (done[t.id] ? '<span class="st done">fatto</span>' : '<span class="st open">da fare</span>') + "</b>" +
        '<span class="hint">' + esc(t.how) + "</span></li>"
    ).join("");
  }

  function env() {
    const sw = navigator.serviceWorker && navigator.serviceWorker.controller ? "attivo" : reg ? "registrato" : "assente";
    $("#env").textContent = "Installata: " + (isStandalone() ? "sì" : "no, aperta nel browser") + " · Service worker: " + sw + " · Versione " + PAGE_VERSION;
  }

  // ---------- Gemini ----------
  const keyVal = () => ($("#key").value || "").trim();
  const modelVal = () => ($("#model").value || "").trim() || DEFAULT_MODEL;

  // The bridge answers at the root of its own address: whatever was pasted (with or without
  // https, with a trailing slash or a path) is reduced to that.
  function ponteVal() {
    let s = ($("#ponte").value || "").trim();
    if (!s) return "";
    if (!/^[a-z]+:\/\//i.test(s)) s = "https://" + s;
    try {
      const u = new URL(s);
      return u.protocol === "https:" ? u.origin : "";
    } catch (e) {
      return "";
    }
  }

  function saveKey() {
    localStorage.setItem("gemini-key", keyVal());
    localStorage.setItem("gemini-model", modelVal());
    if (ponteVal()) $("#ponte").value = ponteVal();
    localStorage.setItem("ponte-url", ponteVal());
  }

  // Google answers 503 when a model is overloaded and 429 when a per-minute limit is hit:
  // both usually clear within seconds, so the page retries before giving up.
  const RETRY_WAITS = [3, 8, 15];
  const HINTS = {
    UNAVAILABLE: "il modello è sovraccarico in questo momento: riprova tra qualche minuto o scegli gemini-flash-lite-latest",
    RESOURCE_EXHAUSTED: "hai superato un limite del piano gratuito: se è quello giornaliero, si azzera alle 9 del mattino",
    INVALID_ARGUMENT: "la richiesta non va bene a Google (chiave sbagliata, modello inesistente o contenuto non leggibile)",
    PERMISSION_DENIED: "la chiave non ha il permesso di usare questo modello",
    NOT_FOUND: "il nome del modello non esiste",
  };

  async function gemini(body, onWait) {
    const key = keyVal();
    if (!key) throw new Error("manca la chiave: incollala nella sezione 1");
    const t0 = performance.now();
    for (let attempt = 0; ; attempt++) {
      const res = await fetch(API + "/v1beta/models/" + encodeURIComponent(modelVal()) + ":generateContent", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify(body),
      });
      let data = null;
      try {
        data = await res.json();
      } catch (e) {
        data = null;
      }
      if (res.ok) return { data: data, ms: Math.round(performance.now() - t0), attempts: attempt + 1 };
      const status = data && data.error && data.error.status ? data.error.status : "HTTP " + res.status;
      const retryable = res.status === 503 || res.status === 429 || res.status === 500;
      if (retryable && attempt < RETRY_WAITS.length) {
        const wait = RETRY_WAITS[attempt];
        if (onWait) onWait("Google risponde " + status + ": riprovo tra " + wait + " secondi (tentativo " + (attempt + 2) + " di " + (RETRY_WAITS.length + 1) + ")…");
        await sleep(wait * 1000);
        continue;
      }
      const err = new Error(status + (data && data.error ? ": " + data.error.message : ""));
      err.hint = HINTS[status] || "";
      err.attempts = attempt + 1;
      throw err;
    }
  }

  const textOf = (data) =>
    ((data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts) || [])
      .map((p) => (p.thought ? "" : p.text || ""))
      .join("")
      .trim();

  function usage(data) {
    const u = data.usageMetadata || {};
    return "token in " + (u.promptTokenCount || "?") + ", out " + (u.candidatesTokenCount || "?") + (u.thoughtsTokenCount ? ", ragionamento " + u.thoughtsTokenCount : "");
  }

  async function testKey() {
    const out = $("#key-out");
    saveKey();
    out.innerHTML = '<p class="hint">Provo…</p>';
    try {
      const r = await gemini({ contents: [{ parts: [{ text: "Rispondi solo con la parola: ok" }] }] }, (m) => (out.innerHTML = '<p class="hint">' + esc(m) + "</p>"));
      const t = textOf(r.data);
      out.innerHTML = '<p class="ok">La chiave funziona.</p><p class="hint">Risposta: ' + esc(t) + " · " + r.ms + " ms · tentativi " + r.attempts + "</p>";
      await log("chiave", "ok · modello " + modelVal() + " · " + r.ms + " ms · tentativi " + r.attempts);
    } catch (e) {
      out.innerHTML = '<p class="bad">Non funziona: ' + esc(e.message) + "</p>" + (e.hint ? '<p class="hint">' + esc(e.hint) + ".</p>" : "");
      await log("chiave", "errore · modello " + modelVal() + " · tentativi " + (e.attempts || 1) + " · " + e.message);
    }
  }

  // ---------- ponte ----------
  async function ponteFetch(target) {
    const base = ponteVal();
    if (!base) throw new Error("manca l'indirizzo del ponte: incollalo nella sezione 1");
    let res;
    try {
      res = await fetch(base + "/?url=" + encodeURIComponent(target), { signal: AbortSignal.timeout(25000) });
    } catch (e) {
      throw new Error("il ponte non risponde (" + (e.name === "TimeoutError" ? "nessuna risposta in 25 secondi" : e.message) + "): controlla l'indirizzo");
    }
    let data = null;
    try {
      data = await res.json();
    } catch (e) {
      data = null;
    }
    if (!data || typeof data !== "object") throw new Error("il ponte ha risposto in modo inatteso (HTTP " + res.status + ")");
    return data;
  }

  async function testPonte() {
    const out = $("#ponte-out");
    saveKey();
    out.innerHTML = '<p class="hint">Provo…</p>';
    const t0 = performance.now();
    try {
      const p = await ponteFetch("https://example.com/");
      const ms = Math.round(performance.now() - t0);
      if (!p.ok) throw new Error(p.error || "risposta senza dettagli");
      out.innerHTML = '<p class="ok">Il ponte funziona.</p><p class="hint">Ha letto una pagina di prova in ' + ms + " ms.</p>";
      await log("ponte", "ok · pagina di prova letta in " + ms + " ms");
    } catch (e) {
      out.innerHTML = '<p class="bad">Non funziona: ' + esc(e.message) + "</p>";
      await log("ponte", "errore · " + e.message);
    }
  }

  // ISO 8601 durations as sites publish them (PT1H20M) become minutes.
  function isoMin(s) {
    const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/i.exec(String(s || "").trim());
    if (!m || !(m[1] || m[2] || m[3] || m[4])) return null;
    return (+m[1] || 0) * 1440 + (+m[2] || 0) * 60 + (+m[3] || 0) + Math.round((+m[4] || 0) / 60);
  }

  // The recipe the site publishes for search engines, written out as plain text for Gemini.
  function schemaText(r, title, url) {
    const dur = (s) => (isoMin(s) != null ? isoMin(s) + " min" : String(s));
    const out = ["Titolo: " + (r.name || title || "")];
    if (r.author) out.push("Autore indicato dal sito: " + r.author);
    if (r.recipeCategory) out.push("Categoria: " + r.recipeCategory);
    if (r.recipeYield) out.push("Dosi: " + r.recipeYield);
    const times = [["Preparazione", r.prepTime], ["Cottura", r.cookTime], ["Totale", r.totalTime]].filter((t) => t[1]).map((t) => t[0] + ": " + dur(t[1]));
    if (times.length) out.push(times.join(" · "));
    if (r.description) out.push("Descrizione: " + r.description);
    out.push("Ingredienti:");
    for (const i of r.recipeIngredient || []) out.push("- " + i);
    out.push("Procedimento:");
    let n = 0;
    for (const s of r.recipeInstructions || []) {
      if (s && typeof s === "object") {
        out.push(s.section + ":");
        for (const x of s.steps || []) out.push(++n + ". " + x);
      } else out.push(++n + ". " + s);
    }
    const nutri = Object.entries(r.nutrition || {}).filter((e) => e[1]).map((e) => e[0] + " " + e[1]);
    if (nutri.length) out.push("Valori nutrizionali indicati dal sito: " + nutri.join(", "));
    out.push("Fonte: " + url);
    return out.join("\n");
  }

  // Readable text of a page without recipe data: menus, footers, scripts and styles are dropped.
  function pageText(html) {
    const doc = new DOMParser().parseFromString(String(html || ""), "text/html");
    doc.querySelectorAll("script,style,noscript,svg,template,iframe,nav,footer,form,button,select").forEach((n) => n.remove());
    doc.querySelectorAll("br,p,li,h1,h2,h3,h4,h5,h6,div,tr,section,article,dd,dt,blockquote,pre").forEach((n) => n.append("\n"));
    const text = (doc.title ? doc.title + "\n" : "") + (doc.body ? doc.body.textContent : "");
    return text.replace(/[ \t\f\v ]+/g, " ").replace(/\s*\n\s*/g, "\n").replace(/\n{2,}/g, "\n").trim().slice(0, 30000);
  }

  const kcalOf = (n) => {
    const v = L.parseNum(String((n && n.calories) || "").replace(/[^\d.,]/g, " ").trim().split(" ")[0]);
    return v != null ? Math.round(v) : null;
  };

  // Asks the bridge for the page. Returns the text for Gemini when there is one, and a line for the report.
  async function viaPonte(url, note) {
    if (!ponteVal()) return { line: "Ponte: non impostato" };
    note("Il ponte sta leggendo la pagina…");
    const t0 = performance.now();
    try {
      const p = await ponteFetch(url);
      const tail =
        " · " + Math.round(performance.now() - t0) + " ms in tutto" + (p.ms != null ? ", " + p.ms + " ms dal sito" : "") + (p.status ? " · HTTP " + p.status : "") +
        (p.finalUrl && p.finalUrl !== url ? " · arrivato a " + p.finalUrl : "");
      const n = p.recipe ? (p.recipe.recipeIngredient || []).length : 0;
      if (p.ok && n) {
        return { text: schemaText(p.recipe, p.title, p.finalUrl || url), kcal: kcalOf(p.recipe.nutrition), line: "Ponte: ricetta del sito (schema.org), " + n + " ingredienti" + tail };
      }
      if (p.ok) {
        const t = pageText(p.html);
        if (t.length >= 200) return { text: t, line: "Ponte: testo della pagina, " + t.length + " caratteri" + tail };
        return { line: "Ponte: pagina quasi vuota (" + t.length + " caratteri)" + tail };
      }
      return { line: "Ponte: errore, " + (p.error || "risposta senza dettagli") + tail };
    } catch (e) {
      return { line: "Ponte: " + e.message };
    }
  }

  // ---------- materiale ----------
  function toBase64(blob) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result).split(",")[1]);
      r.onerror = () => reject(r.error);
      r.readAsDataURL(blob);
    });
  }

  async function imageParts(blob, maxTiles) {
    const bmp = await createImageBitmap(blob);
    const w = bmp.width;
    const h = bmp.height;
    const out = [];
    for (const t of L.tilePlan(w, h, maxTiles)) {
      const s = Math.min(1, 1600 / w);
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(w * s));
      c.height = Math.max(1, Math.round(t.h * s));
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(bmp, 0, t.y, w, t.h, 0, 0, c.width, c.height);
      const jpg = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.9));
      out.push({ inline_data: { mime_type: "image/jpeg", data: await toBase64(jpg) } });
    }
    if (bmp.close) bmp.close();
    return out;
  }

  const URL_RE = /https?:\/\/[^\s<>"]+/i;

  function hostOf(url) {
    try {
      return new URL(url).hostname.replace(/^www\./, "");
    } catch (e) {
      return "indirizzo non valido";
    }
  }

  function kindOf(url) {
    try {
      const h = new URL(url).hostname.replace(/^(www|m)\./, "");
      if (/(^|\.)youtube\.com$/.test(h) || h === "youtu.be") return "youtube";
      if (/(^|\.)instagram\.com$/.test(h)) return "instagram";
      if (/(^|\.)facebook\.com$/.test(h) || h === "fb.watch") return "facebook";
      return "sito";
    } catch (e) {
      return "sito";
    }
  }

  // Gemini recognises a YouTube video only from its canonical address; the share sheet sends
  // variants (no "www", youtu.be, shorts, tracking parameters) that it would fetch as a web page.
  function youtubeId(url) {
    try {
      const u = new URL(url);
      const h = u.hostname.replace(/^(www|m|music)\./, "");
      let id = "";
      if (h === "youtu.be") id = u.pathname.split("/")[1] || "";
      else if (h === "youtube.com" || h === "youtube-nocookie.com") {
        id = u.searchParams.get("v") || "";
        const m = u.pathname.match(/^\/(shorts|live|embed|v)\/([^/?#]+)/);
        if (!id && m) id = m[2];
      }
      return /^[A-Za-z0-9_-]{6,20}$/.test(id) ? id : "";
    } catch (e) {
      return "";
    }
  }

  // ---------- calorie calcolate ----------
  // Gemini tends to misjudge whole-recipe totals; asking it for each ingredient's weight and
  // values per 100 g and doing the sums here tests whether the lighter model becomes reliable.
  const NUTRI_PROMPT =
    "\n\nPer la prova delle calorie, in ogni oggetto di \"ingredients\" aggiungi anche due campi:\n" +
    "- \"grams\": il peso in grammi della quantità indicata. Se l'unità non è in grammi stimalo con le misure di cucina italiane (per esempio un cucchiaio d'olio pesa circa 10 g). Metti 0 se la quantità è q.b. o se l'ingrediente è acqua.\n" +
    "- \"per100\": {\"kcal\": numero, \"protein\": numero, \"carbs\": numero, \"fat\": numero}, i valori medi per 100 g dell'ingrediente così come viene usato.";

  const METRIC = { g: 1, kg: 1000, ml: 1, l: 1000 };
  const rawByName = (raw) => new Map((Array.isArray(raw.ingredients) ? raw.ingredients : []).map((i) => [L.normText(i && i.name), i || {}]));

  // Weight of one ingredient: taken from the dose when it is in g, kg, ml or l (a millilitre counted
  // as a gram), because Gemini's own estimate was wrong there in the version 2 tests; otherwise Gemini's.
  function gramsOf(ing, src) {
    if (ing.qty != null && METRIC[ing.unit]) return { g: Math.round(ing.qty * METRIC[ing.unit]), how: "dalla dose" };
    if (src && src.grams != null && Number(src.grams) >= 0) return { g: Number(src.grams), how: "stima" };
    return null;
  }

  function computeNutrition(rec, raw) {
    const byName = rawByName(raw);
    const tot = { kcal: 0, protein: 0, carbs: 0, fat: 0 };
    const missing = [];
    for (const i of rec.ingredients) {
      const src = byName.get(L.normText(i.name)) || {};
      const gr = gramsOf(i, src);
      const p = src.per100 || {};
      if (!gr || p.kcal == null || isNaN(Number(p.kcal))) {
        missing.push(i.name);
        continue;
      }
      for (const k of Object.keys(tot)) tot[k] += (gr.g / 100) * (Number(p[k]) || 0);
    }
    const s = Math.max(1, Number(rec.servings) || 1);
    return { kcal: Math.round(tot.kcal / s), protein: Math.round(tot.protein / s), carbs: Math.round(tot.carbs / s), fat: Math.round(tot.fat / s), missing: missing };
  }

  function recipeText(r, raw, calc) {
    const n = r.nutrition || {};
    const byName = rawByName(raw);
    const ing = r.ingredients.map((i) => {
      const q = i.qty == null ? "q.b." : L.formatQty(i.qty, i.unit);
      const src = byName.get(L.normText(i.name)) || {};
      const gr = gramsOf(i, src);
      const p = src.per100 || {};
      const extra = gr ? " → " + gr.g + " g (" + gr.how + "), " + (p.kcal != null ? p.kcal : "?") + " kcal/100 g" : "";
      return "- " + (i.group ? "[" + i.group + "] " : "") + q + " " + i.name + (i.note ? ", " + i.note : "") + extra;
    });
    return [
      "Titolo: " + r.title,
      "Autore: " + (r.author || "(nessuno)"),
      "Portata: " + r.course + " · porzioni " + r.servings + " · preparazione " + (r.prepMin || "–") + " min · cottura " + (r.cookMin || "–") + " min",
      "Ingredienti (" + r.ingredients.length + "):",
    ]
      .concat(ing)
      .concat(["Passaggi (" + r.steps.length + "):"])
      .concat(r.steps.map((s, i) => i + 1 + ". " + s))
      .concat(calc.site != null ? ["Calorie per porzione indicate dal sito: " + calc.site + " kcal"] : [])
      .concat(["Nutrizione per porzione stimata da Gemini: " + (n.kcal || "–") + " kcal, proteine " + (n.protein || "–") + " g, carboidrati " + (n.carbs || "–") + " g, grassi " + (n.fat || "–") + " g"])
      .concat(["Nutrizione per porzione calcolata dagli ingredienti: " + calc.kcal + " kcal, proteine " + calc.protein + " g, carboidrati " + calc.carbs + " g, grassi " + calc.fat + " g" + (calc.missing.length ? " (senza valori: " + calc.missing.join(", ") + ")" : "")])
      .concat(r.notes ? ["Note: " + r.notes] : [])
      .join("\n");
  }

  // ---------- trascrizione ----------
  async function transcribe(input, out) {
    const note = (m) => (out.innerHTML = '<p class="hint">' + esc(m) + "</p>");
    const text = String(input.text || "").trim();
    let url = String(input.url || "").trim();
    if (!url) {
      const m = text.match(URL_RE);
      if (m) url = m[0];
    }
    const files = input.files || [];
    const imgs = files.filter((f) => /^image\//.test(f.type));
    const parts = [];
    const lines = [];
    const what = [];
    let tools = null;
    let imageCount = 0;
    let bridge = { line: "" };
    try {
      if (!keyVal()) throw new Error("manca la chiave: incollala nella sezione 1");
      saveKey();
      if (files.length && !imgs.length) throw new Error("qui si provano solo screenshot e foto, non i video");
      for (const f of imgs) {
        note("Preparo le immagini…");
        const p = await imageParts(f.blob || f, 10);
        imageCount += p.length;
        parts.push.apply(parts, p);
      }
      if (imgs.length) what.push(imgs.length + " immagini (" + imageCount + " pezzi)");
      if (url) {
        const k = kindOf(url);
        what.push("link " + k + (k === "sito" ? " (" + hostOf(url) + ")" : ""));
        if (k === "sito") bridge = await viaPonte(url, note);
        if (k === "youtube") {
          const id = youtubeId(url);
          if (!id) throw new Error("nel link di YouTube non trovo il codice del video");
          parts.push({ file_data: { file_uri: "https://www.youtube.com/watch?v=" + id } });
          what.push("video " + id);
          lines.push("Il video YouTube allegato contiene la ricetta: ascolta l'audio e guarda le immagini.");
        } else if (!bridge.text) {
          tools = [{ url_context: {} }];
          lines.push("Leggi la ricetta da questo indirizzo: " + url);
        }
      }
      if (text && text !== url) what.push("testo di " + text.length + " caratteri");
      if (!parts.length && !url && !text) throw new Error("niente da trascrivere");
      parts.push({ text: (lines.length ? lines.join("\n") + "\n" : "") + L.buildTranscribePrompt(bridge.text || text, imageCount) + NUTRI_PROMPT });
      note("Gemini sta trascrivendo…");
      const body = { contents: [{ role: "user", parts: parts }] };
      if (tools) body.tools = tools;
      else body.generationConfig = { responseMimeType: "application/json" };
      const r = await gemini(body, note);
      const raw = textOf(r.data);
      const cand = r.data.candidates && r.data.candidates[0];
      const meta = cand && (cand.urlContextMetadata || cand.url_context_metadata);
      const list = meta && (meta.urlMetadata || meta.url_metadata);
      const urlStatus = list ? list.map((u) => (u.retrievedUrl || u.retrieved_url || "") + " → " + (u.urlRetrievalStatus || u.url_retrieval_status || "")).join("; ") : "";
      let json = null;
      try {
        json = JSON.parse(raw.replace(/^\s*```(?:json)?\s*/i, "").replace(/\s*```\s*$/, ""));
      } catch (e) {
        json = null;
      }
      const head = () =>
        what.join(", ") + " · " + modelVal() + " · " + r.ms + " ms · tentativi " + r.attempts + " · " + usage(r.data) +
        (bridge.line ? "\n" + bridge.line : "") + (urlStatus ? "\nLettura link: " + urlStatus : "");
      const bridgeLine = bridge.line ? '<p class="hint">' + esc(bridge.line) + "</p>" : "";
      if (!json) {
        out.innerHTML = '<p class="bad">Gemini non ha risposto in JSON.</p><pre>' + esc(raw.slice(0, 2000)) + "</pre>";
        await log("trascrizione", "risposta non valida · " + head() + "\n" + raw.slice(0, 1500));
        return;
      }
      // A link Gemini could not open, with nothing else to read, can still yield a plausible recipe:
      // that recipe is invented, so the page says so instead of reporting a success.
      const linkOk = !!tools && !!list && list.some((u) => /SUCCESS/i.test(String(u.urlRetrievalStatus || u.url_retrieval_status || "")));
      const onlyLink = !!tools && !imgs.length && text.replace(URL_RE, "").trim().length < 40;
      const linkLine = tools ? '<p class="hint">Link aperto da Gemini: ' + (linkOk ? "sì" : "no") + "</p>" : "";
      const warn = tools && !linkOk ? (onlyLink ? "Gemini non è riuscito ad aprire il link: questa ricetta è quasi certamente inventata." : "Gemini non è riuscito ad aprire il link: la ricetta viene solo dal resto del materiale.") : "";
      if (json.error) {
        out.innerHTML = '<p class="bad">Nessuna ricetta: ' + esc(json.error) + "</p>" + bridgeLine + linkLine;
        await log("trascrizione", "nessuna ricetta: " + json.error + " · " + head());
        return;
      }
      const rec = L.normalizeRecipe(json, Date.now());
      const groups = new Set(rec.ingredients.map((i) => i.group).filter(Boolean)).size;
      if (groups) what.push("preparazioni " + groups);
      const calc = computeNutrition(rec, json);
      calc.site = bridge.kcal != null ? bridge.kcal : null;
      const n = rec.nutrition || {};
      const txt = recipeText(rec, json, calc);
      out.innerHTML =
        (warn ? '<p class="bad">' + esc(warn) + "</p>" : "") +
        '<p class="' + (warn && onlyLink ? "hint" : "ok") + '">Ricetta trascritta: ' + esc(rec.title) + "</p>" + bridgeLine + linkLine +
        '<p class="hint">' + esc(rec.ingredients.length + " ingredienti · " + (groups ? groups + " preparazioni · " : "") + rec.steps.length + " passaggi · " + Math.round(r.ms / 1000) + " s") + "</p>" +
        '<p class="nutri">Calorie per porzione: ' + (calc.site != null ? "sito " + esc(calc.site) + " kcal · " : "") + "Gemini " + esc(n.kcal || "–") + " kcal · calcolate " + esc(calc.kcal) + " kcal</p>" +
        "<details><summary>Vedi la ricetta</summary><pre>" + esc(txt) + "</pre></details>";
      await log("trascrizione", (warn ? "ATTENZIONE: " + warn + "\n" : "") + "ok · " + head() + "\n" + txt);
    } catch (e) {
      out.innerHTML = '<p class="bad">Errore: ' + esc(e.message) + "</p>" + (e.hint ? '<p class="hint">' + esc(e.hint) + ".</p>" : "") + (bridge.line ? '<p class="hint">' + esc(bridge.line) + "</p>" : "");
      await log("trascrizione", "errore · " + (what.join(", ") || "nessun materiale") + " · " + modelVal() + " · tentativi " + (e.attempts || 1) + " · " + e.message + (bridge.line ? "\n" + bridge.line : ""));
    }
  }

  // ---------- condivisioni ----------
  async function renderShares() {
    const box = $("#shares");
    const items = (await DB.all("shares")).sort((a, b) => b.at - a.at).slice(0, 6);
    if (!items.length) {
      box.innerHTML = '<p class="hint">Ancora niente.</p>';
      return;
    }
    box.innerHTML = "";
    for (const it of items) {
      const files = it.files || [];
      const card = document.createElement("div");
      card.className = "card";
      card.innerHTML =
        '<p class="hint">' + esc(when(it.at)) + "</p>" +
        (it.title ? "<p><b>Titolo:</b> " + esc(it.title) + "</p>" : "") +
        (it.url ? "<p><b>Link:</b> " + esc(it.url) + "</p>" : "") +
        (it.text ? "<p><b>Testo:</b></p><pre>" + esc(it.text.slice(0, 1500)) + "</pre>" : "") +
        (files.length ? "<p><b>File:</b> " + files.map((f) => esc((f.type || "tipo sconosciuto") + ", " + mb(f.size))).join(" · ") + "</p>" : "") +
        '<div class="thumbs"></div><div class="row"><button class="primary">Trascrivi con Gemini</button><button>Elimina</button></div><div class="out"></div>';
      const thumbs = card.querySelector(".thumbs");
      for (const f of files) {
        if (!f.blob || !/^image\//.test(f.type)) continue;
        const im = document.createElement("img");
        im.src = URL.createObjectURL(f.blob);
        im.alt = "";
        thumbs.appendChild(im);
      }
      const [go, del] = card.querySelectorAll(".row button");
      go.onclick = () => transcribe({ text: [it.title, it.text].filter(Boolean).join("\n"), url: it.url, files: files }, card.querySelector(".out"));
      del.onclick = async () => {
        await DB.del("shares", it.id);
        renderShares();
      };
      box.appendChild(card);
    }
  }

  async function onArrival() {
    const params = new URLSearchParams(location.search);
    if (!params.has("condiviso")) return;
    history.replaceState(null, "", location.pathname);
    const items = (await DB.all("shares")).sort((a, b) => b.at - a.at);
    const it = items[0];
    if (!it) return;
    banner("Arrivato: lo trovi nella sezione 2.");
    const files = (it.files || []).map((f) => (f.type || "tipo sconosciuto") + " " + mb(f.size));
    await log(
      "condivisione",
      "titolo: " + (it.title || "(vuoto)") + "\nlink: " + (it.url || "(vuoto)") + "\ntesto: " + (it.text ? it.text.slice(0, 600) : "(vuoto)") + "\nfile: " + (files.join(", ") || "nessuno")
    );
  }

  // ---------- avvio ----------
  if (localStorage.getItem("model-v" + PAGE_VERSION) !== "1") {
    localStorage.setItem("gemini-model", DEFAULT_MODEL);
    localStorage.setItem("model-v" + PAGE_VERSION, "1");
  }
  $("#key").value = localStorage.getItem("gemini-key") || "";
  $("#model").value = localStorage.getItem("gemini-model") || DEFAULT_MODEL;
  $("#note").value = localStorage.getItem("note") || "";
  $("#ponte").value = localStorage.getItem("ponte-url") || "";
  $("#key-save").onclick = () => {
    saveKey();
    banner("Salvato in questo telefono.");
  };
  $("#key-test").onclick = testKey;
  $("#ponte-test").onclick = testPonte;
  $("#ponte").onchange = () => saveKey();
  $("#m-go").onclick = () =>
    transcribe({ text: $("#m-text").value, url: "", files: Array.from($("#m-files").files).map((f) => ({ type: f.type, size: f.size, blob: f })) }, $("#m-out"));
  $("#note").oninput = () => {
    localStorage.setItem("note", $("#note").value);
    renderReport();
  };
  $("#r-copy").onclick = async () => {
    await renderReport();
    try {
      await navigator.clipboard.writeText($("#report").value);
    } catch (e) {
      $("#report").select();
      document.execCommand("copy");
    }
    localStorage.setItem("copied-v" + PAGE_VERSION, "1");
    banner("Report copiato: incollalo nella chat con Claude.");
    renderReport();
  };
  $("#r-share").onclick = async () => {
    await renderReport();
    try {
      await navigator.share({ title: "Report Mestolo", text: $("#report").value });
      localStorage.setItem("copied-v" + PAGE_VERSION, "1");
      renderReport();
    } catch (e) {}
  };
  $("#r-clear").onclick = async () => {
    await DB.clear("log");
    localStorage.setItem("cleared-v" + PAGE_VERSION, "1");
    localStorage.removeItem("copied-v" + PAGE_VERSION);
    renderReport();
  };

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker
      .register("sw.js")
      .then((r) => {
        reg = r;
        env();
      })
      .catch((e) => log("service worker", "errore: " + e.message));
    navigator.serviceWorker.addEventListener("controllerchange", env);
  }

  (async () => {
    env();
    await onArrival();
    await renderShares();
    await renderReport();
  })();
})();
