// Mestolo's document store on IndexedDB. It offers the interface the app used inside Claude:
// doc(path) and collection(path), with get, set, update, delete and onSnapshot.
(function () {
  "use strict";
  const VERSION = 1;
  const META = Object.freeze({ fromCache: false, hasPendingWrites: false });
  const clone = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));
  const parentOf = (path) => path.slice(0, path.lastIndexOf("/"));
  const idOf = (path) => path.slice(path.lastIndexOf("/") + 1);
  const randomId = () => Array.from(crypto.getRandomValues(new Uint8Array(10)), (b) => (b % 36).toString(36)).join("");

  const req = (r) => new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
  const done = (tx) => new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error("transaction aborted"));
  });

  // Errors carry the codes the app already understands.
  function storageError(e) {
    if (e && e.code && !(e instanceof DOMException)) return e;
    const quota = e && e.name === "QuotaExceededError";
    return { code: quota ? "quota_exceeded" : "unavailable", message: String((e && e.message) || e) };
  }

  function openIdb(name) {
    return new Promise((resolve, reject) => {
      const r = indexedDB.open(name, VERSION);
      r.onupgradeneeded = () => {
        const db = r.result;
        if (!db.objectStoreNames.contains("docs")) db.createObjectStore("docs", { keyPath: "path" });
        if (!db.objectStoreNames.contains("blobs")) db.createObjectStore("blobs", { keyPath: "id" });
      };
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
      r.onblocked = () => reject(new Error("database blocked by another tab"));
    });
  }

  async function open(name) {
    const idb = await openIdb(name || "mestolo");
    const docListeners = new Map();
    const colListeners = new Map();

    const docSnap = (path, data) => ({ id: idOf(path), exists: data !== undefined, data: () => clone(data), metadata: META });
    function querySnap(recs) {
      const docs = recs.map((r) => docSnap(r.path, r.data));
      return { docs: docs, size: docs.length, empty: !docs.length, docChanges: () => [], metadata: META };
    }

    async function readDoc(path) {
      const rec = await req(idb.transaction("docs", "readonly").objectStore("docs").get(path));
      return rec ? rec.data : undefined;
    }
    async function readChildren(path) {
      const range = IDBKeyRange.bound(path + "/", path + "/￿");
      const recs = await req(idb.transaction("docs", "readonly").objectStore("docs").getAll(range));
      const depth = path.split("/").length + 1;
      return recs.filter((r) => r.path.split("/").length === depth);
    }

    const fireDoc = (path, l) => readDoc(path).then((d) => l.next(docSnap(path, d)), (e) => l.error && l.error(storageError(e)));
    const fireCol = (path, l) => readChildren(path).then((recs) => l.next(querySnap(recs)), (e) => l.error && l.error(storageError(e)));
    function listen(map, path, l, fire) {
      let set = map.get(path);
      if (!set) map.set(path, (set = new Set()));
      set.add(l);
      fire(path, l);
      return () => set.delete(l);
    }
    function changed(path) {
      for (const l of docListeners.get(path) || []) fireDoc(path, l);
      const parent = parentOf(path);
      for (const l of colListeners.get(parent) || []) fireCol(parent, l);
    }

    // mutate(current) returns the new data, or undefined to delete; it may throw an app error.
    async function write(path, mutate) {
      try {
        const tx = idb.transaction("docs", "readwrite");
        const st = tx.objectStore("docs");
        const cur = await req(st.get(path));
        const next = mutate(cur ? cur.data : undefined);
        if (next === undefined) st.delete(path);
        else st.put({ path: path, data: next });
        await done(tx);
      } catch (e) {
        throw storageError(e);
      }
      changed(path);
    }

    function docRef(path) {
      return {
        id: idOf(path),
        path: path,
        get: async () => {
          try {
            return docSnap(path, await readDoc(path));
          } catch (e) {
            throw storageError(e);
          }
        },
        set: (data) => write(path, () => clone(data)),
        update: (data) =>
          write(path, (cur) => {
            if (cur === undefined) throw { code: "invalid_argument", message: "missing document " + path };
            return Object.assign(cur, clone(data));
          }),
        delete: () => write(path, () => undefined),
        onSnapshot: (next, error) => listen(docListeners, path, { next: next, error: error }, fireDoc),
        collection: (p) => colRef(path + "/" + p),
      };
    }
    function colRef(path) {
      return {
        path: path,
        doc: (id) => docRef(path + "/" + (id || randomId())),
        get: async () => {
          try {
            return querySnap(await readChildren(path));
          } catch (e) {
            throw storageError(e);
          }
        },
        onSnapshot: (next, error) => listen(colListeners, path, { next: next, error: error }, fireCol),
      };
    }

    async function allDocs() {
      const recs = await req(idb.transaction("docs", "readonly").objectStore("docs").getAll());
      return recs.map((r) => ({ path: r.path, data: clone(r.data) }));
    }

    // After a change made outside doc() (a restored backup), every listener reads its data again.
    function refresh() {
      for (const [path, set] of docListeners) for (const l of set) fireDoc(path, l);
      for (const [path, set] of colListeners) for (const l of set) fireCol(path, l);
    }

    return { doc: docRef, collection: colRef, allDocs: allDocs, refresh: refresh, idb: idb };
  }

  window.MestoloDB = { open: open };
})();
