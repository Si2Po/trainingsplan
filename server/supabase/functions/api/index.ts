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
  decodeEvents,
  hasWork,
  itemsForMode,
  type LogSession,
  mergeEvents,
  resultsFromEvents,
  splitLog,
  type WatchEvent,
} from "../_shared/logic/events.ts";
import { encodePreload } from "../_shared/logic/watchformat.ts";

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
  started?: { pid: number; mode: Mode; started_at: number };
  want?: HomeType; // A/B getauscht, gilt bis eine Einheit abgeschlossen ist
}

async function loadActive(userId: string): Promise<{ s: Active | null; events: WatchEvent[] }> {
  const row = check(await db.from("active_session").select("session, events").eq("user_id", userId).maybeSingle());
  return { s: (row?.session as Active) ?? null, events: (row?.events as WatchEvent[]) ?? [] };
}

async function saveActive(userId: string, s: Active, events: WatchEvent[]) {
  check(await db.from("active_session").upsert({ user_id: userId, session: s, events }));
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
  const [settings, history, { s, events }] = await Promise.all([
    loadSettings(userId),
    loadHistory(userId),
    loadActive(userId),
  ]);
  const t = today(settings, history, berlinDay(), s?.want);

  let pid: number;
  let preload: Preload;
  const running = !!s?.started && Date.now() / 1000 - s.started.started_at < RUN_MAX_SEC &&
    !!s.preloads[String(s.started.pid)];
  if (running) {
    pid = s!.started!.pid;
    preload = s!.preloads[String(pid)];
  } else {
    preload = t.preload;
    const same = !!s && stable(s.preloads[String(s.current)]) === stable(preload);
    pid = same ? s!.current : newPid(s?.preloads ?? {});
    if (!same) {
      const preloads = { ...(s?.preloads ?? {}), [String(pid)]: preload };
      const order = [...(s?.order ?? Object.keys(s?.preloads ?? {}).map(Number)), pid];
      while (order.length > KEEP_PRELOADS) delete preloads[String(order.shift())];
      await saveActive(userId, { current: pid, preloads, order, want: s?.want }, events);
    }
  }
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
    // läuft gerade eine Einheit auf der Uhr? (für die Web-App)
    running: running ? { mode: s!.started!.mode, started_at: s!.started!.started_at } : null,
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
}

/** Uhr: Ereignisse abliefern, Einheiten abschließen, Bouldern eintragen, nächste Vorab-Einheit holen.
 *  Idempotent: dieselben Ereignisse noch einmal schicken ändert nichts. */
async function sync(w: Who, body: SyncBody) {
  const incoming = decodeEvents(Array.isArray(body.events) ? body.events : []);
  const ack = incoming.reduce((m, e) => Math.max(m, e.seq), 0);
  const { s, events: stored } = await loadActive(w.userId);
  const log = splitLog(mergeEvents(stored, incoming));

  for (const b of log.boulders) {
    const day = berlinDay(new Date((b.t - b.daysBack * 86400) * 1000));
    const rpe = b.rpe >= 1 && b.rpe <= 5 ? b.rpe : undefined;
    await logBoulder(w, { day, minutes: b.minutes, rpe, client_id: `wb:${b.t}` });
  }

  let ups: string[] | null = null;
  let want = s?.want;
  const notes: string[] = [];
  for (const seg of log.sessions) {
    if (seg.finishedAt == null) continue;
    const r = await finishSession(w.userId, s, seg);
    if (r === "empty") ups = ["Kein Satz geschafft, Einheit verworfen"];
    else if (r) {
      ups = r;
      want = undefined;
    } else notes.push("Eine Einheit war dem Server unbekannt");
  }

  // Laufende Einheit merken (nur ihre Ereignisse bleiben auf dem Server liegen)
  const last = log.sessions.at(-1);
  const run = last && last.finishedAt == null && s?.preloads[String(last.pid)] ? last : undefined;
  if (body.want === "A" || body.want === 0) want = "A";
  if (body.want === "B" || body.want === 1) want = "B";
  if (s) {
    const started = run ? { pid: run.pid, mode: run.mode, started_at: run.startedAt } : undefined;
    await saveActive(w.userId, { ...s, started, want }, run?.events ?? []);
  }

  const t = await buildToday(w.userId);
  const same = body.have?.pid === t.pid && body.have?.week === t.week.done;
  return {
    ack,
    pid: t.pid,
    type: t.type,
    plan: same ? undefined : Array.from(t.bytes),
    ups: ups == null ? undefined : ups.length ? ups.join("\n") : "Keine Änderungen",
    note: notes.length ? notes.join("\n") : undefined,
  };
}

/** Web-App: abgeschlossene Einheit (Ereignisse im selben Format wie von der Uhr) auswerten und speichern. */
async function webFinish(w: Who, body: { events?: WatchEvent[] }) {
  const ok = (e: WatchEvent) =>
    e && [e.seq, e.type, e.item, e.set, e.val, e.t].every((v) => Number.isInteger(v));
  const events = Array.isArray(body.events) ? body.events.filter(ok) : [];
  const seg = splitLog(events).sessions.find((x) => x.finishedAt != null);
  if (!seg) throw new HttpError(400, "Einheit ist nicht abgeschlossen");
  const { s, events: stored } = await loadActive(w.userId);
  const r = await finishSession(w.userId, s, seg);
  if (r === null) throw new HttpError(409, "Diese Einheit kennt der Server nicht mehr");
  if (r !== "empty" && s?.want) await saveActive(w.userId, { ...s, want: undefined }, stored);
  return { saved: r !== "empty", ups: r === "empty" ? [] : r };
}

/** Web-App: A/B tauschen (gilt bis eine Einheit abgeschlossen ist). */
async function setWant(w: Who, body: { type?: string }) {
  if (body.type !== "A" && body.type !== "B") throw new HttpError(400, "Typ fehlt");
  await buildToday(w.userId); // legt active_session an, falls es sie noch nicht gibt
  const { s, events } = await loadActive(w.userId);
  await saveActive(w.userId, { ...s!, want: body.type }, events);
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
  return {
    workouts: rows.map((r) => ({
      id: r.id,
      name: `Krafttraining ${r.type}`,
      start: r.started_at,
      end: r.finished_at,
      minutes: Math.round((Date.parse(r.finished_at) - Date.parse(r.started_at)) / 60000),
      kcal: r.kcal ?? 0,
    })),
  };
}

async function healthDone(w: Who, body: { ids: string[] }) {
  if (!Array.isArray(body.ids)) throw new HttpError(400, "ids fehlt");
  check(
    await db.from("sessions").update({ health_synced_at: new Date().toISOString() }).eq("user_id", w.userId)
      .in("id", body.ids),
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
      case "POST want": allow(w, "web"); return json(await setWant(w, body));
      case "POST log": allow(w, "watch", "web"); return json(await logBoulder(w, body));
      case "GET health/pending": allow(w, "shortcut"); return json(await healthPending(w));
      case "POST health/done": allow(w, "shortcut"); return json(await healthDone(w, body));
      case "GET history": allow(w, "web"); return json(await history(w, url));
      case "POST session/delete": allow(w, "web"); return json(await deleteSession(w, body));
      case "GET profile": allow(w, "web"); return json({ settings: await loadSettings(w.userId) });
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
