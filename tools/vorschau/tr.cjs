const ts = require("/usr/share/code/resources/app/extensions/node_modules/typescript/lib/typescript.js");
const fs = require("fs"), path = require("path");
const [src, out] = process.argv.slice(2);
for (const f of fs.readdirSync(src)) {
  if (!f.endsWith(".ts") || f.endsWith("_test.ts")) continue;
  const code = fs.readFileSync(path.join(src, f), "utf8");
  const js = ts.transpileModule(code, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText
    .replace(/from "(\.\/[^"]+)\.ts"/g, 'from "$1.mjs"');
  fs.writeFileSync(path.join(out, f.replace(/\.ts$/, ".mjs")), js);
}
