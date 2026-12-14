// Builds dist/: one index.html with styles and scripts inline (logic, local runtime, app),
// plus every file under public/ copied as is. sw.js gets the version and the list of files to keep offline.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const at = (p) => new URL(p, import.meta.url);
const read = (p) => fs.readFileSync(at(p), "utf8");

// The runtime modules depend on each other in this order; missing ones are skipped.
const RUNTIME = ["db.js", "assets.js", "backup.js", "inbox.js", "settings.js", "gemini.js", "index.js"];
const FONTS = [
  ["Gabarito", 600, "gabarito-latin-600-normal.woff2"],
  ["Gabarito", 700, "gabarito-latin-700-normal.woff2"],
  ["Gabarito", 800, "gabarito-latin-800-normal.woff2"],
  ["Rethink Sans", 400, "rethink-sans-latin-400-normal.woff2"],
  ["Rethink Sans", 500, "rethink-sans-latin-500-normal.woff2"],
  ["Rethink Sans", 600, "rethink-sans-latin-600-normal.woff2"],
  ["Rethink Sans", 700, "rethink-sans-latin-700-normal.woff2"],
];

function listFiles(dir, base = dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    return e.isDirectory() ? listFiles(full, base) : [path.relative(base, full).split(path.sep).join("/")];
  });
}

const publicDir = at("./public/").pathname;
const publicFiles = fs.existsSync(publicDir) ? listFiles(publicDir).filter((f) => f !== "sw.js").sort() : [];

const css = read("./src/styles.css");
const body = read("./src/body.html");
const scripts = [["logic.js", read("./src/logic.js")], ["rules.js", read("./src/rules.js")], ["share.js", read("./src/share.js")]];
for (const name of RUNTIME) {
  if (fs.existsSync(at("./src/runtime/" + name))) scripts.push(["runtime/" + name, read("./src/runtime/" + name)]);
}
scripts.push(["app.js", read("./src/app.js")]);
for (const [name, src] of scripts) {
  if (/<\/script/i.test(src)) throw new Error(name + " contains </script");
}

// The version changes whenever anything the app is made of changes.
const hash = crypto.createHash("sha256");
for (const part of [css, body, read("./public/sw.js"), ...scripts.map((s) => s[1])]) hash.update(part);
for (const f of publicFiles) hash.update(f).update(fs.readFileSync(path.join(publicDir, f)));
const VERSION = hash.digest("hex").slice(0, 10);

const fontCss = FONTS.map(([family, weight, file]) => `@font-face{font-family:"${family}";font-style:normal;font-weight:${weight};font-display:swap;src:url(fonts/${file}) format("woff2")}`).join("\n");

const html = `<!DOCTYPE html>
<html lang="it">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Mestolo</title>
<link rel="manifest" href="manifest.webmanifest">
<meta name="theme-color" content="#cf3227" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#8f231b" media="(prefers-color-scheme: dark)">
<link rel="icon" href="icons/icon-192.png">
<style>
${fontCss}
${css}</style>
</head>
<body>
${body}
<script>window.MESTOLO_VERSION = "${VERSION}";</script>
${scripts.map(([, src]) => "<script>\n" + src + "</script>").join("\n")}
</body>
</html>
`;

fs.rmSync(at("./dist/"), { recursive: true, force: true });
fs.mkdirSync(at("./dist/"), { recursive: true });
fs.writeFileSync(at("./dist/index.html"), html);
if (fs.existsSync(publicDir)) fs.cpSync(publicDir, at("./dist/").pathname, { recursive: true });
const precache = ["./", ...publicFiles.filter((f) => !f.endsWith(".txt"))];
const sw = read("./public/sw.js")
  .replace('"__VERSION__"', JSON.stringify(VERSION))
  .replace("/* __PRECACHE__ */ []", JSON.stringify(precache))
  .replace("/* __INBOX__ */", () => read("./src/runtime/inbox.js"));
if (!sw.includes("MestoloInbox =")) throw new Error("sw.js: the inbox was not put in place");
fs.writeFileSync(at("./dist/sw.js"), sw);
console.log("dist/index.html", html.length, "bytes,", scripts.length, "scripts, version", VERSION);
