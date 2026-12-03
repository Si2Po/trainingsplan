// Training in der Web-App (wie im alten Prototyp): alle Übungen auf einer Seite, Sätze abhaken,
// Pausen-Timer, Zeit-Timer, Last/Alternative ändern, „Wdh übrig?“, Beenden mit Anstrengung.
import { EX } from "../data.js";
import { el, fmtLoad } from "../lib.js";
import { addEvent, allEvents, decodeLoad, discardRun, encodeLoad, endedElsewhere, EV, finishRun, plan, pushRun, state } from "../run.js";
import { BANDS } from "../data.js";
import { TYPES } from "./heute.js";
import { figure, showInfo } from "../info.js";

const BLOCK = { warm: "Aufwärmen", main: "Hauptteil", posture: "Haltung", extra: "Extra", cardio: "Walking Pad" };
const MODE = { kurz: "Kurz", normal: "Normal", lang: "Lang" };
const RIR = [[0, "0"], [1, "1–2"], [2, "3+"]];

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
  let rest = null; // { end, next, from }
  let timer = null; // Zeitübung: { i, j, end, start, phase, max }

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
  root.replaceChildren(
    el("p", { class: "note", style: "margin-top:0" }, "Zahl eintragen, dann abhaken. Daran richtet sich das nächste Training aus."),
    body, restBar);
  keepAwake(true);
  document.addEventListener("visibilitychange", () => {
    if (!alive || document.visibilityState !== "visible") return;
    keepAwake(true);
    sync();
  });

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
    later();
  }

  function nextOpen(fromIdx) {
    for (let k = fromIdx + 1; k < seq.length; k++) if (st.val[seq[k].item][seq[k].set] === undefined) return seq[k];
    return null;
  }

  function tick(i, j, value) {
    emit(EV.SET, i, j, value);
    delete draft[`${i}.${j}`];
    const idx = seq.findIndex((s) => s.item === i && s.set === j);
    const nx = nextOpen(idx);
    if (nx && seq[idx].rest > 0) rest = { end: Date.now() + seq[idx].rest * 1000, next: nx, warned: false, from: Math.floor(Date.now() / 1000) };
    else rest = null;
    draw();
  }

  // ---------- Zeichnen ----------
  function setRow(i, j) {
    const ex = EX[exOf(i, j)];
    const v = st.val[i][j];
    const done = v != null;
    const s = range(i, j);
    const unit = ex.kind === "time" ? "s" : ex.kind === "cardio" ? "Min" : "Wdh";
    const input = el("input", {
      type: "number", inputmode: "numeric", min: 0, max: 999, value: prefill(i, j),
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
    const label = [];
    if (items[i].sets[j]?.max && items[i].ladder === "pullup") label.push("frei, so viele wie möglich");
    else if (items[i].sets[j]?.ex === "z_band_pull" && st.alt[i] < 0) label.push("mit Band");
    if (v === null) label.push("ausgelassen");

    let timerBtn = null;
    if (ex.kind === "time" && !done) {
      const running = timer && timer.i === i && timer.j === j;
      timerBtn = el("button", {
        class: `secondary small-btn timer${running ? " on" : ""}`, type: "button",
        onclick: () => {
          if (running) { // früher stoppen
            const secs = timer.max
              ? Math.round((Date.now() - timer.start) / 1000)
              : Math.max(0, timer.target - Math.ceil((timer.end - Date.now()) / 1000));
            timer = null;
            tick(i, j, secs);
            return;
          }
          const target = Number(input.value) || s.lo;
          timer = { i, j, max: !!s.max, start: Date.now(), end: Date.now() + target * 1000, phase: ex.perSide ? 1 : 2, target };
          draw();
        },
      }, running ? "Stopp" : (s.max ? "Start (hochzählen)" : "Timer"));
      timerBtn.dataset.timer = `${i}.${j}`;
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
      el("button", { class: "pm", type: "button", onclick: () => set(move(-1)) }, "−"),
      el("b", { class: "loadval" }, fmtLoad(l)),
      el("button", { class: "pm", type: "button", onclick: () => set(move(1)) }, "+"));
  }

  function itemCard(i) {
    const it = items[i];
    const exId = st.alt[i] >= 0 ? it.alts[st.alt[i]].ex : it.ex;
    const ex = EX[exId];
    const s0 = range(i, n[i] - 1);
    const unit = ex.kind === "time" ? " s" : ex.kind === "cardio" ? " Min" : "";
    let tgt = s0.max ? "so viele wie möglich" : s0.lo === s0.hi ? `${s0.lo}${unit}` : `${s0.lo}–${s0.hi}${unit}`;
    if (st.alt[i] < 0 && !s0.max && s0.lo < s0.hi && it.target >= s0.lo && it.target <= s0.hi) tgt += ` · Ziel ${it.target}`;
    const allDone = st.val[i].slice(0, n[i]).every((v) => v !== undefined);
    const askRir = it.progress && ex.kind === "reps" && st.val[i][n[i] - 1] != null;

    return el("div", { class: `ex${allDone ? " done" : ""}` },
      it.rack && st.alt[i] < 0 ? el("div", { class: "rack" }, it.rack) : null,
      el("div", { class: "exh" },
        el("button", { class: "mini", type: "button", "aria-label": `Anleitung ${ex.name}`, onclick: () => showInfo(exId) }, figure(exId)),
        el("div", {},
          el("h3", {}, el("button", { class: "link", type: "button", onclick: () => showInfo(exId) }, ex.name ?? ex.short)),
          el("div", { class: "tgt" }, `${n[i]} × ${tgt}${ex.perSide ? " je Seite" : ""}${it.optional ? " · freiwillig" : ""}`))),
      el("div", { class: "hint" }, ex.cue),
      loadRow(i),
      Array.from({ length: n[i] }, (_, j) => setRow(i, j)),
      askRir ? el("div", { class: "rir" }, el("span", { class: "small" }, "Wie viele wären noch gegangen?"),
        el("div", { class: "seg" }, RIR.map(([v, label]) => el("button", {
          class: st.rir[i] === v ? "on" : null, type: "button",
          onclick: () => { emit(EV.RIR, i, 0, v); draw(); },
        }, label)))) : null,
      el("div", { class: "exbar" },
        el("button", { class: "secondary small-btn", type: "button", onclick: () => showInfo(exId) }, "Anleitung"),
        it.alts.length ? el("label", { class: "swap" }, "Tauschen",
          el("select", {
            onchange: (e) => { emit(EV.ALT, i, 0, Number(e.target.value)); draw(); },
          }, [[-1, "wie geplant"], ...it.alts.map((a, k) => [k, EX[a.ex].short])].map(([v, label]) =>
            el("option", { value: v, selected: v === st.alt[i] }, label)))) : null,
      ),
    );
  }

  function finishCard() {
    const out = el("div", { class: "msg" });
    const btn = el("button", {
      type: "button",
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
    btn.className = "acc wide";
    return el("div", { class: "card" },
      el("h2", {}, "Fertig?"),
      el("div", { class: "small", style: "margin-bottom:6px" }, "Wie anstrengend war's? ",
        el("span", { class: "muted" }, ["sehr leicht", "leicht", "mittel", "schwer", "sehr schwer"][rpe - 1])),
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

  function draw() {
    const kids = [];
    let block = null;
    const order = [...new Set(seq.map((s) => s.item))];
    for (const i of order) {
      if (items[i].block !== block) {
        block = items[i].block;
        const pair = block === "main" ? " · Paare im Wechsel" : "";
        kids.push(el("div", { class: "blk big-blk" }, BLOCK[block] + pair));
      }
      kids.push(itemCard(i));
    }
    kids.push(finishCard());
    const y = window.scrollY;
    body.replaceChildren(...kids);
    window.scrollTo(0, y);
    update();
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
      if (left <= 0) { beep(2); rest = null; }
      else {
        const nx = rest.next;
        restBar.hidden = false;
        const dur = rest.dur ??= left;
        restBar.replaceChildren(el("div", { class: "in" },
          el("div", { class: "t" }, clock(left)),
          el("div", { class: "grow" }, el("small", {}, `Pause · danach Satz ${nx.set + 1}`), el("b", {}, EX[exOf(nx.item, nx.set)].short)),
          el("button", { type: "button", onclick: () => { rest.end -= 15000; update(); } }, "−15"),
          el("button", { type: "button", onclick: () => { rest.end += 15000; rest.dur += 15; update(); } }, "+15"),
          el("button", { type: "button", onclick: () => { rest = null; update(); } }, "Weiter"),
          el("i", { class: "bar", style: `width:${Math.max(0, Math.min(100, (left / dur) * 100))}%` }),
        ));
      }
    }
    if (!rest) restBar.hidden = true;

    if (timer) {
      const btn = body.querySelector(`[data-timer="${timer.i}.${timer.j}"]`);
      if (timer.max) {
        if (btn) btn.textContent = `Stopp · ${clock(Math.round((Date.now() - timer.start) / 1000))}`;
      } else {
        const left = Math.ceil((timer.end - Date.now()) / 1000);
        if (left <= 0) {
          if (timer.phase === 1) { // Seitenwechsel
            beep(1);
            timer.phase = 2;
            timer.end = Date.now() + timer.target * 1000;
          } else {
            beep(2);
            const { i, j, target } = timer;
            timer = null;
            tick(i, j, target);
            return;
          }
        } else if (btn) btn.textContent = `Stopp · ${clock(left)}${timer.phase === 1 ? " · Seite 1" : ""}`;
      }
    }
  }
  // ---------- Abgleich mit der Uhr (über den Server) ----------
  // Beide Geräte schicken jeden Satz sofort. Die Pause rechnet jedes Gerät aus der Zeit des letzten Satzes,
  // darum zeigen beide denselben Countdown, egal wo abgehakt wurde.
  let alive = true, syncing = false, again = false, soon = null, lastSync = 0;
  async function sync() {
    if (!alive) return;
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
  // Alle 5 s, solange die Uhr mitmacht; sonst alle 15 s (um zu merken, dass sie dazukommt)
  const poll = setInterval(() => {
    if (document.visibilityState === "visible" && Date.now() - lastSync >= (r.watch ? 4500 : 14500)) sync();
  }, 1000);
  function stop() {
    alive = false;
    clearInterval(loop);
    clearInterval(poll);
    clearTimeout(soon);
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

  const loop = setInterval(update, 500);
  draw();
  sync();
}
