# watch – Pebble-Watchapp (C, Plattform `emery`)

Das Training läuft komplett auf der Uhr (SPEC.md Abschnitt 3).

- `src/c/main.c` – Bildschirme und Knöpfe (ein Hauptfenster, Menüs als eigene Fenster)
- `src/c/data.c` – Vorab-Einheit lesen, Ereignisse, Speicher, Wiederaufnahme
- `src/c/comm.c` – Sync mit dem Handy (AppMessage)
- `src/c/testdata.h` – feste Testdaten (A mit Bouldern-Hinweis, B), **erzeugt**, nicht von Hand ändern; nur mit `TESTDATA 1` in `main.c`
- `src/pkjs/index.js` – Bote zum Server (`POST sync`), merkt sich den Geräte-Schlüssel

## Sync
Die Uhr schickt alle noch nicht bestätigten Ereignisse als Bytes (12 je Ereignis) und die pid ihrer Vorab-Einheit.
Der Server zerlegt die Liste (`splitLog`), schließt fertige Einheiten ab, trägt Bouldern ein und antwortet mit
`ACK` (bis zu dieser Nummer gespeichert), ggf. neuer Vorab-Einheit (`PLAN`) und Änderungen (`UPS`).
Wann: beim Start der App, nach „Speichern“ und Bouldern sofort, während des Trainings gesammelt alle 2 Min, im Menü „Sync“.
Ohne Verbindung bleibt alles auf der Uhr und geht beim nächsten Sync raus (doppelt senden schadet nicht).

## Uhr verbinden (Emulator)
```
cd ../web && python3 -m http.server 8080        # Einstellungsseite lokal
pebble emu-app-config --emulator emery          # öffnet sie im Browser, Schlüssel geht an PebbleKit JS
```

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
| Hanteln (vor der ersten Übung mit neuem Gewicht) | – | erledigt | – | Menü |
| Wdh übrig? | 3+ / 0 | 1–2 | – | überspringen |
| Ende | Anstrengung 1–5 | speichern | – | zurück ins Training |

Steht für eine Übung ein Steck-Text im Plan (`rack`), zeigt die Pause davor ihn schon an, damit man in der Pause umsteckt.
Last ändern bei Kurzhanteln springt durch die echten Stufen aus dem Plan (Format v2), sonst in der Schrittweite.

Trainings-Menü: Last ändern, Satz überspringen, Übung überspringen, Tut weh: Alternative, Einheit beenden, Später weiter (App zu, Einheit bleibt offen).

## Speicher
Persistenter Speicher (ca. 4 KB): Vorab-Einheit (bis 2304 Bytes, Schlüssel 10–18), Ereignisse (bis 120 × 12 Bytes, Schlüssel 30–35), Zustand inkl. bestätigter Nummer (Schlüssel 2). Der Stand der laufenden Einheit wird beim Start aus den Ereignissen neu berechnet. Bestätigte Ereignisse werden gelöscht (außer denen der laufenden Einheit). Nur wenn die Liste lange ohne Verbindung voll läuft, fallen die ältesten abgeschlossenen Einheiten weg.

## Auf die echte Uhr
`web/uhr/training.pbw` ist der aktuelle Build (nach `pebble build` aus `build/watch.pbw` kopieren). Auf dem iPhone über https://si2po.github.io/trainingsplan/uhr/training.pbw laden und mit der Pebble-App öffnen.
`package.json` hat `manifestVersion: 1`, sonst verbietet die Pebble-App dem PebbleKit JS das Netz (kein `usesPermissions`-Name dafür bekannt).
