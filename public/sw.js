// Минимальный сервис-воркер: нужен, чтобы сайт можно было установить как приложение.
// Запросы к API не кэшируем, чтобы меню и заказы всегда были свежими.
const CACHE = 'maarek-shell-v2';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api')) return;
  // Сначала сеть, при отсутствии интернета — последняя сохранённая копия.
  e.respondWith(
    fetch(req)
      .then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(req, copy));
        return res;
      })
      .catch(() => caches.match(req).then((r) => r || caches.match('/'))),
  );
});

// ───────── Пуш о новых бронях (админка) ─────────
// Сервер присылает { title, body, url, tag }. Показываем уведомление всегда: этого требуют iOS и Chrome.
self.addEventListener('push', (e) => {
  let data = {};
  try {
    data = e.data ? e.data.json() : {};
  } catch {
    data = { body: e.data ? e.data.text() : '' };
  }
  const options = {
    body: data.body || '',
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    data: { url: data.url || '/admin?tab=bookings' },
  };
  if (data.tag) options.tag = data.tag;
  e.waitUntil(self.registration.showNotification(data.title || 'Маарек', options));
});

// Нажатие на уведомление открывает вкладку «Брони» (или переключает уже открытое приложение на неё).
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || '/admin?tab=bookings', location.origin).href;
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      const client = list.find((c) => new URL(c.url).origin === location.origin);
      if (client) return client.focus().then((c) => (c && 'navigate' in c ? c.navigate(url) : c));
      return self.clients.openWindow(url);
    }),
  );
});
