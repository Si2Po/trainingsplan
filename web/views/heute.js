// Heute: Wochenstand, Vorschlag (A/B tauschen), Übungsliste je Stufe, Training starten, Bouldern eintragen.
import { EX } from "../data.js";
import { api, berlinDay, el, exShort, fmtLoad, msg } from "../lib.js";
import { flushQueue, getRun, queued, startRun } from "../run.js";
import { training } from "./training.js";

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

const WD = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];

/** Diese Woche: Tage Mo–So mit den Einheiten. */
function weekCard(t, sessions) {
  const today = new Date(`${berlinDay()}T12:00:00`);
  const monday = new Date(today);
  monday.setDate(today.getDate() - ((today.getDay() + 6) % 7));
  const days = WD.map((wd, k) => {
    const d = new Date(monday);
    d.setDate(monday.getDate() + k);
    const key = berlinDay(d);
    const here = sessions.filter((x) => x.day === key);
    return el("div", { class: `day${key === berlinDay() ? " today" : ""}${d > today ? " future" : ""}` },
      el("span", { class: "small muted" }, wd),
      el("div", { class: "dots" }, here.map((x) => el("span", { class: `dot type-${x.type}` }, x.type === "BO" ? "Bo" : x.type))));
  });
  const left = t.week.goal - t.week.done;
  return el("div", { class: "card" },
    el("div", { class: "weekhead" }, el("b", { class: "big" }, `${t.week.done}/${t.week.goal}`),
      el("span", { class: "muted" }, left > 0 ? `diese Woche · noch ${left}` : "diese Woche · Ziel erreicht 🎉")),
    el("div", { class: "week" }, days));
}

export async function heute(root) {
  const again = () => { root.replaceChildren(); heute(root); };
  const running = getRun();
  if (running) return training(root, running, again);

  root.append(el("p", { class: "muted" }, "Lade …"));
  const [t, { sessions }] = await Promise.all([api("today"), api("history?limit=30")]);
  root.replaceChildren();

  let mode = "normal";
  const list = el("ol", { class: "plan" });
  const dur = el("span", { class: "muted" });
  const modeBtns = MODES.map(([m, label]) =>
    el("button", { class: "seg", type: "button", onclick: () => { mode = m; draw(); } }, label)
  );
  function draw() {
    modeBtns.forEach((b, i) => b.classList.toggle("on", MODES[i][0] === mode));
    const n = setsInMode(t.preload, mode);
    list.replaceChildren(...t.preload.items.map((it, i) => (n[i] ? itemLine(it, n[i]) : null)).filter(Boolean));
    dur.textContent = `ca. ${t.durations[mode]} Min`;
  }
  const other = t.type === "A" ? "B" : "A";
  const swap = el("button", {
    class: "secondary small-btn", type: "button",
    onclick: async () => { swap.disabled = true; await api("want", { method: "POST", body: { type: other } }); again(); },
  }, `Stattdessen ${other}`);

  const q = queued();
  const queueCard = q ? el("div", { class: "card hint" }, `${q} Einheit${q > 1 ? "en warten" : " wartet"} auf Übertragung.`,
    el("button", { class: "small-btn", type: "button", onclick: async () => { await flushQueue(); again(); } }, "Jetzt senden")) : null;

  root.append(
    weekCard(t, sessions),
    queueCard,
    t.running ? el("p", { class: "hint" }, `Auf der Uhr läuft gerade eine Einheit (${MODES.find(([m]) => m === t.running.mode)?.[1]}, seit ${
      new Date(t.running.started_at * 1000).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })} Uhr).`) : null,
    el("div", { class: "card" },
      el("div", { class: "exhead" }, el("h2", { class: `type type-${t.type}` }, `${t.type} · Ganzkörper`), swap),
      t.hint ? el("p", { class: "hint" }, t.hint) : null,
      el("div", { class: "segs" }, modeBtns),
      el("p", {}, dur),
      list,
      el("button", { type: "button", onclick: () => { startRun(t, mode); again(); } }, "Training starten"),
      el("p", { class: "muted small" }, "Oder auf der Uhr starten – beides zählt gleich."),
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
