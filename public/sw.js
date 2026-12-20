const CACHE_NAME = "depthcasts-shell-v7";
const AUDIO_CACHE_NAME = "depthcasts-offline-audio-v1";
const APP_SHELL = [
  "/manifest.json",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-maskable-192.png",
  "/icons/icon-maskable-512.png",
  "/icons/apple-touch-icon.png",
  "/icons/favicon-32.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((k) => k !== CACHE_NAME && k !== AUDIO_CACHE_NAME)
          .map((k) => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

async function buildRangeResponse(cachedResponse, rangeHeader) {
  // Opaque (no-cors) responses cannot be sliced into 206 byte ranges
  if (!rangeHeader || cachedResponse.type === "opaque") {
    return cachedResponse;
  }

  const arrayBuffer = await cachedResponse.arrayBuffer();
  const totalBytes = arrayBuffer.byteLength;
  const match = /bytes=(\d+)-(\d*)/.exec(rangeHeader);
  if (!match) {
    return new Response(arrayBuffer, {
      status: 200,
      headers: cachedResponse.headers,
    });
  }

  const start = Number(match[1]);
  const end = match[2] ? Math.min(Number(match[2]), totalBytes - 1) : totalBytes - 1;
  if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= totalBytes) {
    return new Response(null, {
      status: 416,
      headers: { "Content-Range": `bytes */${totalBytes}` },
    });
  }

  const sliced = arrayBuffer.slice(start, end + 1);
  const headers = new Headers(cachedResponse.headers);
  headers.set("Content-Range", `bytes ${start}-${end}/${totalBytes}`);
  headers.set("Content-Length", String(sliced.byteLength));
  headers.set("Accept-Ranges", "bytes");

  return new Response(sliced, {
    status: 206,
    statusText: "Partial Content",
    headers,
  });
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);

  // Serve pre-cached offline podcast audio (including byte-range 206 responses)
  // ONLY if it exists in AUDIO_CACHE_NAME; otherwise fall back directly to network.
  const isAudioRequest =
    request.destination === "audio" ||
    url.pathname.startsWith("/audio/") ||
    /\.(mp3|m4a|aac|ogg|wav)(\?|$)/i.test(url.pathname);

  if (isAudioRequest) {
    event.respondWith(
      caches
        .open(AUDIO_CACHE_NAME)
        .then((cache) => cache.match(request.url))
        .then((cached) => {
          if (!cached) {
            return fetch(request);
          }
          const rangeHeader = request.headers.get("range");
          if (rangeHeader && cached.type === "opaque") {
            // Try live range streaming when online; fall back to cached opaque audio offline
            return fetch(request).catch(() => cached);
          }
          return buildRangeResponse(cached, rangeHeader);
        })
        .catch(() => fetch(request))
    );
    return;
  }

  // Never intercept other cross-origin requests (RSS artwork, Cast SDK),
  // API routes, auth/login pages, or video range requests
  if (
    url.origin !== self.location.origin ||
    url.pathname.startsWith("/api/") ||
    url.pathname === "/login" ||
    url.pathname.startsWith("/admin") ||
    request.headers.has("range") ||
    request.destination === "video"
  ) {
    return;
  }

  event.respondWith(
    fetch(request)
      .then((res) => {
        if (res.ok && !res.redirected) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, clone)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(request))
  );
});
