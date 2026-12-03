import { deepStrictEqual as assertEquals, ok as assert } from "node:assert";
import { buildPreload, EXERCISES, withDefaults } from "./logic.ts";
import { BOULDER_HINT } from "./plan.ts";
import { dbSteps } from "./plates.ts";
import { decodeLoad, decodePreload, encodeLoad, encodePreload, WATCH_PLAN_MAX } from "./watchformat.ts";

const extra = { pid: 0xdeadbeef, week: { done: 1, goal: 3 }, step: 2, weightKg: 80 };
const bytes = (s: string) => new TextEncoder().encode(s).length;

Deno.test("Last-Kodierung hin und zurück", () => {
  for (const l of [null, 0, 8, 9.25, 2.5, "Gelb", "Grün", "Lila"] as const) {
    assertEquals(decodeLoad(encodeLoad(l)), l);
  }
});

Deno.test("Vorab-Einheit passt in den Uhr-Speicher und lässt sich lesen", () => {
  for (const type of ["A", "B"] as const) {
    for (const boulder of [false, true]) {
      const p = buildPreload(type, withDefaults(), { boulder });
      const b = encodePreload(p, extra);
      assert(b.length <= WATCH_PLAN_MAX, `${type}: ${b.length} Bytes`);
      const d = decodePreload(b);
      assertEquals(d.rest, 0);
      assertEquals(d.pid, 0xdeadbeef);
      assertEquals(d.type, type);
      assertEquals(d.items.length, p.items.length);
      assertEquals(d.hint, boulder ? BOULDER_HINT : "");
      assertEquals(d.modes.map((m) => m.seq.length), [p.modes.kurz.seq.length, p.modes.normal.seq.length, p.modes.lang.seq.length]);
      assertEquals(d.version, 2);
      assertEquals(d.db.pair, dbSteps("pair"));
      assertEquals(d.db.single, dbSteps("single"));
      p.items.forEach((it, i) => assertEquals(d.items[i].rack, it.rack ?? ""));
      assert(p.items.some((it) => it.rack), "Steck-Text fehlt");
      // Lasten bleiben erhalten
      p.items.forEach((it, i) => it.sets.forEach((s, j) => assertEquals(d.items[i].sets[j].load, s.load)));
    }
  }
});

Deno.test("Texte passen in die Puffer der Uhr (Bytes)", () => {
  for (const e of EXERCISES) {
    assert(bytes(e.short) <= 23, e.id);
    assert(bytes(e.cue) <= 47, e.id);
  }
  assert(bytes(BOULDER_HINT) <= 55);
});

Deno.test("Steck-Texte passen auf die Uhr, auch bei schweren Gewichten", () => {
  const heavy = withDefaults({
    loads: { b_goblet: 17.11, z_row_db: 13.11, b_glute: 17.11, b_rdl: 10.61, d_floor: 3.11, b_split: 9.61, d_ohp: 2.11 },
  });
  let max = 0;
  for (const s of [withDefaults(), heavy]) {
    for (const type of ["A", "B"] as const) {
      const p = buildPreload(type, s);
      assert(encodePreload(p, extra).length <= WATCH_PLAN_MAX);
      for (const it of p.items) max = Math.max(max, bytes(it.rack ?? ""));
    }
  }
  assert(max <= 95, `längster Steck-Text ${max} Bytes`);
});
