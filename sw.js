// Cache a complete release before retiring the previous one. Never cache API requests.
importScripts("./generated/shell.js");
const prefix = "stubs-shell-" + self.registration.scope + "-";
const version = prefix + shellVersion;
const urlFor = (path) => new URL(path, self.registration.scope).href;
const assets = new Set(shellFiles.map(urlFor));
const indexUrl = urlFor("index.html");
// How long opening the app may wait for the network when a saved copy is ready.
const PATIENCE = 2500;

// The page names its scripts and stylesheet by fingerprint, such as generated/app.js?v=1a2b.
const BUNDLES = /generated\/(?:app\.css|(?:app|account|map|badges|letterboxd)\.js)\?v=[0-9a-f]+/g;
const isBundle = (url) => /\/generated\/(?:app\.css|(?:app|account|map|badges|letterboxd)\.js)$/.test(url.pathname) && url.href.startsWith(self.registration.scope);
async function matches(response, expected) {
  const text = (await response.text()).replaceAll("\r", "");
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("").startsWith(expected);
}
// During an upload the host can briefly answer with a file from the previous release.
async function download(url) {
  const response = await fetch(new Request(url, { cache: "reload" }));
  if (!response.ok) throw Error("Couldn't download " + url);
  const expected = new URL(url).searchParams.get("v");
  if (expected && !(await matches(response.clone(), expected))) throw Error("Not the expected version of " + url);
  return response;
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(version);
      await Promise.all([...assets].map(async (url) => cache.put(url, await download(url))));
      const page = await (await cache.match(indexUrl)).text();
      if (!shellFiles.filter((f) => f.includes("?v=")).every((f) => page.includes(f))) throw Error("The page is from another release");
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

// The newest page, once everything it needs to start is here too.
async function latestPage(request, cache) {
  const response = await fetch(request);
  if (!response.ok) throw Error("The site answered " + response.status);
  const names = new Set((await response.clone().text()).match(BUNDLES));
  await Promise.all([...names].map(urlFor).map(async (url) => {
    if (!(await cache.match(url))) await cache.put(url, await download(url));
  }));
  return response;
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET" || request.headers.has("Authorization")) return;
  const url = new URL(request.url);
  if (request.mode === "navigate" && [self.registration.scope, indexUrl].includes(url.origin + url.pathname)) {
    const opened = caches.open(version), latest = opened.then((cache) => latestPage(request, cache));
    event.waitUntil(latest.catch(() => {}));
    event.respondWith(
      (async () => {
        const saved = await (await opened).match(indexUrl);
        if (!saved) return latest.catch(() => fetch(request));
        const giveUp = new Promise((done) => setTimeout(done, PATIENCE, saved));
        return Promise.race([latest.catch(() => saved), giveUp]);
      })(),
    );
    return;
  }
  // Everything else belongs to a release, so the saved copy is always the right one.
  if (assets.has(url.href) || isBundle(url))
    event.respondWith(caches.open(version).then((cache) => cache.match(url.href)).then((saved) => saved || fetch(request)));
});
