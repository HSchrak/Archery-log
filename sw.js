// Service worker: keeps a copy of the app on the phone so it opens offline.
const CACHE = "archery-v6-5";
const FILES = ["./", "index.html", "style.css", "scoring.js", "app.js",
               "manifest.webmanifest", "icon-192.png", "icon-512.png", "apple-touch-icon.png"];

// "no-cache" = always ask the server whether a file changed, so updates show up promptly.
const fresh = (request) => fetch(request, { cache: "no-cache" });

// Install: download every app file into the cache.
self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE)
    .then((c) => Promise.all(FILES.map((f) => fresh(f).then((res) => {
      if (!res.ok) throw new Error("could not download " + f);
      return c.put(f, res);
    }))))
    .then(() => self.skipWaiting()));
});

// Activate: delete caches left over from older versions.
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Every request: answer from the cache right away, and quietly refresh the
// cache from the network if there is one. Updates show up on the next open.
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  e.respondWith(caches.open(CACHE).then(async (cache) => {
    const hit = await cache.match(e.request, { ignoreSearch: true });
    const network = fresh(e.request)
      .then((res) => { if (res.ok) cache.put(e.request, res.clone()); return res; })
      .catch(() => hit);
    return hit || network;
  }));
});
