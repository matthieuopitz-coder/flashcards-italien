// Service worker de l'appli Flashcards.
// Réseau d'abord : chaque mise à jour publiée sur GitHub arrive au lancement suivant (compter jusqu'à 10 minutes).
// Le cache sert en secours : hors ligne, si GitHub répond par une erreur, ou s'il met plus de 2,5 s à répondre.
const PREFIX = "flashcards-v";
const CACHE = PREFIX + "8.27";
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
  // Réseau trop lent : au bout de 2,5 s on ouvre la version gardée sur l'appareil. Le téléchargement continue
  // en arrière-plan et la nouvelle version servira au lancement suivant.
  const net = fetch(req).then((res) => {
    if (!res.ok || req.mode !== "navigate") return res;
    return res.arrayBuffer().then((b) => new Response(b, { headers: { "Content-Type": res.headers.get("Content-Type") || "text/html; charset=utf-8" } }));
  });
  e.waitUntil(net.then((res) => {
    if (res.ok && !url.search) { const copy = res.clone(); return caches.open(CACHE).then((c) => c.put(req, copy)); }
  }).catch(() => {}));
  const best = net.then((res) => res.ok ? res : fromCache(req).then((hit) => hit || res), () => fromCache(req).then((hit) => hit || Response.error()));
  const late = new Promise((go) => setTimeout(go, 2500)).then(() => fromCache(req)).then((hit) => hit || best);
  e.respondWith(Promise.race([best, late]));
});
