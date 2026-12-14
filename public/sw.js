// Mestolo's service worker: keeps the app on the phone so it opens without a network,
// serves the photos kept in IndexedDB at "_blob/<id>", receives what other apps share with Mestolo
// (Android's Share menu posts it to "condividi") and moves to a new version at the next opening.
// build.mjs fills in VERSION and PRECACHE, and puts src/runtime/inbox.js in place of the comment below.
"use strict";
/* __INBOX__ */
const VERSION = "__VERSION__";
const PRECACHE = /* __PRECACHE__ */ [];
const CACHE = "mestolo-" + VERSION;
const DB_NAME = "mestolo";
const BLOB_PATH = /\/_blob\/([A-Za-z0-9]{32})$/;
let dbPromise = null;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE.map((u) => new Request(u, { cache: "reload" }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("mestolo-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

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

// Every page of the app is the same document: it answers from the cache, the network only if the cache is empty.
async function fromCache(request, key) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(key || request);
  return hit || fetch(request);
}

// A share from another app: it is kept in the inbox and the app opens on the shares screen.
async function receive(req) {
  const scope = self.registration.scope;
  try {
    const form = await req.formData();
    const text = (name) => {
      const v = form.get(name);
      return typeof v === "string" ? v : "";
    };
    const files = form.getAll("media").filter((f) => f && typeof f === "object" && f.size > 0);
    const random = Math.random().toString(36).slice(2).padEnd(4, "0").slice(0, 4);
    await self.MestoloInbox.create(caches, scope).save({
      id: "s" + Date.now().toString(36) + random,
      at: Date.now(),
      title: text("title"),
      text: text("text"),
      url: text("url"),
      files: files.map((f) => ({ name: f.name || "", type: f.type || "", size: f.size, blob: f })),
    });
  } catch (e) {
    /* nothing kept: the shares screen opens and finds nothing new */
  }
  return Response.redirect(scope + "#condividi", 303);
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method === "POST" && req.url === new URL("condividi", self.registration.scope).href) return event.respondWith(receive(req));
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  const m = BLOB_PATH.exec(url.pathname);
  if (m) return event.respondWith(photo(m[1]));
  if (req.mode === "navigate") return event.respondWith(fromCache(req, new URL("./", self.registration.scope).href));
  const rel = url.pathname.slice(new URL(self.registration.scope).pathname.length);
  if (PRECACHE.includes(rel)) event.respondWith(fromCache(req));
});
