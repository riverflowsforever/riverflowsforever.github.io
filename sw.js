// 업무 진행 노트 — 오프라인 캐시 + 백그라운드 알림 확인
const CACHE = 'upmu-v2', DATA = 'upmu-data';
const FILES = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', './apple-touch-icon.png'];
const u = n => new URL(n, self.registration.scope).href;

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE && k !== DATA).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || req.url.includes('/__')) return;
  if (req.mode === 'navigate') {   // 앱 화면: 네트워크 우선(업데이트 반영), 안 되면 캐시
    e.respondWith(fetch(req).then(r => { const c = r.clone(); caches.open(CACHE).then(x => x.put('./index.html', c)); return r; })
      .catch(() => caches.match('./index.html')));
    return;
  }
  e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(r => {
    if (r.ok || r.type === 'opaque') { const c = r.clone(); caches.open(CACHE).then(x => x.put(req, c)); }
    return r;
  }).catch(() => hit)));
});

// 앱이 꺼져 있을 때: 안드로이드가 허용하는 간격으로 깨워 지난 알림을 보냄
async function checkAlarms() {
  const c = await caches.open(DATA);
  const r = await c.match(u('__alarms')); if (!r) return;
  const list = await r.json();
  const fr = await c.match(u('__fired')); const fired = fr ? await fr.json() : [];
  const now = Date.now(); let changed = false;
  for (const a of list) {
    if (a.ms <= now && now - a.ms < 3 * 864e5 && !fired.includes(a.key)) {
      await self.registration.showNotification(a.title, { body: a.body, tag: a.key, icon: 'icon-192.png', badge: 'icon-192.png', vibrate: [200, 100, 200], requireInteraction: true });
      fired.push(a.key); changed = true;
    }
  }
  if (changed) await c.put(u('__fired'), new Response(JSON.stringify(fired.slice(-500)), { headers: { 'Content-Type': 'application/json' } }));
}
self.addEventListener('periodicsync', e => { if (e.tag === 'upmu-alarm') e.waitUntil(checkAlarms()); });
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(ws => {
    for (const w of ws) if ('focus' in w) return w.focus();
    return clients.openWindow(self.registration.scope);
  }));
});
