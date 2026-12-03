// Service Worker: legt die App auf dem Gerät ab, damit sie sofort und auch ohne Internet startet.
// Strategie „erst Gespeichertes, dann im Hintergrund erneuern“: Neue Versionen sind beim übernächsten Öffnen da.
// Anfragen an Supabase (Daten, Login) laufen nie über diesen Speicher – das macht lib.js (cachedApi).
const CACHE = "trainingsplan-v1";
const SHELL = [
  "./", "index.html", "style.css", "app.js", "lib.js", "run.js", "info.js", "fig.js", "data.js", "config.js",
  "views/heute.js", "views/training.js", "views/uebungen.js", "views/einstellungen.js", "views/verlauf.js",
  "manifest.webmanifest", "icon-180.png", "icon-192.png", "icon-512.png",
];
const FOREIGN = ["cdn.jsdelivr.net", "fonts.googleapis.com", "fonts.gstatic.com"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  const own = url.origin === location.origin;
  if (!own && !FOREIGN.includes(url.hostname)) return; // Supabase & Co.: immer direkt ins Netz

  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    // Seite selbst: Abfrage (?pebble=1) ignorieren, es gibt nur eine index.html
    const hit = await cache.match(req, { ignoreSearch: req.mode === "navigate" });
    const fresh = fetch(req).then((res) => {
      if (res.ok || res.type === "opaque") cache.put(req.mode === "navigate" ? "./" : req, res.clone());
      return res;
    }).catch(() => null);
    if (hit) {
      e.waitUntil(fresh);
      return hit;
    }
    return (await fresh) ?? new Response("Offline", { status: 503 });
  })());
});
