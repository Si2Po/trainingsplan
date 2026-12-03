/* Verbindung zum Handy (AppMessage ↔ PebbleKit JS ↔ Server `POST sync`).
 *
 * Die Uhr schickt alle noch nicht bestätigten Ereignisse (+ welche Vorab-Einheit sie hat).
 * Antwort: ACK (bis zu welcher Nummer der Server alles hat), ggf. neue Vorab-Einheit (PLAN),
 * Änderungen fürs nächste Mal (UPS), Hinweis (NOTE) oder Fehler (ERR),
 * Stand der gemeinsamen Einheit mit dem Handy (RUN, siehe rx_apply in data.c).
 */
#pragma once
#include <pebble.h>

typedef enum { COMM_IDLE = 0, COMM_BUSY, COMM_OK, COMM_OFFLINE, COMM_ERR } CommState;
typedef enum { COMM_EV_STATE = 0, COMM_EV_PLAN, COMM_EV_UPS, COMM_EV_MSG, COMM_EV_RUN } CommEvent;
typedef void (*CommCb)(CommEvent ev, const char *text);

void comm_init(CommCb cb);
void comm_sync(int want);   // sofort; want = 0 (A) / 1 (B) zum Tauschen, sonst -1
void comm_sync_later(void); // in ein paar Minuten
void comm_sync_in(uint32_t ms); // nach ms (frühere Planung wird ersetzt)
CommState comm_state(void);
const char *comm_error(void);
