/* طلّة — keeps the app's own files on the phone so it opens fast and works on weak venue Wi-Fi.
   Always tries the network first, so a new version shows up straight away. Photos and Google calls are never cached here. */
const CACHE = "talla-shell-v2";
self.addEventListener("install", (e) => { self.skipWaiting(); });
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== "GET" || u.origin !== location.origin) return;
  e.respondWith(
    fetch(r).then((res) => {
      if (res.ok && res.type === "basic") { const c = res.clone(); caches.open(CACHE).then((x) => x.put(r, c)); }
      return res;
    }).catch(() => caches.match(r, { ignoreSearch: false }).then((m) => m || caches.match(r, { ignoreSearch: true })))
  );
});
