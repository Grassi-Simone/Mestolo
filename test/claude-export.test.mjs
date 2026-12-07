import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { convert } from "../tools/claude-export.mjs";

const B = createRequire(import.meta.url)("../src/runtime/backup.js");
const GOOD_ID = "b".repeat(32);
const dump = () => ({
  docs: {
    "ricette/rrisotto": { title: "Risotto alla zucca", photoId: GOOD_ID },
    "ricette/rtorta": { title: "Torta di mele", photoId: "asset-7_x" },
    "piani/2026-12-07": { items: [{ id: "p1", day: "2026-12-07", meal: "cena", recipeId: "rrisotto", servings: 2 }] },
    "spesa/2026-12-07": { checked: {}, extras: [] },
  },
  assets: { [GOOD_ID]: { type: "image/jpeg", base64: "AAAA" }, "asset-7_x": { type: "image/png", base64: "BBBB" } },
});

test("convert gives a backup the app accepts, with the same documents and ids", () => {
  const out = convert(dump(), 5);
  assert.equal(B.validate(out).ok, true);
  assert.equal(out.createdAt, 5);
  assert.deepEqual(out.docs.map((d) => d.path), ["piani/2026-12-07", "ricette/rrisotto", "ricette/rtorta", "spesa/2026-12-07"]);
  assert.equal(out.docs[1].data.title, "Risotto alla zucca");
  const kept = out.blobs.find((b) => b.id === GOOD_ID);
  assert.deepEqual(kept, { id: GOOD_ID, type: "image/jpeg", data: "AAAA" });
});

test("a photo id the app would refuse gets a valid one, and its recipe follows it", () => {
  const out = convert(dump(), 5);
  const torta = out.docs.find((d) => d.path === "ricette/rtorta").data;
  assert.match(torta.photoId, /^[A-Za-z0-9]{32}$/);
  const moved = out.blobs.find((b) => b.id === torta.photoId);
  assert.deepEqual(moved, { id: torta.photoId, type: "image/png", data: "BBBB" });
});

test("convert refuses a dump with documents the app does not know", () => {
  const bad = dump();
  bad.docs["altro/x"] = {};
  assert.throws(() => convert(bad, 5), /dati non validi/);
});

test("with the phone's backup, convert keeps the phone's data and adds Claude's", () => {
  const PHONE_ID = "c".repeat(32);
  const phone = {
    format: "mestolo-backup", version: 1, createdAt: 1, appVersion: "x",
    docs: [
      { path: "ricette/rnuova", data: { title: "Ricetta del telefono", photoId: PHONE_ID } },
      { path: "piani/2026-12-07", data: { items: [] } },
    ],
    blobs: [{ id: PHONE_ID, type: "image/webp", data: "CCCC" }],
  };
  const out = convert(dump(), 5, phone);
  assert.equal(B.validate(out).ok, true);
  const paths = out.docs.map((d) => d.path);
  for (const p of ["ricette/rnuova", "ricette/rrisotto", "ricette/rtorta", "spesa/2026-12-07", "piani/2026-12-07"]) assert.ok(paths.includes(p), p);
  // the phone is newer: where both have the same document, the phone's stays
  assert.deepEqual(out.docs.find((d) => d.path === "piani/2026-12-07").data, { items: [] });
  assert.deepEqual(out.blobs.find((b) => b.id === PHONE_ID), { id: PHONE_ID, type: "image/webp", data: "CCCC" });
  assert.equal(out.blobs.length, 3);
});

test("convert refuses a phone backup the app would refuse", () => {
  assert.throws(() => convert(dump(), 5, { format: "altro" }), /non è un backup di Mestolo/);
});
