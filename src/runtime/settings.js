// Mestolo's settings, kept only on this phone. The key names match the phase 0 test page,
// so a key pasted there is already here.
(function () {
  "use strict";
  const DEFAULT_MODEL = "gemini-flash-lite-latest";
  const read = (k) => {
    try {
      return (localStorage.getItem(k) || "").trim();
    } catch (e) {
      return "";
    }
  };
  const write = (k, v) => {
    try {
      localStorage.setItem(k, v);
    } catch (e) {
      /* storage unavailable: the value lasts only for this visit */
    }
  };
  window.MestoloSettings = {
    DEFAULT_MODEL: DEFAULT_MODEL,
    get: () => ({ key: read("gemini-key"), model: read("gemini-model") || DEFAULT_MODEL }),
    set: (v) => {
      if (v.key != null) write("gemini-key", String(v.key).trim());
      if (v.model != null) write("gemini-model", String(v.model).trim() || DEFAULT_MODEL);
    },
  };
})();
