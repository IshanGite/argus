"use strict";
/* Keeps the app and the city on the device, so the safety screen opens with no network at all. */
const CACHE = "argus-flood-v11";
const PYODIDE = "https://cdn.jsdelivr.net/pyodide/";
const PUBLIC = ["./", "index.html", "flood.css", "flood.js", "signal.js", "prepare.js", "radio.js", "reconnect.js", "data/valley.json", "data/valley.png", "icon.svg", "app.webmanifest"];
const PLANNER = ["control.html", "style.css", "app.js", "desks.js", "safe.js", "intro.js", "local.js", "py-worker.js",
  "api/base", "api/warnings/resident", "api/warnings/reduced", "api/warnings/night"];

/* The public page must be saved; the city planner is saved too when its server is there. */
self.addEventListener("install", (e) => e.waitUntil(caches.open(CACHE).then(async (c) => {
  await c.addAll(PUBLIC);
  await Promise.allSettled(PLANNER.map((url) => c.add(url)));
  /* the in-browser planner, only present in the static build */
  const python = await fetch("py/files.json").then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (python) await Promise.allSettled(["files.json", ...python].map((f) => c.add("py/" + f)));
}).then(() => self.skipWaiting())));
self.addEventListener("activate", (e) => e.waitUntil(
  caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));

/* Fresh from the network when there is one; the saved copy when there is not. */
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.pathname.endsWith("/api/ping")) return;
  if (url.href.startsWith(PYODIDE)) {        // versioned files that never change: saved copy first
    e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
      return res;
    })));
    return;
  }
  if (url.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then((res) => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); }
    return res;
  }).catch(() => caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || new Response("offline", { status: 503 }))));
});
