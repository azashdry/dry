// AdusTech service worker: keeps the app installable and works offline for the app shell.
const CACHE = "adustech-v3";
const SHELL = ["./", "./index.html", "./i18n.js", "./firebase.js", "./certificate.js", "./imgbb-upload.js",
  "./manifest.webmanifest", "./icon-192.png", "./icon-512.png"];
// Firebase code is needed to open the app offline. The URLs carry a version, so cache-first is safe.
const SDK = "https://www.gstatic.com/firebasejs/12.1.0/";
SHELL.push(SDK + "firebase-app.js", SDK + "firebase-auth.js", SDK + "firebase-firestore.js");

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => Promise.all(SHELL.map(u => c.add(u).catch(() => {})))));
  self.skipWaiting();
});
self.addEventListener("activate", e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// Network first (so updates show immediately); fall back to the cache when offline.
// Other cross-origin requests (database, imgbb, YouTube) are never touched here.
self.addEventListener("fetch", e => {
  const r = e.request, u = new URL(r.url);
  if (r.method === "GET" && r.url.startsWith(SDK)) {
    e.respondWith(caches.match(r.url).then(m => m || fetch(r).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(r.url, copy)); }
      return res;
    })));
    return;
  }
  if (r.method !== "GET" || u.origin !== location.origin) return;
  e.respondWith(
    fetch(r).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(r, copy)); }
      return res;
    }).catch(() => caches.match(r).then(m => m || (r.mode === "navigate" && u.pathname.endsWith("/") ? caches.match("./index.html") : Response.error())))
  );
});
