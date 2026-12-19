import { ROLES, SLUGS } from "@/components/shell/nav";

/** Every page is prerendered, so the whole app can be cached up front and opened with no network. */
const pages = ["/", ...ROLES.map((r) => `/login/${r}`), ...ROLES.flatMap((r) => [`/${r}`, ...SLUGS[r].filter(Boolean).map((s) => `/${r}/${s}`)])];
const version = process.env.VERCEL_GIT_COMMIT_SHA ?? String(Date.now());

const script = `
const VERSION = "gunivan-${version}";
const PAGES = ${JSON.stringify(pages)};
const ASSET = /\\/_next\\/static\\/[^"'\\\\\\s)<>]+/g;

self.addEventListener("install", (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    const seen = new Set();
    const grab = async (url) => {
      if (seen.has(url)) return;
      seen.add(url);
      try {
        const res = await fetch(url, { cache: "reload" });
        if (!res.ok) return;
        await cache.put(url, res.clone());
        const type = res.headers.get("content-type") || "";
        if (/html|css|javascript/.test(type)) {
          const found = (await res.text()).match(ASSET) || [];
          await Promise.all([...new Set(found)].map(grab));
        }
      } catch (_) { /* one failure must not block the rest */ }
    };
    await Promise.all(["/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png", ...PAGES].map(grab));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== self.location.origin || url.pathname === "/sw.js") return;
  const isPage = req.mode === "navigate";
  const isAsset = url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/") || url.pathname === "/manifest.webmanifest";
  if (!isPage && !isAsset) return;
  if (isAsset) {
    // Hashed files never change: cache first.
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => { if (res.ok) { const c = res.clone(); caches.open(VERSION).then((x) => x.put(req, c)); } return res; })));
    return;
  }
  // Pages: network first so a new deploy shows at once, cached copy when offline.
  e.respondWith(
    fetch(req).then((res) => { if (res.ok) { const c = res.clone(); caches.open(VERSION).then((x) => x.put(url.pathname, c)); } return res; })
      .catch(async () => (await caches.match(url.pathname)) || (await caches.match("/login/student")) || (await caches.match("/")) || Response.error()),
  );
});
`;

export function GET() {
  return new Response(script, { headers: { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-cache" } });
}
