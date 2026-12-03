/* Trainingsplan – Watchapp (Pebble Time 2, emery).
 *
 * Ein Hauptfenster zeichnet je nach Bildschirm (s_scr), Menüs sind eigene Fenster.
 * Bildschirme und Knöpfe: SPEC.md 3.1. Daten, Ereignisse, Speicher: data.c.
 *
 * Verbindung zum Handy: comm.c (Sync). TESTDATA 1 = feste Testdaten ohne Handy (nur Emulator).
 */
#include <pebble.h>
#include "comm.h"
#include "data.h"

#define TESTDATA 0
#if TESTDATA
#include "testdata.h"
#endif

enum { SCR_TODAY, SCR_SET, SCR_TIME, SCR_CARDIO, SCR_REST, SCR_RIR, SCR_END, SCR_SAVED, SCR_BOULDER, SCR_LOAD, SCR_RACK };

static Window *s_win;
static Layer *s_canvas;
static int s_scr = SCR_TODAY;
static uint8_t s_sel_mode = MODE_NORMAL;

// aktueller Schritt
static int s_item, s_set;
static int16_t s_reps;
// Zeitübung: 0 bereit, 1 läuft (Seite 1), 2 Seitenwechsel, 3 läuft (Seite 2)
static int s_tm_phase, s_tm_target;
static time_t s_tm_end, s_tm_begin;
// Walking Pad
static int s_cd_min;
static bool s_cd_run;
static time_t s_cd_end, s_cd_begin;
// Pause
static time_t s_rest_end;
static time_t s_rest_from; // Zeit des Satzes, nach dem die Pause läuft (auch vom Handy)
static bool s_rest_warned;
static time_t s_last_poll;
// Ende, Bouldern, Last
static uint8_t s_rpe = 3;
static int s_bo_field, s_bo_day, s_bo_min = 90, s_bo_rpe = 3;
static int16_t s_load_edit;
static bool s_rack_ok[MAX_ITEMS]; // Steck-Hinweis für dieses Item schon bestätigt
// Puls, Hinweis
static int s_hr_now;
static char s_toast[100];
static AppTimer *s_toast_timer;

// Sync
static char s_ups[320];   // Änderungen fürs nächste Mal (nach dem Speichern)
static bool s_ups_new;    // s_ups gehört zur gerade gespeicherten Einheit
static bool s_manual;     // Nutzer hat Sync/Tauschen gewählt: Ergebnis als Hinweis zeigen
static int s_swap_want = -1;
static bool s_discarded;  // beendet ohne einen geschafften Satz: Server verwirft die Einheit

static const char *MODE_NAMES[] = { "Kurz", "Normal", "Lang" };

#define POLL_PHONE_S 15  // Handy macht mit: so oft nachsehen
#define POLL_ALONE_S 60  // sonst (um zu merken, dass das Handy dazukommt)

static void go_step(void);
static void go_end(void);
static void go_today(void);

/* ---------- Hilfen ---------- */

static void redraw(void) { if (s_canvas) layer_mark_dirty(s_canvas); }

static void toast_clear(void *d) { s_toast[0] = 0; s_toast_timer = NULL; redraw(); }
static void toast(const char *t) {
  snprintf(s_toast, sizeof(s_toast), "%s", t);
  if (s_toast_timer) app_timer_cancel(s_toast_timer);
  s_toast_timer = app_timer_register(strlen(t) > 40 ? 4500 : 2500, toast_clear, NULL);
  redraw();
}

static GColor type_color(uint8_t type) {
  return type == 0 ? GColorIslamicGreen : GColorCobaltBlue;
}

static void hr_period(bool on) {
#if defined(PBL_HEALTH)
  health_service_set_heart_rate_sample_period(on ? 5 : 0);
#endif
}

/* Mindestens ein Satz geschafft? (sonst wird die Einheit nicht gespeichert) */
static bool run_any_done(void) {
  for (int i = 0; i < g_plan.nitems; i++)
    for (int j = 0; j < MAX_SETS; j++)
      if (g_run.val[i][j] != V_OPEN && g_run.val[i][j] != V_SKIP) return true;
  return false;
}

/* Anzahl Sätze des Items in dieser Stufe */
static int sets_in_mode(int item) { return item_last_set_in_seq(item) + 1; }

/* ---------- Ablauf ---------- */

static void go_today(void) {
  s_scr = SCR_TODAY;
  redraw();
}

/* Vorbelegung der Wdh (Abweichung von der Spec, dort `hi`): weniger Drücken.
 * Folgesatz = Wert des vorigen Satzes derselben Übung, sonst das Ziel. */
static int16_t prefill_reps(int item, int set) {
  uint8_t lo = set_lo(item, set), hi = set_hi(item, set);
  if (set > 0 && set_ex(item, set - 1) == set_ex(item, set) && g_run.val[item][set - 1] > 0)
    return g_run.val[item][set - 1];
  if (set_max(item, set)) return hi;
  uint8_t t = g_plan.items[item].target;
  if (g_run.alt[item] < 0 && t >= lo && t <= hi) return t;
  return lo;
}

/* Vor dem ersten Satz einer Übung: Hanteln stecken (nur ohne Alternative). */
static const char *rack_for(int item, int set) {
  const char *r = g_plan.items[item].rack;
  return (set == 0 && r[0] && g_run.alt[item] < 0) ? r : NULL;
}

static void go_step(void) {
  const Step *st = run_step();
  if (!st) { go_end(); return; }
  s_item = st->item;
  s_set = st->set;
  if (rack_for(s_item, s_set) && !s_rack_ok[s_item]) {
    s_scr = SCR_RACK;
    vibes_short_pulse();
    redraw();
    return;
  }
  const ExDef *ex = set_ex(s_item, s_set);
  if (ex->kind == KIND_CARDIO) {
    s_cd_min = set_lo(s_item, s_set);
    s_cd_run = false;
    s_scr = SCR_CARDIO;
  } else if (ex->kind == KIND_TIME) {
    s_tm_phase = 0;
    s_tm_target = set_max(s_item, s_set) ? 0 : set_lo(s_item, s_set);
    s_scr = SCR_TIME;
  } else {
    s_reps = prefill_reps(s_item, s_set);
    s_scr = SCR_SET;
  }
  redraw();
}

static void after_set(void) {
  if (!run_step()) { go_end(); return; }
  if (s_rest_end > time(NULL)) { s_scr = SCR_REST; redraw(); }
  else go_step();
}

/* Satz abschließen (Wert oder V_SKIP), Pause starten, ggf. „Wdh übrig?“ fragen. */
static void resolve(int16_t v) {
  const Step *st = run_step();
  if (!st) { go_end(); return; }
  int item = st->item, set = st->set, rest = st->rest;
  bool skip = v == V_SKIP;
  bool reps = set_ex(item, set)->kind == KIND_REPS;
  ev_add(skip ? EV_SKIP : EV_SET, item, set, skip ? 0 : v);
  run_replay();
  s_rest_end = skip ? 0 : time(NULL) + rest;
  s_rest_from = time(NULL);
  s_rest_warned = false;
  const ItemDef *it = &g_plan.items[item];
  if (!skip && reps && (it->flags & IF_ASK_RIR) && set == item_last_set_in_seq(item) && g_run.rir[item] < 0) {
    s_item = item;
    s_scr = SCR_RIR;
    redraw();
    return;
  }
  after_set();
}

static void answer_rir(int v) {
  ev_add(EV_RIR, s_item, 0, v);
  run_replay();
  after_set();
}

static void go_end(void) {
  s_scr = SCR_END;
  redraw();
}

static void skip_item(void) {
  const ModeDef *md = plan_mode();
  for (int i = 0; i < md->n; i++) {
    const Step *st = &md->steps[i];
    if (st->item == s_item && g_run.val[st->item][st->set] == V_OPEN) ev_add(EV_SKIP, st->item, st->set, 0);
  }
  run_replay();
  s_rest_end = 0;
  after_set();
}

/* ---------- Menüs ---------- */

#define MENU_MAX 8
typedef void (*MenuCb)(int id);
static Window *s_menu_win;
static MenuLayer *s_menu;
static char s_menu_title[24];
static char s_menu_text[MENU_MAX][28];
static int s_menu_ids[MENU_MAX];
static int s_menu_n;
static MenuCb s_menu_cb;

static uint16_t mn_rows(MenuLayer *m, uint16_t sec, void *d) { return s_menu_n; }
static int16_t mn_header_h(MenuLayer *m, uint16_t sec, void *d) { return MENU_CELL_BASIC_HEADER_HEIGHT; }
static void mn_header(GContext *ctx, const Layer *l, uint16_t sec, void *d) {
  menu_cell_basic_header_draw(ctx, l, s_menu_title);
}
static void mn_row(GContext *ctx, const Layer *l, MenuIndex *idx, void *d) {
  menu_cell_basic_draw(ctx, l, s_menu_text[idx->row], NULL, NULL);
}
static void mn_select(MenuLayer *m, MenuIndex *idx, void *d) {
  int id = s_menu_ids[idx->row];
  MenuCb cb = s_menu_cb;
  window_stack_remove(s_menu_win, false);
  if (cb) cb(id);
}

static void menu_win_load(Window *w) {
  Layer *root = window_get_root_layer(w);
  s_menu = menu_layer_create(layer_get_bounds(root));
  menu_layer_set_callbacks(s_menu, NULL, (MenuLayerCallbacks){
    .get_num_rows = mn_rows,
    .get_header_height = mn_header_h,
    .draw_header = mn_header,
    .draw_row = mn_row,
    .select_click = mn_select,
  });
  menu_layer_set_highlight_colors(s_menu, type_color(g_plan.type), GColorWhite);
  menu_layer_set_click_config_onto_window(s_menu, w);
  layer_add_child(root, menu_layer_get_layer(s_menu));
}
static void menu_win_unload(Window *w) { menu_layer_destroy(s_menu); s_menu = NULL; }

static void menu_begin(const char *title, MenuCb cb) {
  snprintf(s_menu_title, sizeof(s_menu_title), "%s", title);
  s_menu_n = 0;
  s_menu_cb = cb;
}
static void menu_add(int id, const char *text) {
  if (s_menu_n >= MENU_MAX) return;
  snprintf(s_menu_text[s_menu_n], sizeof(s_menu_text[0]), "%s", text);
  s_menu_ids[s_menu_n++] = id;
}
static void menu_show(void) {
  if (!s_menu_win) {
    s_menu_win = window_create();
    window_set_window_handlers(s_menu_win, (WindowHandlers){ .load = menu_win_load, .unload = menu_win_unload });
  }
  window_stack_push(s_menu_win, true);
}

/* Heute-Menü */
enum { M_SWAP = 1, M_BOULDER, M_SYNC };
static void today_menu_cb(int id) {
  switch (id) {
    case M_SWAP:
      if (g_run.active) { toast("Erst die Einheit beenden"); break; }
#if TESTDATA
      if (g_plan.type == 0) plan_set(TESTDATA_B, sizeof(TESTDATA_B));
      else plan_set(TESTDATA_A, sizeof(TESTDATA_A));
      toast(g_plan.type == 0 ? "Jetzt Einheit A" : "Jetzt Einheit B");
#else
      s_swap_want = g_plan.type == 0 ? 1 : 0;
      s_manual = true;
      comm_sync(s_swap_want);
      toast("Frage den Server …");
#endif
      break;
    case M_BOULDER:
      s_bo_field = 0; s_bo_day = 0; s_bo_min = 90; s_bo_rpe = 3;
      s_scr = SCR_BOULDER;
      redraw();
      break;
    case M_SYNC:
      s_manual = true;
      comm_sync(-1);
      toast("Sync …");
      break;
  }
}
static void today_menu(void) {
  menu_begin("Menü", today_menu_cb);
  if (g_plan.ok) {
    menu_add(M_SWAP, g_plan.type == 0 ? "Stattdessen B" : "Stattdessen A");
    menu_add(M_BOULDER, "Bouldern eintragen");
  }
  menu_add(M_SYNC, "Sync");
  menu_show();
}

/* Trainings-Menü */
enum { T_LOAD = 1, T_SKIP_SET, T_SKIP_ITEM, T_ALT, T_END, T_LATER, T_ALT0 = 20, T_ORIG = 30 };
static void train_menu_cb(int id);
static void alt_menu(void) {
  const ItemDef *it = &g_plan.items[s_item];
  menu_begin("Stattdessen", train_menu_cb);
  for (int i = 0; i < it->nalts; i++) menu_add(T_ALT0 + i, g_plan.ex[it->alts[i].ex].name);
  if (g_run.alt[s_item] >= 0) menu_add(T_ORIG, g_plan.ex[it->ex].name);
  menu_show();
}
static void train_menu_cb(int id) {
  if (id >= T_ALT0 && id < T_ALT0 + MAX_ALTS) {
    ev_add(EV_ALT, s_item, 0, id - T_ALT0);
    run_replay();
    go_step();
    return;
  }
  switch (id) {
    case T_LOAD:
      s_load_edit = set_load(s_item, s_set);
      s_scr = SCR_LOAD;
      redraw();
      break;
    case T_SKIP_SET: s_rest_end = 0; resolve(V_SKIP); break;
    case T_SKIP_ITEM: skip_item(); break;
    case T_ALT: alt_menu(); break;
    case T_ORIG:
      ev_add(EV_ALT, s_item, 0, -1);
      run_replay();
      go_step();
      break;
    case T_END: go_end(); break;
    case T_LATER: window_stack_pop_all(true); break;
  }
}
static void train_menu(void) {
  const ItemDef *it = &g_plan.items[s_item];
  menu_begin(set_ex(s_item, s_set)->name, train_menu_cb);
  if (set_load(s_item, s_set) != LOAD_NONE) menu_add(T_LOAD, "Last ändern");
  menu_add(T_SKIP_SET, "Satz überspringen");
  menu_add(T_SKIP_ITEM, "Übung überspringen");
  if (it->nalts) menu_add(T_ALT, "Tut weh: Alternative");
  menu_add(T_END, "Einheit beenden");
  menu_add(T_LATER, "Später weiter");
  menu_show();
}

/* ---------- Zeichnen ---------- */

static GFont F18, F18B, F24B, F28B, FNUM;

static void text(GContext *ctx, const char *t, GFont f, GRect r, GTextAlignment a) {
  graphics_draw_text(ctx, t, f, r, GTextOverflowModeTrailingEllipsis, a, NULL);
}

static void header(GContext *ctx, GRect b, const char *title, GColor bg) {
  graphics_context_set_fill_color(ctx, bg);
  graphics_fill_rect(ctx, GRect(0, 0, b.size.w, 34), 0, GCornerNone);
  graphics_context_set_text_color(ctx, GColorWhite);
  text(ctx, title, F24B, GRect(6, 0, b.size.w - 12, 30), GTextAlignmentLeft);
  graphics_context_set_text_color(ctx, GColorBlack);
}

static void line_info(GContext *ctx, GRect b, const char *left) {
  char hr[16] = "";
  if (s_hr_now > 0) snprintf(hr, sizeof(hr), "Puls %d", s_hr_now);
  text(ctx, left, F18, GRect(6, 36, b.size.w - 12, 22), GTextAlignmentLeft);
  text(ctx, hr, F18, GRect(6, 36, b.size.w - 12, 22), GTextAlignmentRight);
}

static void cue(GContext *ctx, GRect b, const char *t) {
  graphics_context_set_text_color(ctx, GColorDarkGray);
  graphics_draw_text(ctx, t, F18, GRect(6, b.size.h - 50, b.size.w - 12, 48),
                     GTextOverflowModeWordWrap, GTextAlignmentCenter, NULL);
  graphics_context_set_text_color(ctx, GColorBlack);
}

static void draw_today(GContext *ctx, GRect b) {
  char buf[64];
  if (!g_plan.ok) {
    header(ctx, b, "Training", GColorDarkGray);
    const char *msg = comm_state() == COMM_BUSY ? "Lade Einheit …"
                      : comm_error()[0]                 ? comm_error()
                                                        : "Keine Einheit geladen. Bitte mit dem Handy verbinden.";
    graphics_draw_text(ctx, msg, F24B, GRect(8, 50, b.size.w - 16, 120), GTextOverflowModeWordWrap,
                       GTextAlignmentCenter, NULL);
    text(ctx, "Mitte lang: Sync", F18, GRect(0, b.size.h - 26, b.size.w, 22), GTextAlignmentCenter);
    return;
  }
  uint8_t type = g_run.active ? g_run.type : g_plan.type;
  snprintf(buf, sizeof(buf), "%c · Ganzkörper", type == 0 ? 'A' : 'B');
  header(ctx, b, buf, type_color(type));
  uint16_t first, open = ev_unsent(&first);
  if (comm_state() == COMM_BUSY) snprintf(buf, sizeof(buf), "Woche %d/%d · Sync", g_plan.week_done, g_plan.week_goal);
  else if (open) snprintf(buf, sizeof(buf), "Woche %d/%d · %d offen", g_plan.week_done, g_plan.week_goal, open);
  else snprintf(buf, sizeof(buf), "Woche %d/%d", g_plan.week_done, g_plan.week_goal);
  line_info(ctx, b, buf);

  if (g_run.active) {
    const Step *st = run_step();
    snprintf(buf, sizeof(buf), "Läuft: %s", MODE_NAMES[g_run.mode]);
    text(ctx, buf, F28B, GRect(0, 64, b.size.w, 34), GTextAlignmentCenter);
    if (st) {
      snprintf(buf, sizeof(buf), "Weiter: %s, Satz %d/%d", set_ex(st->item, st->set)->name, st->set + 1,
               sets_in_mode(st->item));
      graphics_draw_text(ctx, buf, F24B, GRect(8, 104, b.size.w - 16, 60), GTextOverflowModeWordWrap,
                         GTextAlignmentCenter, NULL);
    }
    text(ctx, "Mitte: weiter", F18, GRect(0, b.size.h - 26, b.size.w, 22), GTextAlignmentCenter);
    return;
  }

  // Stufe mit Pfeilen
  text(ctx, MODE_NAMES[s_sel_mode], F28B, GRect(0, 62, b.size.w, 34), GTextAlignmentCenter);
  graphics_context_set_fill_color(ctx, GColorBlack);
  int cx = b.size.w / 2;
  if (s_sel_mode < MODE_LANG) {
    GPoint up[] = { { cx - 8, 62 }, { cx + 8, 62 }, { cx, 54 } };
    GPathInfo pi = { 3, up };
    GPath *p = gpath_create(&pi);
    gpath_draw_filled(ctx, p);
    gpath_destroy(p);
  }
  if (s_sel_mode > MODE_KURZ) {
    GPoint dn[] = { { cx - 8, 102 }, { cx + 8, 102 }, { cx, 110 } };
    GPathInfo pi = { 3, dn };
    GPath *p = gpath_create(&pi);
    gpath_draw_filled(ctx, p);
    gpath_destroy(p);
  }
  snprintf(buf, sizeof(buf), "ca. %d Min", g_plan.modes[s_sel_mode].est);
  text(ctx, buf, F18, GRect(0, 112, b.size.w, 22), GTextAlignmentCenter);
  if (g_plan.hint[0]) {
    graphics_context_set_fill_color(ctx, GColorPastelYellow);
    graphics_fill_rect(ctx, GRect(6, 138, b.size.w - 12, 56), 6, GCornersAll);
    graphics_draw_text(ctx, g_plan.hint, F18, GRect(10, 140, b.size.w - 20, 52), GTextOverflowModeWordWrap,
                       GTextAlignmentCenter, NULL);
  }
  text(ctx, "Mitte: Start", F18B, GRect(0, b.size.h - 26, b.size.w, 22), GTextAlignmentCenter);
}

static void draw_set(GContext *ctx, GRect b) {
  char buf[48], ld[20];
  const ExDef *ex = set_ex(s_item, s_set);
  const ItemDef *it = &g_plan.items[s_item];
  header(ctx, b, ex->name, type_color(g_run.type));
  snprintf(buf, sizeof(buf), "Satz %d/%d", s_set + 1, sets_in_mode(s_item));
  line_info(ctx, b, buf);

  snprintf(buf, sizeof(buf), "%d", s_reps);
  text(ctx, buf, FNUM, GRect(0, 56, b.size.w, 50), GTextAlignmentCenter);

  fmt_load(ld, sizeof(ld), set_load(s_item, s_set));
  const char *unit = ex->per_side ? "Wdh pro Seite" : "Wdh";
  if (ld[0]) snprintf(buf, sizeof(buf), "%s · %s", unit, ld);
  else snprintf(buf, sizeof(buf), "%s", unit);
  text(ctx, buf, F24B, GRect(4, 106, b.size.w - 8, 30), GTextAlignmentCenter);

  uint8_t lo = set_lo(s_item, s_set), hi = set_hi(s_item, s_set);
  if (set_max(s_item, s_set)) snprintf(buf, sizeof(buf), "So viele saubere wie möglich");
  else if (g_run.alt[s_item] < 0 && lo < hi && it->target >= lo && it->target <= hi)
    snprintf(buf, sizeof(buf), "Ziel %d  (%d–%d)", it->target, lo, hi);
  else if (lo < hi) snprintf(buf, sizeof(buf), "Ziel %d–%d", lo, hi);
  else snprintf(buf, sizeof(buf), "Ziel %d", lo);
  text(ctx, buf, F18, GRect(4, 138, b.size.w - 8, 22), GTextAlignmentCenter);
  cue(ctx, b, ex->cue);
}

static void fmt_clock(char *buf, size_t n, int sec) {
  if (sec < 0) sec = 0;
  snprintf(buf, n, "%d:%02d", sec / 60, sec % 60);
}

static void draw_time(GContext *ctx, GRect b) {
  char buf[48];
  const ExDef *ex = set_ex(s_item, s_set);
  bool max = set_max(s_item, s_set);
  time_t now = time(NULL);
  header(ctx, b, ex->name, type_color(g_run.type));
  snprintf(buf, sizeof(buf), "Satz %d/%d%s", s_set + 1, sets_in_mode(s_item), ex->per_side ? " · pro Seite" : "");
  line_info(ctx, b, buf);

  int shown;
  const char *state;
  if (s_tm_phase == 0) { shown = s_tm_target; state = max ? "Mitte: Start (zählt hoch)" : "Mitte: Start"; }
  else if (max) { shown = now - s_tm_begin; state = "Mitte: Stopp"; }
  else if (s_tm_phase == 2) { shown = s_tm_end - now; state = "Seite wechseln"; }
  else { shown = s_tm_end - now; state = ex->per_side ? (s_tm_phase == 1 ? "Seite 1" : "Seite 2") : "Mitte: früher stoppen"; }
  fmt_clock(buf, sizeof(buf), shown);
  text(ctx, buf, FNUM, GRect(0, 56, b.size.w, 50), GTextAlignmentCenter);
  text(ctx, state, F24B, GRect(4, 106, b.size.w - 8, 30), GTextAlignmentCenter);
  if (max) {
    int best = set_hi(s_item, s_set);
    if (best) snprintf(buf, sizeof(buf), "Bestwert %d s", best);
    else snprintf(buf, sizeof(buf), "So lange wie möglich");
  } else snprintf(buf, sizeof(buf), s_tm_phase == 0 ? "Ziel %d s (Hoch/Runter ±5)" : "Ziel %d s", s_tm_target);
  text(ctx, buf, F18, GRect(4, 138, b.size.w - 8, 22), GTextAlignmentCenter);
  cue(ctx, b, ex->cue);
}

static void draw_cardio(GContext *ctx, GRect b) {
  char buf[48];
  const ExDef *ex = set_ex(s_item, s_set);
  const ItemDef *it = &g_plan.items[s_item];
  header(ctx, b, ex->name, type_color(g_run.type));
  line_info(ctx, b, it->block == BLK_WARM ? "Einlaufen" : "Nach dem Krafttraining");
  if (s_cd_run) fmt_clock(buf, sizeof(buf), s_cd_end - time(NULL));
  else snprintf(buf, sizeof(buf), "%d", s_cd_min);
  text(ctx, buf, FNUM, GRect(0, 56, b.size.w, 50), GTextAlignmentCenter);
  text(ctx, s_cd_run ? "Mitte: fertig" : "Minuten · Mitte: Start", F24B, GRect(4, 106, b.size.w - 8, 30),
       GTextAlignmentCenter);
  text(ctx, it->block == BLK_WARM ? "Tempo 3–5 km/h" : "Tempo 5,5–6 km/h", F18B, GRect(4, 138, b.size.w - 8, 22),
       GTextAlignmentCenter);
  cue(ctx, b, s_cd_run ? ex->cue : "Mitte lang: überspringen");
}

static void draw_rest(GContext *ctx, GRect b) {
  char buf[64];
  header(ctx, b, "Pause", GColorDarkGray);
  line_info(ctx, b, "");
  fmt_clock(buf, sizeof(buf), s_rest_end - time(NULL));
  text(ctx, buf, FNUM, GRect(0, 50, b.size.w, 50), GTextAlignmentCenter);
  const Step *st = run_step();
  const char *rack = st ? rack_for(st->item, st->set) : NULL;
  if (rack) {
    // Pause zum Umstecken nutzen
    snprintf(buf, sizeof(buf), "Danach: %s", set_ex(st->item, st->set)->name);
    text(ctx, buf, F18B, GRect(6, 98, b.size.w - 12, 22), GTextAlignmentCenter);
    graphics_draw_text(ctx, rack, F18, GRect(6, 120, b.size.w - 12, b.size.h - 148), GTextOverflowModeWordWrap,
                       GTextAlignmentCenter, NULL);
    graphics_context_set_text_color(ctx, GColorDarkGray);
    text(ctx, "Mitte: weiter", F18, GRect(0, b.size.h - 26, b.size.w, 22), GTextAlignmentCenter);
    return;
  }
  if (st) {
    if (sets_in_mode(st->item) > 1)
      snprintf(buf, sizeof(buf), "Danach: %s, Satz %d", set_ex(st->item, st->set)->name, st->set + 1);
    else snprintf(buf, sizeof(buf), "Danach: %s", set_ex(st->item, st->set)->name);
    graphics_draw_text(ctx, buf, F24B, GRect(6, 104, b.size.w - 12, 60), GTextOverflowModeWordWrap,
                       GTextAlignmentCenter, NULL);
  }
  graphics_context_set_text_color(ctx, GColorDarkGray);
  text(ctx, "Hoch +15 s · Runter −15 s", F18, GRect(0, b.size.h - 48, b.size.w, 22), GTextAlignmentCenter);
  text(ctx, "Mitte: weiter", F18, GRect(0, b.size.h - 26, b.size.w, 22), GTextAlignmentCenter);
}

static void draw_rir(GContext *ctx, GRect b) {
  header(ctx, b, g_plan.ex[g_plan.items[s_item].ex].name, type_color(g_run.type));
  graphics_draw_text(ctx, "Wie viele wären noch gegangen?", F24B, GRect(6, 40, b.size.w - 12, 60),
                     GTextOverflowModeWordWrap, GTextAlignmentCenter, NULL);
  text(ctx, "Hoch: 3 oder mehr", F24B, GRect(6, 106, b.size.w - 12, 30), GTextAlignmentLeft);
  text(ctx, "Mitte: 1–2", F24B, GRect(6, 136, b.size.w - 12, 30), GTextAlignmentLeft);
  text(ctx, "Runter: 0", F24B, GRect(6, 166, b.size.w - 12, 30), GTextAlignmentLeft);
  graphics_context_set_text_color(ctx, GColorDarkGray);
  text(ctx, "Zurück: überspringen", F18, GRect(0, b.size.h - 26, b.size.w, 22), GTextAlignmentCenter);
}

/* Minuten auf dem Walking Pad (zählen nicht zu den kcal) */
static int cardio_minutes(void) {
  int m = 0;
  for (int i = 0; i < g_plan.nitems; i++) {
    if (g_plan.ex[g_plan.items[i].ex].kind != KIND_CARDIO) continue;
    for (int j = 0; j < g_plan.items[i].nsets; j++)
      if (g_run.val[i][j] > 0) m += g_run.val[i][j];
  }
  return m;
}

static void draw_end(GContext *ctx, GRect b) {
  char buf[48];
  header(ctx, b, run_step() ? "Einheit beenden" : "Geschafft!", type_color(g_run.type));
  int dur = g_run.start ? (time(NULL) - g_run.start) / 60 : 0;
  snprintf(buf, sizeof(buf), "Dauer %d Min", dur);
  text(ctx, buf, F24B, GRect(6, 38, b.size.w - 12, 28), GTextAlignmentLeft);
  if (g_run.hr_n) snprintf(buf, sizeof(buf), "Puls Ø %d · max %d", (int)(g_run.hr_sum / g_run.hr_n), g_run.hr_max);
  else snprintf(buf, sizeof(buf), "Puls –");
  text(ctx, buf, F18, GRect(6, 66, b.size.w - 12, 22), GTextAlignmentLeft);
  int strength = dur - cardio_minutes();
  if (strength < 0) strength = 0;
  int met10 = s_rpe <= 2 ? 35 : (s_rpe == 3 ? 45 : 55);
  if (g_plan.weight) snprintf(buf, sizeof(buf), "ca. %d kcal", (met10 - 10) * g_plan.weight * strength / 600);
  else snprintf(buf, sizeof(buf), "kcal: Gewicht fehlt");
  text(ctx, buf, F18, GRect(6, 88, b.size.w - 12, 22), GTextAlignmentLeft);

  text(ctx, "Anstrengung", F18B, GRect(0, 114, b.size.w, 22), GTextAlignmentCenter);
  snprintf(buf, sizeof(buf), "%d", s_rpe);
  text(ctx, buf, FNUM, GRect(0, 132, b.size.w, 50), GTextAlignmentCenter);
  static const char *RPE[] = { "", "sehr leicht", "leicht", "mittel", "schwer", "sehr schwer" };
  graphics_context_set_text_color(ctx, GColorDarkGray);
  snprintf(buf, sizeof(buf), "%s · Mitte: %s", RPE[s_rpe], run_any_done() ? "speichern" : "verwerfen");
  text(ctx, buf, F18, GRect(0, b.size.h - 26, b.size.w, 22), GTextAlignmentCenter);
}

static void draw_saved(GContext *ctx, GRect b) {
  header(ctx, b, s_discarded ? "Verworfen" : "Gespeichert", s_discarded ? GColorDarkGray : type_color(g_plan.type));
  if (s_discarded) {
    graphics_draw_text(ctx, "Kein Satz geschafft. Die Einheit zählt nicht und kommt beim nächsten Mal wieder.", F24B,
                       GRect(8, 50, b.size.w - 16, 130), GTextOverflowModeWordWrap, GTextAlignmentCenter, NULL);
  } else if (s_ups_new) {
    text(ctx, "Nächstes Mal", F18B, GRect(6, 36, b.size.w - 12, 22), GTextAlignmentLeft);
    graphics_draw_text(ctx, s_ups, F18, GRect(6, 58, b.size.w - 12, b.size.h - 86), GTextOverflowModeWordWrap,
                       GTextAlignmentLeft, NULL);
  } else {
    graphics_draw_text(ctx, "Gut gemacht!", F28B, GRect(6, 50, b.size.w - 12, 36), GTextOverflowModeWordWrap,
                       GTextAlignmentCenter, NULL);
    const char *msg = comm_state() == COMM_BUSY ? "Wird übertragen …"
                                                : "Ohne Verbindung. Wird beim nächsten Sync übertragen.";
    graphics_draw_text(ctx, msg, F24B, GRect(8, 96, b.size.w - 16, 90), GTextOverflowModeWordWrap,
                       GTextAlignmentCenter, NULL);
  }
  text(ctx, "Mitte: fertig", F18, GRect(0, b.size.h - 26, b.size.w, 22), GTextAlignmentCenter);
}

static void draw_boulder(GContext *ctx, GRect b) {
  char rows[3][32];
  snprintf(rows[0], 32, "Tag: %s", s_bo_day ? "Gestern" : "Heute");
  snprintf(rows[1], 32, "Dauer: %d:%02d h", s_bo_min / 60, s_bo_min % 60);
  snprintf(rows[2], 32, "Anstrengung: %d", s_bo_rpe);
  header(ctx, b, "Bouldern", GColorPurple);
  for (int i = 0; i < 3; i++) {
    GRect r = GRect(4, 46 + i * 40, b.size.w - 8, 36);
    if (i == s_bo_field) {
      graphics_context_set_fill_color(ctx, GColorPurple);
      graphics_fill_rect(ctx, r, 6, GCornersAll);
      graphics_context_set_text_color(ctx, GColorWhite);
    }
    text(ctx, rows[i], F24B, GRect(r.origin.x + 6, r.origin.y + 2, r.size.w - 12, 30), GTextAlignmentLeft);
    graphics_context_set_text_color(ctx, GColorBlack);
  }
  graphics_context_set_text_color(ctx, GColorDarkGray);
  text(ctx, s_bo_field < 2 ? "Hoch/Runter ändern · Mitte: weiter" : "Mitte: eintragen", F18,
       GRect(0, b.size.h - 26, b.size.w, 22), GTextAlignmentCenter);
}

static void draw_rack(GContext *ctx, GRect b) {
  header(ctx, b, "Hanteln", type_color(g_run.type));
  text(ctx, set_ex(s_item, s_set)->name, F24B, GRect(6, 36, b.size.w - 12, 30), GTextAlignmentLeft);
  graphics_draw_text(ctx, g_plan.items[s_item].rack, F24B, GRect(6, 66, b.size.w - 12, b.size.h - 96),
                     GTextOverflowModeWordWrap, GTextAlignmentLeft, NULL);
  graphics_context_set_text_color(ctx, GColorDarkGray);
  text(ctx, "Mitte: erledigt", F18, GRect(0, b.size.h - 26, b.size.w, 22), GTextAlignmentCenter);
}

static void draw_load(GContext *ctx, GRect b) {
  char buf[24];
  header(ctx, b, set_ex(s_item, s_set)->name, type_color(g_run.type));
  text(ctx, "Last ändern", F24B, GRect(0, 50, b.size.w, 30), GTextAlignmentCenter);
  fmt_load(buf, sizeof(buf), s_load_edit);
  text(ctx, buf, F28B, GRect(0, 94, b.size.w, 36), GTextAlignmentCenter);
  graphics_context_set_text_color(ctx, GColorDarkGray);
  text(ctx, "Mitte: OK · Zurück: abbrechen", F18, GRect(0, b.size.h - 26, b.size.w, 22), GTextAlignmentCenter);
}

static void canvas_update(Layer *l, GContext *ctx) {
  GRect b = layer_get_bounds(l);
  graphics_context_set_fill_color(ctx, GColorWhite);
  graphics_fill_rect(ctx, b, 0, GCornerNone);
  graphics_context_set_text_color(ctx, GColorBlack);
  switch (s_scr) {
    case SCR_TODAY: draw_today(ctx, b); break;
    case SCR_SET: draw_set(ctx, b); break;
    case SCR_TIME: draw_time(ctx, b); break;
    case SCR_CARDIO: draw_cardio(ctx, b); break;
    case SCR_REST: draw_rest(ctx, b); break;
    case SCR_RIR: draw_rir(ctx, b); break;
    case SCR_END: draw_end(ctx, b); break;
    case SCR_SAVED: draw_saved(ctx, b); break;
    case SCR_BOULDER: draw_boulder(ctx, b); break;
    case SCR_LOAD: draw_load(ctx, b); break;
    case SCR_RACK: draw_rack(ctx, b); break;
  }
  if (s_toast[0]) {
    int h = strlen(s_toast) > 40 ? 78 : 56;
    GRect r = GRect(6, b.size.h - h - 8, b.size.w - 12, h);
    graphics_context_set_fill_color(ctx, GColorBlack);
    graphics_fill_rect(ctx, r, 8, GCornersAll);
    graphics_context_set_text_color(ctx, GColorWhite);
    graphics_draw_text(ctx, s_toast, F18B, GRect(r.origin.x + 4, r.origin.y + 4, r.size.w - 8, r.size.h - 8),
                       GTextOverflowModeWordWrap, GTextAlignmentCenter, NULL);
  }
}

/* ---------- Zeit ---------- */

static void time_done(int16_t v) {
  vibes_double_pulse();
  s_tm_phase = 0;
  resolve(v);
}

static void tick(struct tm *t, TimeUnits u) {
  time_t now = time(NULL);
  // Gemeinsame Einheit: Stand vom Handy holen (öfter, wenn das Handy gerade mitmacht)
  if (g_run.active && comm_state() != COMM_BUSY &&
      now - s_last_poll >= ((g_remote.flags & RUN_PHONE) ? POLL_PHONE_S : POLL_ALONE_S)) {
    s_last_poll = now;
    comm_sync(-1);
  }
  switch (s_scr) {
    case SCR_REST: {
      int remain = s_rest_end - now;
      if (remain <= 10 && remain > 0 && !s_rest_warned) { s_rest_warned = true; vibes_short_pulse(); }
      if (remain <= 0) { vibes_double_pulse(); go_step(); }
      break;
    }
    case SCR_TIME:
      if (set_max(s_item, s_set) || s_tm_phase == 0) break;
      if (now >= s_tm_end) {
        const ExDef *ex = set_ex(s_item, s_set);
        if (s_tm_phase == 1 && ex->per_side) { s_tm_phase = 2; s_tm_end = now + 5; vibes_short_pulse(); }
        else if (s_tm_phase == 2) { s_tm_phase = 3; s_tm_end = now + s_tm_target; vibes_short_pulse(); }
        else time_done(s_tm_target);
      }
      break;
    case SCR_CARDIO:
      if (s_cd_run && now >= s_cd_end) {
        vibes_double_pulse();
        s_cd_run = false;
        resolve(s_cd_min);
      }
      break;
  }
  redraw();
}

#if defined(PBL_HEALTH)
static void health_event(HealthEventType e, void *ctx) {
  if (e != HealthEventHeartRateUpdate) return;
  HealthValue v = health_service_peek_current_value(HealthMetricHeartRateBPM);
  if (v <= 0 || v > 250) return;
  s_hr_now = v;
  if (g_run.active) {
    g_run.hr_sum += v;
    g_run.hr_n++;
    if (v > g_run.hr_max) g_run.hr_max = v;
    if (g_run.hr_n % 12 == 0) store_save_state();
  }
  redraw();
}
#endif

/* ---------- Knöpfe ---------- */

static void up_down(int dir) {
  switch (s_scr) {
    case SCR_TODAY:
      if (!g_run.active) {
        int m = s_sel_mode + dir;
        if (m >= MODE_KURZ && m <= MODE_LANG) s_sel_mode = m;
      }
      break;
    case SCR_SET: {
      int v = s_reps + dir;
      if (v >= 0 && v <= 99) s_reps = v;
      break;
    }
    case SCR_TIME:
      if (s_tm_phase == 0 && !set_max(s_item, s_set)) {
        int v = s_tm_target + 5 * dir;
        if (v >= 5 && v <= 600) s_tm_target = v;
      }
      break;
    case SCR_CARDIO:
      if (!s_cd_run) {
        int v = s_cd_min + dir;
        if (v >= 1 && v <= 90) s_cd_min = v;
      }
      break;
    case SCR_REST:
      s_rest_end += 15 * dir;
      if (s_rest_end - time(NULL) > 10) s_rest_warned = false;
      if (s_rest_end <= time(NULL)) { go_step(); return; }
      break;
    case SCR_RIR: answer_rir(dir > 0 ? RIR_3 : RIR_0); return;
    case SCR_END: {
      int v = s_rpe + dir;
      if (v >= 1 && v <= 5) s_rpe = v;
      break;
    }
    case SCR_BOULDER:
      if (s_bo_field == 0) s_bo_day = !s_bo_day;
      else if (s_bo_field == 1) {
        int v = s_bo_min + 15 * dir;
        if (v >= 15 && v <= 300) s_bo_min = v;
      } else {
        int v = s_bo_rpe + dir;
        if (v >= 1 && v <= 5) s_bo_rpe = v;
      }
      break;
    case SCR_LOAD: s_load_edit = load_step(s_load_edit, dir, g_plan.step_q, set_ex(s_item, s_set)->db); break;
  }
  redraw();
}
static void on_up(ClickRecognizerRef r, void *c) { up_down(+1); }
static void on_down(ClickRecognizerRef r, void *c) { up_down(-1); }

static void on_select(ClickRecognizerRef r, void *c) {
  time_t now = time(NULL);
  switch (s_scr) {
    case SCR_TODAY:
      if (!g_plan.ok) break;
      if (!g_run.active) { run_start(s_sel_mode); s_rpe = 3; memset(s_rack_ok, 0, sizeof(s_rack_ok)); }
      hr_period(true);
      go_step();
      break;
    case SCR_SET: resolve(s_reps); break;
    case SCR_TIME:
      if (s_tm_phase == 0) {
        s_tm_phase = 1;
        s_tm_begin = now;
        s_tm_end = now + s_tm_target;
      } else if (set_max(s_item, s_set)) {
        time_done(now - s_tm_begin);
      } else {
        int done = s_tm_phase == 3 ? s_tm_target - (s_tm_end - now) : (now - s_tm_begin);
        time_done(done > 0 ? done : 0);
      }
      break;
    case SCR_CARDIO:
      if (!s_cd_run) {
        s_cd_run = true;
        s_cd_begin = now;
        s_cd_end = now + s_cd_min * 60;
      } else {
        s_cd_run = false;
        resolve((now - s_cd_begin + 30) / 60);
      }
      break;
    case SCR_REST: go_step(); break;
    case SCR_RACK: s_rack_ok[s_item] = true; go_step(); return;
    case SCR_RIR: answer_rir(RIR_12); break;
    case SCR_END:
      s_ups_new = false;
      s_discarded = !run_any_done();
      run_finish(s_rpe); // löst den Sync aus (on_event)
      hr_period(false);
      s_scr = SCR_SAVED;
      break;
    case SCR_SAVED: go_today(); break;
    case SCR_BOULDER:
      if (s_bo_field < 2) s_bo_field++;
      else {
        ev_add(EV_BOULDER, s_bo_day, s_bo_rpe, s_bo_min);
        go_today();
        toast("Bouldern eingetragen");
      }
      break;
    case SCR_LOAD:
      ev_add(EV_LOAD, s_item, s_set, s_load_edit);
      run_replay();
      s_scr = set_ex(s_item, s_set)->kind == KIND_TIME ? SCR_TIME : SCR_SET;
      break;
  }
  redraw();
}

static void on_select_long(ClickRecognizerRef r, void *c) {
  switch (s_scr) {
    case SCR_TODAY: today_menu(); break;
    case SCR_CARDIO: s_cd_run = false; s_rest_end = 0; resolve(V_SKIP); break;
    case SCR_SET:
    case SCR_TIME: train_menu(); break;
  }
}

static void on_back(ClickRecognizerRef r, void *c) {
  switch (s_scr) {
    case SCR_TODAY: window_stack_pop_all(true); break;
    case SCR_SET:
    case SCR_TIME:
    case SCR_CARDIO:
    case SCR_REST:
    case SCR_RACK: train_menu(); break;
    case SCR_RIR: after_set(); break;
    case SCR_END:
      if (run_step()) go_step();
      else toast("Alles erledigt. Mitte speichert.");
      break;
    case SCR_SAVED: go_today(); break;
    case SCR_BOULDER: if (s_bo_field > 0) { s_bo_field--; redraw(); } else go_today(); break;
    case SCR_LOAD: s_scr = set_ex(s_item, s_set)->kind == KIND_TIME ? SCR_TIME : SCR_SET; redraw(); break;
  }
}

static void click_config(void *c) {
  window_single_repeating_click_subscribe(BUTTON_ID_UP, 150, on_up);
  window_single_repeating_click_subscribe(BUTTON_ID_DOWN, 150, on_down);
  window_single_click_subscribe(BUTTON_ID_SELECT, on_select);
  window_long_click_subscribe(BUTTON_ID_SELECT, 600, on_select_long, NULL);
  window_single_click_subscribe(BUTTON_ID_BACK, on_back);
}

/* ---------- Sync ---------- */

static void on_event(uint8_t type) {
  // Abschluss und Bouldern sofort hochladen. Während einer Einheit Sätze nach kurzer Pause
  // (das Handy soll sie gleich sehen), sonst gesammelt (Akku).
  if (type == EV_FINISH || type == EV_BOULDER) comm_sync(-1);
  else if (g_run.active) { s_last_poll = time(NULL); comm_sync_in(1500); }
  else comm_sync_later();
}

/* Pause nach dem jüngsten Satz vom Handy übernehmen. true = es gab einen neuen. */
static bool remote_rest(void) {
  Event e;
  bool remote;
  if (!run_last_set(&e, &remote) || !remote || (time_t)e.t <= s_rest_from) return false;
  int rest = 0;
  const ModeDef *md = plan_mode();
  for (int i = 0; i < md->n; i++)
    if (md->steps[i].item == e.item && md->steps[i].set == e.set) rest = md->steps[i].rest;
  s_rest_from = e.t;
  s_rest_end = e.type == EV_SET ? (time_t)e.t + rest : 0;
  s_rest_warned = s_rest_end - time(NULL) <= 10;
  return true;
}

/* Neuer Stand der gemeinsamen Einheit vom Server. */
static void on_run(void) {
  if (!g_remote.known || !g_plan.ok || !ev_all_acked()) return; // erst, wenn der Server alles von hier hat
  if (g_remote.flags & RUN_ENDED) {
    if (!g_run.active) return;
    // Am Handy beendet oder verworfen: hier ebenfalls abschließen (Server kennt das Ergebnis schon)
    s_ups_new = false;
    s_discarded = (g_remote.flags & RUN_DISCARDED) || !run_any_done();
    s_tm_phase = 0;
    s_cd_run = false;
    run_finish(0);
    hr_period(false);
    s_scr = SCR_SAVED;
    vibes_short_pulse();
    toast(s_discarded ? "Am Handy verworfen" : "Am Handy beendet");
    return;
  }
  if (!g_run.active) {
    if (g_remote.pid != (uint16_t)(g_plan.pid & 0x7fff)) return;
    // Läuft am Handy: mitmachen
    run_join(g_remote.mode, g_remote.start);
    s_sel_mode = g_run.mode;
    s_rpe = 3;
    s_rest_from = 0;
    remote_rest();
    hr_period(true);
    s_last_poll = time(NULL);
    if (s_scr == SCR_TODAY) {
      vibes_short_pulse();
      toast("Läuft am Handy – mitmachen");
      after_set();
    }
    return;
  }
  // Läuft hier und am Handy: Stand übernehmen
  int cur_item = s_item, cur_set = s_set;
  run_replay();
  bool fresh = remote_rest();
  bool cur_done = g_run.val[cur_item][cur_set] != V_OPEN;
  switch (s_scr) {
    case SCR_TIME:
      if (s_tm_phase && !cur_done) break; // Timer läuft hier: nicht stören
      s_tm_phase = 0;
      if (fresh || cur_done) after_set();
      break;
    case SCR_CARDIO:
      if (s_cd_run && !cur_done) break;
      s_cd_run = false;
      if (fresh || cur_done) after_set();
      break;
    case SCR_SET:
      if (fresh || cur_done) after_set();
      break;
    case SCR_REST:
      if (s_rest_end <= time(NULL)) go_step();
      break;
  }
}

static void on_comm(CommEvent ev, const char *text) {
  switch (ev) {
    case COMM_EV_PLAN:
      if (s_swap_want >= 0 && g_plan.type == s_swap_want) {
        toast(g_plan.type == 0 ? "Jetzt Einheit A" : "Jetzt Einheit B");
        s_swap_want = -1;
        s_manual = false;
      }
      break;
    case COMM_EV_RUN:
      on_run();
      break;
    case COMM_EV_UPS:
      snprintf(s_ups, sizeof(s_ups), "%s", text);
      s_ups_new = true;
      break;
    case COMM_EV_MSG:
      if (s_manual || s_scr == SCR_TODAY) toast(text);
      break;
    case COMM_EV_STATE:
      if (comm_state() == COMM_BUSY) break;
      if (s_manual && comm_state() == COMM_OK) toast(s_swap_want >= 0 ? "Tauschen ging nicht" : "Sync fertig");
      if (s_manual && comm_state() == COMM_OFFLINE) toast(comm_error());
      s_swap_want = -1;
      s_manual = false;
      break;
  }
  redraw();
}

/* ---------- App ---------- */

static void win_load(Window *w) {
  Layer *root = window_get_root_layer(w);
  s_canvas = layer_create(layer_get_bounds(root));
  layer_set_update_proc(s_canvas, canvas_update);
  layer_add_child(root, s_canvas);
}
static void win_unload(Window *w) { layer_destroy(s_canvas); s_canvas = NULL; }

static void init(void) {
  F18 = fonts_get_system_font(FONT_KEY_GOTHIC_18);
  F18B = fonts_get_system_font(FONT_KEY_GOTHIC_18_BOLD);
  F24B = fonts_get_system_font(FONT_KEY_GOTHIC_24_BOLD);
  F28B = fonts_get_system_font(FONT_KEY_GOTHIC_28_BOLD);
  FNUM = fonts_get_system_font(FONT_KEY_LECO_42_NUMBERS);

  store_load();
  g_on_event = on_event;
  comm_init(on_comm);
#if TESTDATA
  if (!g_plan.ok) plan_set(TESTDATA_A, sizeof(TESTDATA_A));
#endif
  if (g_run.active) { s_sel_mode = g_run.mode; hr_period(true); }

  s_win = window_create();
  window_set_click_config_provider(s_win, click_config);
  window_set_window_handlers(s_win, (WindowHandlers){ .load = win_load, .unload = win_unload });
  window_stack_push(s_win, true);
  tick_timer_service_subscribe(SECOND_UNIT, tick);
#if defined(PBL_HEALTH)
  health_service_events_subscribe(health_event, NULL);
#endif
}

static void deinit(void) {
  hr_period(false); // immer zurücksetzen (Akku)
  store_save_state();
  tick_timer_service_unsubscribe();
#if defined(PBL_HEALTH)
  health_service_events_unsubscribe();
#endif
  if (s_menu_win) window_destroy(s_menu_win);
  window_destroy(s_win);
}

int main(void) {
  init();
  app_event_loop();
  deinit();
}
