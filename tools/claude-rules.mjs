// The instructions Claude follows to transcribe a recipe for Mestolo, kept in the Claude project
// where the transcriptions happen. Claude answers with one json block; the app saves it as it is
// (see readyRecipe in src/logic.js). The rules and the example come from src/rules.js, which also
// gives them to Gemini inside the app: they are the app's contract.
// Usage: node tools/claude-rules.mjs out.md   (then the file replaces the document in the project)
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const R = createRequire(import.meta.url)("../src/rules.js");

export function claudeRules() {
  return `# Mestolo: trascrivere una ricetta con Claude

Usa queste istruzioni quando Simone ti manda uno o più screenshot, una foto, un link o il testo di una ricetta e scrive "Mestolo" o "per Mestolo". Le ricette entrano nell'app Mestolo del suo telefono solo da qui.

## Cosa rispondere

Un solo blocco di codice json e nient'altro, scritto direttamente nella risposta e mai in un artifact o in un file: niente introduzione, niente commenti, niente etichette di certezza. Simone lo copia con il tasto Copia e in Mestolo tocca "Incolla la ricetta di Claude": l'app lo salva così com'è.

Il primo campo è sempre \`"mestolo": 1\`: senza, l'app non riconosce la ricetta. Se gli screenshot sono più di uno, sono parti della stessa ricetta, nell'ordine in cui arrivano.

La forma è questa:

\`\`\`json
${R.EXAMPLE}
\`\`\`

## Regole

${R.rules("claude")}

I valori per porzione (calorie, proteine, carboidrati, zuccheri, grassi, fibre e sale) li calcola l'app da "grams", "eaten" e "per100": scrivili per ogni ingrediente, anche quando la dose è "q.b." (stima una quantità ragionevole).
`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = process.argv[2];
  if (!out) {
    console.error("Uso: node tools/claude-rules.mjs <file.md>");
    process.exit(1);
  }
  const doc = claudeRules();
  fs.writeFileSync(out, doc);
  console.log(out + ": " + doc.length + " caratteri");
}
