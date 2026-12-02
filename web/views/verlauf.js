// Verlauf: Einheiten mit Ergebnissen und Änderungen, löschen.
import { api, el, exShort, fmtDay, fmtDone, fmtLoad } from "../lib.js";

const MODE = { kurz: "Kurz", normal: "Normal", lang: "Lang" };
const RIR = { "0": "0 übrig", "1-2": "1–2 übrig", "3+": "3+ übrig" };

function facts(s) {
  const f = [];
  if (s.mode) f.push(MODE[s.mode]);
  if (s.minutes != null) f.push(`${s.minutes} Min`);
  if (s.kcal != null) f.push(`${s.kcal} kcal`);
  if (s.hr?.avg) f.push(`Puls Ø ${s.hr.avg} · max ${s.hr.max}`);
  if (s.rpe) f.push(`Anstrengung ${s.rpe}`);
  return f.join(" · ");
}

function details(s) {
  const rows = (s.items ?? []).map((r) =>
    el("tr", {},
      el("td", {}, exShort(r.ex)),
      el("td", {}, fmtLoad(r.load)),
      el("td", {}, r.done.map((v) => fmtDone(r.ex, v)).join(" · ")),
      el("td", { class: "muted" }, r.rir ? RIR[r.rir] : ""),
    )
  );
  return [
    rows.length ? el("table", { class: "items" }, el("tbody", {}, rows)) : null,
    s.ups?.length ? el("div", { class: "ups" }, el("b", {}, "Fürs nächste Mal"), el("ul", {}, s.ups.map((u) => el("li", {}, u)))) : null,
  ];
}

export async function verlauf(root) {
  root.append(el("p", { class: "muted" }, "Lade …"));
  const { sessions } = await api("history?limit=100");
  root.replaceChildren();
  if (!sessions.length) {
    root.append(el("p", { class: "muted" }, "Noch keine Einheiten."));
    return;
  }
  for (const s of sessions) {
    const label = s.type === "BO" ? "Bouldern" : `Einheit ${s.type}`;
    const del = el("button", {
      class: "secondary small-btn",
      type: "button",
      onclick: async () => {
        if (!confirm(`${label} vom ${fmtDay(s.day)} löschen? Sie zählt dann nicht mehr für Woche und A/B-Wechsel.`)) return;
        del.disabled = true;
        try {
          await api("session/delete", { method: "POST", body: { id: s.id } });
          card.remove();
        } catch (e) {
          alert(e.message);
          del.disabled = false;
        }
      },
    }, "Löschen");
    const card = el("details", { class: "card session" },
      el("summary", {},
        el("span", { class: `badge type-${s.type}` }, s.type === "BO" ? "Bo" : s.type),
        el("span", {}, el("b", {}, `${fmtDay(s.day)} · ${label}`), el("br"), el("span", { class: "muted small" }, facts(s))),
      ),
      details(s),
      del,
    );
    root.append(card);
  }
}
