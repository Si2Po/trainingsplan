/* Daten der Uhr: Vorab-Einheit (Plan), laufende Einheit (Run), Ereignisse, Speicher.
 *
 * Der Plan kommt als Byte-Block im Format aus server/.../logic/watchformat.ts.
 * Jeder Haken ist ein Ereignis (Event) mit laufender Nummer und Zeit. Der Stand der
 * laufenden Einheit wird beim Start der App aus den Ereignissen neu berechnet
 * (run_replay), darum wird außer Plan und Ereignissen kaum etwas gespeichert.
 */
#pragma once
#include <pebble.h>

#define MAX_EX 32
#define MAX_ITEMS 24
#define MAX_SETS 4
#define MAX_ALTS 2
#define MAX_STEPS 80
#define MAX_EVENTS 120
#define NAME_LEN 24
#define CUE_LEN 48
#define HINT_LEN 56
#define RACK_LEN 96 // Text „Hanteln stecken“ je Item
#define DB_MAX 24   // Hantel-Stufen je Art
#define PLAN_MAX 2304

#define LOAD_NONE INT16_MIN
#define EX_SAME 255
#define V_OPEN INT16_MIN       // Satz noch offen
#define V_SKIP (INT16_MIN + 1) // Satz ausgelassen

enum { KIND_REPS = 0, KIND_TIME = 1, KIND_CARDIO = 2 };
enum { LOADK_NONE = 0, LOADK_KG = 1, LOADK_BAND = 2 };
enum { DB_NONE = 0, DB_PAIR = 1, DB_SINGLE = 2 }; // Kurzhantel: keine, beide gleich, eine allein
enum { BLK_WARM = 0, BLK_MAIN, BLK_POSTURE, BLK_EXTRA, BLK_CARDIO };
enum { MODE_KURZ = 0, MODE_NORMAL, MODE_LANG, MODE_COUNT };
enum { IF_PROGRESS = 1, IF_OPTIONAL = 2, IF_ASK_RIR = 4 };
enum { RIR_0 = 0, RIR_12 = 1, RIR_3 = 2 };

/* Ereignis-Arten (gehen per Sync an den Server, der sie mit splitLog auswertet).
 *   START   item = Stufe, set = Typ (0 A, 1 B), val = pid der Vorab-Einheit
 *   SET     Satz fertig, val = Wdh / Sekunden / Minuten
 *   SKIP    Satz ausgelassen
 *   RIR     val = 0 („0“), 1 („1–2“), 2 („3+“)
 *   LOAD    val = Last (wie im Format)
 *   ALT     val = Index der Alternative, -1 = zurück zum Original
 *   HR      val = Puls Ø, set = Puls max
 *   FINISH  val = Anstrengung 1–5
 *   BOULDER item = Tage zurück (0 heute, 1 gestern), set = Anstrengung, val = Minuten
 */
enum { EV_START = 1, EV_SET, EV_SKIP, EV_RIR, EV_LOAD, EV_ALT, EV_HR, EV_FINISH, EV_BOULDER };

typedef struct {
  uint8_t kind, per_side, load_kind, db;
  char name[NAME_LEN];
  char cue[CUE_LEN];
} ExDef;

typedef struct {
  uint8_t lo, hi, max, ex;
  int16_t load;
} SetDef;

typedef struct {
  uint8_t ex, lo, hi;
  int16_t load;
} AltDef;

typedef struct {
  uint8_t ex, block, flags, target, nsets, nalts;
  char rack[RACK_LEN]; // leer = nichts umzustecken
  SetDef sets[MAX_SETS];
  AltDef alts[MAX_ALTS];
} ItemDef;

typedef struct {
  uint8_t item, set, rest;
} Step;

typedef struct {
  uint8_t est, n;
  Step steps[MAX_STEPS];
} ModeDef;

typedef struct {
  bool ok;
  uint32_t pid;
  uint8_t type, week_done, week_goal, step_q, weight;
  char hint[HINT_LEN];
  uint8_t db_n[2];             // Hantel-Stufen: [0] beide gleich, [1] eine allein
  int16_t db_steps[2][DB_MAX]; // kg × 100, aufsteigend
  uint8_t nex;
  ExDef ex[MAX_EX];
  uint8_t nitems;
  ItemDef items[MAX_ITEMS];
  ModeDef modes[MODE_COUNT];
} Plan;

typedef struct __attribute__((packed)) {
  uint16_t seq;
  uint8_t type, item, set, pad;
  int16_t val;
  uint32_t t;
} Event;

/* Laufende Einheit, aus den Ereignissen berechnet. */
typedef struct {
  bool active;
  uint8_t mode, type;
  time_t start;
  int16_t val[MAX_ITEMS][MAX_SETS];
  int16_t load[MAX_ITEMS]; // LOAD_NONE = wie geplant
  int8_t alt[MAX_ITEMS];   // -1 = Original
  int8_t rir[MAX_ITEMS];   // -1 = nicht gefragt
  uint8_t cursor;          // nächster offener Schritt im Ablauf der Stufe
  // Puls (nur für die Anzeige und das HR-Ereignis)
  uint32_t hr_sum;
  uint16_t hr_n;
  uint8_t hr_max;
} Run;

/* Gemeinsame Einheit: Stand vom Server (das Handy macht mit). Nur im RAM, kommt nach dem Start neu. */
#define MAX_RX 80
#define RUN_ENDED 1      // woanders beendet
#define RUN_DISCARDED 2  // woanders verworfen
#define RUN_PHONE 4      // Handy war gerade eben aktiv
typedef struct {
  bool known;
  uint16_t pid, total;
  uint8_t mode, flags;
  uint32_t start;
} Remote;

extern Plan g_plan;
extern Run g_run;
extern Remote g_remote;

/* Plan */
bool plan_parse(const uint8_t *b, uint16_t len, Plan *p);
bool plan_set(const uint8_t *b, uint16_t len); // parsen, speichern, Lauf zurücksetzen
const ModeDef *plan_mode(void);

/* Abgeleitete Werte für einen Satz (berücksichtigt Alternative und geänderte Last) */
const ExDef *set_ex(int item, int set);
uint8_t set_lo(int item, int set);
uint8_t set_hi(int item, int set);
bool set_max(int item, int set);
int16_t set_load(int item, int set);
uint8_t item_sets(int item);
int item_last_set_in_seq(int item); // letzter Satz des Items im Ablauf der Stufe

/* Ereignisse */
bool ev_add(uint8_t type, uint8_t item, uint8_t set, int16_t val);
bool ev_all_acked(void); // der Server hat alles, was die Uhr weiß
uint16_t ev_count(void);
const Event *ev_get(uint16_t i);
uint16_t ev_unsent(uint16_t *first); // Anzahl noch nicht bestätigter Ereignisse ab Index *first
void ev_ack(uint16_t seq);           // Server hat alles bis seq; alte Ereignisse aufräumen
extern void (*g_on_event)(uint8_t type); // wird nach jedem neuen Ereignis aufgerufen (Sync planen)

/* Einheit */
void run_start(uint8_t mode);
void run_replay(void);
const Step *run_step(void); // NULL = fertig
void run_finish(uint8_t rpe);
void run_join(uint8_t mode, uint32_t start); // bei einer Einheit mitmachen, die am Handy läuft
bool run_last_set(Event *out, bool *remote); // jüngster Satz (abgehakt/ausgelassen), von hier oder vom Handy

/* Gemeinsame Einheit */
int rx_apply(const uint8_t *b, uint16_t len); // Antwort RUN lesen; Anzahl neuer Ereignisse, -1 = unlesbar
uint16_t rx_count(void);

/* Speicher */
void store_load(void);
void store_save_state(void);

/* Text-Helfer */
void fmt_load(char *buf, size_t n, int16_t load);
int16_t load_step(int16_t load, int dir, uint8_t step_q, uint8_t db);
