// Baut eine einzelne Deploy-Datei für die Edge Function `api` (für das Hochladen per MCP).
//   node scripts/bundle_api.mjs   →  dist/api/index.ts
// Fügt das Logik-Modul ein und lässt die langen Anleitungstexte der Übungen weg
// (die braucht nur die Web-App).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url)) + "/..";
const logic = `${root}/supabase/functions/_shared/logic`;
const order = ["types.ts", "exercises.ts", "plan.ts", "plates.ts", "watchformat.ts", "logic.ts", "events.ts"];
const TEXT_FIELDS = ["name", "category", "equipment", "muscles", "steps", "mistakes", "easier", "harder", "wrist", "note"];

const strip = (src) =>
  src
    .replace(/^import[\s\S]*?from\s+"\.[^"]*";\n/gm, "")
    .replace(/^export \* from "\.[^"]*";\n/gm, "")
    .replace(/^export \{[^}]*\} from "\.[^"]*";\n/gm, "");

let out = "// ERZEUGT mit server/scripts/bundle_api.mjs – nicht von Hand ändern.\n";
for (const f of order) {
  let src = strip(fs.readFileSync(`${logic}/${f}`, "utf8"));
  if (f === "exercises.ts") {
    // Textfelder (auch mehrzeilige Arrays) entfernen; Exercise-Typ bekommt sie optional
    for (const k of TEXT_FIELDS) {
      src = src.replace(new RegExp(`^    ${k}: \\[\\n[\\s\\S]*?^    \\],\\n`, "gm"), "");
      src = src.replace(new RegExp(`^    ${k}: .*\\n`, "gm"), "");
    }
    src = src.replace(/^\/\/.*\n/gm, "");
  }
  out += `\n// ===== ${f} =====\n` + src;
}
// Felder im Typ optional machen, die oben entfernt wurden
out = out.replace(/(\n  )(name|category|equipment|muscles|steps|mistakes|easier|harder): /g, "$1$2?: ");
const api = fs.readFileSync(`${root}/supabase/functions/api/index.ts`, "utf8")
  .replace(/^import \{[^}]*\} from "\.\.\/_shared\/[^"]*";\n/gm, "");
const imports = api.match(/^import .*;\n/gm) ?? [];
out = imports.join("") + out + "\n// ===== api/index.ts =====\n" + api.replace(/^import .*;\n/gm, "");
// Kommentare (ganze Zeilen und /** */-Blöcke) weglassen, damit die Datei klein bleibt
out = out.replace(/^\s*\/\*\*[\s\S]*?\*\/\n/gm, "").replace(/^\s*\/\/(?! =====).*\n/gm, "").replace(/\n{3,}/g, "\n\n");
out = "// ERZEUGT mit server/scripts/bundle_api.mjs aus supabase/functions – nicht von Hand ändern.\n" + out;
fs.mkdirSync(`${root}/dist/api`, { recursive: true });
fs.writeFileSync(`${root}/dist/api/index.ts`, out);
console.log(`dist/api/index.ts: ${out.length} Zeichen`);
