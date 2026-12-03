// Übungen: Fortschritt-Diagramm, darunter Kacheln mit Figur, Suche und Filter; Tippen öffnet das Info-Blatt (Texte aus data.js).
import { EXERCISES, PLANS } from "../data.js";
import { CATS, figure, showInfo } from "../info.js";
import { el } from "../lib.js";
import { progressCard } from "../progress.js";

// In welcher Einheit kommt eine Übung vor (inkl. Leitern)?
const LADDER = { pullup: ["z_pullup", "z_band_pull"], core: ["c_knee", "c_leg"], plank: ["c_plank", "c_side"], hang: ["z_hang"] };
function units(id) {
  if (id === "w_walk" || id === "k_walk") return ["A", "B"]; // Einlaufen (lang) und Walking Pad am Ende
  return Object.entries(PLANS)
    .filter(([, plan]) => plan.some((e) => e.ex === id || (e.ladder && LADDER[e.ladder].includes(id))))
    .map(([t]) => t);
}

let cat = "alle";
let q = "";

export function uebungen(root) {
  const grid = el("div", { class: "lib" });
  const filters = el("div", { class: "filters" });
  const search = el("input", {
    class: "search", type: "search", placeholder: "Suchen, z. B. Rücken, Band, Tower …", value: q,
    oninput: () => { q = search.value; draw(); },
  });

  function draw() {
    filters.replaceChildren(...[["alle", "Alle"], ...Object.entries(CATS)].map(([k, n]) =>
      el("button", { type: "button", class: cat === k ? "on" : null, onclick: () => { cat = k; draw(); } }, n)
    ));
    const s = q.trim().toLowerCase();
    const list = EXERCISES.filter((e) =>
      (cat === "alle" || e.category === cat) &&
      (!s || `${e.name} ${e.muscles ?? ""} ${e.equipment ?? ""}`.toLowerCase().includes(s))
    );
    grid.replaceChildren(...list.map((e) => {
      const u = units(e.id);
      return el("button", { type: "button", onclick: () => showInfo(e.id) },
        figure(e.id, "thumb"),
        el("b", {}, e.name),
        e.muscles ? el("span", { class: "muted" }, e.muscles) : null,
        el("span", { class: "muted" }, [
          u.length ? `Einheit ${u.join(" + ")}` : "Alternative",
          e.equipment && e.equipment !== "—" ? e.equipment : null,
          e.wrist ? "Handgelenk-Hinweis" : null,
        ].filter(Boolean).join(" · ")),
      );
    }));
    if (!list.length) grid.append(el("p", { class: "muted" }, "Nichts gefunden."));
  }

  root.append(progressCard(), search, filters, grid);
  draw();
}
