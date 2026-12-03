// Heute: Kopfband mit Woche und Monatskalender (Tippen zeigt das Training), nächste Einheit (A/B tauschen), Zeitstufe,
// Übungsliste, Training starten, Bouldern eintragen.
import { EX, PLANS } from "../data.js";
import { api, berlinDay, el, exShort, fmtLoad, msg } from "../lib.js";
import { flushQueue, getRun, queued, startRun } from "../run.js";
import { infoLink } from "../info.js";
import { training } from "./training.js";
import { showDay } from "./verlauf.js";

const MODES = [["kurz", "Kurz"], ["normal", "Normal"], ["lang", "Lang"]];
const BLOCK = { warm: "Aufwärmen", main: "Hauptteil", posture: "Haltung", extra: "Extra", cardio: "Walking Pad" };
export const TYPES = { A: ["Einheit A", "var(--A)"], B: ["Einheit B", "var(--B)"], BO: ["Bouldern", "var(--BO)"] };
const WD = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
const LADDER = { pullup: "Klimmzug", core: "Bauch", plank: "Stütz", hang: "Hängen" };

/** Sätze je Item in einer Stufe (aus dem Ablauf der Vorab-Einheit). */
function setsInMode(preload, mode) {
  const n = preload.items.map(() => 0);
  for (const st of preload.modes[mode].seq) n[st.item] = Math.max(n[st.item], st.set + 1);
  return n;
}

/** Die Hauptübungen einer Einheit, kurz. */
const mainOf = (type) =>
  PLANS[type].filter((e) => e.block === "main").slice(0, 4).map((e) => (e.ladder ? LADDER[e.ladder] : exShort(e.ex))).join(" · ");

function itemLine(it, n) {
  const ex = EX[it.ex];
  const s = it.sets[n - 1] ?? it.sets[0];
  let what;
  if (ex.kind === "cardio") what = `${s.lo} Min`;
  else if (s.max && ex.kind === "time") what = `${n} × max`;
  else if (s.max) what = `${n} × max`;
  else {
    const unit = ex.kind === "time" ? " s" : "";
    what = `${n} × ${s.lo === s.hi ? s.lo : `${s.lo}–${s.hi}`}${unit}${ex.perSide ? " je Seite" : ""}`;
  }
  // Klimmzug Stufe 1: erster Satz frei, dann mit Band
  const bandSet = it.sets.find((x) => x.ex);
  if (bandSet && n > 1) what = `1 × frei max, ${n - 1} × ${bandSet.lo}–${bandSet.hi} ${fmtLoad(bandSet.load)}`;
  const load = !bandSet && s.load != null ? ` · ${fmtLoad(s.load)}` : "";
  return el("li", {}, el("span", {}, infoLink(it.ex, exShort(it.ex)), it.optional ? el("span", { class: "muted" }, " (freiwillig)") : null),
    el("span", { class: "r" }, what + load));
}

const addD = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };

/** Dunkles Kopfband: links die Woche groß, rechts der Monat als Kalender (blätterbar).
 *  Tage mit Training sind farbige Griffe; Tippen öffnet die Details mit „Löschen“. */
let shown = null; // angezeigter Monat: Date am 1.

function hero(t, sessions, reload) {
  const todayKey = berlinDay();
  const now = new Date(`${todayKey}T12:00:00`);
  const mon = addD(now, -((now.getDay() + 6) % 7));
  const byDay = {};
  for (const s of sessions) (byDay[s.day] ??= []).push(s);
  const col = (k) => {
    const ts = (byDay[k] ?? []).map((s) => s.type);
    return TYPES[["A", "B", "BO"].find((x) => ts.includes(x))]?.[1] ?? null;
  };
  const open = (k) => byDay[k] && showDay(k, byDay[k], reload);

  /** Ein Tag: Kürzel/Zahl, Griff in Trainingsfarbe, tippbar wenn es ein Training gab. */
  const day = (d, cls, label) => {
    const k = berlinDay(d);
    const c = col(k);
    const n = byDay[k]?.length ?? 0;
    return el(n ? "button" : "div", {
      type: n ? "button" : null,
      class: [cls, k === todayKey ? "today" : null, d > now ? "fut" : null, n ? "has" : null].filter(Boolean).join(" "),
      "aria-label": n ? `${d.toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long" })}: ${n} Training${n > 1 ? "s" : ""}` : null,
      onclick: n ? () => open(k) : null,
    }, label, el("span", { style: c ? `background:${c}` : null }, n > 1 ? String(n) : ""));
  };

  const week = WD.map((n, i) => {
    const d = addD(mon, i);
    return day(d, "wd", [el("small", {}, n), String(d.getDate())]);
  });

  shown ??= new Date(now.getFullYear(), now.getMonth(), 1, 12);
  const cal = el("div");
  function drawMonth() {
    const first = shown;
    const lead = (first.getDay() + 6) % 7;
    const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    const isNow = first.getFullYear() === now.getFullYear() && first.getMonth() === now.getMonth();
    const count = sessions.filter((s) => s.day.startsWith(berlinDay(first).slice(0, 7))).length;
    const nav = (dm) => () => { shown = new Date(first.getFullYear(), first.getMonth() + dm, 1, 12); drawMonth(); };
    cal.replaceChildren(
      el("div", { class: "calhead" },
        el("button", { type: "button", class: "calnav", "aria-label": "Monat zurück", onclick: nav(-1) }, "‹"),
        el("div", {}, el("b", {}, first.toLocaleDateString("de-DE", { month: "long", year: "numeric" })),
          el("span", { class: "lbl" }, ` · ${count} Training${count === 1 ? "" : "s"}`)),
        el("button", { type: "button", class: "calnav", "aria-label": "Monat vor", onclick: nav(1), disabled: isNow }, "›"),
      ),
      el("div", { class: "month" },
        WD.map((n) => el("div", { class: "mh" }, n)),
        Array.from({ length: lead }, () => el("div")),
        Array.from({ length: days }, (_, i) => day(new Date(first.getFullYear(), first.getMonth(), i + 1, 12), "md", String(i + 1))),
      ),
      el("div", { class: "legend" }, ["A", "B", "BO"].map((k) => el("span", { style: `--k:${TYPES[k][1]}` }, TYPES[k][0]))),
    );
  }
  drawMonth();

  const left = Math.max(0, t.week.goal - t.week.done);
  return el("div", { class: "wrap hero" },
    el("div", {},
      el("div", { class: "lbl" }, "Diese Woche"),
      el("div", { class: "big" }, String(t.week.done), el("small", {}, ` / ${t.week.goal}`)),
      el("div", { class: "lbl" }, left ? `noch ${left} Einheit${left > 1 ? "en" : ""} bis zum Wochenziel` : "Wochenziel geschafft – stark!"),
      el("div", { class: "week" }, week),
    ),
    cal,
  );
}

export async function heute(root, top) {
  const again = () => { root.replaceChildren(); top.replaceChildren(); heute(root, top); };
  const running = getRun();
  if (running) return training(root, top, running, again);

  root.append(el("p", { class: "muted" }, "Lade …"));
  const [t, { sessions }] = await Promise.all([api("today"), api("history?limit=200")]);
  root.replaceChildren();
  top.replaceChildren(hero(t, sessions, again));

  let mode = "normal";
  const list = el("div");
  const modeBtns = MODES.map(([m, label]) =>
    el("button", { type: "button", onclick: () => { mode = m; draw(); } }, label, el("small", {}, `${t.durations[m]} Min`))
  );
  function draw() {
    modeBtns.forEach((b, i) => b.classList.toggle("on", MODES[i][0] === mode));
    const n = setsInMode(t.preload, mode);
    const kids = [];
    let block = null;
    let ul = null;
    t.preload.items.forEach((it, i) => {
      if (!n[i]) return;
      if (it.block !== block) {
        block = it.block;
        ul = el("ul", { class: "list" });
        kids.push(el("div", { class: "blk" }, BLOCK[block]), ul);
      }
      ul.append(itemLine(it, n[i]));
    });
    list.replaceChildren(...kids);
  }

  const other = t.type === "A" ? "B" : "A";
  const unit = (k) => {
    const on = k === t.type;
    const b = el("button", {
      class: `unit${on ? " on" : ""}`, type: "button", style: `--k:${TYPES[k][1]}`,
      onclick: on ? null : async () => { b.disabled = true; await api("want", { method: "POST", body: { type: k } }); again(); },
    },
      on ? el("em", {}, "dran") : null,
      el("b", {}, TYPES[k][0]),
      el("span", { class: "tag" }, mainOf(k)),
    );
    return b;
  };

  const q = queued();
  root.append(
    q ? el("div", { class: "card row sp", style: "border-color:var(--BO)" },
      el("div", {}, el("h3", {}, "Noch nicht übertragen"), el("div", { class: "muted small" }, `${q} Einheit${q > 1 ? "en warten" : " wartet"} auf Internet.`)),
      el("button", { class: "small-btn", type: "button", onclick: async () => { await flushQueue(); again(); } }, "Jetzt senden")) : null,
    t.running ? el("div", { class: "card", style: "border-color:var(--A)" }, el("h3", {}, "Läuft auf der Uhr"),
      el("div", { class: "muted small" }, `${MODES.find(([m]) => m === t.running.mode)?.[1]} · seit ${
        new Date(t.running.started_at * 1000).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })} Uhr`)) : null,
    el("div", { class: "card" },
      el("div", { class: "row sp", style: "margin-bottom:12px" }, el("h2", { style: "margin:0" }, "Nächste Einheit"),
        el("span", { class: "muted small" }, `Tippen zum Tauschen`)),
      el("div", { class: "units" }, unit(t.type), unit(other)),
      t.hint ? el("div", { class: "hint", style: "margin-top:14px" }, t.hint) : null,
      el("div", { class: "row", style: "margin:16px 0 6px" }, el("span", { class: "small muted" }, "Zeit heute"), el("div", { class: "seg" }, modeBtns)),
      list,
      el("button", { class: "acc wide", type: "button", onclick: () => { startRun(t, mode); again(); } }, "Training starten"),
      el("p", { class: "note", style: "text-align:center;margin:10px 0 0" }, "Oder auf der Uhr starten – beides zählt gleich."),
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
    el("div", { class: "form" },
      el("label", {}, "Tag", day),
      el("label", {}, "Dauer", min),
      el("label", {}, "Anstrengung", rpe),
    ),
    el("button", { type: "submit", class: "secondary" }, "Bouldern eintragen"),
    out,
  );
  return el("div", { class: "card", style: "--k:var(--BO)" },
    el("h3", { class: "holdh" }, "Bouldern"),
    el("p", { class: "note" }, "Zählt fürs Wochenziel. Danach gibt's beim Klimmzug und Rudern einen Satz weniger."),
    form);
}
