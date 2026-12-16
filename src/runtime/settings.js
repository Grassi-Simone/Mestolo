// Mestolo's settings, kept only on this phone and never in the backup: the Gemini key, the key for the
// YouTube Data API (a separate Google Cloud key, optional), the models, and the address of the bridge that
// reads recipe sites. The key names match the phase 0 test page, so an address pasted there is already here.
(function (root) {
  "use strict";
  const DEFAULT_MODEL = "gemini-3.8-flash";
  const DEFAULT_LITE = "gemini-3.5-flash-lite";
  const KEYS = { key: "gemini-key", youtube: "youtube-key", model: "gemini-model", lite: "gemini-lite", ponte: "ponte-url" };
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
  root.MestoloSettings = {
    DEFAULT_MODEL: DEFAULT_MODEL,
    DEFAULT_LITE: DEFAULT_LITE,
    get: () => ({
      key: read(KEYS.key),
      youtube: read(KEYS.youtube),
      model: read(KEYS.model) || DEFAULT_MODEL,
      lite: read(KEYS.lite) || DEFAULT_LITE,
      ponte: read(KEYS.ponte),
    }),
    set: (v) => {
      for (const name of Object.keys(KEYS)) if (v && v[name] != null) write(KEYS[name], String(v[name]).trim());
    },
  };
})(typeof window !== "undefined" ? window : globalThis);
