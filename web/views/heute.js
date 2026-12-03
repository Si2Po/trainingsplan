// Heute: Kopfband mit Wochenstand und Monatskalender (Tippen zeigt das Training), nächste Einheit (A/B tauschen), Zeitstufe,
// Übungsliste, Training starten, Bouldern eintragen.
import { EX, PLANS } from "../data.js";
import { api, berlinDay, cachedApi, dropCache, el, exShort, fmtLoad, msg } from "../lib.js";
import { flushQueue, getRun, joinRun, queued, startRun } from "../run.js";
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
  PLANS[type].filter((e) => e.block === "main").slice(0, 3).map((e) => (e.ladder ? LADDER[e.ladder] : exShort(e.ex))).join(" · ");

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
const dayOf = (s) => new Date(`${s}T12:00:00`);

/** Nach einer Änderung (gelöscht, eingetragen, getauscht): Gespeichertes verwerfen und neu zeichnen. */
let redraw = () => {};
const changed = () => { dropCache("history"); dropCache("today"); redraw(); };

// ---------- Kopfband: Wochenstand und Monatskalender ----------
let shown = null; // angezeigter Monat: Date am 1.
const OPEN = "trainingsplan.calOpen";
let open = !!localStorage.getItem(OPEN); // Monat aufgeklappt? (sonst nur die aktuelle Woche)

/** Monatskalender: ganze Wochen Mo–So, Tage aus dem Nachbarmonat blass. Tage mit Training sind
 *  farbige Griffe; Tippen öffnet die Details (mit „Löschen“). Lädt nur den gezeigten Zeitraum. */
function calendar() {
  const box = el("div");
  const todayKey = berlinDay();
  const now = dayOf(todayKey);
  shown ??= new Date(now.getFullYear(), now.getMonth(), 1, 12);

  const monday = addD(now, -((now.getDay() + 6) % 7));
  const toggle = () => {
    open = !open;
    localStorage.setItem(OPEN, open ? "1" : "");
    if (!open) shown = new Date(now.getFullYear(), now.getMonth(), 1, 12); // zugeklappt: zurück auf heute
    load();
  };

  function draw(first, sessions) {
    // zugeklappt: nur die aktuelle Woche; aufgeklappt: ganze Wochen des Monats
    const last = new Date(first.getFullYear(), first.getMonth() + 1, 0, 12);
    const start = open ? addD(first, -((first.getDay() + 6) % 7)) : monday;
    const end = open ? addD(last, 6 - ((last.getDay() + 6) % 7)) : addD(monday, 6);
    const byDay = {};
    for (const s of sessions) (byDay[s.day] ??= []).push(s);
    const month = berlinDay(first).slice(0, 7);
    const count = sessions.filter((s) => s.day.startsWith(month)).length;
    const isNow = month === todayKey.slice(0, 7);
    const nav = (dm) => () => { shown = new Date(first.getFullYear(), first.getMonth() + dm, 1, 12); load(); };

    const cells = [];
    for (let d = start; d <= end; d = addD(d, 1)) {
      const k = berlinDay(d);
      const list = byDay[k] ?? [];
      const types = list.map((s) => s.type);
      const c = TYPES[["A", "B", "BO"].find((x) => types.includes(x))]?.[1];
      const cls = ["md", k === todayKey && "today", d > now && "fut", open && k.slice(0, 7) !== month && "other", list.length && "has"]
        .filter(Boolean).join(" ");
      cells.push(el(list.length ? "button" : "div", {
        type: list.length ? "button" : null, class: cls,
        "aria-label": list.length ? `${d.toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long" })}: ${list.length} Training${list.length > 1 ? "s" : ""}` : null,
        onclick: list.length ? () => showDay(k, list, changed) : null,
      }, String(d.getDate()), el("span", { style: c ? `background:${c}` : null }, list.length > 1 ? String(list.length) : "")));
    }
    const fold = el("button", { type: "button", class: "calfold", "aria-expanded": String(open), onclick: toggle },
      open ? "Woche ▴" : "Monat ▾");
    const fmt = (d, o) => d.toLocaleDateString("de-DE", o);
    const weekTitle = `${fmt(start, { day: "numeric", month: start.getMonth() === end.getMonth() ? undefined : "short" })}–${fmt(end, { day: "numeric", month: "long" })}`;
    box.replaceChildren(
      open
        ? el("div", { class: "calhead" },
          el("button", { type: "button", class: "calnav", "aria-label": "Monat zurück", onclick: nav(-1) }, "‹"),
          el("div", { class: "calt" }, el("b", {}, fmt(first, { month: "long", year: "numeric" })),
            el("small", { class: "lbl" }, `${count} Training${count === 1 ? "" : "s"}`)),
          el("button", { type: "button", class: "calnav", "aria-label": "Monat vor", onclick: nav(1), disabled: isNow }, "›"),
          fold)
        : el("div", { class: "calhead" }, el("div", { class: "calt" }, el("b", {}, weekTitle)), fold),
      el("div", { class: "month" }, WD.map((n) => el("div", { class: "mh" }, n)), cells),
      ...(open ? [el("div", { class: "legend" }, ["A", "B", "BO"].map((k) => el("span", { style: `--k:${TYPES[k][1]}` }, TYPES[k][0])))] : []),
    );
    return [start, end];
  }

  function load() {
    const first = shown;
    const [start, end] = draw(first, []); // sofort das Raster, Griffe kommen gleich
    cachedApi(`history?from=${berlinDay(start)}&to=${berlinDay(end)}&limit=200`, ({ sessions }) => {
      if (shown === first) draw(first, sessions);
    }).catch(() => {}); // ohne Netz und ohne Gespeichertes: leerer Monat
  }
  load();
  return box;
}

function weekBox(t) {
  const left = Math.max(0, t.week.goal - t.week.done);
  return el("div", { class: "weekbox" },
    el("div", { class: "lbl" }, "Diese Woche"),
    el("div", { class: "big" }, String(t.week.done), el("small", {}, ` / ${t.week.goal}`)),
    el("div", { class: "lbl" }, left ? `noch ${left} Einheit${left > 1 ? "en" : ""} bis zum Wochenziel` : "Wochenziel geschafft – stark!"),
  );
}

// ---------- Seite ----------
let mode = "normal";

export async function heute(root, top) {
  redraw = () => { if (root.isConnected) { root.replaceChildren(); top.replaceChildren(); heute(root, top); } };
  const running = getRun();
  if (running) return training(root, top, running, redraw);

  const week = el("div");
  top.replaceChildren(el("div", { class: "wrap hero" }, week, calendar()));
  root.append(el("p", { class: "muted" }, "Lade …"));
  try {
    await cachedApi("today", (t) => {
      week.replaceChildren(weekBox(t));
      root.replaceChildren(...page(t));
    });
  } catch (e) {
    root.replaceChildren(el("p", { class: "msg err" }, navigator.onLine ? e.message : "Keine Verbindung und noch nichts gespeichert. Einmal mit Internet öffnen, dann geht es auch offline."));
  }
}

function page(t) {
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

  const out = el("div", { class: "msg" });
  const other = t.type === "A" ? "B" : "A";
  const unit = (k) => {
    const on = k === t.type;
    const b = el("button", {
      class: `unit${on ? " on" : ""}`, type: "button", style: `--k:${TYPES[k][1]}`,
      onclick: on ? null : async () => {
        b.disabled = true;
        try {
          await api("want", { method: "POST", body: { type: k } });
          changed();
        } catch (e) {
          b.disabled = false;
          msg(out, navigator.onLine ? e.message : "Tauschen geht nur mit Internet.", true);
        }
      },
    },
      on ? el("em", {}, "dran") : null,
      el("b", {}, TYPES[k][0]),
      el("span", { class: "tag" }, mainOf(k)),
    );
    return b;
  };

  const q = queued();
  draw();
  return [
    q ? el("div", { class: "card row sp", style: "border-color:var(--BO)" },
      el("div", {}, el("h3", {}, "Noch nicht übertragen"), el("div", { class: "muted small" }, `${q} Einheit${q > 1 ? "en warten" : " wartet"} auf Internet.`)),
      el("button", { class: "small-btn", type: "button", onclick: async () => { await flushQueue(); changed(); } }, "Jetzt senden")) : null,
    t.running ? el("div", { class: "card row sp", style: "border-color:var(--A)" },
      el("div", {}, el("h3", {}, "Läuft auf der Uhr"),
        el("div", { class: "muted small" }, `${MODES.find(([m]) => m === t.running.mode)?.[1]} · seit ${
          new Date(t.running.started_at * 1000).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })} Uhr`)),
      el("button", { class: "acc", type: "button", onclick: () => { joinRun(t); redraw(); } }, "Hier mitmachen")) : null,
    el("div", { class: "card" },
      el("div", { class: "row sp", style: "margin-bottom:12px" }, el("h2", { style: "margin:0" }, "Nächste Einheit"),
        el("span", { class: "muted small" }, `Tippen zum Tauschen`)),
      el("div", { class: "units" }, unit(t.type), unit(other)),
      out,
      t.hint ? el("div", { class: "hint", style: "margin-top:14px" }, t.hint) : null,
      el("div", { class: "row", style: "margin:16px 0 6px" }, el("span", { class: "small muted" }, "Zeit heute"), el("div", { class: "seg" }, modeBtns)),
      list,
      el("button", { class: "acc wide", type: "button", onclick: () => { startRun(t, mode, true); redraw(); } }, "Training starten"),
      el("p", { class: "note", style: "text-align:center;margin:10px 0 0" }, "Uhr und Handy laufen gemeinsam: Sätze kannst du auf beiden abhaken."),
    ),
    boulderCard(),
  ].filter(Boolean);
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
        setTimeout(changed, 1200);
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
