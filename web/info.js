// Info-Blatt zu einer Übung (wie im ersten Prototyp): Figur mit Animation, Muskeln, So geht's,
// Typische Fehler, Leichter/Schwerer, Video-Suche. Öffnet als Blatt von unten.
import { EX } from "./data.js";
import { figStatic, hasFig, play } from "./fig.js";
import { el } from "./lib.js";
import { progressFor } from "./progress.js";

export const CATS = {
  warm: "Aufwärmen", pull: "Ziehen", push: "Drücken", legs: "Beine & Po",
  core: "Rumpf", posture: "Haltung", cardio: "Ausdauer",
};

/** <svg> mit der Figur (Start blass, Ende kräftig). */
export function figure(id, cls) {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  s.setAttribute("viewBox", "0 0 320 240");
  s.setAttribute("aria-hidden", "true");
  if (cls) s.setAttribute("class", cls);
  s.innerHTML = figStatic(id); // nur Zahlen aus fig.js, kein Nutzertext
  return s;
}

let sheet;
let stop = () => {};

function close() {
  stop();
  sheet?.classList.remove("on");
  document.body.style.overflow = "";
}

/** Blatt von unten mit beliebigem Inhalt öffnen (Übung, Training aus dem Kalender). Gibt „schließen“ zurück. */
export function openSheet(...kids) {
  if (!sheet) {
    sheet = el("div", { class: "sheet", role: "dialog", "aria-modal": "true", onclick: (ev) => ev.target === sheet && close() });
    document.body.append(sheet);
    document.addEventListener("keydown", (ev) => ev.key === "Escape" && close());
  }
  sheet.replaceChildren(el("div", { class: "box" },
    el("button", { class: "x", type: "button", "aria-label": "Schließen", onclick: close }, "×"), ...kids));
  sheet.classList.add("on");
  document.body.style.overflow = "hidden";
  return close;
}

export function showInfo(id) {
  const e = EX[id];
  if (!e) return;
  stop();
  const chips = [CATS[e.category], e.equipment && e.equipment !== "—" ? e.equipment : null, e.perSide ? "pro Seite" : null]
    .filter(Boolean).map((c) => el("span", { class: "chip" }, c));

  let fig = null;
  if (hasFig(id)) {
    const svg = figure(id);
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", `Bewegungsablauf ${e.name}`);
    const btn = el("button", { type: "button" }, "Pause");
    let on = true;
    btn.onclick = () => {
      on = !on;
      if (on) stop = play(svg, id); else stop();
      btn.textContent = on ? "Pause" : "Abspielen";
    };
    fig = el("div", { class: "figbox" }, svg, btn);
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (still) { on = false; btn.textContent = "Abspielen"; } else stop = play(svg, id);
  }

  const yt = `https://www.youtube.com/results?search_query=${encodeURIComponent(`${e.name.replace(/\(.*?\)/g, "")} richtige Ausführung`)}`;
  openSheet(
    el("h2", { style: "padding-right:50px" }, e.name ?? e.short),
    el("div", { class: "meta" }, chips),
    fig,
    e.muscles ? el("p", { class: "small" }, el("b", {}, "Trainiert: "), e.muscles) : null,
    e.wrist ? el("div", { class: "hint wr" }, e.wrist) : null,
    progressFor(id),
    e.steps?.length ? [el("h3", {}, "So geht's"), el("ol", {}, e.steps.map((s) => el("li", {}, s)))] : null,
    e.mistakes?.length ? [el("h3", {}, "Typische Fehler"), el("ul", {}, e.mistakes.map((s) => el("li", {}, s)))] : null,
    e.easier || e.harder ? el("div", { class: "two" },
      el("div", {}, el("b", {}, "Leichter"), el("br"), e.easier ?? "–"),
      el("div", {}, el("b", {}, "Schwerer"), el("br"), e.harder ?? "–")) : null,
    e.note ? el("div", { class: "hint" }, e.note) : null,
    el("p", { class: "small" }, el("a", { href: yt, target: "_blank", rel: "noopener" }, "Video-Anleitungen auf YouTube suchen ↗")),
  );
}

/** Übungsname als Knopf, der das Info-Blatt öffnet. */
export const infoLink = (id, text) =>
  el("button", { class: "link", type: "button", onclick: () => showInfo(id) }, text ?? EX[id]?.name ?? id);
