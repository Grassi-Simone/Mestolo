// In-memory stand-in for Mestolo's runtime (db, sample, assets, user): same interface as src/runtime. Test-only.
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
  }

  const REPLY = opts.sampleReply || {
    title: "Vellutata di zucca", author: "Chef Pinco", course: "primo", servings: "4", prepMin: 15, cookMin: 30,
    ingredients: [
      { qty: 800, unit: "g", name: "zucca", note: "a cubetti", aisle: "Frutta e verdura" },
      { qty: 1, unit: "", name: "cipolla", note: "", aisle: "Frutta e verdura" },
      { qty: "1/2", unit: "l", name: "brodo vegetale", note: "", aisle: "Dispensa" },
    ],
    steps: ["1. Soffriggi la cipolla.", "2. Aggiungi zucca e brodo e cuoci 30 minuti.", "3. Frulla."],
    nutrition: { kcal: 160, protein: 4, carbs: 28, fat: 4 },
  };
  const sample = async () => ({ text: "ok", truncated: false });
  sample.json = async (input, o) => {
    window.__lastPrompt = input;
    window.__lastImages = o && o.images ? o.images.length : 0;
    await new Promise((r) => setTimeout(r, 300));
    if (o && o.onText) o.onText({ text: '{"title"', delta: '{"title"' });
    await new Promise((r) => setTimeout(r, 200));
    if (opts.sampleError) throw opts.sampleError;
    return clone(REPLY);
  };
  sample.ping = async () => {
    if (opts.sampleError) throw opts.sampleError;
    return { ok: true, ms: 5 };
  };
  sample.limits = async () => ({
    maxPromptBytes: 262144,
    images: { maxCount: 5, maxInputBytes: 20000000, mediaTypes: ["image/jpeg", "image/png", "image/webp", "image/gif"] },
  });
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
  const settings = {
    get: () => ({ key: localStorage.getItem("gemini-key") || "", model: localStorage.getItem("gemini-model") || "gemini-flash-lite-latest" }),
    set: (v) => {
      if (v.key != null) localStorage.setItem("gemini-key", v.key);
      if (v.model != null) localStorage.setItem("gemini-model", v.model);
    },
  };
  const ns = { db: opts.signedOut ? null : { doc: docRef, collection: colRef }, sample: opts.noSample ? null : sample, assets: ro ? null : assets, user, settings };
  window.MestoloRuntime = {
    use: (name) => new Promise((r) => setTimeout(() => r(ns[name] || null), 20)),
  };
})();
