/**
 * Umai.AI service worker (manual, no next-pwa — required by `output: "export"`).
 *
 * Strategy:
 * - Precache the offline fallback page + manifest on install.
 * - Cache-first for same-origin /_next/static/* and /static/audio/* GETs.
 *   Cross-origin requests (e.g. backend audio at http://localhost:8000) are
 *   never touched here — same-origin check happens before any cache write to
 *   avoid CORS cache poisoning / opaque-response bloat.
 * - Navigation requests: network-first, falling back to the precached
 *   /offline.html when the network is unavailable.
 * - Old cache versions are removed on activate.
 */

// Bump this on any change to the caching logic below so activate() clears
// out the previous version's entries.
const CACHE_VERSION = "v1";
const CACHE_NAME = `umai-static-${CACHE_VERSION}`;

const PRECACHE_URLS = ["/offline.html", "/manifest.json"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_URLS))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key !== CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

/** True for GET requests we're willing to cache-first: same-origin static assets. */
function isCacheableStaticRequest(request, url) {
  if (request.method !== "GET") return false;
  if (url.origin !== self.location.origin) return false;
  return (
    url.pathname.startsWith("/_next/static/") ||
    url.pathname.startsWith("/static/audio/")
  );
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Navigation requests: network-first, offline fallback on failure.
  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).catch(() =>
        caches.match("/offline.html").then((cached) => cached || Response.error()),
      ),
    );
    return;
  }

  // Same-origin static assets: cache-first, populate cache on first fetch.
  if (isCacheableStaticRequest(request, url)) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          // Only cache successful, basic (same-origin) responses.
          if (response.ok && response.type === "basic") {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
          }
          return response;
        });
      }),
    );
    return;
  }

  // Everything else (including all cross-origin requests): default browser
  // behavior — no interception, no caching.
});
