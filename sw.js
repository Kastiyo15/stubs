// Cache a complete release before retiring the previous one. Never cache API requests.
importScripts("./generated/shell.js");
const prefix = "stubs-shell-" + self.registration.scope + "-";
const version = prefix + shellVersion;
const urlFor = (path) => new URL(path, self.registration.scope).href;
const assets = new Set(shellFiles.map(urlFor));

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(version);
      await cache.addAll([...assets].map((url) => new Request(url, { cache: "reload" })));
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key.startsWith(prefix) && key !== version) await caches.delete(key);
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET" || request.headers.has("Authorization")) return;
  const url = new URL(request.url);
  const page =
    request.mode === "navigate" &&
    [self.registration.scope, urlFor("index.html")].includes(url.origin + url.pathname);
  const key = page ? urlFor("index.html") : url.href;
  if (!assets.has(key)) return;

  event.respondWith(
    (async () => {
      const cache = await caches.open(version);
      try {
        const response = await fetch(request);
        if (response.status < 500) return response;
        return (await cache.match(key)) || response;
      } catch {
        return (await cache.match(key)) || Response.error();
      }
    })(),
  );
});
