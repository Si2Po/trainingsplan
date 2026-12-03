// Gemeinsame Helfer: Supabase-Login, Aufrufe der Edge Function, kleine DOM- und Text-Helfer.
import { createClient } from "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm";
import { API, SUPABASE_KEY, SUPABASE_URL } from "./config.js";
import { EX } from "./data.js";

export const db = createClient(SUPABASE_URL, SUPABASE_KEY);

/** Edge Function `api` mit dem Login-JWT aufrufen. */
export async function api(path, { method = "GET", body } = {}) {
  const { data } = await db.auth.getSession();
  const r = await fetch(API + path, {
    method,
    headers: { Authorization: `Bearer ${data.session?.access_token}`, "Content-Type": "application/json" },
    body: body && JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Fehler ${r.status}`);
  return j;
}

/** Element bauen: el("p", { class: "x", onclick }, "Text", kind, …). Texte immer als Text, nie als HTML. */
export function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (k === "class") e.className = v;
    else if (k in e && typeof v !== "string") e[k] = v;
    else e.setAttribute(k, v === true ? "" : v);
  }
  for (const c of kids.flat()) if (c != null && c !== false) e.append(c instanceof Node ? c : String(c));
  return e;
}

export const exName = (id) => EX[id]?.name ?? EX[id]?.short ?? id;
export const exShort = (id) => EX[id]?.short ?? id;

export function fmtLoad(l) {
  if (l == null) return "";
  if (typeof l === "number") return `${String(l).replace(".", ",")} kg`;
  return `Band ${l}`;
}

/** Ein Satz-Wert passend zur Übung: Wdh, Sekunden oder Minuten. */
export function fmtDone(ex, v) {
  if (v == null) return "–";
  const kind = EX[ex]?.kind;
  if (kind === "time") return `${v} s`;
  if (kind === "cardio") return `${v} Min`;
  return String(v);
}

export function fmtDay(day) {
  return new Date(`${day}T12:00:00`).toLocaleDateString("de-DE", { weekday: "short", day: "2-digit", month: "2-digit" });
}

export const berlinDay = (d = new Date()) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Berlin" }).format(d);

export function msg(target, text, err = false) {
  target.textContent = text;
  target.classList.toggle("err", err);
}

// ---------- Zwischenspeicher: sofort das Letzte zeigen, im Hintergrund frisch laden ----------
const CACHE = "trainingsplan.cache.";

/** GET mit Gedächtnis: show(daten, frisch) wird sofort mit dem Gespeicherten gerufen (falls vorhanden)
 *  und noch einmal, wenn die Antwort vom Server anders ist. Ohne Netz bleibt es beim Gespeicherten. */
export async function cachedApi(path, show) {
  const key = CACHE + path;
  const old = localStorage.getItem(key);
  if (old) show(JSON.parse(old), false);
  try {
    const fresh = await api(path);
    const txt = JSON.stringify(fresh);
    localStorage.setItem(key, txt);
    if (txt !== old) show(fresh, true);
  } catch (e) {
    if (!old) throw e; // nichts gespeichert und kein Netz: Fehler zeigen
  }
}

/** Gespeichertes ohne Server lesen (oder null). */
export const cachedGet = (path) => JSON.parse(localStorage.getItem(CACHE + path) ?? "null");

/** Nach Änderungen (Training beendet, gelöscht, Abmelden) Gespeichertes verwerfen. */
export function dropCache(prefix = "") {
  for (const k of Object.keys(localStorage)) if (k.startsWith(CACHE + prefix)) localStorage.removeItem(k);
}
