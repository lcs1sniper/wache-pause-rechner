const CACHE = "wpr-v13";
const ASSETS = [
  "./",
  "./index.html",
  "./manifest.json",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/apple-touch-icon.png"
];

// #region agent log
function debugLog(hypothesisId, location, message, data) {
  fetch("http://127.0.0.1:7269/ingest/93a6ff5c-d56f-410d-b37c-e7fd1c11cd3d", { method: "POST", headers: { "Content-Type": "application/json", "X-Debug-Session-Id": "26ba1f" }, body: JSON.stringify({ sessionId: "26ba1f", runId: "pre", hypothesisId, location, message, data, timestamp: Date.now() }) }).catch(() => {});
}
// #endregion

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(ASSETS)).then(() => {
      // #region agent log
      debugLog("D", "sw.js:install", "install completed", { cache: CACHE });
      // #endregion
      return self.skipWaiting();
    }).catch((error) => {
      // #region agent log
      debugLog("D", "sw.js:install", "install failed", { cache: CACHE, error: String(error) });
      // #endregion
      throw error;
    })
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key)))
    ).then(() => {
      // #region agent log
      debugLog("C", "sw.js:activate", "activate claimed clients", { cache: CACHE });
      // #endregion
      return self.clients.claim().then(() => self.clients.matchAll({ type: "window" })).then((clients) => Promise.all(clients.map((client) => client.navigate ? client.navigate(client.url) : Promise.resolve())));
    })
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;

  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  const path = url.pathname;
  if (path.endsWith("/sw.js")) {
    // #region agent log
    debugLog("B", "sw.js:fetch", "skip worker script", { path, strategy: "browser" });
    // #endregion
    return;
  }

  if (event.request.mode === "navigate") {
    event.respondWith((async () => {
      try {
        const response = await fetch(event.request);
        if (response && response.status === 200 && response.type === "basic") {
          const copy = response.clone();
          const cache = await caches.open(CACHE);
          await cache.put(event.request, copy);
        }
        // #region agent log
        debugLog("A", "sw.js:navigate", "network first", { path, status: response.status, strategy: "network" });
        // #endregion
        return response;
      } catch (error) {
        const cached = await caches.match(event.request) || await caches.match("./index.html");
        // #region agent log
        debugLog("A", "sw.js:navigate", "network failed, cache fallback", { path, cacheHit: Boolean(cached), strategy: "cache" });
        // #endregion
        return cached;
      }
    })());
    return;
  }

  const watched = path.endsWith("/index.html") || path.endsWith("/");

  event.respondWith(
    caches.match(event.request).then((cached) => {
      // #region agent log
      if (watched) debugLog(path.endsWith("/sw.js") ? "B" : "A", "sw.js:fetch", "fetch decision", { path, cacheHit: Boolean(cached), mode: event.request.mode, cache: CACHE });
      // #endregion
      const fetched = fetch(event.request)
        .then((response) => {
          if (response && response.status === 200 && response.type === "basic") {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put(event.request, copy));
          }
          return response;
        })
        .catch(() => cached);

      return cached || fetched;
    })
  );
});
