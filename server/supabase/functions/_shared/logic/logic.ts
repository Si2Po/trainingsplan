// Logik-Modul: Einheit zusammenstellen, Vorschlag, Steigerung, Leitern, kcal.
// Reine Funktionen ohne Datenbank oder Netzwerk. Tests: logic_test.ts.

import { EX } from "./exercises.ts";
import {
  ALT_RANGE,
  BOULDER_HINT,
  BOULDER_REDUCE,
  CARDIO_EX,
  CARDIO_MIN,
  CORE_STAGES,
  HANG_DEFAULT_SEC,
  KURZ_MAX_SETS,
  PLANK_STAGES,
  PLANK_STEP,
  PLANK_TOLERANCE,
  PLANS,
  type PlanEntry,
  PULLUP_BAND,
  PULLUP_FREE_TO_STAGE2,
  PULLUP_MAX_STAGE,
  PULLUP_STAGES,
  REP_SET_SEC,
  REST,
  WARM_WALK,
} from "./plan.ts";
import {
  type AltPlan,
  type Band,
  BANDS,
  type HomeType,
  type ItemResult,
  type Load,
  type Mode,
  MODES,
  type Outcome,
  type PlannedSession,
  type Preload,
  type SeqStep,
  type SessionItem,
  type SessionRecord,
  type SetPlan,
  type Settings,
  type Update,
} from "./types.ts";

import { type DbUse, floorKg, loadChange, platesFor, platesText, snapKg, stepKg, changeText } from "./plates.ts";

export * from "./types.ts";
export { EX, EXERCISES } from "./exercises.ts";
export { PLANS } from "./plan.ts";

// ---------- Einstellungen ----------

export const DEFAULT_SETTINGS: Settings = {
  weekGoal: 3,
  step: 2,
  rest: 90,
  body: {},
  loads: {},
  levels: {},
  targets: {},
  fails: {},
  hangBest: null,
};

/** Ergänzt fehlende Felder mit Standardwerten (z. B. für ein neues Profil). */
export function withDefaults(s: Partial<Settings> = {}): Settings {
  return structuredClone({ ...DEFAULT_SETTINGS, ...s });
}

/** Zuletzt benutzte Last, sonst Startlast der Übung. */
export function loadFor(s: Settings, ex: string): Load {
  return s.loads[ex] ?? EX[ex]?.start ?? null;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const round2 = (v: number) => Math.round(v * 100) / 100;

// ---------- Einheit zusammenstellen ----------

export interface BuildOpts {
  /** Bouldern in den letzten 48 h. */
  boulder?: boolean;
}

function entriesFor(type: HomeType, mode: Mode): PlanEntry[] {
  const plan = PLANS[type].filter((e) => {
    if (e.block === "posture") return mode !== "kurz";
    if (e.block === "extra") return mode === "lang";
    return true;
  });
  return mode === "lang" ? [WARM_WALK, ...plan] : plan;
}

function setCount(e: PlanEntry, mode: Mode, opts: BuildOpts): number {
  let n = e.sets;
  if (e.block === "main" && mode === "kurz") n = Math.min(n, KURZ_MAX_SETS);
  if (opts.boulder && BOULDER_REDUCE.includes(e.key)) n = Math.max(1, n - 1);
  return n;
}

const repeat = (n: number, set: SetPlan): SetPlan[] =>
  Array.from({ length: n }, () => ({ ...set }));

function altPlan(ex: string, n: number, s: Settings): AltPlan {
  const r = EX[ex].kind === "time" ? ALT_RANGE.time : ALT_RANGE.reps;
  return { ex, sets: repeat(n, { lo: r.lo, hi: r.hi, load: loadFor(s, ex) }) };
}

function makeItem(e: PlanEntry, n: number, s: Settings, db: Dumbbells = { load: {}, rack: {} }): SessionItem {
  const base = { key: e.key, block: e.block, group: e.group, progress: !!e.progress };
  let ex: string;
  let sets: SetPlan[];
  let target: number;

  switch (e.ladder) {
    case "pullup": {
      ex = "z_pullup";
      const stage = s.levels.pullup ?? 1;
      if (stage === 1) {
        const band = loadFor(s, "z_band_pull") ?? PULLUP_BAND.start;
        sets = [
          { lo: 1, hi: PULLUP_FREE_TO_STAGE2, load: null, max: true },
          ...repeat(n - 1, { lo: PULLUP_BAND.lo, hi: PULLUP_BAND.hi, load: band, ex: "z_band_pull" }),
        ];
        target = clamp(s.targets.z_band_pull ?? PULLUP_BAND.lo, PULLUP_BAND.lo, PULLUP_BAND.hi);
      } else {
        const st = PULLUP_STAGES[stage];
        sets = repeat(n, { lo: st.lo, hi: st.hi, load: null });
        target = clamp(s.targets.z_pullup ?? st.lo, st.lo, st.hi);
      }
      break;
    }
    case "core": {
      const st = CORE_STAGES[(s.levels.core ?? 1) - 1];
      ex = st.ex;
      sets = repeat(n, { lo: st.lo, hi: st.hi, load: null });
      target = clamp(s.targets[ex] ?? st.lo, st.lo, st.hi);
      break;
    }
    case "plank": {
      const st = PLANK_STAGES[(s.levels.plank ?? 1) - 1];
      ex = st.ex;
      target = clamp(s.targets[ex] ?? st.min, st.min, st.max);
      sets = repeat(n, { lo: target, hi: target, load: null });
      break;
    }
    case "hang": {
      ex = "z_hang";
      target = s.hangBest ?? 0;
      sets = repeat(n, { lo: 0, hi: target, load: null, max: true });
      break;
    }
    default: {
      ex = e.ex!;
      sets = repeat(n, { lo: e.lo, hi: e.hi, load: db.load[ex] ?? loadFor(s, ex) });
      target = e.lo < e.hi ? clamp(s.targets[ex] ?? e.lo, e.lo, e.hi) : e.lo;
    }
  }

  const alts = e.block === "main" || e.block === "extra"
    ? (EX[ex].alts ?? []).map((a) => altPlan(a, n, s))
    : [];
  return { ...base, ex, sets, target, ladder: e.ladder, alts, ...(db.rack[e.key] ? { rack: db.rack[e.key] } : {}) };
}

/** Ablauf: Paare abwechselnd, Satz für Satz, mit Pause danach. */
export function sequence(items: SessionItem[], s: Settings): SeqStep[] {
  const raw: { item: number; set: number; group: number; round: number }[] = [];
  let i = 0;
  while (i < items.length) {
    let j = i;
    while (j < items.length && items[j].group === items[i].group) j++;
    const rounds = Math.max(...items.slice(i, j).map((it) => it.sets.length));
    for (let r = 0; r < rounds; r++) {
      for (let k = i; k < j; k++) {
        if (r < items[k].sets.length) raw.push({ item: k, set: r, group: items[i].group, round: r });
      }
    }
    i = j;
  }
  return raw.map((st, idx) => {
    const next = raw[idx + 1];
    let rest: number;
    if (!next) rest = 0;
    else {
      const block = items[st.item].block;
      if (block === "warm") rest = REST.warm;
      else if (block === "posture") rest = REST.posture;
      else if (block === "cardio") rest = 0;
      else rest = next.group === st.group && next.round === st.round ? REST.pair : s.rest;
    }
    return { item: st.item, set: st.set, rest };
  });
}

/** Geschätzte Dauer in Minuten (2.2). */
export function estimateMinutes(items: SessionItem[], seq: SeqStep[], s: Settings): number {
  let sec = 0;
  for (const st of seq) {
    const it = items[st.item];
    const set = it.sets[st.set];
    const ex = EX[set.ex ?? it.ex];
    const sides = ex.perSide ? 2 : 1;
    if (ex.kind === "cardio") sec += set.lo * 60;
    else if (ex.kind === "time") sec += (set.max ? (s.hangBest || HANG_DEFAULT_SEC) : set.lo) * sides;
    else sec += REP_SET_SEC * sides;
    sec += st.rest;
  }
  return Math.round(sec / 60);
}

/** Konkrete Einheit für eine Zeitstufe. */
// ---------- Kurzhanteln: Gewichte je Einheit, höchstens einmal umstecken ----------

interface Dumbbells {
  load: Record<string, number>; // Übung → Gewicht je Hantel in dieser Einheit
  rack: Record<string, string>; // Item → Hinweis zum Bestücken/Umstecken davor
}

/** Gewünschtes Gewicht einer Hantel-Übung (auf echte Stufen gerundet). */
export function dbWant(s: Settings, ex: string): number | null {
  const use = EX[ex]?.db;
  const l = loadFor(s, ex);
  return use && typeof l === "number" ? snapKg(l, use) : null;
}

/**
 * Verteilt die Hantel-Gewichte einer Einheit so, dass höchstens einmal umgesteckt wird.
 * Übungen einer Gruppe (laufen abwechselnd) bekommen immer dasselbe Gewicht. Die Gruppen werden
 * in höchstens zwei Abschnitte geteilt; je Abschnitt gilt das leichteste gewünschte Gewicht
 * (nie schwerer als geplant). Geteilt wird dort, wo am wenigsten Gewicht „verschenkt“ wird.
 */
export function assignDumbbells(entries: PlanEntry[], s: Settings): Dumbbells {
  type It = { key: string; ex: string; use: DbUse; want: number; both: boolean };
  const groups: { group: number; items: It[] }[] = [];
  for (const e of entries) {
    const want = e.ex ? dbWant(s, e.ex) : null;
    if (!e.ex || want == null) continue;
    const it = { key: e.key, ex: e.ex, use: EX[e.ex].db!, want, both: !!EX[e.ex].db2 };
    const last = groups.at(-1);
    if (last && last.group === e.group) last.items.push(it);
    else groups.push({ group: e.group, items: [it] });
  }
  const out: Dumbbells = { load: {}, rack: {} };
  if (!groups.length) return out;

  // Last einer Übung bei Hantelgewicht w: eine Hantel, oder beide zusammen, wenn das näher am Wunsch ist
  const eff = (i: It, w: number) => (i.both && 2 * w <= i.want + 1e-9 ? Math.round(2 * w * 100) / 100 : w);
  const seg = (gs: typeof groups) => {
    const items = gs.flatMap((g) => g.items);
    const use: DbUse = items.some((i) => i.use === "pair") ? "pair" : "single";
    // Übungen, die auch beide Hanteln nehmen können, bestimmen das Gewicht nur, wenn sie allein sind
    const fix = items.filter((i) => !i.both || use === "single");
    const w = floorKg(Math.min(...(fix.length ? fix : items).map((i) => i.want)), use);
    return { items, use, w, cost: items.reduce((c, i) => c + Math.max(0, i.want - eff(i, w)) / i.want, 0) };
  };
  let best = [seg(groups)];
  for (let k = 1; k < groups.length; k++) {
    const cand = [seg(groups.slice(0, k)), seg(groups.slice(k))];
    if (cand[0].cost + cand[1].cost < best.reduce((c, x) => c + x.cost, 0) - 1e-9) best = cand;
  }

  let prev: { p: number[]; use: DbUse; w: number } | null = null;
  for (const g of best) {
    for (const i of g.items) {
      out.load[i.ex] = eff(i, g.w);
      if (out.load[i.ex] !== g.w) out.rack[i.key] = `Beide Hanteln zusammen nehmen (${String(out.load[i.ex]).replace(".", ",")} kg)`;
    }
    const p = platesFor(g.w, g.use, prev?.use === g.use ? prev.p : undefined);
    const who = g.use === "pair" ? "beide Hanteln" : "eine Hantel";
    const kg = `${String(g.w).replace(".", ",")} kg`;
    if (!prev) out.rack[g.items[0].key] = `Hanteln: ${who} auf ${kg} – ${platesText(p)}`;
    else if (prev.use === g.use) {
      const ch = changeText(prev.p, p);
      if (ch) out.rack[g.items[0].key] = `Umstecken auf ${kg}: ${ch}${g.use === "pair" ? " (beide Hanteln)" : ""}`;
    } else out.rack[g.items[0].key] = `Umstecken: ${who} auf ${kg} – ${platesText(p)}`;
    prev = { p, use: g.use, w: g.w };
  }
  return out;
}

export function buildSession(
  type: HomeType,
  mode: Mode,
  settings: Settings,
  opts: BuildOpts = {},
): PlannedSession {
  const entries = entriesFor(type, mode);
  const db = assignDumbbells(entries, settings);
  const items = entries.map((e) => makeItem(e, setCount(e, mode, opts), settings, db));
  const min = CARDIO_MIN[mode];
  if (min > 0) {
    items.push({
      key: CARDIO_EX,
      ex: CARDIO_EX,
      block: "cardio",
      group: 40,
      sets: [{ lo: min, hi: min, load: null }],
      target: min,
      progress: false,
      optional: mode === "normal",
      alts: [],
    });
  }
  const seq = sequence(items, settings);
  return {
    type,
    mode,
    items,
    seq,
    estMin: estimateMinutes(items, seq, settings),
    hint: opts.boulder ? BOULDER_HINT : null,
  };
}

const sameSet = (a: SetPlan, b: SetPlan) => JSON.stringify(a) === JSON.stringify(b);
/** true, wenn `a` die ersten Sätze von `b` sind. */
const isPrefix = (a: SetPlan[], b: SetPlan[]) =>
  a.length <= b.length && a.every((x, i) => sameSet(x, b[i]));

/**
 * Vorab-Einheit für die Uhr: gemeinsame Items aller Stufen + Ablauf je Stufe.
 * Kurz nutzt dieselben Items wie Lang, nur weniger Sätze.
 */
export function buildPreload(type: HomeType, settings: Settings, opts: BuildOpts = {}): Preload {
  const items: SessionItem[] = [];
  const modes = {} as Preload["modes"];
  for (const mode of ["lang", "normal", "kurz"] as Mode[]) {
    const ses = buildSession(type, mode, settings, opts);
    const map = ses.items.map((it) => {
      let u = items.findIndex((x) =>
        x.key === it.key && !!x.optional === !!it.optional && x.rack === it.rack &&
        (isPrefix(it.sets, x.sets) || isPrefix(x.sets, it.sets))
      );
      if (u < 0) u = items.push(structuredClone(it)) - 1;
      else if (it.sets.length > items[u].sets.length) items[u] = structuredClone(it);
      return u;
    });
    modes[mode] = {
      seq: ses.seq.map((st) => ({ ...st, item: map[st.item] })),
      estMin: ses.estMin,
    };
  }
  return { type, hint: opts.boulder ? BOULDER_HINT : null, items, modes };
}

// ---------- Vorschlag, Bouldern, Woche (2.5) ----------

/** Tag als Zahl (Tage seit 1970), Eingabe YYYY-MM-DD. */
export function dayNum(day: string): number {
  const [y, m, d] = day.slice(0, 10).split("-").map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 864e5);
}

const alive = (h: SessionRecord[]) => h.filter((r) => !r.deleted);

/** Nächste Heimeinheit: Wechsel nach der letzten A/B, sonst A. */
export function nextType(history: SessionRecord[]): HomeType {
  const home = alive(history)
    .filter((r) => r.type === "A" || r.type === "B")
    .sort((a, b) =>
      dayNum(b.day) - dayNum(a.day) || (b.started_at ?? "").localeCompare(a.started_at ?? "")
    );
  if (!home.length) return "A";
  return home[0].type === "A" ? "B" : "A";
}

/**
 * Bouldern „in den letzten 48 h“. Bouldern wird nur mit Datum eingetragen,
 * darum zählt: heute oder gestern.
 */
export function boulderRecent(history: SessionRecord[], today: string): boolean {
  const t = dayNum(today);
  return alive(history).some((r) => r.type === "BO" && t - dayNum(r.day) >= 0 && t - dayNum(r.day) <= 1);
}

/** Einheiten in der laufenden Woche (Mo–So): A, B und Bouldern. */
export function weekStatus(history: SessionRecord[], today: string, goal: number) {
  const t = dayNum(today);
  const weekday = (new Date(t * 864e5).getUTCDay() + 6) % 7; // Mo = 0
  const start = t - weekday;
  const done = alive(history).filter((r) => {
    const d = dayNum(r.day);
    return d >= start && d <= t;
  }).length;
  return { done, goal };
}

/** Alles für den Bildschirm „Heute“ und die Vorab-Einheit. */
export function today(settings: Settings, history: SessionRecord[], day: string, want?: HomeType | null) {
  const type = want ?? nextType(history);
  const boulder = boulderRecent(history, day);
  const preload = buildPreload(type, settings, { boulder });
  const durations = Object.fromEntries(MODES.map((m) => [m, preload.modes[m].estMin])) as Record<
    Mode,
    number
  >;
  return {
    type,
    week: weekStatus(history, day, settings.weekGoal),
    boulder,
    hint: preload.hint,
    durations,
    preload,
  };
}

// ---------- Steigerung (2.4) und Leitern (2.3) ----------

export function fmtLoad(l: Load): string {
  if (l == null) return "ohne Gewicht";
  if (typeof l === "number") return `${String(l).replace(".", ",")} kg`;
  return `Band ${l}`;
}

const bandIdx = (b: Band) => BANDS.indexOf(b);

/** Nächstschwerere Last. null = geht nicht (Körpergewicht oder schwerstes Band). */
export function heavier(l: Load, step: number, double = false): Load {
  if (typeof l === "number") return round2(l + step * (double ? 2 : 1));
  if (l == null) return null;
  return BANDS[bandIdx(l) + 1] ?? null;
}

/** Nächstleichtere Last. null = geht nicht. */
export function lighter(l: Load, step: number): Load {
  if (typeof l === "number") return l > 0 ? round2(Math.max(0, l - step)) : null;
  if (l == null) return null;
  return bandIdx(l) > 0 ? BANDS[bandIdx(l) - 1] : null;
}

type Verdict = "reached" | "failed" | "hold";

/**
 * Geschafft: alle geplanten Sätze ≥ hi. Nicht geschafft: ein Satz < lo
 * oder ausgelassen. Sonst halten.
 */
export function judge(done: (number | null)[], planned: number, lo: number, hi: number): Verdict {
  const sets = done.slice(0, planned);
  const skipped = sets.length < planned || sets.some((v) => v == null);
  if (skipped || sets.some((v) => v! < lo)) return "failed";
  return sets.every((v) => v! >= hi) ? "reached" : "hold";
}

const minDone = (done: (number | null)[]) =>
  Math.min(...done.filter((v): v is number => v != null));

interface Ctx {
  s: Settings;
  short: string;
  up(outcome: Outcome, text: string | null): void;
}

/** Zählt ein „nicht geschafft“. true = zweimal in Folge → leichter machen. */
function countFail(s: Settings, key: string): boolean {
  const n = (s.fails[key] ?? 0) + 1;
  if (n >= 2) {
    delete s.fails[key];
    return true;
  }
  s.fails[key] = n;
  return false;
}

/** Doppel-Progression für Übungen mit kg, Band oder nur Wdh. */
function progressDouble(c: Ctx, ex: string, sets: SetPlan[], r: ItemResult) {
  const { s } = c;
  const { lo, hi } = sets[0];
  const use = EX[ex]?.db;
  const want = dbWant(s, ex);
  const raw = r.load ?? loadFor(s, ex);
  const load = use && typeof raw === "number" ? snapKg(raw, use) : raw;
  // Wegen Umsteckens leichter als gewünscht (nicht von Hand geändert): gewünschtes Gewicht bleibt
  const capped = use != null && r.changed === false && want != null && typeof load === "number" && load < want;
  const v = judge(r.done, sets.length, lo, hi);
  if (v === "reached") {
    delete s.fails[ex];
    if (capped) {
      s.targets[ex] = hi;
      return c.up("hold", null);
    }
    delete s.targets[ex];
    const double = r.rir === "3+" && typeof load === "number";
    if (use && typeof load === "number") {
      const next = stepKg(load, use, double ? 2 : 1);
      if (next <= load) return c.up("hold", null); // schwerer geht mit den Scheiben nicht
      s.loads[ex] = next;
      return c.up("up", `${c.short}: nächstes Mal ${loadChange(load, next, use)}`);
    }
    const next = heavier(load, s.step, double);
    if (next == null) return c.up("hold", null);
    s.loads[ex] = next;
    return c.up("up", `${c.short}: nächstes Mal ${fmtLoad(next)}`);
  }
  if (v === "failed") {
    if (!countFail(s, ex)) return c.up("fail", null);
    const next = use && typeof load === "number" ? stepKg(load, use, -1) : lighter(load, s.step);
    if (next == null || next === load) return c.up("fail", null);
    s.loads[ex] = next;
    delete s.targets[ex];
    const how = use && typeof load === "number" ? loadChange(load, next as number, use) : fmtLoad(next);
    return c.up("down", `${c.short}: nächstes Mal leichter, ${how}`);
  }
  delete s.fails[ex];
  s.targets[ex] = clamp(minDone(r.done) + 1, lo, hi);
  c.up("hold", null);
}

function pullupStage(s: Settings, stage: number) {
  s.levels.pullup = stage;
  delete s.fails.pullup;
  delete s.targets.z_pullup;
  delete s.targets.z_band_pull;
}

function pullupText(stage: number, sets: number) {
  if (stage === 1) return "Klimmzug: nächstes Mal wieder mit Band";
  const st = PULLUP_STAGES[stage];
  return `Klimmzug: nächstes Mal ${sets} × ${st.lo}–${st.hi} frei`;
}

function progressPullup(c: Ctx, item: SessionItem, r: ItemResult) {
  const { s } = c;
  const stage = s.levels.pullup ?? 1;
  const n = item.sets.length;
  const fullSets = 3;

  if (stage === 1) {
    const band = (typeof r.load === "string" ? r.load : loadFor(s, "z_band_pull")) as Band;
    s.loads.z_band_pull = band;
    const free = r.done[0];
    if (free != null && free >= PULLUP_FREE_TO_STAGE2) {
      pullupStage(s, 2);
      return c.up("up", pullupText(2, fullSets));
    }
    const v = n > 1
      ? (free == null ? "failed" : judge(r.done.slice(1), n - 1, PULLUP_BAND.lo, PULLUP_BAND.hi))
      : (free == null ? "failed" : "hold");
    if (v === "reached") {
      if (band === "Gelb") {
        pullupStage(s, 2);
        return c.up("up", pullupText(2, fullSets));
      }
      // weniger Hilfe = leichteres Band
      const next = lighter(band, 0) as Band;
      s.loads.z_band_pull = next;
      delete s.fails.pullup;
      delete s.targets.z_band_pull;
      return c.up("up", `Klimmzug: nächstes Mal Band ${next}`);
    }
    if (v === "failed") {
      if (!countFail(s, "pullup")) return c.up("fail", null);
      const next = heavier(band, 0) as Band | null;
      if (next == null) return c.up("fail", null);
      s.loads.z_band_pull = next;
      delete s.targets.z_band_pull;
      return c.up("down", `Klimmzug: mehr Hilfe, Band ${next}`);
    }
    delete s.fails.pullup;
    if (n > 1) {
      s.targets.z_band_pull = clamp(minDone(r.done.slice(1)) + 1, PULLUP_BAND.lo, PULLUP_BAND.hi);
    }
    return c.up("hold", null);
  }

  const st = PULLUP_STAGES[stage];
  const v = judge(r.done, n, st.lo, st.hi);
  if (v === "reached") {
    if (stage >= PULLUP_MAX_STAGE) {
      delete s.fails.pullup;
      return c.up("hold", null);
    }
    pullupStage(s, stage + 1);
    return c.up("up", pullupText(stage + 1, fullSets));
  }
  if (v === "failed") {
    if (!countFail(s, "pullup")) return c.up("fail", null);
    pullupStage(s, stage - 1);
    return c.up("down", pullupText(stage - 1, fullSets));
  }
  delete s.fails.pullup;
  s.targets.z_pullup = clamp(minDone(r.done) + 1, st.lo, st.hi);
  c.up("hold", null);
}

function progressCore(c: Ctx, item: SessionItem, r: ItemResult) {
  const { s } = c;
  const stage = s.levels.core ?? 1;
  const st = CORE_STAGES[stage - 1];
  const v = judge(r.done, item.sets.length, st.lo, st.hi);
  const go = (to: number, outcome: Outcome) => {
    s.levels.core = to;
    delete s.fails.core;
    delete s.targets[st.ex];
    c.up(outcome, `${c.short}: nächstes Mal ${EX[CORE_STAGES[to - 1].ex].short}`);
  };
  if (v === "reached") {
    if (stage < CORE_STAGES.length) return go(stage + 1, "up");
    delete s.fails.core;
    return c.up("hold", null);
  }
  if (v === "failed") {
    if (!countFail(s, "core") || stage === 1) return c.up("fail", null);
    return go(stage - 1, "down");
  }
  delete s.fails.core;
  s.targets[st.ex] = clamp(minDone(r.done) + 1, st.lo, st.hi);
  c.up("hold", null);
}

function progressPlank(c: Ctx, item: SessionItem, r: ItemResult) {
  const { s } = c;
  const stage = s.levels.plank ?? 1;
  const st = PLANK_STAGES[stage - 1];
  const t = item.sets[0].lo;
  const v = judge(r.done, item.sets.length, t - PLANK_TOLERANCE, t);
  const set = (to: number, ex: string, sec: number, outcome: Outcome) => {
    s.levels.plank = to;
    s.targets[ex] = sec;
    c.up(outcome, `${EX[ex].short}: nächstes Mal ${sec} s`);
  };
  if (v === "reached") {
    delete s.fails.plank;
    if (t + PLANK_STEP <= st.max) return set(stage, st.ex, t + PLANK_STEP, "up");
    if (stage < PLANK_STAGES.length) {
      const nx = PLANK_STAGES[stage];
      return set(stage + 1, nx.ex, nx.min, "up");
    }
    return c.up("hold", null);
  }
  if (v === "failed") {
    if (!countFail(s, "plank")) return c.up("fail", null);
    if (t - PLANK_STEP >= st.min) return set(stage, st.ex, t - PLANK_STEP, "down");
    if (stage > 1) {
      const pv = PLANK_STAGES[stage - 2];
      return set(stage - 1, pv.ex, pv.max, "down");
    }
    return c.up("fail", null);
  }
  delete s.fails.plank;
  c.up("hold", null);
}

function progressHang(c: Ctx, r: ItemResult) {
  const best = Math.max(0, ...r.done.filter((v): v is number => v != null));
  if (best > (c.s.hangBest ?? 0)) {
    c.s.hangBest = best;
    return c.up("record", `${c.short}: neuer Bestwert ${best} s`);
  }
  c.up("none", null);
}

/**
 * Steigerung nach einer Einheit. Gibt die neuen Einstellungen und pro
 * Übung das Ergebnis zurück; `text` ist gesetzt, wenn sich etwas ändert.
 */
export function evaluate(
  items: SessionItem[],
  results: ItemResult[],
  settings: Settings,
): { settings: Settings; updates: Update[] } {
  const s = structuredClone(settings);
  const updates: Update[] = [];

  for (const r of results) {
    const item = items.find((it) => it.key === r.key);
    if (!item) continue;
    const isAlt = r.ex !== item.ex;
    // Basis ist immer die tatsächlich benutzte Last (Klimmzug-Band separat).
    // Gedeckelte Hantel-Last (wegen Umsteckens, changed = false) überschreibt das gewünschte Gewicht nicht.
    const keep = r.changed === false && EX[r.ex]?.db != null;
    if (r.load != null && !keep && !(item.ladder === "pullup" && !isAlt)) s.loads[r.ex] = r.load;

    const ctx: Ctx = {
      s,
      short: EX[r.ex]?.short ?? r.ex,
      up: (outcome, text) => updates.push({ key: r.key, ex: r.ex, outcome, text }),
    };
    if (!item.progress) {
      ctx.up("none", null);
      continue;
    }
    if (isAlt) {
      const alt = item.alts.find((a) => a.ex === r.ex);
      if (alt) progressDouble(ctx, r.ex, alt.sets, r);
      else ctx.up("none", null);
      continue;
    }
    switch (item.ladder) {
      case "pullup":
        progressPullup(ctx, item, r);
        break;
      case "core":
        progressCore(ctx, item, r);
        break;
      case "plank":
        progressPlank(ctx, item, r);
        break;
      case "hang":
        progressHang(ctx, r);
        break;
      default:
        progressDouble(ctx, r.ex, item.sets, r);
    }
  }
  return { settings: s, updates };
}

// ---------- Kalorien (6) ----------

/** MET nach Anstrengung 1–5 (ohne Angabe: 3). */
export function metForRpe(rpe?: number | null): number {
  const r = rpe ?? 3;
  if (r <= 2) return 3.5;
  if (r === 3) return 4.5;
  return 5.5;
}

/** Aktive kcal des Kraftteils: (MET − 1) × kg × Stunden. null ohne Körpergewicht. */
export function kcal(weightKg: number | undefined, rpe: number | null | undefined, minutes: number) {
  if (!weightKg || minutes <= 0) return weightKg ? 0 : null;
  return Math.round((metForRpe(rpe) - 1) * weightKg * (minutes / 60));
}

/** Minuten Krafttraining = Gesamtdauer minus Walking-Pad-Minuten. */
export function strengthMinutes(startedAt: string, finishedAt: string, walkMin: number): number {
  const total = (Date.parse(finishedAt) - Date.parse(startedAt)) / 60000;
  return Math.max(0, total - walkMin);
}
