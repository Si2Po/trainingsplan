# web – Web-App (HTML/CSS/JS ohne Build, GitHub Pages)

Live: https://si2po.github.io/trainingsplan/ (veröffentlicht per `.github/workflows/pages.yml` bei jedem Push mit Änderungen in `web/`).

- `index.html`, `app.js` – Rahmen: Anmelden, Navigation über `#heute`, `#verlauf`, `#uebungen`, `#einstellungen`
- `views/*.js` – je Bereich eine Datei; `views/training.js` ist das Training im Browser (alle Übungen auf einer Seite, Satz-Haken, Pausen-Timer)
- `run.js` – laufende Web-Einheit: gleiche Ereignisse wie die Uhr (`START`, `SET`, …), liegt in `localStorage` (`trainingsplan.run`); Beenden schickt sie an `POST finish`, ohne Netz landet sie in der Warteschlange (`trainingsplan.queue`) und wird später gesendet
- `fig.js` – Strichmännchen je Übung (aus dem ersten Prototyp), `info.js` – Info-Blatt zur Übung (Figur, So geht's, Fehler, Leichter/Schwerer)
- Aussehen wie `alt/prototype-v2.html`: dunkles Kopfband, Archivo, farbige Griffe (A orange, B blau, Bouldern gelb)
- `lib.js` – Supabase-Login, Aufrufe der Edge Function `api`, Helfer (`el()` baut Elemente, Texte nie als HTML)
- `config.js` – Supabase-URL und öffentlicher Schlüssel
- `data.js` – **erzeugt** aus dem Logik-Modul: `cd server && node scripts/web_data.mjs` (nach Änderungen an Übungen oder Plan)

Einstellungsseite der Pebble-App: `?pebble=1` zeigt nur „Uhr verbinden“ und gibt den Geräte-Schlüssel per `pebblejs://close#…` zurück (im Emulator über `return_to`).

Lokal testen: `cd web && python3 -m http.server 8080` → http://localhost:8080
