// Mestolo's backup: one JSON file with every document and photo, to keep on Drive and restore
// on an empty app. It never contains the settings or the Gemini key.
(function (root) {
  "use strict";
  const FORMAT = "mestolo-backup";
  const VERSION = 1;
  const PATH = /^(ricette|piani|spesa)\/[\w-]+$/;
  const BLOB_ID = /^[A-Za-z0-9]{32}$/;
  const NOT_BACKUP = "Il file non è un backup di Mestolo.";

  function validate(json) {
    let data = json;
    if (typeof json === "string") {
      try {
        data = JSON.parse(json);
      } catch (e) {
        return { ok: false, error: NOT_BACKUP };
      }
    }
    if (!data || typeof data !== "object" || data.format !== FORMAT) return { ok: false, error: NOT_BACKUP };
    if (!Number.isInteger(data.version) || data.version < 1) return { ok: false, error: NOT_BACKUP };
    if (data.version > VERSION) return { ok: false, error: "Questo backup viene da una versione più nuova di Mestolo: aggiorna l'app e riprova." };
    if (!Array.isArray(data.docs) || !Array.isArray(data.blobs)) return { ok: false, error: "Il backup è incompleto." };
    for (const d of data.docs) {
      if (!d || typeof d.path !== "string" || !PATH.test(d.path) || !d.data || typeof d.data !== "object") return { ok: false, error: "Il backup contiene dati non validi." };
    }
    for (const b of data.blobs) {
      if (!b || typeof b.id !== "string" || !BLOB_ID.test(b.id) || typeof b.type !== "string" || typeof b.data !== "string") return { ok: false, error: "Il backup contiene foto non valide." };
    }
    return { ok: true, data: data };
  }

  function fileName(date) {
    const d = date || new Date();
    const two = (n) => String(n).padStart(2, "0");
    return "mestolo-backup-" + d.getFullYear() + "-" + two(d.getMonth() + 1) + "-" + two(d.getDate()) + ".json";
  }

  const done = (tx) => new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error("transaction aborted"));
  });

  async function toBase64(blob) {
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let s = "";
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }
  function fromBase64(data, type) {
    const s = atob(data);
    const bytes = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
    return new Blob([bytes], { type: type });
  }

  async function exportAll(store) {
    const docs = await store.allDocs();
    const recs = await new Promise((resolve, reject) => {
      const r = store.idb.transaction("blobs", "readonly").objectStore("blobs").getAll();
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    const blobs = [];
    for (const r of recs) blobs.push({ id: r.id, type: r.type, data: await toBase64(r.blob) });
    const out = { format: FORMAT, version: VERSION, createdAt: Date.now(), appVersion: root.MESTOLO_VERSION || "", docs: docs, blobs: blobs };
    return new Blob([JSON.stringify(out)], { type: "application/json" });
  }

  // Replaces everything in one transaction: either the whole backup is in, or nothing changed.
  async function restore(store, json) {
    const v = validate(json);
    if (!v.ok) throw { code: "invalid_backup", message: v.error };
    const now = Date.now();
    const blobs = v.data.blobs.map((b) => {
      const blob = fromBase64(b.data, b.type);
      return { id: b.id, blob: blob, type: b.type, size: blob.size, createdAt: now };
    });
    const tx = store.idb.transaction(["docs", "blobs"], "readwrite");
    const docs = tx.objectStore("docs");
    const photos = tx.objectStore("blobs");
    docs.clear();
    photos.clear();
    for (const d of v.data.docs) docs.put({ path: d.path, data: d.data });
    for (const b of blobs) photos.put(b);
    await done(tx);
    if (store.refresh) store.refresh();
    const count = (prefix) => v.data.docs.filter((d) => d.path.startsWith(prefix + "/")).length;
    return { recipes: count("ricette"), plans: count("piani"), groceries: count("spesa"), photos: blobs.length };
  }

  const api = { validate: validate, fileName: fileName, exportAll: exportAll, restore: restore };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.MestoloBackup = api;
})(typeof window !== "undefined" ? window : globalThis);
