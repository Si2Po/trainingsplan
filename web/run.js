// Laufende Einheit in der Web-App. Gleiches Ereignis-Format wie die Uhr (watch/src/c/data.h),
// der Server wertet beides mit derselben Logik aus (splitLog, resultsFromEvents, evaluate).
// Liegt im localStorage: Neu laden oder kurz offline schadet nicht.
import { BANDS } from "./data.js";
import { api, dropCache } from "./lib.js";

export const EV = { START: 1, SET: 2, SKIP: 3, RIR: 4, LOAD: 5, ALT: 6, HR: 7, FINISH: 8 };
export const MODES = ["kurz", "normal", "lang"];
const KEY = "trainingsplan.run";
const QUEUE = "trainingsplan.queue";

const now = () => Math.floor(Date.now() / 1000);
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };

export function getRun() {
  const r = read(KEY, null);
  if (!r) return null;
  // Einheit einer älteren App-Version: Felder für den Abgleich ergänzen
  r.id ??= "alt";
  r.started ??= r.events[0]?.t ?? now();
  r.sent ??= 0;
  r.remote ??= [];
  r.prep ??= false;
  return r;
}
const saveRun = (r) => localStorage.setItem(KEY, JSON.stringify(r));
export const dropRun = () => localStorage.removeItem(KEY);

export function encodeLoad(l) {
  if (l == null) return -32768;
  if (typeof l === "number") return Math.round(l * 100);
  return -(BANDS.indexOf(l) + 1);
}
export function decodeLoad(v) {
  if (v === -32768) return null;
  return v < 0 ? BANDS[-v - 1] : v / 100;
}

/** Neue Einheit aus der Vorab-Einheit von `GET today`. prep = erst vorbereiten (Gewichte, Tauschen), noch nicht losgelegt. */
export function startRun(today, mode, prep = false) {
  const r = {
    pid: today.pid, type: today.type, mode, step: today.step ?? 2, db: today.db ?? null,
    preload: today.preload, seq: 1, events: [], started: now(), id: Math.random().toString(36).slice(2),
    sent: 0, remote: [], watch: false, // gemeinsame Einheit: bestätigt bis seq, Ereignisse der Uhr, Uhr dabei?
    prep,
  };
  r.events.push({ seq: r.seq++, type: EV.START, item: MODES.indexOf(mode), set: today.type === "A" ? 0 : 1, val: today.pid, t: r.started });
  saveRun(r);
  return r;
}

/** Bei einer Einheit mitmachen, die auf einem anderen Gerät (Uhr) läuft. */
export function joinRun(today) {
  const { pid, mode, started_at } = today.running;
  const r = startRun({ ...today, pid }, mode);
  r.started = r.events[0].t = started_at;
  saveRun(r);
  return r;
}

/** Aus der Vorbereitung loslegen: Startzeit = jetzt (auch für Änderungen aus der Vorbereitung). */
export function beginRun(r) {
  const t = now();
  r.prep = false;
  r.started = t;
  for (const e of r.events) e.t = t;
  saveRun(r);
}

export function addEvent(r, type, item = 0, set = 0, val = 0) {
  r.events.push({ seq: r.seq++, type, item, set, val, t: now() });
  saveRun(r);
}

/** Ablauf der gewählten Stufe und Sätze je Item. */
export function plan(r) {
  const seq = r.preload.modes[r.mode].seq;
  const n = r.preload.items.map(() => 0);
  for (const st of seq) n[st.item] = Math.max(n[st.item], st.set + 1);
  return { seq, n };
}

/** Eigene und fremde (Uhr) Ereignisse nach Zeit – wer später drückt, gewinnt. */
export const allEvents = (r) =>
  [...(r.remote ?? []), ...r.events].sort((a, b) => a.t - b.t);

/** Stand aus den Ereignissen: Werte je Satz (undefined offen, null ausgelassen), Last, Alternative, Wdh übrig. */
export function state(r) {
  const items = r.preload.items;
  const val = items.map((it) => it.sets.map(() => undefined));
  const load = items.map(() => undefined);
  const alt = items.map(() => -1);
  const rir = items.map(() => null);
  for (const e of allEvents(r)) {
    if (!items[e.item]) continue;
    if (e.type === EV.SET) val[e.item][e.set] = e.val;
    else if (e.type === EV.SKIP) val[e.item][e.set] = null;
    else if (e.type === EV.LOAD) load[e.item] = e.val;
    else if (e.type === EV.ALT) { alt[e.item] = e.val; load[e.item] = undefined; }
    else if (e.type === EV.RIR) rir[e.item] = e.val;
  }
  return { val, load, alt, rir };
}

// ---------- Abgleich mit dem Server (Uhr macht mit) ----------

const runBody = (r, extra = {}) => ({
  pid: r.pid, mode: r.mode, started_at: r.started,
  events: r.events.filter((e) => e.seq > (r.sent ?? 0)), have: r.remote?.length ?? 0, ...extra,
});

/** Eigene neue Ereignisse schicken, die der Uhr holen. Ergebnis: { changed, mode, end } oder Fehler (offline). */
export async function pushRun(r, extra) {
  const res = await api("run", { method: "POST", body: runBody(r, extra) });
  const out = { changed: false, mode: false, end: res.run.end };
  r.sent = Math.max(r.sent ?? 0, res.ack);
  r.remote ??= [];
  if (res.remote.length && res.total - res.remote.length === r.remote.length) {
    r.remote.push(...res.remote);
    out.changed = true;
  }
  if (res.run.started_at !== r.started) r.started = res.run.started_at;
  if (res.run.mode !== r.mode) { r.mode = res.run.mode; out.mode = out.changed = true; }
  if (res.watch !== r.watch) { r.watch = res.watch; out.changed = true; }
  if (getRun()?.id === r.id) saveRun(r); // nicht wieder anlegen, wenn inzwischen beendet/verworfen
  return out;
}

const QUEUED = (body) => {
  const q = read(QUEUE, []);
  q.push({ run: body });
  localStorage.setItem(QUEUE, JSON.stringify(q));
};

/** Ergebnis einer (irgendwo) beendeten Einheit für die Anzeige. */
const result = (end) => end.discarded ? { saved: false, ups: [], discarded: true } : { saved: end.saved, ups: end.ups };

/** Beenden: FINISH anhängen, an den Server schicken. Ohne Verbindung in die Warteschlange. */
export async function finishRun(r, rpe) {
  addEvent(r, EV.FINISH, 0, 0, rpe);
  dropRun();
  try {
    const { end } = await pushRun(r);
    dropCache(); // Woche, Kalender und Plan haben sich geändert
    return end ? result(end) : { saved: false, ups: [] };
  } catch (e) {
    if (/kennt der Server nicht/.test(e.message)) throw e;
    QUEUED({ ...runBody(r), events: r.events, have: 0 });
    return { queued: true };
  }
}

/** Woanders (Uhr) beendet: hier aufräumen. */
export function endedElsewhere(end) {
  dropRun();
  dropCache();
  return result(end);
}

/** Verwerfen: auch auf dem Server (die Uhr hört dann ebenfalls auf). */
export async function discardRun(r) {
  dropRun();
  try { await pushRun(r, { discard: true }); } catch { /* offline: nur hier verwerfen */ }
}

/** Liegengebliebene Einheiten nachreichen (beim Start der App). */
export async function flushQueue() {
  const q = read(QUEUE, []);
  const rest = [];
  for (const x of q) {
    try {
      if (Array.isArray(x)) await api("finish", { method: "POST", body: { events: x } }); // ältere App-Version
      else await api("run", { method: "POST", body: x.run });
    } catch (e) { if (!/kennt der Server nicht|nicht abgeschlossen|fehlt/.test(e.message)) rest.push(x); }
  }
  localStorage.setItem(QUEUE, JSON.stringify(rest));
  if (rest.length < q.length) dropCache();
  return { sent: q.length - rest.length, left: rest.length };
}
export const queued = () => read(QUEUE, []).length;
