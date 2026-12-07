// Builds dist/: one index.html with styles and scripts inline (logic, local runtime, app),
// plus every file under public/ copied as is.
import fs from "node:fs";

const at = (p) => new URL(p, import.meta.url);
const read = (p) => fs.readFileSync(at(p), "utf8");

// The runtime modules depend on each other in this order; missing ones are skipped.
const RUNTIME = ["settings.js", "db.js", "assets.js", "gemini.js", "backup.js", "index.js"];

const css = read("./src/styles.css");
const body = read("./src/body.html");
const scripts = [["logic.js", read("./src/logic.js")]];
for (const name of RUNTIME) {
  if (fs.existsSync(at("./src/runtime/" + name))) scripts.push(["runtime/" + name, read("./src/runtime/" + name)]);
}
scripts.push(["app.js", read("./src/app.js")]);
for (const [name, src] of scripts) {
  if (/<\/script/i.test(src)) throw new Error(name + " contains </script");
}

const html = `<!DOCTYPE html>
<html lang="it">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Mestolo</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Gabarito:wght@600;700;800&family=Rethink+Sans:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
${css}</style>
</head>
<body>
${body}
${scripts.map(([, src]) => "<script>\n" + src + "</script>").join("\n")}
</body>
</html>
`;

fs.rmSync(at("./dist/"), { recursive: true, force: true });
fs.mkdirSync(at("./dist/"), { recursive: true });
fs.writeFileSync(at("./dist/index.html"), html);
if (fs.existsSync(at("./public/"))) fs.cpSync(at("./public/"), at("./dist/"), { recursive: true });
console.log("dist/index.html", html.length, "bytes,", scripts.length, "scripts");
