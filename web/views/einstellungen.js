// Einstellungen: Körperdaten, Training, aktuelle Lasten, Leiter-Stufen, verbundene Geräte.
import { BANDS, EXERCISES, PULLUP_STAGES } from "../data.js";
import { API } from "../config.js";
import { api, el, msg } from "../lib.js";

const num = (v) => (v === "" || v == null ? undefined : Number(v));

function field(label, input, hint) {
  return el("div", { class: "field" }, el("label", {}, label), input, hint ? el("p", { class: "muted small" }, hint) : null);
}
function select(options, value) {
  return el("select", {}, options.map(([v, label]) => el("option", { value: v, selected: String(v) === String(value) }, label)));
}

const LEVELS = {
  pullup: ["Klimmzug", [[1, "1 – mit Band (dazu 1 freier Satz)"], ...[2, 3, 4].map((s) =>
    [s, `${s} – 3 × ${PULLUP_STAGES[s].lo}–${PULLUP_STAGES[s].hi} frei`])]],
  core: ["Bauch", [[1, "1 – Knee Raises"], [2, "2 – Leg Raises"]]],
  plank: ["Stütz", [[1, "1 – Plank"], [2, "2 – Seitstütz"]]],
};

export async function einstellungen(root) {
  root.append(el("p", { class: "muted" }, "Lade …"));
  const [{ settings: s, db }, { tokens }] = await Promise.all([api("profile"), api("tokens")]);
  root.replaceChildren();
  const out = el("div", { class: "msg" });

  // Körper
  const weight = el("input", { type: "number", min: 30, max: 250, step: 0.5, value: s.body.weightKg ?? "", inputmode: "decimal" });
  const height = el("input", { type: "number", min: 120, max: 230, value: s.body.heightCm ?? "", inputmode: "numeric" });
  const age = el("input", { type: "number", min: 10, max: 100, value: s.body.age ?? "", inputmode: "numeric" });
  const sex = select([["", "–"], ["m", "männlich"], ["w", "weiblich"], ["d", "divers"]], s.body.sex ?? "");

  // Training
  const goal = select([1, 2, 3, 4, 5, 6, 7].map((v) => [v, `${v} pro Woche`]), s.weekGoal);
  const rest = select([60, 75, 90, 105, 120, 135, 150].map((v) => [v, `${v} s`]), s.rest);

  // Lasten
  const loadInputs = EXERCISES.filter((e) => e.load).map((e) => {
    let cur = s.loads[e.id] ?? e.start ?? null;
    const steps = e.db && db?.[e.db];
    // Kurzhanteln: nur Gewichte, die es mit den Scheiben gibt
    if (steps && typeof cur === "number") cur = steps.reduce((b, v) => (Math.abs(v - cur) < Math.abs(b - cur) ? v : b), steps[0]);
    const input = e.load === "band"
      ? select(BANDS.map((b) => [b, b]), cur)
      : steps ? select(steps.map((v) => [v, `${String(v).replace(".", ",")} kg`]), cur)
      : el("input", { type: "number", min: 0, max: 300, step: 0.25, value: cur ?? "", inputmode: "decimal" });
    return { e, input, before: cur };
  });

  // Stufen
  const levelInputs = Object.entries(LEVELS).map(([id, [label, opts]]) => ({ id, label, input: select(opts, s.levels[id] ?? 1) }));

  const save = el("button", {
    type: "button", class: "acc",
    onclick: async () => {
      save.disabled = true;
      msg(out, "Speichere …");
      const loads = {};
      for (const { e, input, before } of loadInputs) {
        const v = e.load === "band" ? input.value : num(input.value);
        if (v !== undefined && v !== before) loads[e.id] = v;
      }
      try {
        await api("profile", {
          method: "PUT",
          body: {
            weekGoal: Number(goal.value),
            rest: Number(rest.value),
            body: { weightKg: num(weight.value), heightCm: num(height.value), age: num(age.value), sex: sex.value || undefined },
            loads,
            levels: Object.fromEntries(levelInputs.map(({ id, input }) => [id, Number(input.value)])),
          },
        });
        msg(out, "Gespeichert. Die Uhr bekommt die Änderungen beim nächsten Sync.");
      } catch (e) {
        msg(out, e.message, true);
      }
      save.disabled = false;
    },
  }, "Speichern");

  root.append(
    el("div", { class: "card" },
      el("h2", {}, "Körper"),
      field("Gewicht (kg)", weight, "Für die Kalorien-Schätzung."),
      field("Größe (cm)", height), field("Alter", age), field("Geschlecht", sex),
    ),
    el("div", { class: "card" },
      el("h2", {}, "Training"),
      field("Wochenziel", goal, "Bouldern zählt mit."),
      el("p", { class: "muted small" }, "Hanteln: Gewichte gibt es nur in den Stufen, die deine Scheiben hergeben (Stange 2,11 kg + 2,5 / 1,25 / 0,5). Gesteigert wird um eine Stufe, mit Anweisung zum Umstecken."),
      field("Pause nach einem Übungspaar", rest),
    ),
    el("details", { class: "card" },
      el("summary", {}, el("h2", { class: "inline" }, "Lasten und Stufen")),
      el("p", { class: "muted small" }, "Werden nach jeder Einheit automatisch angepasst. Hier nur ändern, wenn etwas nicht passt."),
      loadInputs.map(({ e, input }) => field(e.short, input)),
      levelInputs.map(({ label, input }) => field(label, input)),
      s.hangBest ? el("p", {}, `Dead Hang Bestwert: ${s.hangBest} s`) : null,
    ),
    el("div", { class: "sticky" }, save, out),
    health(),
    devices(tokens),
  );
}

function devices(tokens) {
  const KIND = { watch: "Uhr", shortcut: "Kurzbefehl" };
  const when = (t) => (t ? new Date(t).toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short" }) : "noch nie");
  return el("div", { class: "card" },
    el("h2", {}, "Verbundene Geräte"),
    tokens.length ? null : el("p", { class: "muted" }, "Keine."),
    tokens.map((t) => {
      const row = el("div", { class: "row" },
        el("span", {}, el("b", {}, t.name ?? KIND[t.kind]), el("br"), el("span", { class: "muted small" }, `${KIND[t.kind]} · zuletzt ${when(t.last_seen)}`)),
        el("button", {
          class: "secondary small-btn", type: "button",
          onclick: async () => {
            if (!confirm(`${t.name ?? KIND[t.kind]} trennen? Das Gerät muss danach neu verbunden werden.`)) return;
            await api("token/delete", { method: "POST", body: { id: t.id } });
            row.remove();
          },
        }, "Trennen"),
      );
      return row;
    }),
    el("p", { class: "muted small" }, "Die Uhr verbindest du in der Pebble-App: bei „Training“ auf Einstellungen tippen."),
  );
}

// Apple Health: Kurzbefehl „Training eintragen“ (SPEC 6). Schlüssel erzeugen + Anleitung zum Nachbauen.
const SHORTCUT = "Training eintragen";

function copyRow(text) {
  const input = el("input", { type: "text", readonly: true, value: text, class: "mono" });
  const btn = el("button", {
    type: "button", class: "secondary small-btn",
    onclick: async () => {
      try { await navigator.clipboard.writeText(text); } catch { input.select(); document.execCommand("copy"); }
      btn.textContent = "Kopiert ✓";
      setTimeout(() => (btn.textContent = "Kopieren"), 1500);
    },
  }, "Kopieren");
  return el("div", { class: "copyrow" }, input, btn);
}

function health() {
  const keyBox = el("div", {});
  const make = el("button", {
    type: "button", class: "acc",
    onclick: async () => {
      make.disabled = true;
      try {
        const { token } = await api("token", { method: "POST", body: { kind: "shortcut", name: "Kurzbefehl" } });
        keyBox.replaceChildren(
          el("p", { class: "small" }, el("b", {}, "Dein Schlüssel"), " – wird nur jetzt angezeigt. Gleich in den Kurzbefehl kopieren:"),
          copyRow(token),
        );
        make.remove();
      } catch (e) {
        msg(keyBox, e.message, true);
        make.disabled = false;
      }
    },
  }, "Schlüssel für den Kurzbefehl erstellen");

  const c = (t) => el("code", {}, t);
  return el("details", { class: "card health" },
    el("summary", {}, el("h2", { class: "inline" }, "Apple Health")),
    el("p", { class: "small" }, "Ein Kurzbefehl auf dem iPhone holt fertige Einheiten vom Server und trägt sie als Krafttraining mit Dauer und Kalorien in Health ein. Den Puls bringt die Pebble-App ohnehin mit."),
    el("h3", {}, "1. Schlüssel"),
    make, keyBox,
    el("h3", {}, "2. Kurzbefehl bauen"),
    el("p", { class: "muted small" }, "In der App Kurzbefehle: + oben rechts, Name ", c(SHORTCUT), ". Die Aktionen findest du über die Suche unten. Je nach iOS-Version heißen sie leicht anders."),
    el("ol", { class: "steps" },
      el("li", {}, el("b", {}, "Inhalte von URL abrufen"), " mit dieser Adresse:", copyRow(`${API}health/pending`),
        "Auf den Pfeil tippen → ", el("b", {}, "Header hinzufügen"), ": Schlüssel ", c("X-Device-Token"), ", Wert = dein Schlüssel aus Schritt 1."),
      el("li", {}, el("b", {}, "Mit jedem wiederholen"), " – Eingabe: ", el("i", {}, "Inhalte von URL"), "."),
      el("li", {}, "In der Wiederholung dreimal ", el("b", {}, "Wörterbuchwert abrufen"), ": Schlüssel ", c("start"), ", ", c("minutes"), " und ", c("kcal"), ". Bei allen dreien muss stehen „in ", el("b", {}, "Objekt wiederholen"), "“ – nicht „in Wörterbuchwert“."),
      el("li", {}, el("b", {}, "Training protokollieren"), " (Health), Art ", el("i", {}, "Traditionelles Krafttraining"), ": Datum = Wert ", c("start"), ", Dauer = Wert ", c("minutes"), " (Minuten), Kalorien = Wert ", c("kcal"), ", Strecke = 0 (muss ausgefüllt sein, sonst bricht der Kurzbefehl ab). Zum Einsetzen ins Feld tippen → ", el("i", {}, "Variable auswählen"), " → oben auf die passende Wörterbuchwert-Aktion tippen."),
      el("li", {}, "Noch einmal ", el("b", {}, "Wörterbuchwert abrufen"), ": Schlüssel ", c("id"), " in ", el("i", {}, "Objekt wiederholen"), "."),
      el("li", {}, el("b", {}, "Inhalte von URL abrufen"), " mit dieser Adresse:", copyRow(`${API}health/done`),
        "Pfeil → Methode ", el("b", {}, "POST"), ", derselbe Header, Anfragetext ", el("b", {}, "JSON"), " mit einem Textfeld ", c("id"), " = Wert ", c("id"), " aus Schritt 5."),
    ),
    el("p", { class: "muted small" }, "Schritte 3 bis 6 stehen alle innerhalb der Wiederholung, also vor „Wiederholung beenden“. Schritt 6 sagt dem Server „ist eingetragen“. Darum kommt keine Einheit doppelt, auch wenn der Kurzbefehl öfter läuft."),
    el("h3", {}, "3. Ausprobieren"),
    el("a", { class: "btn secondary", href: `shortcuts://run-shortcut?name=${encodeURIComponent(SHORTCUT)}` }, "Kurzbefehl jetzt ausführen"),
    el("p", { class: "muted small" }, "Dann in Health unter Trainings nachsehen: Stimmt die Startzeit? Ist die Dauer nicht 0? Zählen die Kalorien bei „Aktive Energie“ mit?"),
    el("h3", {}, "4. Jeden Abend automatisch"),
    el("p", { class: "small" }, "Kurzbefehle → Automation → + → ", el("b", {}, "Tageszeit"), " (z. B. 22:00, täglich) → ", el("b", {}, "Sofort ausführen"), " → Kurzbefehl ", c(SHORTCUT), "."),
  );
}
