// Heute: Vorschlag wie auf der Uhr, Übungsliste je Stufe, Bouldern eintragen.
import { EX } from "../data.js";
import { api, berlinDay, el, exShort, fmtLoad, msg } from "../lib.js";

const MODES = [["kurz", "Kurz"], ["normal", "Normal"], ["lang", "Lang"]];

/** Sätze je Item in einer Stufe (aus dem Ablauf der Vorab-Einheit). */
function setsInMode(preload, mode) {
  const n = preload.items.map(() => 0);
  for (const st of preload.modes[mode].seq) n[st.item] = Math.max(n[st.item], st.set + 1);
  return n;
}

function itemLine(it, n) {
  const ex = EX[it.ex];
  const s = it.sets[n - 1] ?? it.sets[0];
  let what;
  if (ex.kind === "cardio") what = `${s.lo} Min`;
  else if (s.max && ex.kind === "time") what = `${n} × so lange wie möglich`;
  else if (s.max) what = `${n} × so viele wie möglich`;
  else {
    const unit = ex.kind === "time" ? " s" : "";
    const range = s.lo === s.hi ? `${s.lo}${unit}` : `${s.lo}–${s.hi}${unit}`;
    what = `${n} × ${range}${ex.perSide ? " pro Seite" : ""}`;
  }
  // Klimmzug Stufe 1: erster Satz frei, dann mit Band
  const bandSet = it.sets.find((x) => x.ex);
  if (bandSet && n > 1) what = `1 × frei so viele wie möglich, ${n - 1} × ${bandSet.lo}–${bandSet.hi} mit ${fmtLoad(bandSet.load)}`;
  const load = !bandSet && s.load != null ? ` · ${fmtLoad(s.load)}` : "";
  return el("li", {}, el("b", {}, exShort(it.ex)), " ", el("span", { class: "muted" }, what + load + (it.optional ? " (freiwillig)" : "")));
}

export async function heute(root) {
  root.append(el("p", { class: "muted" }, "Lade …"));
  const t = await api("today");
  root.replaceChildren();

  let mode = "normal";
  const list = el("ol", { class: "plan" });
  const modeBtns = MODES.map(([m, label]) =>
    el("button", { class: "seg", type: "button", onclick: () => { mode = m; draw(); } }, label)
  );
  function draw() {
    modeBtns.forEach((b, i) => b.classList.toggle("on", MODES[i][0] === mode));
    const n = setsInMode(t.preload, mode);
    list.replaceChildren(...t.preload.items.map((it, i) => (n[i] ? itemLine(it, n[i]) : null)).filter(Boolean));
    dur.textContent = `ca. ${t.durations[mode]} Min`;
  }
  const dur = el("span", { class: "muted" });

  root.append(
    el("div", { class: "card" },
      el("h2", { class: `type type-${t.type}` }, `${t.type} · Ganzkörper`),
      el("p", {}, `Woche ${t.week.done}/${t.week.goal}`),
      t.hint ? el("p", { class: "hint" }, t.hint) : null,
      el("div", { class: "segs" }, modeBtns),
      el("p", {}, dur),
      list,
      el("p", { class: "muted small" }, "Trainiert wird auf der Uhr. A/B tauschen geht dort im Menü (Mitte lang drücken)."),
    ),
    boulderCard(),
  );
  draw();
}

function boulderCard() {
  const out = el("div", { class: "msg" });
  const day = el("input", { type: "date", value: berlinDay(), max: berlinDay(), required: true });
  const min = el("select", {}, Array.from({ length: 16 }, (_, i) => {
    const m = (i + 1) * 15;
    return el("option", { value: m, selected: m === 90 }, `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")} h`);
  }));
  const rpe = el("select", {}, [1, 2, 3, 4, 5].map((v) =>
    el("option", { value: v, selected: v === 3 }, `${v} – ${["sehr leicht", "leicht", "mittel", "schwer", "sehr schwer"][v - 1]}`)
  ));
  const form = el("form", {
    onsubmit: async (e) => {
      e.preventDefault();
      msg(out, "Speichere …");
      try {
        await api("log", {
          method: "POST",
          body: { day: day.value, minutes: Number(min.value), rpe: Number(rpe.value), client_id: `web:${Date.now()}` },
        });
        msg(out, "Eingetragen. Die Uhr bekommt den Hinweis beim nächsten Sync.");
      } catch (err) {
        msg(out, err.message, true);
      }
    },
  },
    el("label", {}, "Tag"), day,
    el("label", {}, "Dauer"), min,
    el("label", {}, "Anstrengung"), rpe,
    el("button", { type: "submit" }, "Eintragen"),
    out,
  );
  return el("div", { class: "card" }, el("h2", {}, "Bouldern eintragen"), form);
}
