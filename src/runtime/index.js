// Mestolo's local runtime: the interface the app had inside Claude (use("db"), use("sample"), …),
// backed by this phone's storage and by Gemini. It also starts the service worker that serves the
// photos and receives what other apps share.
(function () {
  "use strict";
  // A runtime already in place (the test double of the interface checks) is left alone.
  if (window.MestoloRuntime) return;
  let store = null;
  const openStore = () => (store = store || window.MestoloDB.open("mestolo"));
  const user = { can: async () => true, isOwner: async () => true, canEdit: async () => true };
  const services = {
    db: () => openStore(),
    assets: async () => window.MestoloAssets.create(await openStore()),
    sample: async () => (window.MestoloGemini && window.MestoloSettings ? window.MestoloGemini.create(window.MestoloSettings) : null),
    settings: async () => window.MestoloSettings || null,
    backup: async () => ({
      export: async () => ({ blob: await window.MestoloBackup.exportAll(await openStore()), name: window.MestoloBackup.fileName() }),
      restore: async (text) => window.MestoloBackup.restore(await openStore(), text),
      validate: (text) => window.MestoloBackup.validate(text),
    }),
    user: async () => user,
    inbox: async () => (window.caches && window.MestoloInbox ? window.MestoloInbox.create(window.caches, new URL("./", location.href).href) : null),
  };
  window.MestoloRuntime = {
    use: (name) => (services[name] ? services[name]() : Promise.resolve(null)),
  };
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
})();
