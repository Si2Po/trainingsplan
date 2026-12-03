// Ereignisse der Uhr → Ergebnisse pro Übung (für evaluate) und Kennzahlen der Einheit.
// Ereignis-Arten wie in watch/src/c/data.h.

import { EX } from "./exercises.ts";
import { decodeLoad } from "./watchformat.ts";
import type { ItemResult, Mode, Preload, Rir, SessionItem } from "./types.ts";

export const EV = {
  START: 1,
  SET: 2,
  SKIP: 3,
  RIR: 4,
  LOAD: 5,
  ALT: 6,
  HR: 7,
  FINISH: 8,
  BOULDER: 9,
} as const;

/** Ereignis, wie es von der Uhr kommt (Zeit t in Unix-Sekunden). */
export interface WatchEvent {
  seq: number;
  type: number;
  item: number;
  set: number;
  val: number;
  t: number;
}

const RIR: Rir[] = ["0", "1-2", "3+"];

/** Fügt neue Ereignisse hinzu, doppelte (gleiche seq) zählen nur einmal. */
export function mergeEvents(old: WatchEvent[], add: WatchEvent[]): WatchEvent[] {
  const bySeq = new Map<number, WatchEvent>();
  for (const e of [...old, ...add]) bySeq.set(e.seq, e);
  return [...bySeq.values()].sort((a, b) => a.seq - b.seq);
}

/** Items einer Stufe mit genau den Sätzen, die in dieser Stufe vorkommen. Index wie in preload.items. */
export function itemsForMode(p: Preload, mode: Mode): (SessionItem | null)[] {
  const n = p.items.map(() => 0);
  for (const st of p.modes[mode].seq) n[st.item] = Math.max(n[st.item], st.set + 1);
  return p.items.map((it, i) =>
    n[i] === 0 ? null : {
      ...it,
      sets: it.sets.slice(0, n[i]),
      alts: it.alts.map((a) => ({ ...a, sets: a.sets.slice(0, n[i]) })),
    }
  );
}

export interface SessionFacts {
  results: ItemResult[];
  /** Minuten auf dem Walking Pad (zählen nicht zu den kcal). */
  cardioMin: number;
}

/**
 * Rechnet die Ereignisse der laufenden Einheit (nach dem letzten START) in
 * Ergebnisse um. Items ohne erledigten oder ausgelassenen Satz fehlen.
 */
export function resultsFromEvents(p: Preload, mode: Mode, events: WatchEvent[]): SessionFacts {
  const items = itemsForMode(p, mode);
  const sorted = [...events].sort((a, b) => a.seq - b.seq);
  const lastStart = sorted.map((e) => e.type).lastIndexOf(EV.START);
  const evs = lastStart >= 0 ? sorted.slice(lastStart + 1) : sorted;

  const done = items.map((it) => (it ? it.sets.map(() => undefined as number | null | undefined) : []));
  const load = items.map(() => undefined as number | undefined);
  const alt = items.map(() => -1);
  const rir = items.map(() => null as Rir | null);

  for (const e of evs) {
    const it = items[e.item];
    if (!it) continue;
    switch (e.type) {
      case EV.SET:
        if (e.set < it.sets.length) done[e.item][e.set] = e.val;
        break;
      case EV.SKIP:
        if (e.set < it.sets.length) done[e.item][e.set] = null;
        break;
      case EV.RIR:
        rir[e.item] = RIR[e.val] ?? null;
        break;
      case EV.LOAD:
        load[e.item] = e.val;
        break;
      case EV.ALT:
        alt[e.item] = e.val;
        load[e.item] = undefined;
        break;
    }
  }

  const results: ItemResult[] = [];
  let cardioMin = 0;
  items.forEach((it, i) => {
    if (!it) return;
    const d = done[i];
    if (d.every((v) => v === undefined)) return;
    const a = alt[i] >= 0 ? it.alts[alt[i]] : null;
    const ex = a ? a.ex : it.ex;
    const lastSet = it.sets[it.sets.length - 1];
    const planned = a ? a.sets[0].load : lastSet.load;
    const used = load[i] !== undefined && planned != null ? decodeLoad(load[i]!) : planned;
    if (EX[ex]?.kind === "cardio") cardioMin += d.reduce<number>((s, v) => s + (v ?? 0), 0);
    results.push({
      key: it.key,
      ex,
      load: used,
      done: d.map((v) => (v === undefined ? null : v)),
      rir: rir[i],
      changed: load[i] !== undefined,
    });
  });
  return { results, cardioMin };
}

/** Ereignis-Liste der Uhr als Bytes (je 12: seq u16, type, item, set, pad, val i16, t u32; little endian). */
export const EVENT_BYTES = 12;
export function decodeEvents(bytes: ArrayLike<number>): WatchEvent[] {
  const out: WatchEvent[] = [];
  const b = Uint8Array.from(bytes);
  const v = new DataView(b.buffer);
  for (let o = 0; o + EVENT_BYTES <= b.length; o += EVENT_BYTES) {
    out.push({
      seq: v.getUint16(o, true),
      type: b[o + 2],
      item: b[o + 3],
      set: b[o + 4],
      val: v.getInt16(o + 6, true),
      t: v.getUint32(o + 8, true),
    });
  }
  return out;
}

/** Eine Einheit aus der Ereignis-Liste: START (val = pid, item = Stufe) bis FINISH (val = Anstrengung). */
export interface LogSession {
  pid: number;
  mode: Mode;
  startedAt: number;
  finishedAt?: number;
  rpe?: number;
  hr?: { avg: number; max: number };
  events: WatchEvent[];
}
export interface LogBoulder {
  t: number;
  daysBack: number;
  minutes: number;
  rpe: number;
}

const MODE_BY_NUM: Mode[] = ["kurz", "normal", "lang"];

/** Zerlegt die Ereignis-Liste in Einheiten (abgeschlossen oder laufend) und Bouldern-Einträge.
 *  Ereignisse vor dem ersten START (Reste alter Einheiten) werden ignoriert. */
export function splitLog(events: WatchEvent[]): { sessions: LogSession[]; boulders: LogBoulder[] } {
  const sessions: LogSession[] = [];
  const boulders: LogBoulder[] = [];
  let cur: LogSession | null = null;
  for (const e of [...events].sort((a, b) => a.seq - b.seq)) {
    switch (e.type) {
      case EV.BOULDER:
        boulders.push({ t: e.t, daysBack: e.item, minutes: e.val, rpe: e.set });
        break;
      case EV.START:
        cur = { pid: e.val, mode: MODE_BY_NUM[e.item] ?? "normal", startedAt: e.t, events: [e] };
        sessions.push(cur);
        break;
      case EV.FINISH:
        if (cur) {
          cur.events.push(e);
          cur.finishedAt = e.t;
          cur.rpe = e.val >= 1 && e.val <= 5 ? e.val : undefined;
          cur = null;
        }
        break;
      case EV.HR:
        if (cur) {
          cur.events.push(e);
          if (e.val > 0) cur.hr = { avg: e.val, max: e.set };
        }
        break;
      default:
        cur?.events.push(e);
    }
  }
  return { sessions, boulders };
}

/** Wurde mindestens ein Satz geschafft? Leere Einheiten (nur übersprungen/sofort beendet) werden nicht gespeichert. */
export function hasWork(results: ItemResult[]): boolean {
  return results.some((r) => r.done.some((v) => v != null));
}

// ---------- Gemeinsame Einheit (Uhr und Handy gleichzeitig) ----------

/** Ereignisse, die den Stand einer Einheit ändern (ohne START, HR, FINISH). */
const BODY_TYPES: number[] = [EV.SET, EV.SKIP, EV.RIR, EV.LOAD, EV.ALT];
export const bodyOf = (evs: WatchEvent[]): WatchEvent[] =>
  evs.filter((e) => BODY_TYPES.includes(e.type)).sort((a, b) => a.seq - b.seq);

/**
 * Eine Einheit, an der mehrere Geräte mitgemacht haben, als eine Ereignis-Liste:
 * alle Listen nach Zeit gemischt (bei gleicher Zeit zählt die Reihenfolge der Listen),
 * neu nummeriert, mit einem START am Anfang und FINISH am Ende. Später gewinnt.
 */
export function mergeShared(
  run: { pid: number; mode: Mode; startedAt: number },
  lists: WatchEvent[][],
  fin: { at: number; rpe?: number; hr?: { avg: number; max: number } },
): LogSession {
  const all = lists
    .flatMap((l, src) => bodyOf(l).map((e) => ({ e, src })))
    .sort((a, b) => a.e.t - b.e.t || a.src - b.src || a.e.seq - b.e.seq);
  const events: WatchEvent[] = [
    { seq: 0, type: EV.START, item: Math.max(0, MODE_BY_NUM.indexOf(run.mode)), set: 0, val: run.pid, t: run.startedAt },
    ...all.map(({ e }, k) => ({ ...e, seq: k + 1 })),
    { seq: all.length + 1, type: EV.FINISH, item: 0, set: 0, val: fin.rpe ?? 0, t: fin.at },
  ];
  return { ...run, finishedAt: fin.at, rpe: fin.rpe, hr: fin.hr, events };
}

/** Ereignisse als Bytes (Gegenstück zu decodeEvents). */
export function encodeEvents(evs: WatchEvent[]): number[] {
  const b = new Uint8Array(evs.length * EVENT_BYTES);
  const v = new DataView(b.buffer);
  evs.forEach((e, k) => {
    const o = k * EVENT_BYTES;
    v.setUint16(o, e.seq & 0xffff, true);
    b[o + 2] = e.type;
    b[o + 3] = e.item;
    b[o + 4] = e.set;
    v.setInt16(o + 6, e.val, true);
    v.setUint32(o + 8, e.t >>> 0, true);
  });
  return Array.from(b);
}

export const RUN_ENDED = 1;
export const RUN_DISCARDED = 2;
export const RUN_PHONE = 4; // Handy war gerade aktiv (Uhr fragt dann öfter nach)
export const RUN_HEADER = 13;
/** Stand der gemeinsamen Einheit für die Uhr (siehe comm.c):
 *  Version 1, pid u16, Stufe u8, Flags u8, Start u32, Anzahl gesamt u16, ab u16, n u8, dann n × 12 Bytes. */
export function encodeRun(
  run: { pid: number; mode: Mode; startedAt: number; flags: number },
  remote: WatchEvent[],
  from: number,
  max: number,
): number[] {
  const part = remote.slice(from, from + max);
  const h = new Uint8Array(RUN_HEADER);
  const v = new DataView(h.buffer);
  h[0] = 1;
  v.setUint16(1, run.pid, true);
  h[3] = Math.max(0, MODE_BY_NUM.indexOf(run.mode));
  h[4] = run.flags;
  v.setUint32(5, run.startedAt >>> 0, true);
  v.setUint16(9, remote.length, true);
  v.setUint16(11, from, true);
  return [...h, part.length, ...encodeEvents(part)];
}
