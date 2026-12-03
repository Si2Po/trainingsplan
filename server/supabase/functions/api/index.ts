// Edge Function `api` (SPEC 4.2). Dünne Schicht: Anmeldung, Datenbank, JSON.
// Die ganze Trainings-Logik steckt in ../_shared/logic (mit Tests).
//
// Anmeldung:
//   Web       Authorization: Bearer <Supabase-Login-JWT>
//   Uhr       X-Device-Token: <Schlüssel> (kind = watch)
//   Kurzbefehl X-Device-Token: <Schlüssel> (kind = shortcut)
// Deploy mit verify_jwt = false (Geräte haben kein JWT), geprüft wird hier.

import { createClient, type SupabaseClient } from "jsr:@supabase/supabase-js@2";
import {
  evaluate,
  type HomeType,
  kcal,
  type Mode,
  MODES,
  type Preload,
  type SessionItem,
  type SessionRecord,
  type Settings,
  today,
  withDefaults,
} from "../_shared/logic/logic.ts";
import {
  bodyOf,
  decodeEvents,
  encodeRun,
  EV,
  hasWork,
  itemsForMode,
  type LogSession,
  mergeEvents,
  mergeShared,
  resultsFromEvents,
  RUN_DISCARDED,
  RUN_ENDED,
  RUN_PHONE,
  splitLog,
  type WatchEvent,
} from "../_shared/logic/events.ts";
import { encodePreload } from "../_shared/logic/watchformat.ts";
import { dbSteps } from "../_shared/logic/plates.ts";

/** Mögliche Hantelgewichte (für ± in der Web-App und die Einstellungen). */
const DB_STEPS = () => ({ pair: dbSteps("pair"), single: dbSteps("single") });

type Client = "web" | "watch" | "shortcut";
interface Who {
  userId: string;
  kind: Client;
}

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-device-token, content-type, apikey, x-client-info",
  "Access-Control-Allow-Methods": "GET, POST, PUT, OPTIONS",
};

const db: SupabaseClient = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { persistSession: false } },
);

class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...CORS, "Content-Type": "application/json" } });

async function sha256(s: string): Promise<string> {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(h), (b) => b.toString(16).padStart(2, "0")).join("");
}

function newToken(): string {
  const b = crypto.getRandomValues(new Uint8Array(24));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** JSON mit sortierten Schlüsseln: jsonb in Postgres ändert die Reihenfolge. */
function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(",")}]`;
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    const keys = Object.keys(o).filter((k) => o[k] !== undefined).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${stable(o[k])}`).join(",")}}`;
  }
  return JSON.stringify(v) ?? "null";
}

/** Kalendertag in Berlin (YYYY-MM-DD). */
function berlinDay(d: Date = new Date()): string {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" }).format(d);
}

const check = <T>(r: { data: T; error: unknown }): T => {
  if (r.error) throw new HttpError(500, (r.error as { message?: string }).message ?? "Datenbankfehler");
  return r.data;
};

// ---------- Anmeldung ----------

/** Schon geprüfte Login-Tokens (5 Minuten, solange die Funktion warm ist) – spart den Weg zu Supabase Auth. */
const seen = new Map<string, { userId: string; until: number }>();

async function who(req: Request): Promise<Who> {
  const device = req.headers.get("x-device-token");
  if (device) {
    const row = check(
      await db.from("device_tokens").select("id, user_id, kind").eq("token_hash", await sha256(device)).maybeSingle(),
    );
    if (!row) throw new HttpError(401, "Geräte-Schlüssel unbekannt");
    await db.from("device_tokens").update({ last_seen: new Date().toISOString() }).eq("id", row.id);
    return { userId: row.user_id, kind: row.kind };
  }
  const jwt = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (jwt) {
    const hit = seen.get(jwt);
    if (hit && hit.until > Date.now()) return { userId: hit.userId, kind: "web" };
    const { data, error } = await db.auth.getUser(jwt);
    if (!error && data.user) {
      if (seen.size > 100) seen.clear();
      seen.set(jwt, { userId: data.user.id, until: Date.now() + 5 * 60_000 });
      return { userId: data.user.id, kind: "web" };
    }
  }
  throw new HttpError(401, "Nicht angemeldet");
}

function allow(w: Who, ...kinds: Client[]) {
  if (!kinds.includes(w.kind)) throw new HttpError(403, "Nicht erlaubt für dieses Gerät");
}

// ---------- Daten ----------

async function loadSettings(userId: string): Promise<Settings> {
  const row = check(await db.from("profiles").select("settings").eq("user_id", userId).maybeSingle());
  return withDefaults(row?.settings ?? {});
}

async function saveSettings(userId: string, settings: Settings) {
  check(await db.from("profiles").upsert({ user_id: userId, settings }));
}

async function loadHistory(userId: string): Promise<SessionRecord[]> {
  const since = berlinDay(new Date(Date.now() - 60 * 864e5));
  return check(
    await db.from("sessions").select("type, day, started_at, deleted").eq("user_id", userId).eq("deleted", false)
      .gte("day", since),
  ) as SessionRecord[];
}

/** Gespeicherte Vorab-Einheiten (die letzten paar, falls die Uhr eine ältere benutzt). */
interface Active {
  current: number;
  preloads: Record<string, Preload>;
  order?: number[]; // pids der Vorab-Einheiten, älteste zuerst (Objekt-Schlüssel haben keine feste Reihenfolge)
  want?: HomeType; // A/B getauscht, gilt bis eine Einheit abgeschlossen ist
  run?: SharedRun; // laufende (oder gerade beendete) Einheit, an der Uhr und Handy gemeinsam arbeiten
}

/** Eine Einheit, an der Uhr und Handy gleichzeitig mitmachen können.
 *  Die Ereignisse der Uhr liegen in active_session.events (wie bisher), die des Handys hier in `web`. */
interface SharedRun {
  pid: number;
  mode: Mode;
  started_at: number;
  starts: number[]; // START-Zeiten der Geräte, die zu dieser Einheit gehören
  web: WatchEvent[];
  last: number; // letzte Aktivität (Unix-Sekunden)
  seen?: number; // letzte Anfrage vom Handy
  end?: { at: number; saved: boolean; ups: string[]; discarded?: boolean };
}

interface Loaded {
  s: Active | null;
  events: WatchEvent[];
  rev: number | null; // null = noch keine Zeile
}

async function loadActive(userId: string): Promise<Loaded> {
  const row = check(
    await db.from("active_session").select("session, events, rev").eq("user_id", userId).maybeSingle(),
  );
  return {
    s: (row?.session as Active) ?? null,
    events: (row?.events as WatchEvent[]) ?? [],
    rev: row ? (row.rev as number) ?? 0 : null,
  };
}

/** Speichern nur, wenn seit dem Laden niemand anders geschrieben hat (Uhr und Handy gleichzeitig).
 *  false = Konflikt, der Aufrufer lädt neu und rechnet noch einmal. */
async function saveActive(userId: string, rev: number | null, s: Active, events: WatchEvent[]): Promise<boolean> {
  if (rev == null) {
    const r = await db.from("active_session").insert({ user_id: userId, session: s, events, rev: 1 });
    if ((r.error as { code?: string } | null)?.code === "23505") return false;
    check(r);
    return true;
  }
  const rows = check(
    await db.from("active_session")
      .update({ session: s, events, rev: rev + 1, updated_at: new Date().toISOString() })
      .eq("user_id", userId).eq("rev", rev).select("rev"),
  );
  return rows.length > 0;
}

const CONFLICT = Symbol("conflict");
/** Lesen–Rechnen–Schreiben wiederholen, bis kein anderes Gerät dazwischen geschrieben hat. */
async function retry<T>(fn: () => Promise<T | typeof CONFLICT>): Promise<T> {
  for (let i = 0; i < 6; i++) {
    const r = await fn();
    if (r !== CONFLICT) return r as T;
    await new Promise((ok) => setTimeout(ok, 50 + Math.random() * 150));
  }
  throw new HttpError(503, "Server beschäftigt, gleich noch einmal");
}

const nowSec = () => Math.floor(Date.now() / 1000);
const RUN_IDLE_SEC = 3 * 3600; // so lange ohne Eingabe gilt eine Einheit als liegengelassen

function runOpen(run: SharedRun | undefined, now = nowSec()): run is SharedRun {
  return !!run && !run.end && now - run.last < RUN_IDLE_SEC && now - run.started_at < RUN_MAX_SEC;
}
const runHas = (run: SharedRun | undefined, pid: number, start: number) =>
  !!run && run.pid === pid && run.starts.includes(start);

/** Ein Gerät startet (oder meldet) eine Einheit: mitmachen, wenn dieselbe Vorab-Einheit schon läuft,
 *  sonst neue gemeinsame Einheit. Verändert s.run. */
function joinRun(s: Active, pid: number, mode: Mode, start: number, now = nowSec()): SharedRun {
  if (runHas(s.run, pid, start)) return s.run!;
  if (runOpen(s.run, now) && s.run.pid === pid) {
    s.run.starts.push(start);
    return s.run;
  }
  s.run = { pid, mode, started_at: start, starts: [start], web: [], last: now };
  return s.run;
}

/** Offene Einheit der Uhr in den gespeicherten Ereignissen (nur die laufende bleibt liegen). */
function watchOpen(events: WatchEvent[]): LogSession | undefined {
  const last = splitLog(events).sessions.at(-1);
  return last && last.finishedAt == null ? last : undefined;
}

/** Gemeinsame Einheit abschließen: Ereignisse von Uhr und Handy mischen und wie gewohnt auswerten. */
async function endShared(
  userId: string,
  s: Active,
  run: SharedRun,
  watchEvents: WatchEvent[],
  fin: { at: number; rpe?: number; hr?: { avg: number; max: number } },
): Promise<string[] | "empty" | null> {
  const seg = mergeShared({ pid: run.pid, mode: run.mode, startedAt: run.started_at }, [watchEvents, run.web], fin);
  const r = await finishSession(userId, s, seg);
  run.end = { at: fin.at, saved: Array.isArray(r), ups: Array.isArray(r) ? r : [] };
  if (Array.isArray(r)) s.want = undefined;
  return r;
}

const KEEP_PRELOADS = 8;
const PID_MAX = 32767; // die Uhr trägt die pid im START-Ereignis (int16)
const RUN_MAX_SEC = 12 * 3600; // angefangene Einheit blockiert den Vorschlag höchstens 12 h

function newPid(used: Record<string, unknown>): number {
  for (;;) {
    const p = 1 + (crypto.getRandomValues(new Uint16Array(1))[0] % PID_MAX);
    if (!(String(p) in used)) return p;
  }
}

/** Vorschlag + Vorab-Einheit. Während einer laufenden Einheit bleibt deren Vorab-Einheit. */
async function buildToday(userId: string) {
  const [settings, history] = await Promise.all([loadSettings(userId), loadHistory(userId)]);
  const { t, s, pid, preload, running } = await retry(async () => {
    const { s, events, rev } = await loadActive(userId);
    const t = today(settings, history, berlinDay(), s?.want);
    const running = runOpen(s?.run) && !!s.preloads[String(s.run.pid)];
    if (running) return { t, s, pid: s!.run!.pid, preload: s!.preloads[String(s!.run!.pid)], running };
    const preload = t.preload;
    const same = !!s && stable(s.preloads[String(s.current)]) === stable(preload);
    const pid = same ? s!.current : newPid(s?.preloads ?? {});
    if (!same) {
      const preloads = { ...(s?.preloads ?? {}), [String(pid)]: preload };
      const order = [...(s?.order ?? Object.keys(s?.preloads ?? {}).map(Number)), pid];
      while (order.length > KEEP_PRELOADS) delete preloads[String(order.shift())];
      if (!await saveActive(userId, rev, { ...s, current: pid, preloads, order, want: s?.want }, events)) return CONFLICT;
    }
    return { t, s, pid, preload, running };
  });
  const bytes = encodePreload(preload, {
    pid,
    week: t.week,
    step: settings.step,
    weightKg: settings.body.weightKg,
  });
  return {
    type: preload.type,
    week: t.week,
    boulder: t.boulder,
    hint: preload.hint,
    durations: Object.fromEntries(MODES.map((m) => [m, preload.modes[m].estMin])),
    pid,
    preload,
    bytes,
    step: settings.step,
    db: DB_STEPS(),
    // läuft gerade eine Einheit (Uhr oder anderes Gerät)? Die Web-App kann mitmachen.
    running: running ? { pid, mode: s!.run!.mode, started_at: s!.run!.started_at } : null,
  };
}

// ---------- Endpunkte ----------

/** Eine von der Uhr abgeschlossene Einheit auswerten und speichern.
 *  null = Vorab-Einheit unbekannt, "empty" = kein Satz geschafft (wird verworfen). */
async function finishSession(
  userId: string,
  s: Active | null,
  seg: LogSession,
): Promise<string[] | "empty" | null> {
  const clientId = `w:${seg.pid}:${seg.startedAt}`;
  const prev = check(
    await db.from("sessions").select("ups").eq("user_id", userId).eq("client_id", clientId).maybeSingle(),
  );
  if (prev) return prev.ups as string[]; // schon gespeichert

  const preload = s?.preloads[String(seg.pid)];
  if (!preload) return null;
  const { results, cardioMin } = resultsFromEvents(preload, seg.mode, seg.events);
  if (!hasWork(results)) return "empty";
  const items = itemsForMode(preload, seg.mode).filter((i): i is SessionItem => !!i);

  const settings = await loadSettings(userId);
  const out = evaluate(items, results, settings);
  const finishedAt = seg.finishedAt!;
  const minutes = Math.max(0, Math.round((finishedAt - seg.startedAt) / 60));
  const startedAt = new Date(seg.startedAt * 1000);

  const row = {
    user_id: userId,
    type: preload.type,
    day: berlinDay(startedAt),
    started_at: startedAt.toISOString(),
    finished_at: new Date(finishedAt * 1000).toISOString(),
    mode: seg.mode,
    rpe: seg.rpe ?? null,
    items: results.map((r) => ({ ...r, ...out.updates.find((u) => u.key === r.key) })),
    hr: seg.hr ?? null,
    kcal: kcal(settings.body.weightKg, seg.rpe, minutes - cardioMin),
    minutes,
    ups: out.updates.filter((u) => u.text).map((u) => u.text!),
    client_id: clientId,
  };
  check(await db.from("sessions").insert(row));
  await saveSettings(userId, out.settings);
  return row.ups;
}

interface SyncBody {
  events?: number[]; // Ereignis-Bytes der Uhr (noch nicht bestätigt)
  have?: { pid: number; week: number }; // Vorab-Einheit, die die Uhr schon hat
  want?: HomeType | 0 | 1 | null; // A/B tauschen (Uhr schickt 0/1)
  rx?: number; // so viele Handy-Ereignisse der gemeinsamen Einheit hat die Uhr schon (fehlt bei alter Uhr-App)
}

const RX_MAX = 40; // Handy-Ereignisse je Antwort an die Uhr (Eingangspuffer der Uhr)

/** Uhr: Ereignisse abliefern, Einheiten abschließen, Bouldern eintragen, nächste Vorab-Einheit holen,
 *  Stand der gemeinsamen Einheit (Sätze vom Handy) abholen.
 *  Idempotent: dieselben Ereignisse noch einmal schicken ändert nichts. */
async function sync(w: Who, body: SyncBody) {
  const incoming = decodeEvents(Array.isArray(body.events) ? body.events : []);
  const ack = incoming.reduce((m, e) => Math.max(m, e.seq), 0);
  const fresh = new Set(incoming.map((e) => e.seq));

  for (const b of splitLog(incoming).boulders) {
    const day = berlinDay(new Date((b.t - b.daysBack * 86400) * 1000));
    const rpe = b.rpe >= 1 && b.rpe <= 5 ? b.rpe : undefined;
    await logBoulder(w, { day, minutes: b.minutes, rpe, client_id: `wb:${b.t}` });
  }

  const res = await retry(async () => {
    const { s, events: stored, rev } = await loadActive(w.userId);
    const log = splitLog(mergeEvents(stored, incoming));
    const now = nowSec();
    let ups: string[] | null = null;
    let want = s?.want;
    const notes: string[] = [];
    for (const seg of log.sessions) {
      let run = s && runHas(s.run, seg.pid, seg.startedAt) ? s.run : undefined;
      // Neu gestartet: mitmachen oder neue gemeinsame Einheit
      if (!run && s?.preloads[String(seg.pid)] && fresh.has(seg.events[0].seq)) {
        run = joinRun(s, seg.pid, seg.mode, seg.startedAt, now);
      }
      if (run && !run.end && seg.events.some((e) => fresh.has(e.seq))) run.last = now;
      if (seg.finishedAt == null) continue;
      const before = run?.end;
      let r: string[] | "empty" | null;
      if (run && !before) {
        r = await endShared(w.userId, s!, run, seg.events, { at: seg.finishedAt, rpe: seg.rpe, hr: seg.hr });
      } else if (before) r = before.saved ? before.ups : "empty"; // schon am anderen Gerät beendet
      else r = await finishSession(w.userId, s, seg);
      if (r === "empty") ups = [before?.discarded ? "Am Handy verworfen" : "Kein Satz geschafft, Einheit verworfen"];
      else if (r) {
        ups = r;
        want = undefined;
      } else notes.push("Eine Einheit war dem Server unbekannt");
    }

    // Laufende Einheit der Uhr merken (nur ihre Ereignisse bleiben auf dem Server liegen)
    const last = log.sessions.at(-1);
    const wseg = last && last.finishedAt == null && s?.preloads[String(last.pid)] ? last : undefined;
    if (body.want === "A" || body.want === 0) want = "A";
    if (body.want === "B" || body.want === 1) want = "B";
    if (s && !await saveActive(w.userId, rev, { ...s, want }, wseg?.events ?? [])) return CONFLICT;
    return { s, wseg, ups, notes };
  });

  // Gemeinsame Einheit für die Uhr: die eigene (auch wenn am Handy beendet) oder eine offene zum Mitmachen
  let run: number[] | undefined;
  const sr = res.s?.run;
  if (typeof body.rx === "number" && sr) {
    const mine = res.wseg ? runHas(sr, res.wseg.pid, res.wseg.startedAt) : runOpen(sr);
    if (mine) {
      const flags = (sr.end ? RUN_ENDED | (sr.end.discarded ? RUN_DISCARDED : 0) : 0) |
        (nowSec() - (sr.seen ?? 0) < 90 ? RUN_PHONE : 0);
      const remote = bodyOf(sr.web);
      const from = Math.max(0, Math.min(body.rx, remote.length));
      run = encodeRun({ pid: sr.pid, mode: sr.mode, startedAt: sr.started_at, flags }, remote, from, RX_MAX);
    }
  }

  const t = await buildToday(w.userId);
  const same = body.have?.pid === t.pid && body.have?.week === t.week.done;
  return {
    ack,
    pid: t.pid,
    type: t.type,
    plan: same ? undefined : Array.from(t.bytes),
    ups: res.ups == null ? undefined : res.ups.length ? res.ups.join("\n") : "Keine Änderungen",
    note: res.notes.length ? res.notes.join("\n") : undefined,
    run,
  };
}

const okEvent = (e: WatchEvent) =>
  !!e && [e.seq, e.type, e.item, e.set, e.val, e.t].every((v) => Number.isInteger(v));

/** Web-App: abgeschlossene Einheit (Ereignisse im selben Format wie von der Uhr) auswerten und speichern.
 *  Alter Weg (Warteschlange älterer App-Versionen); neu ist `POST run`. */
async function webFinish(w: Who, body: { events?: WatchEvent[] }) {
  const events = Array.isArray(body.events) ? body.events.filter(okEvent) : [];
  const seg = splitLog(events).sessions.find((x) => x.finishedAt != null);
  if (!seg) throw new HttpError(400, "Einheit ist nicht abgeschlossen");
  return await retry(async () => {
    const { s, events: stored, rev } = await loadActive(w.userId);
    const r = await finishSession(w.userId, s, seg);
    if (r === null) throw new HttpError(409, "Diese Einheit kennt der Server nicht mehr");
    if (r !== "empty" && s?.want && !await saveActive(w.userId, rev, { ...s, want: undefined }, stored)) return CONFLICT;
    return { saved: r !== "empty", ups: r === "empty" ? [] : r };
  });
}

interface RunBody {
  pid?: number;
  mode?: string;
  started_at?: number;
  events?: WatchEvent[]; // neue Ereignisse des Handys (eigene seq)
  have?: number; // so viele Uhr-Ereignisse hat das Handy schon
  discard?: boolean;
}

/** Web-App während des Trainings: eigene Ereignisse abliefern, die der Uhr abholen.
 *  FINISH in den Ereignissen schließt die gemeinsame Einheit ab, discard verwirft sie. */
async function webRun(w: Who, body: RunBody) {
  const pid = Number(body.pid), start = Number(body.started_at);
  const mode = (MODES as readonly string[]).includes(body.mode ?? "") ? body.mode as Mode : null;
  if (!Number.isInteger(pid) || !Number.isInteger(start) || !mode) throw new HttpError(400, "Einheit fehlt");
  const evs = Array.isArray(body.events) ? body.events.filter(okEvent) : [];
  const fin = evs.find((e) => e.type === EV.FINISH);
  const rpe = fin && fin.val >= 1 && fin.val <= 5 ? fin.val : undefined;
  const ack = evs.reduce((m, e) => Math.max(m, e.seq), 0);

  return await retry(async () => {
    const { s, events: stored, rev } = await loadActive(w.userId);
    if (!s?.preloads[String(pid)]) throw new HttpError(409, "Diese Einheit kennt der Server nicht mehr");
    const now = nowSec();
    let run = runHas(s.run, pid, start) ? s.run : undefined;
    if (!run && fin && runOpen(s.run) && s.run.pid !== pid) {
      // Nachzügler (offline beendet), während schon eine andere Einheit läuft: allein auswerten
      const r = await finishSession(w.userId, s, mergeShared({ pid, mode, startedAt: start }, [evs], { at: fin.t, rpe }));
      if (r === null) throw new HttpError(409, "Diese Einheit kennt der Server nicht mehr");
      const end = { at: fin.t, saved: Array.isArray(r), ups: Array.isArray(r) ? r : [] };
      return { ack, run: { pid, mode, started_at: start, end }, remote: [], total: 0, watch: false };
    }
    run ??= joinRun(s, pid, mode, start, now);
    const wseg = watchOpen(stored);
    const wEvents = wseg && runHas(run, wseg.pid, wseg.startedAt) ? wseg.events : [];
    run.seen = now;
    if (!run.end) {
      run.web = mergeEvents(run.web, bodyOf(evs));
      run.last = now;
      if (body.discard) run.end = { at: now, saved: false, ups: [], discarded: true };
      else if (fin) await endShared(w.userId, s, run, wEvents, { at: fin.t, rpe, hr: wseg?.hr });
    }
    if (!await saveActive(w.userId, rev, s, stored)) return CONFLICT;
    const remote = bodyOf(wEvents);
    const have = Math.max(0, Math.min(Number(body.have) || 0, remote.length));
    return {
      ack,
      run: { pid: run.pid, mode: run.mode, started_at: run.started_at, end: run.end ?? null },
      remote: remote.slice(have),
      total: remote.length,
      watch: wEvents.length > 0, // macht die Uhr mit?
    };
  });
}

/** Web-App: A/B tauschen (gilt bis eine Einheit abgeschlossen ist). */
async function setWant(w: Who, body: { type?: string }) {
  if (body.type !== "A" && body.type !== "B") throw new HttpError(400, "Typ fehlt");
  await buildToday(w.userId); // legt active_session an, falls es sie noch nicht gibt
  await retry(async () => {
    const { s, events, rev } = await loadActive(w.userId);
    return await saveActive(w.userId, rev, { ...s!, want: body.type as HomeType }, events) ? true : CONFLICT;
  });
  return await todayJson(w.userId);
}

async function todayJson(userId: string) {
  const { bytes, ...t } = await buildToday(userId);
  return { ...t, watch: btoa(String.fromCharCode(...bytes)) };
}

async function logBoulder(w: Who, body: { day: string; minutes?: number; rpe?: number; client_id?: string }) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(body.day ?? "")) throw new HttpError(400, "Datum fehlt");
  const row = {
    user_id: w.userId,
    type: "BO",
    day: body.day,
    minutes: body.minutes ?? null,
    rpe: body.rpe ?? null,
    client_id: body.client_id ?? null,
  };
  const r = await db.from("sessions").upsert(row, { onConflict: "user_id,client_id", ignoreDuplicates: true });
  check(r);
  return { ok: true };
}

async function healthPending(w: Who) {
  const rows = check(
    await db.from("sessions").select("id, type, mode, started_at, finished_at, kcal").eq("user_id", w.userId)
      .eq("deleted", false).is("health_synced_at", null).in("type", ["A", "B"]).not("finished_at", "is", null)
      .order("started_at"),
  );
  // Direkt eine Liste: im Kurzbefehl reicht dann „Mit jedem wiederholen“ ohne Wörterbuch-Schritt.
  return rows.map((r) => ({
    id: r.id,
    name: `Krafttraining ${r.type}`,
    start: r.started_at,
    end: r.finished_at,
    minutes: Math.max(1, Math.round((Date.parse(r.finished_at) - Date.parse(r.started_at)) / 60000)),
    kcal: r.kcal ?? 0,
  }));
}

/** Kurzbefehl meldet eingetragene Einheiten: `{ id }` (eine, einfacher im Kurzbefehl) oder `{ ids: [...] }`. */
async function healthDone(w: Who, body: { id?: string; ids?: string[] }) {
  const ids = Array.isArray(body.ids) ? body.ids : typeof body.id === "string" && body.id ? [body.id] : null;
  if (!ids) throw new HttpError(400, "id fehlt");
  check(
    await db.from("sessions").update({ health_synced_at: new Date().toISOString() }).eq("user_id", w.userId)
      .in("id", ids),
  );
  return { ok: true };
}

async function history(w: Who, url: URL) {
  const limit = Math.min(200, Number(url.searchParams.get("limit") ?? 50));
  const day = /^\d{4}-\d{2}-\d{2}$/;
  const from = url.searchParams.get("from") ?? "";
  const to = url.searchParams.get("to") ?? "";
  let q = db.from("sessions").select("id, type, day, started_at, finished_at, mode, rpe, minutes, kcal, hr, items, ups")
    .eq("user_id", w.userId).eq("deleted", false);
  if (day.test(from)) q = q.gte("day", from); // Kalender: nur der gezeigte Zeitraum
  if (day.test(to)) q = q.lte("day", to);
  const rows = check(
    await q.order("day", { ascending: false }).order("started_at", { ascending: false }).limit(limit),
  );
  return { sessions: rows };
}

async function deleteSession(w: Who, body: { id: string }) {
  check(await db.from("sessions").update({ deleted: true }).eq("user_id", w.userId).eq("id", body.id));
  return { ok: true };
}

/** Nur diese Einstellungen darf die Web-App direkt ändern. */
async function putProfile(w: Who, body: Partial<Settings>) {
  const s = await loadSettings(w.userId);
  const num = (v: unknown, lo: number, hi: number) => typeof v === "number" && v >= lo && v <= hi;
  if (num(body.weekGoal, 1, 7)) s.weekGoal = body.weekGoal!;
  if ([1, 1.25, 2, 2.5].includes(body.step as number)) s.step = body.step!;
  if (num(body.rest, 60, 150)) s.rest = body.rest!;
  if (body.body && typeof body.body === "object") s.body = { ...s.body, ...body.body };
  if (body.loads && typeof body.loads === "object") s.loads = { ...s.loads, ...body.loads };
  if (body.levels && typeof body.levels === "object") s.levels = { ...s.levels, ...body.levels };
  await saveSettings(w.userId, s);
  return { settings: s };
}

async function createToken(w: Who, body: { kind: "watch" | "shortcut"; name?: string }) {
  if (!["watch", "shortcut"].includes(body.kind)) throw new HttpError(400, "kind fehlt");
  const token = newToken();
  check(
    await db.from("device_tokens").insert({
      user_id: w.userId,
      kind: body.kind,
      name: body.name ?? (body.kind === "watch" ? "Pebble" : "Kurzbefehl"),
      token_hash: await sha256(token),
    }),
  );
  return { token }; // nur dieses eine Mal sichtbar
}

async function listTokens(w: Who) {
  const rows = check(
    await db.from("device_tokens").select("id, kind, name, created_at, last_seen").eq("user_id", w.userId)
      .order("created_at"),
  );
  return { tokens: rows };
}

async function deleteToken(w: Who, body: { id: string }) {
  check(await db.from("device_tokens").delete().eq("user_id", w.userId).eq("id", body.id));
  return { ok: true };
}

// ---------- Router ----------

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  try {
    const url = new URL(req.url);
    const path = url.pathname.replace(/^.*\/api\/?/, "").replace(/\/$/, "");
    const route = `${req.method} ${path}`;
    const w = await who(req);
    const body = req.method === "GET" ? {} : await req.json().catch(() => ({}));

    switch (route) {
      case "GET today": allow(w, "watch", "web"); return json(await todayJson(w.userId));
      case "POST sync": allow(w, "watch"); return json(await sync(w, body));
      case "POST finish": allow(w, "web"); return json(await webFinish(w, body));
      case "POST run": allow(w, "web"); return json(await webRun(w, body));
      case "POST want": allow(w, "web"); return json(await setWant(w, body));
      case "POST log": allow(w, "watch", "web"); return json(await logBoulder(w, body));
      case "GET health/pending": allow(w, "shortcut"); return json(await healthPending(w));
      case "POST health/done": allow(w, "shortcut"); return json(await healthDone(w, body));
      case "GET history": allow(w, "web"); return json(await history(w, url));
      case "POST session/delete": allow(w, "web"); return json(await deleteSession(w, body));
      case "GET profile": allow(w, "web"); return json({ settings: await loadSettings(w.userId), db: DB_STEPS() });
      case "PUT profile": allow(w, "web"); return json(await putProfile(w, body));
      case "GET tokens": allow(w, "web"); return json(await listTokens(w));
      case "POST token": allow(w, "web"); return json(await createToken(w, body));
      case "POST token/delete": allow(w, "web"); return json(await deleteToken(w, body));
      default: return json({ error: "Unbekannter Endpunkt" }, 404);
    }
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500;
    if (status === 500) console.error(e);
    return json({ error: e instanceof Error ? e.message : String(e) }, status);
  }
});
