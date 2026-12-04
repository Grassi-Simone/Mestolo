// Archivio della pagina di prova: lo usano sia la pagina sia il service worker.
self.MestoloProvaDB = (() => {
  const NAME = "mestolo-prova";
  const VERSION = 1;
  let opening = null;
  function open() {
    if (!opening) {
      opening = new Promise((resolve, reject) => {
        const req = indexedDB.open(NAME, VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          for (const s of ["shares", "visits", "log"]) {
            if (!db.objectStoreNames.contains(s)) db.createObjectStore(s, { keyPath: "id", autoIncrement: true });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    }
    return opening;
  }
  function run(store, mode, fn) {
    return open().then(
      (db) =>
        new Promise((resolve, reject) => {
          const tx = db.transaction(store, mode);
          const req = fn(tx.objectStore(store));
          tx.oncomplete = () => resolve(req ? req.result : undefined);
          tx.onerror = () => reject(tx.error);
          tx.onabort = () => reject(tx.error);
        })
    );
  }
  return {
    add: (store, value) => run(store, "readwrite", (s) => s.add(value)),
    all: (store) => run(store, "readonly", (s) => s.getAll()),
    del: (store, id) => run(store, "readwrite", (s) => s.delete(id)),
    clear: (store) => run(store, "readwrite", (s) => s.clear()),
  };
})();
