// ERZEUGT mit server/scripts/web_data.mjs aus dem Logik-Modul – nicht von Hand ändern.

export const BANDS = ["Gelb", "Rot", "Schwarz", "Lila", "Grün"];

// Übungsbibliothek. Texte aus dem alten Prototyp (alt/prototype-v2.html).
// Erzeugt einmalig per Skript, ab jetzt hier von Hand pflegen.
// short ≤ 18 Zeichen und cue ≤ 40 Zeichen (Uhr), siehe Tests.


export const EXERCISES = [
  {
    id: "w_walk",
    name: "Einlaufen auf dem Walking Pad",
    short: "Einlaufen",
    cue: "Locker starten, dann ca. 5 km/h",
    kind: "cardio",
    load: null,
    category: "warm",
    equipment: "Walking Pad",
    muscles: "Kreislauf, Beine",
    steps: [
      "Mit 3–4 km/h starten.",
      "Nach 1–2 Minuten auf etwa 5 km/h steigern.",
      "Aufrecht gehen, Arme locker mitschwingen.",
    ],
    mistakes: [
      "Nach vorn lehnen oder auf den Boden schauen.",
    ],
    easier: "Langsamer gehen.",
    harder: "Letzte Minute mit 6 km/h.",
  },
  {
    id: "w_arm",
    name: "Arm- & Schulterkreisen",
    short: "Armkreisen",
    cue: "Kleine, dann große Kreise",
    kind: "time",
    load: null,
    category: "warm",
    equipment: "—",
    muscles: "Schultern, oberer Rücken",
    steps: [
      "Aufrecht stehen, Arme seitlich ausstrecken.",
      "Je 10 kleine, dann große Kreise vorwärts und rückwärts.",
      "Zum Schluss 10× die Schultern hochziehen und nach hinten unten rollen.",
    ],
    mistakes: [
      "Ins Hohlkreuz fallen – Bauch leicht anspannen.",
    ],
    easier: "Nur Schulterrollen.",
    harder: "Gelbes Band mit gestreckten Armen über den Kopf nach hinten führen.",
  },
  {
    id: "w_wrist",
    name: "Handgelenke mobilisieren",
    short: "Handgelenke",
    cue: "Kreisen, Fäuste, sanft dehnen",
    kind: "time",
    load: null,
    category: "warm",
    equipment: "—",
    muscles: "Handgelenke, Unterarme",
    steps: [
      "Hände falten und die Handgelenke 10× in jede Richtung kreisen.",
      "10× Fäuste machen und die Finger weit spreizen.",
      "Arm nach vorn, mit der anderen Hand die Finger sanft nach unten, dann nach oben ziehen – je 15 s.",
      "Alles ohne Gewicht auf den Händen.",
    ],
    mistakes: [
      "Zu fest dehnen: Es soll leicht ziehen, nicht wehtun.",
    ],
    easier: "Nur kreisen.",
    harder: "Danach die Handgelenk-Kräftigung anhängen.",
    wrist: "Extra für deine Handgelenke – nur so weit, wie es angenehm ist.",
  },
  {
    id: "w_squat",
    name: "Kniebeugen ohne Gewicht",
    short: "Kniebeugen",
    cue: "Hüfte nach hinten, Rücken gerade",
    kind: "reps",
    load: null,
    category: "warm",
    equipment: "—",
    muscles: "Beine, Hüfte",
    steps: [
      "Füße schulterbreit, Zehen leicht nach außen.",
      "Hüfte nach hinten unten, als würdest du dich auf einen Stuhl setzen.",
      "So tief, wie es mit geradem Rücken geht, dann hochdrücken.",
    ],
    mistakes: [
      "Knie fallen nach innen.",
      "Fersen heben ab.",
    ],
    easier: "Am Tower festhalten.",
    harder: "Unten 2 s halten.",
  },
  {
    id: "z_scap",
    name: "Scapula Pulls",
    short: "Scapula Pulls",
    cue: "Arme gestreckt, Schultern runter",
    kind: "reps",
    load: null,
    category: "pull",
    equipment: "PowerTower",
    muscles: "Schulterblatt-Muskeln, unterer Trapez",
    steps: [
      "Schulterbreit an die Stange hängen, Arme gestreckt.",
      "Ohne die Arme zu beugen die Schulterblätter nach hinten unten ziehen – der Körper hebt sich ein paar Zentimeter.",
      "Kurz halten, dann kontrolliert wieder lang werden.",
    ],
    mistakes: [
      "Mit den Armen ziehen statt mit den Schulterblättern.",
      "Schwung holen.",
    ],
    easier: "Füße auf dem Tower-Fuß lassen und so Gewicht abgeben.",
    harder: "Oben 2 s halten.",
    note: "Lernt dich, beim Hängen aktive Schultern zu halten – das hilft direkt beim Bouldern.",
  },
  {
    id: "z_hang",
    name: "Dead Hang (Hängen)",
    short: "Dead Hang",
    cue: "Schultern aktiv, ruhig atmen",
    kind: "time",
    load: null,
    category: "pull",
    equipment: "PowerTower",
    muscles: "Griff, Unterarme, Schultern",
    steps: [
      "Stange schulterbreit im Obergriff greifen.",
      "Füße lösen, Arme gestreckt.",
      "Schultern leicht aktiv halten, nicht bis zu den Ohren rutschen lassen.",
      "Ruhig atmen und halten, bis es kurz vor Schluss ist.",
    ],
    mistakes: [
      "Komplett passiv in den Schultern hängen.",
      "Luft anhalten.",
    ],
    easier: "Füße leicht auf dem Tower-Fuß lassen.",
    harder: "Länger halten, später abwechselnd eine Hand kurz lösen.",
    note: "Zählt zugleich als Hängetest: Der Bestwert wird gespeichert.",
  },
  {
    id: "z_pullup",
    name: "Klimmzug (Obergriff)",
    short: "Klimmzug",
    cue: "Kinn über die Stange, langsam ab",
    kind: "reps",
    load: null,
    alts: ["z_row_band"],
    category: "pull",
    equipment: "PowerTower",
    muscles: "Latissimus, Bizeps, oberer Rücken",
    steps: [
      "Stange etwas breiter als schulterbreit greifen, Handflächen zeigen nach vorn.",
      "Aus dem gestreckten Hang zuerst die Schulterblätter nach unten ziehen.",
      "Brust Richtung Stange ziehen, bis das Kinn darüber ist.",
      "In 2–3 s bis zum gestreckten Arm ablassen.",
    ],
    mistakes: [
      "Halbe Wiederholungen ohne volles Strecken.",
      "Schwung aus den Beinen.",
    ],
    easier: "Mit Band (grün) oder nur das Ablassen üben.",
    harder: "Mehr Wiederholungen, später oben 2 s halten.",
    note: "Jeder Satz endet, wenn noch etwa eine saubere Wiederholung gehen würde.",
  },
  {
    id: "z_band_pull",
    name: "Klimmzug mit Band",
    short: "Klimmzug Band",
    cue: "Unten kurz stoppen, kein Schwung",
    kind: "reps",
    load: "band",
    start: "Lila",
    alts: ["z_row_band"],
    category: "pull",
    equipment: "PowerTower, Band",
    muscles: "Latissimus, Bizeps",
    steps: [
      "Band oben um die Stange legen und durch sich selbst ziehen (grün = viel Hilfe, lila = mittel, schwarz = wenig).",
      "Mit einem Knie oder Fuß ins Band stellen, Stange greifen.",
      "Wie beim normalen Klimmzug hochziehen und langsam ablassen.",
    ],
    mistakes: [
      "Sich unten vom Band hochschleudern lassen – unten kurz stoppen.",
    ],
    easier: "Dickeres Band.",
    harder: "Dünneres Band, bis du keins mehr brauchst.",
    note: "Für zusätzliche saubere Wiederholungen nach dem freien Satz.",
  },
  {
    id: "z_row_db",
    name: "Kurzhantel-Rudern einarmig",
    short: "KH-Rudern",
    cue: "Ellbogen Richtung Hüfte ziehen",
    kind: "reps",
    load: "kg",
    db: "single",
    perSide: true,
    start: 8.11,
    alts: ["z_row_band"],
    category: "pull",
    equipment: "Kurzhantel, PowerTower",
    muscles: "Oberer Rücken, Latissimus, Bizeps",
    steps: [
      "Mit einer Hand einen Dip-Griff des Towers greifen (Handgelenk bleibt gerade), Oberkörper vorbeugen, Rücken gerade.",
      "Die Kurzhantel hängt in der anderen Hand unter der Schulter.",
      "Ellbogen eng am Körper Richtung Hüfte ziehen.",
      "Kurz halten, langsam ablassen.",
    ],
    mistakes: [
      "Oberkörper aufdrehen, um Schwung zu holen.",
      "Rundrücken.",
    ],
    easier: "Weniger Gewicht, Oberkörper etwas aufrechter.",
    harder: "Mehr Gewicht oder oben 2 s halten.",
  },
  {
    id: "z_row_band",
    name: "Band-Rudern am Tower",
    short: "Band-Rudern",
    cue: "Schulterblätter zusammen",
    kind: "reps",
    load: "band",
    start: "Rot",
    category: "pull",
    equipment: "Band, PowerTower",
    muscles: "Oberer Rücken, Schulterblätter",
    steps: [
      "Band auf Brusthöhe um einen Tower-Pfosten legen, Griffe einhängen.",
      "Zurückgehen, bis das Band Spannung hat, Knie leicht gebeugt.",
      "Ellbogen eng am Körper nach hinten ziehen, Schulterblätter zusammen.",
      "Langsam wieder nach vorn.",
    ],
    mistakes: [
      "Schultern zu den Ohren ziehen.",
    ],
    easier: "Näher an den Tower oder dünneres Band.",
    harder: "Dickeres Band oder weiter weg.",
  },
  {
    id: "z_curl",
    name: "Hammer-Curls",
    short: "Hammer-Curls",
    cue: "Ellbogen bleiben am Körper",
    kind: "reps",
    load: "kg",
    db: "pair",
    start: 4.61,
    category: "pull",
    equipment: "Kurzhanteln",
    muscles: "Bizeps, Unterarme",
    steps: [
      "Stehen, Hanteln seitlich, Handflächen zeigen zueinander.",
      "Ellbogen bleiben am Körper, Hanteln Richtung Schultern beugen.",
      "Langsam ablassen.",
    ],
    mistakes: [
      "Schwung aus dem Rücken.",
    ],
    easier: "Abwechselnd statt gleichzeitig.",
    harder: "In 3 s ablassen.",
    wrist: "Der neutrale Griff schont das Handgelenk.",
  },
  {
    id: "d_floor",
    name: "Kurzhantel-Bodendrücken",
    short: "Bodendrücken",
    cue: "Handgelenk gerade über Ellbogen",
    kind: "reps",
    load: "kg",
    db: "pair",
    start: 5.61,
    alts: ["d_band_press"],
    category: "push",
    equipment: "Kurzhanteln, Matte",
    muscles: "Brust, Trizeps, vordere Schulter",
    steps: [
      "Auf den Rücken legen, Knie angewinkelt, Hanteln über der Brust.",
      "Neutraler Griff (Handflächen zueinander), Handgelenke gerade über den Ellbogen.",
      "Ablassen, bis die Oberarme den Boden berühren.",
      "Kraftvoll wieder hochdrücken.",
    ],
    mistakes: [
      "Handgelenke nach hinten abknicken.",
      "Ellbogen ganz seitlich abspreizen – besser etwa 45° vom Körper.",
    ],
    easier: "Weniger Gewicht.",
    harder: "Mehr Gewicht oder unten 1 s Pause.",
    wrist: "Das Handgelenk bleibt gerade – das sollte gut gehen.",
  },
  {
    id: "d_ohp",
    name: "Schulterdrücken (neutraler Griff)",
    short: "Schulterdrücken",
    cue: "Bauch fest, kein Hohlkreuz",
    kind: "reps",
    load: "kg",
    db: "pair",
    start: 4.61,
    alts: ["d_band_press"],
    category: "push",
    equipment: "Kurzhanteln",
    muscles: "Schultern, Trizeps",
    steps: [
      "Stehend oder auf einem Stuhl: Hanteln auf Schulterhöhe, Handflächen zueinander.",
      "Bauch und Po anspannen.",
      "Hanteln nach oben drücken, bis die Arme fast gestreckt sind.",
      "Langsam auf Schulterhöhe zurück.",
    ],
    mistakes: [
      "Ins Hohlkreuz ausweichen.",
    ],
    easier: "Sitzend oder einarmig im Wechsel.",
    harder: "Mehr Gewicht.",
  },
  {
    id: "d_band_press",
    name: "Band-Brustpresse",
    short: "Band-Brustpresse",
    cue: "Handgelenke bleiben gerade",
    kind: "reps",
    load: "band",
    start: "Rot",
    category: "push",
    equipment: "Band, PowerTower",
    muscles: "Brust, Trizeps",
    steps: [
      "Band auf Brusthöhe um den Tower legen, mit dem Rücken zum Tower stehen.",
      "Schrittstellung, Griffe neben der Brust, Handgelenke gerade.",
      "Nach vorn drücken, bis die Arme gestreckt sind.",
      "Kontrolliert zurück.",
    ],
    mistakes: [
      "Handgelenke abknicken lassen.",
    ],
    easier: "Dünneres Band oder näher am Tower.",
    harder: "Dickeres Band oder einarmig.",
  },
  {
    id: "d_lat",
    name: "Seitheben",
    short: "Seitheben",
    cue: "Bis Schulterhöhe, ohne Schwung",
    kind: "reps",
    load: "kg",
    db: "pair",
    start: 2.11,
    category: "push",
    equipment: "Kurzhanteln oder Band",
    muscles: "Seitliche Schulter",
    steps: [
      "Leichte Hanteln seitlich am Körper, Ellbogen minimal gebeugt.",
      "Arme seitlich bis Schulterhöhe heben.",
      "Langsam ablassen.",
    ],
    mistakes: [
      "Zu schwer und mit Schwung.",
    ],
    easier: "Gelbes Band unter den Füßen.",
    harder: "Oben 1 s halten.",
  },
  {
    id: "b_goblet",
    name: "Goblet Squat",
    short: "Goblet Squat",
    cue: "Ellbogen zwischen die Knie",
    kind: "reps",
    load: "kg",
    db: "single",
    start: 8.11,
    alts: ["b_glute"],
    category: "legs",
    equipment: "Kurzhantel",
    muscles: "Oberschenkel, Po, Rumpf",
    steps: [
      "Eine Kurzhantel senkrecht vor der Brust halten, die oberen Scheiben in beiden Handflächen.",
      "Füße etwas mehr als schulterbreit, Zehen leicht nach außen.",
      "Tief in die Hocke, Ellbogen zwischen die Knie, Rücken gerade.",
      "Über den ganzen Fuß hochdrücken.",
    ],
    mistakes: [
      "Knie fallen nach innen.",
      "Oberkörper kippt stark nach vorn.",
    ],
    easier: "Ohne Gewicht oder nur bis Stuhlhöhe.",
    harder: "Beide Hanteln oder unten 2 s halten.",
    wrist: "Die Hantel liegt in den Handflächen, das Handgelenk bleibt neutral.",
  },
  {
    id: "b_rdl",
    name: "Rumänisches Kreuzheben",
    short: "Rum. Kreuzheben",
    cue: "Hüfte nach hinten, Rücken gerade",
    kind: "reps",
    load: "kg",
    db: "pair",
    start: 8.11,
    alts: ["b_glute"],
    category: "legs",
    equipment: "Kurzhanteln",
    muscles: "Beinrückseite, Po, unterer Rücken",
    steps: [
      "Hüftbreit stehen, Hanteln vor den Oberschenkeln.",
      "Knie leicht gebeugt, Hüfte nach hinten schieben, Hanteln gleiten nah an den Beinen nach unten.",
      "Rücken bleibt gerade – runter, bis die Beinrückseite deutlich zieht (etwa Schienbeinmitte).",
      "Hüfte nach vorn schieben, oben den Po anspannen.",
    ],
    mistakes: [
      "Runder Rücken.",
      "Zu viel Kniebeuge – die Bewegung kommt aus der Hüfte.",
    ],
    easier: "Weniger tief.",
    harder: "Einbeinig.",
  },
  {
    id: "b_split",
    name: "Split Squat",
    short: "Split Squat",
    cue: "Gerade runter, über vordere Ferse",
    kind: "reps",
    load: "kg",
    db: "pair",
    perSide: true,
    start: 4.61,
    alts: ["b_wall"],
    category: "legs",
    equipment: "Kurzhanteln",
    muscles: "Oberschenkel, Po",
    steps: [
      "Großer Schritt: ein Fuß vorn, der hintere auf dem Ballen.",
      "Gerade nach unten absenken, bis das hintere Knie fast den Boden berührt.",
      "Über die vordere Ferse hochdrücken. Erst alle Wiederholungen auf einer Seite, dann wechseln.",
    ],
    mistakes: [
      "Vorderes Knie fällt nach innen.",
      "Schritt zu kurz.",
    ],
    easier: "Am Tower festhalten, ohne Gewicht.",
    harder: "Hinterer Fuß erhöht auf einem Stuhl.",
    note: "Leiser als Ausfallschritte – nichts stampft auf den Boden.",
  },
  {
    id: "b_glute",
    name: "Glute Bridge",
    short: "Glute Bridge",
    cue: "Po fest anspannen, 1 s halten",
    kind: "reps",
    load: "kg",
    db: "single",
    db2: true,
    start: 9.61,
    category: "legs",
    equipment: "Matte, Kurzhantel",
    muscles: "Po, Beinrückseite",
    steps: [
      "Rückenlage, Füße hüftbreit nah am Po.",
      "Optional eine Kurzhantel auf die Hüfte legen.",
      "Hüfte hochdrücken, bis Knie, Hüfte und Schultern eine Linie bilden, Po fest anspannen.",
      "1 s halten, langsam absenken.",
    ],
    mistakes: [
      "Ins Hohlkreuz drücken statt mit dem Po.",
    ],
    easier: "Ohne Gewicht.",
    harder: "Einbeinig.",
  },
  {
    id: "b_wall",
    name: "Wandsitzen",
    short: "Wandsitzen",
    cue: "Knie etwa 90°, ruhig atmen",
    kind: "time",
    load: null,
    category: "legs",
    equipment: "—",
    muscles: "Oberschenkel",
    steps: [
      "Rücken an die Wand, Füße einen Schritt nach vorn.",
      "Hinunterrutschen, bis die Knie etwa 90° gebeugt sind.",
      "Halten und ruhig atmen.",
    ],
    mistakes: [
      "Knie schieben weit über die Zehen.",
    ],
    easier: "Weniger tief.",
    harder: "Hantel auf die Oberschenkel.",
  },
  {
    id: "c_knee",
    name: "Knee Raises am Tower",
    short: "Knee Raises",
    cue: "Becken einrollen, kein Schwung",
    kind: "reps",
    load: null,
    alts: ["c_deadbug"],
    category: "core",
    equipment: "PowerTower",
    muscles: "Gerade Bauchmuskeln, Hüftbeuger",
    steps: [
      "Unterarme auf die Polster, Griffe fassen, Rücken ans Rückenpolster.",
      "Beine hängen gerade nach unten.",
      "Knie zur Brust ziehen und dabei das Becken leicht einrollen.",
      "Langsam ablassen, ohne zu schwingen.",
    ],
    mistakes: [
      "Schwung aus den Beinen.",
      "Nur die Beine heben, ohne das Becken einzurollen.",
    ],
    easier: "Kleinere Bewegung.",
    harder: "Gestreckte Beine (Leg Raises).",
    wrist: "Die Last liegt auf den Unterarmen, nicht auf den Händen.",
  },
  {
    id: "c_leg",
    name: "Leg Raises am Tower",
    short: "Leg Raises",
    cue: "Beine gestreckt, langsam ab",
    kind: "reps",
    load: null,
    alts: ["c_deadbug"],
    category: "core",
    equipment: "PowerTower",
    muscles: "Bauch, Hüftbeuger",
    steps: [
      "Wie bei den Knee Raises in die Polster stützen.",
      "Beine gestreckt nach vorn bis auf Hüfthöhe heben.",
      "Langsam ablassen.",
    ],
    mistakes: [
      "Hohlkreuz und Schwung.",
    ],
    easier: "Knie leicht gebeugt.",
    harder: "Oben 2 s halten.",
    wrist: "Die Last liegt auf den Unterarmen.",
  },
  {
    id: "c_plank",
    name: "Unterarmstütz (Plank)",
    short: "Plank",
    cue: "Linie von Kopf bis Ferse",
    kind: "time",
    load: null,
    alts: ["c_deadbug"],
    category: "core",
    equipment: "Matte",
    muscles: "Ganzer Rumpf",
    steps: [
      "Auf Unterarme und Zehen stützen, Ellbogen unter den Schultern.",
      "Von Kopf bis Ferse eine Linie, Bauch und Po fest.",
      "Ruhig weiteratmen.",
    ],
    mistakes: [
      "Hüfte hängt durch oder ragt hoch.",
    ],
    easier: "Auf den Knien.",
    harder: "Abwechselnd ein Bein anheben.",
    wrist: "Auf den Unterarmen – keine Last auf den Handgelenken.",
  },
  {
    id: "c_side",
    name: "Seitstütz",
    short: "Seitstütz",
    cue: "Hüfte oben, Körper gerade",
    kind: "time",
    load: null,
    perSide: true,
    alts: ["c_deadbug"],
    category: "core",
    equipment: "Matte",
    muscles: "Seitliche Bauchmuskeln",
    steps: [
      "Seitlich auf einen Unterarm stützen, Ellbogen unter der Schulter.",
      "Hüfte anheben, Körper gerade.",
      "Halten, dann Seite wechseln.",
    ],
    mistakes: [
      "Hüfte sackt ab.",
    ],
    easier: "Unteres Knie bleibt am Boden.",
    harder: "Oberes Bein anheben.",
  },
  {
    id: "c_deadbug",
    name: "Dead Bug",
    short: "Dead Bug",
    cue: "Unterer Rücken bleibt am Boden",
    kind: "reps",
    load: null,
    perSide: true,
    category: "core",
    equipment: "Matte",
    muscles: "Tiefe Bauchmuskeln",
    steps: [
      "Rückenlage, Arme zur Decke, Knie 90° über der Hüfte.",
      "Unteren Rücken in den Boden drücken.",
      "Langsam gegengleich einen Arm nach hinten und ein Bein nach vorn strecken.",
      "Zurück, Seite wechseln.",
    ],
    mistakes: [
      "Der untere Rücken hebt ab.",
    ],
    easier: "Nur die Beine bewegen.",
    harder: "Leichte Hantel in den Händen.",
  },
  {
    id: "h_pullapart",
    name: "Band Pull-Apart",
    short: "Pull-Apart",
    cue: "Schultern bleiben unten",
    kind: "reps",
    load: "band",
    start: "Gelb",
    alts: ["h_facepull"],
    category: "posture",
    equipment: "Band",
    muscles: "Hintere Schulter, Schulterblätter",
    steps: [
      "Gelbes oder rotes Band schulterbreit vor der Brust greifen, Arme gestreckt.",
      "Band auseinanderziehen, bis es die Brust berührt, Schulterblätter zusammen.",
      "Langsam zurück.",
    ],
    mistakes: [
      "Schultern hochziehen.",
    ],
    easier: "Breiter greifen.",
    harder: "Enger greifen oder rotes Band.",
    note: "Geht auch zwischendurch am Schreibtisch.",
  },
  {
    id: "h_facepull",
    name: "Face Pull",
    short: "Face Pull",
    cue: "Ellbogen hoch und nach außen",
    kind: "reps",
    load: "band",
    start: "Rot",
    alts: ["h_pullapart"],
    category: "posture",
    equipment: "Band, PowerTower",
    muscles: "Hintere Schulter, Rotatoren",
    steps: [
      "Band auf Kopfhöhe am Tower befestigen, beide Enden greifen.",
      "Zum Gesicht ziehen, Ellbogen hoch und nach außen, Hände enden neben den Ohren.",
      "Kurz halten, langsam zurück.",
    ],
    mistakes: [
      "Mit dem ganzen Körper nach hinten lehnen.",
    ],
    easier: "Gelbes Band.",
    harder: "Rotes Band, 2 s halten.",
  },
  {
    id: "h_extrot",
    name: "Außenrotation mit Band",
    short: "Außenrotation",
    cue: "Ellbogen fest am Körper",
    kind: "reps",
    load: "band",
    perSide: true,
    start: "Gelb",
    category: "posture",
    equipment: "Band, PowerTower",
    muscles: "Rotatorenmanschette",
    steps: [
      "Gelbes Band auf Ellbogenhöhe befestigen, seitlich dazu stehen.",
      "Ellbogen 90° gebeugt fest am Körper (ein Handtuch dazwischen klemmen).",
      "Unterarm nach außen drehen, langsam zurück.",
    ],
    mistakes: [
      "Der Ellbogen löst sich vom Körper.",
    ],
    easier: "Weniger Spannung.",
    harder: "Rotes Band.",
    note: "Schützt die Schultern – wichtig fürs Bouldern.",
  },
  {
    id: "h_hipflex",
    name: "Hüftbeuger-Dehnung",
    short: "Hüftbeuger dehnen",
    cue: "Po fest, Becken nach vorn",
    kind: "time",
    load: null,
    perSide: true,
    category: "posture",
    equipment: "Matte",
    muscles: "Hüftbeuger, vordere Oberschenkel",
    steps: [
      "Halbkniestand: ein Knie auf der Matte, der andere Fuß vorn.",
      "Po anspannen und das Becken leicht nach vorn schieben, bis es vorne an der Hüfte zieht.",
      "Oberkörper aufrecht, ruhig atmen, dann Seite wechseln.",
    ],
    mistakes: [
      "Ins Hohlkreuz fallen.",
    ],
    easier: "Kürzerer Schritt.",
    harder: "Den Arm derselben Seite nach oben strecken.",
    note: "Das wichtigste Gegenmittel zum vielen Sitzen.",
  },
  {
    id: "h_tspine",
    name: "Open Book (Brustwirbelsäule)",
    short: "Open Book",
    cue: "Knie bleiben zusammen",
    kind: "reps",
    load: null,
    perSide: true,
    category: "posture",
    equipment: "Matte",
    muscles: "Brustwirbelsäule, Brust",
    steps: [
      "Seitlage, Knie 90° angewinkelt übereinander, Arme vor dir gestreckt.",
      "Den oberen Arm im Bogen zur anderen Seite öffnen, der Blick folgt der Hand.",
      "Knie bleiben zusammen. 2 s halten, zurück.",
    ],
    mistakes: [
      "Die Knie rutschen auseinander.",
    ],
    easier: "Nur so weit, wie es leicht geht.",
    harder: "Am Ende tief ausatmen und 5 s halten.",
  },
  {
    id: "k_walk",
    name: "Zügig gehen",
    short: "Walking Pad",
    cue: "Zügig: sprechen ja, singen nein",
    kind: "cardio",
    load: null,
    category: "cardio",
    equipment: "Walking Pad",
    muscles: "Herz-Kreislauf",
    steps: [
      "Mit 4 km/h starten, nach 2 Minuten auf 5,5–6 km/h.",
      "Das Tempo passt, wenn du noch sprechen, aber nicht mehr singen könntest.",
      "Aufrecht gehen, Arme mitschwingen.",
      "Die letzten 2 Minuten locker auslaufen.",
    ],
    mistakes: [
      "Am Bügel festhalten und nach vorn lehnen.",
    ],
    easier: "5 km/h.",
    harder: "Intervalle mit Joggen.",
  },
];

export const EX = Object.fromEntries(
  EXERCISES.map((e) => [e.id, e]),
);

// Pläne A/B, Zeitstufen und Leitern als Daten (Spec 2.1–2.3).



const WARM_COMMON = [
  { key: "w_wrist", ex: "w_wrist", block: "warm", group: 1, sets: 1, lo: 60, hi: 60 },
  { key: "w_arm", ex: "w_arm", block: "warm", group: 2, sets: 1, lo: 60, hi: 60 },
];

/** Nur bei „Lang“, ganz vorne. */
export const WARM_WALK = {
  key: "w_walk", ex: "w_walk", block: "warm", group: 0, sets: 1, lo: 5, hi: 5,
};

export const PLANS = {
  A: [
    ...WARM_COMMON,
    { key: "z_scap", ex: "z_scap", block: "warm", group: 3, sets: 2, lo: 8, hi: 8 },
    // Paar 1
    { key: "b_goblet", ex: "b_goblet", block: "main", group: 10, sets: 3, lo: 8, hi: 12, progress: true },
    { key: "pullup", ladder: "pullup", block: "main", group: 10, sets: 3, lo: 0, hi: 0, progress: true },
    // Paar 2
    { key: "d_floor", ex: "d_floor", block: "main", group: 11, sets: 3, lo: 8, hi: 12, progress: true },
    { key: "b_rdl", ex: "b_rdl", block: "main", group: 11, sets: 3, lo: 8, hi: 12, progress: true },
    // Paar 3
    { key: "core", ladder: "core", block: "main", group: 12, sets: 3, lo: 0, hi: 0, progress: true },
    { key: "h_facepull", ex: "h_facepull", block: "main", group: 12, sets: 2, lo: 12, hi: 15, progress: true },
    // Haltung
    { key: "h_hipflex", ex: "h_hipflex", block: "posture", group: 20, sets: 2, lo: 30, hi: 30 },
    // Lang-Paar
    { key: "z_curl", ex: "z_curl", block: "extra", group: 30, sets: 2, lo: 10, hi: 12, progress: true },
    { key: "hang", ladder: "hang", block: "extra", group: 30, sets: 2, lo: 0, hi: 0, progress: true },
  ],
  B: [
    ...WARM_COMMON,
    { key: "w_squat", ex: "w_squat", block: "warm", group: 3, sets: 1, lo: 10, hi: 10 },
    // Paar 1
    { key: "b_split", ex: "b_split", block: "main", group: 10, sets: 3, lo: 8, hi: 10, progress: true },
    { key: "z_row_db", ex: "z_row_db", block: "main", group: 10, sets: 3, lo: 8, hi: 12, progress: true },
    // Paar 2
    { key: "d_ohp", ex: "d_ohp", block: "main", group: 11, sets: 3, lo: 8, hi: 12, progress: true },
    { key: "b_glute", ex: "b_glute", block: "main", group: 11, sets: 3, lo: 10, hi: 15, progress: true },
    // Paar 3
    { key: "plank", ladder: "plank", block: "main", group: 12, sets: 3, lo: 0, hi: 0, progress: true },
    { key: "h_pullapart", ex: "h_pullapart", block: "main", group: 12, sets: 2, lo: 15, hi: 20, progress: true },
    // Haltung (abwechselnd)
    { key: "h_tspine", ex: "h_tspine", block: "posture", group: 20, sets: 2, lo: 8, hi: 8 },
    { key: "h_extrot", ex: "h_extrot", block: "posture", group: 20, sets: 2, lo: 12, hi: 12 },
    // Lang-Paar
    { key: "d_band_press", ex: "d_band_press", block: "extra", group: 30, sets: 2, lo: 12, hi: 15, progress: true },
    { key: "d_lat", ex: "d_lat", block: "extra", group: 30, sets: 2, lo: 12, hi: 15, progress: true },
  ],
};

/** Walking Pad nach dem Krafttraining, Minuten je Stufe (0 = keins). */
export const CARDIO_MIN = { kurz: 0, normal: 10, lang: 15 };
export const CARDIO_EX = "k_walk";

/** Kurz: höchstens so viele Sätze bei Hauptübungen. */
export const KURZ_MAX_SETS = 2;

/** Pausen in Sekunden (Paar-Ende = settings.rest). */
export const REST = { pair: 45, warm: 15, posture: 30 };

/** Geschätzte Arbeitszeit eines Satzes mit Wiederholungen (s). */
export const REP_SET_SEC = 40;

// ---------- Leitern (2.3) ----------

/** Klimmzug-Block, Stufe 2–4 frei. Stufe 1 ist frei + Band, siehe logic.ts. */
export const PULLUP_STAGES = {
  2: { lo: 4, hi: 6 },
  3: { lo: 6, hi: 10 },
  4: { lo: 8, hi: 12 },
};
export const PULLUP_MAX_STAGE = 4;
export const PULLUP_FREE_TO_STAGE2 = 6;
export const PULLUP_BAND = { lo: 5, hi: 8, start: "Lila" };

export const CORE_STAGES = [
  { ex: "c_knee", lo: 8, hi: 12 },
  { ex: "c_leg", lo: 8, hi: 12 },
];

export const PLANK_STAGES = [
  { ex: "c_plank", min: 20, max: 60 },
  { ex: "c_side", min: 20, max: 40 },
];
export const PLANK_STEP = 5;
/** Mehr als so viele Sekunden unter dem Ziel = nicht geschafft. */
export const PLANK_TOLERANCE = 5;

/** Schätzwert für einen Dead-Hang-Satz ohne Bestwert (s). */
export const HANG_DEFAULT_SEC = 30;

/** Ziel für Alternativen („tut weh“). */
export const ALT_RANGE = { reps: { lo: 8, hi: 12 }, time: { lo: 30, hi: 30 } };

export const BOULDER_HINT = "Bouldern: Klimmzug und Rudern 1 Satz weniger";
/** Items, die nach dem Bouldern einen Satz weniger bekommen. */
export const BOULDER_REDUCE = ["pullup", "z_row_db"];

/** Kurzhanteln des Nutzers (gewogen/gemessen 03.12.2026). n = Scheiben je Hantel, mm = Dicke.
 *  Platz je Seite getestet: 2 × 2,5 + 2 × 1,25 passen, mehr nicht. */
export const DUMBBELL = {
  bar: 2.11,
  plates: [
    { kg: 2.5, mm: 25.5, n: 2 },
    { kg: 1.25, mm: 20.5, n: 2 },
    { kg: 0.5, mm: 11, n: 2 },
  ],
  sideMm: 92,
};
