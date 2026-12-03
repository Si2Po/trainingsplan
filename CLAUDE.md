# Trainingsplan

Persönliche Trainings-App: Die **Pebble Time 2 ist das Hauptgerät**, Web/Handy zum Einrichten, Nachlesen und – wenn gewünscht – auch zum Trainieren, Supabase rechnet und speichert, ein iOS-Kurzbefehl trägt Einheiten in Apple Health ein.

**Maßgeblich ist `SPEC.md`** (Konzept, Bildschirme, Tabellen, Reihenfolge der Schritte). Bei Widerspruch gilt die Spec; Abweichungen mit dem Nutzer klären, nicht still ändern.

## Ordner
- `server/` – Supabase. Logik-Modul in `server/supabase/functions/_shared/logic/`, später Edge Function `api` und SQL-Migrationen.
- `watch/` – Pebble-Watchapp in C (Plattform `emery`), PebbleKit JS nur als Bote.
- `web/` – HTML/CSS/JS ohne Build, GitHub Pages. Ist zugleich die Einstellungsseite der Pebble-App (`?pebble=1`, gibt den Geräte-Schlüssel per `pebblejs://close#` zurück).
  `web/data.js` ist aus dem Logik-Modul erzeugt (`cd server && node scripts/web_data.mjs`) – Übungstexte nur in `exercises.ts` pflegen.
- `alt/prototype-v2.html` – erster Prototyp. Vorbild für Aussehen der Web-App (Kopfband, Griffe, Schrift) und Quelle der Figuren (`web/fig.js`).

## Logik-Modul (`server/supabase/functions/_shared/logic/`)
- `types.ts` Typen · `exercises.ts` Übungsbibliothek · `plan.ts` Pläne A/B, Zeitstufen, Leitern, Pausen (alles als Daten) · `logic.ts` Funktionen · `logic_test.ts` Tests.
- `plates.ts` Kurzhanteln: echte Gewichtsstufen aus den Scheiben (`DUMBBELL` in `plan.ts`), Steck-Anweisungen. `assignDumbbells` in `logic.ts` wählt je Einheit höchstens ein Umstecken; Steigern = nächste echte Stufe (Schrittweite gilt nur noch für andere kg-Lasten).
- Reine Funktionen, keine Datenbank, kein Netzwerk. Einstieg: `today()`, `buildSession()`, `buildPreload()`, `evaluate()`, `kcal()`.
- Plan-Werte (Sätze, Bereiche, Startlasten, Pausen) in `plan.ts` bzw. `exercises.ts` ändern, nicht in `logic.ts`.
- Tests: `cd server && deno task test`. Ohne Deno: Logik-TS mit dem TypeScript aus VS Code übersetzen und `Deno.test` nachbilden (siehe Verlauf, `tools/vorschau/tr.cjs`). Imports mit `.ts`-Endung (Deno). Asserts aus `node:assert`.

## Server (`server/supabase/`)
- Supabase-Projekt `ooobavjqffkmwpnwfhcc` (Frankfurt), Zugriff für Claude über den MCP-Server `supabase-training` (`.mcp.json`, nur dieses Projekt).
- `migrations/` SQL (Tabellen + RLS), `functions/api/index.ts` Edge Function (dünn: Anmeldung, DB, JSON), Logik nur in `functions/_shared/logic/`.
- `logic/events.ts`: Ereignisse der Uhr → Ergebnisse (`resultsFromEvents`), Items je Stufe (`itemsForMode`), Bytes lesen (`decodeEvents`), Liste in Einheiten/Bouldern zerlegen (`splitLog`).
- Die Web-App trainiert mit denselben Ereignissen: `POST run` (während des Trainings laufend: eigene Ereignisse hin, die der Uhr zurück; FINISH/discard beendet), `POST want` (A/B tauschen). `POST finish` nur noch für alte Warteschlangen.
- **Gemeinsame Einheit (Uhr + Handy parallel):** `active_session.session.run` (pid, mode, started_at, starts[], web[], end). Uhr-Ereignisse bleiben in `active_session.events`. Beim Abschluss mischt `mergeShared` beide Listen nach Zeit (später gewinnt). Die Uhr bekommt im Sync `RUN` (Bytes, `encodeRun`) mit den Handy-Ereignissen ab `rx`. Pause rechnet jedes Gerät aus der Zeit des letzten Satzes.
- `active_session.rev`: Schreiben nur mit passender Nummer (`saveActive` + `retry`), weil Uhr und Handy gleichzeitig schreiben.
- Die Uhr spricht nur `POST sync` (Ereignis-Bytes rein; ACK, Vorab-Einheit, Änderungen raus). START-Ereignis trägt die pid (darum pid ≤ 32767).
- `api` läuft mit `verify_jwt = false` und prüft selbst: Web per Login-JWT, Uhr/Kurzbefehl per `X-Device-Token` (in der DB nur SHA-256).
- Vorab-Einheiten liegen in `active_session.session.preloads` (nach `pid`), damit `finish` auch mit einer älteren Vorab-Einheit der Uhr klappt. Vergleich mit `stable()` (jsonb ordnet Schlüssel um).
- Neue Tabellen brauchen **ausdrückliche `grant`s** (dieses Projekt vergibt keine Standardrechte) – siehe `..._grants.sql`.
- Hochladen ohne Supabase-CLI: `cd server && node scripts/bundle_api.mjs` baut `dist/api/index.ts` (eine Datei), die per MCP `deploy_edge_function` (Name `api`, `verify_jwt: false`) hochgeladen wird.

## Uhr (`watch/`)
- `src/c/main.c` Bildschirme/Knöpfe, `src/c/data.c` Format lesen, Ereignisse, Speicher, Wiederaufnahme, `src/c/comm.c` Sync. Details in `watch/README.md`.
- Ereignis-Layout (12 Bytes, `Event` in `data.h`) und `decodeEvents` in `events.ts` **immer gemeinsam ändern**.
- Byte-Format der Vorab-Einheit: `logic/watchformat.ts` (Encoder, mit Tests) und `plan_parse` in `data.c` **immer gemeinsam ändern** (Version hochzählen).
- `watch/src/c/testdata.h` ist erzeugt: `cd server && deno run scripts/watch_testdata.ts > ../watch/src/c/testdata.h`.
- Test: `pebble build && pebble install --emulator emery`, Knöpfe mit `pebble emu-button --emulator emery click select`, Bild mit `pebble screenshot --emulator emery --no-open x.png`.

## Web-App ansehen
- `sh tools/vorschau/bauen.sh <scratchpad>`: Kopie der Web-App mit erfundenen Daten (aus dem Logik-Modul) auf Port 8090, Brave headless auf 9333; `python3 cdp.py schritte.txt` macht Bildschirmfotos (Handygröße). `--screenshot` direkt hängt, die Steuerung über den Debug-Port klappt.

## Regeln
- Sprache in App und Texten: Deutsch, einfache Wörter.
- Uhr: Kurzname ≤ 18 Zeichen, Tipp (`cue`) ≤ 40 Zeichen (Tests prüfen das).
- Handgelenk: keine Übungen mit Stütz auf der flachen Hand. Wohnung: nichts Lautes, keine Sprünge.
- Pebble-Puls: Abtastrate beim Start auf 5 s, beim Beenden/Verlassen **immer** auf 0.
- PebbleKit JS unter iOS: `XMLHttpRequest`, kein `fetch`.
