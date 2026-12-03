import { deepStrictEqual as assertEquals, ok as assert } from "node:assert";
import { buildPreload, evaluate, type SessionItem, withDefaults } from "./logic.ts";
import { decodeEvents, encodeEvents, encodeRun, EV, hasWork, itemsForMode, mergeEvents, mergeShared, resultsFromEvents, RUN_ENDED, splitLog, type WatchEvent } from "./events.ts";
import { encodeLoad } from "./watchformat.ts";

const p = buildPreload("A", withDefaults());
const idx = (key: string) => p.items.findIndex((i) => i.key === key);
let seq = 0;
const ev = (type: number, item = 0, set = 0, val = 0): WatchEvent => ({ seq: ++seq, type, item, set, val, t: 1_765_000_000 + seq });

Deno.test("Items je Stufe: Kurz hat 2 Sätze, Lang-Paar nur bei Lang", () => {
  const kurz = itemsForMode(p, "kurz");
  assertEquals(kurz[idx("b_goblet")]!.sets.length, 2);
  assertEquals(kurz[idx("z_curl")], null);
  assertEquals(itemsForMode(p, "lang")[idx("z_curl")]!.sets.length, 2);
});

Deno.test("Ereignisse doppelt senden schadet nicht", () => {
  const a = [ev(EV.SET), ev(EV.SET)];
  assertEquals(mergeEvents(a, [a[1], ev(EV.SET)]).map((e) => e.seq), [a[0].seq, a[1].seq, a[1].seq + 1]);
});

Deno.test("Ergebnisse aus Ereignissen: Sätze, Überspringen, Last, Wdh übrig", () => {
  const g = idx("b_goblet");
  const events = [
    ev(EV.SET, g, 0, 99), // gehört zu einer alten Einheit
    ev(EV.START, 1, 0),
    ev(EV.SET, g, 0, 12),
    ev(EV.LOAD, g, 1, encodeLoad(10)),
    ev(EV.SET, g, 1, 11),
    ev(EV.SKIP, g, 2),
    ev(EV.RIR, g, 0, 2),
  ];
  const { results } = resultsFromEvents(p, "normal", events);
  assertEquals(results.length, 1);
  assertEquals(results[0], { key: "b_goblet", ex: "b_goblet", load: 10, done: [12, 11, null], rir: "3+", changed: true });
});

Deno.test("Alternative und Klimmzug-Band, Walking-Pad-Minuten", () => {
  const f = p.modes.normal.seq.map((st) => st.item).find((i) => p.items[i].key === "d_floor")!, pu = idx("pullup");
  const walk = p.items.findIndex((i) => i.key === "k_walk" && i.optional);
  const { results, cardioMin } = resultsFromEvents(p, "normal", [
    ev(EV.START),
    ev(EV.ALT, f, 0, 0),
    ev(EV.SET, f, 0, 12),
    ev(EV.SET, pu, 0, 3),
    ev(EV.SET, pu, 1, 8),
    ev(EV.SET, walk, 0, 9),
  ]);
  const floor = results.find((r) => r.key === "d_floor")!;
  assertEquals([floor.ex, floor.load, floor.done], ["d_band_press", "Rot", [12, null, null]]);
  const pull = results.find((r) => r.key === "pullup")!;
  assertEquals([pull.load, pull.done], ["Lila", [3, 8, null]]);
  assertEquals(cardioMin, 9);
});

Deno.test("Kurz: Ergebnisse passen zu evaluate (2 Sätze reichen für „geschafft“)", () => {
  const g = idx("b_goblet");
  const { results } = resultsFromEvents(p, "kurz", [ev(EV.START), ev(EV.SET, g, 0, 12), ev(EV.SET, g, 1, 12)]);
  const items = itemsForMode(p, "kurz").filter((i): i is SessionItem => !!i);
  const out = evaluate(items, results, withDefaults());
  assertEquals(out.settings.loads.b_goblet, 9.11);
  assert(out.updates[0].text);
});

Deno.test("Bytes der Uhr lesen (12 Bytes je Ereignis, little endian)", () => {
  // seq 258, START, Stufe 2, Typ 1, pad, pid 12345, t 1765000000
  const b = [2, 1, 1, 2, 1, 0, 0x39, 0x30, 0x80, 0x3b, 0x34, 0x69];
  assertEquals(decodeEvents([...b, ...b.slice(0, 5)]), [{ seq: 258, type: 1, item: 2, set: 1, val: 12345, t: 0x69343b80 }]);
  const neg = [1, 0, 5, 3, 0, 0, 0xfe, 0xff, 0, 0, 0, 0]; // LOAD -2 (Band Rot)
  assertEquals(decodeEvents(neg)[0].val, -2);
});

Deno.test("Ereignis-Liste zerlegen: Reste, fertige Einheit, Bouldern, laufende Einheit", () => {
  const log = [
    ev(EV.SET, 0, 0, 5), // Rest einer alten Einheit
    ev(EV.START, 2, 0, 777),
    ev(EV.SET, 3, 0, 10),
    ev(EV.HR, 0, 150, 120),
    ev(EV.FINISH, 0, 0, 4),
    ev(EV.BOULDER, 1, 3, 90),
    ev(EV.START, 0, 1, 778),
    ev(EV.SET, 1, 0, 8),
  ];
  const { sessions, boulders } = splitLog(log);
  assertEquals(sessions.length, 2);
  const [a, b] = sessions;
  assertEquals([a.pid, a.mode, a.rpe, a.hr, a.events.length], [777, "lang", 4, { avg: 120, max: 150 }, 4]);
  assertEquals(a.finishedAt! - a.startedAt, 3);
  assertEquals([b.pid, b.mode, b.finishedAt, b.events.length], [778, "kurz", undefined, 2]);
  assertEquals(boulders, [{ t: log[5].t, daysBack: 1, minutes: 90, rpe: 3 }]);
});

Deno.test("Leere Einheit: nichts geschafft, nur übersprungen", () => {
  const g = idx("b_goblet");
  assertEquals(hasWork(resultsFromEvents(p, "normal", [ev(EV.START)]).results), false);
  assertEquals(hasWork(resultsFromEvents(p, "normal", [ev(EV.START), ev(EV.SKIP, g, 0)]).results), false);
  assertEquals(hasWork(resultsFromEvents(p, "normal", [ev(EV.START), ev(EV.SET, g, 0, 10)]).results), true);
});

Deno.test("Uhr und Handy gemeinsam: nach Zeit gemischt, später gewinnt, ein START", () => {
  const g = idx("b_goblet");
  const at = (seq: number, type: number, item: number, set: number, val: number, t: number): WatchEvent =>
    ({ seq, type, item, set, val, t });
  const watch = [at(1, EV.START, 1, 0, p.pid ?? 7, 100), at(2, EV.SET, g, 0, 12, 200), at(3, EV.SET, g, 1, 9, 400)];
  const phone = [at(1, EV.START, 1, 0, 7, 90), at(2, EV.SET, g, 1, 10, 300), at(3, EV.SET, g, 2, 8, 500)];
  const seg = mergeShared({ pid: 7, mode: "normal", startedAt: 90 }, [watch, phone], { at: 600, rpe: 4 });
  assertEquals(seg.events.map((e) => e.type), [EV.START, EV.SET, EV.SET, EV.SET, EV.SET, EV.FINISH]);
  assertEquals(seg.events.map((e) => e.seq), [0, 1, 2, 3, 4, 5]);
  const r = resultsFromEvents(p, "normal", seg.events).results.find((x) => x.key === "b_goblet")!;
  assertEquals(r.done.slice(0, 3), [12, 9, 8]); // Satz 2: Uhr (t 400) nach Handy (t 300)
  assertEquals(splitLog(seg.events).sessions[0].rpe, 4);
});

Deno.test("Bytes für die Uhr: Ereignisse hin und zurück, Kopf der gemeinsamen Einheit", () => {
  const evs: WatchEvent[] = [{ seq: 3, type: EV.LOAD, item: 2, set: 1, val: -2, t: 1_765_000_123 }];
  assertEquals(decodeEvents(encodeEvents(evs)), evs);
  const b = encodeRun({ pid: 300, mode: "lang", startedAt: 1_765_000_000, flags: RUN_ENDED }, [...evs, ...evs, ...evs], 1, 1);
  assertEquals(b.slice(0, 5), [1, 300 & 255, 300 >> 8, 2, RUN_ENDED]);
  assertEquals([b[9], b[11], b[13]], [3, 1, 1]); // gesamt, ab, n
  assertEquals(decodeEvents(b.slice(14)), evs);
});
