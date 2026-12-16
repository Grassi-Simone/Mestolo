const test = require("node:test");
const assert = require("node:assert/strict");

// The settings live in localStorage: a plain object stands in for it here.
const store = {};
globalThis.localStorage = {
  getItem: (k) => (Object.prototype.hasOwnProperty.call(store, k) ? store[k] : null),
  setItem: (k, v) => {
    store[k] = String(v);
  },
};
require("../src/runtime/settings.js");
const S = globalThis.MestoloSettings;

test("the YouTube key is kept apart from the Gemini key, under youtube-key", () => {
  assert.equal(S.get().youtube, "");
  S.set({ key: " CHIAVE-G ", youtube: " CHIAVE-YT " });
  assert.equal(store["gemini-key"], "CHIAVE-G");
  assert.equal(store["youtube-key"], "CHIAVE-YT");
  assert.equal(S.get().key, "CHIAVE-G");
  assert.equal(S.get().youtube, "CHIAVE-YT");
  S.set({ key: "ALTRA" });
  assert.equal(S.get().youtube, "CHIAVE-YT");
  S.set({ youtube: "" });
  assert.equal(S.get().youtube, "");
  assert.equal(S.get().key, "ALTRA");
});
