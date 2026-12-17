// Crossguess service worker: lets the game load and play with no connection.
// - On install it saves everything the game needs (page, boards, word list, icons).
// - The page and boards are fetched fresh when online (so updates show up), with the
//   saved copy as the fallback offline.
// - The big word list, icons and fonts are served from the saved copy straight away
//   and quietly refreshed in the background.
// Bump VERSION when the list of files below changes.
const VERSION = "v1";
const CACHE = "crossguess-" + VERSION;
const CORE = ["./", "index.html", "levels.json", "words.txt", "manifest.json", "icon-180.png", "icon-192.png", "icon-512.png"];
const FRESH_FIRST = /\/(index\.html|levels\.json)?$/; // the page itself and the boards

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("crossguess-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  const sameOrigin = url.origin === location.origin;
  const isFont = url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com";
  if (!sameOrigin && !isFont) return;

  if (sameOrigin && (req.mode === "navigate" || FRESH_FIRST.test(url.pathname))) {
    e.respondWith(freshFirst(req));
  } else {
    e.respondWith(savedFirst(req, e));
  }
});

async function freshFirst(req) {
  const cache = await caches.open(CACHE);
  try {
    const res = await fetch(req);
    if (res.ok) cache.put(req, res.clone());
    return res;
  } catch (err) {
    return (await cache.match(req, { ignoreSearch: true })) || (await cache.match("index.html")) || Response.error();
  }
}

async function savedFirst(req, e) {
  const cache = await caches.open(CACHE);
  const saved = await cache.match(req, { ignoreSearch: true });
  const refresh = fetch(req)
    .then((res) => { if (res.ok || res.type === "opaque") cache.put(req, res.clone()); return res; })
    .catch(() => null);
  if (saved) { e.waitUntil(refresh); return saved; }
  return (await refresh) || Response.error();
}
