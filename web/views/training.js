// Training in der Web-App.
// 1. Vorbereitung: was man braucht (Hanteln, Bänder, Geräte), Übungen mit Gewicht und Tauschen, „Los geht's“.
// 2. Training: oben groß nur der aktuelle Satz (wie auf der Uhr) bzw. die Pause danach; Paare im Wechsel.
//    Darunter (runterscrollen) die Übersicht aller Übungen, dort lässt sich auch alles abhaken und ändern.
// Ende mit Anstrengung. Gleiche Ereignisse wie die Uhr, Abgleich über den Server.
import { BANDS, EX } from "../data.js";
import { el, fmtLoad } from "../lib.js";
import {
  addEvent, allEvents, beginRun, decodeLoad, discardRun, dropRun, encodeLoad, endedElsewhere, EV, finishRun, plan,
  pushRun, state,
} from "../run.js";
import { TYPES } from "./heute.js";
import { figure, showInfo } from "../info.js";

const BLOCK = { warm: "Aufwärmen", main: "Hauptteil", posture: "Haltung", extra: "Extra", cardio: "Walking Pad" };
const MODE = { kurz: "Kurz", normal: "Normal", lang: "Lang" };
const RIR = [[0, "0"], [1, "1–2"], [2, "3+"]];
const RPE = ["sehr leicht", "leicht", "mittel", "schwer", "sehr schwer"];

// ---------- Ton, Vibration, Bildschirm anlassen ----------
let audio;
function beep(times = 1) {
  try {
    audio ??= new AudioContext();
    for (let i = 0; i < times; i++) {
      const o = audio.createOscillator(), g = audio.createGain();
      o.frequency.value = 880;
      g.gain.value = 0.2;
      o.connect(g).connect(audio.destination);
      const t = audio.currentTime + i * 0.3;
      o.start(t);
      o.stop(t + 0.18);
    }
  } catch { /* kein Ton möglich */ }
  navigator.vibrate?.(times > 1 ? [200, 100, 200] : 200);
}
let wake;
async function keepAwake(on) {
  try {
    if (on && !wake && "wakeLock" in navigator) wake = await navigator.wakeLock.request("screen");
    if (!on && wake) { await wake.release(); wake = null; }
  } catch { /* egal */ }
}

const clock = (sec) => `${Math.floor(Math.max(0, sec) / 60)}:${String(Math.max(0, sec) % 60).padStart(2, "0")}`;

const CHECK = () => {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  s.setAttribute("viewBox", "0 0 24 24");
  const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
  p.setAttribute("d", "M5 12l5 5 9-10");
  s.append(p);
  return s;
};

export function training(root, top, r, onDone) {
  const { seq, n } = plan(r);
  const items = r.preload.items;
  let st = state(r);
  const draft = {}; // eingegebene, noch nicht abgehakte Werte: "i.j" → Zahl
  let rpe = 3;
  let rest = null; // { end, next, from, after }
  let timer = null; // Zeitübung: { i, j, end, start, phase, max, target }
  let askRir = null; // Item, nach dessen letztem Satz „Wie viele wären noch gegangen?“ kommt
  let alive = true, syncing = false, again = false, soon = null, lastSync = 0, loop = null, poll = null;
  let focusSeen = true; // großer Bereich oben sichtbar? Sonst Pausenleiste unten

  // Kopfband (Einheit, Zeit, Sätze) und Pausenleiste bleiben beim Neuzeichnen stehen
  const total = n.reduce((a, b) => a + b, 0);
  const since = el("span");
  const doneN = el("span");
  const bar = el("i");
  const withWatch = el("span");
  const live = el("div", {},
    el("div", { class: "wrap live" },
      el("div", {}, el("div", { class: "lbl" }, `${MODE[r.mode]} · `, since, withWatch),
        el("h1", { style: `color:${TYPES[r.type][1]}` }, TYPES[r.type][0])),
      el("div", { style: "text-align:right" }, el("div", { class: "big", style: "font-size:52px" }, doneN, el("small", {}, ` / ${total}`)),
        el("div", { class: "lbl" }, "Sätze"))),
    el("div", { class: "wrap", style: "padding-bottom:16px" }, el("div", { class: "prog" }, bar)));
  top.replaceChildren(live);
  const restBar = el("div", { class: "rest wrap", hidden: true });
  const body = el("div");
  root.replaceChildren(body, restBar);
  const seen = new IntersectionObserver(([e]) => { focusSeen = e.isIntersecting; update(); }, { threshold: 0.15 });

  const exOf = (i, j) => {
    const it = items[i];
    if (st.alt[i] >= 0) return it.alts[st.alt[i]].ex;
    return it.sets[j]?.ex ?? it.ex;
  };
  const range = (i, j) => {
    const it = items[i];
    if (st.alt[i] >= 0) return it.alts[st.alt[i]].sets[0];
    return it.sets[j];
  };
  const plannedLoad = (i) => {
    const it = items[i];
    return st.alt[i] >= 0 ? it.alts[st.alt[i]].sets[0].load : it.sets[n[i] - 1].load;
  };
  const curLoad = (i) => {
    const p = plannedLoad(i);
    return st.load[i] !== undefined && p != null ? decodeLoad(st.load[i]) : p;
  };
  const doneCount = () => st.val.reduce((s, v) => s + v.filter((x) => x != null).length, 0);
  const order = [...new Set(seq.map((s) => s.item))];
  /** Übungen, die mit Item i im Wechsel laufen (gleiche Gruppe im Hauptteil/Extra). */
  const mates = (i) => ["main", "extra"].includes(items[i].block)
    ? order.filter((k) => k !== i && items[k].group === items[i].group).map((k) => EX[exOf(k, 0)].short)
    : [];
  const rackOf = (i, j) => (j === 0 && items[i].rack && st.alt[i] < 0 ? items[i].rack : null);
  const unitOf = (ex) => (ex.kind === "time" ? "Sekunden" : ex.kind === "cardio" ? "Minuten" : ex.perSide ? "Wdh je Seite" : "Wdh");

  function prefill(i, j) {
    const key = `${i}.${j}`;
    if (draft[key] != null) return draft[key];
    if (st.val[i][j] != null) return st.val[i][j];
    const s = range(i, j);
    if (j > 0 && exOf(i, j - 1) === exOf(i, j) && st.val[i][j - 1] > 0) return st.val[i][j - 1];
    if (s.max) return s.hi || 30;
    const t = items[i].target;
    if (st.alt[i] < 0 && t >= s.lo && t <= s.hi) return t;
    return s.lo;
  }

  function emit(type, i, j, val) {
    addEvent(r, type, i, j, val);
    st = state(r);
    if (!r.prep) later();
  }

  /** Nächster offener Satz im Ablauf (wie auf der Uhr). */
  const current = () => seq.find((s) => st.val[s.item][s.set] === undefined) ?? null;
  function nextOpen(fromIdx) {
    for (let k = fromIdx + 1; k < seq.length; k++) if (st.val[seq[k].item][seq[k].set] === undefined) return seq[k];
    return current();
  }

  function tick(i, j, value) {
    emit(EV.SET, i, j, value);
    delete draft[`${i}.${j}`];
    const idx = seq.findIndex((s) => s.item === i && s.set === j);
    const nx = nextOpen(idx);
    if (nx && seq[idx].rest > 0) rest = { end: Date.now() + seq[idx].rest * 1000, next: nx, warned: false, from: Math.floor(Date.now() / 1000) };
    else rest = null;
    const it = items[i];
    if (it.progress && EX[exOf(i, j)].kind === "reps" && j === n[i] - 1 && st.rir[i] == null) askRir = i;
    draw();
  }
  function skip(i, j) {
    emit(EV.SKIP, i, j, 0);
    if (timer && timer.i === i && timer.j === j) timer = null;
    rest = null;
    draw();
  }

  // ---------- Bausteine ----------
  function loadRow(i) {
    const l = curLoad(i);
    const exId = st.alt[i] >= 0 ? items[i].alts[st.alt[i]].ex : items[i].ex;
    const steps = EX[exId].db && r.db?.[EX[exId].db]; // Kurzhanteln: nur echte Stufen
    if (l == null) return null;
    const set = (x) => { emit(EV.LOAD, i, 0, encodeLoad(x)); draw(); };
    if (typeof l === "string") {
      return el("div", { class: "loadrow" }, el("span", { class: "muted small" }, "Band"),
        el("select", { onchange: (e) => set(e.target.value) }, BANDS.map((b) => el("option", { value: b, selected: b === l }, b))));
    }
    const stp = r.step || 2;
    const move = (d) => {
      if (!steps) return Math.max(0, Math.round((l + d * stp) * 100) / 100);
      const k = steps.findIndex((v) => v >= l - 0.005);
      const at = k < 0 ? steps.length - 1 : steps[k] > l + 0.005 && d > 0 ? k - 1 : k;
      return steps[Math.max(0, Math.min(steps.length - 1, at + d))];
    };
    return el("div", { class: "loadrow" }, el("span", { class: "muted small" }, "Gewicht"),
      el("button", { class: "pm", type: "button", "aria-label": "leichter", onclick: () => set(move(-1)) }, "−"),
      el("b", { class: "loadval" }, fmtLoad(l)),
      el("button", { class: "pm", type: "button", "aria-label": "schwerer", onclick: () => set(move(1)) }, "+"));
  }

  const swapSelect = (i) => items[i].alts.length
    ? el("label", { class: "swap" }, "Tauschen",
      el("select", {
        onchange: (e) => { emit(EV.ALT, i, 0, Number(e.target.value)); draw(); },
      }, [[-1, "wie geplant"], ...items[i].alts.map((a, k) => [k, EX[a.ex].short])].map(([v, label]) =>
        el("option", { value: v, selected: v === st.alt[i] }, label))))
    : null;

  function targetText(i, j) {
    const ex = EX[exOf(i, j)];
    const s = range(i, j);
    const unit = ex.kind === "time" ? " s" : ex.kind === "cardio" ? " Min" : "";
    let t = s.max ? "so viele wie möglich" : s.lo === s.hi ? `${s.lo}${unit}` : `${s.lo}–${s.hi}${unit}`;
    if (st.alt[i] < 0 && !s.max && s.lo < s.hi && items[i].target >= s.lo && items[i].target <= s.hi) t += ` · Ziel ${items[i].target}`;
    return t;
  }
  function setLabel(i, j) {
    if (items[i].sets[j]?.max && items[i].ladder === "pullup" && st.alt[i] < 0) return "frei, so viele wie möglich";
    if (items[i].sets[j]?.ex === "z_band_pull" && st.alt[i] < 0) return `mit Band ${items[i].sets[j].load}`;
    return null;
  }

  /** Was man heute braucht – aus den Übungen der gewählten Stufe (mit Tauschen und Lasten). */
  function needs() {
    const tools = new Set(), bands = new Set(), racks = [];
    let db = false;
    for (const i of order) {
      const it = items[i];
      const ids = st.alt[i] >= 0 ? [it.alts[st.alt[i]].ex] : it.sets.slice(0, n[i]).map((s) => s.ex ?? it.ex);
      for (const id of ids) {
        const eq = EX[id].equipment ?? "";
        for (const t of ["PowerTower", "Matte", "Walking Pad"]) if (eq.includes(t)) tools.add(t);
        if (EX[id].db) db = true;
      }
      const loads = st.alt[i] >= 0 ? [curLoad(i)] : [...it.sets.slice(0, n[i]).map((s) => s.load), curLoad(i)];
      for (const l of loads) if (typeof l === "string") bands.add(l);
      if (it.rack && st.alt[i] < 0) racks.push(it.rack);
    }
    const li = [];
    if (db) {
      li.push(el("li", {}, el("b", {}, "Kurzhanteln"),
        racks.length ? el("div", {}, racks[0].replace(/^Hanteln: /, "")) : null,
        racks.slice(1).map((x) => el("div", { class: "muted small" }, `Später: ${x}`))));
    }
    if (bands.size) {
      const list = BANDS.filter((b) => bands.has(b));
      li.push(el("li", {}, el("b", {}, list.length > 1 ? "Bänder" : "Band"), " ",
        list.map((b) => el("span", { class: `band b-${BANDS.indexOf(b)}` }, b))));
    }
    for (const t of tools) li.push(el("li", {}, el("b", {}, t)));
    return el("div", { class: "card" }, el("h2", {}, "Das brauchst du"),
      li.length ? el("ul", { class: "needs" }, li) : el("p", { class: "muted" }, "Nichts – nur dich."));
  }

  // ---------- Übersicht: eine Karte je Übung ----------
  function setRow(i, j) {
    const ex = EX[exOf(i, j)];
    const v = st.val[i][j];
    const done = v != null;
    const s = range(i, j);
    const unit = ex.kind === "time" ? "s" : ex.kind === "cardio" ? "Min" : "Wdh";
    const input = el("input", {
      type: "number", inputmode: "numeric", min: 0, max: 999, value: prefill(i, j), "aria-label": `Satz ${j + 1}`,
      onchange: () => {
        const x = Math.max(0, Math.round(Number(input.value) || 0));
        if (done) emit(EV.SET, i, j, x); else draft[`${i}.${j}`] = x;
      },
    });
    const step = (d) => el("button", {
      class: "pm", type: "button",
      onclick: () => {
        const x = Math.max(0, (Number(input.value) || 0) + d);
        input.value = x;
        if (done) emit(EV.SET, i, j, x); else draft[`${i}.${j}`] = x;
      },
    }, d > 0 ? "+" : "−");
    const d = ex.kind === "time" ? 5 : 1;
    const label = [setLabel(i, j), v === null ? "ausgelassen" : null].filter(Boolean);

    let timerBtn = null;
    if (ex.kind === "time" && !done) {
      const running = timer && timer.i === i && timer.j === j;
      timerBtn = el("button", {
        class: `secondary small-btn timer${running ? " on" : ""}`, type: "button", "data-timer": `${i}.${j}`,
        onclick: () => (running ? stopTimer() : startTimer(i, j, Number(input.value) || s.lo)),
      }, running ? "Stopp" : (s.max ? "Start (hochzählen)" : "Timer"));
    }

    return el("div", { class: `setw${v === null ? " skipped" : ""}` },
      label.length ? el("div", { class: "setlbl" }, label.join(" · ")) : null,
      el("div", { class: "set" },
        el("span", { class: "n" }, String(j + 1)),
        step(-d),
        el("div", { class: "fld" }, input, el("span", {}, unit)),
        step(d),
        el("button", {
          class: `chk${done ? " on" : ""}`, type: "button", "aria-label": `Satz ${j + 1} erledigt`,
          onclick: () => {
            if (done) { emit(EV.SKIP, i, j, 0); draw(); }
            else tick(i, j, Math.max(0, Math.round(Number(input.value) || 0)));
          },
        }, CHECK()),
      ),
      timerBtn,
    );
  }

  function itemCard(i, prep = false) {
    const it = items[i];
    const exId = st.alt[i] >= 0 ? it.alts[st.alt[i]].ex : it.ex;
    const ex = EX[exId];
    const allDone = !prep && st.val[i].slice(0, n[i]).every((v) => v !== undefined);
    const showRir = !prep && it.progress && ex.kind === "reps" && st.val[i][n[i] - 1] != null;
    const pair = mates(i);
    const now = !prep && current()?.item === i;

    return el("div", { class: `ex${allDone ? " done" : ""}${now ? " now" : ""}` },
      it.rack && st.alt[i] < 0 ? el("div", { class: "rack" }, it.rack) : null,
      el("div", { class: "exh" },
        el("button", { class: "mini", type: "button", "aria-label": `Anleitung ${ex.name ?? ex.short}`, onclick: () => showInfo(exId) }, figure(exId)),
        el("div", {},
          el("h3", {}, el("button", { class: "link", type: "button", onclick: () => showInfo(exId) }, ex.name ?? ex.short)),
          el("div", { class: "tgt" }, `${n[i]} × ${targetText(i, n[i] - 1)}${ex.perSide ? " je Seite" : ""}${it.optional ? " · freiwillig" : ""}`),
          pair.length ? el("div", { class: "pair" }, `im Wechsel mit ${pair.join(", ")}`) : null)),
      prep ? null : el("div", { class: "hint" }, ex.cue),
      loadRow(i),
      prep ? null : Array.from({ length: n[i] }, (_, j) => setRow(i, j)),
      showRir ? el("div", { class: "rir" }, el("span", { class: "small" }, "Wie viele wären noch gegangen?"),
        el("div", { class: "seg" }, RIR.map(([v, label]) => el("button", {
          class: st.rir[i] === v ? "on" : null, type: "button",
          onclick: () => { emit(EV.RIR, i, 0, v); if (askRir === i) askRir = null; draw(); },
        }, label)))) : null,
      el("div", { class: "exbar" },
        el("button", { class: "secondary small-btn", type: "button", onclick: () => showInfo(exId) }, "Anleitung"),
        swapSelect(i)),
    );
  }

  function overview(prep = false) {
    const kids = [];
    let block = null;
    for (const i of order) {
      if (items[i].block !== block) {
        block = items[i].block;
        const pair = block === "main" ? " · Paare im Wechsel" : "";
        kids.push(el("div", { class: "blk big-blk" }, BLOCK[block] + pair));
      }
      kids.push(itemCard(i, prep));
    }
    return kids;
  }

  function finishCard() {
    const out = el("div", { class: "msg" });
    const btn = el("button", {
      type: "button", class: "acc wide",
      onclick: async () => {
        const empty = doneCount() === 0;
        if (empty && !confirm("Noch kein Satz geschafft. Die Einheit wird verworfen. Trotzdem beenden?")) return;
        btn.disabled = true;
        out.textContent = "Speichere …";
        try {
          stop();
          showResult(await finishRun(r, rpe));
        } catch (e) {
          out.textContent = e.message;
          out.classList.add("err");
        }
      },
    }, "Einheit beenden");
    return el("div", { class: "card" },
      el("h2", {}, "Fertig?"),
      el("div", { class: "small", style: "margin-bottom:6px" }, "Wie anstrengend war's? ", el("span", { class: "muted" }, RPE[rpe - 1])),
      el("div", { class: "rate" }, [1, 2, 3, 4, 5].map((v) => el("button", {
        class: rpe === v ? "on" : null, type: "button", onclick: () => { rpe = v; draw(); },
      }, String(v)))),
      btn, out,
      el("button", {
        class: "secondary small-btn center", type: "button",
        onclick: () => {
          if (!confirm("Einheit verwerfen? Nichts davon wird gespeichert.")) return;
          stop(); discardRun(r); onDone();
        },
      }, "Verwerfen"),
    );
  }

  function showResult(res, elsewhere = false) {
    top.replaceChildren();
    restBar.hidden = true;
    let content;
    if (res.discarded) content = el("p", {}, "Die Einheit wurde auf einem anderen Gerät verworfen.");
    else if (res.queued) content = el("p", {}, "Keine Verbindung. Die Einheit ist auf diesem Gerät gespeichert und wird beim nächsten Öffnen übertragen.");
    else if (!res.saved) content = el("p", {}, "Kein Satz geschafft – die Einheit wurde verworfen und zählt nicht.");
    else content = [el("p", {}, "Gut gemacht!"), el("h3", {}, "Fürs nächste Mal"),
      res.ups.length ? el("ul", { class: "ups" }, res.ups.map((u) => el("li", { class: /leichter|mehr Hilfe|wieder mit Band/.test(u) ? "dn" : null }, u)))
        : el("p", { class: "muted" }, "Alles bleibt gleich – weiter so.")];
    const title = res.discarded ? "Verworfen" : res.queued ? "Gespeichert (offline)" : elsewhere ? "Auf der Uhr beendet" : "Gespeichert";
    root.replaceChildren(el("div", { class: "card" }, el("h2", {}, title), content,
      el("button", { class: "acc wide", type: "button", onclick: onDone }, "Fertig")));
  }

  // ---------- Zeitübung ----------
  function startTimer(i, j, target) {
    const ex = EX[exOf(i, j)];
    const s = range(i, j);
    timer = { i, j, max: !!s.max, start: Date.now(), end: Date.now() + target * 1000, phase: ex.perSide && !s.max ? 1 : 2, target };
    draw();
  }
  function stopTimer() {
    const secs = timer.max
      ? Math.round((Date.now() - timer.start) / 1000)
      : Math.max(0, timer.target - Math.ceil((timer.end - Date.now()) / 1000));
    const { i, j } = timer;
    timer = null;
    tick(i, j, secs);
  }

  // ---------- Großer Bereich oben: aktueller Satz, Pause oder Frage ----------
  function stepper(get, setVal, d, unit) {
    const num = el("div", { class: "fnum" }, String(get()));
    const b = (x) => el("button", {
      class: "pm", type: "button", "aria-label": x > 0 ? "mehr" : "weniger",
      onclick: () => { setVal(Math.max(0, get() + x)); num.textContent = String(get()); },
    }, x > 0 ? "+" : "−");
    return el("div", { class: "fval" }, b(-d), el("div", {}, num, el("div", { class: "funit" }, unit)), b(d));
  }

  function focusSet(i, j) {
    const it = items[i];
    const exId = exOf(i, j);
    const ex = EX[exId];
    const s = range(i, j);
    const key = `${i}.${j}`;
    const pair = mates(i);
    const label = setLabel(i, j);
    const running = timer && timer.i === i && timer.j === j;
    const val = () => (draft[key] ?? prefill(i, j));
    const setVal = (x) => { draft[key] = x; };

    let value, main;
    if (ex.kind === "time" && running) {
      value = el("div", { class: "fval" }, el("div", {},
        el("div", { class: "fnum", "data-fclock": "" }, clock(timer.max ? 0 : timer.target)),
        el("div", { class: "funit", "data-fphase": "" }, timer.max ? "läuft – so lange wie möglich" : ex.perSide ? "Seite 1" : "läuft")));
      main = el("button", { class: "acc wide fgo", type: "button", onclick: stopTimer }, timer.max ? "Stopp" : "Früher stoppen");
    } else if (ex.kind === "time") {
      value = s.max ? el("div", { class: "fval" }, el("div", {}, el("div", { class: "fnum" }, s.hi ? `${s.hi} s` : "max"),
        el("div", { class: "funit" }, s.hi ? "Bestwert – schaffst du mehr?" : "so lange wie möglich")))
        : stepper(val, setVal, 5, ex.perSide ? "Sekunden je Seite" : "Sekunden");
      main = el("button", { class: "acc wide fgo", type: "button", onclick: () => startTimer(i, j, s.max ? 0 : val()) },
        s.max ? "Start (zählt hoch)" : "Start");
    } else {
      value = stepper(val, setVal, 1, unitOf(ex));
      main = el("button", { class: "acc wide fgo", type: "button", onclick: () => tick(i, j, val()) }, CHECK(), "Geschafft");
    }

    return el("section", { class: "focus" },
      el("div", { class: "fx-top" }, el("span", {}, BLOCK[it.block]),
        pair.length ? el("span", { class: "pairtag" }, `im Wechsel mit ${pair.join(", ")}`) : null),
      rackOf(i, j) ? el("div", { class: "rack" }, rackOf(i, j)) : null,
      el("div", { class: "fhead" },
        el("div", {}, el("h2", {}, ex.name ?? ex.short),
          el("div", { class: "fsub" }, `Satz ${j + 1} von ${n[i]} · ${targetText(i, j)}${it.optional ? " · freiwillig" : ""}`),
          label ? el("div", { class: "fsub" }, label) : null),
        el("button", { class: "finfo", type: "button", "aria-label": `Anleitung ${ex.name ?? ex.short}`, onclick: () => showInfo(exId) }, "i")),
      loadRow(i),
      value,
      el("div", { class: "hint" }, ex.cue),
      main,
      el("div", { class: "exbar" },
        el("button", { class: "secondary small-btn", type: "button", onclick: () => skip(i, j) },
          it.optional || ex.kind === "cardio" ? "Überspringen" : "Satz auslassen"),
        swapSelect(i)),
      el("div", { class: "fmore" }, "↓ Übersicht aller Übungen"),
    );
  }

  function focusRest() {
    const nx = rest.next;
    const ex = EX[exOf(nx.item, nx.set)];
    const rack = rackOf(nx.item, nx.set);
    const left = Math.ceil((rest.end - Date.now()) / 1000);
    return el("section", { class: "focus frest" },
      el("div", { class: "fx-top" }, el("span", {}, "Pause"),
        mates(nx.item).length ? el("span", { class: "pairtag" }, `im Wechsel mit ${mates(nx.item).join(", ")}`) : null),
      el("div", { class: "fval" }, el("div", {}, el("div", { class: "fnum", "data-frest": "" }, clock(left)))),
      el("div", { class: "row fbtns" },
        el("button", { class: "secondary", type: "button", onclick: () => { rest.end -= 15000; update(); } }, "−15 s"),
        el("button", { class: "secondary", type: "button", onclick: () => { rest.end += 15000; update(); } }, "+15 s")),
      el("div", { class: "fnext" }, el("span", { class: "muted small" }, "Danach"),
        el("h3", {}, ex.name ?? ex.short),
        el("div", { class: "fsub" }, `Satz ${nx.set + 1} von ${n[nx.item]} · ${targetText(nx.item, nx.set)}`),
        rack ? el("div", { class: "rack" }, rack) : null),
      el("button", { class: "acc wide fgo", type: "button", onclick: () => { rest = null; draw(); } }, "Weiter"),
      el("div", { class: "fmore" }, "↓ Übersicht aller Übungen"),
    );
  }

  function focusRir(i) {
    const ex = EX[exOf(i, n[i] - 1)];
    return el("section", { class: "focus" },
      el("div", { class: "fx-top" }, el("span", {}, ex.short),
        rest ? el("span", { class: "pairtag" }, "Pause ", el("b", { "data-frest": "" }, "")) : null),
      el("h2", {}, "Wie viele wären noch gegangen?"),
      el("p", { class: "muted small" }, "Ehrlich schätzen. Danach richtet sich das Gewicht fürs nächste Mal."),
      el("div", { class: "frir" }, RIR.map(([v, label]) => el("button", {
        type: "button", onclick: () => { emit(EV.RIR, i, 0, v); askRir = null; draw(); },
      }, label))),
      el("button", { class: "secondary small-btn center", type: "button", onclick: () => { askRir = null; draw(); } }, "Überspringen"),
    );
  }

  function focusPanel() {
    if (askRir != null && st.rir[askRir] == null) return focusRir(askRir);
    if (rest) return focusRest();
    const cur = current();
    if (!cur) return el("section", { class: "focus" }, el("h2", {}, "Alles geschafft!"), finishCard());
    return focusSet(cur.item, cur.set);
  }

  // ---------- Zeichnen ----------
  function draw() {
    if (r.prep) return drawPrep();
    const focus = focusPanel();
    const y = window.scrollY;
    body.replaceChildren(focus, el("h2", { class: "ovh" }, "Übersicht"), ...overview(), current() ? finishCard() : null);
    window.scrollTo(0, y);
    seen.disconnect();
    seen.observe(focus);
    update();
  }

  function drawPrep() {
    top.replaceChildren(el("div", { class: "wrap live" },
      el("div", {}, el("div", { class: "lbl" }, `${MODE[r.mode]} · Vorbereitung`),
        el("h1", { style: `color:${TYPES[r.type][1]}` }, TYPES[r.type][0]))));
    const go = () => {
      beginRun(r);
      training(root, top, r, onDone);
      window.scrollTo(0, 0);
    };
    const goBtn = () => el("button", { class: "acc wide", type: "button", onclick: go }, "Los geht's");
    const y = window.scrollY;
    body.replaceChildren(
      needs(),
      goBtn(),
      el("p", { class: "note", style: "text-align:center" }, "Hier kannst du vorher noch Gewichte ändern oder Übungen tauschen."),
      ...overview(true),
      goBtn(),
      el("button", {
        class: "secondary small-btn center", type: "button",
        onclick: () => { dropRun(); onDone(); },
      }, "Abbrechen"),
    );
    window.scrollTo(0, y);
  }

  // ---------- Sekunden-Takt ----------
  function update() {
    if (!live.isConnected) { stop(); return; } // anderer Bereich gewählt
    const started = r.started * 1000;
    withWatch.textContent = r.watch ? " · mit Uhr" : "";
    since.textContent = `seit ${clock(Math.round((Date.now() - started) / 1000))}`;
    const dc = doneCount();
    doneN.textContent = String(dc);
    bar.style.width = `${total ? Math.round((dc / total) * 100) : 0}%`;

    if (rest) {
      const left = Math.ceil((rest.end - Date.now()) / 1000);
      if (left <= 10 && !rest.warned) { rest.warned = true; beep(1); }
      if (left <= 0) {
        beep(2);
        rest = null;
        draw();
        return;
      }
      for (const x of body.querySelectorAll("[data-frest]")) x.textContent = clock(left);
      const nx = rest.next;
      const dur = rest.dur ??= left;
      restBar.replaceChildren(el("div", { class: "in" },
        el("div", { class: "t" }, clock(left)),
        el("div", { class: "grow" }, el("small", {}, `Pause · danach Satz ${nx.set + 1}`), el("b", {}, EX[exOf(nx.item, nx.set)].short)),
        el("button", { type: "button", onclick: () => { rest.end -= 15000; update(); } }, "−15"),
        el("button", { type: "button", onclick: () => { rest.end += 15000; rest.dur += 15; update(); } }, "+15"),
        el("button", { type: "button", onclick: () => { rest = null; draw(); } }, "Weiter"),
        el("i", { class: "bar", style: `width:${Math.max(0, Math.min(100, (left / dur) * 100))}%` }),
      ));
    }
    restBar.hidden = !rest || focusSeen;

    if (timer) {
      const btns = body.querySelectorAll(`[data-timer="${timer.i}.${timer.j}"]`);
      const fclock = body.querySelector("[data-fclock]");
      const fphase = body.querySelector("[data-fphase]");
      if (timer.max) {
        const t = clock(Math.round((Date.now() - timer.start) / 1000));
        for (const b of btns) b.textContent = `Stopp · ${t}`;
        if (fclock) fclock.textContent = t;
      } else {
        const left = Math.ceil((timer.end - Date.now()) / 1000);
        if (left <= 0) {
          if (timer.phase === 1) { // Seitenwechsel
            beep(1);
            timer.phase = 2;
            timer.end = Date.now() + timer.target * 1000;
            if (fphase) fphase.textContent = "Seite 2";
          } else {
            beep(2);
            const { i, j, target } = timer;
            timer = null;
            tick(i, j, target);
            return;
          }
        } else {
          for (const b of btns) b.textContent = `Stopp · ${clock(left)}${timer.phase === 1 ? " · Seite 1" : ""}`;
          if (fclock) fclock.textContent = clock(left);
        }
      }
    }
  }

  // ---------- Abgleich mit der Uhr (über den Server) ----------
  // Beide Geräte schicken jeden Satz sofort. Die Pause rechnet jedes Gerät aus der Zeit des letzten Satzes,
  // darum zeigen beide denselben Countdown, egal wo abgehakt wurde.
  async function sync() {
    if (!alive || r.prep) return;
    if (syncing) { again = true; return; }
    syncing = true;
    lastSync = Date.now();
    try {
      const res = await pushRun(r);
      if (!alive) return;
      if (res.end) { stop(); showResult(endedElsewhere(res.end), true); return; }
      if (res.mode) { stop(); training(root, top, r, onDone); return; } // Uhr läuft mit anderer Stufe
      if (res.changed) { st = state(r); remoteRest(); draw(); }
    } catch { /* offline: beim nächsten Mal */ } finally {
      syncing = false;
      if (again && alive) { again = false; sync(); }
    }
  }
  function later() { clearTimeout(soon); soon = setTimeout(sync, 700); }
  function stop() {
    alive = false;
    clearInterval(loop);
    clearInterval(poll);
    clearTimeout(soon);
    seen.disconnect();
    keepAwake(false);
  }

  /** Letzter Satz kam von der Uhr: Pause von dort übernehmen, laufenden Timer für diesen Satz beenden. */
  function remoteRest() {
    const last = allEvents(r).filter((e) => e.type === EV.SET || e.type === EV.SKIP).at(-1);
    if (!last || !r.remote.includes(last) || (rest && rest.from >= last.t)) return;
    if (timer && st.val[timer.i][timer.j] !== undefined) timer = null;
    const idx = seq.findIndex((s) => s.item === last.item && s.set === last.set);
    const nx = idx >= 0 ? nextOpen(idx) : null;
    const end = (last.t + (seq[idx]?.rest ?? 0)) * 1000;
    rest = last.type === EV.SET && nx && end > Date.now() ? { end, next: nx, warned: false, from: last.t } : null;
  }

  if (r.prep) { drawPrep(); return; }

  keepAwake(true);
  document.addEventListener("visibilitychange", () => {
    if (!alive || document.visibilityState !== "visible") return;
    keepAwake(true);
    sync();
  });
  // Alle 5 s, solange die Uhr mitmacht; sonst alle 15 s (um zu merken, dass sie dazukommt)
  poll = setInterval(() => {
    if (document.visibilityState === "visible" && Date.now() - lastSync >= (r.watch ? 4500 : 14500)) sync();
  }, 1000);
  loop = setInterval(update, 500);
  draw();
  sync();
}
