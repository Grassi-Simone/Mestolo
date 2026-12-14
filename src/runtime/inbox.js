// What other apps share with Mestolo waits here until the app turns it into a recipe: the service worker
// receives the share (Android's Share menu) and saves it, the app lists it and removes it when done.
// It lives in the Cache API under "condivisioni", which the service worker's cleanup of old versions
// leaves alone: an update of the app never loses a share. Used by the page and, inlined by build.mjs,
// by the service worker.
(function (root) {
  "use strict";
  const CACHE = "condivisioni";

  // cacheStorage: the page's or the worker's `caches`; base: the app's address (the service worker's scope).
  function create(cacheStorage, base) {
    const dir = new URL("condivisioni/", base).href;
    const open = () => cacheStorage.open(CACHE);
    const metaUrl = (id) => dir + id + ".json";
    const fileUrl = (id, n) => dir + id + "/" + n;

    async function drop(cache, id) {
      const keys = await cache.keys();
      const mine = keys.filter((k) => k.url === metaUrl(id) || k.url.startsWith(dir + id + "/"));
      await Promise.all(mine.map((k) => cache.delete(k)));
    }

    // Replaces every entry of item.id. The files go first, so a list never finds a share without its files.
    async function save(item) {
      if (!/^[A-Za-z0-9_-]+$/.test(String(item.id))) throw new Error("bad share id");
      const cache = await open();
      await drop(cache, item.id);
      const files = item.files || [];
      for (let n = 0; n < files.length; n++) {
        const f = files[n];
        await cache.put(fileUrl(item.id, n), new Response(f.blob, { headers: { "Content-Type": f.type || "application/octet-stream" } }));
      }
      const meta = {
        id: item.id,
        at: item.at,
        title: item.title || "",
        text: item.text || "",
        url: item.url || "",
        files: files.map((f, n) => ({ n: n, name: f.name || "", type: f.type || "", size: f.size || 0 })),
        state: item.state || null,
      };
      await putMeta(cache, meta);
    }

    function putMeta(cache, meta) {
      return cache.put(metaUrl(meta.id), new Response(JSON.stringify(meta), { headers: { "Content-Type": "application/json" } }));
    }

    // What the app says about the share after a try (an error, a choice), kept with it; null clears it.
    async function setState(id, state) {
      const cache = await open();
      const hit = await cache.match(metaUrl(id));
      if (!hit) return;
      const meta = await hit.json();
      meta.state = state || null;
      await putMeta(cache, meta);
    }

    // Every share, oldest first, each file with its blob. A damaged entry is skipped, not fatal.
    async function list() {
      const cache = await open();
      const keys = (await cache.keys()).filter((k) => k.url.startsWith(dir) && /^[A-Za-z0-9_-]+\.json$/.test(k.url.slice(dir.length)));
      const out = [];
      for (const k of keys) {
        try {
          const meta = await (await cache.match(k)).json();
          const files = [];
          for (const f of meta.files || []) {
            const hit = await cache.match(fileUrl(meta.id, f.n));
            if (hit) files.push({ name: f.name, type: f.type, size: f.size, blob: await hit.blob() });
          }
          out.push({ id: meta.id, at: meta.at, title: meta.title || "", text: meta.text || "", url: meta.url || "", files: files, state: meta.state || null });
        } catch (e) {
          /* unreadable entry: left out of the list */
        }
      }
      return out.sort((a, b) => a.at - b.at);
    }

    async function remove(id) {
      await drop(await open(), id);
    }

    return { list: list, save: save, remove: remove, setState: setState };
  }

  root.MestoloInbox = { create: create, CACHE: CACHE };
})(typeof self !== "undefined" ? self : this);
