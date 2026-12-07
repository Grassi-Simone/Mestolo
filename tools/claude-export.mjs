// Turns a dump of Mestolo's database in Claude into a Mestolo backup (format 1), ready for
// "Ripristina backup" in the app. Restoring replaces everything on the phone, so when the phone
// already has data, pass its backup too: the result holds both.
// Usage: node tools/claude-export.mjs dump.json [phone-backup.json] > mestolo-backup.json
// dump.json: {docs: {"ricette/<id>": data, …}, assets: {"<id>": {type, base64}}}
import crypto from "node:crypto";
import fs from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const B = createRequire(import.meta.url)("../src/runtime/backup.js");
const PHOTO_ID = /^[A-Za-z0-9]{32}$/;
const newPhotoId = () => "a" + Array.from(crypto.randomBytes(31), (b) => (b % 36).toString(36)).join("");

export function convert(dump, now = Date.now(), phone = null) {
  let kept = null;
  if (phone != null) {
    const pv = B.validate(phone);
    if (!pv.ok) throw new Error(pv.error);
    kept = pv.data;
  }
  // Claude's asset ids may not have the shape the app's photos use: those get a new id, and their recipes follow.
  const ids = new Map();
  const blobs = Object.entries(dump.assets || {}).map(([id, a]) => {
    const nid = PHOTO_ID.test(id) ? id : newPhotoId();
    ids.set(id, nid);
    return { id: nid, type: a.type, data: a.base64 };
  });
  const docs = new Map(
    Object.entries(dump.docs || {}).map(([path, data]) => {
      const d = JSON.parse(JSON.stringify(data));
      if (path.startsWith("ricette/") && d && d.photoId && ids.has(d.photoId)) d.photoId = ids.get(d.photoId);
      return [path, { path: path, data: d }];
    })
  );
  const photos = new Map(blobs.map((b) => [b.id, b]));
  // The phone is newer: where both have the same document or photo, the phone's stays.
  if (kept) {
    for (const d of kept.docs) docs.set(d.path, d);
    for (const b of kept.blobs) photos.set(b.id, b);
  }
  const sorted = Array.from(docs.values()).sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  const out = { format: "mestolo-backup", version: 1, createdAt: now, appVersion: "da Mestolo in Claude", docs: sorted, blobs: Array.from(photos.values()) };
  const v = B.validate(out);
  if (!v.ok) throw new Error(v.error);
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dump = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
  const phone = process.argv[3] ? fs.readFileSync(process.argv[3], "utf8") : null;
  process.stdout.write(JSON.stringify(convert(dump, Date.now(), phone)));
}
