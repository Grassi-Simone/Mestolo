// Turns a dump of Mestolo's database in Claude into a Mestolo backup (format 1), ready for
// "Ripristina backup" in the app. Usage: node tools/claude-export.mjs dump.json > mestolo-backup.json
// dump.json: {docs: {"ricette/<id>": data, …}, assets: {"<id>": {type, base64}}}
import crypto from "node:crypto";
import fs from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const B = createRequire(import.meta.url)("../src/runtime/backup.js");
const PHOTO_ID = /^[A-Za-z0-9]{32}$/;
const newPhotoId = () => "a" + Array.from(crypto.randomBytes(31), (b) => (b % 36).toString(36)).join("");

export function convert(dump, now = Date.now()) {
  // Claude's asset ids may not have the shape the app's photos use: those get a new id, and their recipes follow.
  const ids = new Map();
  const blobs = Object.entries(dump.assets || {}).map(([id, a]) => {
    const nid = PHOTO_ID.test(id) ? id : newPhotoId();
    ids.set(id, nid);
    return { id: nid, type: a.type, data: a.base64 };
  });
  const docs = Object.entries(dump.docs || {})
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([path, data]) => {
      const d = JSON.parse(JSON.stringify(data));
      if (path.startsWith("ricette/") && d && d.photoId && ids.has(d.photoId)) d.photoId = ids.get(d.photoId);
      return { path: path, data: d };
    });
  const out = { format: "mestolo-backup", version: 1, createdAt: now, appVersion: "da Mestolo in Claude", docs: docs, blobs: blobs };
  const v = B.validate(out);
  if (!v.ok) throw new Error(v.error);
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dump = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
  process.stdout.write(JSON.stringify(convert(dump)));
}
