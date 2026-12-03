// deno test  (aus server/:  deno task test)
import { deepStrictEqual as assertEquals, ok as assert } from "node:assert";
import {
  boulderRecent,
  buildPreload,
  buildSession,
  dbWant,
  evaluate,
  EX,
  EXERCISES,
  type ItemResult,
  kcal,
  type Load,
  nextType,
  PLANS,
  type SessionItem,
  type SessionRecord,
  type Settings,
  strengthMinutes,
  today,
  weekStatus,
  withDefaults,
} from "./logic.ts";

const S = (p: Partial<Settings> = {}) => withDefaults(p);
const keys = (items: SessionItem[]) => items.map((i) => i.key);

/** Ergebnis für ein Item der Einheit. */
function res(items: SessionItem[], key: string, done: (number | null)[], extra: Partial<ItemResult> = {}): ItemResult {
  const it = items.find((i) => i.key === key)!;
  const load: Load = it.sets[it.sets.length - 1].load;
  return { key, ex: it.ex, load, done, ...extra };
}

/** Einheit bauen, ein Item auswerten, neue Einstellungen + Update zurück. */
function run(type: "A" | "B", key: string, done: (number | null)[], s: Settings, extra: Partial<ItemResult> = {}, mode: "kurz" | "normal" | "lang" = "normal") {
  const ses = buildSession(type, mode, s);
  const out = evaluate(ses.items, [res(ses.items, key, done, extra)], s);
  return { s: out.settings, u: out.updates[0], ses };
}

// ---------- Daten ----------

Deno.test("Übungsdaten: Kurzname ≤ 18, Tipp ≤ 40, Alternativen existieren", () => {
  for (const e of EXERCISES) {
    assert(e.short.length <= 18, `${e.id} short zu lang`);
    assert(e.cue.length <= 40, `${e.id} cue zu lang: ${e.cue.length}`);
    for (const a of e.alts ?? []) assert(EX[a], `${e.id}: Alternative ${a} fehlt`);
    if (e.load) assert(e.start != null, `${e.id}: Startlast fehlt`);
    assert(e.steps.length > 0);
  }
});

Deno.test("Pläne verweisen nur auf vorhandene Übungen", () => {
  for (const plan of Object.values(PLANS)) {
    for (const e of plan) if (e.ex) assert(EX[e.ex], e.ex);
  }
});

Deno.test("Startlasten (Hanteln auf echte Stufen der Scheiben, Abweichung von der Spec)", () => {
  assertEquals(dbWant(S(), "b_goblet"), 8.11);
  assertEquals(dbWant(S(), "d_floor"), 5.61);
  assertEquals(dbWant(S(), "z_curl"), 4.61);
  assertEquals(dbWant(S(), "b_glute"), 9.61);
  assertEquals(dbWant(S(), "d_lat"), 2.11);
  assertEquals(dbWant(S({ loads: { b_goblet: 8 } }), "b_goblet"), 8.11); // alte Werte werden gerundet
  const ses = buildSession("A", "lang", S());
  assertEquals(ses.items.find((i) => i.key === "h_facepull")!.sets[0].load, "Rot");
  const b = buildSession("B", "lang", S());
  assertEquals(b.items.find((i) => i.key === "h_pullapart")!.sets[0].load, "Gelb");
});

Deno.test("Hanteln: höchstens einmal umstecken, Paare gleich schwer, mit Anweisung", () => {
  for (const t of ["A", "B"] as const) {
    for (const m of ["kurz", "normal", "lang"] as const) {
      const ses = buildSession(t, m, S({ loads: { b_goblet: 14, d_floor: 7, b_rdl: 10, z_curl: 5, z_row_db: 12 } }));
      const racks = ses.items.filter((i) => i.rack && !i.rack.startsWith("Beide"));
      assert(racks.length >= 1 && racks.length <= 2, `${t} ${m}: ${racks.length}`);
      assert(racks[0].rack!.startsWith("Hanteln:"));
      // Items einer Gruppe: gleiches Gewicht je Hantel
      const kg = (k: string) => ses.items.find((i) => i.key === k)?.sets[0].load;
      if (t === "A") assertEquals(kg("d_floor"), kg("b_rdl"));
      if (t === "B") assertEquals(kg("b_split"), kg("z_row_db"));
    }
  }
  const a = buildSession("A", "normal", S({ loads: { b_goblet: 14, d_floor: 7, b_rdl: 10 } }));
  const it = (k: string) => a.items.find((i) => i.key === k)!;
  assertEquals(it("b_goblet").sets[0].load, 14.11);
  assertEquals(it("b_goblet").rack, "Hanteln: eine Hantel auf 14,11 kg – je Seite 2 × 2,5 + 2 × 0,5");
  assertEquals(it("d_floor").sets[0].load, 7.11);
  assertEquals(it("d_floor").rack, "Umstecken: beide Hanteln auf 7,11 kg – je Seite 2,5");
});

Deno.test("Glute Bridge nimmt beide Hanteln, wenn das näher am Wunsch ist", () => {
  const b = buildSession("B", "normal", S());
  const g = b.items.find((i) => i.key === "b_glute")!;
  assertEquals(g.sets[0].load, 9.22);
  assertEquals(g.rack, "Beide Hanteln zusammen nehmen (9,22 kg)");
});

Deno.test("Wegen Umsteckens gedeckelt: Wunsch-Gewicht bleibt, auch wenn geschafft", () => {
  const s = S({ loads: { d_floor: 5.61, b_rdl: 9.61 } });
  const { s: out, u } = run("A", "b_rdl", [12, 12, 12], s, { changed: false });
  assertEquals(u.outcome, "hold");
  assertEquals(out.loads.b_rdl, 9.61);
  // von Hand geändert zählt wie gewohnt
  const m = run("A", "b_rdl", [12, 12, 12], s, { changed: true, load: 7.11 });
  assertEquals(m.s.loads.b_rdl, 8.11);
});

// ---------- Zeitstufen ----------

Deno.test("A Normal: Aufbau, Pausen, Dauer", () => {
  const ses = buildSession("A", "normal", S());
  assertEquals(keys(ses.items), [
    "w_wrist", "w_arm", "z_scap", "b_goblet", "pullup", "d_floor", "b_rdl",
    "core", "h_facepull", "h_hipflex", "k_walk",
  ]);
  const walk = ses.items.at(-1)!;
  assertEquals(walk.sets[0].lo, 10);
  assertEquals(walk.optional, true);
  // Paar 1 abwechselnd: Goblet, Klimmzug, Goblet, …
  const p1 = ses.seq.filter((st) => ses.items[st.item].group === 10);
  assertEquals(p1.map((st) => ses.items[st.item].key), ["b_goblet", "pullup", "b_goblet", "pullup", "b_goblet", "pullup"]);
  assertEquals(p1.map((st) => st.rest), [45, 90, 45, 90, 45, 90]);
  // Paar 3: Face Pull nur 2 Sätze → dritter Knee-Raise-Satz mit langer Pause
  const p3 = ses.seq.filter((st) => ses.items[st.item].group === 12);
  assertEquals(p3.map((st) => st.rest), [45, 90, 45, 90, 90]);
  assert(ses.seq.filter((st) => ses.items[st.item].block === "warm").every((st) => st.rest === 15));
  assertEquals(ses.seq.at(-1)!.rest, 0);
  assert(ses.estMin >= 40 && ses.estMin <= 50, `Normal ${ses.estMin} Min`);
});

// Spec: Normal ohne Walking Pad ≈ 35 Min. A passt (38). B liegt bei 45, weil
// Split Squat, Rudern und Open Book pro Seite laufen (offene Plan-Frage).
Deno.test("Normal ohne Walking Pad: A ≈ 35–40 Min, B ≤ 47 Min", () => {
  const a = buildSession("A", "normal", S()).estMin - 10;
  const b = buildSession("B", "normal", S()).estMin - 10;
  assert(a >= 33 && a <= 40, `A: ${a}`);
  assert(b >= 33 && b <= 47, `B: ${b}`);
});

Deno.test("Kurz: max. 2 Sätze, keine Haltung, kein Walking Pad, ~25 Min", () => {
  for (const t of ["A", "B"] as const) {
    const ses = buildSession(t, "kurz", S());
    assert(ses.items.every((i) => i.block === "warm" || i.block === "main"));
    assert(ses.items.filter((i) => i.block === "main").every((i) => i.sets.length <= 2));
    assert(ses.estMin >= 20 && ses.estMin <= 30, `${t} Kurz ${ses.estMin}`);
  }
});

Deno.test("Lang: Einlaufen vorne, Lang-Paar, 15 Min Walking Pad, ~60 Min", () => {
  const ses = buildSession("A", "lang", S());
  assertEquals(ses.items[0].key, "w_walk");
  assert(keys(ses.items).includes("z_curl") && keys(ses.items).includes("hang"));
  assertEquals(ses.items.at(-1)!.sets[0].lo, 15);
  assertEquals(ses.items.at(-1)!.optional, false);
  const b = buildSession("B", "lang", S());
  assert(keys(b.items).includes("d_band_press") && keys(b.items).includes("d_lat"));
  assert(ses.estMin >= 55 && ses.estMin <= 70, `A Lang ${ses.estMin}`);
  assert(b.estMin >= 55 && b.estMin <= 75, `B Lang ${b.estMin}`); // B länger, s. o.
});

Deno.test("Pausenlänge aus den Einstellungen", () => {
  const ses = buildSession("A", "normal", S({ rest: 120 }));
  assertEquals(ses.seq.find((st) => ses.items[st.item].key === "pullup")!.rest, 120);
});

Deno.test("Bouldern: Klimmzug und Rudern 1 Satz weniger, mit Hinweis", () => {
  const a = buildSession("A", "normal", S(), { boulder: true });
  assertEquals(a.items.find((i) => i.key === "pullup")!.sets.length, 2);
  assertEquals(a.items.find((i) => i.key === "b_goblet")!.sets.length, 3);
  assert(a.hint);
  const b = buildSession("B", "kurz", S(), { boulder: true });
  assertEquals(b.items.find((i) => i.key === "z_row_db")!.sets.length, 1);
});

Deno.test("Alternativen für „tut weh“", () => {
  const ses = buildSession("A", "normal", S());
  const floor = ses.items.find((i) => i.key === "d_floor")!;
  assertEquals(floor.alts.map((a) => a.ex), ["d_band_press"]);
  assertEquals(floor.alts[0].sets.length, 3);
  assertEquals(floor.alts[0].sets[0].load, "Rot");
  assertEquals(ses.items.find((i) => i.key === "w_wrist")!.alts, []);
});

Deno.test("Vorab-Einheit: gemeinsame Items, Ablauf je Stufe", () => {
  const p = buildPreload("A", S());
  const lang = buildSession("A", "lang", S());
  // Lang-Items + eigene Items, wo sich Walking Pad oder Hantelgewicht je Stufe unterscheiden
  assert(p.items.length >= lang.items.length + 1 && p.items.length <= lang.items.length + 4);
  for (const m of ["kurz", "normal", "lang"] as const) {
    const ses = buildSession("A", m, S());
    assertEquals(p.modes[m].seq.length, ses.seq.length);
    assertEquals(p.modes[m].estMin, ses.estMin);
    for (const st of p.modes[m].seq) assert(st.set < p.items[st.item].sets.length);
    // gleiche Abfolge von Übungen
    assertEquals(
      p.modes[m].seq.map((st) => p.items[st.item].key),
      ses.seq.map((st) => ses.items[st.item].key),
    );
  }
  assert(p.modes.kurz.seq.every((st) => st.set < 2));
});

// ---------- Vorschlag, Bouldern, Woche ----------

Deno.test("Vorschlag: Wechsel A/B, Bouldern und Gelöschtes zählen nicht", () => {
  assertEquals(nextType([]), "A");
  const h: SessionRecord[] = [
    { type: "A", day: "2026-11-30" },
    { type: "BO", day: "2026-12-01" },
  ];
  assertEquals(nextType(h), "B");
  assertEquals(nextType([...h, { type: "B", day: "2026-12-02", deleted: true }]), "B");
  assertEquals(nextType([...h, { type: "B", day: "2026-12-02" }]), "A");
  // gleicher Tag: Startzeit entscheidet
  assertEquals(nextType([
    { type: "B", day: "2026-12-02", started_at: "2026-12-02T08:00:00Z" },
    { type: "A", day: "2026-12-02", started_at: "2026-12-02T18:00:00Z" },
  ]), "B");
});

Deno.test("Bouldern zählt heute und gestern", () => {
  const h = (day: string): SessionRecord[] => [{ type: "BO", day }];
  assert(boulderRecent(h("2026-12-02"), "2026-12-02"));
  assert(boulderRecent(h("2026-12-01"), "2026-12-02"));
  assert(!boulderRecent(h("2026-11-30"), "2026-12-02"));
  assert(!boulderRecent([{ type: "BO", day: "2026-12-01", deleted: true }], "2026-12-02"));
});

Deno.test("Woche Mo–So zählt A, B und Bouldern", () => {
  // 02.12.2026 ist ein Mittwoch, Woche ab Mo 30.11.
  const h: SessionRecord[] = [
    { type: "A", day: "2026-11-29" }, // Sonntag davor
    { type: "A", day: "2026-11-30" },
    { type: "BO", day: "2026-12-01" },
    { type: "B", day: "2026-12-02", deleted: true },
  ];
  assertEquals(weekStatus(h, "2026-12-02", 3), { done: 2, goal: 3 });
});

Deno.test("today(): Typ, Woche, Bouldern, Dauern", () => {
  const t = today(S(), [{ type: "A", day: "2026-11-30" }, { type: "BO", day: "2026-12-01" }], "2026-12-02");
  assertEquals(t.type, "B");
  assertEquals(t.week, { done: 2, goal: 3 });
  assert(t.boulder && t.hint);
  assert(t.durations.kurz < t.durations.normal && t.durations.normal < t.durations.lang);
});

// ---------- Steigerung ----------

Deno.test("Geschafft → +Schrittweite, Ziel wieder lo", () => {
  const { s, u } = run("A", "b_goblet", [12, 12, 12], S({ targets: { b_goblet: 12 } }));
  assertEquals(s.loads.b_goblet, 9.11);
  assertEquals(s.targets.b_goblet, undefined);
  assertEquals(u.outcome, "up");
  assertEquals(u.text, "Goblet Squat: nächstes Mal 9,11 kg – je Seite 0,5 drauf");
  const ses = buildSession("A", "normal", s);
  assertEquals(ses.items.find((i) => i.key === "b_goblet")!.target, 8);
});

Deno.test("„3+ übrig“ → doppelte Schrittweite, „0 übrig“ → einfache", () => {
  assertEquals(run("A", "b_goblet", [12, 12, 12], S(), { rir: "3+" }).s.loads.b_goblet, 9.61);
  assertEquals(run("A", "b_goblet", [12, 12, 12], S(), { rir: "0" }).s.loads.b_goblet, 9.11);
  // Band: nie doppelt
  assertEquals(run("A", "h_facepull", [15, 15], S(), { rir: "3+" }).s.loads.h_facepull, "Schwarz");
});

Deno.test("Halten → gleiche Last, eine Wdh mehr", () => {
  const { s, u } = run("A", "d_floor", [10, 9, 9], S());
  assertEquals(u.outcome, "hold");
  assertEquals(u.text, null);
  assertEquals(s.loads.d_floor, 5.61);
  assertEquals(s.targets.d_floor, 10);
});

Deno.test("Nicht geschafft zweimal → leichter; dazwischen Halten setzt zurück", () => {
  let s = S({ loads: { b_rdl: 10, d_floor: 10 } });
  let r = run("A", "b_rdl", [8, 7, 8], s);
  assertEquals(r.u.outcome, "fail");
  assertEquals(r.s.loads.b_rdl, 9.61);
  r = run("A", "b_rdl", [8, null, 8], r.s); // ausgelassen = nicht geschafft
  assertEquals(r.u.outcome, "down");
  assertEquals(r.s.loads.b_rdl, 8.11);
  assertEquals(r.u.text, "Rum. Kreuzheben: nächstes Mal leichter, 8,11 kg – je Seite 1,25 runter, 0,5 drauf (beide Hanteln)");
  // fail, hold, fail → kein Runtergehen
  s = run("A", "b_rdl", [7, 8, 8], S()).s;
  s = run("A", "b_rdl", [9, 9, 9], s).s;
  r = run("A", "b_rdl", [7, 8, 8], s);
  assertEquals(r.u.outcome, "fail");
});

Deno.test("Basis ist die tatsächlich benutzte Last", () => {
  const { s } = run("A", "b_goblet", [12, 12, 12], S(), { load: 9 });
  assertEquals(s.loads.b_goblet, 9.61);
  // auch ohne Steigerung (Haltung) wird die Last gemerkt
  const b = run("B", "h_extrot", [12, 12], S(), { load: "Rot" });
  assertEquals(b.s.loads.h_extrot, "Rot");
  assertEquals(b.u.outcome, "none");
});

Deno.test("Hanteln: Stufen kommen von den Scheiben, nicht von der Schrittweite; oben ist Schluss", () => {
  const { s } = run("A", "b_goblet", [12, 12, 12], S({ step: 2.5 }));
  assertEquals(s.loads.b_goblet, 9.11);
  const top = run("A", "b_goblet", [12, 12, 12], S({ loads: { b_goblet: 17.11 } }));
  assertEquals([top.u.outcome, top.s.loads.b_goblet], ["hold", 17.11]);
});

Deno.test("Kurz: nur die geplanten 2 Sätze zählen", () => {
  const { u } = run("A", "b_goblet", [12, 12], S(), {}, "kurz");
  assertEquals(u.outcome, "up");
});

Deno.test("Band: schwerstes Band bleibt, leichtestes bleibt", () => {
  assertEquals(run("A", "h_facepull", [15, 15], S({ loads: { h_facepull: "Grün" } })).u.outcome, "hold");
  let s = S({ loads: { h_facepull: "Gelb" } });
  s = run("A", "h_facepull", [5, 5], s).s;
  const r = run("A", "h_facepull", [5, 5], s);
  assertEquals(r.u.outcome, "fail");
  assertEquals(r.s.loads.h_facepull, "Gelb");
});

Deno.test("Alternative: eigene Last, Leiter unberührt", () => {
  const ses = buildSession("A", "normal", S());
  const r: ItemResult = { key: "d_floor", ex: "d_band_press", load: "Rot", done: [12, 12, 12] };
  const out = evaluate(ses.items, [r], S());
  assertEquals(out.settings.loads.d_band_press, "Schwarz");
  assertEquals(out.settings.loads.d_floor, undefined);
  const p: ItemResult = { key: "pullup", ex: "z_row_band", load: "Rot", done: [12, 12, 12] };
  const out2 = evaluate(ses.items, [p], S());
  assertEquals(out2.settings.levels.pullup, undefined);
  assertEquals(out2.settings.loads.z_row_band, "Schwarz");
});

// ---------- Leitern ----------

Deno.test("Klimmzug Stufe 1: Aufbau frei + Band Lila", () => {
  const ses = buildSession("A", "normal", S());
  const it = ses.items.find((i) => i.key === "pullup")!;
  assertEquals(it.sets[0].max, true);
  assertEquals(it.sets[0].load, null);
  assertEquals(it.sets.slice(1).map((x) => [x.ex, x.load, x.lo, x.hi]), [
    ["z_band_pull", "Lila", 5, 8],
    ["z_band_pull", "Lila", 5, 8],
  ]);
});

Deno.test("Klimmzug Stufe 1: Band geschafft → weniger Hilfe (Lila → Schwarz)", () => {
  const { s, u } = run("A", "pullup", [3, 8, 8], S());
  assertEquals(s.loads.z_band_pull, "Schwarz");
  assertEquals(u.text, "Klimmzug: nächstes Mal Band Schwarz");
  assertEquals(s.levels.pullup, undefined);
});

Deno.test("Klimmzug Stufe 1 → 2: frei ≥ 6 oder Band Gelb geschafft", () => {
  let r = run("A", "pullup", [6, 5, 5], S());
  assertEquals(r.s.levels.pullup, 2);
  assertEquals(r.u.text, "Klimmzug: nächstes Mal 3 × 4–6 frei");
  r = run("A", "pullup", [3, 8, 8], S({ loads: { z_band_pull: "Gelb" } }));
  assertEquals(r.s.levels.pullup, 2);
  const ses = buildSession("A", "normal", r.s);
  const it = ses.items.find((i) => i.key === "pullup")!;
  assert(it.sets.every((x) => x.lo === 4 && x.hi === 6 && x.load === null && !x.ex));
});

Deno.test("Klimmzug Stufe 1: zweimal nicht geschafft → mehr Hilfe", () => {
  let s = run("A", "pullup", [2, 4, 5], S()).s;
  const r = run("A", "pullup", [2, 4, 4], s);
  assertEquals(r.s.loads.z_band_pull, "Grün");
  assertEquals(r.u.outcome, "down");
  // bei Grün geht es nicht weiter runter
  s = run("A", "pullup", [2, 4, 5], r.s).s;
  assertEquals(run("A", "pullup", [2, 4, 4], s).s.loads.z_band_pull, "Grün");
});

Deno.test("Klimmzug Stufe 2 → 3 → 4, oben bleibt es; zurück bei zweimal", () => {
  let r = run("A", "pullup", [6, 6, 6], S({ levels: { pullup: 2 } }));
  assertEquals(r.s.levels.pullup, 3);
  r = run("A", "pullup", [10, 10, 10], r.s);
  assertEquals(r.s.levels.pullup, 4);
  assertEquals(r.u.text, "Klimmzug: nächstes Mal 3 × 8–12 frei");
  r = run("A", "pullup", [12, 12, 12], r.s);
  assertEquals(r.s.levels.pullup, 4);
  assertEquals(r.u.outcome, "hold");
  r = run("A", "pullup", [7, 6, 6], r.s);
  r = run("A", "pullup", [7, 6, 6], r.s);
  assertEquals(r.s.levels.pullup, 3);
  assertEquals(r.u.outcome, "down");
});

Deno.test("Klimmzug Stufe 2 zurück auf 1 behält das Band", () => {
  let r = run("A", "pullup", [3, 3, 3], S({ levels: { pullup: 2 }, loads: { z_band_pull: "Rot" } }));
  r = run("A", "pullup", [3, 3, 3], r.s);
  assertEquals(r.s.levels.pullup, 1);
  assertEquals(r.u.text, "Klimmzug: nächstes Mal wieder mit Band");
  assertEquals(r.s.loads.z_band_pull, "Rot");
});

Deno.test("Knee Raises → Leg Raises bei 3 × 12", () => {
  const r = run("A", "core", [12, 12, 12], S());
  assertEquals(r.s.levels.core, 2);
  assertEquals(r.u.text, "Knee Raises: nächstes Mal Leg Raises");
  const ses = buildSession("A", "normal", r.s);
  assertEquals(ses.items.find((i) => i.key === "core")!.ex, "c_leg");
  // Rückweg
  let b = run("A", "core", [5, 6, 7], r.s);
  b = run("A", "core", [5, 6, 7], b.s);
  assertEquals(b.s.levels.core, 1);
});

Deno.test("Plank: +5 s bis 60, dann Seitstütz; zurück bei zweimal", () => {
  let r = run("B", "plank", [20, 20, 20], S());
  assertEquals(r.s.targets.c_plank, 25);
  assertEquals(r.u.text, "Plank: nächstes Mal 25 s");
  r = run("B", "plank", [60, 60, 60], S({ targets: { c_plank: 60 } }));
  assertEquals(r.s.levels.plank, 2);
  assertEquals(r.s.targets.c_side, 20);
  const ses = buildSession("B", "normal", r.s);
  const it = ses.items.find((i) => i.key === "plank")!;
  assertEquals([it.ex, it.sets[0].lo], ["c_side", 20]);
  // knapp drunter = halten, deutlich drunter zweimal = −5 s
  const h = run("B", "plank", [30, 27, 26], S({ targets: { c_plank: 30 } }));
  assertEquals([h.u.outcome, h.s.targets.c_plank], ["hold", 30]);
  let f = run("B", "plank", [30, 20, 20], S({ targets: { c_plank: 30 } }));
  f = run("B", "plank", [30, 20, 20], f.s);
  assertEquals(f.s.targets.c_plank, 25);
});

Deno.test("Dead Hang: nur Bestwert merken", () => {
  const ses = buildSession("A", "lang", S());
  const out = evaluate(ses.items, [{ key: "hang", ex: "z_hang", load: null, done: [25, 31] }], S());
  assertEquals(out.settings.hangBest, 31);
  assertEquals(out.updates[0].text, "Dead Hang: neuer Bestwert 31 s");
  const out2 = evaluate(ses.items, [{ key: "hang", ex: "z_hang", load: null, done: [20, 20] }], out.settings);
  assertEquals(out2.updates[0].outcome, "none");
  assertEquals(out2.settings.hangBest, 31);
});

Deno.test("Hammer-Curls im Lang-Paar werden gesteigert", () => {
  const { s } = run("A", "z_curl", [12, 12], S(), {}, "lang");
  assertEquals(s.loads.z_curl, 5.61);
});

Deno.test("evaluate verändert die Eingabe nicht", () => {
  const s = S();
  run("A", "b_goblet", [12, 12, 12], s);
  assertEquals(s.loads, {});
});

// ---------- kcal ----------

Deno.test("kcal = (MET − 1) × kg × h, nur Kraftteil", () => {
  assertEquals(kcal(80, 3, 40), Math.round(3.5 * 80 * (40 / 60)));
  assertEquals(kcal(80, 1, 60), 200);
  assertEquals(kcal(80, 5, 60), 360);
  assertEquals(kcal(80, null, 60), 280); // ohne Angabe wie 3
  assertEquals(kcal(undefined, 3, 60), null);
  assertEquals(strengthMinutes("2026-12-02T18:00:00Z", "2026-12-02T18:50:00Z", 10), 40);
});
