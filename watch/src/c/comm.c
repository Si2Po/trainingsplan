#include "comm.h"
#include "data.h"

#define TIMEOUT_MS 30000
#define LATER_MS (2 * 60 * 1000)
#define RETRY_MS (60 * 1000)

static CommCb s_cb;
static CommState s_state;
static bool s_busy, s_again;
static int s_want = -1;
static AppTimer *s_timeout, *s_later;
static char s_err[96];

CommState comm_state(void) { return s_state; }
const char *comm_error(void) { return s_err; }

static void set_state(CommState st) {
  s_state = st;
  if (s_cb) s_cb(COMM_EV_STATE, NULL);
}

static void later_fire(void *d) { s_later = NULL; comm_sync(-1); }
static void schedule(uint32_t ms) {
  if (!s_later) s_later = app_timer_register(ms, later_fire, NULL);
}
void comm_sync_later(void) { schedule(LATER_MS); }
void comm_sync_in(uint32_t ms) {
  if (s_later) { app_timer_cancel(s_later); s_later = NULL; }
  schedule(ms);
}

static void done(CommState st) {
  s_busy = false;
  if (s_timeout) { app_timer_cancel(s_timeout); s_timeout = NULL; }
  set_state(st);
  if (s_again) { s_again = false; schedule(st == COMM_OK ? 500 : RETRY_MS); }
}

static void timeout_fire(void *d) {
  s_timeout = NULL;
  snprintf(s_err, sizeof(s_err), "Keine Antwort vom Handy");
  done(COMM_OFFLINE);
}

void comm_sync(int want) {
  if (want >= 0) s_want = want;
  if (s_later) { app_timer_cancel(s_later); s_later = NULL; }
  if (s_busy) { s_again = true; return; }
  DictionaryIterator *it;
  if (app_message_outbox_begin(&it) != APP_MSG_OK) { s_again = true; schedule(RETRY_MS); return; }
  dict_write_uint8(it, MESSAGE_KEY_SYNC, 1);
  uint16_t first, n = ev_unsent(&first);
  if (n) dict_write_data(it, MESSAGE_KEY_EVENTS, (const uint8_t *)ev_get(first), n * sizeof(Event));
  if (g_plan.ok) {
    dict_write_uint32(it, MESSAGE_KEY_HAVE_PID, g_plan.pid);
    dict_write_uint8(it, MESSAGE_KEY_HAVE_WEEK, g_plan.week_done);
  }
  if (s_want >= 0) dict_write_uint8(it, MESSAGE_KEY_WANT, s_want);
  dict_write_uint16(it, MESSAGE_KEY_RX, rx_count());
  if (app_message_outbox_send() != APP_MSG_OK) { s_again = true; schedule(RETRY_MS); return; }
  s_busy = true;
  s_timeout = app_timer_register(TIMEOUT_MS, timeout_fire, NULL);
  set_state(COMM_BUSY);
}

static int32_t tuple_int(const Tuple *t) {
  switch (t->length) {
    case 1: return t->type == TUPLE_INT ? t->value->int8 : t->value->uint8;
    case 2: return t->type == TUPLE_INT ? t->value->int16 : t->value->uint16;
    default: return t->type == TUPLE_INT ? t->value->int32 : (int32_t)t->value->uint32;
  }
}

static void on_inbox(DictionaryIterator *it, void *ctx) {
  if (dict_find(it, MESSAGE_KEY_READY)) {
    // PebbleKit JS ist bereit (App-Start oder Uhr gerade verbunden)
    comm_sync(-1);
    return;
  }
  Tuple *t;
  if ((t = dict_find(it, MESSAGE_KEY_ERR))) {
    snprintf(s_err, sizeof(s_err), "%s", t->value->cstring);
    if (s_cb) s_cb(COMM_EV_MSG, s_err);
    done(COMM_ERR);
    return;
  }
  if (!(t = dict_find(it, MESSAGE_KEY_ACK))) return;
  ev_ack((uint16_t)tuple_int(t));
  s_want = -1; // Wunsch liegt jetzt auf dem Server
  s_err[0] = 0;
  if ((t = dict_find(it, MESSAGE_KEY_PLAN)) && t->length >= 5) {
    const uint8_t *b = t->value->data;
    uint32_t pid = b[1] | (b[2] << 8) | (b[3] << 16) | ((uint32_t)b[4] << 24);
    // Während einer Einheit nur dieselbe Vorab-Einheit übernehmen (z. B. neuer Wochenstand)
    if (!g_run.active || pid == g_plan.pid) {
      if (plan_set(b, t->length) && s_cb) s_cb(COMM_EV_PLAN, NULL);
    }
  }
  if ((t = dict_find(it, MESSAGE_KEY_RUN)) && rx_apply(t->value->data, t->length) >= 0) {
    if (rx_count() < g_remote.total && rx_count() < MAX_RX) s_again = true; // Rest gleich abholen
    if (s_cb) s_cb(COMM_EV_RUN, NULL);
  }
  if ((t = dict_find(it, MESSAGE_KEY_UPS)) && s_cb) s_cb(COMM_EV_UPS, t->value->cstring);
  if ((t = dict_find(it, MESSAGE_KEY_NOTE)) && s_cb) s_cb(COMM_EV_MSG, t->value->cstring);
  done(COMM_OK);
}

static void on_out_failed(DictionaryIterator *it, AppMessageResult reason, void *ctx) {
  if (!s_busy) return;
  snprintf(s_err, sizeof(s_err), "Handy nicht erreichbar");
  s_again = true;
  done(COMM_OFFLINE);
}

void comm_init(CommCb cb) {
  s_cb = cb;
  app_message_register_inbox_received(on_inbox);
  app_message_register_outbox_failed(on_out_failed);
  uint32_t in = app_message_inbox_size_maximum(), out = app_message_outbox_size_maximum();
  app_message_open(in < 3072 ? in : 3072, out < 1600 ? out : 1600);
}
