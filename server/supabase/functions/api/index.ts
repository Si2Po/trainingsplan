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
import { itemsForMode, mergeEvents, resultsFromEvents, type WatchEvent } from "../_shared/logic/events.ts";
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
    const { data, error } = await db.auth.getUser(jwt);
    if (!error && data.user) return { userId: data.user.id, kind: "web" };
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
  started?: { pid: number; mode: Mode; started_at: number };
}

async function loadActive(userId: string): Promise<{ s: Active | null; events: WatchEvent[] }> {
  const row = check(await db.from("active_session").select("session, events").eq("user_id", userId).maybeSingle());
  return { s: (row?.session as Active) ?? null, events: (row?.events as WatchEvent[]) ?? [] };
}

async function saveActive(userId: string, s: Active, events: WatchEvent[]) {
  check(await db.from("active_session").upsert({ user_id: userId, session: s, events }));
}

const KEEP_PRELOADS = 4;

/** Vorschlag + Vorab-Einheit. Während einer laufenden Einheit bleibt deren Vorab-Einheit. */
async function buildToday(userId: string) {
  const settings = await loadSettings(userId);
  const history = await loadHistory(userId);
  const t = today(settings, history, berlinDay());
  const { s, events } = await loadActive(userId);

  let pid: number;
  let preload: Preload;
  // Eine gestartete Einheit gilt höchstens 12 h (abgebrochene Einheiten blockieren sonst den Vorschlag)
  const running = s?.started && Date.now() / 1000 - s.started.started_at < 12 * 3600;
  if (running && s!.started && s!.preloads[String(s!.started.pid)]) {
    pid = s!.started.pid;
    preload = s!.preloads[String(pid)];
  } else {
    preload = t.preload;
    const same = !!s && stable(s.preloads[String(s.current)]) === stable(preload);
    pid = same ? s!.current : crypto.getRandomValues(new Uint32Array(1))[0];
    if (!same) {
      const preloads = { ...(s?.preloads ?? {}), [String(pid)]: preload };
      const keys = Object.keys(preloads);
      for (const k of keys.slice(0, Math.max(0, keys.length - KEEP_PRELOADS))) delete preloads[k];
      await saveActive(userId, { current: pid, preloads, started: running ? s?.started : undefined }, events);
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
    watch: btoa(String.fromCharCode(...bytes)),
  };
}

// ---------- Endpunkte ----------

async function start(w: Who, body: { pid: number; mode: Mode; started_at: number }) {
  const { s, events } = await loadActive(w.userId);
  if (!s?.preloads[String(body.pid)]) throw new HttpError(409, "Unbekannte Einheit, bitte Sync");
  if (!MODES.includes(body.mode)) throw new HttpError(400, "Stufe fehlt");
  await saveActive(w.userId, { ...s, started: { pid: body.pid, mode: body.mode, started_at: body.started_at } }, events);
  return { ok: true };
}

async function addEvents(w: Who, body: { events: WatchEvent[] }) {
  const { s, events } = await loadActive(w.userId);
  if (!s) throw new HttpError(409, "Keine laufende Einheit");
  const merged = mergeEvents(events, body.events ?? []);
  await saveActive(w.userId, s, merged);
  return { ok: true, count: merged.length };
}

interface FinishBody {
  pid: number;
  mode: Mode;
  started_at: number;
  finished_at: number;
  rpe?: number;
  hr?: { avg: number; max: number } | null;
  events?: WatchEvent[];
}

async function finish(w: Who, body: FinishBody) {
  const clientId = `w:${body.pid}:${body.started_at}`;
  const prev = check(
    await db.from("sessions").select("ups").eq("user_id", w.userId).eq("client_id", clientId).maybeSingle(),
  );
  if (prev) return { ups: prev.ups, today: await buildToday(w.userId) }; // schon gespeichert

  const { s, events } = await loadActive(w.userId);
  const preload = s?.preloads[String(body.pid)];
  if (!preload) throw new HttpError(409, "Unbekannte Einheit");
  const all = mergeEvents(events, body.events ?? []);
  const { results, cardioMin } = resultsFromEvents(preload, body.mode, all);
  const items = itemsForMode(preload, body.mode).filter((i): i is SessionItem => !!i);

  const settings = await loadSettings(w.userId);
  const out = evaluate(items, results, settings);
  const minutes = Math.max(0, Math.round((body.finished_at - body.started_at) / 60));
  const startedAt = new Date(body.started_at * 1000);

  const row = {
    user_id: w.userId,
    type: preload.type,
    day: berlinDay(startedAt),
    started_at: startedAt.toISOString(),
    finished_at: new Date(body.finished_at * 1000).toISOString(),
    mode: body.mode,
    rpe: body.rpe ?? null,
    items: results.map((r) => ({ ...r, ...out.updates.find((u) => u.key === r.key) })),
    hr: body.hr ?? null,
    kcal: kcal(settings.body.weightKg, body.rpe, minutes - cardioMin),
    minutes,
    ups: out.updates.filter((u) => u.text).map((u) => u.text),
    client_id: clientId,
  };
  check(await db.from("sessions").insert(row));
  await saveSettings(w.userId, out.settings);
  // Einheit abgeschlossen: Ereignisse leeren, Vorab-Einheiten bleiben bis zum nächsten today()
  await saveActive(w.userId, { current: s!.current, preloads: s!.preloads }, []);
  return { ups: row.ups, today: await buildToday(w.userId) };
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
  const rows = check(
    await db.from("sessions").select("id, type, day, started_at, finished_at, mode, rpe, minutes, kcal, hr, items, ups")
      .eq("user_id", w.userId).eq("deleted", false).order("day", { ascending: false })
      .order("started_at", { ascending: false }).limit(limit),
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
      case "GET today": allow(w, "watch", "web"); return json(await buildToday(w.userId));
      case "POST start": allow(w, "watch"); return json(await start(w, body));
      case "POST events": allow(w, "watch"); return json(await addEvents(w, body));
      case "POST finish": allow(w, "watch"); return json(await finish(w, body));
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
