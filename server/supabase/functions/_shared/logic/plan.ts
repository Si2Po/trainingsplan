// Pläne A/B, Zeitstufen und Leitern als Daten (Spec 2.1–2.3).

import type { Block, HomeType, LadderId, Mode } from "./types.ts";

export interface PlanEntry {
  /** Übungs-ID oder Leiter-ID. */
  key: string;
  /** Übung (bei Leitern ergibt sie sich aus der Stufe). */
  ex?: string;
  ladder?: LadderId;
  block: Block;
  /** Gleiche Gruppe = Paar (abwechselnd). */
  group: number;
  sets: number;
  lo: number;
  hi: number;
  progress?: boolean;
}

const WARM_COMMON: PlanEntry[] = [
  { key: "w_wrist", ex: "w_wrist", block: "warm", group: 1, sets: 1, lo: 60, hi: 60 },
  { key: "w_arm", ex: "w_arm", block: "warm", group: 2, sets: 1, lo: 60, hi: 60 },
];

/** Nur bei „Lang“, ganz vorne. */
export const WARM_WALK: PlanEntry = {
  key: "w_walk", ex: "w_walk", block: "warm", group: 0, sets: 1, lo: 5, hi: 5,
};

export const PLANS: Record<HomeType, PlanEntry[]> = {
  A: [
    ...WARM_COMMON,
    { key: "z_scap", ex: "z_scap", block: "warm", group: 3, sets: 2, lo: 8, hi: 8 },
    // Paar 1
    { key: "b_goblet", ex: "b_goblet", block: "main", group: 10, sets: 3, lo: 8, hi: 12, progress: true },
    { key: "pullup", ladder: "pullup", block: "main", group: 10, sets: 3, lo: 0, hi: 0, progress: true },
    // Paar 2
    { key: "d_floor", ex: "d_floor", block: "main", group: 11, sets: 3, lo: 8, hi: 12, progress: true },
    { key: "b_rdl", ex: "b_rdl", block: "main", group: 11, sets: 3, lo: 8, hi: 12, progress: true },
    // Paar 3
    { key: "core", ladder: "core", block: "main", group: 12, sets: 3, lo: 0, hi: 0, progress: true },
    { key: "h_facepull", ex: "h_facepull", block: "main", group: 12, sets: 2, lo: 12, hi: 15, progress: true },
    // Haltung
    { key: "h_hipflex", ex: "h_hipflex", block: "posture", group: 20, sets: 2, lo: 30, hi: 30 },
    // Lang-Paar
    { key: "z_curl", ex: "z_curl", block: "extra", group: 30, sets: 2, lo: 10, hi: 12, progress: true },
    { key: "hang", ladder: "hang", block: "extra", group: 30, sets: 2, lo: 0, hi: 0, progress: true },
  ],
  B: [
    ...WARM_COMMON,
    { key: "w_squat", ex: "w_squat", block: "warm", group: 3, sets: 1, lo: 10, hi: 10 },
    // Paar 1
    { key: "b_split", ex: "b_split", block: "main", group: 10, sets: 3, lo: 8, hi: 10, progress: true },
    { key: "z_row_db", ex: "z_row_db", block: "main", group: 10, sets: 3, lo: 8, hi: 12, progress: true },
    // Paar 2
    { key: "d_ohp", ex: "d_ohp", block: "main", group: 11, sets: 3, lo: 8, hi: 12, progress: true },
    { key: "b_glute", ex: "b_glute", block: "main", group: 11, sets: 3, lo: 10, hi: 15, progress: true },
    // Paar 3
    { key: "plank", ladder: "plank", block: "main", group: 12, sets: 3, lo: 0, hi: 0, progress: true },
    { key: "h_pullapart", ex: "h_pullapart", block: "main", group: 12, sets: 2, lo: 15, hi: 20, progress: true },
    // Haltung (abwechselnd)
    { key: "h_tspine", ex: "h_tspine", block: "posture", group: 20, sets: 2, lo: 8, hi: 8 },
    { key: "h_extrot", ex: "h_extrot", block: "posture", group: 20, sets: 2, lo: 12, hi: 12 },
    // Lang-Paar
    { key: "d_band_press", ex: "d_band_press", block: "extra", group: 30, sets: 2, lo: 12, hi: 15, progress: true },
    { key: "d_lat", ex: "d_lat", block: "extra", group: 30, sets: 2, lo: 12, hi: 15, progress: true },
  ],
};

/** Walking Pad nach dem Krafttraining, Minuten je Stufe (0 = keins). */
export const CARDIO_MIN: Record<Mode, number> = { kurz: 0, normal: 10, lang: 15 };
export const CARDIO_EX = "k_walk";

/** Kurz: höchstens so viele Sätze bei Hauptübungen. */
export const KURZ_MAX_SETS = 2;

/** Pausen in Sekunden (Paar-Ende = settings.rest). */
export const REST = { pair: 45, warm: 15, posture: 30 };

/** Geschätzte Arbeitszeit eines Satzes mit Wiederholungen (s). */
export const REP_SET_SEC = 40;

// ---------- Leitern (2.3) ----------

/** Klimmzug-Block, Stufe 2–4 frei. Stufe 1 ist frei + Band, siehe logic.ts. */
export const PULLUP_STAGES: Record<number, { lo: number; hi: number }> = {
  2: { lo: 4, hi: 6 },
  3: { lo: 6, hi: 10 },
  4: { lo: 8, hi: 12 },
};
export const PULLUP_MAX_STAGE = 4;
export const PULLUP_FREE_TO_STAGE2 = 6;
export const PULLUP_BAND = { lo: 5, hi: 8, start: "Lila" as const };

export const CORE_STAGES = [
  { ex: "c_knee", lo: 8, hi: 12 },
  { ex: "c_leg", lo: 8, hi: 12 },
];

export const PLANK_STAGES = [
  { ex: "c_plank", min: 20, max: 60 },
  { ex: "c_side", min: 20, max: 40 },
];
export const PLANK_STEP = 5;
/** Mehr als so viele Sekunden unter dem Ziel = nicht geschafft. */
export const PLANK_TOLERANCE = 5;

/** Schätzwert für einen Dead-Hang-Satz ohne Bestwert (s). */
export const HANG_DEFAULT_SEC = 30;

/** Ziel für Alternativen („tut weh“). */
export const ALT_RANGE = { reps: { lo: 8, hi: 12 }, time: { lo: 30, hi: 30 } };

export const BOULDER_HINT = "Bouldern: Klimmzug und Rudern 1 Satz weniger";
/** Items, die nach dem Bouldern einen Satz weniger bekommen. */
export const BOULDER_REDUCE = ["pullup", "z_row_db"];

/** Kurzhanteln des Nutzers (gewogen/gemessen 03.12.2026). n = Scheiben je Hantel, mm = Dicke.
 *  Platz je Seite getestet: 2 × 2,5 + 2 × 1,25 passen, mehr nicht. */
export const DUMBBELL = {
  bar: 2.11,
  plates: [
    { kg: 2.5, mm: 25.5, n: 2 },
    { kg: 1.25, mm: 20.5, n: 2 },
    { kg: 0.5, mm: 11, n: 2 },
  ],
  sideMm: 92,
};
