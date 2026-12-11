// Keeps the phone app's own files (page, styles, scripts, icons) on the phone, so it opens at once, even with no
// signal. Each open serves the kept copy and fetches a fresh one behind it: a publish shows from the next open.
// Your data never passes through here: OneDrive and Microsoft sign-in are other sites, fetched by the page itself.
"use strict";
const KEEP = "chores-shell-v56";
const SHELL = ["./", "style.css?v=1.9.3", "recipes.css?v=1.9.3", "phone.css?v=1.9.3", "config.js?v=1.9.3", "exercises.js?v=1.9.3", "logic.js?v=1.9.3",
  "cloud.js?v=1.9.3", "local.js?v=1.9.3", "pc.js?v=1.9.3", "app.js?v=1.9.3", "phone.js?v=1.9.3", "recipes.js?v=1.9.3", "review.css?v=1.9.3", "review.js?v=1.9.3", "icon-192.png", "manifest.webmanifest"];

self.addEventListener("install", (e) => {
  // one by one, so a renamed file can't stop the rest being kept (the page fills any gap on its first open)
  e.waitUntil(caches.open(KEEP).then((c) => Promise.all(SHELL.map((u) => c.add(u).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== KEEP).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin) return;
  // the page itself: one kept copy, whatever is after the ? (the sign-in comes back with ?code=...)
  const key = req.mode === "navigate" ? new URL("./", location.href).href : req;
  e.respondWith(caches.open(KEEP).then(async (c) => {
    const kept = await c.match(key);
    const fresh = fetch(req, { cache: "no-cache" }).then((res) => {
      if (res.ok && res.type === "basic") c.put(key, res.clone());
      return res;
    });
    if (kept) { e.waitUntil(fresh.catch(() => {})); return kept; }
    return fresh;
  }));
});
