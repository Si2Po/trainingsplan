// Kurzhanteln: welche Gewichte es mit den Scheiben wirklich gibt, wie man sie steckt
// und was beim Umstecken zu tun ist. Daten in plan.ts (DUMBBELL), Tests in plates_test.ts.

import { DUMBBELL } from "./plan.ts";

export type DbUse = "pair" | "single";
/** Scheiben je Seite: Anzahl je Sorte, gleiche Reihenfolge wie DUMBBELL.plates. */
export type Plates = number[];

const kg2 = (v: number) => Math.round(v * 100) / 100;
const deKg = (v: number) => String(v).replace(".", ",");

/** Alle Bestückungen, die auf eine Seite passen.
 *  pair: jede Hantel nur mit ihren eigenen Scheiben; single: Scheiben der zweiten Hantel dürfen mit. */
function allPlates(use: DbUse): Plates[] {
  const max = DUMBBELL.plates.map((p) => (use === "pair" ? p.n / 2 : p.n));
  const out: Plates[] = [];
  const walk = (i: number, cur: number[]) => {
    if (i === max.length) {
      const mm = cur.reduce((s, c, k) => s + c * DUMBBELL.plates[k].mm, 0);
      if (mm <= DUMBBELL.sideMm + 0.01) out.push([...cur]);
      return;
    }
    for (let c = 0; c <= max[i]; c++) walk(i + 1, [...cur, c]);
  };
  walk(0, []);
  return out;
}

/** Gewicht einer Hantel mit dieser Bestückung (beide Seiten). */
export const plateKg = (p: Plates) =>
  kg2(DUMBBELL.bar + 2 * p.reduce((s, c, k) => s + c * DUMBBELL.plates[k].kg, 0));

const stepCache: Partial<Record<DbUse, number[]>> = {};
/** Mögliche Gewichte je Hantel, aufsteigend. */
export function dbSteps(use: DbUse): number[] {
  return stepCache[use] ??= [...new Set(allPlates(use).map(plateKg))].sort((a, b) => a - b);
}

/** Nächstes mögliches Gewicht (bei Gleichstand das leichtere). */
export function snapKg(kg: number, use: DbUse): number {
  const st = dbSteps(use);
  return st.reduce((best, v) => (Math.abs(v - kg) < Math.abs(best - kg) - 1e-9 ? v : best), st[0]);
}

/** k Stufen hoch (k > 0) oder runter (k < 0); am Rand bleibt es. */
export function stepKg(kg: number, use: DbUse, k: number): number {
  const st = dbSteps(use);
  const i = st.indexOf(snapKg(kg, use));
  return st[Math.max(0, Math.min(st.length - 1, i + k))];
}

/** Schwerstes mögliches Gewicht ≤ kg (mindestens die leere Stange). */
export function floorKg(kg: number, use: DbUse): number {
  const st = dbSteps(use);
  return [...st].reverse().find((v) => v <= kg + 1e-9) ?? st[0];
}

const plateMoves = (a: Plates, b: Plates) => a.reduce((s, c, k) => s + Math.abs(c - b[k]), 0);

/** Bestückung für ein Gewicht: möglichst wenig Umstecken ab `from`, sonst möglichst wenige Scheiben. */
export function platesFor(kg: number, use: DbUse, from?: Plates): Plates {
  const opts = allPlates(use).filter((p) => Math.abs(plateKg(p) - kg) < 0.005);
  const count = (p: Plates) => p.reduce((s, c) => s + c, 0);
  opts.sort((a, b) => (from ? plateMoves(from, a) - plateMoves(from, b) : 0) || count(a) - count(b));
  return opts[0] ?? DUMBBELL.plates.map(() => 0);
}

const plateList = (p: Plates) =>
  p.flatMap((c, k) => (c ? [c > 1 ? `${c} × ${deKg(DUMBBELL.plates[k].kg)}` : deKg(DUMBBELL.plates[k].kg)] : []));

/** „je Seite 2,5 + 0,5“ oder „nur die Stange“. */
export function platesText(p: Plates): string {
  const l = plateList(p);
  return l.length ? `je Seite ${l.join(" + ")}` : "nur die Stange";
}

/** „je Seite 0,5 runter, 1,25 drauf“; null = nichts zu tun. */
export function changeText(from: Plates, to: Plates): string | null {
  const off = from.map((c, k) => Math.max(0, c - to[k]));
  const on = to.map((c, k) => Math.max(0, c - from[k]));
  const parts = [];
  if (off.some(Boolean)) parts.push(`${plateList(off).join(" und ")} runter`);
  if (on.some(Boolean)) parts.push(`${plateList(on).join(" und ")} drauf`);
  return parts.length ? `je Seite ${parts.join(", ")}` : null;
}

/** Text fürs Steigern/Senken: „9,61 kg – je Seite 0,5 runter, 1,25 drauf“. */
export function loadChange(fromKg: number, toKg: number, use: DbUse): string {
  const a = platesFor(fromKg, use);
  const b = platesFor(toKg, use, a);
  const both = use === "pair" ? " (beide Hanteln)" : "";
  return `${deKg(toKg)} kg – ${changeText(a, b) ?? platesText(b)}${both}`;
}
