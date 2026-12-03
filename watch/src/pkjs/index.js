// PebbleKit JS: nur Bote zwischen Uhr (AppMessage) und Server (POST sync). Keine Trainings-Logik.
// iOS: XMLHttpRequest statt fetch.

var API = 'https://ooobavjqffkmwpnwfhcc.supabase.co/functions/v1/api/';
// Einstellungsseite = Web-App. Im Emulator die lokal laufende Web-App (cd web && python3 -m http.server 8080).
var CONFIG_URL = 'https://si2po.github.io/trainingsplan/?pebble=1';
var CONFIG_URL_DEV = 'http://localhost:8080/?pebble=1';

function isEmulator() {
  var w = Pebble.getActiveWatchInfo && Pebble.getActiveWatchInfo();
  return !!(w && /^qemu/.test(w.model || ''));
}

function send(msg) {
  Pebble.sendAppMessage(msg, null, function (e) { console.log('An die Uhr fehlgeschlagen: ' + JSON.stringify(e)); });
}

function post(path, body, token, done) {
  var x = new XMLHttpRequest();
  x.open('POST', API + path);
  x.setRequestHeader('Content-Type', 'application/json');
  x.setRequestHeader('X-Device-Token', token);
  x.timeout = 20000;
  x.onload = function () {
    var j = {};
    try { j = JSON.parse(x.responseText); } catch (e) {}
    done(x.status, j);
  };
  x.onerror = x.ontimeout = function () { done(0, {}); };
  x.send(JSON.stringify(body));
}

function sync(p) {
  var token = localStorage.getItem('token');
  if (!token) {
    send({ ERR: 'Nicht verbunden. In der Pebble-App bei Training auf Einstellungen tippen.' });
    return;
  }
  var body = { events: p.EVENTS || [], want: p.WANT };
  if (p.HAVE_PID) body.have = { pid: p.HAVE_PID, week: p.HAVE_WEEK };
  if (p.RX !== undefined) body.rx = p.RX; // gemeinsame Einheit: so viele Handy-Ereignisse hat die Uhr
  post('sync', body, token, function (status, r) {
    if (status !== 200) {
      send({ ERR: status === 401 ? 'Schlüssel ungültig. Uhr in den Einstellungen neu verbinden.'
                 : status ? 'Server: ' + (r.error || status) : 'Keine Internetverbindung' });
      return;
    }
    var m = { ACK: r.ack };
    if (r.plan) m.PLAN = r.plan;
    if (r.ups) m.UPS = r.ups;
    if (r.note) m.NOTE = r.note;
    if (r.run) m.RUN = r.run;
    send(m);
  });
}

Pebble.addEventListener('ready', function () { send({ READY: 1 }); });

Pebble.addEventListener('appmessage', function (e) {
  if (e.payload.SYNC) sync(e.payload);
});

Pebble.addEventListener('showConfiguration', function () {
  Pebble.openURL(isEmulator() ? CONFIG_URL_DEV : CONFIG_URL);
});

// Die Einstellungsseite gibt den Geräte-Schlüssel zurück: pebblejs://close#{"token":"…"}
Pebble.addEventListener('webviewclosed', function (e) {
  if (!e || !e.response) return;
  try {
    var r = JSON.parse(decodeURIComponent(e.response));
    if (r.token) {
      localStorage.setItem('token', r.token);
      send({ READY: 1 }); // Uhr startet damit einen Sync
    }
  } catch (x) {
    console.log('Antwort der Einstellungsseite unlesbar');
  }
});
