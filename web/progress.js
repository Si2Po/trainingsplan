// Fortschritt pro Übung (wie im ersten Prototyp): Linie = bester Satz, Balken = Summe aller Sätze,
// darüber das Gewicht/Band, wenn es sich ändert. Daten kommen aus „history“ (alle Trainings).
import { EX } from "./data.js";
import { cachedApi, el, exName, fmtLoad } from "./lib.js";

export const HISTORY = "history?limit=200";
const SKIP = new Set(["warm", "cardio"]);

/** Pro Übung die Punkte (älteste zuerst): { day, best, tot, load }. */
export function series(sessions) {
  const by = {};
  for (const s of [...sessions].reverse()) {
    for (const it of s.items ?? []) {
      const e = EX[it.ex];
      if (!e || SKIP.has(e.category)) continue;
      const done = (it.done ?? []).map(Number).filter((v) => v > 0);
      if (!done.length) continue;
      (by[it.ex] ??= []).push({ day: s.day, best: Math.max(...done), tot: done.reduce((a, b) => a + b, 0), load: it.load ?? null });
    }
  }
  return by;
}

const unit = (ex) => (EX[ex]?.kind === "time" ? "Sek" : "Wdh");

/** Das Diagramm selbst (SVG, passt sich der Breite an). */
export function chart(ex, pts) {
  const W = 340, H = 180, L = 30, R = 12, T = 26, B = 24;
  const n = pts.length, mx = Math.max(1, ...pts.map((p) => p.tot));
  const xs = (i) => (n === 1 ? (L + W - R) / 2 : L + (i * (W - L - R)) / (n - 1));
  const ys = (v) => T + (H - T - B) * (1 - v / mx);
  const bw = Math.max(4, Math.min(22, ((W - L - R) / n) * 0.5));
  let g = "";
  for (const t of [0, 0.5, 1]) {
    const v = Math.round(mx * t), y = ys(v).toFixed(1);
    g += `<line x1="${L}" x2="${W - R}" y1="${y}" y2="${y}" class="gl"/><text x="${L - 5}" y="${+y + 4}" text-anchor="end">${v}</text>`;
  }
  pts.forEach((p, i) => {
    g += `<rect x="${(xs(i) - bw / 2).toFixed(1)}" y="${ys(p.tot).toFixed(1)}" width="${bw.toFixed(1)}" height="${(H - B - ys(p.tot)).toFixed(1)}" rx="3" class="bar"/>`;
  });
  if (n > 1) g += `<polyline points="${pts.map((p, i) => `${xs(i).toFixed(1)},${ys(p.best).toFixed(1)}`).join(" ")}" class="ln"/>`;
  const step = Math.ceil(n / 6);
  pts.forEach((p, i) => {
    g += `<circle cx="${xs(i).toFixed(1)}" cy="${ys(p.best).toFixed(1)}" r="4" class="pt"/>`;
    if (i % step === 0 || i === n - 1) g += `<text x="${xs(i).toFixed(1)}" y="${H - 7}" text-anchor="middle">${+p.day.slice(8)}.${+p.day.slice(5, 7)}.</text>`;
  });
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
  svg.setAttribute("class", "pchart");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", `Verlauf ${exName(ex)}: ${pts.map((p) => `${p.day} bester Satz ${p.best} ${unit(ex)}`).join(", ")}`);
  svg.innerHTML = g; // nur Zahlen, kein Nutzertext
  // Gewicht/Band als Text darüber, wenn es neu ist (als Textknoten, nicht als HTML)
  pts.forEach((p, i) => {
    if (p.load == null || (i > 0 && pts[i - 1].load === p.load)) return;
    const t = document.createElementNS("http://www.w3.org/2000/svg", "text");
    t.setAttribute("x", xs(i).toFixed(1));
    t.setAttribute("y", (ys(p.best) - 9).toFixed(1));
    t.setAttribute("text-anchor", i === n - 1 && n > 1 ? "end" : i === 0 && n > 1 ? "start" : "middle");
    t.setAttribute("class", "ld");
    t.textContent = fmtLoad(p.load);
    svg.append(t);
  });
  return svg;
}

function note(ex, pts) {
  const u = unit(ex), last = pts.at(-1);
  return `Linie: bester Satz, Balken: alle Sätze zusammen (${u}). Zuletzt ${last.tot} ${u}${last.load != null ? ` mit ${fmtLoad(last.load)}` : ""}.`;
}

/** Abschnitt für das Info-Blatt einer Übung: bleibt leer, solange es keine Daten gibt. */
export function progressFor(ex) {
  const box = el("div", { class: "pbox" });
  if (SKIP.has(EX[ex]?.category)) return box;
  const fill = ({ sessions }) => {
    const pts = series(sessions)[ex];
    box.replaceChildren(...(pts?.length
      ? [el("h3", {}, "Dein Verlauf"), chart(ex, pts), el("p", { class: "muted small" }, note(ex, pts))] : []));
  };
  cachedApi(HISTORY, fill).catch(() => {});
  return box;
}

let pick = null;

/** Karte „Fortschritt“ mit Auswahl der Übung (für den Tab Übungen). */
export function progressCard() {
  const card = el("div", { class: "card pbox" }, el("h3", {}, "Fortschritt"), el("p", { class: "muted" }, "Lade …"));
  const draw = ({ sessions }) => {
    const by = series(sessions);
    const ids = Object.keys(by).sort((a, b) => exName(a).localeCompare(exName(b), "de"));
    if (!ids.length) {
      card.replaceChildren(el("h3", {}, "Fortschritt"),
        el("p", { class: "muted" }, "Sobald du ein paar Trainings gemacht hast, siehst du hier, wie Wiederholungen, Sekunden und Gewichte steigen."));
      return;
    }
    if (!ids.includes(pick)) pick = ids.includes("z_pullup") ? "z_pullup" : ids[0];
    const sel = el("select", { "aria-label": "Übung", onchange: () => { pick = sel.value; draw({ sessions }); } },
      ids.map((id) => el("option", { value: id, selected: id === pick }, exName(id))));
    card.replaceChildren(el("div", { class: "phead" }, el("h3", {}, "Fortschritt"), sel),
      chart(pick, by[pick]), el("p", { class: "muted small" }, note(pick, by[pick])));
  };
  cachedApi(HISTORY, draw).catch(() => card.lastChild.replaceWith(el("p", { class: "muted" }, "Ohne Verbindung noch nichts gespeichert.")));
  return card;
}
