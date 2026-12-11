// Chores on the phone: today's chores, gym days, quick add. Same OneDrive files as the PC app.
"use strict";

const L = Logic;
const G = L.GYM;
const GYM_DEFAULTS = { goal: 3, time: "17:00", minutes: 75, prefer: [], done: [], picked: [], skipped: [],
  splits: L.ROUTINE, sessions: {}, workouts: {}, presets: null, weights: {}, weigh_every: 14, next_up: null, asks: {} };
const ON_PC = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
const DEMO = new URLSearchParams(location.search).has("demo") && ON_PC;
// On the PC (served by chores_service.pyw) the files are read on this computer, no sign-in; ?cloud uses OneDrive.
const LOCAL = ON_PC && !DEMO && !new URLSearchParams(location.search).has("cloud");
const Store = DEMO ? demoStore() : LOCAL ? LocalStore : Cloud;

const S = { tab: "today", tasks: [], gym: { ...GYM_DEFAULTS }, busy: {}, loaded: null, busyNote: "", undo: null,
  shop: { items: [], rotation: [] } };
const $ = (sel) => document.querySelector(sel);

// ---------------------------------------------------------------- helpers
function el(tag, attrs = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") e.className = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) e.setAttribute(k, v);
  }
  for (const k of kids.flat()) if (k != null && k !== false) e.append(k.nodeType ? k : document.createTextNode(k));
  return e;
}
const SVG_NS = "http://www.w3.org/2000/svg";
const ICONS = {
  refresh: '<path d="M20 11a8 8 0 1 0-2.3 6.4"/><path d="M20 4v7h-7"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  bag: '<path d="M5 8.5h14l-1 12H6z"/><path d="M8.5 8.5a3.5 3.5 0 0 1 7 0"/>',
  x: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
  moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"/>',
  home: '<path d="M4 11l8-7 8 7"/><path d="M6 10v9h12v-9"/>',
  dinner: '<path d="M6 3v6a3 3 0 0 0 6 0V3M9 3v18"/><path d="M17 21V3c-2 2-3 4.5-3 8.5h3"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.6 9.5a2.5 2.5 0 1 1 3.6 2.2c-.8.5-1.2 1-1.2 1.8M12 17h.01"/>',
  person: '<circle cx="12" cy="8" r="4"/><path d="M5 20c.8-3.4 3.6-5 7-5s6.2 1.6 7 5"/>',
  gym: '<path d="M7.5 12h9M2.5 9.5v5M21.5 9.5v5"/><rect x="4.5" y="6.5" width="3" height="11" rx="1.2"/><rect x="16.5" y="6.5" width="3" height="11" rx="1.2"/>',
  calendar: '<rect x="3" y="4" width="18" height="17" rx="2.5"/><path d="M3 10h18M8 2v4M16 2v4"/>',
  scale: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M8 9.5a5 5 0 0 1 8 0l-2.2 2.5h-3.6z"/>',
  alert: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5M12 16.5h.01"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  flame: '<path d="M12 3c.5 3.5 5 5.5 5 10.5a5 5 0 0 1-10 0c0-2.4 1.2-4 2.6-5.2.2 1.7 1 2.7 2.1 3.2C11.2 9 11 6 12 3z"/>',
  walk: '<circle cx="13" cy="4.5" r="2"/><path d="M10 21l2.5-6.5L10 11l3-3.5 2.5 3.5 3 1.5"/><path d="M14.5 14.5L16 21M10 11l-3 2.5"/>',
  chevdown: '<path d="M6 9.5l6 6 6-6"/>',
  stretch: '<circle cx="12" cy="4.5" r="2"/><path d="M4 9.5l8 1.5 8-1.5M12 11v4l-4 6.5M12 15l4 6.5"/>',
};
function icon(name) {
  const s = document.createElementNS(SVG_NS, "svg");
  s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("class", "i"); s.setAttribute("aria-hidden", "true");
  s.innerHTML = ICONS[name];
  return s;
}
const bubble = (name) => el("span", { class: "bubble" }, icon(name));
const empty = (name, text) => el("div", { class: "empty" }, bubble(name), el("p", {}, text));
const calm = window.matchMedia("(prefers-reduced-motion: reduce)");

const today = () => L.localToday();
function dayName(iso) {
  // the weekday name ("Wednesday") within a week either side of today, else "Wed 9 Dec" (as on the PC)
  if (Math.abs(L.daysBetween(today(), iso)) < 7) return L.LONG[L.weekday(iso)];
  const [, m, day] = iso.split("-").map(Number);
  return `${L.NAMES[L.weekday(iso)]} ${day} ${L.MONTHS[m - 1].slice(0, 3)}`;
}
function fmtMinutes(m) {
  if (!m) return "";
  const h = Math.floor(m / 60), mm = m % 60;
  return h && mm ? `${h}h ${mm}m` : h ? `${h}h` : `${mm}m`;
}
function toast(text, undo) {
  const t = $("#toast");
  t.replaceChildren(el("span", {}, text));
  if (undo) t.append(el("button", { onclick: () => { hideToast(); undo(); } }, "Undo"));
  clearTimeout(toast.timer); clearTimeout(toast.gone);
  t.classList.remove("out");
  t.hidden = true; void t.offsetWidth; t.hidden = false;      // replay the entrance when a new message replaces an old one
  toast.timer = setTimeout(hideToast, 5000);
}
function hideToast() {
  const t = $("#toast");
  if (t.hidden) return;
  clearTimeout(toast.timer); clearTimeout(toast.gone);
  t.classList.add("out");
  toast.gone = setTimeout(() => { t.hidden = true; t.classList.remove("out"); }, calm.matches ? 0 : 200);
}
// Saving takes a OneDrive round trip; only dim the page if it is slow, and spin the refresh button meanwhile.
// A background save (quiet) only spins the button: what you tapped already shows.
let busyTimer = null, busyCount = 0;
function busy(on, quiet = false) {
  busyCount = Math.max(0, busyCount + (on ? 1 : -1));
  document.body.classList.toggle("working", busyCount > 0);
  if (on && !quiet) { clearTimeout(busyTimer); busyTimer = setTimeout(() => document.body.classList.add("busy"), 600); }
  if (!busyCount) { clearTimeout(busyTimer); document.body.classList.remove("busy"); }
}

// Bring what's shown up to date without dimming it (coming back to the app, the ↻ button).
async function refresh() {
  busy(true, true);
  try { await load(); } catch (e) { console.error(e); toast(navigator.onLine === false ? "Offline: showing what was saved last." : (e.message || String(e))); }
  finally { busy(false); }
}

async function guard(fn) {
  busy(true);
  try { await fn(); } catch (e) { toast(e.message || String(e)); console.error(e); } finally { busy(false); }
}

// ---------------------------------------------------------------- data
const FILES = [["tasks.json", { version: 1, tasks: [] }], ["gym.json", { ...GYM_DEFAULTS }], ["phone.json", { busy: {} }],
  ["shopping.json", { items: [], rotation: [] }], ["coach_plan.json", null]];       // coach_plan: written by the PC's Coach; optional
async function load() {
  let got;
  for (let tries = 0; tries < 3; tries++) {
    await Promise.all(Object.values(saving));          // a tap still saving would otherwise flash back
    const gen = saveGen;
    got = await Promise.all(FILES.map(([name, fallback]) => {
      const r = Store.readJSON(name, fallback);
      return name === "coach_plan.json" ? r.catch(() => ({ data: null })) : r;
    }));
    if (gen === saveGen) break;                         // nothing was tapped while it loaded
  }
  apply(got);
  S.loaded = new Date();
  if (PC.on && PC.pages[S.tab]) await PC.reload(S.tab);      // the full PC app: the open page's data too
  render();
}
// The phone opens on what it showed last time (kept by cloud.js), then load() brings it up to date.
function loadCached() {
  if (!Store.cachedJSON) return false;
  const got = FILES.map(([name, fallback]) => Store.cachedJSON(name, fallback) || (name === "coach_plan.json" ? { data: null } : null));
  if (got.some((x) => !x)) return false;
  try { apply(got); } catch (e) { console.error(e); return false; }
  S.cached = true;                                     // real data (last copy): enough to reopen an open session
  render();
  return true;
}
function apply([tasks, gym, phone, shop, plan]) {
  S.coach = plan.data && typeof plan.data === "object" && plan.data.targets ? plan.data : null;
  S.shop = { items: [], rotation: [], ...shop.data };
  S.tasks = tasks.data.tasks || [];
  S.gym = { ...GYM_DEFAULTS, ...gym.data };
  L.migrate(S.gym);
  // gym changes not in the file yet (no signal, or the app was closed before they went out) still show
  const inFile = new Set(Array.isArray(S.gym.phone_ops) ? S.gym.phone_ops : []);
  let pending = 0;
  for (const x of GQ) {
    if (inFile.has(x.id)) continue;
    try { if (x.ops) runOps(S.gym, x.ops); else x.fn(S.gym); pending++; } catch (e) { console.error(e); }
  }
  if (pending) L.migrate(S.gym);
  L.withWatch(S.gym, S.coach && S.coach.watch);      // Apple Watch strength workouts count as visits (shown only)
  S.busy = phone.data.busy || {};
  S.days = phone.data.days || {};
  S.weather = phone.data.weather || null;
  S.generated = phone.data.generated || null;
  const age = S.generated ? (Date.now() - new Date(S.generated).getTime()) / 3.6e6 : Infinity;
  if (age > 3) S.weather = null;            // old "now" weather would mislead; the day's high/low still shows
  S.busyNote = phone.data.generated ? `Calendar from your PC, ${dayName(phone.data.generated.slice(0, 10))} ${phone.data.generated.slice(11, 16)}` : "";
}

// Taps change what you see at once; the save to OneDrive follows in the background, one file at a time.
// If it fails (no signal, or the PC changed the same thing), the app says so and reloads the real state.
const saving = {};
let saveGen = 0;
function save(name, fallback, mutate, done) {
  busy(true, true);
  saveGen++;
  let failed = null;
  saving[name] = (saving[name] || Promise.resolve()).then(async () => {
    try { const { data } = await Store.update(name, fallback, mutate); if (done) done(data); } catch (e) {
      console.error(e);
      failed = e;
    } finally { busy(false); }
  });
  // reload after this save's turn, not inside it: load() waits for saving[name], i.e. for this very promise (it hung)
  return saving[name].then(async () => {
    if (!failed) return;
    let ok = true;
    try { await load(); } catch (_) { ok = false; /* keep what is shown */ }
    toast((failed.message || String(failed)).replace(/\.?$/, ". ") + (ok ? "Reloaded what's saved." : "Not saved."));
  });
}

async function changeTask(id, fn, text) {
  const local = JSON.parse(JSON.stringify(S.tasks));
  const t = local.find((x) => x.id === id);
  if (!t) { toast("That chore was changed on another device. Tap ↻ to refresh."); return; }
  const before = JSON.parse(JSON.stringify(t));
  try { fn(t, local); } catch (e) { toast(e.message || String(e)); return; }
  S.tasks = local;
  render();
  const write = (change) => save("tasks.json", { version: 1, tasks: [] }, (d) => {
    const x = d.tasks.find((y) => y.id === id);
    if (!x) throw new Error("That chore was changed on another device");
    change(x, d.tasks);
  });
  write(fn);
  toast(typeof text === "function" ? text() : text, () => {
    const i = S.tasks.findIndex((x) => x.id === id);
    if (i >= 0) { S.tasks = S.tasks.map((x, j) => (j === i ? before : x)); render(); }
    write((x, all) => { all[all.indexOf(x)] = before; });
  });
}

// Gym changes (sets logged in a basement with no signal) must survive a failed save and iOS killing the app.
// Each change is recorded as the gymActions calls it made ([name, args]), kept on the phone in
// localStorage[GQ_KEY] and sent to OneDrive in order, one entry at a time, until it is there. gym.json keeps the
// ids of the last entries it took (phone_ops), so an entry sent twice (a slow save that landed after all) counts once.
const GQ_KEY = DEMO ? "chores.pending.gym.demo" : "chores.pending.gym";     // the demo never takes real pending changes
let GQ = [];                 // [{id, ops, t, fn?}]: ops null = couldn't be recorded, the closure fn is kept (memory only)
let gymRec = null, gymDepth = 0;
for (const [name, f] of Object.entries(L.gymActions)) {
  L.gymActions[name] = function (s, ...args) {
    // only the outermost call counts: logWaist calling logBody replays as logWaist alone
    if (!gymRec || s !== gymRec.target || gymDepth) return f.call(this, s, ...args);
    while (args.length && args[args.length - 1] === undefined) args.pop();        // a missing arg = undefined
    // an action aimed at "exercise number i" also remembers that exercise's name: by the time it is sent, another
    // device may have reordered or removed exercises, and it must never land on a different one
    const w = typeof args[1] === "number" && s.workouts && s.workouts[args[0]], ex = w && w.exercises && w.exercises[args[1]];
    try { gymRec.ops.push([name, JSON.parse(JSON.stringify(args)), ex && ex.name ? ex.name : null]); } catch (e) { gymRec.bad = true; }
    gymDepth++;
    try { return f.call(this, s, ...args); } finally { gymDepth--; }
  };
}
const runOps = (g, ops) => {
  for (const [name, args, exName] of ops) {
    let a = args;
    if (exName != null) {
      const list = ((g.workouts || {})[args[0]] || {}).exercises || [];
      if (!list[args[1]] || list[args[1]].name !== exName) {
        const j = list.findIndex((e) => e && e.name === exName);
        if (j < 0) throw new Error("That exercise was changed on another device");
        a = [args[0], j, ...args.slice(2)];
      }
    }
    L.gymActions[name](g, ...a);
  }
};
const gymJSON = (g) => JSON.stringify(g, (k, v) => (k === "at" ? undefined : v));    // setSets stamps e.at with the time
function keepGQ() {
  try { localStorage.setItem(GQ_KEY, JSON.stringify(GQ.filter((x) => x.ops).map(({ id, ops, t }) => ({ id, ops, t })))); }
  catch (e) { console.error(e); }
}
function restoreGQ() {
  try { const q = JSON.parse(localStorage.getItem(GQ_KEY)); if (Array.isArray(q)) GQ = q.filter((x) => x && x.id && Array.isArray(x.ops) && x.ops.every((o) => Array.isArray(o) && typeof L.gymActions[o[0]] === "function" && Array.isArray(o[1]))); }
  catch (e) { console.error(e); }
}

async function changeGym(fn, text) {
  const local = JSON.parse(JSON.stringify(S.gym));
  const rec = gymRec = { target: local, ops: [], bad: false };
  try { fn(local); } catch (e) { toast(e.message || String(e)); return false; } finally { gymRec = null; }
  // keep the recording only if replaying it gives exactly what fn did (fn may also change g by hand)
  let ops = null;
  if (!rec.bad) {
    try { const check = JSON.parse(JSON.stringify(S.gym)); runOps(check, rec.ops); if (gymJSON(check) === gymJSON(local)) ops = rec.ops; }
    catch (e) { console.error(e); }
  }
  S.gym = local;
  L.migrate(S.gym);
  render();
  if (text) toast(text);
  GQ.push({ id: Math.random().toString(36).slice(2, 10), ops, t: Date.now(), fn: ops ? null : fn });
  keepGQ();
  flushGym();
  return true;
}

// Send the queue head-first. A change the file can't take (changed on another device) is dropped and the real
// state reloaded; anything else (no signal, timeout, OneDrive busy) keeps it and the rest, and tries again later.
const GYM_WAIT = [5, 15, 30, 60];
let gymFails = 0;
function flushGym() {
  if (flushGym.waiting) return saving["gym.json"];        // one flush waiting its turn is enough
  flushGym.waiting = true;
  busy(true, true);
  saveGen++;
  let dropped = null;
  saving["gym.json"] = (saving["gym.json"] || Promise.resolve()).then(async () => {
    flushGym.waiting = false;
    clearTimeout(flushGym.timer);
    try {
      while (GQ.length) {
        const x = GQ[0];
        const mutate = (g) => {
          for (const k of Object.keys(GYM_DEFAULTS)) if (!(k in g)) g[k] = JSON.parse(JSON.stringify(GYM_DEFAULTS[k]));
          const seen = Array.isArray(g.phone_ops) ? g.phone_ops : [];
          if (seen.includes(x.id)) return;                     // already in the file (an earlier try landed late)
          try { if (x.ops) runOps(g, x.ops); else x.fn(g); } catch (e) { e.fromOp = true; throw e; }
          g.phone_ops = [...seen, x.id].slice(-40);
        };
        let timer;
        const late = new Promise((_, no) => { timer = setTimeout(() => no(new Error("OneDrive didn't answer")), 25000); });
        try {
          await Promise.race([Store.update("gym.json", { ...GYM_DEFAULTS }, mutate), late]);
        } catch (e) {
          console.error(e);
          if (!e.fromOp) {
            if (!gymFails++) toast("No signal. Saved on this phone, syncs when you're back online.");
            clearTimeout(flushGym.timer);
            flushGym.timer = setTimeout(flushGym, GYM_WAIT[Math.min(gymFails, GYM_WAIT.length) - 1] * 1000);
            return;
          }
          dropped = e;
        } finally { clearTimeout(timer); }
        GQ = GQ.filter((y) => y !== x);
        keepGQ();
      }
      if (gymFails) toast("Synced.");
      gymFails = 0;
    } finally { busy(false); }
  });
  // reload after this turn, not inside it: load() waits for saving["gym.json"]
  return saving["gym.json"].then(async () => {
    if (!dropped) return;
    let ok = true;
    try { await load(); } catch (_) { ok = false; /* keep what is shown */ }
    toast((dropped.message || String(dropped)).replace(/\.?$/, ". ") + (ok ? "Reloaded what's saved." : "Not saved."));
  });
}
addEventListener("online", () => { if (GQ.length) flushGym(); });

const gymBusy = (iso) => S.busy[iso] || null;
// From 19:00 today is over for planning (same as the PC): an unvisited gym day moves on.
const planDay = () => (new Date().getHours() >= 19 ? L.addDays(today(), 1) : today());
const gymWeek = (monday) => L.planWeek(S.gym, monday, planDay(), gymBusy, true, today());   // skipped only once the day is over
const cap1 = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const pill = (kind, text) => el("span", { class: `pill ${kind}` }, text);
function sessionLabel(groups) {
  const set = new Set(groups);
  for (const sp of S.gym.splits) if (sp.groups.length === set.size && sp.groups.every((g) => set.has(g))) return sp.name;
  return cap1(groups.join(", "));
}
// {iso: what to train / what was trained} for done and planned gym days from today over n days
function gymLabels(n = 14) {
  const t0 = today(), out = {}, planned = [];
  for (let i = 0; i < n; i++) {
    const x = L.addDays(t0, i), e = gymWeek(L.mondayOf(x))[L.weekday(x)];
    if (e.status === G.DONE && S.gym.sessions[x]) out[x] = sessionLabel(S.gym.sessions[x]);
    if (e.status === G.PLANNED) planned.push(x);
  }
  for (const [x, i] of Object.entries(L.planSplits(S.gym, planned))) if (i >= 0) out[x] = S.gym.splits[i].name;
  for (const [x, gs] of Object.entries(S.gym.sessions)) if (!out[x]) out[x] = sessionLabel(gs);
  for (const x of S.gym.watch || []) if (!out[x]) out[x] = "from Watch";
  return out;
}

// ---------------------------------------------------------------- bottom sheets
// Like the system sheets on an iPhone: it slides up on the iOS sheet curve, follows your finger when you drag the
// handle, the title, or the content while it is scrolled to the top, and on letting go either glides away at the
// speed you flicked it or springs back. On a wide screen with a mouse it is a centred dialog that pops in and out.
const SHEET_EASE = "cubic-bezier(.32, .72, 0, 1)";
const DIALOG = window.matchMedia("(min-width: 1000px), (min-width: 700px) and (hover: hover) and (pointer: fine)");
function sheet(title, sub, ...body) {
  const vv = window.visualViewport;
  const fit = () => { wrap.style.top = `${vv.offsetTop}px`; wrap.style.height = `${vv.height}px`; };   // stay above the keyboard
  const top = () => [...document.querySelectorAll(".sheet-wrap:not(.closing)")].pop() === wrap;
  const onKey = (e) => { if (e.key === "Escape" && top()) close(); };
  const still = () => calm.matches || !Element.prototype.animate;
  const scrim = el("div", { class: "sheet-scrim", onclick: () => close() });
  const box = el("div", { class: "sheet", role: "dialog", "aria-modal": "true", "aria-label": title },
    el("div", { class: "grab" }), el("h2", {}, title), sub ? el("p", { class: "sub" }, sub) : null, ...body);
  const wrap = el("div", { class: "sheet-wrap" }, scrim, box);
  const height = () => box.getBoundingClientRect().height + 24;
  let pos = 0;                                   // how far the sheet is pulled down, px
  const place = (y) => { pos = y; box.style.transform = y ? `translateY(${y}px)` : ""; scrim.style.opacity = String(1 - Math.min(1, y / height()) * .9); };
  const stop = () => { for (const a of [...box.getAnimations(), ...scrim.getAnimations()]) a.cancel(); };

  const close = (velocity = 0) => {
    if (wrap.classList.contains("closing")) return;
    wrap.classList.add("closing");
    if (close.after) close.after();             // however it closes (button, Escape, tap outside, swipe)
    if (!document.querySelector(".sheet-wrap:not(.closing)")) document.documentElement.classList.remove("locked");
    document.removeEventListener("keydown", onKey);
    if (vv) { vv.removeEventListener("resize", fit); vv.removeEventListener("scroll", fit); }
    if (still()) { wrap.remove(); return; }
    if (DIALOG.matches) {
      box.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateY(8px) scale(.97)" }], { duration: 160, easing: "ease-in", fill: "forwards" });
      scrim.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, fill: "forwards" }).finished.then(() => wrap.remove(), () => wrap.remove());
      return;
    }
    const from = pos, to = height(), dist = Math.max(1, to - from);
    // the curve starts 2.25x its average speed: pick the length that leaves at the speed of the flick
    const duration = velocity > 0 ? Math.min(420, Math.max(180, 2.25 * dist / velocity)) : 380;
    stop();
    const a = box.animate([{ transform: `translateY(${from}px)` }, { transform: `translateY(${to}px)` }], { duration, easing: SHEET_EASE, fill: "forwards" });
    scrim.animate([{ opacity: scrim.style.opacity || 1 }, { opacity: 0 }], { duration, easing: SHEET_EASE, fill: "forwards" });
    a.finished.then(() => wrap.remove(), () => wrap.remove());
  };
  const springBack = () => {
    const from = pos;
    place(0);
    if (still() || !from) return;
    box.animate([{ transform: `translateY(${from}px)` }, { transform: "none" }], { duration: 420, easing: SHEET_EASE });
  };

  // ---- dragging
  let y0 = null, x0 = 0, dragging = false, onGrab = false, fromBody = false, trail = [];
  const handle = (t) => t.closest && (t.closest(".grab") || (t.closest("h2, .sub") && t.parentElement === box));
  const begin = (x, y, target) => {
    if (DIALOG.matches || wrap.classList.contains("closing")) return;
    onGrab = !!(target.closest && target.closest(".grab"));
    fromBody = !handle(target);
    if (fromBody && (box.scrollTop > 0 || (target.closest && target.closest("input, textarea, select, [contenteditable], .no-drag")))) return;
    y0 = y; x0 = x; dragging = false; trail = [[performance.now(), y]];
  };
  const move = (x, y, ev) => {
    if (y0 === null) return;
    const d = y - y0;
    if (!dragging) {
      if (Math.abs(d) < 10 && Math.abs(x - x0) < 10) return;
      if (Math.abs(x - x0) > Math.abs(d) || (fromBody && (d < 0 || box.scrollTop > 0))) { y0 = null; return; }   // a scroll, not a drag
      dragging = true; stop(); y0 = y - pos;      // pick it up where it is, even mid-animation
    }
    if (ev.cancelable) ev.preventDefault();
    const raw = y - y0;
    place(Math.max(0, raw));                       // it doesn't go above where it rests
    trail.push([performance.now(), y]);
    if (trail.length > 6) trail.shift();
  };
  const end = (cancelled) => {
    if (y0 === null) return;
    y0 = null;
    if (!dragging) { if (onGrab && !cancelled) close(); return; }    // a tap on the handle closes too
    const now = performance.now(), recent = trail.filter(([t]) => now - t < 100);
    const [t1, p1] = recent[0] || trail[0], [t2, p2] = trail[trail.length - 1];
    const v = t2 > t1 ? (p2 - p1) / (t2 - t1) : 0;                   // px per ms, down is positive
    if (v > 0.45 || (pos > height() * 0.33 && v > -0.2)) close(Math.max(v, 0));
    else springBack();
  };
  box.addEventListener("touchstart", (e) => { if (e.touches.length === 1) begin(e.touches[0].clientX, e.touches[0].clientY, e.target); else end(true); }, { passive: true });
  box.addEventListener("touchmove", (e) => move(e.touches[0].clientX, e.touches[0].clientY, e), { passive: false });
  box.addEventListener("touchend", () => end(false));
  box.addEventListener("touchcancel", () => end(true));
  // a mouse (or pen) can drag the handle too
  box.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "touch" || e.button !== 0 || !handle(e.target)) return;
    begin(e.clientX, e.clientY, e.target); box.setPointerCapture(e.pointerId);
  });
  box.addEventListener("pointermove", (e) => { if (e.pointerType !== "touch") move(e.clientX, e.clientY, e); });
  box.addEventListener("pointerup", (e) => { if (e.pointerType !== "touch") end(false); });
  box.addEventListener("pointercancel", (e) => { if (e.pointerType !== "touch") end(true); });

  document.body.append(wrap);
  document.documentElement.classList.add("locked");
  document.addEventListener("keydown", onKey);
  if (vv) { fit(); vv.addEventListener("resize", fit); vv.addEventListener("scroll", fit); }
  if (!still()) {
    if (DIALOG.matches) box.animate([{ opacity: 0, transform: "translateY(10px) scale(.97)" }, { opacity: 1, transform: "none" }], { duration: 260, easing: SHEET_EASE });
    else box.animate([{ transform: `translateY(${height()}px)` }, { transform: "none" }], { duration: 500, easing: SHEET_EASE });
    scrim.animate([{ opacity: 0 }, { opacity: 1 }], { duration: DIALOG.matches ? 200 : 400, easing: "ease-out" });
  }
  return close;
}

// ---------------------------------------------------------------- drafts: what you typed but haven't saved yet
// Kept on this phone only, so closing the app by mistake loses nothing; a saved weight, note or cardio clears its draft.
const Draft = {
  k: (key) => `chores-draft:${key}`,
  get(key) { try { const v = localStorage.getItem(this.k(key)); return v ? JSON.parse(v) : null; } catch { return null; } },
  set(key, v) {
    try {
      const empty = v == null || (typeof v === "object" && !Array.isArray(v) && !Object.values(v).some((x) => x != null && String(x).trim() !== ""));
      if (empty) localStorage.removeItem(this.k(key)); else localStorage.setItem(this.k(key), JSON.stringify(v));
    } catch { /* private mode: no drafts */ }
  },
  clear(key) { try { localStorage.removeItem(this.k(key)); } catch { /* ignore */ } },
  tidy(openDays) {     // drop drafts of sessions that are no longer open
    try {
      for (const key of Object.keys(localStorage)) {
        const m = /^chores-draft:(?:set|cardio|session):(\d{4}-\d\d-\d\d)/.exec(key);
        if (m && !openDays.includes(m[1])) localStorage.removeItem(key);
      }
    } catch { /* ignore */ }
  },
};

// ---------------------------------------------------------------- gym sessions: exercises and the weight used
function workoutSummary(w) {
  if (!w) return "";
  const done = w.exercises.filter((e) => e.done);
  const kcal = L.cardioKcal(w.cardio);
  return [done.length ? `${done.length} exercise${done.length === 1 ? "" : "s"}` : "",
    kcal ? `${kcal} kcal cardio` : ""].filter(Boolean).join(" · ");
}
const presets = () => (S.gym.presets && typeof S.gym.presets === "object" ? S.gym.presets : L.PRESETS);
function presetFor(groups, day = today()) {
  // the split's 2 fixed lifts + this session's accessory pair (A / B alternate between sessions of the split)
  const set = new Set(groups);
  const sp = S.gym.splits.find((x) => x.groups.length === set.size && x.groups.every((g) => set.has(g)));
  if (sp) return L.sessionNames(S.gym, sp, day);
  const pair = L.catchUp(S.gym, day);           // the catch-up session: 2 split days in one
  if (pair) {
    const u = new Set(pair.flatMap((i) => S.gym.splits[i].groups));
    if (u.size === set.size && [...u].every((g) => set.has(g))) return L.mergedNames(S.gym, pair, day);
  }
  return [];
}
const kgOk = (v) => !v.trim() || /^\s*\d{1,6}(?:[.,]\d{1,3})?\s*$/.test(v);

function confirmSheet(title, sub, yes, onYes, no = "Cancel") {
  let close;
  close = sheet(title, sub, el("div", { class: "row end" },
    el("button", { class: "ghost", onclick: () => close() }, no),
    el("button", { class: "primary", onclick: () => { close(); onYes(); } }, yes)));
}

// ---------------------------------------------------------------- the Coach's plan (coach_plan.json from the PC)
// Targets come from sessions before today, so they hold while today's session is logged. Shown only for today's
// session or one still open; older sessions are just history.
function rawCoachFor(name, day) {
  const live = day === today() || !!(((S.gym.workouts || {})[day] || {}).open);
  return live && S.coach ? S.coach.targets[String(name).toLowerCase()] || null : null;
}
// coach (2026-12-09): a session started "Tired" holds the weights and turns heavy days light (L.tiredItem)
const checkOf = (day) => ((S.gym.workouts || {})[day] || {}).check || null;
const tiredOn = (day) => ["tired", "unwell"].includes(checkOf(day));     // "Not well" (coach, 2026-12-09) eases off even more
const unwellOn = (day) => checkOf(day) === "unwell";
function coachFor(name, day) {
  const co = rawCoachFor(name, day);
  return co && tiredOn(day) && L.tiredItem ? L.tiredItem(co, checkOf(day)).item : co;
}
const tiredNote = (name, day) => (tiredOn(day) && L.tiredItem ? L.tiredItem(rawCoachFor(name, day), checkOf(day)).note : null);
const repRange = (name) => {
  const t = S.coach && S.coach.targets[String(name).toLowerCase()];
  return t && Array.isArray(t.range) ? t.range : L.defaultRange(name);
};
const repsText = (e) => (!e.done ? "" : e.sets ? L.setsText(e.sets) : L.weightText(e.kg) + (e.reps ? ` × ${e.reps}` : ""));
function repsPicker(name, start, onChange) {
  // one optional tap: about how many reps on the heaviest set. Your range is highlighted; tap again to clear.
  const [lo, hi] = repRange(name);
  let cur = start || null;
  const box = el("div", { class: "chips reps-chips", role: "group", "aria-label": "Reps on your heaviest set",
    style: "flex-wrap: nowrap; gap: 6px; margin-bottom: 12px" });
  function draw() {
    const from = Math.max(1, lo - 2), to = Math.min(50, hi + 2);
    box.replaceChildren(...Array.from({ length: to - from + 1 }, (_, i) => from + i)
      .map((n) => el("button", { class: `tog${n === cur ? " on" : ""}`, "aria-pressed": String(n === cur),
        style: `flex: 1 1 0; min-width: 0; padding: 0;${n < lo || n > hi ? " opacity: .55;" : ""}`,
        onclick: () => { cur = cur === n ? null : n; onChange(cur); draw(); } }, String(n))));
  }
  draw();
  return { node: el("div", { class: "reps-pick" },
    el("p", { class: "hint" }, `About how many reps on your heaviest set? (optional · your range ${lo}-${hi})`), box),
    value: () => cur };
}

function exerciseMenu(day, index, onClose) {
  // one exercise: three sets laid out (more with + Add set), kg and reps on each, and a note. Tap ✓ on a set to
  // log it there and then; an empty box takes the grey suggestion (the Coach's aim, else last time's set).
  const body = el("div", { class: "ex-menu" });
  let close;
  const cur = () => ((S.gym.workouts || {})[day] || { exercises: [] }).exercises[index];
  const e = cur();
  if (!e) return;
  const name = e.name, last = L.lastWeight(S.gym, name, day), best = L.bestWeight(S.gym, name);
  const lastS = L.lastSets(S.gym, name, day), lastN = L.lastNote(S.gym, name, day);
  const co = coachFor(name, day) || Draft.get(`swap:${day}:${name.toLowerCase()}`);   // a swapped-in exercise: the converted aim
  const dkey = `set:${day}:${name.toLowerCase()}`, d = Draft.get(dkey) || {};
  const saved = e.done ? (e.sets || [{ kg: e.kg, reps: e.reps != null ? e.reps : null }]) : [];
  const str = (v) => (v == null ? "" : String(+v));
  // the grey suggestion for set i: the Coach's aim, else the same set last time (else its last set)
  const hint = (i) => {
    if (co && co.target != null) return { kg: str(co.target), reps: Array.isArray(co.range) ? String(co.range[0]) : "" };
    if (lastS && lastS.sets.length) { const x = lastS.sets[Math.min(i, lastS.sets.length - 1)]; return { kg: str(x.kg), reps: str(x.reps) }; }
    return { kg: "", reps: "" };
  };
  // rows: {kg, reps (typed text), done}; a draft keeps what was typed if the app closes
  const draftRows = Array.isArray(d.rows) ? d.rows : null;
  const n = Math.max(3, saved.length, draftRows ? draftRows.length : 0);
  const rows = Array.from({ length: n }, (_, i) => {
    const s = saved[i], dr = draftRows && draftRows[i];
    return dr ? { kg: String(dr.kg || ""), reps: String(dr.reps || ""), done: !!dr.done }
      : { kg: s ? str(s.kg) : "", reps: s ? str(s.reps) : "", done: !!s };
  });
  const startNote = d.note != null ? d.note : e.note || (lastN ? lastN.note : "");
  const note = el("textarea", { rows: 2, placeholder: "Note (bar holder height, seat, grip …)", "aria-label": "Note" }, startNote);
  const keep = () => Draft.set(dkey, { rows: rows.map((r) => ({ kg: r.kg, reps: r.reps, done: r.done })), note: note.value });
  note.addEventListener("input", keep);
  const list = el("div", { class: "set-rows" });
  const filled = (r, i) => {                    // the set as it will be saved: empty boxes take the suggestion
    const h = hint(i);
    return { kg: r.kg.trim() || h.kg, reps: r.reps.trim() || h.reps };
  };
  const logged = () => rows.map((r, i) => (r.done ? filled(r, i) : null)).filter(Boolean);
  async function store(text) {
    const sets = logged();
    return changeGym((g) => { L.gymActions.setSets(g, day, index, sets); L.gymActions.setNote(g, day, index, note.value); }, text);
  }
  async function tick(i) {
    const r = rows[i];
    if (!r.done) {
      if (!kgOk(r.kg)) return toast("Type the weight like 42.5.");
      if (r.reps.trim() && L.cleanReps(r.reps) === null) return toast("Reps: a whole number, 1-50.");
      const f = filled(r, i);
      if (L.cleanKg(f.kg) === null && L.cleanReps(f.reps) === null) return toast("Type the weight or the reps.");
      r.kg = f.kg; r.reps = f.reps;
    }
    r.done = !r.done;
    keep(); draw();
    const f = filled(r, i);
    await store(r.done ? `Set ${i + 1}: ${L.weightText(L.cleanKg(f.kg))}${f.reps ? ` × ${f.reps}` : ""}.` : `Set ${i + 1} undone.`);
  }
  function draw() {
    list.replaceChildren(...rows.map((r, i) => {
      const h = hint(i);
      const kg = el("input", { type: "text", inputmode: "decimal", "aria-label": `Set ${i + 1} weight in kg`, value: r.kg, placeholder: h.kg || "–" });
      const reps = el("input", { type: "text", inputmode: "numeric", "aria-label": `Set ${i + 1} reps`, value: r.reps, placeholder: h.reps || "–" });
      kg.addEventListener("input", () => { r.kg = kg.value; keep(); });
      reps.addEventListener("input", () => { r.reps = reps.value; keep(); });
      reps.addEventListener("keydown", (ev) => { if (ev.key === "Enter") tick(i); });
      if (r.done) { kg.readOnly = true; reps.readOnly = true; }
      // − / + step 2.5 kg from what's typed, else from the grey suggestion; never below 0
      const step = (d) => {
        if (r.done) return;
        const base = L.cleanKg(kg.value) ?? L.cleanKg(h.kg) ?? 0;
        r.kg = kg.value = String(Math.max(0, Math.round((base + d) * 100) / 100));
        keep();
      };
      const btn = (d, label) => el("button", { class: "step", type: "button", disabled: r.done,
        "aria-label": `${label} 2.5 kg on set ${i + 1}`, onclick: () => step(d) }, d < 0 ? "−" : "+");
      return el("div", { class: `set-row${r.done ? " done" : ""}` },
        el("span", { class: "set-no" }, String(i + 1)), btn(-2.5, "Minus"), kg, btn(2.5, "Plus"), reps,
        el("button", { class: `tick${r.done ? " on" : ""}`, "aria-pressed": String(r.done), "aria-label": r.done ? `Undo set ${i + 1}` : `Log set ${i + 1}`,
          onclick: () => tick(i) }, "✓"));
    }));
  }
  draw();
  const setHead = el("div", { class: "set-row set-head", "aria-hidden": "true" },
    el("span", {}), el("span", { class: "unit", style: "grid-column: 2 / 5" }, "kg"), el("span", { class: "unit" }, "reps"), el("span", {}));
  const addSet = el("button", { class: "ghost sm", onclick: () => { rows.push({ kg: "", reps: "", done: false }); keep(); draw(); } }, "+ Add set");
  const done = async () => {
    // also log any set with typed numbers that wasn't ticked
    for (const [i, r] of rows.entries()) {
      if (r.done || (!r.kg.trim() && !r.reps.trim())) continue;
      if (!kgOk(r.kg)) return toast(`Set ${i + 1}: type the weight like 42.5.`);
      const f = filled(r, i); r.kg = f.kg; r.reps = f.reps; r.done = true;
    }
    const sets = L.cleanSets(logged());
    if (await store(sets.length ? `${name}: ${L.setsText(sets)}.` : `${name}: note saved.`)) { Draft.clear(dkey); close(); }
  };
  body.append(
    co ? el("div", { class: "coach-aim", style: "margin: 0 2px 10px" }, el("b", {}, `Coach: ${co.aim}`), el("p", { class: "hint" }, co.last),
      co.effort ? el("p", { class: "hint", style: "font-weight:600" }, [co.effort, co.rest].filter(Boolean).join(" · ")) : null,
      co.warmup ? el("p", { class: "hint" }, co.warmup) : null) : "",
    setHead, list,
    el("div", { class: "row", style: "justify-content: space-between; align-items: center; margin: 4px 0 6px" },
      el("p", { class: "hint", style: "margin: 0" }, "Tap ✓ after each set. Empty = grey number."), addSet),
    lastN && !e.note ? el("p", { class: "hint" }, `Last note (${lastN.date.slice(5)}): ${lastN.note}`) : "",
    note,
    el("div", { class: "row end" },
      !e.done && !rows.some((r) => r.done) ? el("button", { class: "ghost", style: "margin-right: auto",
        onclick: () => { close(); swapSheet(day, index, co); } }, "⇄ Swap") : null,
      el("button", { class: "ghost", onclick: () => confirmSheet(`Remove ${name}?`, e.done ? "Its logged sets will be deleted." : "", "Remove",
        () => changeGym((g) => L.gymActions.removeExercise(g, day, index), `Removed ${name}.`).then(() => { Draft.clear(dkey); close(); })) }, "Remove"),
      el("button", { class: "primary", onclick: done }, "Done")));
  const lastTxt = lastS ? L.setsText(L.cleanSets(lastS.sets)) : "";
  const sub = [last ? `Last time: ${lastTxt || L.weightText(last.kg)}` : "First time logging this", best ? `Best: ${L.weightText(best.kg)}` : ""].filter(Boolean).join(" · ");
  close = sheet(name, sub, body);
  Draft.set("open", { day, name });                  // reopens on this exercise if the app closes before Done
  close.after = () => { Draft.clear("open"); if (onClose) onClose(); };
}

function pickExercise(day, groups, onPick) {
  // a scrollable list of rows: your usual exercises first, then the library (this session's muscles first).
  // Typing filters the list; a name that isn't in the library can be added as your own.
  const have = new Set((((S.gym.workouts || {})[day] || {}).exercises || []).map((e) => e.name.toLowerCase()));
  const gset = new Set(groups);
  const suggest = [...new Set([...presetFor(groups, day), ...L.lastExercises(S.gym, groups, day).map((e) => e.name)])]
    .filter((n) => !have.has(n.toLowerCase()));
  const usual = new Set(suggest.map((n) => n.toLowerCase()));
  const lib = EXERCISES.filter(([n]) => !have.has(n.toLowerCase()));
  const mine = lib.filter(([, gs]) => gs.some((g) => gset.has(g))), rest = lib.filter(([, gs]) => !gs.some((g) => gset.has(g)));
  const byName = (x, y) => x[0].localeCompare(y[0]);
  let close;
  const choose = (n) => { close(); onPick(n); };
  const row = (n, sub, cls = "") => el("li", {}, el("button", { class: `ex-item ${cls}`, onclick: () => choose(n) },
    el("span", { class: "grow" }, el("b", {}, n), sub ? el("small", {}, sub) : null), el("span", { class: "count" }, cls ? "+" : "›")));
  const head = (t) => el("li", { class: "pick-head" }, t);
  const usualSub = (n) => { const lw = L.lastWeight(S.gym, n, day); return lw ? `last: ${L.weightText(lw.kg)}` : "in your preset"; };
  const search = el("input", { type: "search", placeholder: "Search or type your own", "aria-label": "Find exercise" });
  const list = el("ul", { class: "pick-list" });
  function draw() {
    const q = search.value.trim(), ql = q.toLowerCase();
    if (!ql) {
      list.replaceChildren(
        ...(suggest.length ? [head("Your usual"), ...suggest.map((n) => row(n, usualSub(n)))] : []),
        ...(mine.length && groups.length ? [head(sessionLabel(groups)), ...mine.filter(([n]) => !usual.has(n.toLowerCase())).sort(byName).map(([n, gs]) => row(n, gs.join(", ")))] : []),
        head(groups.length ? "Other exercises" : "All exercises"),
        ...(groups.length ? rest : lib).filter(([n]) => !usual.has(n.toLowerCase())).sort(byName).map(([n, gs]) => row(n, gs.join(", "))));
      return;
    }
    const hit = (n) => n.toLowerCase().includes(ql);
    const u = suggest.filter(hit), m = mine.filter(([n]) => hit(n) && !usual.has(n.toLowerCase())).sort(byName),
      r = rest.filter(([n]) => hit(n) && !usual.has(n.toLowerCase())).sort(byName);
    const exact = [...suggest, ...lib.map(([n]) => n)].some((n) => n.toLowerCase() === ql);
    list.replaceChildren(
      ...(exact ? [] : [row(q, "Add as your own exercise", "own")]),
      ...u.map((n) => row(n, usualSub(n))), ...[...m, ...r].map(([n, gs]) => row(n, gs.join(", "))));
    if (!u.length && !m.length && !r.length && exact) list.append(el("li", { class: "hint" }, "Already in this session."));
  }
  search.addEventListener("input", draw);
  search.addEventListener("keydown", (e) => { if (e.key === "Enter" && search.value.trim()) choose(search.value.trim()); });
  draw();
  close = sheet("Add exercise", sessionLabel(groups), el("div", { class: "field" }, search), list,
    el("div", { class: "row end" }, el("button", { class: "ghost", onclick: () => close() }, "Cancel")));
}

async function addAndOpen(day, groups, name, onClose) {
  let i = -1;
  if (await changeGym((g) => { i = L.gymActions.addExercise(g, day, { name }); })) {
    if (i >= 0) exerciseMenu(day, i, onClose);
  }
}

function swapSheet(day, index, co) {
  // the gym is busy: 2-3 substitutes for the same muscles, each with today's weight; one tap swaps and opens it
  const e = (((S.gym.workouts || {})[day] || {}).exercises || [])[index];
  if (!e) return;
  const target = co && co.target != null ? co.target : null;
  const range = co && Array.isArray(co.range) ? co.range : repRange(e.name);
  const opts = L.swapsFor(S.gym, e.name, target, day);
  let close;
  const go = async (n, kg, from) => {
    close();
    let i = index;
    if (!(await changeGym((g) => { i = L.gymActions.swapExercise(g, day, index, n); }, `Swapped: ${e.name} → ${n}.`))) return;
    if (kg != null && !coachFor(n, day))
      Draft.set(`swap:${day}:${n.toLowerCase()}`, { target: kg, range, aim: `Aim for about ${L.weightText(kg)}${/\bdb\b|dumbbell/i.test(n) ? " each hand" : ""}`,
        last: from === "history" ? "Your last weight on this one" : `Swapped in for ${e.name}${target != null ? ` (about ${L.weightText(target)})` : ""}`,
        effort: co && co.effort, rest: co && co.rest });
    exerciseMenu(day, i);
  };
  const sub = (o) => [o.kg != null ? `about ${L.weightText(o.kg)}${/\bdb\b|dumbbell/i.test(o.name) ? " each hand" : ""}${o.from === "history" ? " (your last)" : ""}`
    : `find a weight for ${range[0]}-${range[1]} reps`, o.why].join(" · ");
  close = sheet(`Swap ${e.name}`, "Busy? These train the same muscles. Tap one to log it instead.",
    opts.length ? el("ul", { class: "pick-list" }, ...opts.map((o) => el("li", {}, el("button", { class: "ex-item", onclick: () => go(o.name, o.kg, o.from) },
      el("span", { class: "grow" }, el("b", {}, o.name), el("small", {}, sub(o))), el("span", { class: "count" }, "›")))))
      : el("p", { class: "hint" }, "No suggestions for this one yet. Pick anything that works the same muscles."),
    el("div", { class: "row end" },
      el("button", { class: "ghost", onclick: () => { close(); pickExercise(day, S.gym.sessions[day] || [], (n) => go(n, null, "new")); } }, "Something else …"),
      el("button", { class: "ghost", onclick: () => { close(); exerciseMenu(day, index); } }, "Back")));
}

function exerciseList(day, onChange) {
  // tap an exercise to log or fix its weight
  const w = (S.gym.workouts || {})[day];
  if (!w || !w.exercises.length) return el("p", { class: "hint" }, "No exercises yet.");
  return el("ul", { class: "ex-list" }, ...w.exercises.map((e, i) => {
    const lw = e.done ? null : L.lastWeight(S.gym, e.name, day), co = e.done ? null : coachFor(e.name, day) || Draft.get(`swap:${day}:${e.name.toLowerCase()}`);
    return el("li", {}, el("button", { class: `ex-item ${e.done ? "" : "todo"}`, onclick: () => exerciseMenu(day, i, onChange) },
      el("span", { class: "grow" }, el("b", {}, e.name),
        el("small", {}, e.done ? repsText(e) : co ? co.aim : lw ? `not started · last ${L.weightText(lw.kg)}` : "not started")),
      el("span", { class: "count" }, e.done ? "✓" : "›")));
  }));
}

function sessionSheet(day) {
  // edit any session, today or earlier: its type, exercises (tap to fix the weight) and cardio
  const sugg = L.nextSplit(S.gym, day);
  const draftGroups = Draft.get(`session:${day}`);
  const picked = new Set(Array.isArray(draftGroups) ? draftGroups : S.gym.sessions[day] || (sugg >= 0 ? S.gym.splits[sugg].groups : []));
  let close;
  const same = (sp) => sp.groups.length === picked.size && sp.groups.every((g) => picked.has(g));
  const splitBtns = S.gym.splits.map((sp, i) => [sp, el("button", { onclick: () => { picked.clear(); sp.groups.forEach((g) => picked.add(g)); paint(); } },
    sp.name, i === sugg && !S.gym.sessions[day] ? el("small", {}, "next up") : null)]);
  const chipBtns = L.GROUPS.map((g) => [g, el("button", { class: "tog", onclick: () => { picked.has(g) ? picked.delete(g) : picked.add(g); paint(); } }, cap1(g))]);
  let painted = false;
  function paint() {
    if (painted) { const saved = S.gym.sessions[day] || []; Draft.set(`session:${day}`, saved.length === picked.size && saved.every((g) => picked.has(g)) ? null : [...picked]); }
    painted = true;
    for (const [sp, b] of splitBtns) b.classList.toggle("primary", same(sp));
    for (const [g, b] of chipBtns) { b.classList.toggle("on", picked.has(g)); b.setAttribute("aria-pressed", String(picked.has(g))); }
  }
  const list = el("div");
  const redraw = () => list.replaceChildren(exerciseList(day, redraw));
  redraw();
  const groups = () => L.GROUPS.filter((g) => picked.has(g));
  const addEx = async () => {
    if (!picked.size) return toast("Pick your session type first.");
    if (!S.gym.sessions[day] && !(await changeGym((g) => L.gymActions.logSession(g, day, groups())))) return;
    pickExercise(day, groups(), (n) => addAndOpen(day, groups(), n, redraw));
  };
  const cardio = cardioEditor(day);
  const save = async () => {
    if (!picked.size) return toast("Pick your session type: a split or at least one muscle group.");
    const gs = groups(), c = cardio.value();
    if (await changeGym((g) => { L.gymActions.logSession(g, day, gs); L.gymActions.setCardio(g, day, c); }, `Saved: ${sessionLabel(gs)}.`)) {
      cardio.discard(); Draft.clear(`session:${day}`); close();
    }
  };
  close = sheet(S.gym.sessions[day] ? "Edit session" : "What did you train?", `${dayName(day)} · exercises save as you log them`,
    el("div", { class: "split-grid" }, ...splitBtns.map(([, b]) => b)),
    el("h3", {}, "Or pick muscle groups"), el("div", { class: "tog-grid" }, ...chipBtns.map(([, b]) => b)),
    el("h3", {}, "Exercises"), list, el("button", { class: "ghost wide slim", onclick: addEx }, "+ Add exercise"),
    el("h3", {}, "Cardio"), cardio.node,
    el("div", { class: "row end" },
      (S.gym.done || []).includes(day) ? el("button", { class: "ghost danger", style: "margin-right:auto", onclick: () => {
        const undo = async () => { if (await changeGym((s) => L.gymActions.markDone(s, day, false), "Visit removed.")) { cardio.discard(); Draft.clear(`session:${day}`); close(); } };
        const sum = workoutSummary((S.gym.workouts || {})[day]);
        sum ? confirmSheet("Remove this visit?", `${dayName(day)} · ${sum} will be deleted.`, "Remove", undo) : undo();
      } }, "Remove visit") : null,
      el("button", { class: "ghost", onclick: () => { cardio.discard(); Draft.clear(`session:${day}`); close(); } }, "Close"),
      el("button", { class: "primary", onclick: save }, "Save")));
  paint();
}

function startSheet(day) {
  // pick the session type; your preset for it lines up its exercises (you log the weights as you go)
  const sugg = L.nextSplit(S.gym, day);
  const pair = L.catchUp(S.gym, day);           // after a short week: two split days in one session, suggested first
  const both = pair ? L.GROUPS.filter((g) => pair.some((i) => S.gym.splits[i].groups.includes(g))) : null;
  const picked = new Set(both || (sugg >= 0 ? S.gym.splits[sugg].groups : []));
  let usePreset = true;
  const same = (sp) => sp.groups.length === picked.size && sp.groups.every((g) => picked.has(g));
  const splitBtns = S.gym.splits.map((sp, i) => [sp, el("button", { onclick: () => { picked.clear(); sp.groups.forEach((g) => picked.add(g)); paint(); } },
    sp.name, i === sugg && !pair ? el("small", {}, "next up") : null)]);
  if (pair) splitBtns.unshift([{ name: "catch-up", groups: both }, el("button", { onclick: () => { picked.clear(); both.forEach((g) => picked.add(g)); paint(); } },
    pair.map((i) => S.gym.splits[i].name).join(" + "), el("small", {}, "catch-up: last week was short"))]);
  const chipBtns = L.GROUPS.map((g) => [g, el("button", { class: "tog", onclick: () => { picked.has(g) ? picked.delete(g) : picked.add(g); paint(); } }, cap1(g))]);
  const presetBtn = el("button", { class: "tog wide-tog", onclick: () => { usePreset = !usePreset; paint(); } });
  let check = null;                          // optional: how you feel, so the Coach can spot when you need an easy week
  const checkBtns = L.CHECKS.map((c) => [c, el("button", { class: "tog", onclick: () => { check = check === c ? null : c; paint(); } },
    L.CHECK_LABEL[c])]);
  function paint() {
    for (const [c, b] of checkBtns) { b.classList.toggle("on", check === c); b.setAttribute("aria-pressed", String(check === c)); }
    for (const [sp, b] of splitBtns) b.classList.toggle("primary", same(sp));
    for (const [g, b] of chipBtns) { b.classList.toggle("on", picked.has(g)); b.setAttribute("aria-pressed", String(picked.has(g))); }
    const p = presetFor([...picked], day);
    presetBtn.style.display = p.length ? "" : "none";
    presetBtn.textContent = `Line up my preset: ${p.length} exercises`;
    presetBtn.classList.toggle("on", usePreset); presetBtn.setAttribute("aria-pressed", String(usePreset));
  }
  // after a short week: one row per missed session (busy = catch up, sick / something hurt = ease back in)
  const sw = L.shortWeek(S.gym, day);
  const whyFirst = sw && !sw.answered && !(S.gym.done || []).some((x) => x >= L.mondayOf(day) && x < day);
  const whyRows = el("div", {});
  const paintWhy = () => {
    const w2 = L.shortWeek(S.gym, day) || sw;
    whyRows.replaceChildren(...w2.whys.map((cur, i) => el("div", { class: "fx-why-row" },
      el("span", {}, w2.missed > 1 ? `Missed session ${i + 1}` : "Missed session"),
      el("div", { class: "tog-grid" }, ...L.WHYS.map((w) => el("button", { class: "tog" + (cur === w ? " on" : ""), "aria-pressed": String(cur === w), onclick: async () => {
        if (await changeGym((g) => L.gymActions.setShortWhy(g, w2.week, cur === w ? null : w, i, w2.missed), null)) paintWhy();
      } }, L.WHY_LABEL[w]))))));
  };
  if (whyFirst) paintWhy();
  const whyBox = whyFirst ? el("div", {},
    el("h3", {}, `Last week: ${sw.count} of ${sw.goal}. Why?`), whyRows,
    el("p", { class: "hint" }, "Busy: this week catches up. Sick or something hurt: no catch-up, and you ease back in.")) : null;
  const back = L.easeBack(S.gym, day);
  let close;
  close = sheet("Start session", `${dayName(day)} · what are you training?`,
    whyBox,
    back ? el("p", { class: "hint" }, el("b", {}, "Coach · "), `You were ${back} last week: same weights today, half the sets, stop 3 reps short.`) : null,
    el("div", { class: "split-grid" }, ...splitBtns.map(([, b]) => b)),
    el("h3", {}, "Or pick muscle groups"), el("div", { class: "tog-grid" }, ...chipBtns.map(([, b]) => b)),
    el("div", { class: "row" }, presetBtn),
    el("h3", {}, "How do you feel? (optional)"), el("div", { class: "tog-grid" }, ...checkBtns.map(([, b]) => b)),
    el("div", { class: "row end" },
      el("button", { class: "ghost", onclick: () => close() }, "Cancel"),
      el("button", { class: "primary", onclick: async () => {
        if (!picked.size) return toast("Pick your session type: a split or at least one muscle group.");
        const gs = L.GROUPS.filter((g) => picked.has(g)), p = usePreset ? presetFor(gs, day) : [];
        if (await changeGym((g) => L.gymActions.startWorkout(g, day, gs, L.trimForCheck ? L.trimForCheck(check, p) : p, check), `Started: ${sessionLabel(gs)}. Tap an exercise to log its weight.`)) close();
      } }, "Start")));
  paint();
}

function cardioEditor(day) {
  // one row per cardio bout: warm-up or finisher (tap to switch) and kcal. No machine to pick: it's just cardio.
  const draft = Draft.get(`cardio:${day}`);
  const rows = (Array.isArray(draft) ? draft : L.cleanCardio(((S.gym.workouts || {})[day] || {}).cardio)).map((c) => ({ ...c }));
  const keep = () => Draft.set(`cardio:${day}`, rows.map((r) => ({ machine: r.machine, kcal: r.kcal, when: r.when })));
  const box = el("div", { class: "cardio-list" });
  let focusRow = -1;
  function draw() {
    box.replaceChildren(...rows.map((r, i) => {
      const when = el("button", { class: `tog when ${r.when === "start" ? "on" : ""}`, "aria-label": "Warm-up or finisher",
        onclick: () => { r.when = r.when === "start" ? "end" : "start"; keep(); draw(); } }, r.when === "start" ? "Warm-up" : "Finisher");
      const kcal = el("input", { type: "text", inputmode: "numeric", placeholder: r.when === "start" ? "50" : "100", "aria-label": "Cardio kcal", value: r.kcal == null ? "" : String(r.kcal),
        oninput: () => { r.kcal = kcal.value; keep(); } });
      if (i === focusRow) setTimeout(() => kcal.focus(), 50);
      return el("div", { class: "cardio-row" }, when, kcal, el("span", { class: "unit" }, "kcal"),
        el("button", { class: "icon", "aria-label": "Remove", onclick: () => { rows.splice(i, 1); keep(); draw(); } }, icon("x")));
    }), rows.length ? "" : el("p", { class: "hint" }, "No cardio yet."),
      Array.isArray(draft) ? el("p", { class: "hint" }, "Not saved yet: brought back from before the app closed.") : "");
    focusRow = -1;
  }
  // a new row is a warm-up until you've logged an exercise that day, a finisher after
  const auto = () => ((((S.gym.workouts || {})[day] || {}).exercises || []).some((e) => e.done) ? "end" : "start");
  const add = (when = auto()) => { rows.push({ machine: L.CARDIO_LABEL, kcal: "", when }); focusRow = rows.length - 1; draw(); };
  draw();
  return { node: el("div", {}, box, el("div", { class: "row cardio-add" },
      el("button", { class: "ghost sm", onclick: () => add() }, "+ Add cardio"))),
    value: () => rows, add, discard: () => Draft.clear(`cardio:${day}`) };
}

function cardioSheet(day, when) {
  const ed = cardioEditor(day);
  let close;
  close = sheet("Cardio", "Calories from the machine. Tap Warm-up / Finisher to switch.", ed.node,
    el("div", { class: "row end" },
      el("button", { class: "ghost", onclick: () => { ed.discard(); close(); } }, "Cancel"),
      el("button", { class: "primary", onclick: async () => {
        if (await changeGym((g) => L.gymActions.setCardio(g, day, ed.value()), "Cardio saved.")) { ed.discard(); close(); }
      } }, "Save")));
  // nothing logged yet: start a row (a warm-up before any exercise, a finisher after)
  if (when ? !ed.value().some((x) => x.when === when) : !ed.value().length) ed.add(when || undefined);
}

function finishSheet(day) {
  const w = (S.gym.workouts || {})[day], sum = workoutSummary(w);
  const todo = w ? w.exercises.filter((e) => !e.done).length : 0;
  confirmSheet("Finish session?", `${sessionLabel(S.gym.sessions[day] || [])}${sum ? ` · ${sum}` : " · nothing logged yet"}.` +
    (todo ? ` ${todo} exercise${todo === 1 ? "" : "s"} you didn't start will be left out.` : "") + " You can still edit it afterwards.",
    "Finish", () => changeGym((g) => L.gymActions.finishWorkout(g, day), "Session finished. Nice work."), "Keep going");
}

function liveCard(day) {
  // the session in progress: tap an exercise to log its weight; add more, cardio, finish
  const w = S.gym.workouts[day], groups = S.gym.sessions[day] || [];
  return el("section", { class: "card next live" },
    el("div", { class: "next-top", "data-key": "live" },
      el("div", { class: "grow" },
        el("div", { class: "caps" }, day === today() ? "Session in progress" : `Still open from ${dayName(day)}`),
        el("div", { class: "big" }, sessionLabel(groups)),
        el("div", { class: "sub" }, workoutSummary(w) || "Tap an exercise to log its weight."))),
    coachNotes(),
    exerciseList(day),
    w.cardio.length ? el("p", { class: "hint" }, w.cardio.map(L.cardioText).join(" · ")) : null,
    el("button", { class: "primary wide", onclick: () => pickExercise(day, groups, (n) => addAndOpen(day, groups, n)) }, "+ Add exercise"),
    el("div", { class: "row live-tools" },
      el("button", { class: "ghost", onclick: () => cardioSheet(day) }, "+ Cardio"),
      el("button", { class: "ghost", onclick: () => sessionSheet(day) }, "Edit"),
      el("button", { class: "ghost", onclick: () => finishSheet(day) }, "Finish session")));
}

function coachNotes() {
  // the Coach's word for this session: easy week / slow the cut, and a finisher when you're behind on them
  const c = S.coach || {};
  const primer = c.primer && c.for === today() ? `First, after the warm-up: ${c.primer}. Then lift the big lifts with fast intent.` : "";
  // first session after a sick / sore week (works even before the PC has refreshed the plan)
  const back = L.easeBack(S.gym, today());
  const easy = c.easy ? `${c.easy.title}: ${c.easy.text}` : back ? `First session back: you were ${back} last week, so same weights, half the sets, stop 3 reps short.` : "";
  // at most 2 notes on screen during a session, most important first
  const lines = [easy, primer, c.cut || "", c.finisher || ""].filter(Boolean).slice(0, 2);
  return lines.length ? el("div", { class: "coach-notes" }, ...lines.map((t) => el("p", { class: "hint" }, el("b", {}, "Coach · "), t))) : null;
}

function weighSheet() {
  const keys = Object.keys(S.gym.weights).sort(), last = keys.length ? S.gym.weights[keys[keys.length - 1]] : null;
  const input = el("input", { type: "text", inputmode: "decimal", placeholder: last ? last.toFixed(1) : "80.0", "aria-label": "Weight in kilograms" });
  let close;
  const save = () => {
    const m = /^\s*(\d{2,3})(?:[.,](\d))?\s*$/.exec(input.value);
    if (!m) return toast("Type your weight like 82.4.");
    const kg = Number(`${m[1]}.${m[2] || 0}`);
    close();
    changeGym((s) => L.gymActions.logWeight(s, today(), kg), `Weight saved: ${kg.toFixed(1)} kg.`);
  };
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") save(); });
  close = sheet("Weigh in", last ? `Last time: ${last.toFixed(1)} kg, ${dayName(keys[keys.length - 1])}` : "Same time of day each time gives fair numbers.",
    el("div", { class: "field kg" }, input, el("span", { class: "unit" }, "kg")),
    el("p", { class: "hint" }, "Weigh in the morning, after the toilet, before breakfast."),
    el("div", { class: "row end" }, el("button", { class: "ghost", onclick: () => close() }, "Cancel"),
      el("button", { class: "primary", onclick: save }, "Save")));
  setTimeout(() => input.focus(), 50);
}

// ---------------------------------------------------------------- views
function header(title, sub, over) {
  return el("header", {},
    el("div", { class: "grow" }, over ? el("p", { class: "over caps" }, over) : null, el("h1", {}, title), sub ? el("p", { class: "sub" }, sub) : null),
    el("button", { class: "icon", "aria-label": "Refresh", onclick: refresh }, icon("refresh")));
}
const section = (title, extra) => el("h2", { class: "sec" }, title, extra || null);

function taskSub(t) {
  const bits = [];
  const late = L.overdueText(L.overdueBy(t, today()));
  if (late) bits.push(late.charAt(0).toUpperCase() + late.slice(1));
  bits.push(L.describeRule(t.rule));
  if (t.minutes) bits.push("about " + fmtMinutes(t.minutes));
  return bits.join(" · ");
}

const WX = { w_sun: "☀️", w_partly: "⛅", w_cloud: "☁️", w_rain: "🌧️", w_snow: "🌨️", w_thunder: "⛈️", w_fog: "🌫️", w_wind: "💨" };
const DINNER_AT = "19:00";
// Same rule as the PC: still at work at dinner time = evening shift.
function shiftKind(a, b) {
  const evening = a < DINNER_AT && b >= DINNER_AT || b < a;
  return !evening ? "lunch shift" : a < "14:00" ? "double shift" : "evening shift";
}
const nowHM = () => { const n = new Date(); return `${String(n.getHours()).padStart(2, "0")}:${String(n.getMinutes()).padStart(2, "0")}`; };
const splitTime = (line) => { const m = /^(\d{1,2}[:.]\d{2})\s+(.*)$/.exec(line); return m ? [m[1].replace(".", ":").padStart(5, "0"), m[2]] : [null, line]; };

function viewToday() {
  const t0 = today();
  // reminders (the daily stretch, task.rotate) are not chores: own card, no count, never "overdue"
  const rem = S.tasks.filter((t) => t.active && t.rotate && (t.next_due <= t0 || t.last_done === t0));
  const due = S.tasks.filter((t) => t.active && !t.rotate && t.next_due <= t0).sort((a, b) => (!!b.priority - !!a.priority) || a.next_due.localeCompare(b.next_due));
  const late = due.filter((t) => t.next_due < t0).length;
  const [, m, d] = t0.split("-").map(Number);
  const w = S.weather, wd = (S.days[t0] || {}).weather;
  const wxText = w ? `${WX[w.icon] || ""} ${w.temp}° ${w.text}` : wd ? `${WX[wd.icon] || ""} ${wd.max}° / ${wd.min}°` : "";
  const out = [header(`${d} ${L.MONTHS[m - 1]}`, wxText, L.LONG[L.weekday(t0)])];
  out.push(timeline(t0));

  if (rem.length) {
    const box = el("section", { class: "card rem" });
    for (const t of rem) {
      const done = t.last_done === t0 && t.next_due > t0;
      box.append(el("div", { class: `task rem-row ${done ? "done" : ""}`, "data-key": `rem:${t.id}` },
        el("div", { class: "row" }, bubble(done ? "check" : "stretch"),
          el("div", { class: "grow" }, el("div", { class: "title" }, t.name),
            el("div", { class: "sub" }, done ? "Done today" : (t.steps || []).map((x) => x.split(":")[0]).join(" · ") || "Today")),
          done ? null : el("button", { class: "primary sm", onclick: () => changeTask(t.id, (x) => L.complete(x, false, today()), `Done: ${t.name}`) }, icon("check"), "Done"))));
    }
    out.push(section("Reminder"));
    out.push(box);
  }
  out.push(section("To do", due.length ? el("span", { class: `count ${late ? "late" : ""}` }, String(due.length)) : null));
  const list = el("section", { class: "card" });
  if (!due.length) list.append(empty("check", "Nothing waiting. Enjoy your day."));
  for (const t of due) {
    const recurring = t.rule.type !== "once";
    list.append(el("div", { class: "task", "data-key": `task:${t.id}`, "data-exit": "" },
      el("div", { class: "title" }, t.name), el("div", { class: `sub ${L.overdueBy(t, t0) > 0 ? "late" : ""}` }, taskSub(t)),
      el("div", { class: "task-actions" },
        el("button", { class: "ghost sm", onclick: () => { let to; changeTask(t.id, (x, all) => { to = L.shift(x, all, L.addDays(today(), 1), today()); }, () => `“${t.name}” shifted to ${dayName(to)}.`); } }, "Shift"),
        recurring ? el("button", { class: "ghost sm", onclick: () => changeTask(t.id, (x) => L.complete(x, true, today()), `Skipped “${t.name}” this time.`) }, "Skip") : null,
        el("button", { class: "primary sm", onclick: () => changeTask(t.id, (x) => L.complete(x, false, today()), `Done: ${t.name}`) }, icon("check"), "Done"))));
  }
  out.push(list);
  out.push(section("This week"));
  out.push(thisWeek(t0));
  return out;
}

// Today as a timeline: partner's shift (leaves / home), gym, dinner, your calendar, in time order.
const TL_ICON = { partner: "person", gym: "gym", dinner: "dinner", event: "calendar" };
function timeline(t0) {
  const info = S.days[t0];
  const box = el("section", { class: "card tl" });
  if (!info) {
    box.append(empty("clock", "Open the PC app once today to see shifts and plans here."));
    return box;
  }
  const ev = [];                                   // {at, title, sub, kind, action, done}
  const shifts = info.partner || [];
  const away = shifts.some((x) => x[2]);
  for (const [a, b] of shifts) {
    ev.push({ at: a, title: `Partner ${shiftKind(a, b)}`, sub: `until ${b}`, kind: "partner" });
    ev.push({ at: b, title: "Partner home", kind: "partner end" });
  }
  const g = gymWeek(L.mondayOf(t0))[L.weekday(t0)];
  if (g.status === G.PLANNED || g.status === G.DONE) {
    const n = L.weekCount(S.gym, L.mondayOf(t0));
    const done = g.status === G.DONE;
    const what = gymLabels(1)[t0];
    ev.push({ at: S.gym.time, title: "Gym" + (what ? ` · ${what}` : ""), sub: `${done ? "Done · " : ""}${n} of ${S.gym.goal} this week`, kind: "gym", done,
      action: done
        ? el("button", { class: "ghost sm", onclick: () => changeGym((s) => L.gymActions.markDone(s, t0, false), "Visit removed.") }, "Undo")
        : el("button", { class: "primary sm", onclick: () => sessionSheet(t0) }, "Done") });
  }
  if (info.lunch) ev.push({ at: "12:00", title: `Lunch box: ${info.lunch}`, sub: "leftovers, pack it in the morning", kind: "dinner" });
  if (info.dinner || away) {
    const left = (info.dinner || "").startsWith("Leftovers: ");
    ev.push({ at: DINNER_AT, title: info.dinner ? (left ? info.dinner : `Dinner: ${info.dinner}`) : "Dinner",
      sub: [away ? "Eating alone tonight" : "", left ? "from the batch you cooked" : ""].filter(Boolean).join(" · "), kind: "dinner" });
  }
  const allDay = [];
  for (const line of info.events || []) {
    const [at, text] = splitTime(line);
    if (at) ev.push({ at, title: text, kind: "event" }); else allDay.push(text);
  }
  ev.sort((x, y) => x.at.localeCompare(y.at));

  let status;
  if (shifts.length) status = away ? ["moon", `Partner on ${shiftKind(shifts[0][0], shifts[shifts.length - 1][1])}`, "away"] : ["dinner", "Partner on lunch shift, home for dinner", "work"];
  else if (info.partner_known) status = ["home", "Partner is off today", "home"];
  else status = ["help", "Partner's schedule isn't out yet", "unknown"];
  box.append(el("div", { class: `well tl-status ${status[2]}` }, bubble(status[0]), el("div", { class: "title grow" }, status[1])));
  if (L.weighStatus(S.gym, t0).due) box.append(el("div", { class: "well tl-weigh", "data-key": "weigh-due" }, bubble("scale"),
    el("div", { class: "grow" }, el("div", { class: "title" }, "Weigh-in day"), el("div", { class: "sub" }, `Every ${S.gym.weigh_every} days`)),
    el("button", { class: "primary sm", onclick: weighSheet }, "Log")));
  for (const t of allDay) box.append(el("div", { class: "tl-allday" }, icon("calendar"), "All day · " + t));

  if (!ev.length) {
    box.append(el("p", { class: "empty plain", style: "margin-top:14px" }, "Nothing planned today."));
    return box;
  }
  const now = nowHM();
  let nowShown = false;
  const nowRow = () => el("div", { class: "tl-now", "aria-label": `Now, ${now}` },
    el("div", { class: "tl-time" }, now), el("div", { class: "tl-node" }, el("span", { class: "dot" })), el("div", { class: "line" }));
  const rail = el("div", { class: "tl-rail" });
  ev.forEach((e, i) => {
    if (!nowShown && e.at > now) { rail.append(nowRow()); nowShown = true; }
    const end = e.kind.includes("end");
    rail.append(el("div", { class: `tl-item ${e.kind} ${e.at <= now ? "past" : ""} ${e.done ? "done" : ""}`, "data-key": `tl:${i}` },
      el("div", { class: "tl-time" }, e.at),
      el("div", { class: "tl-node" }, el("span", { class: "bubble" }, end ? null : icon(e.done ? "check" : TL_ICON[e.kind]))),
      el("div", { class: "grow" }, el("div", { class: "title" }, e.title), e.sub ? el("div", { class: "sub" }, e.sub) : null),
      e.action || null));
  });
  if (!nowShown) rail.append(nowRow());
  box.append(rail);
  box.append(updatedNote());
  return box;
}

// When the PC last sent shifts, calendar and weather; flagged when that is more than a few hours ago.
function updatedNote() {
  if (!S.generated) return null;
  const g = new Date(S.generated), hours = (Date.now() - g.getTime()) / 3.6e6;
  const when = `${dayName(S.generated.slice(0, 10))} ${S.generated.slice(11, 16)}`;
  return el("p", { class: `updated ${hours > 6 ? "late" : ""}` },
    hours > 6 ? `From your PC ${when}: may be out of date. Open the PC app to update.` : `Updated from your PC ${when}`);
}

// The next seven days, one compact row each.
function thisWeek(t0) {
  const end = L.addDays(t0, 7);
  const byDay = {};
  for (const t of S.tasks) if (!t.rotate) for (const x of L.occurrences(t, L.addDays(t0, 1), end)) (byDay[x] = byDay[x] || []).push(t.name);
  const box = el("section", { class: "card" });
  const labels = gymLabels(8);
  for (let i = 1; i <= 7; i++) {
    const x = L.addDays(t0, i);
    const gd = gymWeek(L.mondayOf(x))[L.weekday(x)];
    const info = S.days[x] || {};
    const bits = [];
    for (const [a, b, eve] of info.partner || []) bits.push(el("span", { class: "partner" }, `Partner ${shiftKind(a, b)} ${a}–${b}${eve ? " 🌙" : ""}`));
    if (!(info.partner || []).length && info.partner_known) bits.push(el("span", { class: "home" }, "Partner off"));
    if (gd.status === G.PLANNED || gd.status === G.DONE) bits.push(el("span", { class: "gym" }, `Gym ${labels[x] || S.gym.time}`));
    for (const e of info.events || []) bits.push(el("span", { class: "event" }, e));
    if (info.dinner) bits.push(el("span", { class: "dinner" }, info.dinner));
    if (info.lunch) bits.push(el("span", { class: "dinner" }, `Lunch box: ${info.lunch}`));
    const chores = byDay[x] || [];
    const wx = info.weather;
    box.append(el("div", { class: "wk", "data-key": `wk:${x}` },
      el("div", { class: "wk-day" }, el("b", {}, L.NAMES[L.weekday(x)]), el("span", {}, `${Number(x.slice(8))}`)),
      el("div", { class: "grow" },
        bits.length ? el("div", { class: "wk-line" }, ...bits) : el("div", { class: "wk-line muted" }, "Nothing planned"),
        chores.length ? el("div", { class: "wk-chores" }, chores.join(", ")) : null),
      wx ? el("div", { class: "wk-wx" }, `${WX[wx.icon] || ""} ${wx.max}°`) : null));
  }
  return box;
}

const STATUS = {
  [G.DONE]: ["Done", "ok"], [G.PLANNED]: [null, "accent"], [G.MISSED]: ["Missed", "late"],
  [G.BUSY]: ["Busy", "muted"], [G.SKIPPED]: ["Not this day", "muted"], [G.REST]: ["Rest", "faint"], [G.AWAY]: ["Away", "muted"],
};

function viewGym() {
  const t0 = today();
  const mon = L.mondayOf(t0);
  const n = L.weekCount(S.gym, mon);
  const st = L.streak(S.gym, t0);
  const out = [header("Gym", `${n} of ${S.gym.goal} this week${st ? ` · ${st} week${st === 1 ? "" : "s"} in a row` : ""}`)];
  const labels = gymLabels(14);

  // next session + muscle groups
  const doneToday = S.gym.sessions[t0];
  const upcoming = Object.keys(labels).filter((x) => x >= t0).sort();
  const nextDay = doneToday ? t0 : upcoming.find((x) => !S.gym.sessions[x]);
  const nextName = doneToday ? sessionLabel(doneToday) : nextDay ? labels[nextDay] : (S.gym.splits[L.nextSplit(S.gym, t0)] || {}).name;
  const groupsOf = doneToday || ((S.gym.splits.find((sp) => sp.name === nextName) || {}).groups || []);
  const w0 = doneToday && (S.gym.workouts || {})[t0];
  const since = L.groupDays(S.gym, t0);
  const live = L.openWorkout(S.gym);
  if (live && S.gym.sessions[live]) out.push(liveCard(live));
  else out.push(el("section", { class: "card next" },
    el("div", { class: "next-top", "data-key": "next" },
      el("div", { class: "grow" },
        el("div", { class: "caps" }, doneToday ? "Trained today" : "Next session"),
        el("div", { class: "big" }, nextName || "—"),
        el("div", { class: "sub" }, doneToday ? "Nice work." : nextDay ? `${dayName(nextDay)} at ${S.gym.time}` : "Next time you go")),
      ring(n, S.gym.goal)),
    groupsOf.length ? el("div", { class: "pills" }, ...groupsOf.map((g) => pill("gym", cap1(g)))) : null,
    w0 && w0.exercises.length ? exerciseList(t0) : null,
    w0 && w0.cardio.length ? el("p", { class: "hint" }, w0.cardio.map(L.cardioText).join(" · ")) : null,
    doneToday ? el("button", { class: "ghost wide", onclick: () => sessionSheet(t0) }, "Edit today's session")
      : el("button", { class: "primary wide", onclick: () => startSheet(t0) }, "Start session"),
    !doneToday ? el("button", { class: "ghost wide slim", onclick: () => sessionSheet(t0) }, "Log a finished session") : null));

  out.push(section("Last trained"));
  out.push(el("section", { class: "card" }, el("div", { class: "groups-grid" }, ...L.GROUPS.map((g) => {
    const d = since[g], cls = d === null ? "never" : d <= 4 ? "fresh" : d <= 8 ? "soon" : "due";
    return el("div", { class: `grp ${cls}`, "data-key": `grp:${g}` }, el("b", {}, cap1(g)),
      el("span", {}, d === null ? "not yet" : d === 0 ? "today" : d === 1 ? "yesterday" : `${d} days`));
  }))));

  const recent = Object.keys(S.gym.sessions).sort().reverse().slice(0, 8);
  if (recent.length) {
    out.push(section("Recent sessions"));
    out.push(el("section", { class: "card" }, ...recent.map((x) => {
      const w = (S.gym.workouts || {})[x];
      return el("div", { class: "gday", "data-key": `recent:${x}` },
        el("div", { class: "when" }, dayName(x)),
        el("div", { class: "grow" }, el("div", { class: "title" }, sessionLabel(S.gym.sessions[x]) + (w && w.open ? " · in progress" : "")),
          el("div", { class: "sub" }, workoutSummary(w) || "No exercises logged")),
        el("button", { class: "ghost sm", onclick: () => sessionSheet(x) }, "Edit"));
    })));
  }

  for (const [offset, title] of [[0, "This week"], [7, "Next week"]]) {
    const plan = gymWeek(L.addDays(mon, offset));
    out.push(section(title));
    const box = el("section", { class: "card" });
    for (const e of plan) {
      const [label, cls] = STATUS[e.status];
      const x = e.date;
      let btn;
      if (e.status === G.DONE) btn = ["Undo", "ghost", () => {
        const undo = () => changeGym((s) => L.gymActions.markDone(s, x, false), "Visit removed.");
        const sum = workoutSummary((S.gym.workouts || {})[x]);
        sum ? confirmSheet("Remove this visit?", `${dayName(x)} · ${sum} will be deleted.`, "Remove", undo) : undo();
      }];
      else if (x <= t0 && [G.PLANNED, G.MISSED, G.REST, G.BUSY].includes(e.status))
        btn = [e.status === G.PLANNED ? "Done" : "I went", e.status === G.PLANNED ? "primary" : "ghost", () => sessionSheet(x)];
      else if (e.status === G.PLANNED) btn = ["Not this day", "ghost", () => changeGym((s) => L.gymActions.skip(s, x), "Moved to another day.")];
      else if (e.status === G.SKIPPED || S.gym.picked.includes(x)) btn = ["Undo", "ghost", () => changeGym((s) => L.gymActions.reset(s, x), "Back to the automatic plan.")];
      else btn = ["Go this day", "ghost", () => changeGym((s) => L.gymActions.pick(s, x), "Gym planned.")];
      const what = (e.status === G.PLANNED || e.status === G.DONE) ? labels[x] : null;
      box.append(el("div", { class: `gday ${x === t0 ? "is-today" : ""}`, "data-key": `gday:${x}` },
        el("div", { class: "when" }, dayName(x)),
        el("div", { class: "grow" },
          el("div", { class: `title ${cls}` }, label || `Gym ${S.gym.time}`),
          what || e.why ? el("div", { class: "sub" }, what || e.why) : null),
        el("button", { class: `${btn[1]} sm`, onclick: btn[2] }, btn[0])));
    }
    out.push(box);
  }

  // body weight
  const wk = Object.keys(S.gym.weights).sort(), ws = L.weighStatus(S.gym, t0);
  out.push(section("Body weight", el("span", { class: `count ${ws.due ? "late" : ""}` }, ws.due ? "due" : `next ${dayName(ws.next)}`)));
  const body = el("section", { class: "card" });
  if (!wk.length) body.append(empty("scale", `No weigh-ins yet. Log one and you get a reminder every ${S.gym.weigh_every} days.`));
  else {
    const v = (k) => S.gym.weights[k], lastK = wk[wk.length - 1];
    body.append(el("div", { class: "weight", "data-key": "weight" },
      el("div", { class: "grow" }, el("div", { class: "big" }, `${v(lastK).toFixed(1)} kg`),
        el("div", { class: "sub" }, wk.length > 1 ? `${(v(lastK) - v(wk[wk.length - 2])).toFixed(1).replace(/^(?!-)/, "+")} kg since last · ${(v(lastK) - v(wk[0])).toFixed(1).replace(/^(?!-)/, "+")} kg in total` : dayName(lastK))),
      spark(wk.slice(-20).map(v))));
  }
  body.append(el("button", { class: ws.due ? "primary wide" : "ghost wide", onclick: weighSheet }, "Weigh in"));
  out.push(body);

  // stats
  const weeks = [...Array(8)].map((_, i) => L.weekCount(S.gym, L.addDays(mon, -7 * (7 - i))));
  const year = S.gym.done.filter((x) => x.slice(0, 4) === t0.slice(0, 4)).length;
  const top = Math.max(S.gym.goal, ...weeks, 1);
  out.push(section("Stats"));
  out.push(el("section", { class: "card" },
    el("div", { class: "stats", "data-key": "stats" },
      el("div", {}, el("b", {}, String(year)), el("span", {}, `visits in ${t0.slice(0, 4)}`)),
      el("div", {}, el("b", {}, (weeks.slice(-4).reduce((a, b) => a + b, 0) / 4).toFixed(1)), el("span", {}, "per week, last 4")),
      el("div", {}, el("b", {}, String(st)), el("span", {}, "weeks at goal"))),
    el("div", { class: "bars", role: "img", "aria-label": `Visits per week, last 8 weeks: ${weeks.join(", ")}` },
      el("div", { class: "goal", style: `bottom:${Math.round(S.gym.goal / top * 100)}%` }),
      ...weeks.map((c, i) => el("div", { class: `bar ${c >= S.gym.goal ? "ok" : ""} ${i === 7 ? "now" : ""}`,
        style: `height:${Math.max(5, Math.round(c / top * 100))}%` }, el("span", {}, c || "")))),
    el("div", { class: "bars-cap" }, el("span", {}, "8 weeks ago"), el("span", {}, `Goal ${S.gym.goal} a week`), el("span", {}, "This week"))));
  out.push(el("p", { class: "note" }, (S.busyNote ? S.busyNote + ". " : "") + (PC.on ? "" : "Goal, time and preferred days are set in the PC app.")));
  return out;
}

// Visits this week against the goal.
function ring(n, goal) {
  const C = 2 * Math.PI * 22, part = goal ? Math.min(n / goal, 1) : 0;
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 58 58"); svg.setAttribute("class", "ring");
  svg.setAttribute("role", "img"); svg.setAttribute("aria-label", `${n} of ${goal} visits this week`);
  svg.innerHTML = (part ? `<circle class="arc" cx="29" cy="29" r="22" stroke-dasharray="${(part * C).toFixed(1)} ${C.toFixed(1)}"/>` : "")
    + `<text x="29" y="29">${Number(n)}/${Number(goal)}</text>`;
  return svg;
}

function spark(vals) {
  if (vals.length < 2) return null;
  const W = 124, H = 48, lo = Math.min(...vals), hi = Math.max(...vals), span = Math.max(hi - lo, 1);
  const xy = vals.map((v, i) => [i * (W - 12) / (vals.length - 1) + 6, 6 + (hi - v) / span * (H - 16)]);
  const pts = xy.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const [lx, ly] = xy[xy.length - 1];
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", `0 0 ${W} ${H}`); svg.setAttribute("class", "spark"); svg.setAttribute("aria-hidden", "true");
  svg.innerHTML = `<defs><linearGradient id="sparkfill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="currentColor" stop-opacity=".22"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs>`
    + `<polygon points="${xy[0][0].toFixed(1)},${H} ${pts} ${lx.toFixed(1)},${H}" fill="url(#sparkfill)"/>`
    + `<polyline points="${pts}" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>`
    + `<circle cx="${lx.toFixed(1)}" cy="${ly.toFixed(1)}" r="4" fill="currentColor" stroke="var(--bg)" stroke-width="2"/>`;
  return svg;
}

function viewAdd() {
  const input = el("input", { type: "text", placeholder: "e.g. vacuum every saturday", enterkeyhint: "send",
    autocapitalize: "sentences", "aria-label": "New chore" });
  const send = () => guard(async () => {
    const text = input.value.trim();
    if (!text) return;
    await Store.appendLine("inbox.txt", text);
    input.value = "";
    toast("Sent. Your PC adds it within a minute (or when it is next on).");
  });
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") send(); });
  const ex = ["vacuum every saturday", "water plants every 4 days (10m)", "pay rent on the 1st at 10:00",
    "call dentist tomorrow", "descale kettle monthly"];
  return [header("Add a chore", "Write it like you would say it"),
    el("section", { class: "card" }, el("div", { class: "field" }, input, el("button", { class: "primary", onclick: send }, "Add"))),
    section("Examples"),
    el("section", { class: "card" }, el("div", { class: "chips" },
      ...ex.map((x) => el("button", { class: "chip", onclick: () => { input.value = x; input.focus(); } }, x))))];
}

// ---------------------------------------------------------------- shopping list (shopping.json, shared with the PC app)
// Ticks show at once and are saved in the background, one after another, so it keeps up while you
// walk the aisles. Each change is re-applied to the latest file, so the PC and phone never overwrite each other.
const STAPLES = ["Mjölk", "Bröd", "Smör", "Ägg", "Ost", "Kaffe", "Bananer", "Tomater", "Gurka", "Yoghurt", "Pasta", "Potatis",
  "Gul lök", "Kycklingfilé", "Köttfärs", "Toalettpapper", "Diskmedel", "Hushållspapper", "Kattmat", "Kattsand"];
function changeShop(fn, text) {
  const local = JSON.parse(JSON.stringify(S.shop));
  fn(local);
  S.shop = local;
  render();
  if (text) toast(text);
  save("shopping.json", { items: [], rotation: [] }, (d) => {
    d.items = d.items || []; d.rotation = d.rotation || [];
    fn(d);
  });
}
const shopAdd = (name) => (d) => {           // same rules as chores_home.add_item
  name = name.trim();
  if (!name) return;
  const f = ((d.freq = d.freq || {})[name.toLowerCase()] = d.freq[name.toLowerCase()] || { name, n: 0 });
  f.n += 1;
  if (d.items.some((i) => i.name.toLowerCase() === name.toLowerCase() && !i.done)) return;
  d.items.push({ id: Math.random().toString(16).slice(2, 10).padEnd(8, "0"), name, note: "", done: false, source: null, added: today() });
};
const shopToggle = (id) => (d) => { const i = d.items.find((x) => x.id === id); if (i) i.done = !i.done; };
const shopRemove = (id) => (d) => {          // same as chores_home.remove_item
  const i = d.items.find((x) => x.id === id), src = (i && i.source) || "";
  for (const r of d.rotation) if (src === `rotation:${r.id}`) r.last_bought = today();
  d.items = d.items.filter((x) => x.id !== id);
};
const shopFinish = (d) => {                  // same as chores_home.finish_shop
  for (const i of d.items.filter((x) => x.done)) for (const r of d.rotation) if ((i.source || "") === `rotation:${r.id}`) r.last_bought = today();
  d.items = d.items.filter((x) => !x.done);
};
function shopSuggestions(q) {
  const waiting = new Set(S.shop.items.filter((i) => !i.done).map((i) => i.name.toLowerCase()));
  const own = Object.values(S.shop.freq || {}).sort((a, b) => b.n - a.n).map((v) => v.name);
  const seen = new Set(), pool = [];
  for (const n of own.concat(STAPLES)) { const k = n.toLowerCase(); if (!seen.has(k) && !waiting.has(k)) { seen.add(k); pool.push(n); } }
  q = q.trim().toLowerCase();
  if (!q) return pool.slice(0, 12);
  return pool.filter((n) => n.toLowerCase().startsWith(q) || n.toLowerCase().split(" ").some((w) => w.startsWith(q))).slice(0, 8);
}

function viewShop() {
  const items = S.shop.items, left = items.filter((i) => !i.done), got = items.filter((i) => i.done);
  const sub = items.length ? `${left.length} to buy${got.length ? ` · ${got.length} in the basket` : ""}` : "The list is empty";
  const out = [header("Shopping", sub)];

  const input = el("input", { type: "text", placeholder: "Add an item", enterkeyhint: "done", autocapitalize: "sentences",
    "aria-label": "Add to shopping list" });
  const chips = el("div", { class: "chips" });
  let active = false;                 // suggestions only while adding, so the list stays on top in the shop
  const fill = () => chips.replaceChildren(...(active || input.value ? shopSuggestions(input.value).slice(0, 9) : []).map((n) =>
    el("button", { class: "chip", onpointerdown: (e) => e.preventDefault(), onclick: () => { changeShop(shopAdd(n)); } }, "+ " + n)));
  input.addEventListener("focus", () => { active = true; fill(); });
  input.addEventListener("blur", () => { active = false; setTimeout(fill, 150); });
  const add = () => {
    const name = input.value.trim();
    if (!name) return;
    changeShop(shopAdd(name));
    input.value = "";
    fill();
    input.focus();
  };
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") add(); });
  input.addEventListener("input", fill);
  fill();
  out.push(el("section", { class: "card" }, el("div", { class: "field" }, input, el("button", { class: "primary", onclick: add }, "Add")), chips));

  const row = (i) => el("div", { class: `buy ${i.done ? "got" : ""}`, "data-key": `buy:${i.id}` },
    el("button", { class: "tick", "aria-label": i.done ? `Put ${i.name} back` : `Got ${i.name}`, "aria-pressed": String(!!i.done),
      onclick: () => changeShop(shopToggle(i.id)) },
      el("span", { class: "box" }, i.done ? icon("check") : null),
      el("span", { class: "name" }, i.name, (i.note || (PC.on && (i.source || "").startsWith("rotation"))) ? el("small", {}, i.note || "Rotation") : null)),
    el("button", { class: "ghost icon-sm", "aria-label": `Remove ${i.name}`, onclick: () => changeShop(shopRemove(i.id), `Removed ${i.name}.`) }, icon("x")));

  out.push(section("To buy", left.length ? el("span", { class: "count" }, String(left.length)) : null));
  out.push(el("section", { class: "card list" }, ...(left.length ? left.map(row) : [empty("bag", got.length ? "Everything is in the basket." : "Nothing to buy. Add something above.")])));
  if (got.length) {
    out.push(section("In the basket", el("span", { class: "count" }, String(got.length))));
    out.push(el("section", { class: "card list" }, ...got.map(row),
      el("button", { class: "primary wide", onclick: () => changeShop(shopFinish, `Shop finished: ${got.length} bought.`) }, icon("check"), "Finish shop")));
  }
  return out;
}

// ---------------------------------------------------------------- render, with gentle motion when things change
const VIEWS = { today: viewToday, gym: viewGym, shop: viewShop, add: viewAdd };
const EASE = "cubic-bezier(.22,.8,.26,1)";

// Where every keyed element sits (relative to its section), so the next paint can glide from there.
function snapshot(main) {
  const map = new Map();
  for (const sec of main.querySelectorAll("[data-sec]")) {
    const top = sec.getBoundingClientRect().top;
    map.set(`sec:${sec.dataset.sec}`, { top });
    for (const k of sec.querySelectorAll("[data-key]")) {
      const r = k.getBoundingClientRect();
      map.set(k.dataset.key, { top: r.top - top, rect: r, text: k.textContent, node: k });
    }
  }
  return map;
}
function settle(main, before) {
  const seen = new Set();
  const slide = (node, dy) => { if (Math.abs(dy) > 1) node.animate([{ transform: `translateY(${dy}px)` }, { transform: "none" }], { duration: 380, easing: EASE }); };
  for (const sec of main.querySelectorAll("[data-sec]")) {
    const top = sec.getBoundingClientRect().top, old = before.get(`sec:${sec.dataset.sec}`);
    if (old) slide(sec, old.top - top);
    for (const k of sec.querySelectorAll("[data-key]")) {
      const was = before.get(k.dataset.key);
      seen.add(k.dataset.key);
      if (!was) k.animate([{ opacity: 0, transform: "scale(.97)" }, { opacity: 1, transform: "none" }], { duration: 320, easing: EASE });
      else if (Math.abs(was.top - (k.getBoundingClientRect().top - top)) > 1) slide(k, was.top - (k.getBoundingClientRect().top - top));
      else if (was.text !== k.textContent) k.animate([{ opacity: .3 }, { opacity: 1 }], { duration: 320, easing: "ease-out" });
    }
  }
  for (const [key, was] of before) {              // what left fades out where it was
    if (!was.node || seen.has(key) || !was.node.hasAttribute("data-exit")) continue;
    const g = was.node;
    g.classList.add("ghost-out");
    g.style.cssText = `left:${was.rect.left}px;top:${was.rect.top}px;width:${was.rect.width}px`;
    document.body.append(g);
    g.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "scale(.96)" }], { duration: 220, easing: "ease-in" })
      .finished.then(() => g.remove(), () => g.remove());
  }
}

// A view is a header, then sections: a heading with its cards. Each section becomes one block, so on a wide
// window the blocks flow into columns (style.css) and a heading never ends up apart from its cards.
function blocks(kids) {
  const out = [kids[0]];
  let cur = null;
  for (const k of kids.slice(1)) {
    const card = k.matches(".card");
    if (!cur || k.matches("h2.sec") || (card && cur.querySelector(":scope > .card"))) out.push(cur = el("div", { class: "blk" }));
    cur.append(k);
  }
  return out;
}

let shownTab = null;
const tabScroll = {};
function render() {
  if (shownTab && shownTab !== S.tab) tabScroll[shownTab] = window.scrollY;
  if (!PC.on) try { localStorage.setItem("chores.tab", JSON.stringify({ tab: S.tab, at: Date.now() })); } catch { /* ignore */ }
  const main = $("main");
  const swap = shownTab !== S.tab;
  const before = swap || calm.matches || !main.animate ? null : snapshot(main);
  const kids = blocks(PC.pages[S.tab] ? PC.nodes(S.tab) : [...VIEWS[S.tab](), ...(PC.on ? PC.extra(S.tab) : [])]);
  kids.forEach((k, i) => { k.dataset.sec = i; });
  main.replaceChildren(kids[0], el("div", { class: "cols" }, ...kids.slice(1)));
  if (swap) {                      // the view fades in only when the tab changes, not after every tap
    main.classList.remove("enter"); void main.offsetWidth; main.classList.add("enter");
    if (shownTab) window.scrollTo(0, tabScroll[S.tab] || 0);   // each tab keeps its place, as in iOS
    shownTab = S.tab;
  } else if (before) settle(main, before);
  const tabs = [...document.querySelectorAll("nav button[data-tab]")];
  tabs.forEach((b) => {
    b.classList.toggle("on", b.dataset.tab === S.tab);
    if (b.dataset.tab === S.tab) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
  });
  $("nav").style.setProperty("--i", Math.max(0, tabs.findIndex((b) => b.dataset.tab === S.tab)));
  if (PC.on) PC.changed();
  if (Phone.active) Phone.redraw();        // an open gym session follows what was just saved
}

function signInScreen(error) {
  $("nav").hidden = true;
  $("main").replaceChildren(el("section", { class: "signin" },
    el("img", { src: "icon-192.png", alt: "", width: 88, height: 88 }),
    el("h1", {}, "Rhythm"),
    el("p", {}, "Sign in with the Microsoft account whose OneDrive has your Chores data folder."),
    error ? el("p", { class: "late" }, error) : null,
    CONFIG.clientId ? el("button", { class: "primary big", onclick: () => Auth.login() }, "Sign in with Microsoft")
      : el("p", { class: "late" }, "Not set up yet: add the app's client ID to config.js.")));
}

// ---------------------------------------------------------------- start
async function start() {
  document.addEventListener("touchstart", () => {}, { passive: true });   // lets iOS show pressed buttons the moment you touch
  for (const b of document.querySelectorAll("nav button[data-tab]")) b.addEventListener("click", () => {
    if (S.tab === b.dataset.tab) {          // as in iOS: tapping the open tab goes back to its top
      window.scrollTo({ top: 0, behavior: calm.matches ? "auto" : "smooth" });
      document.dispatchEvent(new CustomEvent("tab-again", { detail: S.tab }));
      return;
    }
    S.tab = b.dataset.tab; render();
  });
  if (!DEMO && !LOCAL) {
    try { await Auth.handleRedirect(); } catch (e) { return signInScreen(e.message); }
    if (!Auth.signedIn()) return signInScreen();
  }
  $("nav").hidden = false;
  restoreGQ();                // gym changes this phone hasn't sent yet (flushed once the first load is done)
  try {                       // reopened within the hour: back on the tab you left, as an iPhone app does
    const last = JSON.parse(localStorage.getItem("chores.tab"));
    // phone (Lucas, 2026-12-09): always opens on Today; an open gym session takes you back to it (resumeSession)
    if (!LOCAL && last && VIEWS[last.tab] && Date.now() - last.at < 3.6e6 && false) S.tab = last.tab;
  } catch { /* ignore */ }
  // open on the last copy at once (and straight back into an open session), then update it behind (Lucas, 2026-12-09)
  if (!LOCAL && !DEMO && loadCached()) { resumeSession(); await refresh(); }
  else { await firstLoad(); resumeSession(); }
  if (GQ.length) flushGym();
  if (LOCAL) {          // on the PC: the full app (web/pc.js); the phone keeps its four tabs
    try { await PC.boot(); } catch (e) { console.error(e); toast("Couldn't load the full PC pages: " + (e.message || e)); }
  }
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && GQ.length) flushGym();
    if (!document.hidden && (!S.loaded || Date.now() - S.loaded > 30000)) refresh();
  });
}

// First load shows a placeholder, and a retry card if OneDrive can't be reached.
async function firstLoad() {
  const skel = (cls) => el("div", { class: `card skel ${cls || ""}`, "aria-hidden": "true" }, el("i"), el("i"), el("i"));
  $("main").replaceChildren(skel("head"), skel(), skel(), el("p", { class: "loading", role: "status" }, "Loading your chores…"));
  try { await load(); } catch (e) {
    console.error(e);
    $("main").replaceChildren(el("section", { class: "card center" },
      bubble("alert"),
      el("h2", {}, LOCAL ? "Couldn't reach Rhythm on this PC" : "Couldn't reach OneDrive"), el("p", {}, e.message || String(e)),
      el("button", { class: "primary", onclick: firstLoad }, "Try again")));
  }
}

function resumeSession() {
  // a session left open (app closed by mistake): go straight back to it, on the exercise you were logging
  if (!S.loaded && !S.cached) return;                  // gym data didn't load: keep every draft
  const live = L.openWorkout(S.gym);
  Draft.tidy(live ? [live] : []);
  if (!live || PC.on) return;
  S.tab = "gym"; render();
  const o = Draft.get("open"), w = S.gym.workouts[live];
  let i = o && o.day === live && o.name ? w.exercises.findIndex((e) => e.name.toLowerCase() === String(o.name).toLowerCase()) : -1;
  if (i >= 0 && w.exercises[i].done) i = -1;           // a finished exercise: back to the list, never into its set rows

  if (Phone.active) { if (o && o.day === live) Phone.session(live, i); }     // back in the full-screen session you left
  else if (i >= 0) exerciseMenu(live, i);
  else toast("Your session is still open. Finish it when you're done.");
}

// ---------------------------------------------------------------- demo data (localhost?demo only)
function demoStore() {
  const t0 = L.localToday();
  const files = {
    "tasks.json": { version: 1, tasks: [
      { id: "a1", name: "Clean fridge", rule: { type: "after", n: 4, unit: "weeks" }, next_due: L.addDays(t0, -2), minutes: 30, active: true, history: [] },
      { id: "a2", name: "Vacuum", rule: { type: "weekdays", days: [5] }, next_due: t0, minutes: 25, active: true, history: [] },
      { id: "a3", name: "Call dentist", rule: { type: "once" }, next_due: t0, active: true, history: [] },
      { id: "a4", name: "Water plants", rule: { type: "every", n: 4, unit: "days", anchor: t0 }, next_due: L.addDays(t0, 2), minutes: 10, active: true, history: [] },
      { id: "r1", name: "Stretch", rotate: true, rule: { type: "every", n: 1, unit: "days", anchor: t0 }, next_due: t0, minutes: 5, active: true, history: [],
        steps: ["Neck side stretch: 30 s a side", "Levator stretch: 30 s a side, hold the seat with your left hand", "Desk band raises: 15"] },
    ] },
    "gym.json": { ...GYM_DEFAULTS, goal: 4, time: "18:00", minutes: 55, picked: [t0],
      done: [-1, -3, -5, -7, -8, -10, -12, -14].map((i) => L.addDays(t0, i)),
      sessions: { [L.addDays(t0, -14)]: ["legs", "traps", "core"], [L.addDays(t0, -12)]: ["back", "biceps"], [L.addDays(t0, -10)]: ["shoulders", "forearms"],
        [L.addDays(t0, -8)]: ["chest", "triceps"], [L.addDays(t0, -7)]: ["legs", "traps", "core"], [L.addDays(t0, -5)]: ["back", "biceps"],
        [L.addDays(t0, -3)]: ["shoulders", "forearms"], [L.addDays(t0, -1)]: ["chest", "triceps"] },
      workouts: {
        [L.addDays(t0, -8)]: { exercises: [{ name: "Bench Press", kg: 70, done: true, reps: 6, sets: [{ kg: 70, reps: 6 }, { kg: 70, reps: 6 }, { kg: 70, reps: 5 }] }], cardio: [] },
        [L.addDays(t0, -7)]: { exercises: [
          { name: "Back Squat", kg: 77.5, done: true, reps: 6, sets: [{ kg: 77.5, reps: 6 }, { kg: 77.5, reps: 5 }, { kg: 77.5, reps: 5 }], note: "Bar holder 14" },
          { name: "Romanian Deadlift", kg: 67.5, done: true, reps: 12, sets: [{ kg: 67.5, reps: 12 }, { kg: 67.5, reps: 11 }] },
          { name: "DB Bulgarian Split Squat", kg: 14, done: true, reps: 10, sets: [{ kg: 14, reps: 10 }, { kg: 14, reps: 9 }] },
          { name: "Calf Raise (Standing)", kg: 57.5, done: true, reps: 18, sets: [{ kg: 57.5, reps: 18 }, { kg: 57.5, reps: 15 }] }], cardio: [] },
        [L.addDays(t0, -5)]: { exercises: [
          { name: "Wide-Grip Cable Lat Pulldown", kg: 60, done: true, reps: 12, sets: [{ kg: 60, reps: 12 }, { kg: 60, reps: 10 }], note: "Seat 4" },
          { name: "Cable Row", kg: 52.5, done: true, reps: 11, sets: [{ kg: 52.5, reps: 11 }, { kg: 52.5, reps: 10 }] }],
          cardio: [{ machine: "Cardio", kcal: 100, when: "end" }] },
        [L.addDays(t0, -1)]: { exercises: [
          { name: "Bench Press", kg: 72.5, done: true, reps: 5, sets: [{ kg: 72.5, reps: 5 }, { kg: 72.5, reps: 5 }, { kg: 72.5, reps: 4 }] },
          { name: "Incline Bench Press", kg: 26, done: true, reps: 10, sets: [{ kg: 26, reps: 10 }, { kg: 26, reps: 9 }] },
          { name: "Cable Lateral Raise", kg: 7.5, done: true, reps: 18, sets: [{ kg: 7.5, reps: 18 }, { kg: 7.5, reps: 14 }] }], cardio: [] } },
      weights: { [L.addDays(t0, -42)]: 91.2, [L.addDays(t0, -28)]: 90.4, [L.addDays(t0, -12)]: 89.6 } },
    "coach_plan.json": (() => {
      const big = { effort: "Stop 1-2 reps short of failure; push every rep up fast", rest: "Rest 2-3 min" };
      const iso = (lo, hi) => ({ effort: `Last set to failure (${lo}-${hi} reps, clean form)`, rest: "Rest about 90 s" });
      const items = [
        { name: "Back Squat", kind: "heavy", day: "heavy", target: 80, range: [4, 6], aim: "Heavy day: aim for about 80 kg, 4-6 reps",
          last: "Last time 77.5 kg × 6, top of your 4-6 range", warmup: "Warm-up: about 40 kg × 5, then 60 kg × 3", ...big },
        { name: "Romanian Deadlift", kind: "up", target: 70, range: [8, 12], aim: "Aim for about 70 kg", last: "Last time 67.5 kg × 12, top of your 8-12 range", ...big },
        { name: "DB Bulgarian Split Squat", kind: "up", target: 16, range: [8, 12], aim: "Aim for about 16 kg", last: "Last time 14 kg × 10", ...big },
        { name: "Calf Raise (Standing)", kind: "up", target: 60, range: [12, 20], aim: "Aim for about 60 kg", last: "Last time 57.5 kg × 18", ...iso(12, 20) },
        { name: "Wide-Grip Cable Lat Pulldown", kind: "up", target: 62.5, range: [8, 12], aim: "Aim for about 62.5 kg", last: "Last time 60 kg × 12, top of your 8-12 range", ...big },
        { name: "Cable Row", kind: "up", target: 55, range: [8, 12], aim: "Aim for about 55 kg", last: "Last time 52.5 kg × 11", ...big }];
      return { version: 1, for: t0, split: "Legs, traps & core", groups: ["legs", "traps", "core"], items: items.slice(0, 4),
        finisher: "Finisher: Stairmaster level 6 to 100 kcal (short on time: level 7 to 50 kcal)",
        primer: "", cardio: { warmup_kcal: 50, finisher: { kcal: 75, level: 6, bursts: true } }, easy: null, cut: null, note: [],
        steps: { avg: 4500, target: 5500, goal: 8000, today: 3200 },
        stats: { lifts: [{ label: "Squat", e1rm: 92, change: 6, ratio: 1.03, target: 1.25, pct: 0.82, need: 20, trend: [84, 85, 86, 88, 88, 89, 91, 92] },
          { label: "Bench press", e1rm: 83, change: 2.5, ratio: 0.93, target: 1, pct: 0.93, need: 6.5, trend: [80, 80, 81, 81, 82, 82, 83, 83] }],
          weeks: [{ week: "w1", n: 3 }, { week: "w2", n: 4 }, { week: "w3", n: 4 }, { week: "w4", n: 2 }, { week: "w5", n: 4 }, { week: "w6", n: 3 }, { week: "w7", n: 4 }, { week: "w8", n: 1 }],
          goal: 4, on_goal: 4, bests30: 3, streak: 3, year: 142,
          best_list: [{ name: "Bench Press", kg: 72.5, reps: 6, date: L.addDays(t0, -1) }, { name: "Back Squat", kg: 80, reps: 6, date: L.addDays(t0, -8) }] },
        pace: { verdict: "on", rate: 0.4, latest: 89.4, goal: 85, projected_label: "late March", title: "On pace" },
        lifts: [{ name: "Machine Chest Press", group: "Chest & triceps", verdict: "Improving", pct: 0.82, provisional: true, bar_text: "82% of target · 15 kg to go", bar_sub: "target 85 kg = 1.0 × your 85 kg",
            history: [[L.addDays(t0, -40), 74], [L.addDays(t0, -30), 76], [L.addDays(t0, -20), 79], [L.addDays(t0, -12), 80], [L.addDays(t0, -6), 83], [L.addDays(t0, -1), 85]], block_start: L.addDays(t0, -3),
            recent: [{ date: L.addDays(t0, -1), sets: [{ kg: 70, reps: 8 }, { kg: 70, reps: 7 }, { kg: 70, reps: 6 }] }, { date: L.addDays(t0, -6), sets: [{ kg: 67.5, reps: 8 }, { kg: 67.5, reps: 8 }] }],
            best_text: "70 kg × 8 on Wed", since_text: "Since 7 Dec: ↑ 5 kg", milestone_text: "95 kg estimated best", plan_line: "Heavy day: 6-8 reps · rest 3 min", rule: null, sessions: 6 },
          { name: "Incline Bench", group: "Chest & triceps", verdict: "Holding", pct: 0.66, bar_text: "66% of target · 26 kg to go", bar_sub: "target 76.5 kg = 0.9 × your 85 kg", history: [[L.addDays(t0, -9), 50], [L.addDays(t0, -2), 50.5]], rule: "Stop 2-3 short, safety arms on", sessions: 4 },
          { name: "Pushdown", group: "Chest & triceps", verdict: "Improving", pct: null, bar_text: "↑ 4 kg since 7 Dec", history: [[L.addDays(t0, -20), 30], [L.addDays(t0, -9), 32], [L.addDays(t0, -2), 34]], sessions: 3 },
          { name: "Assisted Pull-Up", group: "Back & biceps", verdict: "Improving", pct: 0.2, bar_text: "20 kg help left · target bodyweight", history: [[L.addDays(t0, -9), 60], [L.addDays(t0, -2), 65]], sessions: 3 },
          { name: "Leg Press", group: "Legs & core", verdict: "Building", pct: null, bar_text: "Building a trend", history: [], sessions: 1 }],
        board: { strength: { headline: { verdict: "Stronger for your size", sub: "Lifts up 4% · weight down 1.2 kg since 7 Dec" },
          rows: [{ name: "Chest & triceps", verdict: "Improving", pct: 6, points: [80, 81, 83, 84, 85], main: { lift: "Machine Chest Press", kg: 85, change_kg: 5 },
              lifts: [{ lift: "Machine Chest Press", kg: 85, change_kg: 5, pct: 6, bar: { pct: 0.5, label: "10 kg to 95" } }, { lift: "Incline Bench", kg: 62.5, change_kg: 2.5, pct: 4 }] },
            { name: "Legs & core", verdict: "Building", pct: null, main: null, lifts: [] },
            { name: "Back & biceps", verdict: "Improving", pct: 9, points: [25, 25, 22.5, 20], main: { lift: "Assisted Pull-Up", kg: 20, change_kg: -5 },
              lifts: [{ lift: "Assisted Pull-Up", kg: 20, change_kg: -5, pct: 9, bar: { pct: 0.2, label: "20 kg to bodyweight" } }, { lift: "Cable Row", kg: 70, change_kg: 0, pct: 0 }] },
            { name: "Shoulders & forearms", verdict: "Holding", pct: 1, points: [46, 47, 46, 46.5], main: { lift: "Military Press", kg: 46.5, change_kg: 0.5 }, lifts: [] }] },
          phase_line: "Getting to 85 · 89.4 kg", milestone: { lift: "Leg press", text: "Leg press: 10 kg from your next milestone", reached: false },
          coach: { title: "Heavy day on leg press", text: "Six reps at the new weight; stop with two in the tank." } },
        targets: Object.fromEntries(items.map((x, i) => [x.name.toLowerCase(), { ...x, rep_goal: x.range ? x.range[0] + (i % 2) : null, trend: i % 3 === 0 ? "weight" : i % 3 === 1 ? "reps" : null }])) };
    })(),
    "phone.json": { generated: new Date().toISOString(), busy: { [L.addDays(t0, 3)]: ["hard", "18:00 Dinner"] },
      weather: { temp: 4, text: "Cloudy", icon: "w_cloud", place: "Malmö" },
      days: Object.fromEntries([-1, 0, 1, 2, 3, 4, 5, 6].map((i) => [L.addDays(t0, i), {
        partner: i === 0 ? [["08:00", "23:30", true]] : i % 2 ? [["11:30", "16:00", false]] : [],
        partner_known: i < 5, events: i === 0 ? ["21:00 Call grandma"] : i === 3 ? ["18:00 Dinner"] : [], dinner: i === 0 ? "Pasta pesto" : undefined,
        weather: { icon: ["w_rain", "w_cloud", "w_partly", "w_sun"][(i + 4) % 4], max: 8 - i, min: 3 - i } }])) },
    "food.json": { entries: [
      { id: "f1", title: "Chicken tacos", rating: 5, serves: 4, prep: 10, cook: 20, date: t0, ingredients: [{ items: ["500 g kycklingfilé", "8 tortillas", "2 lime"] }], steps: ["Fry the chicken.", "Warm the tortillas."] },
      { id: "f2", title: "Pasta pesto", rating: 4, serves: 2, prep: 5, cook: 15, date: L.addDays(t0, -3), ingredients: [{ items: ["200 g pasta", "1 dl pesto"] }], steps: ["Boil the pasta.", "Stir in the pesto."] },
      { id: "f3", title: "Kycklinggryta", rating: 4, serves: 4, prep: 15, cook: 30, date: L.addDays(t0, -9), ingredients: [], steps: [] },
      { id: "f4", title: "Overnight oats", rating: 0, serves: 1, prep: 5, cook: 0, date: L.addDays(t0, -20), ingredients: [], steps: [] }] },
    "inbox.txt": "",
    "shopping.json": { rotation: [], freq: { "mjölk": { name: "Mjölk", n: 5 }, "kattsand": { name: "Kattsand", n: 3 } }, items: [
      { id: "s1", name: "Mjölk", note: "", done: false, source: null, added: t0 },
      { id: "s2", name: "Kycklingfilé", note: "500 g", done: false, source: null, added: t0 },
      { id: "s3", name: "Tortillabröd", note: "", done: true, source: null, added: t0 },
      { id: "s4", name: "Kattmat", note: "", done: false, source: null, added: t0 }] },
  };
  const copy = (x) => JSON.parse(JSON.stringify(x));
  return {
    async readJSON(name, fallback) { return { data: copy(files[name] ?? fallback), etag: "1" }; },
    async update(name, fallback, fn) { const d = copy(files[name] ?? fallback); const result = fn(d); files[name] = d; return { data: copy(d), result }; },
    async appendLine(name, line) { files[name] += line + "\n"; },
  };
}

// start once every script has run (phone.js and recipes.js add their views after this file)
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
// On the phone: keep the app's own files on it (sw.js), so it opens without waiting for the network.
if (!ON_PC && "serviceWorker" in navigator) {
  addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch((e) => console.error(e)));
}
