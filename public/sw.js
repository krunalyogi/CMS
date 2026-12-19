// Gunivan service worker: keeps the app shell usable offline. Bump VERSION to clear old caches.
const VERSION = "gunivan-v1";
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin) return;
  const cacheable = url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/") || req.mode === "navigate" || url.pathname.endsWith(".png") || url.pathname.endsWith(".svg");
  if (!cacheable) return;
  // Network first so a new deploy shows up at once; fall back to the cache when offline.
  e.respondWith(
    fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req).then((hit) => hit || caches.match("/") || Response.error())),
  );
});
