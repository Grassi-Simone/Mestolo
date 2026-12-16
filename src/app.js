{
  const L = window.MestoloLogic;
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ESC[c]);
  // Photos live in the phone's database; the service worker serves them at this path, relative to the app.
  const photoSrc = (id) => "_blob/" + id;
  const NUTRI_LABEL = { sito: "indicate dal sito", calcolate: "calcolate dagli ingredienti", stima: "stimate dall'IA", manuale: "inserite a mano" };
  const icon = (id, cls) => '<svg class="ic ' + (cls || "") + '" aria-hidden="true"><use href="#i-' + id + '"/></svg>';
  const fmtInt = (n) => new Intl.NumberFormat("it-IT").format(Math.round(n));
  const fmtSalt = (n) => new Intl.NumberFormat("it-IT", { maximumFractionDigits: 1 }).format(n);
  const SPLIT_NAMES = { protein: "Proteine", carbs: "Carboidrati", fat: "Grassi" };
  const mins = (m) => (m >= 60 ? Math.floor(m / 60) + " h" + (m % 60 ? " " + (m % 60) + " min" : "") : m + " min");
  const view = $("#view");

  const SLUG = { Colazione: "colazione", Antipasto: "antipasto", Primo: "primo", Secondo: "secondo", Contorno: "contorno", "Piatto unico": "unico", Dolce: "dolce", Spuntino: "spuntino", Bevanda: "bevanda", Altro: "altro" };
  const slug = (c) => SLUG[c] || "altro";

  // ---------- plate drawings, one per course ----------
  const SH = '<ellipse cx="85" cy="66" rx="50" ry="46" fill="#000" opacity=".1"/>';
  const PLATE = '<circle cx="80" cy="60" r="48" fill="#fffdf9"/><circle cx="80" cy="60" r="36" fill="#f3ece4"/>';
  const ART = {
    primo: SH + '<circle cx="80" cy="60" r="48" fill="#fffdf9"/><circle cx="80" cy="60" r="38" fill="#f6efe6"/><g fill="none" stroke="#efbe48" stroke-width="4.5" stroke-linecap="round"><path d="M58 62c0-14 12-24 24-22s20 12 18 24-14 18-24 16-16-10-14-20 10-14 18-12 12 8 10 14-8 8-12 6"/><path d="M62 75c8 6 22 6 30-2"/><path d="M60 49c6-8 18-10 28-6"/></g><circle cx="83" cy="60" r="9" fill="#cf3227"/><circle cx="80" cy="57" r="3" fill="#ef6a5e"/><path d="M90 50c6-6 14-4 15 2-6 3-12 2-15-2z" fill="#2b7448"/>',
    secondo: SH + PLATE + '<path d="M58 52c4-12 26-14 36-6s8 22-4 28-30 4-34-6 0-10 2-16z" fill="#8c4a2f"/><path d="M64 54c4-7 18-8 25-3" stroke="#b86a45" stroke-width="3" fill="none" stroke-linecap="round"/><circle cx="102" cy="74" r="8" fill="#e8b84a"/><circle cx="94" cy="85" r="6" fill="#f0c860"/><path d="M98 42c4-5 10-5 12 0-4 3-9 3-12 0z" fill="#2b7448"/>',
    contorno: SH + '<circle cx="80" cy="60" r="48" fill="#fffdf9"/><circle cx="80" cy="60" r="40" fill="#eaf3e4"/><g fill="#4f9a4a"><ellipse cx="68" cy="52" rx="16" ry="9" transform="rotate(-30 68 52)"/><ellipse cx="92" cy="50" rx="15" ry="8" transform="rotate(25 92 50)"/><ellipse cx="78" cy="72" rx="17" ry="9" transform="rotate(10 78 72)"/></g><g fill="#7cc16a"><ellipse cx="86" cy="64" rx="12" ry="6" transform="rotate(-40 86 64)"/><ellipse cx="64" cy="66" rx="11" ry="6" transform="rotate(35 64 66)"/></g><circle cx="96" cy="72" r="6" fill="#e0483d"/><circle cx="70" cy="44" r="5" fill="#e0483d"/>',
    antipasto: '<rect x="30" y="36" width="100" height="56" rx="12" fill="#000" opacity=".1" transform="rotate(-6 84 66)"/><g transform="rotate(-6 80 60)"><rect x="26" y="32" width="100" height="56" rx="12" fill="#c98d54"/><circle cx="133" cy="60" r="7" fill="#c98d54"/><circle cx="133" cy="60" r="3" fill="#8a5a2e"/><path d="M40 46l22 4-16 18z" fill="#f4d06f"/><path d="M58 66l22-2-8 18z" fill="#f7dc8a"/><circle cx="96" cy="48" r="9" fill="#b8322a"/><circle cx="94" cy="46" r="2" fill="#f3b7a8"/><circle cx="108" cy="68" r="9" fill="#b8322a"/><circle cx="106" cy="66" r="2" fill="#f3b7a8"/><circle cx="88" cy="74" r="4" fill="#4d5b2a"/><circle cx="78" cy="46" r="4" fill="#4d5b2a"/><circle cx="114" cy="50" r="3.5" fill="#4d5b2a"/></g>',
    unico: '<ellipse cx="84" cy="66" rx="46" ry="44" fill="#000" opacity=".1"/><rect x="118" y="55" width="34" height="10" rx="5" fill="#2f2a28"/><circle cx="80" cy="60" r="46" fill="#3a3432"/><circle cx="80" cy="60" r="39" fill="#f0cf72"/><g fill="#5aa04f"><circle cx="66" cy="50" r="3.5"/><circle cx="90" cy="71" r="3.5"/><circle cx="73" cy="75" r="3"/><circle cx="97" cy="48" r="3"/></g><g fill="#e4583e"><path d="M60 64c4-6 12-4 12 2-4 2-8 2-12-2z"/><path d="M86 52c4-6 12-4 12 2-4 2-8 2-12-2z"/></g>',
    dolce: SH + PLATE + '<path d="M56 74l40-34 12 30z" fill="#e7b569"/><path d="M61 70l33-28 3 7-30 25z" fill="#fff3df"/><path d="M96 40l12 30-6 3-11-28z" fill="#f6e2c2"/><circle cx="98" cy="38" r="6" fill="#cf3227"/>',
    colazione: '<ellipse cx="66" cy="64" rx="34" ry="32" fill="#000" opacity=".1"/><circle cx="62" cy="58" r="32" fill="#fffdf9"/><circle cx="62" cy="58" r="21" fill="#fff"/><circle cx="62" cy="58" r="17" fill="#7a4a2c"/><circle cx="58" cy="54" r="6" fill="#a8714a" opacity=".7"/><path d="M83 52h7a6 6 0 0 1 0 12h-7" fill="none" stroke="#fffdf9" stroke-width="5"/><path d="M98 88c-6-14 4-30 20-32 4 10-2 24-12 30z" fill="#e3a447"/><path d="M104 82c-1-8 4-16 12-20" stroke="#c07f28" stroke-width="2" fill="none"/>',
    spuntino: '<ellipse cx="84" cy="72" rx="34" ry="28" fill="#000" opacity=".1"/><path d="M80 44c-10-6-30-4-32 16s14 34 24 32c4-1 6-3 8-3s4 2 8 3c10 2 26-12 24-32s-22-22-32-16z" fill="#cf3227"/><path d="M62 54c-4 6-4 14 0 18" stroke="#ef7a6e" stroke-width="4" fill="none" stroke-linecap="round"/><path d="M80 44c0-6 2-10 6-12" stroke="#6b4a2e" stroke-width="3" fill="none" stroke-linecap="round"/><path d="M86 38c6-8 16-8 20-2-6 6-14 6-20 2z" fill="#2b7448"/>',
    bevanda: '<ellipse cx="82" cy="98" rx="26" ry="6" fill="#000" opacity=".12"/><path d="M58 24h44l-6 72H64z" fill="#ffffff" opacity=".6"/><path d="M61 44h38l-4.5 52H65.5z" fill="#f2a03c"/><path d="M92 14l-14 70" stroke="#cf3227" stroke-width="4" stroke-linecap="round"/><circle cx="100" cy="30" r="11" fill="#f5d547"/><circle cx="100" cy="30" r="7" fill="#fbe98a"/>',
    altro: '<ellipse cx="82" cy="88" rx="52" ry="8" fill="#000" opacity=".1"/><rect x="26" y="78" width="108" height="8" rx="4" fill="#fffdf9"/><path d="M34 78a46 44 0 0 1 92 0z" fill="#d9d3cd"/><path d="M44 74a36 34 0 0 1 30-32" stroke="#f3efeb" stroke-width="5" fill="none" stroke-linecap="round"/><circle cx="80" cy="30" r="6" fill="#bfb8b1"/>',
  };
  const artSvg = (course) => '<svg viewBox="0 0 160 120" preserveAspectRatio="xMidYMid slice" aria-hidden="true">' + ART[slug(course)] + "</svg>";
  const picHTML = (r, cls) =>
    '<div class="art c-' + slug(r.course) + " " + (cls || "") + '">' + artSvg(r.course) +
    (r.photoId ? '<img data-photo src="' + esc(photoSrc(r.photoId)) + '" alt="">' : "") + "</div>";
  function wirePhotos(root) {
    for (const img of $$("img[data-photo]", root)) img.addEventListener("error", () => img.remove(), { once: true });
  }

  // ---------- state ----------
  const state = {
    route: "ricette", param: "", mode: "loading",
    recipes: new Map(), loaded: false, slow: false,
    week: L.mondayOf(new Date()), day: L.dateKey(new Date()),
    plan: [], grocery: { checked: {}, extras: [] },
    query: "", course: "", favOnly: false, servings: {}, group: "reparto",
    can: { write: true, photos: false },
    cook: null, cookNag: null, cookFrom: null,
    order: "recenti",
  };
  // The chosen order of the recipe book stays on the phone, outside the backup.
  const ORDER_KEY = "mestolo-ordine";
  try {
    const o = localStorage.getItem(ORDER_KEY);
    if (L.SORTS.includes(o)) state.order = o;
  } catch (e) {
    /* storage blocked: Recenti */
  }
  let db = null, assets = null, user = null, backup = null, sample = null, settings = null, inbox = null;
  const rec = (id) => state.recipes.get(id);
  const sortedRecipes = () => L.sortRecipes(Array.from(state.recipes.values()), state.order);

  function sane(id, x) {
    const r = Object.assign({}, x, { id: id });
    r.title = typeof r.title === "string" && r.title ? r.title : "Ricetta senza titolo";
    r.ingredients = Array.isArray(r.ingredients) ? r.ingredients.filter((i) => i && typeof i.name === "string") : [];
    r.steps = Array.isArray(r.steps) ? r.steps.filter((s) => typeof s === "string") : [];
    r.servings = r.servings > 0 ? r.servings : 2;
    if (!L.COURSES.includes(r.course)) r.course = "Altro";
    if (r.nutrition && typeof r.nutrition !== "object") r.nutrition = null;
    r.rating = L.normRating(r.rating);
    r.link = L.webLink(r.link);
    return r;
  }

  // ---------- writes: one at a time per document ----------
  const queues = new Map();
  function writeDoc(path, data) {
    let q = queues.get(path);
    if (!q) queues.set(path, (q = { busy: false, next: null, waiters: [] }));
    q.next = data;
    return new Promise((resolve) => {
      q.waiters.push(resolve);
      if (!q.busy) pump(path, q);
    });
  }
  async function pump(path, q) {
    q.busy = true;
    while (q.next) {
      const data = q.next;
      const waiters = q.waiters;
      q.next = null;
      q.waiters = [];
      let ok = true;
      try {
        await db.doc(path).set(data);
      } catch (e) {
        ok = false;
        writeFailed(e);
      }
      for (const w of waiters) w(ok);
    }
    q.busy = false;
  }
  const isWriting = (path) => {
    const q = queues.get(path);
    return !!(q && (q.busy || q.next));
  };
  function writeFailed(e) {
    const code = e && e.code;
    if (code === "invalid_argument") {
      setReadOnly();
      toast("Non hai il permesso di modificare queste ricette.");
    } else if (code === "quota_exceeded") toast("Spazio esaurito: elimina qualche ricetta o foto e riprova.");
    else if (code === "revoked") toast("L'accesso ai dati è stato revocato.");
    else toast("Salvataggio non riuscito. Controlla la connessione e riprova.");
  }

  // ---------- toast and sheet ----------
  let toastTimer = 0;
  function toast(msg) {
    const t = $("#toast");
    t.textContent = msg;
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (t.hidden = true), 4500);
  }
  let sheetDone = null;
  function openSheet(html, onMount) {
    const s = $("#sheet");
    const panel = $(".panel", s);
    panel.innerHTML = html;
    s.hidden = false;
    document.body.classList.add("noscroll");
    if (onMount) onMount(panel);
  }
  function closeSheet(result) {
    const s = $("#sheet");
    if (s.hidden) return;
    s.hidden = true;
    $(".panel", s).innerHTML = "";
    pickerRedraw = null;
    document.body.classList.remove("noscroll");
    const done = sheetDone;
    sheetDone = null;
    if (done) done(result === true);
  }
  function confirmSheet(text, okLabel) {
    return new Promise((resolve) => {
      openSheet(
        '<p class="sheet-q">' + esc(text) + '</p><div class="sheet-actions"><button class="btn" data-act="close-sheet">Annulla</button>' +
          '<button class="btn danger-fill" data-act="confirm-ok">' + esc(okLabel) + "</button></div>"
      );
      sheetDone = resolve;
    });
  }
  // The ⋮ menu of the recipe page opens under its button and closes with Escape, a tap elsewhere or a choice.
  function recipeMenu(open) {
    const m = $("#r-menu");
    const b = document.querySelector("[data-act='r-more']");
    if (!m || !b) return;
    m.hidden = !open;
    b.setAttribute("aria-expanded", open ? "true" : "false");
    if (open) {
      const first = m.querySelector("button.menu-item, a.menu-item");
      if (first) first.focus();
    }
  }
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    const m = $("#r-menu");
    if (m && !m.hidden) {
      recipeMenu(false);
      const b = document.querySelector("[data-act='r-more']");
      if (b) b.focus();
      return;
    }
    closeSheet();
  });

  // ---------- routing ----------
  function parseHash() {
    const h = decodeURIComponent(location.hash.slice(1));
    let m;
    if ((m = h.match(/^r-([a-z0-9]+)$/i))) return ["ricetta", m[1]];
    if ((m = h.match(/^modifica-([a-z0-9]+)$/i))) return ["modifica", m[1]];
    if ((m = h.match(/^cucina-([a-z0-9]+)$/i))) return ["cucina", m[1]];
    if (h === "nuova") return ["modifica", ""];
    if ((m = h.match(/^autore-([a-z0-9-]+)$/i))) return ["autore", m[1].toLowerCase()];
    if (["ricette", "autori", "importa", "piano", "spesa", "impostazioni", "settimana", "condividi"].includes(h)) return [h, ""];
    return ["ricette", ""];
  }
  function go(h) {
    if (location.hash === "#" + h) onRoute();
    else location.hash = h;
  }
  function onRoute() {
    const [r, p] = parseHash();
    closeSheet();
    const was = state.route;
    state.route = r;
    state.param = p;
    if (r === "cucina") wakeOn();
    else if (was === "cucina") wakeOff();
    const tab =
      r === "ricetta" || r === "modifica" || r === "cucina" ? "ricette" : r === "autore" ? "autori" : r === "settimana" ? "piano" : r === "condividi" ? "importa" : r;
    document.body.dataset.sec = tab;
    document.body.dataset.route = r;
    paintBars();
    for (const a of $$("#tabs a")) a.classList.toggle("on", a.dataset.tab === tab);
    mount();
    window.scrollTo(0, 0);
  }
  window.addEventListener("hashchange", onRoute);

  // Android paints its status bar with theme-color: it takes the band of the section on screen, in the
  // phone's light or dark mode. The navigation bar at the bottom follows the manifest's theme_color
  // instead, the same for every page.
  function paintBars() {
    const c = getComputedStyle(document.body).getPropertyValue("--sec-band").trim();
    if (!c) return;
    for (const m of $$('meta[name="theme-color"]')) if (m.getAttribute("content") !== c) m.setAttribute("content", c);
  }
  if (window.matchMedia) {
    const dark = window.matchMedia("(prefers-color-scheme: dark)");
    if (dark.addEventListener) dark.addEventListener("change", paintBars);
  }

  function mount() {
    if (state.mode === "noruntime" || state.mode === "signedout") return (view.innerHTML = noticeHTML());
    const r = state.route;
    if ((r === "modifica" || r === "importa") && !state.can.write) return go(r === "modifica" && state.param ? "r-" + state.param : "ricette");
    if (r === "ricette") mountList();
    else if (r === "ricetta") renderDetail();
    else if (r === "cucina") renderCook();
    else if (r === "modifica") mountEditor();
    else if (r === "importa") mountImport();
    else if (r === "condividi") mountShares();
    else if (r === "impostazioni") mountSettings();
    else if (r === "piano") mountPlan();
    else if (r === "settimana") mountWeek();
    else if (r === "spesa") mountGrocery();
    else if (r === "autori") mountAuthors();
    else if (r === "autore") renderAuthor();
  }
  function update() {
    const r = state.route;
    if (r === "ricette") renderGrid();
    else if (r === "ricetta") renderDetail();
    else if (r === "cucina") renderCook();
    else if (r === "modifica" && !editor.mounted) mountEditor();
    else if (r === "piano") renderPlan();
    else if (r === "settimana") renderWeek();
    else if (r === "spesa") renderGrocery();
    else if (r === "autori") renderAuthors();
    else if (r === "autore") renderAuthor();
  }

  function noticeHTML() {
    const out = state.mode === "signedout";
    return (
      '<div class="notice"><div class="art c-altro notice-art">' + artSvg("Altro") + "</div><h1>Mestolo</h1><p>" +
      (out ? "Questo browser non permette a Mestolo di salvare i dati sul telefono: apri Mestolo con Chrome, non in una finestra in incognito." : "Mestolo non si è caricato del tutto: ricarica la pagina.") +
      "</p></div>"
    );
  }

  function setReadOnly() {
    if (!state.can.write) return;
    state.can.write = false;
    state.can.photos = false;
    document.body.classList.add("ro");
    if (state.route === "importa" || state.route === "modifica") mount();
    else update();
  }

  // ---------- recipe list ----------
  function mountList() {
    view.innerHTML =
      '<header class="band"><div class="wrap"><div class="band-row"><h1 class="brand">Ricettario</h1><p class="count" id="count"></p></div>' +
      '<label class="search">' + icon("search") +
      '<input id="search" type="search" aria-label="Cerca ricette" placeholder="Cerca ricette, ingredienti, autori" autocomplete="off" enterkeyhint="search" value="' + esc(state.query) + '"></label>' +
      (state.can.write ? "" : '<p class="ro-note">Sola lettura: puoi consultare le ricette ma non modificarle.</p>') +
      '</div></header><div class="wrap"><div id="cook-nag"></div><div id="backup-nag"></div><div class="chips" id="chips"></div><div class="sort-row" id="sort" role="group" aria-label="Ordina"></div><section class="grid" id="grid"></section></div>';
    $("#search").addEventListener("input", (e) => {
      state.query = e.target.value;
      renderGrid();
    });
    renderGrid();
  }

  function renderGrid() {
    const grid = $("#grid");
    if (!grid) return;
    const all = sortedRecipes();
    $("#count").textContent = state.loaded ? (all.length === 1 ? "1 ricetta" : all.length + " ricette") : "";
    $("#cook-nag").innerHTML = state.loaded ? cookNagHTML() : "";
    $("#backup-nag").innerHTML = state.loaded ? nagHTML() : "";
    const present = L.COURSES.filter((c) => all.some((r) => r.course === c));
    if (state.course && !present.includes(state.course)) state.course = "";
    if (state.favOnly && !all.some((r) => r.favorite)) state.favOnly = false;
    const counts = L.countCourses(all);
    const favs = all.filter((r) => r.favorite).length;
    const cnt = (n) => '<span class="cnt">' + n + "</span>";
    const ORDERS = [["recenti", "Recenti"], ["voto", "Voto"], ["nome", "Nome"]];
    $("#sort").innerHTML = all.length
      ? "<span>Ordina:</span>" +
        ORDERS.map(([o, t]) => '<button class="chip' + (state.order === o ? " on" : "") + '" data-act="sort" data-o="' + o + '" aria-pressed="' + (state.order === o) + '">' + t + "</button>").join("")
      : "";
    $("#chips").innerHTML = all.length
      ? '<button class="chip' + (!state.course && !state.favOnly ? " on" : "") + '" data-act="chip" data-course="">Tutte' + cnt(all.length) + "</button>" +
        (favs ? '<button class="chip' + (state.favOnly ? " on" : "") + '" data-act="fav-chip">' + icon("heart", "sm") + "Preferite" + cnt(favs) + "</button>" : "") +
        present.map((c) => '<button class="chip' + (state.course === c ? " on" : "") + '" data-act="chip" data-course="' + esc(c) + '">' + esc(c) + cnt(counts[c]) + "</button>").join("")
      : "";
    if (!state.loaded) {
      grid.innerHTML = state.slow
        ? '<p class="slow">Non riesco a raggiungere le tue ricette. Appena la connessione torna, la pagina si aggiorna da sola.</p>'
        : '<div class="skel"></div><div class="skel"></div><div class="skel"></div><div class="skel"></div>';
      return;
    }
    if (!all.length) {
      grid.innerHTML = emptyHTML();
      return;
    }
    const list = all.filter((r) => (!state.course || r.course === state.course) && (!state.favOnly || r.favorite) && L.matchesSearch(r, state.query));
    grid.innerHTML = list.length
      ? list.map(cardHTML).join("")
      : '<p class="none">Nessuna ricetta trovata' + (state.query.trim() ? " per “" + esc(state.query.trim()) + "”" : "") + ".</p>";
    wirePhotos(grid);
  }

  // Preparation (knife), cooking (pot) and calories (flame) always use their own symbol.
  function timesHTML(r, withKcal) {
    const kcal = r.nutrition && r.nutrition.kcal;
    return (
      (r.prepMin ? '<span class="t-prep" title="Preparazione">' + icon("knife", "sm") + '<span class="sr">Preparazione </span>' + mins(r.prepMin) + "</span>" : "") +
      (r.cookMin ? '<span class="t-cook" title="Cottura">' + icon("pot", "sm") + '<span class="sr">Cottura </span>' + mins(r.cookMin) + "</span>" : "") +
      (withKcal && kcal ? '<span class="t-kcal" title="Calorie per porzione">' + icon("flame", "sm") + fmtInt(kcal) + " kcal</span>" : "")
    );
  }

  // Four equal quadrants (2x2, filled column by column): preparation over cooking on the left, ingredients over calories on the right.
  function statsHTML(r) {
    const kcal = r.nutrition && r.nutrition.kcal;
    const n = L.ingredientCount(r.ingredients);
    const cell = (cls, ic, value, label, full) =>
      '<span class="st ' + cls + (value === "–" ? " st-off" : "") + '" title="' + esc(full) + '">' + icon(ic, "sm") +
      '<b aria-hidden="true">' + esc(value) + '</b><small aria-hidden="true">' + label + '</small><span class="sr">' + esc(full) + "</span></span>";
    return (
      '<div class="stats">' +
      cell("t-prep", "knife", L.shortTime(r.prepMin), "prep.", "Preparazione: " + (r.prepMin ? mins(r.prepMin) : "non indicata")) +
      cell("t-cook", "pot", L.shortTime(r.cookMin), "cott.", "Cottura: " + (r.cookMin ? mins(r.cookMin) : "non indicata")) +
      cell("t-ingr", "list", n ? String(n) : "–", "ingr.", n === 1 ? "1 ingrediente" : n + " ingredienti") +
      cell("t-kcal", "flame", kcal ? fmtInt(kcal) : "–", "kcal", kcal ? "Calorie per porzione: " + fmtInt(kcal) + " kcal" : "Calorie non indicate") +
      "</div>"
    );
  }

  function cardHTML(r) {
    return (
      '<a class="card" href="#r-' + esc(r.id) + '">' + picHTML(r) +
      '<div class="card-b"><h3>' + esc(r.title) + "</h3>" + statsHTML(r) +
      "</div>" + (r.favorite ? '<span class="fav-dot" aria-label="Preferita">' + icon("heart", "sm fill") + "</span>" : "") +
      (r.rating ? '<span class="rate-dot" aria-label="Voto: ' + r.rating + ' su 5">' + icon("star", "sm fill") + r.rating + "</span>" : "") + "</a>"
    );
  }

  function emptyHTML() {
    const cta = state.can.write ? '<a class="btn primary" href="#importa">' + icon("plus") + "Importa una ricetta</a>" : "";
    return (
      '<div class="empty"><div class="art c-altro">' + artSvg("Altro") + "</div><h2>Il ricettario è vuoto</h2>" +
      "<p>Fai trascrivere una ricetta a Claude e incollala qui, oppure scrivila a mano.</p>" + cta + "</div>"
    );
  }

  // ---------- recipe detail ----------
  function missingHTML() {
    return '<div class="notice"><h1>Ricetta non trovata</h1><p>Forse è stata eliminata.</p><a class="btn" href="#ricette">Torna alle ricette</a></div>';
  }

  function renderDetail() {
    const r = rec(state.param);
    if (!r) {
      view.innerHTML = state.loaded ? missingHTML() : '<div class="wrap"><div class="skel skel-d"></div></div>';
      return;
    }
    const serv = state.servings[r.id] || r.servings;
    const w = state.can.write;
    const facts = [];
    if (r.prepMin) facts.push('<li class="t-prep">' + icon("knife", "sm") + "Preparazione " + mins(r.prepMin) + "</li>");
    if (r.cookMin) facts.push('<li class="t-cook">' + icon("pot", "sm") + "Cottura " + mins(r.cookMin) + "</li>");
    facts.push("<li>" + icon("users", "sm") + (r.servings === 1 ? "1 porzione" : r.servings + " porzioni") + "</li>");
    const n = r.nutrition;
    let nutri = "";
    if (n && (n.kcal || n.protein || n.carbs || n.fat)) {
      // One row of grams per value; recipes saved before 11 December have no sugars, fibre or salt, and 0 is shown.
      const plain = (label, v, fmt, cls) => (v == null ? "" : '<div class="macro plain' + cls + '"><span>' + label + "</span><b>" + fmt(v) + " g</b></div>");
      // Where the calories come from: one split bar, named in the legend under it (the screen reader reads the legend).
      const split = L.calorieSplit(n);
      const splitHTML = split
        ? '<div class="split" aria-hidden="true">' + split.filter((x) => x[1] > 0).map((x) => '<i class="m-' + x[0] + '" style="flex-grow:' + x[1] + '"></i>').join("") + "</div>" +
          '<p class="split-legend">' + split.map((x) => '<span><i class="m-' + x[0] + '"></i>' + SPLIT_NAMES[x[0]] + " " + x[1] + "%</span>").join("") + "</p>"
        : "";
      nutri =
        '<section class="sec nutri"><h2>Per porzione <small>' + esc(NUTRI_LABEL[r.nutritionSource] || NUTRI_LABEL.stima) + "</small></h2>" +
        (n.kcal ? '<p class="kcal">' + fmtInt(n.kcal) + "<span>kcal</span></p>" : "") +
        splitHTML + plain("Proteine", n.protein, fmtInt, "") + plain("Carboidrati", n.carbs, fmtInt, "") + plain("di cui zuccheri", n.sugars, fmtInt, " sub") +
        plain("Grassi", n.fat, fmtInt, "") + plain("Fibre", n.fiber, fmtInt, "") + plain("Sale", n.salt, fmtSalt, "") +
        "</section>";
    }
    const made = new Date(r.createdAt || Date.now());
    const how = { testo: "Trascritta da testo", screenshot: "Trascritta da screenshot", "testo+screenshot": "Trascritta da testo e screenshot", claude: "Trascritta con Claude", gemini: "Trascritta con Gemini" }[r.source] || "Scritta a mano";
    view.innerHTML =
      '<article class="detail"><div class="hero-wrap">' + picHTML(r, "hero") +
      '<div class="hero-bar"><button class="icon-btn" data-act="back" aria-label="Torna alle ricette">' + icon("back") + "</button>" +
      '<div class="hero-tools">' +
      (w ? '<button class="icon-btn' + (r.favorite ? " fav-on" : "") + '" data-act="fav" aria-pressed="' + (r.favorite ? "true" : "false") + '" aria-label="Preferita">' + icon("heart", r.favorite ? "fill" : "") + "</button>" : "") +
      '<button class="icon-btn" data-act="r-more" aria-label="Altre azioni" aria-haspopup="menu" aria-expanded="false" aria-controls="r-menu">' + icon("more", "fill") + "</button></div>" +
      "</div>" +
      // The ⋮ menu: Modifica, and the page or post the recipe came from (greyed when the recipe has no link).
      '<div class="r-menu" id="r-menu" role="menu" aria-label="Altre azioni" hidden>' +
      (w ? '<button type="button" class="menu-item" role="menuitem" data-act="edit">' + icon("edit") + "Modifica</button>" : "") +
      (r.link
        ? '<a class="menu-item orig" role="menuitem" href="' + esc(r.link) + '" target="_blank" rel="noopener">' + icon("ext") + "Apri l'originale</a>"
        : '<span class="menu-item orig" role="menuitem" aria-disabled="true">' + icon("ext") + "Apri l'originale</span>") +
      "</div>" +
      '</div><div class="wrap d-body"><header><p class="course-tag">' + esc(r.course) + '</p><h1 class="r-title">' + esc(r.title) + "</h1>" +
      (r.author ? '<p class="by">di <a href="#autore-' + esc(L.authorKey(r.author)) + '">' + esc(r.author) + "</a></p>" : "") +
      (w ? starsHTML(r, true) : r.rating ? starsHTML(r, false) : "") + '<ul class="facts">' +
      facts.join("") + "</ul></header>" +
      (w || r.steps.length
        ? '<div class="actions">' +
          (r.steps.length ? '<button class="btn primary cook" data-act="cook">' + icon("pot") + '<span class="lbl">Cucina</span></button>' : "") +
          (w ? '<button class="btn plan" data-act="add-plan">' + icon("cal") + '<span class="lbl">Aggiungi al piano</span></button>' : "") +
          "</div>"
        : "") +
      '<section class="sec"><div class="sec-h"><h2>Ingredienti</h2><div class="stepper" role="group" aria-label="Porzioni">' +
      '<button data-act="serv-minus" aria-label="Meno porzioni">' + icon("minus") + "</button><output>" + (serv === 1 ? "1 porzione" : serv + " porzioni") +
      '</output><button data-act="serv-plus" aria-label="Più porzioni">' + icon("plus") + "</button></div></div>" +
      (r.ingredients.length
        ? L.groupIngredients(r.ingredients)
            .map(
              (g) =>
                '<div class="ing-group">' + (g.name ? '<h3 class="ing-group-t">' + esc(g.name) + "</h3>" : "") + '<ul class="ings">' +
                g.items
                  .map((i) => '<li class="ing-row"><span class="q">' + esc(L.formatQty(L.scaleQty(i.qty, r.servings, serv), i.unit)) + '</span><span class="n">' + esc(i.name) + (i.note ? "<small>" + esc(i.note) + "</small>" : "") + "</span></li>")
                  .join("") +
                "</ul></div>"
            )
            .join("")
        : '<p class="hint">Nessun ingrediente.</p>') +
      "</section>" +
      (r.steps.length ? '<section class="sec"><h2 class="sec-t">Preparazione</h2><ol class="steps">' + r.steps.map((s, i) => '<li><span class="num">' + (i + 1) + "</span><p>" + esc(s) + "</p></li>").join("") + "</ol></section>" : "") +
      nutri +
      (r.notes ? '<section class="sec"><h2 class="sec-t">Note</h2><p class="notes">' + esc(r.notes) + "</p></section>" : "") +
      '<p class="source">' + how + " il " + made.getDate() + " " + L.MONTHS[made.getMonth()] + " " + made.getFullYear() + ".</p></div></article>";
    wirePhotos(view);
  }

  function setServings(delta) {
    const r = rec(state.param);
    if (!r) return;
    const cur = state.servings[r.id] || r.servings;
    state.servings[r.id] = Math.min(50, Math.max(1, cur + delta));
    if (state.cook && state.cook.id === r.id) {
      state.cook.servings = state.servings[r.id];
      saveCook();
    } else {
      const saved = loadCook();
      if (saved && saved.id === r.id && L.freshCook(saved, Date.now())) {
        try {
          localStorage.setItem(COOK_KEY, JSON.stringify(Object.assign(saved, { servings: state.servings[r.id], at: Date.now() })));
        } catch (e) {
          /* storage blocked: the cooking keeps its servings */
        }
      }
    }
    renderDetail();
  }

  // ---------- cooking mode ----------
  // state.cook: the recipe being cooked, the screen (0 = the list to tick, 1..N = the steps), the servings
  // and the ticked rows of the list (their index in the list by preparation).
  // The cooking in progress is saved on the phone at every tap, so that it survives Android closing Mestolo
  // while a timer is set in another app. One at a time; never part of the backup.
  const COOK_KEY = "mestolo-cucina";
  function loadCook() {
    try {
      const x = JSON.parse(localStorage.getItem(COOK_KEY) || "null");
      return x && typeof x === "object" && typeof x.id === "string" ? x : null;
    } catch (e) {
      return null;
    }
  }
  function saveCook() {
    if (!state.cook) return;
    try {
      localStorage.setItem(COOK_KEY, JSON.stringify(Object.assign({}, state.cook, { at: Date.now() })));
    } catch (e) {
      /* storage blocked or full: cooking goes on, only the resume is lost */
    }
  }
  function forgetCook() {
    try {
      localStorage.removeItem(COOK_KEY);
    } catch (e) {
      /* nothing saved */
    }
  }

  function enterCook(id) {
    if (state.cook && state.cook.id === id) return;
    const r = rec(id);
    const saved = loadCook();
    if (saved && saved.id === id && L.freshCook(saved, Date.now())) {
      const servings = saved.servings >= 1 ? Math.min(50, Math.round(saved.servings)) : state.servings[id] || r.servings;
      const step = Math.min(Math.max(0, Math.floor(Number(saved.step) || 0)), r.steps.length);
      state.cook = { id: id, step: step, servings: servings, checked: Array.isArray(saved.checked) ? saved.checked.filter(Number.isInteger) : [] };
      state.servings[id] = servings;
    } else {
      state.cook = { id: id, step: 0, servings: state.servings[id] || r.servings, checked: [] };
    }
    saveCook();
  }

  // The screen stays on while cooking. Chrome drops the lock when Mestolo goes to the background, so it is
  // asked again on the way back. A phone that does not allow it just lets the screen sleep.
  let wakeLock = null;
  let wakeAsking = false;
  function wakeOn() {
    const wl = navigator.wakeLock;
    if (!wl || typeof wl.request !== "function" || wakeLock || wakeAsking) return;
    wakeAsking = true;
    Promise.resolve()
      .then(() => wl.request("screen"))
      .then((lock) => {
        wakeAsking = false;
        if (!lock) return;
        if (state.route !== "cucina") return Promise.resolve().then(() => lock.release()).catch(() => {});
        wakeLock = lock;
        if (typeof lock.addEventListener === "function") lock.addEventListener("release", () => wakeLock === lock && (wakeLock = null));
      })
      .catch(() => {
        wakeAsking = false;
      });
  }
  function wakeOff() {
    const lock = wakeLock;
    wakeLock = null;
    if (lock) Promise.resolve().then(() => lock.release()).catch(() => {});
  }
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && state.route === "cucina") wakeOn();
  });

  function cookNagHTML() {
    const s = state.cookNag;
    const r = s && rec(s.id);
    if (!r) return "";
    return (
      '<div class="nag cook-nag"><span>Stai cucinando «' + esc(r.title) + '»</span><span class="nag-acts">' +
      '<button type="button" class="btn sm" data-act="cook-resume">Riprendi</button>' +
      '<button type="button" class="icon-btn" data-act="cook-dismiss" aria-label="Non riprendere">' + icon("x") + "</button></span></div>"
    );
  }

  function cookIngHTML(dose, name, note) {
    return '<span class="q">' + esc(dose) + '</span><span class="n">' + esc(name) + "</span>" + (note ? "<small>" + esc(note) + "</small>" : "");
  }

  // When the preparation stays uncertain the doses come joined: the name goes first, then one dose per line.
  function cookBoxRowHTML(x) {
    const parts = x.dose.split(L.DOSE_SEP);
    if (parts.length === 1) return '<div class="cook-ing">' + cookIngHTML(x.dose, x.name, x.note) + "</div>";
    return (
      '<div class="cook-ing multi"><span class="n">' + esc(x.name) + "</span>" + (x.note ? "<small>" + esc(x.note) + "</small>" : "") +
      '<ul class="q">' + parts.map((d) => "<li>" + esc(d) + "</li>").join("") + "</ul></div>"
    );
  }

  function renderCook() {
    const r = rec(state.param);
    if (!r) {
      view.innerHTML = state.loaded ? missingHTML() : '<div class="wrap"><div class="skel skel-d"></div></div>';
      return;
    }
    if (!state.cook || state.cook.id !== r.id) enterCook(r.id);
    state.cookNag = null;
    const c = state.cook;
    const n = r.steps.length;
    c.step = Math.min(Math.max(0, c.step), n);
    let body, left = "", mid, right;
    if (c.step === 0) {
      let k = 0;
      const list = L.groupIngredients(r.ingredients)
        .map(
          (g) =>
            (g.name ? "<h3>" + esc(g.name) + "</h3>" : "") +
            g.items
              .map((i) => {
                const at = k++;
                const on = c.checked.includes(at);
                return '<button type="button" class="cook-ing' + (on ? " on" : "") + '" data-act="cook-check" data-i="' + at + '" aria-pressed="' + on + '"><span class="tick">' + icon("check", "sm") + "</span>" +
                  cookIngHTML(L.formatQty(L.scaleQty(i.qty, r.servings, c.servings), i.unit), i.name, i.note) + "</button>";
              })
              .join("")
        )
        .join("");
      body =
        '<div class="sec-h cook-serv"><h2>Porzioni</h2><div class="stepper" role="group" aria-label="Porzioni">' +
        '<button data-act="cook-minus" aria-label="Meno porzioni">' + icon("minus") + "</button><output>" + (c.servings === 1 ? "1 porzione" : c.servings + " porzioni") +
        '</output><button data-act="cook-plus" aria-label="Più porzioni">' + icon("plus") + "</button></div></div>" +
        (list ? '<div class="cook-list">' + list + "</div>" : '<p class="hint">Nessun ingrediente.</p>') +
        (r.notes ? '<section class="sec"><h2 class="sec-t">Note</h2><p class="notes">' + esc(r.notes) + "</p></section>" : "");
      mid = "Ingredienti";
      right = '<button type="button" class="btn primary" data-act="cook-start">Inizia' + icon("right") + "</button>";
    } else {
      const ings = L.stepIngredients(r, c.servings)[c.step - 1] || [];
      body =
        (ings.length ? '<div class="cook-box">' + ings.map(cookBoxRowHTML).join("") + "</div>" : "") +
        '<p class="cook-text">' + L.markTimes(r.steps[c.step - 1]).map((p) => (p.mark ? "<mark>" + esc(p.text) + "</mark>" : esc(p.text))).join("") + "</p>" +
        (c.step === n && state.can.write ? '<section class="cook-rate"><h2>Com\'è venuta?</h2>' + starsHTML(r, true) + "</section>" : "");
      left = '<button type="button" class="btn" data-act="cook-prev">' + icon("left") + "Indietro</button>";
      mid = c.step + " di " + n;
      right =
        c.step < n
          ? '<button type="button" class="btn primary" data-act="cook-next">Avanti' + icon("right") + "</button>"
          : '<button type="button" class="btn primary" data-act="cook-next">' + icon("check") + "Fine</button>";
    }
    view.innerHTML =
      '<article class="cook"><header class="band cook-head"><div class="wrap"><h1>' + esc(r.title) + "</h1>" +
      '<button type="button" class="icon-btn" data-act="cook-close" aria-label="Chiudi la modalità cucina">' + icon("x") + "</button></div></header>" +
      '<div class="wrap cook-body">' + body + "</div>" +
      '<nav class="cook-bar" aria-label="Passaggi"><div class="cook-l">' + left + '</div><div class="cook-count">' + mid + '</div><div class="cook-r">' + right + "</div></nav></article>";
  }

  function cookGo(step) {
    if (!state.cook) return;
    state.cook.step = step;
    saveCook();
    renderCook();
    window.scrollTo(0, 0);
  }
  function cookNext() {
    const r = rec(state.param);
    if (!r || !state.cook) return;
    if (state.cook.step < r.steps.length) return cookGo(state.cook.step + 1);
    state.cook = null;
    forgetCook();
    cookLeave(r.id);
  }
  // Opened from the recipe page, cooking mode closes by going back to it; otherwise (the strip, a reopened
  // app) it takes the place of its own history entry. Either way Android's back never reopens it.
  function cookLeave(id) {
    const from = state.cookFrom;
    state.cookFrom = null;
    if (from === "r-" + id && history.length > 1) history.back();
    else location.replace("#r-" + id);
  }
  function cookServings(delta) {
    const c = state.cook;
    if (!c) return;
    c.servings = Math.min(50, Math.max(1, c.servings + delta));
    state.servings[c.id] = c.servings;
    saveCook();
    renderCook();
  }
  function cookCheck(b) {
    const c = state.cook;
    if (!c) return;
    const at = Number(b.dataset.i);
    const i = c.checked.indexOf(at);
    if (i >= 0) c.checked.splice(i, 1);
    else c.checked.push(at);
    saveCook();
    renderCook();
  }

  // Five stars: buttons where the rating can change, a picture of it in read-only mode.
  function starsHTML(r, editable) {
    const v = L.normRating(r.rating);
    const one = (i) =>
      editable
        ? '<button type="button" class="star' + (i <= v ? " on" : "") + '" data-act="rate" data-v="' + i + '" aria-pressed="' + (i === v) + '" aria-label="' + i + (i === 1 ? " stella" : " stelle") + '">' + icon("star", i <= v ? "fill" : "") + "</button>"
        : '<span class="star' + (i <= v ? " on" : "") + '">' + icon("star", i <= v ? "fill" : "") + "</span>";
    return (
      '<div class="stars" data-v="' + v + '" ' + (editable ? 'role="group" aria-label="Voto"' : 'role="img" aria-label="Voto: ' + v + ' su 5"') + ">" +
      [1, 2, 3, 4, 5].map(one).join("") + "</div>"
    );
  }

  // The same star again takes the rating away. Like the favourite, it never changes the date added.
  async function setRating(v) {
    const r = rec(state.param);
    if (!r || !state.can.write) return;
    const next = Object.assign({}, r, { rating: L.normRating(r.rating) === v ? 0 : L.normRating(v) });
    delete next.id;
    state.recipes.set(r.id, Object.assign({}, next, { id: r.id }));
    update();
    const ok = await writeDoc("ricette/" + r.id, next);
    if (!ok) {
      state.recipes.set(r.id, r);
      update();
    }
  }

  async function toggleFav() {
    const r = rec(state.param);
    if (!r || !state.can.write) return;
    const next = Object.assign({}, r, { favorite: !r.favorite });
    delete next.id;
    state.recipes.set(r.id, Object.assign({}, next, { id: r.id }));
    renderDetail();
    const ok = await writeDoc("ricette/" + r.id, next);
    if (!ok) {
      state.recipes.set(r.id, r);
      update();
    }
  }

  // ---------- editor ----------
  const editor = { mounted: false, id: "", photoId: null, photoUrl: "", origPhotoId: null, uploaded: [] };
  const qtyInput = (q) => (q == null ? "" : String(Math.round(q * 1000) / 1000).replace(".", ","));
  const opts = (list, sel) => list.map((x) => '<option value="' + esc(x) + '"' + (x === sel ? " selected" : "") + ">" + esc(x) + "</option>").join("");

  function ingRowHTML(i) {
    return (
      '<div class="ed-ing"><div class="ed-line">' +
      '<input class="ed-qty" inputmode="decimal" aria-label="Quantità" placeholder="q.tà" value="' + esc(qtyInput(i.qty)) + '">' +
      '<input class="ed-unit" list="units" aria-label="Unità" placeholder="unità" autocapitalize="off" value="' + esc(i.unit) + '">' +
      '<input class="ed-name" aria-label="Ingrediente" placeholder="ingrediente" value="' + esc(i.name) + '">' +
      '<button type="button" class="icon-btn sm" data-act="ing-del" aria-label="Togli ingrediente">' + icon("x") + "</button></div>" +
      '<div class="ed-line sub"><select class="ed-aisle" aria-label="Reparto">' + opts(L.AISLES, i.aisle || "Altro") + "</select>" +
      '<input class="ed-note" aria-label="Nota" placeholder="nota" value="' + esc(i.note) + '"></div></div>'
    );
  }
  const emptyIng = () => ({ qty: null, unit: "", name: "", note: "", aisle: "Altro" });
  function groupBlockHTML(g) {
    const items = g.items && g.items.length ? g.items : [emptyIng()];
    return (
      '<div class="ed-group"><div class="ed-group-h"><input class="ed-group-name" aria-label="Nome della preparazione" placeholder="Preparazione (facoltativa), es. Per la salsa" value="' + esc(g.name) + '">' +
      '<button type="button" class="icon-btn sm" data-act="group-del" aria-label="Togli questa preparazione">' + icon("trash") + "</button></div>" +
      '<div class="ed-list ed-ings">' + items.map(ingRowHTML).join("") + "</div>" +
      '<button type="button" class="btn add-row" data-act="ing-add">' + icon("plus") + "Aggiungi ingrediente</button></div>"
    );
  }
  function stepRowHTML(s) {
    return '<div class="ed-step"><span class="num"></span><textarea class="ed-step-t" rows="2" aria-label="Passaggio">' + esc(s) + '</textarea><button type="button" class="icon-btn sm" data-act="step-del" aria-label="Togli passaggio">' + icon("x") + "</button></div>";
  }
  function renumberSteps() {
    $$(".ed-step .num").forEach((n, i) => (n.textContent = i + 1));
  }

  function mountEditor() {
    const id = state.param;
    const r = id ? rec(id) : null;
    if (id && !r) {
      editor.mounted = false;
      view.innerHTML = state.loaded ? missingHTML() : '<div class="wrap"><div class="skel skel-d"></div></div>';
      return;
    }
    Object.assign(editor, { mounted: true, id: id, photoId: r ? r.photoId : null, photoUrl: "", origPhotoId: r ? r.photoId : null, uploaded: [] });
    const x = r || { title: "", course: "Altro", servings: 2, prepMin: null, cookMin: null, ingredients: [], steps: [], nutrition: null, notes: "" };
    const n = x.nutrition || {};
    const num = (v) => (v == null ? "" : esc(v));
    view.innerHTML =
      '<form class="wrap editor" id="editor" novalidate><header class="ed-top"><button type="button" class="icon-btn" data-act="cancel" aria-label="Annulla">' + icon("x") +
      "</button><h1>" + (r ? "Modifica ricetta" : "Nuova ricetta") + "</h1></header>" +
      '<div class="ed-photo" id="ed-photo"></div>' +
      '<label class="field"><span>Titolo</span><input id="ed-title" value="' + esc(x.title) + '" placeholder="Es. Pasta e ceci" autocomplete="off"></label>' +
      '<label class="field"><span>Autore</span><input id="ed-author" list="authors-dl" value="' + esc(x.author || "") + '" placeholder="Chi ha creato la ricetta" autocomplete="off"></label>' + authorsDatalist() +
      '<label class="field"><span>Link d\'origine</span><input id="ed-link" type="url" inputmode="url" autocomplete="off" spellcheck="false" value="' + esc(x.link || "") + '" placeholder="https://…"></label>' +
      '<div class="row3"><label class="field"><span>Portata</span><select id="ed-course">' + opts(L.COURSES, x.course) + "</select></label>" +
      '<label class="field"><span>Porzioni</span><input id="ed-serv" inputmode="numeric" value="' + num(x.servings) + '"></label></div>' +
      '<div class="row2"><label class="field"><span>Preparazione (min)</span><input id="ed-prep" inputmode="numeric" value="' + num(x.prepMin) + '"></label>' +
      '<label class="field"><span>Cottura (min)</span><input id="ed-cook" inputmode="numeric" value="' + num(x.cookMin) + '"></label></div>' +
      '<h2>Ingredienti</h2><div class="ed-groups" id="ed-groups"></div><button type="button" class="btn add-row" data-act="group-add">' + icon("plus") + "Aggiungi preparazione</button>" +
      '<h2>Preparazione</h2><div class="ed-list" id="ed-steps"></div><button type="button" class="btn add-row" data-act="step-add">' + icon("plus") + "Aggiungi passaggio</button>" +
      '<h2>Valori per porzione</h2><div class="nut-grid">' +
      '<label class="field"><span>kcal</span><input id="ed-kcal" inputmode="numeric" value="' + num(n.kcal) + '"></label>' +
      '<label class="field"><span>Proteine g</span><input id="ed-pro" inputmode="numeric" value="' + num(n.protein) + '"></label>' +
      '<label class="field"><span>Carboidrati g</span><input id="ed-carb" inputmode="numeric" value="' + num(n.carbs) + '"></label>' +
      '<label class="field"><span>Grassi g</span><input id="ed-fat" inputmode="numeric" value="' + num(n.fat) + '"></label>' +
      '<label class="field"><span>Zuccheri g</span><input id="ed-sug" inputmode="numeric" value="' + num(n.sugars) + '"></label>' +
      '<label class="field"><span>Fibre g</span><input id="ed-fib" inputmode="numeric" value="' + num(n.fiber) + '"></label>' +
      '<label class="field"><span>Sale g</span><input id="ed-salt" inputmode="decimal" value="' + (n.salt == null ? "" : esc(String(n.salt).replace(".", ","))) + '"></label></div>' +
      '<label class="field"><span>Note</span><textarea id="ed-notes" rows="3">' + esc(x.notes) + "</textarea></label>" +
      (r ? '<button type="button" class="btn danger ed-del" data-act="delete">' + icon("trash") + "Elimina ricetta</button>" : "") +
      '<div class="ed-bar"><button type="button" class="btn" data-act="cancel">Annulla</button><button type="button" class="btn primary" data-act="save">' + icon("check") + "Salva</button></div></form>";
    const groups = L.groupIngredients(x.ingredients);
    $("#ed-groups").innerHTML = (groups.length ? groups : [{ name: "", items: [] }]).map(groupBlockHTML).join("");
    $("#ed-steps").innerHTML = (x.steps.length ? x.steps : [""]).map(stepRowHTML).join("");
    renumberSteps();
    renderEditorPhoto();
    $("#editor").addEventListener("submit", (e) => e.preventDefault());
  }

  function renderEditorPhoto() {
    const box = $("#ed-photo");
    if (!box) return;
    if (!state.can.photos) {
      box.hidden = true;
      return;
    }
    const course = ($("#ed-course") || {}).value || "Altro";
    const src = editor.photoId ? editor.photoUrl || photoSrc(editor.photoId) : "";
    box.innerHTML =
      '<div class="art c-' + slug(course) + '">' + artSvg(course) + (src ? '<img data-photo src="' + esc(src) + '" alt="">' : "") + "</div>" +
      '<div class="ed-photo-btns"><label class="btn">' + icon("image") + (editor.photoId ? "Cambia foto" : "Aggiungi foto") +
      '<input type="file" id="ed-photo-file" accept="image/*" class="sr"></label>' +
      (editor.photoId ? '<button type="button" class="btn danger" data-act="photo-remove">Togli foto</button>' : "") + "</div>";
    wirePhotos(box);
    $("#ed-photo-file").addEventListener("change", (e) => onPhotoPicked(e.target.files && e.target.files[0]));
  }

  function loadImg(file) {
    return new Promise((resolve, reject) => {
      const u = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => {
        URL.revokeObjectURL(u);
        reject(new Error("image"));
      };
      img.src = u;
    });
  }
  function canvasBlob(c, q) {
    return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error("blob"))), "image/jpeg", q));
  }
  async function toJpeg(file, max, q) {
    const img = await loadImg(file);
    const s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.naturalWidth * s));
    c.height = Math.max(1, Math.round(img.naturalHeight * s));
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    URL.revokeObjectURL(img.src);
    return canvasBlob(c, q);
  }

  async function onPhotoPicked(file) {
    if (!file || !assets) return;
    const box = $("#ed-photo");
    box.classList.add("busy");
    try {
      const blob = await toJpeg(file, 1280, 0.82);
      const res = await assets.upload(blob, { type: "image/jpeg" });
      editor.uploaded.push(res.id);
      editor.photoId = res.id;
      editor.photoUrl = res.url;
    } catch (e) {
      const code = e && e.code;
      toast(code === "too_large" ? "La foto è troppo grande." : code === "quota_or_state" ? "Spazio per le foto esaurito." : "Non sono riuscito a caricare la foto.");
    }
    box.classList.remove("busy");
    renderEditorPhoto();
  }

  function collectEditor() {
    const val = (s) => $(s).value;
    return {
      title: val("#ed-title"), author: val("#ed-author"), course: val("#ed-course"), servings: val("#ed-serv"), prepMin: val("#ed-prep"), cookMin: val("#ed-cook"),
      ingredients: $$(".ed-group").flatMap((block) => {
        const group = $(".ed-group-name", block).value;
        return $$(".ed-ing", block).map((row) => ({
          qty: $(".ed-qty", row).value, unit: $(".ed-unit", row).value, name: $(".ed-name", row).value, note: $(".ed-note", row).value, aisle: $(".ed-aisle", row).value, group: group,
        }));
      }),
      steps: $$(".ed-step-t").map((t) => t.value),
      nutrition: { kcal: val("#ed-kcal"), protein: val("#ed-pro"), carbs: val("#ed-carb"), fat: val("#ed-fat"), sugars: val("#ed-sug"), fiber: val("#ed-fib"), salt: val("#ed-salt") },
      notes: val("#ed-notes"),
      link: val("#ed-link"),
    };
  }

  async function saveEditor(btn) {
    const raw = collectEditor();
    if (!raw.title.trim()) {
      $("#ed-title").focus();
      toast("Scrivi un titolo per la ricetta.");
      return;
    }
    const old = editor.id ? rec(editor.id) : null;
    const id = editor.id || L.newId("r");
    const now = Date.now();
    const r = L.normalizeRecipe(
      Object.assign(raw, {
        photoId: editor.photoId, favorite: !!(old && old.favorite), rating: old ? old.rating : 0, source: old ? old.source : "manuale",
        sourceText: old ? old.sourceText : "", createdAt: old ? old.createdAt : now,
      }),
      now
    );
    const sameNutri = JSON.stringify(r.nutrition) === JSON.stringify(old ? old.nutrition || null : null);
    r.nutritionSource = sameNutri && old ? old.nutritionSource || "stima" : "manuale";
    delete r.id;
    btn.disabled = true;
    state.recipes.set(id, sane(id, r));
    const ok = await writeDoc("ricette/" + id, r);
    btn.disabled = false;
    if (!ok) {
      if (old) state.recipes.set(id, old);
      else state.recipes.delete(id);
      return;
    }
    const drop = editor.uploaded.filter((a) => a !== editor.photoId);
    if (editor.origPhotoId && editor.origPhotoId !== editor.photoId) drop.push(editor.origPhotoId);
    editor.mounted = false;
    go("r-" + id);
    toast(old ? "Modifiche salvate." : "Ricetta salvata.");
    if (assets) for (const a of drop) assets.delete(a).catch(() => {});
  }

  function cancelEditor() {
    if (assets) for (const a of editor.uploaded) assets.delete(a).catch(() => {});
    editor.uploaded = [];
    editor.mounted = false;
    go(editor.id ? "r-" + editor.id : "ricette");
  }

  async function deleteRecipe() {
    const r = rec(editor.id);
    if (!r) return cancelEditor();
    if (!(await confirmSheet("Eliminare “" + r.title + "”? Non si può annullare.", "Elimina"))) return;
    try {
      await db.doc("ricette/" + r.id).delete();
    } catch (e) {
      writeFailed(e);
      return;
    }
    state.recipes.delete(r.id);
    const photos = editor.uploaded.concat(editor.origPhotoId ? [editor.origPhotoId] : []);
    editor.mounted = false;
    go("ricette");
    toast("Ricetta eliminata.");
    if (assets) for (const a of photos) assets.delete(a).catch(() => {});
  }

  // ---------- import: Claude's answer, pasted -> saved recipe ----------
  // What is typed in the box lives here, so a trip to another page does not lose it.
  const imp = { busy: false, text: "" };
  const IMP = {
    notClaude: "Non trovo una ricetta di Claude in quello che hai incollato. Chiedi a Claude di trascriverla per Mestolo e copia tutta la sua risposta.",
    denied: "Non riesco a leggere gli appunti: tieni premuto nel riquadro qui sotto, scegli Incolla e poi tocca Salva la ricetta.",
    clipEmpty: "Gli appunti sono vuoti: copia prima la risposta di Claude.",
    boxEmpty: "Incolla prima la risposta di Claude.",
    noContent: "Nella risposta di Claude non ci sono ingredienti né passaggi: chiedigli di riprovare.",
  };

  // ---------- settings: Gemini, backup and app version ----------
  function mountSettings() {
    const cur = settings ? settings.get() : null;
    view.innerHTML =
      '<header class="band"><div class="wrap"><h1>Impostazioni</h1><p class="band-sub">Gemini, il backup delle ricette e la versione dell\'app.</p></div></header>' +
      '<div class="wrap"><div class="settings">' +
      (cur
        ? '<section class="sec"><h2>Importazione con Gemini</h2>' +
          '<p class="hint">Gemini trascrive le ricette che condividi da YouTube, Instagram, Facebook e dai siti. La chiave si crea gratis in Google AI Studio. Le chiavi restano su questo telefono e non finiscono mai nei backup.</p>' +
          '<label class="field"><span>Chiave di Gemini</span><input id="set-key" type="password" autocomplete="off" spellcheck="false" value="' + esc(cur.key) + '"></label>' +
          '<label class="field"><span>Chiave per YouTube (facoltativa)</span><input id="set-yt" type="password" autocomplete="off" spellcheck="false" value="' + esc(cur.youtube) + '"></label>' +
          '<p class="hint">Con questa chiave Mestolo legge anche titolo e descrizione dei video di YouTube. Si crea nella console di Google Cloud.</p>' +
          '<label class="field"><span>Indirizzo del ponte</span><input id="set-ponte" type="url" inputmode="url" autocomplete="off" spellcheck="false" placeholder="https://…" value="' + esc(cur.ponte) + '"></label>' +
          '<p class="hint">Il ponte legge le pagine dei siti di ricette.</p>' +
          '<div class="set-actions"><button class="btn" data-act="settings-save">' + icon("check") + 'Salva</button><button class="btn primary" data-act="key-test">Prova</button></div>' +
          '<p id="set-out" class="hint" role="status"></p></section>'
        : "") +
      (backup
        ? '<section class="sec"><h2>Backup</h2><p id="set-backup">' + esc(lastBackupText()) + "</p>" +
          '<p class="hint">Il file contiene ricette, piani, spesa e foto. Salvalo su Drive dal menu che si apre.</p>' +
          '<div class="set-actions"><button class="btn primary" data-act="backup-export">Esporta backup</button>' +
          '<label class="btn">Ripristina backup<input id="set-restore" type="file" accept=".json,.txt,application/json,text/plain" class="sr"></label></div>' +
          '<p id="set-backup-out" class="hint" role="status"></p></section>'
        : "") +
      '<section class="sec"><h2>App</h2><p id="set-version">Versione ' + esc(window.MESTOLO_VERSION || "di sviluppo") + "</p>" +
      '<p id="set-storage" class="hint">Archiviazione protetta: controllo…</p></section></div></div>';
    const picker = $("#set-restore");
    if (picker) picker.addEventListener("change", (e) => restoreBackup(e.target.files && e.target.files[0]));
    const storage = navigator.storage && navigator.storage.persisted ? navigator.storage.persisted() : Promise.resolve(false);
    storage.then(
      (yes) => {
        const el = $("#set-storage");
        if (el) el.textContent = yes ? "Archiviazione protetta: sì. Chrome non cancella i dati di Mestolo per fare spazio." : "Archiviazione protetta: no. Se il telefono resta senza spazio Chrome potrebbe cancellare i dati: tieni un backup.";
      },
      () => {}
    );
  }
  function saveSettings(announce) {
    if (!settings) return;
    settings.set({ key: $("#set-key").value.trim(), youtube: $("#set-yt").value.trim(), ponte: $("#set-ponte").value.trim() });
    if (announce) $("#set-out").textContent = "Salvato su questo telefono.";
  }

  // The bridge answers {ok, …} for any address it is asked to read.
  async function ponteGet(base, target, ms, signal) {
    const u = new URL(base);
    u.searchParams.set("url", target);
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), ms || 20000);
    const stop = () => ctl.abort();
    if (signal) signal.addEventListener("abort", stop, { once: true });
    try {
      const res = await fetch(u.href, { signal: ctl.signal });
      const data = await res.json().catch(() => null);
      if (!data || typeof data.ok !== "boolean") throw Object.assign(new Error("not the bridge"), { status: res.status });
      return data;
    } finally {
      clearTimeout(t);
      if (signal) signal.removeEventListener("abort", stop);
    }
  }

  // The line of "Prova" for the key for YouTube: what to fix, from the code Google answered.
  function youtubeLine(yt) {
    if (yt.ok) return "Descrizioni di YouTube: attive.";
    if (yt.missing) return "Descrizioni di YouTube: non attive. Per averle aggiungi la chiave per YouTube.";
    if (!yt.google) return "Descrizioni di YouTube: non riesco a raggiungere Google, controlla la connessione.";
    const g = yt.google;
    const fix = /\bSERVICE_DISABLED\b/.test(g)
      ? "Attiva la YouTube Data API v3 nel progetto della chiave per YouTube."
      : /\bAPI_KEY_SERVICE_BLOCKED\b/.test(g)
        ? "La chiave per YouTube è limitata ad altre API: consenti anche la YouTube Data API v3."
        : /^40[01]\b/.test(g)
          ? "La chiave per YouTube non è valida: copiala di nuovo dalla console di Google Cloud."
          : "La chiave per YouTube non funziona.";
    return "Descrizioni di YouTube: non attive. " + fix + " (Google: " + g + ")";
  }

  async function testKey() {
    if (!settings) return;
    saveSettings(false);
    const out = $("#set-out");
    out.textContent = "Provo la chiave…";
    const lines = [];
    try {
      if (!sample) throw { code: "failed" };
      const r = await sample.ping();
      lines.push("La chiave funziona: risponde " + r.model + ".");
    } catch (e) {
      const code = e && e.code;
      // What Google answered goes after the sentence, so a screenshot says what went wrong.
      const said = code === "network" ? " (nessuna risposta da Google)" : e && e.google ? " (Google: " + e.google + ")" : "";
      lines.push(
        (code === "no_key" ? "Incolla prima la chiave." :
        code === "bad_key" ? "La chiave non è valida: copiala di nuovo da Google AI Studio." :
        code === "rate_limited" ? "La chiave funziona, ma per oggi le richieste gratuite sono finite." :
        code === "network" ? "Non riesco a raggiungere Gemini: controlla la connessione." :
        "Gemini non risponde: riprova tra qualche minuto.") + (code === "no_key" ? "" : said)
      );
    }
    // The key for YouTube is its own: it is tried whatever the Gemini key answered.
    if (sample) lines.push(youtubeLine(await sample.youtubeOk()));
    const ponte = settings.get().ponte;
    if (!ponte) lines.push("Senza l'indirizzo del ponte i link dei siti non si leggono.");
    else {
      lines.push(
        await ponteGet(ponte, "https://www.example.com/", 15000).then(
          () => "Il ponte risponde.",
          (e) => "Il ponte non risponde: controlla l'indirizzo." + (e && e.status ? " (risposta " + e.status + ")" : " (nessuna risposta)")
        )
      );
    }
    if ($("#set-out") === out) out.textContent = lines.join("\n");
  }

  // ---------- backup: one file with everything, a reminder after a week ----------
  const BACKUP_KEY = "mestolo-last-backup";
  function lastBackupDays() {
    let t = 0;
    try {
      t = Number(localStorage.getItem(BACKUP_KEY)) || 0;
    } catch (e) {
      t = 0;
    }
    return t ? Math.floor((Date.now() - t) / 86400000) : null;
  }
  function lastBackupText() {
    const d = lastBackupDays();
    return "Ultimo backup: " + (d == null ? "mai" : d === 0 ? "oggi" : d === 1 ? "ieri" : d + " giorni fa");
  }
  function nagHTML() {
    const d = lastBackupDays();
    if (!backup || !state.can.write || !state.recipes.size || (d != null && d < 7)) return "";
    return '<div class="nag"><span>' + esc(lastBackupText()) + '</span><button type="button" class="btn sm" data-act="backup-export">Esporta</button></div>';
  }
  async function exportBackup() {
    if (!backup) return;
    const out = $("#set-backup-out");
    const say = (msg) => (out ? (out.textContent = msg) : toast(msg));
    if (out) out.textContent = "Preparo il file…";
    try {
      const b = await backup.export();
      // Chrome shares only some file types: plain text yes, JSON no. The content is the same JSON.
      const shareName = b.name.replace(/\.json$/, ".txt");
      const file = new File([b.blob], shareName, { type: "text/plain" });
      let shared = false;
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: shareName });
          shared = true;
        } catch (e) {
          if (e && e.name === "AbortError") {
            say("Backup annullato.");
            return;
          }
        }
      }
      if (!shared) {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(b.blob);
        a.download = b.name;
        document.body.append(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 30000);
      }
      try {
        localStorage.setItem(BACKUP_KEY, String(Date.now()));
      } catch (e) {
        /* the reminder will simply come back */
      }
      say(shared ? "Backup condiviso: " + shareName + "." : "Il backup è in Download: " + b.name + ". Da lì puoi caricarlo su Drive.");
      const last = $("#set-backup");
      if (last) last.textContent = lastBackupText();
      const nag = $("#backup-nag");
      if (nag) nag.innerHTML = nagHTML();
    } catch (e) {
      if (out) out.textContent = "Non sono riuscito a preparare il backup.";
      else toast("Non sono riuscito a preparare il backup.");
    }
  }
  async function restoreBackup(file) {
    const out = $("#set-backup-out");
    const picker = $("#set-restore");
    if (!file || !backup) return;
    const text = await file.text();
    if (picker) picker.value = "";
    const v = backup.validate(text);
    if (!v.ok) return (out.textContent = v.error);
    if (state.recipes.size && !(await confirmSheet("Il ripristino sostituisce tutte le ricette di questo telefono con quelle del backup.", "Ripristina"))) return;
    out.textContent = "Ripristino…";
    try {
      const n = await backup.restore(text);
      out.textContent = "Ripristinate " + n.recipes + " ricette e " + n.photos + " foto.";
    } catch (e) {
      out.textContent = (e && e.message) || "Il ripristino non è riuscito: i dati del telefono sono rimasti come prima.";
    }
  }

  function mountImport() {
    const intro =
      '<header class="band"><div class="wrap"><h1>Importa una ricetta</h1><p class="band-sub">Manda a Claude il testo o gli screenshot della ricetta, copia la sua risposta e incollala qui. Se qualcosa non torna, la correggi con Modifica.</p></div></header>';
    if (state.mode === "loading") {
      view.innerHTML = intro + '<div class="wrap"><p class="hint pad-t">Un attimo…</p></div>';
      return;
    }
    view.innerHTML =
      intro + '<div class="wrap"><div class="imp" id="imp">' +
      '<p class="imp-shares" id="imp-shares" hidden></p>' +
      '<button class="btn primary wide" data-act="imp-paste">' + icon("paste") + "Incolla la ricetta di Claude</button>" +
      '<p class="hint">La prima volta Chrome ti chiede il permesso di leggere gli appunti.</p>' +
      '<p class="imp-err" id="imp-err" role="alert" hidden></p>' +
      '<label class="field"><span>Oppure incolla qui la risposta</span><textarea id="imp-text" rows="6" placeholder="Tieni premuto e scegli Incolla"></textarea></label>' +
      '<button class="btn" data-act="imp-save">' + icon("check") + "Salva la ricetta</button>" +
      '<p class="hint">Preferisci scriverla tu? <a class="link" href="#nuova">Scrivi a mano</a></p></div></div>';
    const box = $("#imp-text");
    box.value = imp.text;
    box.addEventListener("input", () => (imp.text = box.value));
    if (inbox) {
      inbox.list().then(
        (list) => {
          const n = mergeShares(list).items.length;
          const el = $("#imp-shares");
          if (!el || !n) return;
          el.innerHTML =
            esc(n === 1 ? "Hai 1 condivisione in attesa." : "Hai " + n + " condivisioni in attesa.") + ' <a class="link" href="#condividi">Vai alle condivisioni</a>';
          el.hidden = false;
        },
        () => {}
      );
    }
  }

  function impErr(msg) {
    const el = $("#imp-err");
    if (!el) return;
    el.textContent = msg || "";
    el.hidden = !msg;
  }

  // The button reads what was copied in Claude. Chrome asks for permission the first time; refused,
  // or with no Clipboard API, the answer goes in the box with a long press.
  async function pasteClaude() {
    if (imp.busy) return;
    imp.busy = true;
    try {
      let text;
      try {
        if (!navigator.clipboard || typeof navigator.clipboard.readText !== "function") throw new Error("no clipboard");
        text = await navigator.clipboard.readText();
      } catch (e) {
        // Once blocked, Chrome does not ask again: an answer already pasted in the box is the one meant.
        const box = $("#imp-text");
        if (box && box.value.trim()) return await saveClaude(box.value, IMP.boxEmpty);
        impErr(IMP.denied);
        if (box) box.focus();
        return;
      }
      await saveClaude(text, IMP.clipEmpty);
    } finally {
      imp.busy = false;
    }
  }
  async function saveFromBox() {
    if (imp.busy) return;
    imp.busy = true;
    try {
      const box = $("#imp-text");
      await saveClaude(box ? box.value : "", IMP.boxEmpty);
    } finally {
      imp.busy = false;
    }
  }

  // The same title and the same ingredients: most likely the clipboard still holds an answer pasted before.
  function recipeKey(x) {
    const names = (Array.isArray(x.ingredients) ? x.ingredients : []).map((i) => L.normText((i && i.name) || "")).filter(Boolean).sort();
    return L.normText(x.title || "") + "|" + names.join(",");
  }
  function alreadySaved(r) {
    const k = recipeKey(r);
    for (const x of state.recipes.values()) if (recipeKey(x) === k) return true;
    return false;
  }

  // A transcribed recipe (Claude's pasted answer, see L.readyRecipe, or Gemini's reading of a share)
  // becomes a recipe with the usual rules: calories from the ingredients when the answer gives their
  // values, the transcriber's own estimate otherwise. Returns the new id, or null when the person chose
  // not to save again a recipe already in the book. Throws {code: "no_content"} when there are neither
  // ingredients nor steps, {code: "write_failed"} when the phone could not save it (already said).
  async function saveRecipe(out, meta) {
    const now = Date.now();
    const r = L.normalizeRecipe(
      Object.assign({}, out, { source: meta.source, sourceText: meta.sourceText || "", link: meta.link || "", favorite: false, rating: 0, photoId: null, createdAt: now }),
      now
    );
    const rawIngs = [].concat(Array.isArray(out.ingredients) ? out.ingredients : [], Array.isArray(out.ingredientGroups) ? out.ingredientGroups : []);
    const calc = L.computeNutrition(r.ingredients, rawIngs, r.servings);
    if (calc) r.nutrition = calc;
    r.nutritionSource = calc ? "calcolate" : "stima";
    delete r.id;
    if (!r.ingredients.length && !r.steps.length) throw { code: "no_content" };
    if (alreadySaved(r) && !(await confirmSheet("Questa ricetta è già nel ricettario. La salvo di nuovo?", "Salva di nuovo"))) return null;
    const id = L.newId("r");
    state.recipes.set(id, sane(id, r));
    if (!(await writeDoc("ricette/" + id, r))) {
      state.recipes.delete(id);
      throw { code: "write_failed" };
    }
    return id;
  }

  async function saveClaude(text, empty) {
    if (!String(text == null ? "" : text).trim()) return impErr(empty);
    const out = L.readyRecipe(text);
    if (!out) return impErr(IMP.notClaude);
    if (out.error) return impErr(String(out.error).slice(0, 300));
    impErr("");
    let id = null;
    try {
      id = await saveRecipe(out, { source: "claude", sourceText: "", link: "" });
    } catch (e) {
      if (e && e.code === "no_content") impErr(IMP.noContent);
      return;
    }
    if (!id) return;
    imp.text = "";
    go("r-" + id);
    toast(SAVED_MSG);
  }

  // ---------- shares: what other apps send to Mestolo, transcribed by Gemini ----------
  const MS = window.MestoloShare;
  const RULES = window.MestoloRules;
  const SAVED_MSG = "Ricetta salvata. Se qualcosa non torna, tocca Modifica.";
  // items: what waits in the inbox, oldest first, each with the state of its last try, kept in the inbox
  // (it.state: the message, whether it asked for more, whether to leave the video out); live: what the
  // screen says while Gemini works on a share; working: that share, ctl stops it; addTo: the share the
  // picked files join; urls: the thumbnails' addresses, per share.
  const share = { items: [], loaded: false, loading: false, running: false, working: null, ctl: null, live: new Map(), addTo: null, urls: new Map() };
  const SHARE_TXT = {
    waitInstagram:
      "Da Instagram il link da solo non basta. Scarica il reel (Condividi, poi Scarica) e condividilo con Mestolo, oppure condividi gli screenshot della descrizione: si aggiungono qui.",
    waitFacebook: "Da Facebook il link da solo non basta. Condividi con Mestolo gli screenshot della descrizione, o il video se l'hai scaricato: si aggiungono qui.",
    queued: "In coda.",
    page: "Leggo la pagina…",
    watching: "Gemini sta guardando il video…",
    reading: "Gemini sta leggendo la ricetta…",
    offline: "Serve la rete per trascrivere: tocca Trascrivi quando torna.",
    readOnly: "In sola lettura Mestolo non può salvare ricette.",
    empty: "Niente da trascrivere. Condividi una ricetta da YouTube, Instagram, Facebook, Chrome o dalla Galleria e scegli Mestolo.",
  };
  const SHARE_ERR = {
    no_key: "Per trascrivere serve la chiave di Gemini: incollala nelle Impostazioni.",
    bad_key: "La chiave di Gemini non è valida: controllala nelle Impostazioni.",
    usage_limit: "Per oggi le richieste gratuite a Gemini sono finite: riprova domani.",
    rate_limited: "Troppe richieste ravvicinate: aspetta un momento e tocca Trascrivi.",
    busy: "Gemini è sovraccarico: riprova tra qualche minuto.",
    network: "Non riesco a raggiungere Gemini: controlla la connessione e tocca Trascrivi.",
    refused: "Gemini non ha voluto trascrivere questo contenuto.",
    video_too_big: "Il video è troppo grande per Gemini da qui: condividi gli screenshot della descrizione.",
    bad_model: "Il modello di Gemini non c'è più: tocca Prova nelle Impostazioni.",
    no_ponte: "Per leggere i siti serve l'indirizzo del ponte nelle Impostazioni.",
    page_failed: "Non riesco a leggere questa pagina: condividi uno screenshot della ricetta.",
    not_mestolo: "Gemini ha risposto in un modo che Mestolo non capisce. Riprova.",
    no_content: "Non ho trovato ingredienti né passaggi.",
    cancelled: "Trascrizione fermata.",
    failed: "La trascrizione non è riuscita. Riprova tra poco.",
  };
  // Errors that would stop the next shares the same way: the queue waits for «Trascrivi».
  const SHARE_STOP = ["no_key", "bad_key", "bad_model", "rate_limited", "busy", "network"];
  const SHARE_SETTINGS = ["no_key", "bad_key", "bad_model", "no_ponte"];
  // Errors whose message asks for more: what is shared next without a link, within 30 minutes, joins the share.
  const SHARE_MORE = ["video_too_big", "page_failed", "gemini_error", "no_content"];
  const failedShare = (it) => !!(it.state && it.state.text);
  // A share Gemini can work on now: it has what it needs, and it has not failed since its last «Trascrivi».
  const runnable = (it) => !MS.needsMore(it) && !failedShare(it);

  // What the inbox holds once a link waiting for more has taken what came within 30 minutes after it.
  function mergeShares(list) {
    const items = [];
    const changed = new Set();
    const gone = [];
    for (const it of list.slice().sort((a, b) => a.at - b.at)) {
      let host = -1;
      for (let i = items.length - 1; i >= 0; i--) {
        if (MS.canMerge(items[i], it)) {
          host = i;
          break;
        }
      }
      if (host < 0) items.push(it);
      else {
        items[host] = MS.merge(items[host], it);
        changed.add(items[host].id);
        gone.push(it.id);
      }
    }
    return { items: items, changed: changed, gone: gone };
  }

  function mountShares() {
    view.innerHTML =
      '<header class="band"><div class="wrap"><h1>Condivisa con Mestolo</h1><p class="band-sub">Quello che condividi da YouTube, Instagram, Facebook, dai siti e dalla Galleria diventa una ricetta: la trascrive Gemini.</p></div></header>' +
      '<div class="wrap"><div class="share" id="share"></div><input id="share-file" type="file" accept="image/*,video/*" multiple class="sr" tabindex="-1" aria-hidden="true"></div>';
    $("#share-file").addEventListener("change", (e) => {
      const files = Array.from(e.target.files || []);
      e.target.value = "";
      addToShare(share.addTo, files);
    });
    renderShares();
    if (state.mode === "ready" && !share.running) loadShares();
  }

  async function loadShares() {
    if (share.loading) return;
    share.loading = true;
    let items = [];
    try {
      if (inbox) {
        const m = mergeShares(await inbox.list().catch(() => []));
        // The joined share is saved before the parts it took are removed: a stop in between repeats, never loses.
        for (const id of m.changed) await inbox.save(m.items.find((x) => x.id === id)).catch(() => {});
        for (const id of m.gone) await inbox.remove(id).catch(() => {});
        items = m.items;
      }
    } finally {
      share.loading = false;
    }
    share.items = items;
    share.loaded = true;
    for (const id of Array.from(share.live.keys())) if (!items.some((x) => x.id === id)) share.live.delete(id);
    for (const id of Array.from(share.urls.keys())) if (!items.some((x) => x.id === id)) dropUrls(id);
    renderShares();
    runShares();
  }

  function shareSource(it, p) {
    if (p.kind === "youtube") return "YouTube";
    if (p.kind === "instagram") return "Instagram";
    if (p.kind === "facebook") return "Facebook";
    if (p.link) {
      let host = "";
      try {
        host = new URL(p.link).hostname.replace(/^www\./, "");
      } catch (e) {
        host = "";
      }
      if (host) return host === "share.google" ? "Google" : host;
    }
    return it.files.length ? "Galleria" : "Testo";
  }

  function fileSize(n) {
    return n < 1048576 ? Math.max(1, Math.round(n / 1024)) + " KB" : String(Math.round(n / 104857.6) / 10).replace(".", ",") + " MB";
  }
  function thumbUrl(id, blob) {
    let urls = share.urls.get(id);
    if (!urls) share.urls.set(id, (urls = new Map()));
    if (!urls.has(blob)) urls.set(blob, URL.createObjectURL(blob));
    return urls.get(blob);
  }
  function dropUrls(id) {
    const urls = share.urls.get(id);
    if (urls) for (const u of urls.values()) URL.revokeObjectURL(u);
    share.urls.delete(id);
  }

  // What arrived: the words (or the title, or the link), the images in small, each video with its name and size.
  function shareWhat(it, p) {
    const one = (s) => String(s || "").replace(/\s+/g, " ").trim();
    let main = one(it.title) || one(p.words) || p.link || "";
    if (main.length > 160) main = main.slice(0, 159) + "…";
    const images = it.files.filter((f) => /^image\//i.test(f.type) && f.blob);
    const videos = it.files.filter((f) => /^video\//i.test(f.type));
    const left = it.state && it.state.noVideo ? ": troppo grande, resta fuori" : "";
    const shown = images.slice(0, 6).map((f) => '<img class="share-thumb" alt="" src="' + esc(thumbUrl(it.id, f.blob)) + '">').join("");
    return (
      esc(main) +
      (images.length ? '<span class="share-thumbs">' + shown + (images.length > 6 ? '<span class="share-more">+' + (images.length - 6) + "</span>" : "") + "</span>" : "") +
      (videos.length
        ? '<span class="share-files">' + videos.map((f) => esc((f.name || "video") + " (" + fileSize(f.size || (f.blob && f.blob.size) || 0) + ")" + left)).join("<br>") + "</span>"
        : "")
    );
  }
  function shareState(it) {
    const live = share.live.get(it.id);
    if (live) return live;
    if (failedShare(it)) return { text: it.state.text, kind: "error", settings: !!it.state.settings };
    if (MS.needsMore(it)) return { text: MS.parse(it).kind === "facebook" ? SHARE_TXT.waitFacebook : SHARE_TXT.waitInstagram, kind: "wait" };
    return { text: SHARE_TXT.queued, kind: "queued" };
  }

  function renderShares() {
    const box = $("#share");
    if (!box) return;
    if (!share.loaded) {
      box.innerHTML = '<p class="hint pad-t">Un attimo…</p>';
      return;
    }
    if (!share.items.length) {
      box.innerHTML = '<p class="hint pad-t">' + esc(SHARE_TXT.empty) + "</p>";
      return;
    }
    box.innerHTML = share.items
      .map((it) => {
        const p = MS.parse(it);
        const st = shareState(it);
        const working = share.working === it.id;
        const id = esc(it.id);
        return (
          '<article class="share-item" data-id="' + id + '"><p class="share-src">' + esc(shareSource(it, p)) + "</p>" +
          '<p class="share-what">' + shareWhat(it, p) + "</p>" +
          '<p class="share-state' + (st.kind === "error" ? " err" : st.kind === "work" ? " work" : "") + '" role="status">' + esc(st.text) + "</p>" +
          '<div class="share-actions">' +
          (!working && st.kind !== "wait" && state.can.write ? '<button type="button" class="btn primary" data-act="share-go" data-id="' + id + '">Trascrivi</button>' : "") +
          (st.settings ? '<a class="btn" href="#impostazioni">Apri le Impostazioni</a>' : "") +
          (!working ? '<button type="button" class="btn" data-act="share-add" data-id="' + id + '">' + icon("plus") + "Aggiungi screenshot o video</button>" : "") +
          '<button type="button" class="btn" data-act="share-cancel" data-id="' + id + '">Annulla</button></div></article>'
        );
      })
      .join("");
  }

  // One share at a time, oldest first; first: the share «Trascrivi» was tapped on. A share that failed
  // waits for its «Trascrivi», even after the app reopens; one that waits for more is skipped.
  async function runShares(first) {
    if (share.running || !share.loaded) return;
    share.running = true;
    try {
      let pick = first;
      for (;;) {
        const it = (pick && share.items.find((x) => x.id === pick && runnable(x))) || share.items.find(runnable);
        pick = null;
        if (!it) break;
        if ((await transcribeShare(it)) === "stop") break;
      }
    } finally {
      share.running = false;
    }
  }

  // The state after a try stays with the share, in the inbox; null clears it.
  async function keepState(id, st) {
    share.items = share.items.map((x) => (x.id === id ? Object.assign({}, x, { state: st }) : x));
    if (inbox && inbox.setState) await inbox.setState(id, st).catch(() => {});
  }

  async function transcribeShare(it) {
    const say = (text, kind) => {
      share.live.set(it.id, { text: text, kind: kind });
      renderShares();
    };
    // After «video too big» the video is left out of every later try of this share.
    const noVideo = !!(it.state && it.state.noVideo);
    const failure = (text, extra) => Object.assign({ text: text, at: Date.now() }, noVideo ? { noVideo: true } : {}, extra);
    if (!state.can.write) {
      say(SHARE_TXT.readOnly, "error");
      return "stop";
    }
    if (!navigator.onLine) {
      await keepState(it.id, failure(SHARE_TXT.offline, {}));
      renderShares();
      return "stop";
    }
    const p = MS.parse(it);
    const ctl = new AbortController();
    share.working = it.id;
    share.ctl = ctl;
    try {
      const s = settings ? settings.get() : { key: "" };
      if (!sample) throw { code: "failed" };
      if (!s.key) throw { code: "no_key" };
      const images = it.files.filter((f) => /^image\//i.test(f.type)).map((f) => f.blob);
      const video = noVideo ? null : it.files.find((f) => /^video\//i.test(f.type));
      const yid = p.kind === "youtube" ? MS.youtubeId(p.link) : null;
      const site = p.kind === "sito" && !images.length && !video;
      // Without the video, a link of Instagram or Facebook alone gives Gemini nothing to read.
      if (noVideo && !images.length && !p.words && !yid && !site) throw { code: "video_too_big" };
      const material = { text: p.words, link: p.link || "", page: null, youtube: null, images: 0, video: false };
      const op = {
        signal: ctl.signal,
        onRetry: (r) => say("Gemini è molto occupato: riprovo tra poco… (tentativo " + r.attempt + " di " + r.of + ")", "work"),
        onModel: (m) => say("Le richieste di oggi di " + s.model + " sono finite: uso " + m + ".", "work"),
      };
      say(yid || video ? SHARE_TXT.watching : site ? SHARE_TXT.page : SHARE_TXT.reading, "work");
      if (yid) {
        op.youtube = "https://www.youtube.com/watch?v=" + yid;
        material.video = true;
        material.youtube = await sample.youtubeInfo(yid, ctl.signal);
      } else if (site) {
        material.page = await readPage(p.link, s.ponte, ctl.signal);
        say(SHARE_TXT.reading, "work");
      }
      if (images.length) {
        op.images = await screenshotBlobs(images, sample.limits().images);
        material.images = op.images.length;
      }
      if (video) {
        op.video = video.blob;
        material.video = true;
      }
      if (ctl.signal.aborted) throw { code: "cancelled" };
      const result = await sample.json(RULES.appPrompt(material), op);
      const out = L.readyRecipe(JSON.stringify(result));
      if (!out) throw { code: "not_mestolo" };
      if (out.error) throw { code: "gemini_error", text: String(out.error).slice(0, 300) };
      const id = await saveRecipe(out, { source: "gemini", sourceText: p.words, link: p.link || "" });
      if (inbox) await inbox.remove(it.id).catch(() => {});
      share.items = share.items.filter((x) => x.id !== it.id);
      share.live.delete(it.id);
      dropUrls(it.id);
      if (id) {
        // The recipe opens when nothing else can be transcribed now (a link waiting for its video does not count).
        if (state.route === "condividi" && !share.items.some(runnable)) go("r-" + id);
        toast(SAVED_MSG);
      }
      return "saved";
    } catch (e) {
      const code = e && e.code;
      const offline = !navigator.onLine && (code === "network" || code === "page_failed");
      const quota = code === "rate_limited" && e.reason === "usage_limit";
      const text =
        code === "gemini_error" ? e.text :
        offline ? SHARE_TXT.offline :
        quota ? SHARE_ERR.usage_limit :
        code === "invalid_json" ? SHARE_ERR.not_mestolo :
        SHARE_ERR[code] || SHARE_ERR.failed;
      const extra = {};
      if (SHARE_SETTINGS.includes(code)) extra.settings = true;
      if (SHARE_MORE.includes(code) && !offline) extra.more = true;
      if (code === "video_too_big") extra.noVideo = true;
      share.live.delete(it.id);
      await keepState(it.id, failure(text, extra));
      return offline || SHARE_STOP.includes(code) ? "stop" : "error";
    } finally {
      share.working = null;
      share.ctl = null;
      renderShares();
    }
  }

  // A recipe site through the bridge: the recipe the page declares, or else the text of the page.
  async function readPage(link, ponte, signal) {
    if (!ponte) throw { code: "no_ponte" };
    let data;
    try {
      data = await ponteGet(ponte, link, 25000, signal);
    } catch (e) {
      if (signal && signal.aborted) throw { code: "cancelled" };
      throw { code: "page_failed" };
    }
    // A page that turns out to be an Instagram or Facebook post is not used: those are never read.
    const k = data.finalUrl ? MS.kindOf(data.finalUrl) : "sito";
    if (!data.ok || k === "instagram" || k === "facebook") throw { code: "page_failed" };
    // The bridge adds the page when the site's recipe has no ingredients (video recipes): Gemini gets both.
    const text = data.html ? pageText(data.html) : "";
    if (!data.recipe && !text) throw { code: "page_failed" };
    return { title: data.title || "", recipe: data.recipe || null, text: text };
  }
  function pageText(html) {
    const doc = new DOMParser().parseFromString(String(html), "text/html");
    for (const el of doc.querySelectorAll("script, style, noscript, template, svg, iframe")) el.remove();
    return ((doc.body && doc.body.textContent) || "")
      .replace(/[ \t\u00a0]+/g, " ")
      .replace(/ *\n[\s]*/g, "\n")
      .trim()
      .slice(0, 40000);
  }

  // Screenshots go to Gemini as JPEG, at most 1600 pixels wide; a long one is cut into slices
  // (L.tilePlan), within maxCount images in all. One the phone cannot draw goes as it is.
  async function screenshotBlobs(files, maxCount) {
    const out = [];
    for (let i = 0; i < files.length && out.length < maxCount; i++) {
      let img;
      try {
        img = await loadImg(files[i]);
      } catch (e) {
        out.push(files[i]);
        continue;
      }
      const w = img.naturalWidth;
      const h = img.naturalHeight;
      const slots = Math.max(1, maxCount - out.length - (files.length - i - 1));
      for (const t of L.tilePlan(w, h, slots)) {
        const s = Math.min(1, 1600 / w);
        const c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(w * s));
        c.height = Math.max(1, Math.round(t.h * s));
        const ctx = c.getContext("2d");
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, c.width, c.height);
        ctx.drawImage(img, 0, t.y, w, t.h, 0, 0, c.width, c.height);
        out.push(await canvasBlob(c, 0.9));
      }
      URL.revokeObjectURL(img.src);
    }
    return out.slice(0, maxCount);
  }

  async function addToShare(id, files) {
    const it = share.items.find((x) => x.id === id);
    const add = files.filter((f) => /^(image|video)\//i.test(f.type)).map((f) => ({ name: f.name || "", type: f.type, size: f.size, blob: f }));
    if (!it || !add.length) return;
    const next = Object.assign({}, it, { files: it.files.concat(add), state: it.state && it.state.noVideo ? { noVideo: true } : null });
    if (inbox) await inbox.save(next).catch(() => {});
    share.items = share.items.map((x) => (x.id === id ? next : x));
    share.live.delete(id);
    renderShares();
    runShares(id);
  }

  // «Trascrivi»: a new try. The message goes; leaving out a video that was too big stays.
  async function shareGo(id) {
    const it = share.items.find((x) => x.id === id);
    if (!it) return;
    share.live.delete(id);
    await keepState(id, it.state && it.state.noVideo ? { noVideo: true } : null);
    renderShares();
    runShares(id);
  }

  async function shareCancel(id) {
    if (share.working === id) {
      if (share.ctl) share.ctl.abort();
      return;
    }
    share.items = share.items.filter((x) => x.id !== id);
    share.live.delete(id);
    dropUrls(id);
    renderShares();
    if (inbox) await inbox.remove(id).catch(() => {});
  }

  // ---------- authors ----------
  const TONES = ["primo", "contorno", "dolce", "bevanda", "colazione", "secondo", "unico", "antipasto"];
  function avatarHTML(name) {
    if (!name) return '<span class="avatar c-altro" aria-hidden="true">?</span>';
    const initials = name.replace(/^@+/, "").split(/[\s._-]+/).filter(Boolean).slice(0, 2).map((w) => w.charAt(0).toUpperCase()).join("");
    let h = 0;
    for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return '<span class="avatar c-' + TONES[h % TONES.length] + '" aria-hidden="true">' + esc(initials || "?") + "</span>";
  }
  function authorsDatalist() {
    return '<datalist id="authors-dl">' + L.groupByAuthor(sortedRecipes()).filter((g) => g.key).map((g) => '<option value="' + esc(g.name) + '"></option>').join("") + "</datalist>";
  }
  const countLabel = (n) => (n === 1 ? "1 ricetta" : n + " ricette");

  function mountAuthors() {
    view.innerHTML =
      '<header class="band"><div class="wrap"><h1>Autori</h1><p class="band-sub">Una cartella per ogni autore: si crea da sola quando importi una sua ricetta.</p></div></header><div class="wrap"><div class="authors" id="authors"></div></div>';
    renderAuthors();
  }
  function renderAuthors() {
    const box = $("#authors");
    if (!box) return;
    if (!state.loaded) {
      box.innerHTML = '<div class="skel skel-d"></div>';
      return;
    }
    const groups = L.groupByAuthor(sortedRecipes());
    if (!groups.length) {
      box.innerHTML = '<p class="hint">Ancora nessuna ricetta. <a class="link" href="#importa">Importane una</a>.</p>';
      return;
    }
    box.innerHTML =
      groups
        .map((g) => {
          const key = g.key || "senza-autore";
          return (
            '<a class="author" href="#autore-' + esc(key) + '">' + avatarHTML(g.key ? g.name : "") + '<span class="au-b"><b>' + esc(g.key ? g.name : "Senza autore") +
            "</b><small>" + countLabel(g.count) + '</small></span><span class="au-plates">' +
            g.recipes.slice(0, 3).map((r) => '<span class="art c-' + slug(r.course) + '">' + artSvg(r.course) + "</span>").join("") + "</span>" + icon("right") + "</a>"
          );
        })
        .join("") +
      (groups.every((g) => !g.key) ? '<p class="hint">L\'autore si aggiunge da solo quando importi una ricetta che lo indica; per quelle già salvate scrivilo in Modifica.</p>' : "");
  }
  function authorRecipes(key) {
    return sortedRecipes().filter((r) => (key === "senza-autore" ? !L.authorKey(r.author) : L.authorKey(r.author) === key));
  }
  function renderAuthor() {
    const key = state.param;
    if (!state.loaded) {
      view.innerHTML = '<div class="wrap"><div class="skel skel-d"></div></div>';
      return;
    }
    const list = authorRecipes(key);
    if (!list.length) {
      view.innerHTML = '<div class="notice"><h1>Nessuna ricetta</h1><p>Questo autore non ha più ricette.</p><a class="btn" href="#autori">Torna agli autori</a></div>';
      return;
    }
    const none = key === "senza-autore";
    const name = none ? "Senza autore" : L.groupByAuthor(list)[0].name;
    view.innerHTML =
      '<header class="band"><div class="wrap au-h"><button type="button" class="icon-btn" data-act="go-authors" aria-label="Torna agli autori">' + icon("back") + "</button>" +
      avatarHTML(none ? "" : name) + '<div><h1>' + esc(name) + '</h1><p class="band-sub">' + countLabel(list.length) + '</p></div></div></header><div class="wrap">' +
      (state.can.write && !none ? '<div class="au-tools"><button type="button" class="btn" data-act="author-rename">' + icon("edit") + "Rinomina</button></div>" : "") +
      '<section class="grid">' + list.map(cardHTML).join("") + "</section></div>";
    wirePhotos(view);
  }
  function openRename() {
    const list = authorRecipes(state.param);
    if (!list.length) return;
    const name = L.groupByAuthor(list)[0].name;
    openSheet(
      '<div class="sheet-h"><h2>Rinomina autore</h2><button type="button" class="icon-btn" data-act="close-sheet" aria-label="Chiudi">' + icon("x") + "</button></div>" +
        '<label class="field"><span>Nome</span><input id="rename-author" value="' + esc(name) + '" autocomplete="off" maxlength="80"></label>' +
        '<p class="hint">Il nome cambia in ' + (list.length === 1 ? "questa ricetta" : "tutte le sue " + list.length + " ricette") + ".</p>" +
        '<button type="button" class="btn primary wide" data-act="author-rename-save">' + icon("check") + "Salva</button>",
      (p) => {
        const i = $("#rename-author", p);
        i.focus();
        i.select();
      }
    );
  }
  async function saveRename(btn) {
    const input = $("#rename-author");
    const name = input.value.trim().slice(0, 80);
    if (!name) return input.focus();
    const list = authorRecipes(state.param);
    btn.disabled = true;
    let ok = true;
    for (const r of list) {
      const next = Object.assign({}, r, { author: name });
      delete next.id;
      state.recipes.set(r.id, Object.assign({}, next, { id: r.id }));
      if (!(await writeDoc("ricette/" + r.id, next))) {
        ok = false;
        break;
      }
    }
    closeSheet();
    if (!ok) return update();
    go("autore-" + L.authorKey(name));
    toast("Autore rinominato.");
  }

  // ---------- weekly plan ----------
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const mealLabel = (k) => (L.MEALS.find((m) => m.key === k) || L.MEALS[3]).label;
  const byIdObj = () => Object.fromEntries(state.recipes);

  // withAll: the Piano's bar also links to the whole week on one page.
  // Between the arrows: the dates, then the pills under them, one above the other.
  function weekBarHTML(week, prefix, withAll) {
    const cur = L.mondayOf(new Date());
    const links =
      (prefix === "week" && week !== cur ? '<button class="today-btn" data-act="week-today">Torna alla settimana in corso</button>' : "") +
      (withAll ? '<a class="today-btn week-all" href="#settimana">Riepilogo settimanale</a>' : "");
    return (
      '<div class="weekbar"><button class="icon-btn" data-act="' + prefix + '-prev" aria-label="Settimana precedente">' + icon("left") + "</button>" +
      '<div class="mid"><strong>' + esc(L.weekLabel(week)) + "</strong>" +
      (links ? '<div class="week-links">' + links + "</div>" : "") +
      '</div><button class="icon-btn" data-act="' + prefix + '-next" aria-label="Settimana successiva">' + icon("right") + "</button></div>"
    );
  }
  function daysHTML(week, selected, act, marks) {
    const today = L.dateKey(new Date());
    return L.weekDays(week)
      .map((k) => {
        const d = L.dayLabel(k);
        const cls = "day" + (k === selected ? " on" : "") + (k === today ? " today" : "") + (marks && marks.has(k) ? " has" : "");
        return '<button type="button" class="' + cls + '" data-act="' + act + '" data-day="' + k + '" aria-pressed="' + (k === selected) + '" aria-label="' + esc(d.long) + '"><span>' + d.dow + "</span><b>" + d.num + "</b><i></i></button>";
      })
      .join("");
  }

  // The whole week shown in the plan on one page, to look at all of it or to print it.
  const appTitle = document.title;
  function mountWeek() {
    view.innerHTML =
      '<div class="week-page"><header class="band"><div class="wrap"><h1>Settimana ' + esc(L.weekLabel(state.week)) + "</h1></div></header>" +
      '<div class="wrap"><div class="week-h"><button type="button" class="btn outline" data-act="week-print">' + icon("print") + "Stampa o PDF</button></div>" +
      '<div id="week"></div></div></div>';
    renderWeek();
  }
  function renderWeek() {
    const box = $("#week");
    if (!box) return;
    const dish = (it, a, b) => {
      const r = rec(it.recipeId);
      return r ? esc(r.title) + a + esc(it.servings) + b : "Ricetta eliminata";
    };
    const days = L.weekDays(state.week);
    // Printed instead of the list: days in the rows, meals in the columns.
    const table =
      '<table class="week-table"><thead><tr><th scope="col">Giorno</th>' +
      L.MEALS.map((m) => '<th scope="col">' + m.label + "</th>").join("") +
      "</tr></thead><tbody>" +
      days
        .map((d) => {
          const items = state.plan.filter((i) => i.day === d);
          const l = L.dayLabel(d);
          return (
            '<tr><th scope="row">' + l.dow + " " + l.num + "</th>" +
            L.MEALS.map((m) => "<td>" + items.filter((i) => i.meal === m.key).map((it) => "<div>" + dish(it, " (", ")") + "</div>").join("") + "</td>").join("") +
            "</tr>"
          );
        })
        .join("") +
      "</tbody></table>";
    box.innerHTML =
      '<div class="week-list">' +
      days
        .map((d) => {
          const items = state.plan.filter((i) => i.day === d);
          const meals = L.MEALS.map((m) => [m, items.filter((i) => i.meal === m.key)]).filter((x) => x[1].length);
          return (
            '<section class="wday"><h2>' + esc(cap(L.dayLabel(d).long)) + "</h2>" +
            (meals.length
              ? meals.map(([m, list]) => '<div class="wmeal"><b>' + m.label + "</b><div>" + list.map((it) => "<p>" + dish(it, " · ", "") + "</p>").join("") + "</div></div>").join("")
              : '<p class="hint">Niente in programma.</p>') +
            "</section>"
          );
        })
        .join("") +
      "</div>" +
      table;
  }
  function mountPlan() {
    view.innerHTML = '<header class="band"><div class="wrap"><h1>Piano della settimana</h1></div></header><div class="wrap"><div id="plan"></div></div>';
    renderPlan();
  }
  function renderPlan() {
    const box = $("#plan");
    if (!box) return;
    const days = L.weekDays(state.week);
    const today = L.dateKey(new Date());
    if (!days.includes(state.day)) state.day = days.includes(today) ? today : days[0];
    const dayItems = state.plan.filter((i) => i.day === state.day);
    const by = byIdObj();
    const kcal = L.dayKcal(dayItems, by);
    box.innerHTML =
      weekBarHTML(state.week, "week", true) +
      '<div class="days">' + daysHTML(state.week, state.day, "day", new Set(state.plan.map((i) => i.day))) + "</div>" +
      '<div class="day-h"><h2>' + esc(cap(L.dayLabel(state.day).long)) + "</h2>" +
      (kcal ? '<p class="day-k">circa <b>' + fmtInt(kcal) + "</b> kcal a persona, stima</p>" : "") + dayValuesHTML(L.dayNutrition(dayItems, by)) + "</div>" +
      L.MEALS.map((m) => mealHTML(m, dayItems.filter((i) => i.meal === m.key))).join("") +
      (state.loaded && !state.recipes.size && state.can.write ? '<p class="hint pad-t">Per riempire il piano servono ricette: <a class="link" href="#importa">importane una</a>.</p>' : "");
    wirePhotos(box);
  }
  // The day's other values per person, under the calories: what the day's recipes have, with no
  // warning for a recipe without them (from 11 December every new recipe has them all).
  function dayValuesHTML(d) {
    if (!d) return "";
    const parts = [];
    if (d.protein != null) parts.push("Proteine " + fmtInt(d.protein) + " g");
    if (d.carbs != null) parts.push("Carboidrati " + fmtInt(d.carbs) + " g" + (d.sugars != null ? " (zuccheri " + fmtInt(d.sugars) + " g)" : ""));
    else if (d.sugars != null) parts.push("Zuccheri " + fmtInt(d.sugars) + " g");
    if (d.fat != null) parts.push("Grassi " + fmtInt(d.fat) + " g");
    if (d.fiber != null) parts.push("Fibre " + fmtInt(d.fiber) + " g");
    if (d.salt != null) parts.push("Sale " + fmtSalt(d.salt) + " g");
    // Each value stays on one line with its name; the line breaks only between values.
    return parts.length ? '<p class="day-n">' + parts.map((x) => "<span>" + x + "</span>").join(" · ") + "</p>" : "";
  }
  function mealHTML(m, items) {
    return (
      '<section class="meal" data-meal="' + m.key + '"><h3>' + m.label + "</h3>" + items.map(planItemHTML).join("") +
      (state.can.write ? '<button type="button" class="add-meal" data-act="plan-add" data-meal="' + m.key + '">' + icon("plus", "sm") + "Aggiungi</button>" : items.length ? "" : '<p class="hint">Niente in programma.</p>') +
      "</section>"
    );
  }
  function planItemHTML(it) {
    const r = rec(it.recipeId);
    const w = state.can.write;
    const id = esc(it.id);
    const del = w ? '<button type="button" class="icon-btn sm" data-act="plan-del" data-id="' + id + '" aria-label="Togli dal piano">' + icon("x") + "</button>" : "<span></span>";
    if (!r) return '<div class="pitem"><div class="art c-altro">' + artSvg("Altro") + '</div><span class="gone">Ricetta eliminata</span><span></span>' + del + "</div>";
    const ctl = w
      ? '<div class="stepper" role="group" aria-label="Porzioni"><button type="button" data-act="plan-minus" data-id="' + id + '" aria-label="Meno porzioni">' + icon("minus", "sm") +
        "</button><output>" + esc(it.servings) + '</output><button type="button" data-act="plan-plus" data-id="' + id + '" aria-label="Più porzioni">' + icon("plus", "sm") + "</button></div>"
      : '<span class="hint">' + esc(it.servings) + " porz.</span>";
    // «Sposta» sits under the title, so the row keeps its columns on a narrow phone.
    const move = w ? '<button type="button" class="mini-move" data-act="plan-move" data-id="' + id + '">Sposta</button>' : "";
    return (
      '<div class="pitem">' + picHTML(r) + '<div class="pname"><a href="#r-' + esc(r.id) + '" data-act="plan-open" data-id="' + id + '">' + esc(r.title) + "</a>" + move + "</div>" +
      ctl + del + "</div>"
    );
  }

  // Moving a dish: the days of the week shown and the four meals, like «Aggiungi al piano».
  let moveSheet = null;
  function openMoveSheet(id) {
    const it = state.plan.find((x) => x.id === id);
    const r = it && rec(it.recipeId);
    if (!it || !r || !state.can.write) return;
    moveSheet = { id: it.id, title: r.title, day: it.day, meal: it.meal };
    openSheet("", drawMoveSheet);
  }
  function drawMoveSheet() {
    const s = moveSheet;
    const panel = $("#sheet .panel");
    if (!s || !panel) return;
    panel.innerHTML =
      '<div class="sheet-h"><h2>Sposta</h2><button type="button" class="icon-btn" data-act="close-sheet" aria-label="Chiudi">' + icon("x") + "</button></div>" +
      '<p class="hint">' + esc(s.title) + "</p>" +
      '<div class="days sheet-days">' + daysHTML(state.week, s.day, "mv-day") + "</div>" +
      '<div class="meals">' +
      L.MEALS.map((m) => '<button type="button" data-act="mv-meal" data-meal="' + m.key + '" class="' + (m.key === s.meal ? "on" : "") + '" aria-pressed="' + (m.key === s.meal) + '">' + m.label + "</button>").join("") +
      "</div>" +
      '<button type="button" class="btn plan-fill wide" data-act="move-confirm">' + icon("check") + "Sposta a " + esc(L.dayLabel(s.day).long) + ", " + esc(mealLabel(s.meal).toLowerCase()) + "</button>";
  }
  function confirmMove() {
    const s = moveSheet;
    moveSheet = null;
    closeSheet();
    if (!s) return;
    const next = L.moveItem(state.plan, s.id, s.day, s.meal);
    if (next === state.plan) return;
    savePlan(next);
    toast("Spostato a " + L.dayLabel(s.day).long + ", " + mealLabel(s.meal).toLowerCase());
  }

  function savePlan(items) {
    state.plan = items;
    renderPlan();
    return writeDoc("piani/" + state.week, { items: items });
  }
  function changePlanItem(id, fn) {
    if (!state.can.write) return;
    savePlan(state.plan.map((i) => (i.id === id ? fn(Object.assign({}, i)) : i)).filter(Boolean));
  }
  function changeWeek(week) {
    const idx = Math.max(0, L.weekDays(state.week).indexOf(state.day));
    flushGrocery();
    state.week = week;
    state.day = L.addDays(week, idx);
    subscribeWeek();
    update();
  }

  let pickerRedraw = null;
  function openPicker(meal) {
    openSheet(
      '<div class="sheet-h"><h2>' + esc(mealLabel(meal)) + " di " + esc(L.dayLabel(state.day).long) + '</h2><button type="button" class="icon-btn" data-act="close-sheet" aria-label="Chiudi">' + icon("x") + "</button></div>" +
        '<input id="pick-q" type="search" placeholder="Cerca una ricetta" aria-label="Cerca una ricetta" autocomplete="off"><div class="pick" id="pick"></div>',
      (panel) => {
        const q = $("#pick-q", panel);
        const draw = () => {
          const box = $("#pick", panel);
          if (!box) return;
          const all = sortedRecipes();
          if (!state.loaded) return (box.innerHTML = '<p class="hint">Sto caricando le ricette…</p>');
          if (!all.length) return (box.innerHTML = '<p class="hint">Non hai ancora ricette. <a class="link" href="#importa">Importane una</a>.</p>');
          const list = all.filter((r) => L.matchesSearch(r, q.value));
          box.innerHTML = list.length
            ? list
                .map((r) => '<button type="button" data-act="pick" data-id="' + esc(r.id) + '" data-meal="' + meal + '">' + picHTML(r) + "<span><b>" + esc(r.title) + "</b><small>" + esc(r.course) +
                  '</small><span class="meta">' + timesHTML(r, true) + "</span></span></button>")
                .join("")
            : '<p class="hint">Nessuna ricetta trovata.</p>';
          wirePhotos(panel);
        };
        q.addEventListener("input", draw);
        pickerRedraw = draw;
        draw();
      }
    );
  }

  const defaultMeal = (course) => (course === "Colazione" ? "colazione" : ["Spuntino", "Dolce", "Bevanda"].includes(course) ? "spuntino" : "cena");
  let addSheet = null;
  function openAddPlan() {
    const r = rec(state.param);
    if (!r) return;
    const today = L.dateKey(new Date());
    addSheet = { r: r, week: L.mondayOf(new Date()), day: today, meal: defaultMeal(r.course), servings: r.servings };
    openSheet("", drawAddPlan);
  }
  function drawAddPlan() {
    const s = addSheet;
    const panel = $("#sheet .panel");
    if (!s || !panel) return;
    if (!L.weekDays(s.week).includes(s.day)) s.day = s.week;
    panel.innerHTML =
      '<div class="sheet-h"><h2>Aggiungi al piano</h2><button type="button" class="icon-btn" data-act="close-sheet" aria-label="Chiudi">' + icon("x") + "</button></div>" +
      '<p class="hint">' + esc(s.r.title) + "</p>" + weekBarHTML(s.week, "sh") +
      '<div class="days sheet-days">' + daysHTML(s.week, s.day, "sh-day") + "</div>" +
      '<div class="meals">' + L.MEALS.map((m) => '<button type="button" data-act="sh-meal" data-meal="' + m.key + '" class="' + (m.key === s.meal ? "on" : "") + '">' + m.label + "</button>").join("") + "</div>" +
      '<div class="sec-h"><b>Porzioni</b><div class="stepper" role="group" aria-label="Porzioni"><button type="button" data-act="sh-minus" aria-label="Meno porzioni">' + icon("minus") +
      "</button><output>" + s.servings + '</output><button type="button" data-act="sh-plus" aria-label="Più porzioni">' + icon("plus") + "</button></div></div>" +
      '<button type="button" class="btn plan-fill wide" data-act="plan-confirm">' + icon("check") + "Aggiungi a " + esc(L.dayLabel(s.day).long) + ", " + esc(mealLabel(s.meal).toLowerCase()) + "</button>";
  }
  async function confirmAddPlan(btn) {
    const s = addSheet;
    if (!s) return;
    btn.disabled = true;
    const item = { id: L.newId("p"), day: s.day, meal: s.meal, recipeId: s.r.id, servings: s.servings };
    let ok;
    if (s.week === state.week) ok = await savePlan(state.plan.concat([item]));
    else {
      let items = [];
      try {
        const d = await db.doc("piani/" + s.week).get();
        const x = d.exists ? d.data() : null;
        items = x && Array.isArray(x.items) ? x.items.filter(validItem).map((i) => Object.assign({}, i)) : [];
      } catch (e) {
        /* start from an empty week */
      }
      ok = await writeDoc("piani/" + s.week, { items: items.concat([item]) });
    }
    closeSheet();
    addSheet = null;
    if (ok) toast("Aggiunta al piano: " + L.dayLabel(item.day).long + ", " + mealLabel(item.meal).toLowerCase() + ".");
  }
  // ---------- grocery list ----------
  function mountGrocery() {
    view.innerHTML =
      '<header class="band"><div class="wrap"><h1>Lista della spesa</h1></div></header><div class="wrap"><div id="gweek"></div>' +
      '<div class="seg" role="group" aria-label="Ordina la lista"><button type="button" data-act="g-group" data-group="reparto">Per reparto</button><button type="button" data-act="g-group" data-group="ricetta">Per ricetta</button></div>' +
      (state.can.write
        ? '<form class="g-add" id="g-form"><input id="g-new" placeholder="Aggiungi qualcosa alla lista" aria-label="Aggiungi alla lista" autocomplete="off" enterkeyhint="done" maxlength="120"><button class="btn shop" data-act="g-add">' + icon("plus") + "Aggiungi</button></form>"
        : "") +
      '<div id="glist"></div><div class="g-tools"><button type="button" class="btn" data-act="g-copy">' + icon("copy") + "Copia lista</button>" +
      (state.can.write ? '<button type="button" class="btn" data-act="g-reset">' + icon("redo") + "Togli le spunte</button>" : "") + "</div></div>";
    const form = $("#g-form");
    if (form)
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        addExtra();
      });
    renderGrocery();
  }

  function gRowHTML(key, name, qty, sub) {
    const done = !!state.grocery.checked[key];
    return (
      '<div class="g-row' + (done ? " done" : "") + '"><button type="button" class="box" data-act="g-check" data-key="' + esc(key) + '" aria-pressed="' + done + '" aria-label="Spunta ' + esc(name) + '"' +
      (state.can.write ? "" : " disabled") + "><span>" + icon("check", "sm") + '</span></button><div class="nm">' + esc(name) + (sub ? "<small>" + esc(sub) + "</small>" : "") +
      '</div><div class="qt">' + esc(qty) + "</div></div>"
    );
  }
  function gExtraHTML(e) {
    return (
      '<div class="g-row extra' + (e.done ? " done" : "") + '"><button type="button" class="box" data-act="g-extra" data-id="' + esc(e.id) + '" aria-pressed="' + !!e.done + '" aria-label="Spunta ' + esc(e.text) + '"' +
      (state.can.write ? "" : " disabled") + "><span>" + icon("check", "sm") + '</span></button><div class="nm">' + esc(e.text) + "</div>" +
      (state.can.write ? '<button type="button" class="icon-btn sm" data-act="g-extra-del" data-id="' + esc(e.id) + '" aria-label="Togli ' + esc(e.text) + '">' + icon("x") + "</button>" : "<span></span>") + "</div>"
    );
  }

  function renderGrocery() {
    const box = $("#glist");
    if (!box) return;
    $("#gweek").innerHTML = weekBarHTML(state.week, "week");
    for (const b of $$(".seg button")) b.classList.toggle("on", b.dataset.group === state.group);
    const byId = byIdObj();
    const list = L.buildGrocery(state.plan, byId);
    const g = state.grocery;
    const total = list.length + g.extras.length;
    if (!total) {
      box.innerHTML =
        '<div class="empty"><div class="art c-contorno">' + artSvg("Contorno") + "</div><h2>Lista vuota</h2><p>Metti qualche ricetta nel piano di questa settimana: qui comparirà tutto quello che serve comprare.</p>" +
        '<a class="btn plan" href="#piano">' + icon("cal") + "Vai al piano</a></div>";
      return;
    }
    const todo = list.filter((i) => !g.checked[i.key]).length + g.extras.filter((e) => !e.done).length;
    let html =
      '<div class="g-sum"><strong>' + (todo ? (todo === 1 ? "1 cosa da prendere" : todo + " cose da prendere") : "Tutto preso") + '</strong><span class="hint">' +
      (total - todo) + " già nel carrello</span></div>";
    if (g.extras.length) html += '<section class="g-group"><h3>Aggiunte a mano</h3>' + g.extras.map(gExtraHTML).join("") + "</section>";
    if (state.group === "reparto") {
      const groups = new Map();
      for (const it of list) {
        if (!groups.has(it.aisle)) groups.set(it.aisle, []);
        groups.get(it.aisle).push(it);
      }
      for (const [aisle, items] of groups)
        html += '<section class="g-group"><h3>' + esc(aisle) + "</h3>" + items.map((it) => gRowHTML(it.key, it.name, L.groceryLine(it), it.recipes.join(", "))).join("") + "</section>";
    } else {
      const ids = Array.from(new Set(state.plan.map((i) => i.recipeId))).filter((id) => byId[id]);
      for (const id of ids) {
        const items = state.plan.filter((i) => i.recipeId === id);
        html +=
          '<section class="g-group"><h3>' + esc(byId[id].title) + (items.length > 1 ? " (" + items.length + " volte)" : "") + "</h3>" +
          L.buildGrocery(items, byId).map((it) => gRowHTML(it.key, it.name, L.groceryLine(it), "")).join("") + "</section>";
      }
    }
    box.innerHTML = html;
  }

  function saveGrocery() {
    renderGrocery();
    clearTimeout(groceryTimer);
    const wk = state.week;
    groceryTimer = setTimeout(() => {
      groceryTimer = 0;
      writeDoc("spesa/" + wk, { checked: state.grocery.checked, extras: state.grocery.extras });
    }, 400);
  }
  function addExtra() {
    const input = $("#g-new");
    const text = input.value.trim().slice(0, 120);
    if (!text) return input.focus();
    state.grocery.extras.push({ id: L.newId("e"), text: text, done: false });
    input.value = "";
    saveGrocery();
  }
  async function copyList() {
    const text = L.groceryText(L.buildGrocery(state.plan, byIdObj()), state.grocery.checked, state.grocery.extras, L.weekLabel(state.week));
    try {
      await navigator.clipboard.writeText(text);
      toast("Lista copiata: incollala dove vuoi.");
    } catch (e) {
      openSheet(
        '<div class="sheet-h"><h2>Copia la lista</h2><button type="button" class="icon-btn" data-act="close-sheet" aria-label="Chiudi">' + icon("x") +
          '</button></div><p class="hint">Seleziona il testo e copialo.</p><textarea class="copybox" readonly aria-label="Lista della spesa">' + esc(text) + "</textarea>",
        (p) => {
          const t = $(".copybox", p);
          t.focus();
          t.select();
        }
      );
    }
  }

  // ---------- actions ----------
  const ACTIONS = {
    "backup-export": () => exportBackup(),
    "settings-save": () => saveSettings(true),
    "key-test": () => testKey(),
    "share-go": (b) => shareGo(b.dataset.id),
    "share-add": (b) => {
      share.addTo = b.dataset.id;
      const f = $("#share-file");
      if (f) f.click();
    },
    "share-cancel": (b) => shareCancel(b.dataset.id),
    "close-sheet": () => closeSheet(),
    "confirm-ok": () => closeSheet(true),
    back: () => go("ricette"),
    chip: (b) => {
      const c = b.dataset.course || "";
      state.course = state.course === c ? "" : c;
      if (!c) state.favOnly = false;
      renderGrid();
    },
    "fav-chip": () => {
      state.favOnly = !state.favOnly;
      renderGrid();
    },
    fav: () => toggleFav(),
    edit: () => go("modifica-" + state.param),
    "r-more": () => {
      const m = $("#r-menu");
      if (m) recipeMenu(m.hidden);
    },
    cook: () => {
      state.cookFrom = "r-" + state.param;
      go("cucina-" + state.param);
    },
    "cook-start": () => cookGo(1),
    "cook-prev": () => state.cook && cookGo(state.cook.step - 1),
    "cook-next": () => cookNext(),
    "cook-close": () => cookLeave(state.param),
    "cook-check": (b) => cookCheck(b),
    "cook-minus": () => cookServings(-1),
    rate: (b) => setRating(Number(b.dataset.v)),
    sort: (b) => {
      const o = b.dataset.o;
      if (!L.SORTS.includes(o)) return;
      state.order = o;
      try {
        localStorage.setItem(ORDER_KEY, o);
      } catch (e) {
        /* storage blocked: the order holds until the app closes */
      }
      renderGrid();
    },
    "cook-resume": () => {
      const s = state.cookNag;
      state.cookNag = null;
      if (s) go("cucina-" + s.id);
    },
    "cook-dismiss": () => {
      const s = state.cookNag;
      state.cookNag = null;
      if (s && state.cook && state.cook.id === s.id) state.cook = null;
      forgetCook();
      renderGrid();
    },
    "cook-plus": () => cookServings(1),
    "serv-minus": () => setServings(-1),
    "serv-plus": () => setServings(1),
    "ing-add": (b) => {
      const block = b.closest(".ed-group");
      $(".ed-ings", block).insertAdjacentHTML("beforeend", ingRowHTML(emptyIng()));
      const rows = $$(".ed-ing", block);
      $(".ed-qty", rows[rows.length - 1]).focus();
    },
    "ing-del": (b) => {
      const row = b.closest(".ed-ing");
      if ($$(".ed-ing", row.closest(".ed-group")).length > 1) row.remove();
      else for (const i of $$("input", row)) i.value = "";
    },
    "group-add": () => {
      $("#ed-groups").insertAdjacentHTML("beforeend", groupBlockHTML({ name: "", items: [] }));
      const blocks = $$(".ed-group");
      $(".ed-group-name", blocks[blocks.length - 1]).focus();
    },
    "group-del": (b) => {
      const block = b.closest(".ed-group");
      if ($$(".ed-group").length > 1) return block.remove();
      $(".ed-group-name", block).value = "";
      $(".ed-ings", block).innerHTML = ingRowHTML(emptyIng());
    },
    "step-add": () => {
      $("#ed-steps").insertAdjacentHTML("beforeend", stepRowHTML(""));
      renumberSteps();
      const t = $$(".ed-step-t");
      t[t.length - 1].focus();
    },
    "step-del": (b) => {
      const row = b.closest(".ed-step");
      if ($$(".ed-step").length > 1) row.remove();
      else $(".ed-step-t", row).value = "";
      renumberSteps();
    },
    "photo-remove": () => {
      editor.photoId = null;
      editor.photoUrl = "";
      renderEditorPhoto();
    },
    "add-plan": () => openAddPlan(),
    "go-authors": () => go("autori"),
    "author-rename": () => openRename(),
    "author-rename-save": (b) => saveRename(b),
    day: (b) => {
      state.day = b.dataset.day;
      renderPlan();
    },
    "week-prev": () => changeWeek(L.addDays(state.week, -7)),
    "week-next": () => changeWeek(L.addDays(state.week, 7)),
    "week-print": () => {
      // The PDF saved from the print dialog takes its name from the title.
      document.title = "Mestolo – Settimana " + L.weekLabel(state.week);
      window.addEventListener("afterprint", () => (document.title = appTitle), { once: true });
      window.print();
    },
    "week-today": () => {
      changeWeek(L.mondayOf(new Date()));
      state.day = L.dateKey(new Date());
      update();
    },
    "plan-add": (b) => openPicker(b.dataset.meal),
    "plan-del": (b) => changePlanItem(b.dataset.id, () => null),
    "plan-minus": (b) => changePlanItem(b.dataset.id, (i) => Object.assign(i, { servings: Math.max(1, (i.servings || 1) - 1) })),
    // From the plan a recipe opens with the servings of its meal; changing them there leaves the plan alone.
    "plan-open": (b) => {
      const it = (state.plan || []).find((x) => x.id === b.dataset.id);
      if (!it) return;
      if (rec(it.recipeId)) state.servings[it.recipeId] = it.servings;
      location.hash = "#r-" + it.recipeId;
    },
    "plan-plus": (b) => changePlanItem(b.dataset.id, (i) => Object.assign(i, { servings: Math.min(50, (i.servings || 1) + 1) })),
    pick: (b) => {
      const r = rec(b.dataset.id);
      closeSheet();
      if (r) savePlan(state.plan.concat([{ id: L.newId("p"), day: state.day, meal: b.dataset.meal, recipeId: r.id, servings: r.servings }]));
    },
    "sh-prev": () => {
      addSheet.week = L.addDays(addSheet.week, -7);
      addSheet.day = L.addDays(addSheet.day, -7);
      drawAddPlan();
    },
    "sh-next": () => {
      addSheet.week = L.addDays(addSheet.week, 7);
      addSheet.day = L.addDays(addSheet.day, 7);
      drawAddPlan();
    },
    "sh-day": (b) => {
      addSheet.day = b.dataset.day;
      drawAddPlan();
    },
    "plan-move": (b) => openMoveSheet(b.dataset.id),
    "mv-day": (b) => {
      if (!moveSheet) return;
      moveSheet.day = b.dataset.day;
      drawMoveSheet();
    },
    "mv-meal": (b) => {
      if (!moveSheet) return;
      moveSheet.meal = b.dataset.meal;
      drawMoveSheet();
    },
    "move-confirm": () => confirmMove(),
    "sh-meal": (b) => {
      addSheet.meal = b.dataset.meal;
      drawAddPlan();
    },
    "sh-minus": () => {
      addSheet.servings = Math.max(1, addSheet.servings - 1);
      drawAddPlan();
    },
    "sh-plus": () => {
      addSheet.servings = Math.min(50, addSheet.servings + 1);
      drawAddPlan();
    },
    "plan-confirm": (b) => confirmAddPlan(b),
    "g-group": (b) => {
      state.group = b.dataset.group;
      renderGrocery();
    },
    "g-check": (b) => {
      if (!state.can.write) return;
      const k = b.dataset.key;
      if (state.grocery.checked[k]) delete state.grocery.checked[k];
      else state.grocery.checked[k] = true;
      saveGrocery();
    },
    "g-extra": (b) => {
      const e = state.grocery.extras.find((x) => x.id === b.dataset.id);
      if (!e || !state.can.write) return;
      e.done = !e.done;
      saveGrocery();
    },
    "g-extra-del": (b) => {
      state.grocery.extras = state.grocery.extras.filter((x) => x.id !== b.dataset.id);
      saveGrocery();
    },
    "g-add": () => addExtra(),
    "g-copy": () => copyList(),
    "g-reset": () => {
      state.grocery.checked = {};
      for (const e of state.grocery.extras) e.done = false;
      saveGrocery();
    },
    "imp-paste": () => pasteClaude(),
    "imp-save": () => saveFromBox(),
    save: (b) => saveEditor(b),
    cancel: () => cancelEditor(),
    delete: () => deleteRecipe(),
  };
  document.addEventListener("click", (e) => {
    const m = $("#r-menu");
    if (m && !m.hidden && !e.target.closest("[data-act='r-more']") && !e.target.closest(".menu-item[aria-disabled='true']")) recipeMenu(false);
    const b = e.target.closest("[data-act]");
    if (!b || !ACTIONS[b.dataset.act]) return;
    e.preventDefault();
    ACTIONS[b.dataset.act](b, e);
  });
  document.addEventListener("change", (e) => {
    if (e.target.id === "ed-course" && !editor.photoId) renderEditorPhoto();
  });

  // ---------- data ----------
  let unsubPlan = null;
  let unsubGrocery = null;
  function subscribeRecipes() {
    const timer = setTimeout(() => {
      state.slow = true;
      update();
    }, 10000);
    db.collection("ricette").onSnapshot(
      (snap) => {
        const m = new Map();
        for (const d of snap.docs) {
          const x = d.data();
          if (x) m.set(d.id, sane(d.id, x));
        }
        state.recipes = m;
        state.loaded = true;
        if (pickerRedraw) pickerRedraw();
        if (!snap.metadata || !snap.metadata.fromCache) {
          clearTimeout(timer);
          state.slow = false;
        }
        update();
      },
      () => {
        clearTimeout(timer);
        state.loaded = true;
        toast("Non riesco a leggere le ricette. Ricarica la pagina più tardi.");
        update();
      }
    );
  }
  const validItem = (it) => it && typeof it.recipeId === "string" && typeof it.day === "string" && L.MEALS.some((m) => m.key === it.meal);
  function subscribeWeek() {
    if (unsubPlan) unsubPlan();
    if (unsubGrocery) unsubGrocery();
    const wk = state.week;
    state.plan = [];
    state.grocery = { checked: {}, extras: [] };
    unsubPlan = db.doc("piani/" + wk).onSnapshot(
      (d) => {
        if (wk !== state.week || isWriting("piani/" + wk)) return;
        const x = d.exists ? d.data() : null;
        state.plan = x && Array.isArray(x.items) ? x.items.filter(validItem).map((i) => Object.assign({}, i)) : [];
        update();
      },
      () => {}
    );
    unsubGrocery = db.doc("spesa/" + wk).onSnapshot(
      (d) => {
        if (wk !== state.week || groceryBusy()) return;
        const x = d.exists ? d.data() : null;
        state.grocery = {
          checked: x && x.checked && typeof x.checked === "object" ? Object.assign({}, x.checked) : {},
          extras: x && Array.isArray(x.extras) ? x.extras.filter((e) => e && typeof e.text === "string").map((e) => Object.assign({}, e)) : [],
        };
        update();
      },
      () => {}
    );
  }
  let groceryTimer = 0;
  const groceryBusy = () => !!groceryTimer || isWriting("spesa/" + state.week);
  function flushGrocery() {
    if (!groceryTimer) return;
    clearTimeout(groceryTimer);
    groceryTimer = 0;
    writeDoc("spesa/" + state.week, { checked: state.grocery.checked, extras: state.grocery.extras });
  }

  // ---------- updates: a new version takes over at once if the app was just opened ----------
  const openedAt = Date.now();
  if ("serviceWorker" in navigator) {
    const hadController = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (!hadController) return;
      if (Date.now() - openedAt < 10000 && !editor.mounted) location.reload();
      else toast("Aggiornamento pronto: si applica alla prossima apertura.");
    });
  }
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});

  async function init() {
    const saved = loadCook();
    state.cookNag = state.route === "ricette" && L.freshCook(saved, Date.now()) ? saved : null;
    const c = window.MestoloRuntime;
    if (!c || typeof c.use !== "function") {
      state.mode = "noruntime";
      return mount();
    }
    const got = await Promise.all(["db", "assets", "user", "backup", "sample", "settings", "inbox"].map((n) => Promise.resolve(c.use(n)).catch(() => null)));
    db = got[0];
    assets = got[1];
    user = got[2];
    backup = got[3];
    sample = got[4];
    settings = got[5];
    inbox = got[6];
    if (!db) {
      state.mode = "signedout";
      return mount();
    }
    state.mode = "ready";
    if (user && typeof user.can === "function") {
      try {
        if ((await user.can("data.write")) === false) setReadOnly();
      } catch (e) {
        /* not told: keep inputs */
      }
    }
    state.can.photos = !!assets && state.can.write;
    subscribeRecipes();
    subscribeWeek();
    mount();
  }

  onRoute();
  init();
}
