// Service worker de l'appli Flashcards.
// Réseau d'abord : chaque mise à jour publiée sur GitHub arrive au lancement suivant (compter jusqu'à 10 minutes).
// Le cache ne sert qu'en secours : hors ligne, ou si GitHub répond par une erreur.
const PREFIX = "flashcards-v";
const CACHE = PREFIX + "8.22";
const LIBS = "flashcards-lib-firebase-11.0.2";     // bibliothèque Firebase : version figée, gardée pour démarrer hors ligne
const ASSETS = ["./", "./index.html", "./manifest.json", "./icon-192.png", "./icon-512.png", "./layer_fr.png", "./layer_it.png", "./layer_ar.png"];

self.addEventListener("install", (e) => {
  // Un fichier manquant ne doit pas bloquer la mise à jour.
  e.waitUntil(caches.open(CACHE).then((c) => Promise.all(ASSETS.map((a) => c.add(a).catch(() => {})))));
  self.skipWaiting();
});

// Ne supprime que ses propres anciens caches : la vraie appli et la version test sont sur le même domaine.
function clean() {
  return caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k))));
}
self.addEventListener("activate", (e) => { e.waitUntil(clean().then(() => self.clients.claim())); });

// Cherche uniquement dans le cache de cette version, jamais dans un reste d'une version précédente.
function fromCache(req) {
  return caches.open(CACHE).then((c) => c.match(req, { ignoreSearch: req.mode === "navigate" })
    .then((r) => r || (req.mode === "navigate" ? c.match("./index.html") : undefined)));
}

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  if (url.hostname === "www.gstatic.com" && url.pathname.startsWith("/firebasejs/11.0.2/")) {
    e.respondWith(caches.open(LIBS).then((c) => c.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) c.put(req, res.clone());
      return res;
    }))));
    return;
  }
  if (url.origin !== self.location.origin) return;  // connexion et base de données : jamais interceptées

  if (req.mode === "navigate") e.waitUntil(clean());   // l'ancienne version peut recréer son cache juste après la mise à jour
  e.respondWith(
    fetch(req).then((res) => {
      if (!res.ok) return fromCache(req).then((hit) => hit || res);
      if (!url.search) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {}); }
      return res;
    }).catch(() => fromCache(req).then((hit) => hit || Response.error()))
  );
});
