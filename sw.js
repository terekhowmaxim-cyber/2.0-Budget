// Офлайн-кэш для «Мій Бюджет». Данные приложения живут в localStorage, здесь только файлы страницы.
var CACHE = 'budget-v3c';
var FILES = ['./', './index.html', './manifest.webmanifest', './icon-180.png', './icon-192.png', './icon-512.png'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) {
    // по одному: если какой-то иконки нет на сайте, остальное всё равно кэшируется
    return Promise.all(FILES.map(function (f) { return c.add(f).catch(function () {}); }));
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // курсы и Monobank всегда из сети
  var isApp = /\/(index\.html)?$/.test(url.pathname);
  if (isApp || req.mode === 'navigate') {
    // сначала сеть, чтобы обновления приходили сразу; без сети берём из кэша.
    // Под './index.html' кладём только саму страницу приложения: заглушка budget-app.html
    // иначе заняла бы её место, и без сети приложение уходило бы в бесконечный редирект.
    var cached = function () { return caches.match('./index.html').then(function (r) { return r || caches.match('./'); }); };
    // no-cache: всегда спрашиваем сервер (дешёвый 304), чтобы не получить страницу из HTTP-кэша
    var net = fetch(url.href, { cache: 'no-cache', credentials: 'same-origin', redirect: req.redirect || 'follow' }).then(function (r) {
      if (r && r.ok && isApp && !r.redirected) { var cp = r.clone(); caches.open(CACHE).then(function (c) { c.put('./index.html', cp); }); }
      return r;
    });
    // слабая сеть: через 6 секунд открываем сохранённую копию, свежая всё равно ляжет в кэш к следующему запуску
    e.respondWith(new Promise(function (resolve) {
      var done = false;
      var finish = function (r) { if (!done && r) { done = true; resolve(r); } };
      var t = setTimeout(function () { cached().then(finish); }, 6000);
      net.then(function (r) { clearTimeout(t); finish(r); }, function () {
        clearTimeout(t);
        cached().then(function (r) { if (r) finish(r); else finish(Response.error()); });
      });
    }));
    return;
  }
  e.respondWith(caches.match(req).then(function (r) {
    return r || fetch(req).then(function (resp) {
      if (resp && resp.ok) { var cp = resp.clone(); caches.open(CACHE).then(function (c) { c.put(req, cp); }); }
      return resp;
    });
  }));
});
