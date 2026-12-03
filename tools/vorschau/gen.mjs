import { today, withDefaults } from "./logic/logic.mjs";
import { dbSteps } from "./logic/plates.mjs";
import { itemsForMode } from "./logic/events.mjs";
const settings = withDefaults({ body: { weightKg: 78 } });
// Erfundene Trainings: Nov + Dez 2026
const days = [["2026-11-03","A"],["2026-11-05","B"],["2026-11-08","BO"],["2026-11-10","A"],["2026-11-12","B"],["2026-11-15","A"],["2026-11-15","BO"],
  ["2026-11-18","B"],["2026-11-20","A"],["2026-11-22","BO"],["2026-11-24","B"],["2026-11-27","A"],["2026-11-30","B"],["2026-12-01","A"],["2026-12-02","BO"]];
const t = today(settings, days.map(([day, type]) => ({ type, day })), "2026-12-03");
const sessions = days.map(([day, type], i) => {
  if (type === "BO") return { id: `s${i}`, type, day, started_at: null, minutes: 90, rpe: 4, kcal: null, items: [], ups: [] };
  const p = today(settings, [], day, type).preload;
  const items = itemsForMode(p, "normal").filter(Boolean).filter((it) => it.block === "main").map((it) => ({
    key: it.key, ex: it.ex, load: it.sets.at(-1).load, done: it.sets.map((s) => s.max ? 3 : s.hi), rir: it.progress ? "1-2" : null,
  }));
  return { id: `s${i}`, type, day, started_at: `${day}T17:30:00Z`, finished_at: `${day}T18:15:00Z`, mode: "normal", rpe: 3, minutes: 45, kcal: 240,
    hr: { avg: 112, max: 151 }, items, ups: i % 3 ? ["Goblet Squat: nächstes Mal 10 kg"] : ["Bodendrücken: nächstes Mal leichter, 6 kg", "Klimmzug: nächstes Mal Band Schwarz"] };
}).reverse();
const out = {
  today: { type: t.type, week: t.week, boulder: t.boulder, hint: t.hint, durations: t.durations, pid: 4242, preload: t.preload, step: 2, db: { pair: dbSteps("pair"), single: dbSteps("single") }, running: null, watch: "" },
  sessions, profile: { settings, db: { pair: dbSteps("pair"), single: dbSteps("single") } }, tokens: { tokens: [{ id: "x", kind: "watch", name: "Pebble", created_at: "2026-12-01", last_seen: "2026-12-03T08:00:00Z" }] },
};
console.log(JSON.stringify(out));
