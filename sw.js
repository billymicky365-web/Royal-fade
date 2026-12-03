// Toujours le réseau d'abord ; la copie gardée sert seulement sans connexion
self.addEventListener("fetch", e => {
  if (e.request.method !== "GET" || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok) { const copy = r.clone(); caches.open("rf1").then(c => c.put(e.request, copy)); }
    return r;
  }).catch(() => caches.match(e.request)));
});
