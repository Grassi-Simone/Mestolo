// Mestolo's service worker. For now it only serves the photos kept in IndexedDB at "_blob/<id>".
"use strict";
const DB_NAME = "mestolo";
const BLOB_PATH = /\/_blob\/([A-Za-z0-9]{32})$/;
let dbPromise = null;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

// Opens the app's database without ever creating it: only the app defines its stores.
function openDb() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const r = indexedDB.open(DB_NAME);
      r.onupgradeneeded = () => r.transaction.abort();
      r.onsuccess = () => {
        const db = r.result;
        db.onversionchange = () => {
          db.close();
          dbPromise = null;
        };
        resolve(db);
      };
      r.onerror = () => {
        dbPromise = null;
        reject(r.error);
      };
    });
  }
  return dbPromise;
}

async function photo(id) {
  try {
    const db = await openDb();
    const rec = await new Promise((resolve, reject) => {
      const r = db.transaction("blobs", "readonly").objectStore("blobs").get(id);
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    if (rec) return new Response(rec.blob, { headers: { "Content-Type": rec.type, "Cache-Control": "no-store" } });
  } catch (e) {
    /* no database yet, or no photo store: same answer as a missing photo */
  }
  return new Response("", { status: 404 });
}

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  const m = event.request.method === "GET" && url.origin === self.location.origin && BLOB_PATH.exec(url.pathname);
  if (m) event.respondWith(photo(m[1]));
});
