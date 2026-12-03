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

export const getRun = () => read(KEY, null);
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

/** Neue Einheit aus der Vorab-Einheit von `GET today`. */
export function startRun(today, mode) {
  const r = {
    pid: today.pid, type: today.type, mode, step: today.step ?? 2,
    preload: today.preload, seq: 1, events: [],
  };
  r.events.push({ seq: r.seq++, type: EV.START, item: MODES.indexOf(mode), set: today.type === "A" ? 0 : 1, val: today.pid, t: now() });
  saveRun(r);
  return r;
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

/** Stand aus den Ereignissen: Werte je Satz (undefined offen, null ausgelassen), Last, Alternative, Wdh übrig. */
export function state(r) {
  const items = r.preload.items;
  const val = items.map((it) => it.sets.map(() => undefined));
  const load = items.map(() => undefined);
  const alt = items.map(() => -1);
  const rir = items.map(() => null);
  for (const e of r.events) {
    if (!items[e.item]) continue;
    if (e.type === EV.SET) val[e.item][e.set] = e.val;
    else if (e.type === EV.SKIP) val[e.item][e.set] = null;
    else if (e.type === EV.LOAD) load[e.item] = e.val;
    else if (e.type === EV.ALT) { alt[e.item] = e.val; load[e.item] = undefined; }
    else if (e.type === EV.RIR) rir[e.item] = e.val;
  }
  return { val, load, alt, rir };
}

/** Beenden: FINISH anhängen, an den Server schicken. Ohne Verbindung in die Warteschlange. */
export async function finishRun(r, rpe) {
  addEvent(r, EV.FINISH, 0, 0, rpe);
  dropRun();
  try {
    const res = await api("finish", { method: "POST", body: { events: r.events } });
    dropCache(); // Woche, Kalender und Plan haben sich geändert
    return res;
  } catch (e) {
    if (/kennt der Server nicht|nicht abgeschlossen/.test(e.message)) throw e;
    const q = read(QUEUE, []);
    q.push(r.events);
    localStorage.setItem(QUEUE, JSON.stringify(q));
    return { queued: true };
  }
}

/** Liegengebliebene Einheiten nachreichen (beim Start der App). */
export async function flushQueue() {
  const q = read(QUEUE, []);
  const rest = [];
  for (const events of q) {
    try { await api("finish", { method: "POST", body: { events } }); }
    catch (e) { if (!/kennt der Server nicht|nicht abgeschlossen/.test(e.message)) rest.push(events); }
  }
  localStorage.setItem(QUEUE, JSON.stringify(rest));
  if (rest.length < q.length) dropCache();
  return { sent: q.length - rest.length, left: rest.length };
}
export const queued = () => read(QUEUE, []).length;
