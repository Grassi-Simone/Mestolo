// In-memory stand-in for Mestolo's runtime (db, assets, user): same interface as src/runtime. Test-only.
(function () {
  const opts = window.__MOCK || {};
  // A fake clipboard for the import checks: {text} is what was copied, {deny} a refused permission,
  // {absent} a browser without the Clipboard API.
  if (opts.clip) {
    const c = opts.clip;
    const clipboard = c.absent
      ? undefined
      : {
          readText: async () => {
            await new Promise((r) => setTimeout(r, 50));
            if (c.deny) throw new DOMException("Read permission denied.", "NotAllowedError");
            return c.text;
          },
          writeText: async () => {},
        };
    Object.defineProperty(navigator, "clipboard", { configurable: true, get: () => clipboard });
  }
  const store = new Map();
  const listeners = new Set();
  const meta = { fromCache: false, hasPendingWrites: false };
  const clone = (x) => JSON.parse(JSON.stringify(x));
  window.__mockStore = store;

  function snapDoc(path) {
    const d = store.get(path);
    return { id: path.split("/").pop(), exists: !!d, data: () => (d ? clone(d) : undefined), metadata: meta };
  }
  function colDocs(path) {
    const depth = path.split("/").length + 1;
    return [...store.keys()].filter((k) => k.startsWith(path + "/") && k.split("/").length === depth).sort().map(snapDoc);
  }
  function notify() {
    for (const l of listeners) setTimeout(l.fire, 5);
  }
  function deny() {
    return Promise.reject({ code: "invalid_argument", message: "read only" });
  }
  function docRef(path) {
    return {
      id: path.split("/").pop(),
      path,
      get: async () => snapDoc(path),
      set: async (data) => {
        if (opts.readOnly) return deny();
        store.set(path, clone(data));
        notify();
      },
      update: async (data) => {
        if (opts.readOnly) return deny();
        if (!store.has(path)) throw { code: "invalid_argument", message: "missing" };
        store.set(path, Object.assign(clone(store.get(path)), clone(data)));
        notify();
      },
      delete: async () => {
        if (opts.readOnly) return deny();
        store.delete(path);
        notify();
      },
      onSnapshot: (next) => {
        const l = { fire: () => next(snapDoc(path)) };
        listeners.add(l);
        setTimeout(l.fire, 30);
        return () => listeners.delete(l);
      },
      collection: (p) => colRef(path + "/" + p),
    };
  }
  function qsnap(path) {
    const docs = colDocs(path);
    return { docs, size: docs.length, empty: !docs.length, docChanges: () => [], metadata: meta };
  }
  function colRef(path) {
    const ref = {
      path,
      doc: (id) => docRef(path + "/" + (id || Math.random().toString(36).slice(2, 12))),
      add: async (d) => {
        const r = ref.doc();
        await r.set(d);
        return r;
      },
      where: () => ref,
      orderBy: () => ref,
      limit: () => ref,
      get: async () => qsnap(path),
      onSnapshot: (next) => {
        const l = { fire: () => next(qsnap(path)) };
        const delay = path === "ricette" && opts.slowMs ? opts.slowMs : 30;
        setTimeout(() => {
          listeners.add(l);
          l.fire();
        }, delay);
        return () => listeners.delete(l);
      },
    };
    return ref;
  }

  // ---- seed ----
  const today = new Date();
  const mon = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  mon.setDate(mon.getDate() - ((mon.getDay() + 6) % 7));
  const key = (d) => d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0");
  const day = (n) => {
    const d = new Date(mon);
    d.setDate(d.getDate() + n);
    return key(d);
  };
  const T = Date.now();
  const R = (id, r) => store.set("ricette/" + id, Object.assign({ notes: "", photoId: null, favorite: false, source: "testo", sourceText: "", createdAt: T, updatedAt: T }, r));
  if (!opts.empty) {
    R("rcarbonara1", {
      title: "Spaghetti alla carbonara", author: "Simone Francioni", course: "Primo", servings: 2, prepMin: 10, cookMin: 12, updatedAt: T - 1000, favorite: true,
      ingredients: [
        { qty: 180, unit: "g", name: "spaghetti", note: "", aisle: "Pasta, riso e cereali" },
        { qty: 150, unit: "g", name: "guanciale", note: "a listarelle", aisle: "Carne e pesce" },
        { qty: 3, unit: "", name: "tuorli", note: "", aisle: "Latticini e uova" },
        { qty: 50, unit: "g", name: "pecorino romano", note: "grattugiato", aisle: "Latticini e uova" },
        { qty: null, unit: "", name: "pepe nero", note: "", aisle: "Spezie e condimenti" },
      ],
      steps: ["Rosola il guanciale in padella senza olio.", "Sbatti i tuorli con il pecorino e il pepe.", "Scola la pasta al dente e mantecala fuori dal fuoco."],
      nutrition: { kcal: 780, protein: 32, carbs: 70, fat: 40 },
    });
    R("rceci2", {
      title: "Pasta e ceci", author: "@simonefrancioni", course: "Primo", servings: 2, prepMin: 10, cookMin: 25, updatedAt: T - 2000,
      ingredients: [
        { qty: 160, unit: "g", name: "ditalini", note: "", aisle: "Pasta, riso e cereali" },
        { qty: 1, unit: "barattolo", name: "ceci", note: "scolati", aisle: "Dispensa" },
        { qty: 1, unit: "spicchio", name: "aglio", note: "", aisle: "Frutta e verdura" },
        { qty: 2, unit: "cucchiaio", name: "olio extravergine", note: "", aisle: "Dispensa" },
      ],
      steps: ["Soffriggi l'aglio nell'olio.", "Aggiungi i ceci e un mestolo d'acqua.", "Cuoci la pasta nel sugo."],
      nutrition: { kcal: 520, protein: 21, carbs: 80, fat: 12 },
    });
    R("rtorta3", {
      title: "Torta di mele della nonna", author: "Nonna Pina", course: "Dolce", servings: 8, prepMin: 20, cookMin: 45, updatedAt: T - 3000,
      ingredients: [
        { qty: 250, unit: "g", name: "farina 00", note: "", aisle: "Pasta, riso e cereali", group: "Per l'impasto" },
        { qty: 150, unit: "g", name: "zucchero", note: "", aisle: "Dispensa", group: "Per l'impasto" },
        { qty: 3, unit: "", name: "uova", note: "", aisle: "Latticini e uova", group: "Per l'impasto" },
        { qty: 3, unit: "", name: "mele", note: "a fette", aisle: "Frutta e verdura", group: "Per la copertura" },
        { qty: 2, unit: "cucchiaio", name: "zucchero di canna", note: "per la copertura", aisle: "Dispensa" },
      ],
      steps: ["Monta uova e zucchero.", "Aggiungi la farina e le mele a fette.", "Inforna a 180 °C per 45 minuti."],
      nutrition: { kcal: 290, protein: 6, carbs: 48, fat: 8 },
    });
    R("rporridge4", {
      title: "Porridge alla cannella", course: "Colazione", servings: 1, prepMin: 2, cookMin: 5, updatedAt: T - 4000,
      ingredients: [
        { qty: 50, unit: "g", name: "fiocchi d'avena", note: "", aisle: "Pasta, riso e cereali" },
        { qty: 200, unit: "ml", name: "latte", note: "", aisle: "Latticini e uova" },
        { qty: 1, unit: "pizzico", name: "cannella", note: "", aisle: "Spezie e condimenti" },
      ],
      steps: ["Cuoci l'avena nel latte mescolando.", "Completa con la cannella."],
      nutrition: { kcal: 310, protein: 12, carbs: 45, fat: 8 },
    });
    store.set("piani/" + key(mon), {
      items: [
        { id: "p1", day: day(0), meal: "cena", recipeId: "rcarbonara1", servings: 2 },
        { id: "p2", day: day(1), meal: "pranzo", recipeId: "rceci2", servings: 2 },
        { id: "p3", day: day(1), meal: "colazione", recipeId: "rporridge4", servings: 2 },
        { id: "p4", day: day(2), meal: "cena", recipeId: "rgone", servings: 2 },
      ],
    });
    // A very full week for a single check: {fullWeek: n} puts n dishes with long titles in every meal of every day.
    // Each day has its own recipe, "Prova<day> …", served to <day + 1> people: every piece of a dish split
    // across two printed pages carries one of the two marks, so a page shows which days it holds.
    if (opts.fullWeek) {
      const items = [];
      for (let d = 0; d < 7; d++) {
        R("fw" + d, {
          title: "Prova" + d + " vellutata di zucca con crostini di pane, semi tostati e olio al rosmarino",
          course: "Primo", servings: 2, prepMin: 15, cookMin: 30, ingredients: [], steps: [],
        });
        for (const meal of ["colazione", "pranzo", "spuntino", "cena"])
          for (let k = 0; k < opts.fullWeek; k++) items.push({ id: "f" + d + meal + k, day: day(d), meal: meal, recipeId: "fw" + d, servings: d + 1 });
      }
      store.set("piani/" + key(mon), { items: items });
    }
  }

  // Extra recipes for a single check: {extra: {id: recipe}}.
  if (opts.extra) for (const id of Object.keys(opts.extra)) R(id, opts.extra[id]);

  const assets = {
    upload: async (blob) => {
      const id = ("a" + Math.random().toString(36).slice(2) + "0".repeat(32)).slice(0, 32);
      return { id, url: URL.createObjectURL(blob), sizeBytes: blob.size, contentType: blob.type };
    },
    list: async () => ({ assets: [], usage: { files: 0, bytes: 0, maxFiles: 1000, maxBytes: 1e9 } }),
    delete: async () => ({ deleted: true }),
  };
  const ro = !!opts.readOnly;
  const user = {
    isOwner: async () => !ro, canEdit: async () => !ro, can: async () => !ro,
    id: async () => "u1", me: async () => ({ id: "u1", name: "" }), profiles: async () => ({}),
  };
  // Shares waiting on the phone (src/runtime/inbox.js): opts.inbox lists them; a file's blob is made from its
  // data, a string or a data: URL. window.__inbox shows what is left.
  const blobOf = (f) => {
    const d = f.data == null ? "" : String(f.data);
    if (!d.startsWith("data:")) return new Blob([d], { type: f.type });
    const bin = atob(d.slice(d.indexOf(",") + 1));
    return new Blob([Uint8Array.from(bin, (ch) => ch.charCodeAt(0))], { type: f.type });
  };
  const shares = (opts.inbox || []).map((it) =>
    Object.assign({ title: "", text: "", url: "", state: null }, it, {
      files: (it.files || []).map((f) => {
        const blob = blobOf(f);
        return { name: f.name, type: f.type, size: f.size == null ? blob.size : f.size, blob };
      }),
    })
  );
  window.__inbox = shares;
  const inbox = {
    // Copies, as the real inbox reads them back: what the app changes stays in the app until it saves it.
    list: async () => shares.slice().sort((a, b) => a.at - b.at).map((x) => Object.assign({}, x, { files: x.files.slice(), state: x.state ? clone(x.state) : null })),
    setState: async (id, state) => {
      const it = shares.find((x) => x.id === id);
      if (it) it.state = state ? clone(state) : null;
    },
    save: async (item) => {
      const copy = Object.assign({}, item, { files: (item.files || []).slice(), state: item.state ? clone(item.state) : null });
      const i = shares.findIndex((x) => x.id === item.id);
      if (i >= 0) shares[i] = copy;
      else shares.push(copy);
    },
    remove: async (id) => {
      const i = shares.findIndex((x) => x.id === id);
      if (i >= 0) shares.splice(i, 1);
    },
  };
  // Settings on the phone: opts.settings gives the starting values; window.__settings shows what was saved.
  const settings = {
    get: () => Object.assign({}, window.__settings),
    set: (v) => {
      for (const k of ["key", "youtube", "model", "lite", "ponte"]) if (v && v[k] != null) window.__settings[k] = String(v[k]).trim();
    },
  };
  window.__settings = Object.assign({ key: "", youtube: "", model: "gemini-3.8-flash", lite: "gemini-3.5-flash-lite", ponte: "" }, opts.settings);
  // Gemini: opts.gemini.replies are answered in order (the last one repeats; {throw} fails with that error),
  // youtube is what youtubeInfo gives when there is a YouTube key, youtubeCode is what Google answers when it
  // refuses that key ("" for no answer), ping is the key test's answer.
  const g = opts.gemini || {};
  const replies = (g.replies || []).slice();
  window.__geminiCalls = [];
  const sample = {
    // A reply may carry {retry: {attempt, of}} and {model} (today's quota moved to the lite model) before {reply}.
    json: async (prompt, o) => {
      const op = o || {};
      if (!window.__settings.key) throw { code: "no_key" };
      window.__geminiCalls.push({ prompt, images: (op.images || []).length, video: op.video ? { type: op.video.type, size: op.video.size } : null, youtube: op.youtube || null });
      const next = replies.length > 1 ? replies.shift() : replies[0];
      if (next && next.retry && op.onRetry) op.onRetry(next.retry);
      if (next && next.model && op.onModel) op.onModel(next.model);
      await new Promise((resolve, reject) => {
        if (op.signal && op.signal.aborted) return reject({ code: "cancelled" });
        const t = setTimeout(resolve, g.delayMs || 30);
        if (op.signal) op.signal.addEventListener("abort", () => (clearTimeout(t), reject({ code: "cancelled" })), { once: true });
      });
      if (!next) throw { code: "failed" };
      if (next.throw) throw Object.assign({}, next.throw);
      return clone(next.reply !== undefined ? next.reply : next);
    },
    ping: async () => {
      if (g.ping && g.ping.throw) throw Object.assign({}, g.ping.throw);
      return g.ping || { ok: true, ms: 300, model: "gemini-3.8-flash" };
    },
    models: async () => ["gemini-3.8-flash", "gemini-3.5-flash-lite"],
    youtubeInfo: async () => (window.__settings.youtube && g.youtube ? clone(g.youtube) : null),
    youtubeOk: async () =>
      !window.__settings.youtube ? { ok: false, google: "", missing: true } : g.youtubeCode != null ? { ok: false, google: g.youtubeCode } : { ok: true, google: "" },
    limits: () => ({ inlineBytes: g.inlineBytes || 14 * 1024 * 1024, images: 10 }),
  };
  const ns = { db: opts.signedOut ? null : { doc: docRef, collection: colRef }, assets: ro ? null : assets, user, inbox, sample, settings };
  window.MestoloRuntime = {
    use: (name) => new Promise((r) => setTimeout(() => r(ns[name] || null), 20)),
  };
})();
