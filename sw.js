/* Service worker : fonctionne hors connexion (cache des fichiers de l'application uniquement). */
var VERSION = 'pms-v4';
var FICHIERS = ['./', './index.html', './style.css', './core.js', './app.js', './simple.js', './import.js', './icon.js', './manifest.webmanifest', './icon.svg'];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) { return c.addAll(FICHIERS); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (cles) {
    return Promise.all(cles.filter(function (k) { return k !== VERSION; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(caches.open(VERSION).then(function (cache) {
    return cache.match(req, { ignoreSearch: true }).then(function (enCache) {
      var reseau = fetch(req).then(function (rep) { if (rep && rep.ok) cache.put(req, rep.clone()); return rep; })
        .catch(function () { return enCache || (req.mode === 'navigate' ? cache.match('./index.html') : undefined); });
      return enCache || reseau;
    });
  }));
});
