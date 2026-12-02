// Erzeugt feste Testdaten für die Uhr-App (Spec 7, Schritt 3).
//   deno run scripts/watch_testdata.ts > ../watch/src/c/testdata.h
import { buildPreload, withDefaults } from "../supabase/functions/_shared/logic/logic.ts";
import { encodePreload } from "../supabase/functions/_shared/logic/watchformat.ts";

const settings = withDefaults({
  body: { weightKg: 80 },
  loads: { b_goblet: 10, d_floor: 8 },
  targets: { b_goblet: 9 },
  hangBest: 25,
});

function arr(name: string, b: Uint8Array) {
  const rows: string[] = [];
  for (let i = 0; i < b.length; i += 16) {
    rows.push("  " + Array.from(b.slice(i, i + 16), (x) => `0x${x.toString(16).padStart(2, "0")}`).join(", ") + ",");
  }
  return `static const uint8_t ${name}[${b.length}] = {\n${rows.join("\n")}\n};`;
}

const a = encodePreload(buildPreload("A", settings, { boulder: true }), { pid: 1, week: { done: 1, goal: 3 }, step: 2, weightKg: 80 });
const b = encodePreload(buildPreload("B", settings), { pid: 2, week: { done: 1, goal: 3 }, step: 2, weightKg: 80 });

console.log(`// Feste Testdaten (erzeugt mit server/scripts/watch_testdata.ts, nicht von Hand ändern).
// A: mit Bouldern-Hinweis, B: ohne.
#pragma once
#include <stdint.h>

${arr("TESTDATA_A", a)}

${arr("TESTDATA_B", b)}`);
