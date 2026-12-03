// Trainings eines Tages als Blatt (aus dem Kalender auf „Heute“): Ergebnisse, Änderungen, Löschen.
import { openSheet } from "../info.js";
import { api, el, exShort, fmtDone, fmtLoad } from "../lib.js";

const MODE = { kurz: "Kurz", normal: "Normal", lang: "Lang" };
const RIR = { "0": "0 übrig", "1-2": "1–2 übrig", "3+": "3+ übrig" };
const NAME = { A: "Einheit A", B: "Einheit B", BO: "Bouldern" };

function facts(s) {
  const f = [];
  if (s.started_at && s.type !== "BO") f.push(`${new Date(s.started_at).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })} Uhr`);
  if (s.mode) f.push(MODE[s.mode]);
  if (s.minutes != null) f.push(`${s.minutes} Min`);
  if (s.kcal != null) f.push(`${s.kcal} kcal`);
  if (s.hr?.avg) f.push(`Puls Ø ${s.hr.avg} · max ${s.hr.max}`);
  if (s.rpe) f.push(`Anstrengung ${s.rpe}/5`);
  return f;
}

function session(s, onDeleted) {
  const items = s.items ?? [];
  const del = el("button", {
    class: "secondary small-btn", type: "button",
    onclick: async () => {
      if (!confirm(`${NAME[s.type]} löschen? Sie zählt dann nicht mehr für Woche und A/B-Wechsel.`)) return;
      del.disabled = true;
      try {
        await api("session/delete", { method: "POST", body: { id: s.id } });
        onDeleted(s);
      } catch (e) {
        alert(e.message);
        del.disabled = false;
      }
    },
  }, "Löschen");
  return el("div", { class: "sess", style: `--k:var(--${s.type})` },
    el("h3", { class: "holdh" }, NAME[s.type]),
    el("div", { class: "meta" }, facts(s).map((f) => el("span", { class: "chip" }, f))),
    items.length ? el("ul", { class: "list" }, items.map((r) =>
      el("li", {},
        el("span", {}, exShort(r.ex), r.load != null ? el("span", { class: "muted" }, ` · ${fmtLoad(r.load)}`) : null),
        el("span", { class: "r" }, r.done.map((v) => fmtDone(r.ex, v)).join(" · "), r.rir ? el("span", { class: "muted" }, ` (${RIR[r.rir]})`) : null),
      )
    )) : null,
    s.ups?.length ? [el("div", { class: "blk" }, "Fürs nächste Mal"), el("ul", { class: "ups" }, s.ups.map((u) =>
      el("li", { class: /leichter|mehr Hilfe|wieder mit Band/.test(u) ? "dn" : null }, u)))] : null,
    del,
  );
}

/** Blatt mit allen Trainings eines Tages. onChange() wird nach dem Löschen gerufen. */
export function showDay(day, sessions, onChange) {
  const title = new Date(`${day}T12:00:00`).toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long" });
  const list = el("div");
  const close = openSheet(el("h2", { style: "padding-right:50px" }, title), list);
  const draw = (rest) => {
    list.replaceChildren(...rest.map((s) => session(s, (gone) => {
      const left = rest.filter((x) => x !== gone);
      onChange();
      if (left.length) draw(left); else close();
    })));
  };
  draw(sessions);
}
