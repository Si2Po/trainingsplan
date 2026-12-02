# Trainingsplan

Persönliche Trainings-App: Die **Pebble Time 2 ist das Hauptgerät**, Web/Handy zum Einrichten und Nachlesen, Supabase rechnet und speichert, ein iOS-Kurzbefehl trägt Einheiten in Apple Health ein.

**Maßgeblich ist `SPEC.md`** (Konzept, Bildschirme, Tabellen, Reihenfolge der Schritte). Bei Widerspruch gilt die Spec; Abweichungen mit dem Nutzer klären, nicht still ändern.

## Ordner
- `server/` – Supabase. Logik-Modul in `server/supabase/functions/_shared/logic/`, später Edge Function `api` und SQL-Migrationen.
- `watch/` – Pebble-Watchapp in C (Plattform `emery`), PebbleKit JS nur als Bote.
- `web/` – HTML/CSS/JS ohne Build, GitHub Pages.
- `alt/prototype-v2.html` – alter Prototyp, nur noch Textquelle für Übungsanleitungen.

## Logik-Modul (`server/supabase/functions/_shared/logic/`)
- `types.ts` Typen · `exercises.ts` Übungsbibliothek · `plan.ts` Pläne A/B, Zeitstufen, Leitern, Pausen (alles als Daten) · `logic.ts` Funktionen · `logic_test.ts` Tests.
- Reine Funktionen, keine Datenbank, kein Netzwerk. Einstieg: `today()`, `buildSession()`, `buildPreload()`, `evaluate()`, `kcal()`.
- Plan-Werte (Sätze, Bereiche, Startlasten, Pausen) in `plan.ts` bzw. `exercises.ts` ändern, nicht in `logic.ts`.
- Tests: `cd server && deno task test`. Imports mit `.ts`-Endung (Deno). Asserts aus `node:assert`.

## Uhr (`watch/`)
- `src/c/main.c` Bildschirme/Knöpfe, `src/c/data.c` Format lesen, Ereignisse, Speicher, Wiederaufnahme. Details in `watch/README.md`.
- Byte-Format der Vorab-Einheit: `logic/watchformat.ts` (Encoder, mit Tests) und `plan_parse` in `data.c` **immer gemeinsam ändern** (Version hochzählen).
- `watch/src/c/testdata.h` ist erzeugt: `cd server && deno run scripts/watch_testdata.ts > ../watch/src/c/testdata.h`.
- Test: `pebble build && pebble install --emulator emery`, Knöpfe mit `pebble emu-button --emulator emery click select`, Bild mit `pebble screenshot --emulator emery --no-open x.png`.

## Regeln
- Sprache in App und Texten: Deutsch, einfache Wörter.
- Uhr: Kurzname ≤ 18 Zeichen, Tipp (`cue`) ≤ 40 Zeichen (Tests prüfen das).
- Handgelenk: keine Übungen mit Stütz auf der flachen Hand. Wohnung: nichts Lautes, keine Sprünge.
- Pebble-Puls: Abtastrate beim Start auf 5 s, beim Beenden/Verlassen **immer** auf 0.
- PebbleKit JS unter iOS: `XMLHttpRequest`, kein `fetch`.
