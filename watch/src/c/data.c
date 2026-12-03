#include "data.h"

Plan g_plan;
Run g_run;
Remote g_remote;

static Event s_rx[MAX_RX]; // Ereignisse vom Handy (gemeinsame Einheit), in Server-Reihenfolge
static uint16_t s_rx_n;

static Event s_ev[MAX_EVENTS];
static uint16_t s_nev;
static uint16_t s_next_seq = 1;
static uint16_t s_acked; // höchste seq, die der Server bestätigt hat
void (*g_on_event)(uint8_t type);
static uint8_t s_plan_raw[PLAN_MAX];
static uint16_t s_plan_len;

/* ---------- Speicher-Schlüssel ----------
 * Persistenter Speicher: höchstens 256 Bytes pro Schlüssel, ca. 4 KB gesamt. */
#define KEY_VERSION 1
#define KEY_STATE 2
#define KEY_PLAN_LEN 3
#define KEY_PLAN 10  // 10 … 18, je 256 Bytes
#define KEY_EV 30    // 30 … 35, je EV_PER_KEY Ereignisse
#define CHUNK 256
#define EV_PER_KEY (CHUNK / sizeof(Event))
#define STORE_VERSION 2

typedef struct __attribute__((packed)) {
  uint16_t nev, next_seq; // next_seq an Stelle 2 in allen Versionen (bleibt beim Löschen erhalten)
  uint32_t hr_sum;
  uint16_t hr_n;
  uint8_t hr_max;
  uint16_t acked;
} State;

/* ---------- Plan lesen ---------- */

typedef struct {
  const uint8_t *b;
  uint16_t len, o;
  bool bad;
} Rd;

static uint8_t rd_u8(Rd *r) {
  if (r->o >= r->len) { r->bad = true; return 0; }
  return r->b[r->o++];
}
static int16_t rd_i16(Rd *r) {
  uint16_t lo = rd_u8(r), hi = rd_u8(r);
  return (int16_t)(lo | (hi << 8));
}
static uint32_t rd_u32(Rd *r) {
  uint32_t v = 0;
  for (int i = 0; i < 4; i++) v |= (uint32_t)rd_u8(r) << (8 * i);
  return v;
}
static void rd_str(Rd *r, char *dst, size_t cap) {
  uint8_t n = rd_u8(r);
  size_t k = 0;
  for (int i = 0; i < n; i++) {
    uint8_t c = rd_u8(r);
    if (k + 1 < cap) dst[k++] = (char)c;
  }
  dst[k] = 0;
}

bool plan_parse(const uint8_t *b, uint16_t len, Plan *p) {
  Rd r = { b, len, 0, false };
  memset(p, 0, sizeof(*p));
  if (rd_u8(&r) != 2) return false; // Format-Version (watchformat.ts)
  p->pid = rd_u32(&r);
  p->type = rd_u8(&r);
  p->week_done = rd_u8(&r);
  p->week_goal = rd_u8(&r);
  p->step_q = rd_u8(&r);
  p->weight = rd_u8(&r);
  rd_str(&r, p->hint, HINT_LEN);
  for (int u = 0; u < 2; u++) {
    p->db_n[u] = rd_u8(&r);
    if (p->db_n[u] > DB_MAX) return false;
    for (int i = 0; i < p->db_n[u]; i++) p->db_steps[u][i] = rd_i16(&r);
  }
  p->nex = rd_u8(&r);
  if (p->nex > MAX_EX) return false;
  for (int i = 0; i < p->nex; i++) {
    ExDef *e = &p->ex[i];
    uint8_t meta = rd_u8(&r);
    e->kind = meta & 3;
    e->per_side = (meta >> 2) & 1;
    e->load_kind = (meta >> 3) & 3;
    e->db = (meta >> 5) & 3;
    rd_str(&r, e->name, NAME_LEN);
    rd_str(&r, e->cue, CUE_LEN);
  }
  p->nitems = rd_u8(&r);
  if (p->nitems > MAX_ITEMS) return false;
  for (int i = 0; i < p->nitems; i++) {
    ItemDef *it = &p->items[i];
    it->ex = rd_u8(&r);
    it->block = rd_u8(&r);
    it->flags = rd_u8(&r);
    it->target = rd_u8(&r);
    rd_str(&r, it->rack, RACK_LEN);
    it->nsets = rd_u8(&r);
    if (it->nsets > MAX_SETS || it->ex >= p->nex) return false;
    for (int j = 0; j < it->nsets; j++) {
      SetDef *s = &it->sets[j];
      s->lo = rd_u8(&r);
      s->hi = rd_u8(&r);
      s->max = rd_u8(&r) & 1;
      s->ex = rd_u8(&r);
      s->load = rd_i16(&r);
    }
    it->nalts = rd_u8(&r);
    if (it->nalts > MAX_ALTS) return false;
    for (int j = 0; j < it->nalts; j++) {
      AltDef *a = &it->alts[j];
      a->ex = rd_u8(&r);
      a->lo = rd_u8(&r);
      a->hi = rd_u8(&r);
      a->load = rd_i16(&r);
    }
  }
  for (int m = 0; m < MODE_COUNT; m++) {
    ModeDef *md = &p->modes[m];
    md->est = rd_u8(&r);
    md->n = rd_u8(&r);
    if (md->n > MAX_STEPS) return false;
    for (int i = 0; i < md->n; i++) {
      md->steps[i].item = rd_u8(&r);
      md->steps[i].set = rd_u8(&r);
      md->steps[i].rest = rd_u8(&r);
      if (md->steps[i].item >= p->nitems) return false;
    }
  }
  p->ok = !r.bad;
  return p->ok;
}

const ModeDef *plan_mode(void) { return &g_plan.modes[g_run.mode]; }

/* ---------- Abgeleitete Werte ---------- */

static const AltDef *cur_alt(int item) {
  int a = g_run.alt[item];
  return (a >= 0 && a < g_plan.items[item].nalts) ? &g_plan.items[item].alts[a] : NULL;
}

const ExDef *set_ex(int item, int set) {
  const ItemDef *it = &g_plan.items[item];
  const AltDef *a = cur_alt(item);
  if (a) return &g_plan.ex[a->ex];
  uint8_t e = it->sets[set].ex;
  return &g_plan.ex[e == EX_SAME ? it->ex : e];
}
uint8_t set_lo(int item, int set) {
  const AltDef *a = cur_alt(item);
  return a ? a->lo : g_plan.items[item].sets[set].lo;
}
uint8_t set_hi(int item, int set) {
  const AltDef *a = cur_alt(item);
  return a ? a->hi : g_plan.items[item].sets[set].hi;
}
bool set_max(int item, int set) {
  return cur_alt(item) ? false : g_plan.items[item].sets[set].max;
}
int16_t set_load(int item, int set) {
  const AltDef *a = cur_alt(item);
  int16_t base = a ? a->load : g_plan.items[item].sets[set].load;
  if (base == LOAD_NONE) return LOAD_NONE;
  return g_run.load[item] != LOAD_NONE ? g_run.load[item] : base;
}
uint8_t item_sets(int item) { return g_plan.items[item].nsets; }

int item_last_set_in_seq(int item) {
  const ModeDef *md = plan_mode();
  int last = -1;
  for (int i = 0; i < md->n; i++)
    if (md->steps[i].item == item && md->steps[i].set > last) last = md->steps[i].set;
  return last;
}

/* ---------- Ereignisse ---------- */

static void ev_save_chunk(int k) {
  int from = k * EV_PER_KEY;
  int n = s_nev - from;
  if (n <= 0) { persist_delete(KEY_EV + k); return; }
  if (n > (int)EV_PER_KEY) n = EV_PER_KEY;
  persist_write_data(KEY_EV + k, &s_ev[from], n * sizeof(Event));
}

static void ev_save_all(void) {
  for (int k = 0; k * EV_PER_KEY < MAX_EVENTS; k++) ev_save_chunk(k);
}

/* Index des START der laufenden Einheit, sonst -1 */
static int ev_run_start(void) {
  int start = -1;
  for (int i = 0; i < s_nev; i++) {
    if (s_ev[i].type == EV_START) start = i;
    else if (s_ev[i].type == EV_FINISH) start = -1;
  }
  return start;
}

static void ev_drop(int cut) {
  if (cut <= 0) return;
  memmove(s_ev, &s_ev[cut], (s_nev - cut) * sizeof(Event));
  s_nev -= cut;
  ev_save_all();
}

/* Platz schaffen. Normal räumt ev_ack auf. Ist die Liste trotzdem voll (lange ohne Verbindung),
 * werden zuerst bestätigte, dann die ältesten abgeschlossenen Einheiten verworfen. */
static void ev_make_room(void) {
  if (s_nev < MAX_EVENTS) return;
  int last_start = -1;
  for (int i = 0; i < s_nev; i++) if (s_ev[i].type == EV_START) last_start = i;
  if (last_start <= 0) return; // nur die laufende Einheit: nichts verwerfen
  ev_drop(last_start);
}

uint16_t ev_unsent(uint16_t *first) {
  uint16_t i = 0;
  while (i < s_nev && s_ev[i].seq <= s_acked) i++;
  *first = i;
  return s_nev - i;
}

void ev_ack(uint16_t seq) {
  if (seq > s_acked) s_acked = seq;
  // Bestätigte Ereignisse löschen, außer denen der laufenden Einheit (die braucht run_replay)
  int keep = ev_run_start();
  int cut = 0;
  while (cut < s_nev && s_ev[cut].seq <= s_acked && (keep < 0 || cut < keep)) cut++;
  ev_drop(cut);
  store_save_state();
}

static bool ev_add_at(uint8_t type, uint8_t item, uint8_t set, int16_t val, uint32_t t);
bool ev_add(uint8_t type, uint8_t item, uint8_t set, int16_t val) {
  return ev_add_at(type, item, set, val, (uint32_t)time(NULL));
}

bool ev_all_acked(void) {
  uint16_t first;
  return ev_unsent(&first) == 0;
}

static bool ev_add_at(uint8_t type, uint8_t item, uint8_t set, int16_t val, uint32_t t) {
  ev_make_room();
  if (s_nev >= MAX_EVENTS) return false;
  Event *e = &s_ev[s_nev++];
  e->seq = s_next_seq++;
  e->type = type;
  e->item = item;
  e->set = set;
  e->pad = 0;
  e->val = val;
  e->t = t;
  ev_save_chunk((s_nev - 1) / EV_PER_KEY);
  store_save_state();
  if (g_on_event) g_on_event(type);
  return true;
}

uint16_t ev_count(void) { return s_nev; }
const Event *ev_get(uint16_t i) { return i < s_nev ? &s_ev[i] : NULL; }

/* ---------- Einheit ---------- */

static void run_reset(void) {
  uint32_t hs = g_run.hr_sum;
  uint16_t hn = g_run.hr_n;
  uint8_t hm = g_run.hr_max;
  memset(&g_run, 0, sizeof(g_run));
  g_run.hr_sum = hs;
  g_run.hr_n = hn;
  g_run.hr_max = hm;
  for (int i = 0; i < MAX_ITEMS; i++) {
    for (int j = 0; j < MAX_SETS; j++) g_run.val[i][j] = V_OPEN;
    g_run.load[i] = LOAD_NONE;
    g_run.alt[i] = -1;
    g_run.rir[i] = -1;
  }
  g_run.mode = MODE_NORMAL;
}

static void run_cursor(void) {
  const ModeDef *md = plan_mode();
  int i = 0;
  while (i < md->n && g_run.val[md->steps[i].item][md->steps[i].set] != V_OPEN) i++;
  g_run.cursor = i;
}

static void run_apply(const Event *e) {
  if (e->item >= MAX_ITEMS) return;
  switch (e->type) {
    case EV_SET:  if (e->set < MAX_SETS) g_run.val[e->item][e->set] = e->val; break;
    case EV_SKIP: if (e->set < MAX_SETS) g_run.val[e->item][e->set] = V_SKIP; break;
    case EV_RIR:  g_run.rir[e->item] = e->val; break;
    case EV_LOAD: g_run.load[e->item] = e->val; break;
    case EV_ALT:  g_run.alt[e->item] = e->val; g_run.load[e->item] = LOAD_NONE; break;
  }
}

/* Gehören die Handy-Ereignisse zur laufenden Einheit (gleiche Vorab-Einheit)? */
static bool rx_mine(int start) {
  return start >= 0 && g_remote.known && g_remote.pid == (uint16_t)s_ev[start].val;
}

/* Stand aus den Ereignissen: eigene und die vom Handy, nach Zeit gemischt (später gewinnt). */
void run_replay(void) {
  run_reset();
  int start = ev_run_start();
  if (start < 0 || !g_plan.ok) {
    g_run.hr_sum = g_run.hr_n = g_run.hr_max = 0;
    return;
  }
  g_run.active = true;
  g_run.mode = s_ev[start].item < MODE_COUNT ? s_ev[start].item : MODE_NORMAL;
  g_run.type = s_ev[start].set;
  g_run.start = (time_t)s_ev[start].t;
  int nrx = 0;
  if (rx_mine(start)) {
    nrx = s_rx_n;
    if (g_remote.mode < MODE_COUNT) g_run.mode = g_remote.mode;
    if (g_remote.start < (uint32_t)g_run.start) g_run.start = g_remote.start;
  }
  int i = start + 1, k = 0;
  while (i < s_nev || k < nrx) {
    if (k >= nrx || (i < s_nev && s_ev[i].t <= s_rx[k].t)) run_apply(&s_ev[i++]);
    else run_apply(&s_rx[k++]);
  }
  run_cursor();
}

bool run_last_set(Event *out, bool *remote) {
  int start = ev_run_start();
  if (start < 0) return false;
  const Event *best = NULL;
  bool rem = false;
  for (int i = start + 1; i < s_nev; i++)
    if (s_ev[i].type == EV_SET || s_ev[i].type == EV_SKIP) best = &s_ev[i];
  if (rx_mine(start)) {
    for (int k = 0; k < s_rx_n; k++)
      if ((s_rx[k].type == EV_SET || s_rx[k].type == EV_SKIP) && (!best || s_rx[k].t > best->t)) {
        best = &s_rx[k];
        rem = true;
      }
  }
  if (!best) return false;
  *out = *best;
  *remote = rem;
  return true;
}

void run_join(uint8_t mode, uint32_t start) {
  g_run.hr_sum = g_run.hr_n = g_run.hr_max = 0;
  ev_add_at(EV_START, mode, g_plan.type, (int16_t)(g_plan.pid & 0x7fff), start);
  run_replay();
}

uint16_t rx_count(void) { return s_rx_n; }

/* RUN: Version 1, pid u16, Stufe, Flags, Start u32, gesamt u16, ab u16, n, dann n × 12 Bytes (wie Event). */
int rx_apply(const uint8_t *b, uint16_t len) {
  if (len < 14 || b[0] != 1) return -1;
  uint16_t pid = b[1] | (b[2] << 8);
  uint32_t start = b[5] | (b[6] << 8) | (b[7] << 16) | ((uint32_t)b[8] << 24);
  uint16_t total = b[9] | (b[10] << 8), from = b[11] | (b[12] << 8);
  uint8_t n = b[13];
  if (len < 14 + n * sizeof(Event)) return -1;
  if (!g_remote.known || g_remote.pid != pid || g_remote.start != start) s_rx_n = 0; // andere Einheit
  g_remote = (Remote){ true, pid, total, b[3], b[4], start };
  int added = 0;
  for (int j = 0; j < n; j++) {
    int idx = from + j;
    if (idx < s_rx_n) continue;             // schon da
    if (idx > s_rx_n || s_rx_n >= MAX_RX) break; // Lücke oder voll
    memcpy(&s_rx[s_rx_n++], b + 14 + j * sizeof(Event), sizeof(Event));
    added++;
  }
  return added;
}

void run_start(uint8_t mode) {
  g_run.hr_sum = g_run.hr_n = g_run.hr_max = 0;
  g_remote.known = false; // neue Einheit: Stand vom Handy kommt mit dem nächsten Sync
  s_rx_n = 0;
  ev_add(EV_START, mode, g_plan.type, (int16_t)(g_plan.pid & 0x7fff));
  run_replay();
}

const Step *run_step(void) {
  run_cursor();
  const ModeDef *md = plan_mode();
  return g_run.cursor < md->n ? &md->steps[g_run.cursor] : NULL;
}

void run_finish(uint8_t rpe) {
  if (g_run.hr_n) ev_add(EV_HR, 0, g_run.hr_max, (int16_t)(g_run.hr_sum / g_run.hr_n));
  ev_add(EV_FINISH, 0, 0, rpe);
  g_run.hr_sum = g_run.hr_n = g_run.hr_max = 0;
  run_replay();
}

/* ---------- Speicher ---------- */

void store_save_state(void) {
  State st = { s_nev, s_next_seq, g_run.hr_sum, g_run.hr_n, g_run.hr_max, s_acked };
  persist_write_data(KEY_STATE, &st, sizeof(st));
}

bool plan_set(const uint8_t *b, uint16_t len) {
  if (len > PLAN_MAX) return false;
  static Plan tmp;
  if (!plan_parse(b, len, &tmp)) return false;
  memcpy(s_plan_raw, b, len);
  s_plan_len = len;
  for (int k = 0; k * CHUNK < PLAN_MAX; k++) {
    int n = (int)len - k * CHUNK;
    if (n <= 0) persist_delete(KEY_PLAN + k);
    else persist_write_data(KEY_PLAN + k, s_plan_raw + k * CHUNK, n > CHUNK ? CHUNK : n);
  }
  persist_write_int(KEY_PLAN_LEN, len);
  g_plan = tmp;
  run_replay();
  return true;
}

void store_load(void) {
  State st = { 0, 1, 0, 0, 0, 0 };
  if (persist_exists(KEY_STATE)) persist_read_data(KEY_STATE, &st, sizeof(st));
  if (persist_read_int(KEY_VERSION) != STORE_VERSION) {
    // Neuer oder alter Speicher: alles verwerfen, nur die laufende Nummer behalten
    // (der Server erkennt doppelte Ereignisse an der Nummer)
    uint16_t seq = st.next_seq;
    for (int k = 0; k < 64; k++) persist_delete(k);
    persist_write_int(KEY_VERSION, STORE_VERSION);
    st = (State){ 0, seq, 0, 0, 0, seq ? seq - 1 : 0 };
  }
  s_nev = st.nev > MAX_EVENTS ? 0 : st.nev;
  s_next_seq = st.next_seq ? st.next_seq : 1;
  s_acked = st.acked;
  for (int k = 0; k * (int)EV_PER_KEY < s_nev; k++) {
    int n = s_nev - k * EV_PER_KEY;
    if (n > (int)EV_PER_KEY) n = EV_PER_KEY;
    persist_read_data(KEY_EV + k, &s_ev[k * EV_PER_KEY], n * sizeof(Event));
  }
  s_plan_len = persist_read_int(KEY_PLAN_LEN);
  g_plan.ok = false;
  if (s_plan_len > 0 && s_plan_len <= PLAN_MAX) {
    for (int k = 0; k * CHUNK < s_plan_len; k++) {
      int n = s_plan_len - k * CHUNK;
      persist_read_data(KEY_PLAN + k, s_plan_raw + k * CHUNK, n > CHUNK ? CHUNK : n);
    }
    plan_parse(s_plan_raw, s_plan_len, &g_plan);
  }
  run_replay();
  g_run.hr_sum = st.hr_sum;
  g_run.hr_n = st.hr_n;
  g_run.hr_max = st.hr_max;
}

/* ---------- Text-Helfer ---------- */

static const char *BAND_NAMES[] = { "Gelb", "Rot", "Schwarz", "Lila", "Grün" };

void fmt_load(char *buf, size_t n, int16_t load) {
  if (load == LOAD_NONE) { buf[0] = 0; return; }
  if (load < 0) {
    int i = -load - 1;
    snprintf(buf, n, "Band %s", (i >= 0 && i < 5) ? BAND_NAMES[i] : "?");
    return;
  }
  int whole = load / 100, frac = load % 100;
  if (frac == 0) snprintf(buf, n, "%d kg", whole);
  else if (frac % 10 == 0) snprintf(buf, n, "%d,%d kg", whole, frac / 10);
  else snprintf(buf, n, "%d,%02d kg", whole, frac);
}

/* Last eine Stufe hoch (dir = 1) oder runter (dir = -1).
 * Kurzhantel: nächstes Gewicht, das mit den Scheiben geht. Sonst kg in Schrittweite, Band in der Liste. */
int16_t load_step(int16_t load, int dir, uint8_t step_q, uint8_t db) {
  if (load == LOAD_NONE) return load;
  if (load >= 0 && (db == DB_PAIR || db == DB_SINGLE) && g_plan.db_n[db - 1] > 0) {
    const int16_t *st = g_plan.db_steps[db - 1];
    int n = g_plan.db_n[db - 1];
    if (dir > 0) {
      for (int i = 0; i < n; i++) if (st[i] > load) return st[i];
      return st[n - 1];
    }
    for (int i = n - 1; i >= 0; i--) if (st[i] < load) return st[i];
    return st[0];
  }
  if (load < 0) {
    int i = -load - 1 + dir;
    if (i < 0) i = 0;
    if (i > 4) i = 4;
    return -(i + 1);
  }
  int step = step_q * 25; // step_q = kg × 4 → kg × 100
  int v = load + dir * step;
  if (v < 0) v = 0;
  if (v > 30000) v = 30000;
  return v;
}
