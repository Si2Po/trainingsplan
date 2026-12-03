// Gemeinsame Typen für Übungen, Plan, Einheiten und Steigerung.

/** Bänder von leicht nach schwer. */
export const BANDS = ["Gelb", "Rot", "Schwarz", "Lila", "Grün"] as const;
export type Band = typeof BANDS[number];

/** kg, Band oder nichts (Körpergewicht / Zeit). */
export type Load = number | Band | null;

export type Kind = "reps" | "time" | "cardio";
export type Mode = "kurz" | "normal" | "lang";
export const MODES: Mode[] = ["kurz", "normal", "lang"];
export type HomeType = "A" | "B";
export type SessionType = HomeType | "BO";
/** Antwort auf „Wie viele wären noch gegangen?“ */
export type Rir = "0" | "1-2" | "3+";

export interface Exercise {
  id: string;
  name: string;
  /** Kurzname für die Uhr, ≤ 18 Zeichen. */
  short: string;
  /** Kurztipp für die Uhr, ≤ 40 Zeichen. */
  cue: string;
  kind: Kind;
  load: "kg" | "band" | null;
  /** Kurzhantel: beide gleich schwer (pair) oder eine allein (single, darf Scheiben der anderen leihen). */
  db?: "pair" | "single";
  /** Darf beide Hanteln zusammen nehmen (z. B. Glute Bridge: beide auf der Hüfte, Last = 2 × Hantel). */
  db2?: boolean;
  perSide?: boolean;
  /** Startlast, wenn noch nichts gespeichert ist. */
  start?: number | Band;
  /** Feste Alternativen für „tut weh“. */
  alts?: string[];
  category: string;
  equipment: string;
  muscles: string;
  steps: string[];
  mistakes: string[];
  easier: string;
  harder: string;
  wrist?: string;
  note?: string;
}

export type Block = "warm" | "main" | "posture" | "extra" | "cardio";

/** Ein geplanter Satz. lo/hi = Wdh, Sekunden (time) oder Minuten (cardio). */
export interface SetPlan {
  lo: number;
  hi: number;
  load: Load;
  /** „So viele wie möglich“ (Klimmzug Satz 1, Dead Hang). */
  max?: boolean;
  /** Andere Übung als das Item (Klimmzug mit Band im Klimmzug-Block). */
  ex?: string;
}

export interface AltPlan {
  ex: string;
  sets: SetPlan[];
}

export interface SessionItem {
  /** Eindeutig in der Einheit: Übungs-ID oder Leiter-ID (pullup, core, plank, hang). */
  key: string;
  ex: string;
  block: Block;
  /** Items mit gleicher Gruppe laufen abwechselnd (Paare). */
  group: number;
  sets: SetPlan[];
  /** Wdh-/Sekunden-Ziel für diesmal (Anzeige „10 Wdh“). */
  target: number;
  /** Wird nach der Einheit gesteigert („Wdh übrig?“ wird gefragt). */
  progress: boolean;
  ladder?: LadderId;
  /** Auf der Uhr überspringbar (Walking Pad bei Normal). */
  optional?: boolean;
  alts: AltPlan[];
  /** Kurzhanteln vor dieser Übung bestücken/umstecken („Umstecken auf 4,61 kg: …“). */
  rack?: string;
}

/** Ein Schritt im Ablauf: Satz `set` von Item `item`, danach `rest` s Pause. */
export interface SeqStep {
  item: number;
  set: number;
  rest: number;
}

export interface PlannedSession {
  type: HomeType;
  mode: Mode;
  items: SessionItem[];
  seq: SeqStep[];
  estMin: number;
  hint: string | null;
}

/** Vorab geladene Einheit für die Uhr: alle Items + Ablauf je Zeitstufe. */
export interface Preload {
  type: HomeType;
  hint: string | null;
  items: SessionItem[];
  modes: Record<Mode, { seq: SeqStep[]; estMin: number }>;
}

export type LadderId = "pullup" | "core" | "plank" | "hang";

export interface Settings {
  weekGoal: number;
  /** kg-Schrittweite. */
  step: number;
  /** Pause nach dem zweiten Übung eines Paars (s). */
  rest: number;
  body: { weightKg?: number; heightCm?: number; age?: number; sex?: "m" | "w" | "d" };
  /** Übung → zuletzt benutzte Last. */
  loads: Record<string, Load>;
  /** Leiter → Stufe. */
  levels: Partial<Record<LadderId, number>>;
  /** Übung → Wdh-/Sekunden-Ziel fürs nächste Mal. */
  targets: Record<string, number>;
  /** Übung/Leiter → „nicht geschafft“ in Folge. */
  fails: Record<string, number>;
  hangBest: number | null;
}

export interface SessionRecord {
  type: SessionType;
  /** YYYY-MM-DD */
  day: string;
  started_at?: string;
  deleted?: boolean;
}

/** Was auf der Uhr tatsächlich gemacht wurde. */
export interface ItemResult {
  key: string;
  /** Tatsächlich gemachte Übung (Alternative möglich). */
  ex: string;
  load: Load;
  /** Pro geplantem Satz: Wdh/Sekunden, null = ausgelassen. */
  done: (number | null)[];
  rir?: Rir | null;
  /** Last während der Einheit von Hand geändert? (false = wie geplant, ggf. wegen Umstecken gedeckelt) */
  changed?: boolean;
}

export type Outcome = "up" | "hold" | "fail" | "down" | "record" | "none";

export interface Update {
  key: string;
  ex: string;
  outcome: Outcome;
  /** Text für die Uhr, nur bei Änderungen. */
  text: string | null;
}
