const PREFIX = "meteo-gpx-";
const CACHE = PREFIX + "v1.07";
const ASSETS = ["./", "./index.html", "./manifest.json", "./config.properties"];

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