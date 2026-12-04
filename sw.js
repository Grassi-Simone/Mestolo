// Service worker della pagina di prova: riceve le condivisioni dalle altre app.
importScripts("db.js");

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== "POST" || !url.pathname.endsWith("/condividi")) return;
  event.respondWith(
    (async () => {
      try {
        const form = await event.request.formData();
        const files = form.getAll("media").filter((f) => f && typeof f === "object" && f.size > 0);
        await self.MestoloProvaDB.add("shares", {
          at: Date.now(),
          title: String(form.get("title") || ""),
          text: String(form.get("text") || ""),
          url: String(form.get("url") || ""),
          files: files.map((f) => ({ name: f.name || "", type: f.type || "", size: f.size, blob: f })),
        });
      } catch (err) {
        await self.MestoloProvaDB.add("log", { at: Date.now(), kind: "condivisione", text: "errore nel service worker: " + err });
      }
      return Response.redirect(new URL("./?condiviso=1", self.registration.scope).href, 303);
    })()
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) =>
      list.length ? list[0].focus() : self.clients.openWindow(self.registration.scope)
    )
  );
});
