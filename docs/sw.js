var CACHE = 'waitless-v8';
var ASSETS = [
  './', './index.html', './css/app.css?v=7',
  './js/engine.js?v=7', './js/data.js?v=7', './js/config.js?v=7',
  './js/assistant.js?v=7', './js/app.js?v=7',
  './js/digital-twin-engine.js?v=2', './js/responsible-ai.js?v=1', './js/digital-twin.js?v=2',
  './js/loadworker.js?v=6', './manifest.webmanifest', './icon.svg'
];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) {
    return c.addAll(ASSETS);
  }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request).then(function (res) {
    if (new URL(e.request.url).origin === location.origin) {
      var c = res.clone();
      caches.open(CACHE).then(function (k) { k.put(e.request, c); });
    }
    return res;
  }).catch(function () {
    return caches.match(e.request).then(function (r) { return r || caches.match('./index.html'); });
  }));
});
