// Keeps the phone app's own files (page, styles, scripts, icons) on the phone, so it opens at once, even with no
// signal. Each open serves the kept copy and fetches a fresh one behind it: a publish shows from the next open.
// Your data never passes through here: OneDrive and Microsoft sign-in are other sites, fetched by the page itself.
"use strict";
const KEEP = "chores-shell-v106";   // v106: Fitbit hint in the brief (22 Dec)
const SHELL = ["./", "style.css?v=1.9.4", "recipes.css?v=1.9.4", "phone.css?v=1.9.4", "config.js?v=1.9.4", "exercises.js?v=1.9.4", "logic.js?v=1.9.4",
  "cloud.js?v=1.9.4", "local.js?v=1.9.4", "pc.js?v=1.9.4", "app.js?v=1.9.5", "phone.js?v=1.9.5", "recipes.js?v=1.9.4", "review.css?v=1.9.4", "review.js?v=1.9.4", "lift-guide.js?v=1.9.4", "lift-page.js?v=1.9.4", "lift-page.css?v=1.9.4", "history.js?v=1.9.4", "history.css?v=1.9.4", "gym-ui.js?v=1.9.4", "session.js?v=1.9.4", "tab-kit.js?v=1.9.5", "tab-schedule.js?v=1.9.5", "tab-strength.js?v=1.9.5", "tab-body.js?v=1.9.5", "tab-coach.js?v=1.9.5", "tab-strength.css?v=1.9.5", "tab-body.css?v=1.9.5", "gym-tabs.css?v=1.9.5", "gym-owner.css?v=1.9.5", "icon-192.png", "manifest.webmanifest"];

self.addEventListener("install", (e) => {
  // one by one, so a renamed file can't stop the rest being kept (the page fills any gap on its first open)
  e.waitUntil(caches.open(KEEP).then((c) => Promise.all(SHELL.map((u) => c.add(u).catch(() => {})))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith("chores-") && k !== KEEP && k !== "chores-photos").map((k) => caches.delete(k))))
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

// Rest-over ping (push-worker/): the rest server pushes when a rest ends; show it on the lock screen.
// Always shown: iOS drops a web app's push permission if a push arrives and nothing is shown.
self.addEventListener("push", (e) => {
  let n = {};
  try { const d = e.data ? e.data.json() : {}; n = d.notification || d; } catch { /* plain text or empty */ }
  e.waitUntil(self.registration.showNotification(n.title || "Rest over", { body: n.body || "Time for your next set.", tag: "rest", renotify: true, icon: "icon-192.png" }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((cs) => (cs.length ? cs[0].focus() : self.clients.openWindow("./"))));
});
