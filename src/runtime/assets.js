// Mestolo's photos: blobs kept in IndexedDB next to the documents. The service worker
// serves them at "_blob/<id>", a path relative to the app, so <img> tags work as before.
(function () {
  "use strict";
  const req = (r) => new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
  const done = (tx) => new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error("transaction aborted"));
  });
  const newId = () => "a" + Array.from(crypto.getRandomValues(new Uint8Array(31)), (b) => (b % 36).toString(36)).join("");

  // The app already shows "Spazio per le foto esaurito." for quota_or_state.
  function photoError(e) {
    const quota = e && e.name === "QuotaExceededError";
    return { code: quota ? "quota_or_state" : "unavailable", message: String((e && e.message) || e) };
  }

  function create(store) {
    const idb = store.idb;
    return {
      upload: async (blob, opts) => {
        const type = (opts && opts.type) || blob.type || "application/octet-stream";
        const rec = { id: newId(), blob: blob, type: type, size: blob.size, createdAt: Date.now() };
        try {
          const tx = idb.transaction("blobs", "readwrite");
          tx.objectStore("blobs").put(rec);
          await done(tx);
        } catch (e) {
          throw photoError(e);
        }
        return { id: rec.id, url: "_blob/" + rec.id, sizeBytes: rec.size, contentType: type };
      },
      get: async (id) => {
        const rec = await req(idb.transaction("blobs", "readonly").objectStore("blobs").get(id));
        return rec ? rec.blob : null;
      },
      delete: async (id) => {
        const tx = idb.transaction("blobs", "readwrite");
        tx.objectStore("blobs").delete(id);
        await done(tx);
        return { deleted: true };
      },
      list: async () => {
        const recs = await req(idb.transaction("blobs", "readonly").objectStore("blobs").getAll());
        const assets = recs.map((r) => ({ id: r.id, sizeBytes: r.size, contentType: r.type }));
        return { assets: assets, usage: { files: assets.length, bytes: assets.reduce((n, a) => n + a.sizeBytes, 0) } };
      },
    };
  }

  window.MestoloAssets = { create: create };
})();
