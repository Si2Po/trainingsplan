// Übungen mit Anleitung (Texte aus dem Logik-Modul, siehe data.js).
import { EXERCISES, PLANS } from "../data.js";
import { el } from "../lib.js";

const CATS = [
  ["warm", "Aufwärmen"], ["pull", "Ziehen"], ["push", "Drücken"], ["legs", "Beine & Po"],
  ["core", "Rumpf"], ["posture", "Haltung"], ["cardio", "Ausdauer"],
];

// In welcher Einheit kommt eine Übung vor (inkl. Leitern und Alternativen)?
const LADDER = { pullup: ["z_pullup", "z_band_pull"], core: ["c_knee", "c_leg"], plank: ["c_plank", "c_side"], hang: ["z_hang"] };
function units(id) {
  const u = [];
  for (const [t, plan] of Object.entries(PLANS)) {
    if (plan.some((e) => e.ex === id || (e.ladder && LADDER[e.ladder].includes(id)))) u.push(t);
  }
  return u;
}

function exercise(e) {
  const u = units(e.id);
  const tags = [u.length ? `Einheit ${u.join(" + ")}` : "Alternative", e.equipment && e.equipment !== "—" ? e.equipment : null]
    .filter(Boolean).join(" · ");
  const yt = `https://www.youtube.com/results?search_query=${encodeURIComponent(`${e.name} Übung richtig ausführen`)}`;
  return el("details", { class: "card ex" },
    el("summary", {}, el("b", {}, e.name), el("br"), el("span", { class: "muted small" }, tags)),
    e.muscles ? el("p", { class: "muted" }, `Muskeln: ${e.muscles}`) : null,
    e.wrist ? el("p", { class: "hint" }, `Handgelenk: ${e.wrist}`) : null,
    e.steps?.length ? [el("h3", {}, "So geht's"), el("ol", {}, e.steps.map((s) => el("li", {}, s)))] : null,
    e.mistakes?.length ? [el("h3", {}, "Typische Fehler"), el("ul", {}, e.mistakes.map((s) => el("li", {}, s)))] : null,
    e.easier ? el("p", {}, el("b", {}, "Leichter: "), e.easier) : null,
    e.harder ? el("p", {}, el("b", {}, "Schwerer: "), e.harder) : null,
    e.note ? el("p", { class: "muted" }, e.note) : null,
    el("p", {}, el("a", { href: yt, target: "_blank", rel: "noopener" }, "Videos auf YouTube suchen")),
  );
}

export function uebungen(root) {
  for (const [cat, title] of CATS) {
    const list = EXERCISES.filter((e) => e.category === cat);
    if (!list.length) continue;
    root.append(el("h2", { class: "section" }, title), list.map(exercise));
  }
}
