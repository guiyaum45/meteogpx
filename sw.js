const PREFIX = "meteo-gpx-";
const VERSION = "1.14";
const CACHE = PREFIX + VERSION;
const ASSETS = [
  "./",
  "./index.html",
  "./manifest.json",
  "./assets/content/copyright.md",
  "./assets/content/credits.md",
  "./assets/css/base.css",
  "./assets/css/flatpickr.css",
  "./assets/css/forms.css",
  "./assets/css/map.css",
  "./assets/css/settings.css",
  "./assets/css/recent.css",
  "./assets/css/results.css",
  "./assets/css/table.css",
  "./assets/data/config.properties",
  "./assets/images/favicon-256.png",
  "./assets/js/air.js",
  "./assets/js/app.js",
  "./assets/js/arrows.js",  
  "./assets/js/charts.js",
  "./assets/js/config.js",
  "./assets/js/constants.js",  
  "./assets/js/controls.js",
  "./assets/js/credits.js",
  "./assets/js/events.js",
  "./assets/js/export.js",
  "./assets/js/geo.js",  
  "./assets/js/main.js",  
  "./assets/js/map.js",
  "./assets/js/recent.js",
  "./assets/js/settings.js",
  "./assets/js/state.js",
  "./assets/js/summary-icons.js",  
  "./assets/js/theme.js",
  "./assets/js/ui.js",  
  "./assets/js/utils.js",
  "./assets/js/weather.js"
];

self.addEventListener('install', event => {
  self.skipWaiting(); // n'attend pas la fermeture de l'appli
  event.waitUntil(
    caches.open(CACHE).then(cache =>
      cache.addAll(ASSETS.map(f => new Request(f, { cache: 'reload' })))
    )
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(noms => Promise.all(
        noms.filter(n => n.startsWith(PREFIX) && n !== CACHE)
            .map(n => caches.delete(n))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET' || !req.url.startsWith(self.location.origin)) return;

  event.respondWith(
    fetch(req.url, { cache: 'no-cache' })
      .then(reponse => {
        if (reponse.ok) {
          const copie = reponse.clone();
          event.waitUntil(caches.open(CACHE).then(c => c.put(req, copie)));
        }
        return reponse;
      })
      .catch(() => caches.match(req))
  );
});