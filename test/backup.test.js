const test = require("node:test");
const assert = require("node:assert/strict");
const B = require("../src/runtime/backup.js");

const ID = "a".repeat(32);
const good = () => ({
  format: "mestolo-backup", version: 1, createdAt: 1, appVersion: "x",
  docs: [{ path: "ricette/r1", data: { title: "Torta" } }, { path: "piani/2026-12-07", data: { items: [] } }, { path: "spesa/2026-12-07", data: { checked: {} } }],
  blobs: [{ id: ID, type: "image/jpeg", data: "AAAA" }],
});

test("validate accepts a version 1 backup, as an object or as text", () => {
  assert.equal(B.validate(good()).ok, true);
  assert.equal(B.validate(JSON.stringify(good())).ok, true);
});

test("validate refuses what is not a Mestolo backup", () => {
  assert.match(B.validate("non è json").error, /non è un backup di Mestolo/);
  assert.match(B.validate(Object.assign(good(), { format: "altro" })).error, /non è un backup di Mestolo/);
});

test("validate refuses a backup from a newer Mestolo", () => {
  assert.match(B.validate(Object.assign(good(), { version: 2 })).error, /versione più nuova/);
});

test("validate refuses unknown paths, photo ids and missing lists", () => {
  const badPath = good();
  badPath.docs.push({ path: "segreti/x", data: {} });
  assert.equal(B.validate(badPath).ok, false);
  const badId = good();
  badId.blobs[0].id = "corto";
  assert.equal(B.validate(badId).ok, false);
  const noDocs = good();
  delete noDocs.docs;
  assert.equal(B.validate(noDocs).ok, false);
});

test("fileName uses the date", () => {
  assert.equal(B.fileName(new Date(2026, 11, 7)), "mestolo-backup-2026-12-07.json");
});
