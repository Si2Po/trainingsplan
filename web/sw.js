// Service Worker: legt die App auf dem Gerät ab, damit sie sofort und auch ohne Internet startet.
// Eigene Dateien: erst das Netz (neueste Version sofort), ohne Netz das Gespeicherte.
// Fremde Dateien (Supabase-Bibliothek, Schrift): erst das Gespeicherte, die ändern sich nicht.
// Anfragen an Supabase (Daten, Login) laufen nie über diesen Speicher – das macht lib.js (cachedApi).
const CACHE = "trainingsplan-v1";
const SHELL = [
  "./", "index.html", "style.css", "app.js", "lib.js", "run.js", "info.js", "progress.js", "fig.js", "data.js", "config.js",
  "version.js", "views/heute.js", "views/training.js", "views/uebungen.js", "views/einstellungen.js", "views/verlauf.js",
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
    const key = req.mode === "navigate" ? "./" : req; // ?pebble=1 usw.: es gibt nur eine index.html
    const hit = () => cache.match(key, { ignoreSearch: req.mode === "navigate" });
    const net = fetch(req, own ? { cache: "no-cache" } : undefined).then((res) => {
      if (res.ok || res.type === "opaque") cache.put(key, res.clone());
      return res;
    });
    if (!own) return (await hit()) ?? net; // Bibliothek/Schrift
    try {
      // Netz, aber nicht ewig warten (schlechter Empfang): nach 4 s das Gespeicherte
      return await Promise.race([net, new Promise((_, no) => setTimeout(() => no(new Error("langsam")), 4000))]);
    } catch {
      const old = await hit();
      if (old) { e.waitUntil(net.catch(() => {})); return old; }
      return net.catch(() => new Response("Offline", { status: 503 }));
    }
  })());
});
