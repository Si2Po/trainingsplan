// Kompaktes Byte-Format der Vorab-Einheit für die Uhr (Spec 3.3).
// Gegenstück in C: watch/src/c/data.c (plan_parse). Beide gleich halten!
//
// Aufbau (Zahlen little-endian, str = u8 Länge + UTF-8-Bytes):
//   u8  Version (2)
//   u32 pid          Kennung der Vorab-Einheit
//   u8  Typ          0 = A, 1 = B
//   u8  Woche erledigt, u8 Wochenziel
//   u8  Schrittweite × 4 (kg)
//   u8  Körpergewicht kg (0 = unbekannt)
//   str Hinweis (leer = keiner)
//   2 × Hantel-Stufen (beide gleich, eine allein): u8 Anzahl, je i16 kg × 100, aufsteigend
//   u8  Anzahl Übungen, je:  u8 meta (Art | proSeite<<2 | Lastart<<3 | Hantel<<5: 0 keine, 1 beide, 2 eine), str Kurzname, str Tipp
//   u8  Anzahl Items, je:    u8 Übung, u8 Block, u8 Flags (1 Steigerung, 2 überspringbar, 4 „Wdh übrig?“),
//                            u8 Ziel, str Hanteln stecken (leer = nichts), u8 Sätze, je Satz: u8 lo, u8 hi, u8 Flags (1 max), u8 Übung (255 = wie Item), i16 Last
//                            u8 Alternativen, je: u8 Übung, u8 lo, u8 hi, i16 Last
//   3 × Stufe (kurz, normal, lang): u8 Minuten, u8 Schritte, je: u8 Item, u8 Satz, u8 Pause s
//
// Last als i16: kg × 100 (≥ 0), Band = −(Index + 1) (Gelb −1 … Grün −5), keine = −32768.

import { EX } from "./exercises.ts";
import { type DbUse, dbSteps } from "./plates.ts";
import { type Band, BANDS, type Block, type Kind, type Load, MODES, type Preload } from "./types.ts";

export const WATCH_FORMAT_VERSION = 2;
export const LOAD_NONE = -32768;
/** Platz für die Vorab-Einheit auf der Uhr (Bytes). */
export const WATCH_PLAN_MAX = 2304;

const KIND: Record<Kind, number> = { reps: 0, time: 1, cardio: 2 };
const LOAD_KIND = { none: 0, kg: 1, band: 2 };
const DB_USES: DbUse[] = ["pair", "single"];
const DB_USE = { none: 0, pair: 1, single: 2 };
const BLOCK: Record<Block, number> = { warm: 0, main: 1, posture: 2, extra: 3, cardio: 4 };

export function encodeLoad(l: Load): number {
  if (l == null) return LOAD_NONE;
  if (typeof l === "number") return Math.round(l * 100);
  return -(BANDS.indexOf(l) + 1);
}

export function decodeLoad(v: number): Load {
  if (v === LOAD_NONE) return null;
  if (v < 0) return BANDS[-v - 1] as Band;
  return v / 100;
}

export interface WatchExtra {
  pid: number;
  week: { done: number; goal: number };
  step: number;
  weightKg?: number;
}

class Writer {
  bytes: number[] = [];
  u8(v: number) {
    if (!Number.isInteger(v) || v < 0 || v > 255) throw new Error(`u8 außerhalb: ${v}`);
    this.bytes.push(v);
  }
  i16(v: number) {
    const x = v & 0xffff;
    this.bytes.push(x & 0xff, x >> 8);
  }
  u32(v: number) {
    for (let i = 0; i < 4; i++) this.bytes.push((v >>> (8 * i)) & 0xff);
  }
  str(s: string) {
    const b = new TextEncoder().encode(s);
    this.u8(b.length);
    this.bytes.push(...b);
  }
}

export function encodePreload(p: Preload, x: WatchExtra): Uint8Array {
  const w = new Writer();
  // Übungs-Tabelle: alle in Items, Sätzen und Alternativen vorkommenden Übungen
  const exIds: string[] = [];
  const exIdx = (id: string) => {
    let i = exIds.indexOf(id);
    if (i < 0) i = exIds.push(id) - 1;
    return i;
  };
  for (const it of p.items) {
    exIdx(it.ex);
    for (const s of it.sets) if (s.ex) exIdx(s.ex);
    for (const a of it.alts) exIdx(a.ex);
  }

  w.u8(WATCH_FORMAT_VERSION);
  w.u32(x.pid);
  w.u8(p.type === "A" ? 0 : 1);
  w.u8(x.week.done);
  w.u8(x.week.goal);
  w.u8(Math.round(x.step * 4));
  w.u8(Math.round(x.weightKg ?? 0));
  w.str(p.hint ?? "");
  for (const use of DB_USES) {
    const st = dbSteps(use);
    w.u8(st.length);
    for (const kg of st) w.i16(Math.round(kg * 100));
  }

  w.u8(exIds.length);
  for (const id of exIds) {
    const e = EX[id];
    w.u8(KIND[e.kind] | (e.perSide ? 4 : 0) | (LOAD_KIND[e.load ?? "none"] << 3) | (DB_USE[e.db ?? "none"] << 5));
    w.str(e.short);
    w.str(e.cue);
  }

  w.u8(p.items.length);
  for (const it of p.items) {
    const askRir = it.progress && EX[it.ex].kind === "reps";
    w.u8(exIdx(it.ex));
    w.u8(BLOCK[it.block]);
    w.u8((it.progress ? 1 : 0) | (it.optional ? 2 : 0) | (askRir ? 4 : 0));
    w.u8(it.target);
    w.str(it.rack ?? "");
    w.u8(it.sets.length);
    for (const s of it.sets) {
      w.u8(s.lo);
      w.u8(s.hi);
      w.u8(s.max ? 1 : 0);
      w.u8(s.ex ? exIdx(s.ex) : 255);
      w.i16(encodeLoad(s.load));
    }
    w.u8(it.alts.length);
    for (const a of it.alts) {
      w.u8(exIdx(a.ex));
      w.u8(a.sets[0].lo);
      w.u8(a.sets[0].hi);
      w.i16(encodeLoad(a.sets[0].load));
    }
  }

  for (const m of MODES) {
    const md = p.modes[m];
    w.u8(Math.min(255, md.estMin));
    w.u8(md.seq.length);
    for (const st of md.seq) {
      w.u8(st.item);
      w.u8(st.set);
      w.u8(st.rest);
    }
  }
  return new Uint8Array(w.bytes);
}

/** Nur für Tests: liest das Format zurück (wie die Uhr). */
export function decodePreload(b: Uint8Array) {
  let o = 0;
  const u8 = () => b[o++];
  const i16 = () => {
    const v = b[o] | (b[o + 1] << 8);
    o += 2;
    return v >= 0x8000 ? v - 0x10000 : v;
  };
  const u32 = () => {
    const v = (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
    o += 4;
    return v;
  };
  const str = () => {
    const n = u8();
    const s = new TextDecoder().decode(b.slice(o, o + n));
    o += n;
    return s;
  };
  const version = u8();
  const pid = u32();
  const type = u8() === 0 ? "A" : "B";
  const week = { done: u8(), goal: u8() };
  const step = u8() / 4;
  const weightKg = u8();
  const hint = str();
  const db = DB_USES.map(() => Array.from({ length: u8() }, () => i16() / 100));
  const exercises = Array.from({ length: u8() }, () => {
    const meta = u8();
    return { kind: meta & 3, perSide: !!(meta & 4), loadKind: (meta >> 3) & 3, db: (meta >> 5) & 3, short: str(), cue: str() };
  });
  const items = Array.from({ length: u8() }, () => ({
    ex: u8(),
    block: u8(),
    flags: u8(),
    target: u8(),
    rack: str(),
    sets: Array.from({ length: u8() }, () => ({ lo: u8(), hi: u8(), flags: u8(), ex: u8(), load: decodeLoad(i16()) })),
    alts: Array.from({ length: u8() }, () => ({ ex: u8(), lo: u8(), hi: u8(), load: decodeLoad(i16()) })),
  }));
  const modes = MODES.map(() => ({
    estMin: u8(),
    seq: Array.from({ length: u8() }, () => ({ item: u8(), set: u8(), rest: u8() })),
  }));
  return { version, pid, type, week, step, weightKg, hint, db: { pair: db[0], single: db[1] }, exercises, items, modes, rest: b.length - o };
}
