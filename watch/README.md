# watch – Pebble-Watchapp (C, Plattform `emery`)

Das Training läuft komplett auf der Uhr (SPEC.md Abschnitt 3).

- `src/c/main.c` – Bildschirme und Knöpfe (ein Hauptfenster, Menüs als eigene Fenster)
- `src/c/data.c` – Vorab-Einheit lesen, Ereignisse, Speicher, Wiederaufnahme
- `src/c/testdata.h` – feste Testdaten (A mit Bouldern-Hinweis, B), **erzeugt**, nicht von Hand ändern
- `src/pkjs/index.js` – Bote zum Server (kommt in Schritt 5)

## Bauen und testen
```
pebble build
pebble install --emulator emery
pebble emu-heart-rate --emulator emery 130   # Puls simulieren
```
Testdaten neu erzeugen (nach Änderungen an Plan oder Format):
```
cd ../server && deno run scripts/watch_testdata.ts > ../watch/src/c/testdata.h
```

## Bedienung (Kurzfassung)
| Bildschirm | Hoch/Runter | Mitte | Mitte lang | Zurück |
|---|---|---|---|---|
| Heute | Kurz/Normal/Lang | Start / weiter | Menü (A/B tauschen, Bouldern, Sync) | App schließen |
| Übung | Wdh ± 1 | Satz fertig | Menü | Menü |
| Zeitübung | Ziel ± 5 s | Start / früher stoppen | Menü | Menü |
| Walking Pad | ± 1 Min | Start / fertig | überspringen | Menü |
| Pause | ± 15 s | weiter | – | Menü |
| Wdh übrig? | 3+ / 0 | 1–2 | – | überspringen |
| Ende | Anstrengung 1–5 | speichern | – | zurück ins Training |

Trainings-Menü: Last ändern, Satz überspringen, Übung überspringen, Tut weh: Alternative, Einheit beenden, Später weiter (App zu, Einheit bleibt offen).

## Speicher
Persistenter Speicher (ca. 4 KB): Vorab-Einheit (bis 2304 Bytes, Schlüssel 10–18), Ereignisse (bis 120 × 12 Bytes, Schlüssel 30–35), Zustand (Schlüssel 2). Der Stand der laufenden Einheit wird beim Start aus den Ereignissen neu berechnet. Solange es keine Verbindung gibt, werden bei voller Liste die Ereignisse alter, abgeschlossener Einheiten verworfen.
