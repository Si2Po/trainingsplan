// Erzeugt web/data.js aus dem Logik-Modul (Übungen mit Anleitungen, Pläne A/B, Leiter-Stufen),
// damit die Web-App ohne Build dieselben Daten nutzt.   node scripts/web_data.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url)) + "/..";
const logic = `${root}/supabase/functions/_shared/logic`;

const stripTypes = (src) =>
  src
    .replace(/^import[\s\S]*?;\n/gm, "")
    .replace(/^export interface \w+ \{[\s\S]*?^\}\n/gm, "")
    .replace(/:\s*(?:PlanEntry\[\]|PlanEntry|Exercise\[\]|Record<[^=]*?>)\s*=/g, " =")
    .replace(/ as const/g, "");

const bands = fs.readFileSync(`${logic}/types.ts`, "utf8").match(/export const BANDS = (\[[^\]]*\])/)[1];
let out = "// ERZEUGT mit server/scripts/web_data.mjs aus dem Logik-Modul – nicht von Hand ändern.\n\n";
out += `export const BANDS = ${bands};\n\n`;
out += stripTypes(fs.readFileSync(`${logic}/exercises.ts`, "utf8")) + "\n";
out += stripTypes(fs.readFileSync(`${logic}/plan.ts`, "utf8"));
fs.writeFileSync(`${root}/../web/data.js`, out);
console.log("web/data.js:", out.length, "Zeichen");
