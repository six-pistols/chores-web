// The live gym session, shared by every app that runs sessions: the full-screen session and its exercise list,
// warm-up / finisher pages, the set Pad, rest timer ring and the lock-screen rest alert (RestPush / syncRestPing),
// swap, end and early-finish sheets, and the summary. Cut out of phone.js (a pure move); Phone and the gym-only
// app call it as Session.*.
//
// HOST CONTRACT. Load after app.js (and gym-ui.js), before the shell script. The session is on when !LOCAL.
// Globals it needs, all read at run time (not at load time, except LOCAL and ICONS, used once when it loads):
//   state and drawing:  S (S.gym, S.coach, S.busy), el, icon, ICONS, render, toast, busy, calm, today, dayName, cap1
//   logic:              L (= Logic: logic.js, exercises.js), CONFIG (config.js: CONFIG.push = {url, key} for the rest alert), LOCAL
//   from gym-ui.js:     changeGym, sheet, confirmSheet, Draft, coachFor, checkOf, tiredOn, unwellOn, tiredNote, repRange,
//                       pickExercise, kgOk, SHEET_EASE
//   from the host:      cardioSheet, sessionLabel, gymLabels
//   from lift-page.js:  openLift, liftLink (optional: window.liftLink is checked before use)
// localStorage keys it uses: <prefix>restAlert, <prefix>restVia, <prefix>stairKeep.* (prefix = LS_PFX from gym-ui.js, "chores." unless CONFIG.prefix; and the Draft keys).
// Exported (what Phone, or another shell, calls): session(day, index) to open a session, drawSession() to redraw
// it, live (the open session's day or null), and the helpers it closes over that the shell shares: lk, kgNum, dash,
// shortEx, scaleOf, kgWords, restOf, target, coachName, buzz, setsLine, aimLine, board, coachInCard, finPlan,
// restAlertOn, restVia, restAlertSet, pingTest, RestPush.
"use strict";

const Session = (() => {
  const active = !LOCAL;
  if (!active) return { active };
  const GYM_ED = typeof CONFIG !== "undefined" && CONFIG.edition === "gym";     // the friend's app (gym/config.js); the owner's CONFIG has no edition
  // icons the session screens draw (the host's ICONS comes from app.js; these add to it)
  Object.assign(ICONS, {
    coach: '<path d="M4 5h16v11H9.5L5.5 19.5V16H4z"/>',
    play: '<path d="M7 5v14l11-7z"/>',
    swap: '<path d="M4 8h14M14.5 4.5L18 8l-3.5 3.5M20 16H6M9.5 12.5L6 16l3.5 3.5"/>',
    flame: '<path d="M12 21a6 6 0 0 0 6-6c0-3.5-2.5-5-3.5-8.5-.5 2-2 3-2.5 3C11 7.5 10.5 5 11 3 7.5 5.5 6 9.5 6 15a6 6 0 0 0 6 6z"/>',
    bell: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15zM10 20.5a2 2 0 0 0 4 0"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    minus: '<path d="M5 12h14"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
    chev: '<path d="M9.5 6l6 6-6 6"/>',
    back: '<path d="M14.5 6l-6 6 6 6"/>',
    pencil: '<path d="M4 20h4L19 9l-4-4L4 16zM13 7l4 4"/>',
  });

  // The owner (13 Dec): every lift name opens that lift's own page (web/lift-page.js); chev = the small "›" on rows
  const lk = (node, name, chev = true) => { if (node && name && window.liftLink) { liftLink(node, name); if (chev) node.classList.add("lp-chev"); } return node; };
  const kgNum = (kg) => String(+kg);
  const dash = (r) => `${r[0]}–${r[1]}`;
  // Short names always keep the equipment (cable, low-/high-cable, machine, dumbbell, barbell, Smith, EZ/Z-bar, assisted,
  // band): the owner 2026-12-13, "the lateral raise doesn't say it's cable". Only drop words that carry no equipment.
  const SHORT = [[/wide-grip.*cable.*pulldown/i, "Wide-grip cable pulldown"], [/straight-arm/i, "Straight-arm pulldown"],
    [/db bulgarian/i, "Dumbbell split squat"], [/bulgarian/i, "Split squat"], [/single-leg leg press/i, "Single-leg press"],
    [/calf raise \((smith|standing)\)|standing calf raise/i, "Standing Smith calf raise"], [/seated calf raise|calf raise \(seated\)/i, "Seated calf raise"],
    [/leg press calf raise/i, "Leg press calf raise"], [/single-leg db calf raise/i, "Single-leg dumbbell calf raise"], [/calf raise/i, "Calf raise"], [/cable lateral raise/i, "Cable lateral raise"], [/low-to-high cable fly/i, "Cable fly"],
    [/tricep cable pushdown/i, "Cable pushdown"], [/overhead tricep cable/i, "Overhead cable extension"], [/overhead tricep/i, "Overhead extension"],
    [/barbell forearm curl/i, "Barbell forearm curl"], [/forearm cable raise/i, "Forearm cable raise"], [/forearm cable curl/i, "Forearm cable curl"],
    [/incline db curl/i, "Incline dumbbell curl"], [/high-cable wrist curl/i, "High-cable wrist curl"], [/low-cable reverse wrist curl/i, "Low-cable reverse wrist curl"],
    [/45° back extension/i, "Back extension"], [/ez-bar reverse wrist curl/i, "Z-bar reverse wrist curl"], [/ez-bar reverse curl/i, "Z-bar reverse curl"],
    [/archer cable/i, "Archer cable pull"]];
  // "Back Squat" -> "Back squat": the short name used on tiles and in the coach's lines. Coach spec 2026-12-10: the
  // assisted scale shows its current name ("Dip" once bodyweight dips are done) and the pull-up keeps its grip.
  function shortEx(name) {
    const t = S.coach && S.coach.targets ? S.coach.targets[String(name).toLowerCase()] : null;
    const shown = t && t.display ? t.display : String(name);
    const grip = L.gripOf ? L.gripOf(shown) : null;
    for (const [re, s] of SHORT) if (re.test(shown)) return s;
    const n = (/\(assisted\)/i.test(shown) ? "Assisted " : "") + shown.replace(/\s*\(.*?\)\s*/g, " ").trim().replace(/\bDB\b/g, "Dumbbell");
    const out = n.split(/\s+/).map((w, i) => (/^[A-Z]{2,}$/.test(w) ? w : /^ez-bar$/i.test(w) ? "EZ-bar"
      : i === 0 ? w.charAt(0) + w.slice(1).toLowerCase() : w.toLowerCase())).join(" ");
    return grip ? `${out}, ${grip}${grip === "chin-up" ? "" : " grip"}` : out;
  }
  // the assisted scale (coach spec 2026-12-10): kg on an assisted exercise is the machine's help unless logged as added
  const scaleOf = (name, kg, added) => (!L.isScale || !L.isScale(name) ? null : kg == null || !(+kg > 0) ? "bodyweight" : added ? "added" : "assist");
  const kgWords = (scale, kg) => (scale === "bodyweight" ? "BW" : scale === "assist" ? `${kgNum(kg)} kg help` : scale === "added" ? `+${kgNum(kg)} kg` : `${kgNum(kg)} kg`);
  const restOf = (co, name) => (co && co.rest_s) || (L.defaultRest ? L.defaultRest(name) : 120);
  const target = (name) => (S.coach && S.coach.targets[String(name).toLowerCase()]) || null;
  const coachName = () => (S.coach && S.coach.coach_name) || "Coach C";     // The owner, 2026-12-10
  const buzz = (ms) => { try { if (navigator.vibrate) navigator.vibrate(ms); } catch { /* no haptics */ } };
  function setsLine(e) {
    const sc = scaleOf(e.name, e.kg, e.added);
    if (sc) return (e.sets || [{ kg: e.kg, reps: e.reps }]).map((x) => kgWords(scaleOf(e.name, x.kg, e.added), x.kg) + (x.reps != null ? ` × ${x.reps}` : "")).join(", ");
    if (!e.sets) return L.weightText(e.kg) + (e.reps ? ` × ${e.reps}` : "");
    const k0 = e.sets[0].kg;
    if (!e.sets.every((x) => x.kg === k0) || e.sets.some((x) => x.reps == null || x.l != null || x.r != null)) return L.setsText(e.sets);
    return `${k0 != null ? `${kgNum(k0)} kg` : "BW"} × ${e.sets.map((x) => x.reps).join(", ")}`;
  }
  // the target as one line (coach, 2026-12-09): "{kg} kg × {rep_goal}" with the range small; a mint ↑ marks what goes up
  function aimLine(co, fallback, name, day) {
    const rr = co && Array.isArray(co.range) ? co.range : name ? repRange(name) : null;
    if (!co || (co.target == null && co.rep_goal == null)) return fallback || (rr ? `${dash(rr)} reps` : "");
    const up = () => el("i", { class: "ph-up", "aria-label": "up from last time" }, "↑ ");
    // the number that went up is mint + bold as a whole, arrow included (the owner picked option A, 16 Dec)
    const hi = (on, txt) => on ? el("b", { class: "ph-upval" }, up(), txt) : txt;
    // BW only for bodyweight moves (coach, 2026-12-09); no target yet: last time's weight, else "find a weight"
    const lw = co.target == null && co.kind !== "bodyweight" && name ? L.lastWeight(S.gym, name, day || today()) : null;
    if (co.target == null && co.kind !== "bodyweight" && !(lw && lw.kg != null)) return `${rr ? dash(rr) : "8–12"} reps · find a weight you can lift ${rr ? rr[1] : 12} times`;
    const kgPart = co.scale && (co.target != null || co.scale === "bodyweight") ? [hi(co.trend === "weight", kgWords(co.scale, co.target))]
      : co.target != null ? [hi(co.trend === "weight", `${kgNum(co.target)} kg`)] : co.kind === "bodyweight" ? ["BW"] : [`${kgNum(lw.kg)} kg`];
    const repPart = co.rep_goal != null ? [" × ", hi(co.trend === "reps", String(co.rep_goal))] : [];
    return el("span", { class: "ph-aimline" }, ...kgPart, ...repPart,
      Array.isArray(co.range) ? el("small", { class: "rng" }, ` ${co.range[0]}-${co.range[1]}`) : null);
  }
  // coach_plan.json "board" (built by chores_coach.plan_for_phone): {strength, phase_line, milestone, coach}; calm fallbacks
  const board = () => (S.coach && S.coach.board) || {};
  // the coach's card is written for one session (coach_plan.json "split"). With the PC off the plan can be an older day's:
  // then its line must not show on another split's card (16 Dec)
  const planFits = (name) => {
    const at = S.coach && S.coach.split, known = (n) => S.gym.splits.some((x) => x.name === n);
    return !(at && name && at !== name && known(at) && known(name));
  };
  function coachInCard(name, instead) {
    if (!planFits(name)) return instead ? coachCard({ text: instead }) : null;
    const b = board(), m = (S.coach && S.coach.message) || {};
    return coachCard(b.coach || (m.title ? { title: m.title, text: m.short || "" } : null));
  }
  function coachCard(co) {
    if (!co || !(co.title || co.text)) return null;
    return el("div", { class: "ph-cc" }, el("span", { class: "ph-cc-av", "aria-hidden": "true" }, "C"),
      el("div", { class: "grow" }, co.title && co.title !== coachName() ? el("b", {}, co.title) : null, co.text ? el("p", {}, co.text) : null,
        el("small", {}, coachName())));
  }

  // ---------------------------------------------------------------- the session, full screen
  let live = null;                     // {day, i, node, timer}
  const fmtClock = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); const m = Math.floor(s / 60); return `${m >= 60 ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}` : m}:${String(s % 60).padStart(2, "0")}`; };
  const startedAt = (day) => { let t = Draft.get(`session:${day}:started`); if (!t) { t = Date.now(); Draft.set(`session:${day}:started`, t); } return t; };
  // lock-screen rest alert (the owner, 2026-12-11 night): a real push notification, so the app never jumps to Shortcuts.
  // Saving a set tells the small rest server (push-worker/, on his Cloudflare account; address in config.js) when the
  // rest ends; the server then pushes "Rest over" to this phone: lock screen, sound, music keeps playing.
  // The first try (a Shortcut that adds a Reminder) stays as a fallback, off unless he picks it (chores.restVia).
  const REST_SC = "Rhythm rest";
  const restAlertOn = () => { try { return localStorage.getItem(`${LS_PFX}restAlert`) === "1"; } catch { return false; } };
  const restVia = () => { try { return localStorage.getItem(`${LS_PFX}restVia`) === "shortcut" ? "shortcut" : "push"; } catch { return "push"; } };
  const pingShortcut = (secs) => { if (secs > 0) location.href = `shortcuts://run-shortcut?name=${encodeURIComponent(REST_SC)}&input=text&text=${Math.round(secs)}`; };
  const RestPush = (() => {
    const cfg = typeof CONFIG !== "undefined" && CONFIG.push && CONFIG.push.url && CONFIG.push.key ? CONFIG.push : null;
    let sub = null, queue = Promise.resolve();
    const can = () => !!cfg && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
    const state = () => (!cfg ? "noserver" : !can() ? "unsupported" : Notification.permission === "granted" ? "ready" : Notification.permission === "denied" ? "denied" : "ask");
    const WHY = { noserver: "The rest server isn't set up yet.", unsupported: "Notifications only work when Rhythm is opened from its Home Screen icon.",
      denied: "Notifications are off for Rhythm. Turn them on in the iPhone's Settings › Notifications › Rhythm.", ask: "Notifications weren't allowed, so there is no ping.",
      failed: "Couldn't register this phone for notifications. Try again." };
    const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    const bytes = (t) => Uint8Array.from(atob(t.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
    async function subscription(make) {
      if (sub) return sub;
      const reg = await navigator.serviceWorker.ready;
      let s = await reg.pushManager.getSubscription();
      // made for an older server key: start over
      if (s && s.options && s.options.applicationServerKey && b64(s.options.applicationServerKey) !== cfg.key) { try { await s.unsubscribe(); } catch { /* gone already */ } s = null; }
      if (!s && make) s = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(cfg.key) });
      return (sub = s);
    }
    const post = (path, data) => fetch(cfg.url.replace(/\/+$/, "") + path, { method: "POST", body: JSON.stringify(data), keepalive: true }).then((r) => r.json());
    // one at a time and in order, so a cancel can never overtake the rest it cancels
    const inTurn = (fn) => { const p = queue.then(fn, fn); queue = p.catch(() => {}); return p; };
    return {
      state, why: (st) => WHY[st] || WHY.failed,
      label: () => ({ ready: "notifications ready", noserver: "server not set up", unsupported: "not opened from the Home Screen", denied: "notifications blocked", ask: "notifications not allowed yet" })[state()],
      // from a tap only (iOS asks for permission just then): allow notifications and register this phone
      async setup() {
        if (!can()) return state();
        if (Notification.permission !== "granted" && (await Notification.requestPermission()) !== "granted") return state();
        try { await subscription(true); } catch (e) { console.error(e); return "failed"; }
        return "ready";
      },
      schedule: (secs, title, body) => inTurn(async () => {
        if (state() !== "ready") return false;
        try {
          const msg = { in: Math.max(1, Math.round(secs)), title, body };
          if (typeof CONFIG !== "undefined" && CONFIG.edition === "gym") msg.app = location.origin + location.pathname;     // the friend's app: "Rest over" opens it, not the owner's
          let s = await subscription(true), r = await post("/rest", { sub: s.toJSON(), ...msg });
          if (r && r.last && (r.last.status === 404 || r.last.status === 410)) {    // the phone dropped that registration: make a new one
            try { await s.unsubscribe(); } catch { /* gone already */ }
            sub = null; s = await subscription(true); r = await post("/rest", { sub: s.toJSON(), ...msg });
          }
          return !!(r && r.ok);
        } catch (e) { console.error(e); return false; }
      }),
      cancel: () => inTurn(async () => { try { const s = state() === "ready" && (await subscription(false)); if (s) await post("/cancel", { endpoint: s.endpoint }); } catch { /* it just pings once */ } }),
      async last() { try { const s = state() === "ready" && (await subscription(false)); return s ? (await post("/last", { endpoint: s.endpoint })).last : null; } catch { return null; } },
      // back in the app: take a "Rest over" that is still on the lock screen away
      async tidy() { try { if (!can()) return; const reg = await navigator.serviceWorker.ready; for (const n of await reg.getNotifications({ tag: "rest" })) n.close(); } catch { /* not supported */ } },
    };
  })();
  document.addEventListener("visibilitychange", () => { if (!document.hidden) RestPush.tidy(); });
  // keep the server's one pending ping in step with the rest on screen: a new rest replaces it, no rest cancels it
  const SETUP_S = 60;              // Coach C, 14 Dec: warm-up ticked -> 1:00 to set up the first lift
  function syncRestPing(day) {
    if (restVia() !== "push") return;
    const rs = day && restAlertOn() ? Draft.get(`rest:${day}`) : null;
    const until = rs && rs.until > Date.now() + 1000 ? rs.until : 0;
    if (until === (Draft.get("restPing") || 0)) return;
    if (until) { Draft.set("restPing", until); RestPush.schedule((until - Date.now()) / 1000, rs.setup ? "Set-up time over" : "Rest over", rs.setup ? `Start ${shortEx(rs.name)}` : `${shortEx(rs.name)}${rs.set ? ` · set ${rs.set}` : ""}`); }
    else { Draft.clear("restPing"); RestPush.cancel(); }
  }
  // the Test tools buttons: exactly what a saved set does, with a fixed time
  async function pingTest(secs) {
    if (restVia() === "shortcut") { pingShortcut(secs); return; }
    const st = await RestPush.setup();
    if (st !== "ready") { toast(RestPush.why(st)); return; }
    toast((await RestPush.schedule(secs, "Rest over", `Test · ${secs < 60 ? `${secs} seconds` : `${Math.round(secs / 60)} min`}`))
      ? `Ping in ${secs} s. Lock the phone or swipe home to see it arrive.` : "Couldn't reach the rest server. Check the signal and try again.");
  }
  async function restAlertSet(on, redraw) {
    if (on && restVia() === "push") { const st = await RestPush.setup(); if (st !== "ready") { toast(RestPush.why(st)); return; } }
    try { localStorage.setItem(`${LS_PFX}restAlert`, on ? "1" : "0"); } catch { /* ignore */ }
    if (!on) syncRestPing(null);
    toast(`Rest alert ${on ? "on" : "off"}.`);
    if (redraw) redraw();
  }
  // on, but this phone hasn't allowed notifications yet (e.g. it was on in the Shortcut days)
  const restAlertText = () => (!restAlertOn() ? "Rest alert" : restVia() === "push" && RestPush.state() !== "ready" ? "Rest alert: set up" : "Rest alert on");
  const restAlertSheet = (redraw) => {
    const on = restAlertOn(), sc = restVia() === "shortcut", ready = sc || RestPush.state() === "ready";
    const via = (v) => { try { localStorage.setItem(`${LS_PFX}restVia`, v); } catch { /* ignore */ } if (v !== "push") RestPush.cancel(); Draft.clear("restPing"); close(); restAlertSheet(redraw); };
    const close = sheet("Rest alert", sc ? "Old way: each set opens the Shortcuts app, which adds a reminder for when the rest is over."
      : "When a rest is over, your phone pings on the lock screen. You stay in Rhythm and your music keeps playing.",
      !sc && !ready ? el("p", { class: "sub" }, RestPush.state() === "ask" ? "The iPhone asks once if Rhythm may send notifications. Tap Allow." : RestPush.why(RestPush.state())) : null,
      el("button", { class: "primary wide", onclick: () => { close(); restAlertSet(on && !ready ? true : !on, redraw); } }, on && !ready ? "Allow notifications" : on ? "Turn off" : "Turn on"),
      el("button", { class: "ghost wide", onclick: () => { close(); pingTest(10); } }, "Test it (10 seconds)"),
      el("button", { class: "ph-text", onclick: () => via(sc ? "push" : "shortcut") }, sc ? "Use notifications instead (recommended)" : "Use the old Shortcut way instead"));
  };

  // keep the screen on while a session is open (rest timers, logging between sets)
  let wake = null;
  async function holdAwake() {
    if (!live || wake || !("wakeLock" in navigator) || document.visibilityState !== "visible") return;
    try {
      const lock = await navigator.wakeLock.request("screen");
      lock.addEventListener("release", () => { if (wake === lock) wake = null; });
      if (!live) { lock.release().catch(() => {}); return; }
      wake = lock;
    } catch { /* not allowed, low battery, or unsupported: the screen just dims as usual */ }
  }
  function letGo() {
    const lock = wake;
    wake = null;
    try { if (lock) lock.release().catch(() => {}); } catch { /* already released */ }
  }
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") holdAwake(); });
  function closeSession() {
    if (!live) return;
    letGo();
    syncRestPing(null);
    clearInterval(live.timer);
    clearInterval(live.restTimer);
    clearInterval(live.setupTimer);
    Pad.close();
    live.node.remove();
    live = null;
    Draft.clear("open");
    if (!document.querySelector(".sheet-wrap:not(.closing)")) document.documentElement.classList.remove("locked");
  }

  function session(day, index) {
    const w0 = (S.gym.workouts || {})[day];
    if (!w0 || !S.gym.sessions[day]) return;
    if (live) closeSession();
    const first = w0.exercises.findIndex((e) => !e.done);
    const node = el("div", { class: "ph-session", role: "dialog", "aria-modal": "true", "aria-label": "Gym session" });
    // opens on the list of the session (the owner, 2026-12-09); an exercise only when asked for (resume)
    live = { day, i: index != null && index >= 0 && index < w0.exercises.length ? index : -1, node, timer: 0 };
    document.body.append(node);
    document.documentElement.classList.add("locked");
    if (!calm.matches && node.animate) node.animate([{ opacity: 0, transform: "translateY(16px)" }, { opacity: 1, transform: "none" }], { duration: 300, easing: SHEET_EASE });
    const t0 = startedAt(day);
    live.timer = setInterval(() => { const c = node.querySelector(".ph-clock"); if (c) c.textContent = fmtClock(Date.now() - t0); }, 1000);
    drawSession();
    holdAwake();
    if (live) syncRestPing(day);
  }

  // the session as a list: warm-up, the exercises in plan order, the finisher. Tap one to log it, then come back.
  function drawList(day, w, name, go) {
    Pad.close();
    const { node } = live, c = S.coach || {}, X = L.isExtra;     // extras (16 Dec) are not lifts: no count, no ring, no order
    // liftIdx: every lift (a planned lift moved under a host still counts); mainIdx: the ones listed as rows; the moved ones nest
    const liftIdx = w.exercises.map((e, j) => j).filter((j) => !X(w.exercises[j])), mainIdx = liftIdx.filter((j) => !isNest(w, w.exercises[j]));
    const reqIdx = liftIdx.filter((j) => !isNest(w, w.exercises[j]) || w.exercises[j].done), n = reqIdx.length;
    // The owner 14 Dec ("an unfinished lift should not be checked green"): e.done only means "has sets". A lift is finished
    // when all its planned sets are logged or he tapped Finish exercise (Draft fin:day:name); until then it shows a
    // partial ring and "1 of 3 sets", stays Up next and isn't counted as done.
    const setCount = (e) => (e.sets ? e.sets.length : e.done ? 1 : 0);
    const planOf = (e) => { const co = coachFor(e.name, day) || Draft.get(`swap:${day}:${e.name.toLowerCase()}`); return Math.max(1, unwellOn(day) ? Math.min(2, (co && co.sets) || 3) : (co && co.sets) || 3); };
    const finished = (e) => !!e.done && (!!Draft.get(`fin:${day}:${e.name.toLowerCase()}`) || setCount(e) >= planOf(e));
    Draft.set("open", { day, name: null });              // reopening the app lands back on this list
    const top = el("div", { class: "ph-s-top" },
      el("button", { class: "ph-text end", onclick: () => endSheet(day) }, "End session"),
      el("div", { class: "ph-s-mid" }, el("b", { class: "ph-clock" }, fmtClock(Date.now() - startedAt(day))), el("small", {}, name)),
      el("button", { class: `ph-text fin-s${n && reqIdx.every((j) => finished(w.exercises[j])) ? " ready" : ""}`, onclick: () => finish(day) }, "Finish"));
    const cardioOf = (when) => w.cardio.filter((x) => x.when === when);
    const row = (key, done, title, sub, onclick, extra, part) => el("button", { class: `ph-lrow${done ? " done" : part ? " part" : ""}`, "data-key": key, onclick },
      el("i", { class: "ph-tick", ...(part ? { style: `--part:${Math.round(part * 360)}deg`, "aria-label": "Started, not finished" } : {}) }, done ? icon("check") : null),
      // the Next pill sits on the title line, so it can never cover the subtitle (the owner, 2026-12-11)
      el("div", { class: "grow" }, el("b", {}, title, extra || null), sub ? el("small", {}, sub) : null), icon("chev"));
    // cardio (coach, 2026-12-09): one tap ticks the planned warm-up / finisher, a second tap takes it off; the chevron edits kcal
    const tickCardio = async (when, kcal, machine) => {
      const has = w.cardio.some((x) => x.when === when);
      const pick = stairPick(day, when, when === "end" ? finPlan(day) : null);
      const list = has ? w.cardio.filter((x) => x.when !== when) : [...w.cardio, { machine: machine || (L.stairMachine ? L.stairMachine(pick) : "Cardio"), kcal: kcal || (pick && pick.kcal) || kcal, when,
        ...(when === "end" && pick && pick.kcal ? { target: pick.kcal, ...(pick.swap ? { swap: true } : {}) } : {}) }];   // Coach C 18 Dec: finisher shift
      buzz(10);
      if (!(await changeGym((g) => L.gymActions.setCardio(g, day, list)))) return;
      // Coach C, 14 Dec: ticking the warm-up starts 1:00 to set up the first lift, on that lift's rest ring with the
      // normal rest-over ping; logging a set replaces it with the set's own rest. Taking the tick off stops it.
      if (when === "start") {
        const rs = Draft.get(`rest:${day}`);
        if (!has && warmFirst && restIdx.length) {
          const nm = w.exercises[restIdx[0]].name, now = Date.now();
          Draft.set(`rest:${day}`, { name: nm, from: now, until: now + SETUP_S * 1000, set: 1, setup: 1 });
          toast(`Set up for ${shortEx(nm)}: ${Math.floor(SETUP_S / 60)}:${String(SETUP_S % 60).padStart(2, "0")}`);
        } else if (has && rs && rs.setup) Draft.clear(`rest:${day}`);
        if (restVia() !== "shortcut") syncRestPing(day);
      }
      drawSession();
    };
    const crow = (key, done, title, sub, onTick, onEdit) => el("div", { class: `ph-lrow ph-crow${done ? " done" : ""}`, "data-key": key },
      el("button", { class: "ph-ctap", "aria-pressed": String(done), onclick: onTick },
        el("i", { class: "ph-tick" }, done ? icon("check") : null),
        el("div", { class: "grow" }, el("b", {}, title, key === "warm" && warmFirst ? el("span", { class: "ph-nextbadge" }, "Up next") : null), sub ? el("small", {}, sub) : null)),
      el("button", { class: "ph-cedit", "aria-label": `Edit ${key === "warm" ? "warm-up" : "finisher"} kcal`, onclick: onEdit }, icon("chev")));
    const warm = cardioOf("start"), warmKcal = (c.cardio && c.cardio.warmup_kcal) || 50;
    // warm-up comes first (the owner, 2026-12-13): until it's logged or a set is saved, Up next and the button point at it
    const warmFirst = warm.length === 0 && !liftIdx.some((j) => w.exercises[j].done || (w.exercises[j].sets && w.exercises[j].sets.length));
    const rows = [crow("warm", warm.length > 0, "Warm-up", warm.length ? warm.map((x) => `${x.kcal} kcal`).join(" · ") : `${warmKcal} kcal cardio, easy pace`,
      () => tickCardio("start", (stairPick(day, "start") || {}).kcal || warmKcal), () => stairPage(day, "start", drawSession))];
    clearInterval(live.setupTimer);
    const su = Draft.get(`rest:${day}`);
    if (su && su.setup && su.until > Date.now() && !liftIdx.some((j) => w.exercises[j].sets && w.exercises[j].sets.length)) {
      const t = el("span", {});
      const tickSu = () => {
        const left = Math.ceil((su.until - Date.now()) / 1000);
        if (left <= 0) { t.textContent = `Set-up time over: start ${shortEx(su.name)}`; clearInterval(live && live.setupTimer); return; }
        t.textContent = `Set up for ${shortEx(su.name)}: ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`;
      };
      tickSu();
      live.setupTimer = setInterval(tickSu, 1000);
      rows.push(el("div", { class: "ph-lnote", role: "timer", "aria-live": "off" }, icon("clock"), t));
    }
    if (c.primer && c.for === day) rows.push(el("div", { class: "ph-lnote" }, icon("flame"), el("span", {}, c.primer)));
    // spec §22: the main lift wasn't first (busy machine): one calm line, no nagging
    if (w.exercises.length > 1 && w.exercises.some((e, j) => j > 0 && e.pos === 1) && w.exercises[0].pos !== 1)
      rows.push(el("div", { class: "ph-lnote" }, icon("coach"), el("span", {}, "Different order today, so a lift may feel weaker. It won't count against you.")));
    // order (coach, 2026-12-09): done ones first, then the rest as L.recommendOrder suggests after the last one finished
    const doneIdx = mainIdx.filter((j) => finished(w.exercises[j]));
    const recNames = L.recommendOrder ? L.recommendOrder(mainIdx.map((j) => w.exercises[j].name), doneIdx.map((j) => w.exercises[j].name), Draft.get(`last:${day}`) || null) : [];
    const taken = new Set(doneIdx), restIdx = [];
    for (const nm of recNames) { const j = w.exercises.findIndex((e, k) => !taken.has(k) && e.name === nm); if (j >= 0) { taken.add(j); restIdx.push(j); } }
    mainIdx.forEach((j) => { if (!taken.has(j)) restIdx.push(j); });
    restIdx.sort((a, b) => (w.exercises[b].done ? 1 : 0) - (w.exercises[a].done ? 1 : 0));   // a started lift stays Up next
    [...doneIdx, ...restIdx].forEach((j, k) => {
      const e = w.exercises[j];
      const co = coachFor(e.name, day) || Draft.get(`swap:${day}:${e.name.toLowerCase()}`);
      const part = e.done && !finished(e);
      const aimSub = part ? `${setCount(e)} of ${planOf(e)} sets · ${setsLine(e)}` : e.done ? setsLine(e) : aimLine(co, co && Array.isArray(co.range) ? `${dash(co.range)} reps` : "", e.name, day);
      // rest per exercise (the owner, 2026-12-10: "so i can also see it in phone app")
      const sub = e.done ? aimSub : el("span", {}, aimSub, el("span", { class: "ph-rest-l" }, ` · Rest ${L.restText(restOf(co, e.name))}`));
      const isNext = !warmFirst && restIdx.length && j === restIdx[0];
      rows.push(row(`ex:${j}`, finished(e), shortEx(e.name), sub, () => go(j), isNext ? el("span", { class: "ph-nextbadge" }, "Up next") : null, part ? setCount(e) / planOf(e) : 0));
      // extras nest under their host in smaller text (the owner, 16 Dec): "+ DB Lateral Raise 5 kg × 15, 15"
      // (a lift moved here from the session shows even before it is started, and opens its own page)
      w.exercises.forEach((x, k) => { if (x.extra_of && (X(x) ? x.done : true) && x.extra_of.toLowerCase() === e.name.toLowerCase() && isNest(w, x)) rows.push(xLine(day, x, () => go(X(x) ? j : k))); });
    });
    // an extra whose host is gone, or one done on its own, still shows (no nesting)
    const hostNames = new Set(mainIdx.map((j) => w.exercises[j].name.toLowerCase()));
    w.exercises.forEach((x, k) => { if (X(x) && x.done && !(x.extra_of && hostNames.has(x.extra_of.toLowerCase()))) rows.push(xLine(day, x, () => go(k), true)); });
    const fin = cardioOf("end");
    const fp = finPlan(day);
    if ((fp && !unwellOn(day)) || fin.length) rows.push(crow("fin", fin.length > 0, "Finisher",
      fin.length ? fin.map((x) => (x.target && x.kcal < x.target ? `${x.kcal} of ${x.target} kcal` : `${x.kcal} kcal`)).join(" · ") : fp && fp.shift_line ? `${fp.shift_line} Stairmaster level ${fp.level}.` : fp ? `${fp.kcal} kcal on the Stairmaster at level ${fp.level}${fp.bursts ? ", with 30 s bursts at level 8–9 every 2 min" : ""}` : "",
      () => tickCardio("end", (stairPick(day, "end", fp) || {}).kcal || (fp ? fp.kcal : 100)), () => stairPage(day, "end", drawSession)));
    const nextJ = restIdx.length ? restIdx[0] : -1;
    // progress + time + today's coach note under the tools (the owner, 2026-12-13: "a lot of unused space there")
    const setsOf = (e) => (e.sets ? e.sets.length : e.done ? 1 : 0);
    const doneSets = liftIdx.reduce((a, j) => a + setsOf(w.exercises[j]), 0);
    const planSets = liftIdx.reduce((a, j) => { const e = w.exercises[j]; return a + (finished(e) ? setsOf(e) : Math.max(setsOf(e), planOf(e))); }, 0);
    const planMin = Number(S.gym.minutes) || 0, t0s = startedAt(day);
    const two = (v) => String(v).padStart(2, "0");
    const endAt = new Date(t0s + planMin * 60000), minLeft = Math.round((t0s + planMin * 60000 - Date.now()) / 60000);
    // time left = the coach's work-left estimate (Coach C rules, chores_sessions / L.sessionMinutes), not the usual length
    const est = sessLen(day, w, -1, true);
    const timeLine = est ? est : !planMin ? null : minLeft > 0
      ? `About ${minLeft} min left · done around ${two(endAt.getHours())}:${two(endAt.getMinutes())}`
      : `Past the planned ${planMin} min`;
    const prog = planSets ? el("section", { class: "card ph-lprog", "data-key": "prog" },
      el("div", { class: "ph-lprog-top" }, el("small", {}, "Session progress"), el("b", {}, `${doneSets} of ${planSets} sets done`)),
      el("div", { class: "ph-bar", role: "progressbar", "aria-valuemin": "0", "aria-valuemax": String(planSets), "aria-valuenow": String(doneSets), "aria-label": "Sets done this session" },
        el("i", { style: `width:${Math.min(100, (doneSets / planSets) * 100).toFixed(1)}%` })),
      timeLine ? el("p", { class: "ph-lprog-time" }, timeLine) : null,
      coachInCard(sessionLabel(S.gym.sessions[day] || []))) : null;
    node.replaceChildren(top, el("div", { class: "ph-s-body" },
      el("section", { class: "card ph-llist" }, ...rows),
      el("div", { class: "ph-ltools" },
        el("button", { class: "ph-tool ph-ladd", onclick: () => pickExercise(day, S.gym.sessions[day], (nm) => addEx(day, nm)) }, icon("plus"), "Add exercise"),
        el("button", { class: "ph-tool ph-ladd ph-xadd", onclick: () => addExtraFromList(day, w, go, finished) }, icon("plus"), "Add extra"),
        el("button", { class: `ph-tool ph-ladd ph-ralert${restAlertOn() ? " on" : ""}`, onclick: () => restAlertSheet(drawSession) }, icon("clock"), restAlertText())),
      prog),
      el("div", { class: "ph-s-foot" }, warmFirst
        ? el("button", { class: "primary wide ph-log", onclick: () => cardioSheet(day, "start") }, "Start warm-up")
        : nextJ >= 0
        ? el("button", { class: "primary wide ph-log", onclick: () => go(nextJ) }, `Start ${shortEx(w.exercises[nextJ].name)}`)
        : el("button", { class: "primary wide ph-log", onclick: () => finish(day) }, "Finish session")));
    if (live.scrollNext) { live.scrollNext = false; const b = node.querySelector(".ph-nextbadge"); if (b) b.closest(".ph-lrow").scrollIntoView({ block: "nearest", behavior: calm.matches ? "auto" : "smooth" }); }
  }

  // swipe left to delete a set row (the owner, 2026-12-09), iOS style: drag past ~90 px and let go; Undo comes in the toast
  // Stairmaster variations (Coach C 14 Dec): the pick for a slot. One-off by default (Draft stair:day:when); "Keep this
  // for next time" stores it on this phone (chores.stairKeep.when). Default: Steady (the coach's kcal for the finisher;
  // a 50 kcal day is the Short one). Legs today / tomorrow decide side-steps suggestion and no double steps.
  const legsOf = (day) => {
    const lab = gymLabels(3), tm = L.addDays(day, 1);
    return { today: (S.gym.sessions[day] || []).includes("legs") || /leg/i.test(lab[day] || ""), tomorrow: /leg/i.test(lab[tm] || "") };
  };
  function stairPick(day, when, fp) {
    if (!L.stairOptions) return null;
    const opts = L.stairOptions(when, legsOf(day));
    let kept = null;
    try { kept = localStorage.getItem(`${LS_PFX}stairKeep.${when}`); } catch { /* ignore */ }
    const key = Draft.get(`stair:${day}:${when}`) || kept;
    let o = opts.find((x) => x.key === key) || null;
    const byHand = !!o;
    if (!o) o = when === "end" && fp && (fp.base || fp.kcal) <= 50 ? opts.find((x) => x.key === "short") : opts[0];
    if (o && o.key === "steady" && when === "end" && fp && fp.kcal) o = { ...o, kcal: fp.kcal, test: o.test && fp.kcal >= 100, target: `Level ${fp.level || 6} until ${fp.kcal} kcal, about ${fp.kcal >= 100 ? "10-12" : fp.kcal >= 75 ? "7-8" : "5"} min` };
    // Coach C 18 Dec: a shifted target steps the picked option down too (same option, fewer kcal); never the monthly test
    if (o && when === "end" && fp && fp.shift) {
      const k = o.key === "steady" ? o.kcal : L.finStep(o.kcal, fp.shift);
      o = { ...o, kcal: k, target: o.key === "steady" ? o.target : String(o.target).replace(/\d+ kcal/, `${k} kcal`), test: false };
    }
    if (o && byHand) o = { ...o, swap: true };
    return o || null;
  }
  function stairPage(day, when, redraw) {
    const fp = when === "end" ? finPlan(day) : null, o = stairPick(day, when, fp);
    if (!o) { cardioSheet(day, when); return; }
    const w = (S.gym.workouts || {})[day] || { cardio: [] }, done = (w.cardio || []).filter((x) => x.when === when);
    const last = L.lastCardio(S.gym, when, day), label = when === "start" ? "Warm-up" : "Finisher";
    let close;
    const swap = () => {
      close();
      let keep = false;
      const opts = L.stairOptions(when, legsOf(day));
      let close2;
      const keepBtn = el("button", { class: "ph-text", "aria-pressed": "false", onclick: () => { keep = !keep; keepBtn.setAttribute("aria-pressed", String(keep)); keepBtn.textContent = keep ? "✓ Keep this for next time" : "Keep this for next time"; } }, "Keep this for next time");
      close2 = sheet(`Swap ${label.toLowerCase()}`, when === "end" ? "All on the Stairmaster. Only Steady counts toward your monthly test." : "All on the Stairmaster, easy pace.",
        ...opts.map((x) => el("button", { class: `ph-lrow${x.key === o.key ? " done" : ""}`, onclick: () => {
          Draft.set(`stair:${day}:${when}`, x.key);
          try { if (keep) localStorage.setItem(`${LS_PFX}stairKeep.${when}`, x.key); } catch { /* ignore */ }
          close2(); toast(`${label}: ${x.name}${keep ? " (kept for next time)" : " (today only)"}.`); if (redraw) redraw(); stairPage(day, when, redraw);
        } }, el("div", { class: "grow" }, el("b", {}, x.name, x.suggested ? el("span", { class: "ph-nextbadge" }, "Suggested today") : null), el("small", {}, x.target + (x.test ? " · counts toward your test" : ""))))),
        keepBtn);
    };
    const lastText = last ? `Last time: ${last.kcal} kcal, ${String(last.machine).replace(/^Cardio$/, "Stairmaster")} (${dayName(last.day)})` : "No earlier one logged yet.";
    close = sheet(`${label} · ${o.name}`, o.target,
      el("p", { class: "sub" }, L.STAIR_WHY[when]),
      el("ul", { class: "ph-cues" }, ...L.STAIR_CUES.map((t) => el("li", {}, t))),
      el("p", { class: "sub" }, lastText),
      o.test ? el("p", { class: "sub" }, "This one counts toward your monthly Stairmaster test.") : null,
      fp && fp.shift_line ? el("p", { class: "sub" }, fp.shift_line) : null,
      el("div", { class: "row end" },
        el("button", { class: "ghost", onclick: swap }, icon("swap"), "Swap"),
        done.length ? el("button", { class: "ghost", onclick: () => { close(); cardioSheet(day, when); } }, "Edit kcal") : null,
        when === "end" ? el("button", { class: "ghost", onclick: () => { close(); finStopSheet(day, o, redraw); } }, done.length ? "Stopped early: log kcal done" : "Stop here") : null,
        !done.length ? el("button", { class: "primary", onclick: async () => {
          close();
          if (await changeGym((g) => L.gymActions.setCardio(g, day, [...(w.cardio || []), { machine: L.stairMachine(o), kcal: o.kcal, when, ...(when === "end" ? { target: o.kcal, ...(o.swap ? { swap: true } : {}) } : {}) }]))) { buzz(10); if (redraw) redraw(); }
        } }, `Done: log ${o.kcal} kcal`) : null));
  }

  // Coach C 18 Dec (the owner stopped at 40 of 100 kcal): "Stop here" mid-finisher. The app's own number pad (never the
  // iPhone keyboard), prefilled with the target; logs what was done as today's finisher, short when under the target
  // ("40 of 100 kcal. Counts."). No guilt text. 2 short ones in a row step the next target down (L.finisherShift).
  function finStopSheet(day, o, redraw) {
    const target = Math.trunc(Number(o.kcal) || 0);
    let val = String(target), fresh = true, close;
    const out = el("b", {}, val);
    const logBtn = el("button", { class: "primary wide" });
    const paint = () => {
      const n = Math.trunc(Number(val) || 0);
      out.textContent = val || "0";
      logBtn.textContent = n > 0 && n < target ? `Log ${n} of ${target} kcal` : `Log ${n} kcal`;
      logBtn.disabled = !(n > 0);
    };
    const press = (k) => {
      buzz(8);
      if (k === "back") val = fresh ? "" : val.slice(0, -1);
      else { const nv = (fresh || val === "0" ? "" : val) + k; if (nv.length > 3) return; val = nv; }
      fresh = false; paint();
    };
    const key = (label, k, aria) => el("button", { class: `ph-key${k === "back" ? " fn" : ""}`, type: "button", "aria-label": aria || null, onclick: () => press(k) }, label);
    logBtn.addEventListener("click", async () => {
      const kcal = Math.trunc(Number(val) || 0);
      if (kcal <= 0) return;
      const w = (S.gym.workouts || {})[day] || { cardio: [] };
      const entry = { machine: L.stairMachine(o), kcal, when: "end", target, ...(kcal < target ? { short: true } : {}), ...(o.swap ? { swap: true } : {}) };
      close();
      if (await changeGym((g) => L.gymActions.setCardio(g, day, [...(w.cardio || []).filter((x) => x.when !== "end"), entry]))) {
        buzz(10); toast(kcal < target ? L.finStopText(kcal, target) : `Finisher: ${kcal} kcal logged.`); if (redraw) redraw();
      }
    });
    close = sheet("Finisher · Stop here", `Type the kcal the Stairmaster shows. Today's target: ${target} kcal.`,
      el("div", { class: "ph-fstop" }, out, el("small", {}, "kcal done")),
      el("div", { class: "ph-pad-keys ph-fstop-keys" }, ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => key(String(n), String(n))),
        el("span", {}), key("0", "0"), key("⌫", "back", "Delete")),
      logBtn);
    paint();
  }

  // today's finisher from the coach plan: {kcal, level, bursts}; older plans only had a text line
  function finPlan(day) {
    const c = S.coach || {}, chk = day && !c.ramp ? checkOf(day) : null;   // spec §18: no intervals on a return ramp
    let f = c.cardio ? c.cardio.finisher || null : c.finisher ? { kcal: 100, level: 6, bursts: /30 s/.test(c.finisher) } : null;
    if (f && Number(f.base_kcal) > 0) f = { ...f, kcal: Number(f.base_kcal) };   // the PC already shifted kcal; shift again from fresh data below
    if (GYM_ED && f && L.finisherGym && f.kcal > 50) { const t = L.finisherGym(S.gym, day || (c.for || "")); f = { ...f, kcal: t.kcal, level: t.level }; }   // friend edition: the one shared target (logic.js finisherGym)
    if (f && L.finisherShift) {                                // Coach C 18 Dec: 2 short finishers in a row -> one level down
      const sh = L.finisherShift(S.gym, day || c.for || null, f.kcal);
      f = { ...f, base: f.kcal, kcal: sh.kcal, shift: sh.shift, shift_line: sh.line };
    }
    return L.finisherFor ? L.finisherFor(f, chk) : f;          // Fresh: intervals on a 75/100 kcal finisher
  }

  // number pad (the owner, 2026-12-11): weight and reps are typed on the app's own pad, never the iPhone keyboard. The
  // screen doesn't jump, the first digit replaces what's there, and Next walks weight -> reps -> logged.
  // Coach C: a set is logged by one explicit tap only (never on a timeout or when the pad closes); 0 kg stays reachable.
  const Pad = (() => {
    let box = null, cur = null, fresh = false, want = null, host = null, hold = null, shut = null;
    const cfgs = new WeakMap(), K = {};
    const wrapOf = (inp) => inp.closest("label") || inp;
    const mark = () => { if (!cur) return; const w = wrapOf(cur); w.classList.add("pad-on"); w.classList.toggle("pad-fresh", fresh); };
    const unmark = (inp) => { if (inp) wrapOf(inp).classList.remove("pad-on", "pad-fresh", "pad-no"); };
    const nudge = () => { if (!cur) return; const w = wrapOf(cur); w.classList.remove("pad-no"); void w.offsetWidth; w.classList.add("pad-no"); buzz(8); };
    const num = (n) => String(Math.round(n * 100) / 100);
    const put = (v, keepFresh) => { cur.value = v; fresh = !!keepFresh; cur.dispatchEvent(new Event("input")); paint(); };
    function paint() {
      if (!box || !cur) return;
      const c = cfgs.get(cur), kgf = c.kind === "kg";
      const st = kgf ? c.step(L.cleanKg(cur.value) ?? 0) : 1;
      K.title.textContent = c.title || "";
      K.minus.textContent = `−${num(st)}`; K.plus.textContent = `+${num(st)}`;
      K.minus.setAttribute("aria-label", kgf ? `Minus ${num(st)} kg` : "One rep fewer"); K.plus.setAttribute("aria-label", kgf ? `Plus ${num(st)} kg` : "One rep more");
      if (kgf && c.to) {          // Coach C 18 Dec: the machine's own weights; the keys say which weight they go to
        const b0 = L.cleanKg(cur.value) ?? 0, dn = c.to(b0, -1), up = c.to(b0, 1);
        K.minus.textContent = dn !== null && dn < b0 ? `↓ ${num(dn)} kg` : "−"; K.plus.textContent = up !== null ? `↑ ${num(up)} kg` : "+";
        K.minus.setAttribute("aria-label", dn !== null && dn < b0 ? `Lighter: ${num(dn)} kg on this machine` : "No lighter weight on this machine");
        K.plus.setAttribute("aria-label", up !== null ? `Heavier: ${num(up)} kg on this machine` : "No heavier weight on this machine");
      }
      K.dot.disabled = !kgf;
      K.next.textContent = c.nextLabel || "Next";
      // assisted lifts: the help / added switch lives in the pad, so a tap anywhere on the kg box opens the pad (the owner, 16 Dec)
      K.extra.hidden = !c.extra; if (c.extra) K.extra.textContent = c.extra.label();
      mark();
    }
    function press(k) {
      if (!cur) return;
      const c = cfgs.get(cur), kgf = c.kind === "kg", v = fresh ? "" : cur.value.trim().replace(",", ".");
      if (k === "back") return put(fresh ? "" : v.slice(0, -1));
      if (k === "minus" || k === "plus") {
        const dir = k === "plus" ? 1 : -1;
        if (kgf) {
          const base = L.cleanKg(cur.value) ?? 0;
          if (dir < 0 && base <= (c.min || 0)) return nudge();
          if (c.to) { const to = c.to(base, dir); return to === null || to === base || (dir < 0 && to > base) ? nudge() : put(String(to), true); }
          const nv = Math.max(c.min || 0, Math.round((base + dir * c.step(base)) * 100) / 100);
          if (nv >= 1000) return nudge();
          return put(String(nv), true);
        }
        const r = L.cleanReps(cur.value);
        if (r === null) return dir > 0 ? put(String(c.seed || 1), true) : nudge();
        if (r + dir < 1 || r + dir > 50) return nudge();
        return put(String(r + dir), true);
      }
      if (k === ".") {
        if (!kgf || v.includes(".")) return nudge();
        return put(`${v || "0"}.`);
      }
      const nv = v === "0" ? k : v + k;                      // a digit
      if (kgf ? !/^\d{1,3}(\.\d{0,2})?$/.test(nv) : !(/^[1-9]\d?$/.test(nv) && Number(nv) <= 50)) return nudge();
      put(nv);
    }
    const next = () => { if (!cur) return; const c = cfgs.get(cur); buzz(8); if (c.next) c.next(); else close(); };
    const stopHold = () => { clearTimeout(hold); clearInterval(hold); hold = null; };
    function build() {
      const key = (label, k, cls, aria) => {
        const b = el("button", { class: `ph-key${cls ? ` ${cls}` : ""}`, type: "button", "aria-label": aria || null }, label);
        b.addEventListener("pointerdown", (ev) => {              // acts on touch-down, like the iPhone keys
          ev.preventDefault(); if (b.disabled) return;
          press(k); stopHold();
          if (k === "back" || k === "minus" || k === "plus") hold = setTimeout(() => { hold = setInterval(() => press(k), 90); }, 380);
        });
        for (const t of ["pointerup", "pointercancel", "pointerleave"]) b.addEventListener(t, stopHold);
        return b;
      };
      K.title = el("b", {}); K.rest = el("span", { class: "ph-pad-rest" });
      K.extra = el("button", { class: "ph-pad-x", type: "button", hidden: true, onclick: () => { const c = cur && cfgs.get(cur); if (c && c.extra) { c.extra.tap(); paint(); } } });
      K.minus = key("", "minus", "fn"); K.plus = key("", "plus", "fn"); K.dot = key(".", ".", "", "Decimal point");
      K.next = el("button", { class: "ph-key go", type: "button", onclick: next });
      const hide = el("button", { class: "ph-key fn", type: "button", "aria-label": "Hide the number pad", onclick: () => close() }, icon("chevdown"));
      const d = (n) => key(String(n), String(n));
      box = el("div", { class: "ph-pad", role: "group", "aria-label": "Number pad" },
        el("div", { class: "ph-pad-top" }, K.title, K.extra, K.rest),
        el("div", { class: "ph-pad-keys" }, d(1), d(2), d(3), K.minus, d(4), d(5), d(6), K.plus, d(7), d(8), d(9), key("⌫", "back", "fn", "Delete"), K.dot, d(0), hide, K.next));
    }
    // a tap anywhere else puts the pad away (the tap still does its own job); taps on the fields and the row's − + don't
    const onClick = (ev) => {
      const t = ev.target;
      if (!cur || !t || !t.closest || t.closest(".ph-pad, .ph-kg, .ph-reps, .ph-dkg, .ph-dreps, .ph-step")) return;
      close();
    };
    const onKey = (ev) => {                                  // a real keyboard (PC, or one paired with the phone) still types
      if (!cur || ev.metaKey || ev.ctrlKey || ev.altKey || document.querySelector(".sheet-wrap:not(.closing)")) return;
      const k = /^\d$/.test(ev.key) ? ev.key : ev.key === "." || ev.key === "," ? "." : ev.key === "Backspace" ? "back" : ev.key === "ArrowUp" ? "plus" : ev.key === "ArrowDown" ? "minus" : null;
      if (k) { ev.preventDefault(); press(k); } else if (ev.key === "Enter" || ev.key === "Tab") { ev.preventDefault(); next(); } else if (ev.key === "Escape") { ev.preventDefault(); close(); }
    };
    const onHide = () => { if (document.hidden) close(); };   // phone locked or app left: same as putting the pad away
    function reveal() {
      if (!host || !cur) return;
      const h = box.offsetHeight;
      host.style.paddingBottom = `${h}px`;
      const row = cur.closest(".ph-set"), note = row && row.classList.contains("cur") ? host.querySelector(".ph-light") : null;   // the coach's "go heavier" note stays in view
      const bottom = Math.max(row ? row.getBoundingClientRect().bottom : 0, note ? note.getBoundingClientRect().bottom : 0);
      const over = bottom - (window.innerHeight - h - 10);
      if (over > 0) host.scrollBy({ top: over, behavior: calm.matches ? "auto" : "smooth" });
    }
    function open(inp) {
      if (!live || !cfgs.has(inp)) return;
      if (cur === inp) { fresh = true; mark(); return; }
      const prev = cur;
      unmark(prev); cur = inp; want = inp.getAttribute("aria-label"); fresh = true;
      if (!box) build();
      clearTimeout(shut);
      host = live.node;
      if (!box.isConnected) document.body.append(box);
      if (!box.classList.contains("on")) {
        void box.offsetWidth; box.classList.add("on"); host.classList.add("pad-open");
        document.addEventListener("click", onClick, true); document.addEventListener("keydown", onKey); document.addEventListener("visibilitychange", onHide);
      }
      paint(); reveal();
      const pc = prev && cfgs.get(prev);
      if (pc && pc.leave && prev.isConnected) pc.leave(inp);
    }
    function close() {
      const prev = cur; cur = null; want = null; stopHold(); unmark(prev);
      if (box && box.classList.contains("on")) {
        box.classList.remove("on");
        document.removeEventListener("click", onClick, true); document.removeEventListener("keydown", onKey); document.removeEventListener("visibilitychange", onHide);
        const h0 = host, h = box.offsetHeight;
        const done = () => { if (h0) { h0.style.paddingBottom = ""; h0.classList.remove("pad-open"); } };
        clearTimeout(shut);
        const max = h0 && h0.isConnected ? Math.max(0, h0.scrollHeight - h - h0.clientHeight) : 0;
        if (h0 && h0.isConnected && h0.scrollTop > max + 1 && !calm.matches) { h0.scrollTo({ top: max, behavior: "smooth" }); shut = setTimeout(done, 280); } else done();
      }
      const pc = prev && cfgs.get(prev);
      if (pc && pc.leave && prev.isConnected) pc.leave(null);
    }
    return {
      open, close,
      get input() { return cur; },
      bind(inp, cfg) {
        cfgs.set(inp, cfg);
        inp.readOnly = true; inp.setAttribute("inputmode", "none"); inp.tabIndex = -1;
        inp.addEventListener("click", () => { inp.blur(); open(inp); });      // a tap on the field's box (its label) lands here too
        inp.addEventListener("input", () => { if (cur === inp) paint(); });
        return inp;
      },
      refresh: paint,
      rest(text) { if (K.rest) K.rest.textContent = text || ""; },
      // after the screen is redrawn: stay on the same field (found again by its label), or go away with it
      sync(node) {
        if (!want) return;
        const again = node.querySelector(`input[aria-label="${want}"]`);
        if (!again || !cfgs.has(again)) return close();
        if (again !== cur) { if (cur && !fresh) again.value = cur.value; cur = again; host = node; }
        if (box && box.classList.contains("on")) { node.classList.add("pad-open"); node.style.paddingBottom = `${box.offsetHeight}px`; }
        paint();
      },
    };
  })();

  function swipeDelete(row, onDelete) {
    let x0 = null, y0 = 0, dx = 0, on = false;
    row.addEventListener("pointerdown", (ev) => { x0 = ev.clientX; y0 = ev.clientY; dx = 0; on = false; });
    row.addEventListener("pointermove", (ev) => {
      if (x0 == null) return;
      const mx = ev.clientX - x0, my = ev.clientY - y0;
      if (!on && Math.abs(mx) > 10 && Math.abs(mx) > Math.abs(my) * 1.5 && mx < 0) { on = true; row.classList.add("swiping"); try { row.setPointerCapture(ev.pointerId); } catch { /* ok */ } }
      if (!on) return;
      dx = Math.min(0, mx);
      row.style.transform = `translateX(${dx}px)`;
      row.classList.toggle("armed", dx < -90);
    });
    const end = () => {
      if (x0 == null) return;
      x0 = null;
      if (!on) return;
      row.dataset.swiped = "1"; setTimeout(() => delete row.dataset.swiped, 400);
      row.classList.remove("swiping");
      if (dx < -90) { buzz(15); row.style.transform = ""; row.classList.remove("armed"); onDelete(); }   // snaps back; the delete asks first
      else { row.style.transform = ""; row.classList.remove("armed"); }
    };
    row.addEventListener("pointerup", end); row.addEventListener("pointercancel", end);
    // a swipe is not a tap: swallow the click that follows it
    row.addEventListener("click", (ev) => { if (row.dataset.swiped) { delete row.dataset.swiped; ev.stopPropagation(); ev.preventDefault(); } }, true);
    return row;
  }

  // planned length and work left, one line under the timer (the owner, 13 Dec). Recomputed on every draw; a pure work-left estimate.
  function sessLen(day, w, cur, textOnly) {
    if (!L.sessionMinutes) return null;
    const c = S.coach || {}, items = w.exercises.map((e, j) => (L.isExtra(e) ? null : { e, j })).filter(Boolean).map(({ e, j }) => {
      const co = coachFor(e.name, day) || Draft.get(`swap:${day}:${e.name.toLowerCase()}`) || {}, n = co.sets || (co.kind === "easy" ? 2 : 3);
      return { name: e.name, sets: n, day: co.day, kind: co.kind, scale: co.scale, started: j === cur,
        logged: e.done ? (j === cur ? (Array.isArray(e.sets) && e.sets.length ? e.sets.length : n) : n) : 0 };
    });
    const fp = finPlan(day), fin = fp && !unwellOn(day) ? { kcal: fp.kcal, bursts: !!fp.bursts } : null;
    const o = { finisher: fin, warmupKcal: (c.cardio && c.cardio.warmup_kcal) || 50, pace: L.cardioPace ? L.cardioPace(S.gym) : null };
    const planned = c.for === day && c.estimate && c.estimate.minutes ? c.estimate.minutes : L.sessionMinutes(items, { ...o, remaining: false }).minutes;
    const left = L.sessionMinutes(items, { ...o, remaining: true, warmDone: w.cardio.some((x) => x.when === "start"), finDone: w.cardio.some((x) => x.when === "end") });
    let line = L.sessionLine(planned, left, new Date());
    // "done around" is live (now + work left), so it moves when sets run slower/faster than planned: say why (the owner 16 Dec)
    const t0 = startedAt(day);
    if (line && t0 && planned && left && !left.done) {
      const late = Math.round((Date.now() + (left.under5 ? 5 : left.minutes) * 60000 - (t0 + planned * 60000)) / 60000);
      if (late >= 5) line += ` (${late} min later than planned)`; else if (late <= -5) line += ` (${-late} min ahead of plan)`;
    }
    if (textOnly) return line ? line.charAt(0).toUpperCase() + line.slice(1) : null;
    return el("small", { class: "ph-sesslen" }, line);
  }

  // ---------------------------------------------------------------- extras in rest (the owner, 16 Dec 2026)
  // "I'm doing rows and in the rest period I do lateral raises." An extra is an exercise entry with extra_of = its host
  // lift (logic.js gymActions.addExtraSet), shown as a compact row under the host's sets. It is not a lift: no lift count,
  // order, ladder or failure set. Logging one only adds 30 s to the host's running rest, once per gap (bumpHostRest).
  // A lift still waiting in today's session can be moved under a host (extra_of + planned: true, gymActions.moveToExtra):
  // it stays a lift (plan, progression, failure set, counts as done) and "Do as its own lift" puts it back.
  const XKEY = (day) => `xpend:${day}`;
  const xPending = (day) => { const v = Draft.get(XKEY(day)); return Array.isArray(v) ? v : []; };
  const xSave = (day, list) => (list.length ? Draft.set(XKEY(day), list) : Draft.clear(XKEY(day)));
  const xAdd = (day, host, name) => xSave(day, [...xPending(day).filter((x) => x.name.toLowerCase() !== name.toLowerCase()), { host: host || null, name }]);
  const xDrop = (day, name) => xSave(day, xPending(day).filter((x) => x.name.toLowerCase() !== name.toLowerCase()));
  // the host entry of a nested extra, or -1 (host gone: it is shown as a plain lift / stand-alone extra)
  const hostIx = (w, x) => { const lo = String(x.extra_of || "").toLowerCase(); return lo ? w.exercises.findIndex((h) => !h.extra_of && !L.isExtra(h) && h.name.toLowerCase() === lo) : -1; };
  const isNest = (w, x) => !!x.extra_of && hostIx(w, x) >= 0;

  // D (the owner, 16 Dec): an extra set logged while the host's rest is running adds 30 s to that rest, once per rest gap
  // (not per extra set), with the dynamic-rest additions under the same cap. The ring, the rest draft and the Web Push
  // ping all read the new end. A rest that has already ended is left alone. -> true when a running rest of the host was seen.
  function hostRestRunning(day, host) {
    const rs = Draft.get(`rest:${day}`);
    return !!(rs && !rs.setup && host && String(rs.name).toLowerCase() === String(host).toLowerCase() && rs.until > Date.now());
  }
  function bumpHostRest(day, host) {
    if (!hostRestRunning(day, host)) return false;
    const rs = Draft.get(`rest:${day}`);
    if (rs.xset) return true;
    rs.xset = 1;
    const from = rs.from || rs.until, base = rs.base != null ? rs.base : Math.max(0, Math.round((rs.until - from) / 1000));
    const parts = [...(rs.parts || []), L.EXTRA_SET_REST], r = L.restParts(rs.name, base, !!rs.main, parts);
    if (r && from + r.rest * 1000 > rs.until) { rs.until = from + r.rest * 1000; rs.parts = parts; rs.extra = r.text; }
    Draft.set(`rest:${day}`, rs);
    syncRestPing(day);
    return true;
  }

  // the nested line in the session list: "+ DB Lateral Raise 5 kg × 15, 15" (smaller, muted); tap opens the lift it belongs to
  const xLine = (day, x, onclick, alone) => {
    const co = !x.done ? coachFor(x.name, day) : null;
    const tail = x.done ? setsLine(x) : co && co.target != null ? `${kgNum(co.target)} kg${Array.isArray(co.range) ? ` × ${dash(co.range)}` : ""}` : "";
    return el("button", { class: "ph-lextra", "data-key": `extra:${x.name}`, onclick,
      "aria-label": `Extra${alone ? "" : ` with ${x.extra_of}`}: ${x.name}${tail ? `, ${tail}` : ""}` },
      el("span", {}, "+ ", el("b", {}, x.name), tail ? " " : "", tail), alone ? el("small", {}, "Extra") : null);
  };

  // the picker (Coach C): the lifts still waiting in today's session first (they move under the host), his last 5 extras,
  // what is good with this host, then the whole library by search. On a Tired / Not well day nothing is suggested
  // (searching still works). Exact library names (exercises.js). No explanations in it: it is not advertised.
  function extraPicker(day, host, onPick) {
    const w = (S.gym.workouts || {})[day] || { exercises: [] }, check = checkOf(day), calm_ = check === "tired" || check === "unwell";
    const hl = host ? String(host).toLowerCase() : null;
    const remaining = w.exercises.filter((e) => !e.done && !e.extra_of && !L.isExtra(e) && e.name.toLowerCase() !== hl).map((e) => e.name);
    const rem = new Set(remaining.map((n) => n.toLowerCase()));
    const lifts = new Set(w.exercises.filter((e) => !L.isExtra(e) && !rem.has(e.name.toLowerCase())).map((e) => e.name.toLowerCase()));
    const ok = (n) => !lifts.has(String(n).toLowerCase()) && !(hl && String(n).toLowerCase() === hl);
    const recent = calm_ ? [] : L.recentExtras(S.gym, day, 5).filter((n) => ok(n) && !rem.has(n.toLowerCase()));
    const suggested = calm_ || !host ? [] : L.extraSuggest(host, check).filter((n) => ok(n) && !rem.has(n.toLowerCase()) && !recent.some((r) => r.toLowerCase() === n.toLowerCase()));
    const lib = (window.EXERCISES || []).filter(([n]) => ok(n));
    let close;
    const choose = (n) => { close(); onPick(n); };
    const row = (n, sub) => el("li", {}, el("button", { class: "ex-item", onclick: () => choose(n) },
      el("span", { class: "grow" }, el("b", {}, n), sub ? el("small", {}, sub) : null), el("span", { class: "count" }, "+")));
    const head = (t) => el("li", { class: "pick-head" }, t);
    const musc = (n) => { const f = lib.find(([x]) => x === n); return f ? f[1].join(", ") : ""; };
    const search = el("input", { type: "search", placeholder: "Search the exercise library", "aria-label": "Search extras in the library" });
    const list = el("ul", { class: "pick-list" });
    const draw = () => {
      const q = search.value.trim().toLowerCase();
      if (!q) {
        list.replaceChildren(...(remaining.length ? [head("From today's session"), ...remaining.map((n) => row(n))] : []),
          ...(recent.length ? [head("Recent extras"), ...recent.map((n) => row(n))] : []),
          ...(suggested.length ? [head(host ? `Good with ${shortEx(host)}` : "Suggested"), ...suggested.map((n) => row(n, musc(n)))] : []));
        return;
      }
      const hits = [...remaining.filter((n) => n.toLowerCase().includes(q)).map((n) => [n, ["Today's session"]]), ...lib.filter(([n]) => n.toLowerCase().includes(q) && !rem.has(n.toLowerCase())).sort((a, b) => a[0].localeCompare(b[0]))];
      const exact = hits.some(([n]) => n.toLowerCase() === q);
      list.replaceChildren(...hits.slice(0, 40).map(([n, gs]) => row(n, gs.join(", "))),
        ...(exact ? [] : [row(search.value.trim(), "Add as your own exercise")]));
    };
    search.addEventListener("input", draw);
    search.addEventListener("keydown", (ev) => { if (ev.key === "Enter" && search.value.trim()) choose(search.value.trim()); });
    draw();
    close = sheet("Add extra", null, el("div", { class: "field" }, search), list,
      el("div", { class: "row end" }, el("button", { class: "ghost", onclick: () => close() }, "Cancel")));
  }

  // an extra was picked. A lift still waiting in today's session MOVES under the host as its extra (B: it keeps its whole
  // plan and opens as its own page); anything else is an unplanned extra (light, never to failure, not a lift).
  async function takeExtra(day, host, name, go) {
    const w = (S.gym.workouts || {})[day];
    if (!w) return;
    const lo = String(name).toLowerCase(), hl = host ? host.toLowerCase() : null;
    const waiting = w.exercises.findIndex((x) => !x.done && !x.extra_of && !L.isExtra(x) && x.name.toLowerCase() === lo && x.name.toLowerCase() !== hl);
    if (waiting >= 0) {
      if (!host) { go(waiting); return; }
      let ix = -1;
      if (await changeGym((g) => { ix = L.gymActions.moveToExtra(g, day, name, host); }) && ix >= 0) go(ix);
      return;
    }
    if (host) { xAdd(day, host, name); const hj = w.exercises.findIndex((x) => !x.extra_of && !L.isExtra(x) && x.name.toLowerCase() === hl); if (live) live.xopen = lo; go(hj >= 0 ? hj : live.i); return; }
    let ix = -1;
    if (await changeGym((g) => { ix = L.gymActions.addExercise(g, day, { name, extra: true }); }) && ix >= 0) go(ix);
  }

  // "+ Add extra" on the session list: it goes with the lift in progress, else the last lift done, else stands alone
  function addExtraFromList(day, w, go, finished) {
    const lifts = w.exercises.map((e, j) => j).filter((j) => !L.isExtra(w.exercises[j]) && !isNest(w, w.exercises[j]));
    const started = lifts.find((j) => w.exercises[j].done && !finished(w.exercises[j]));
    const lastName = Draft.get(`last:${day}`);
    const lastDone = lifts.find((j) => lastName && w.exercises[j].done && w.exercises[j].name === lastName)
      ?? [...lifts].filter((j) => w.exercises[j].done).sort((a, b) => (w.exercises[b].pos || 0) - (w.exercises[a].pos || 0))[0];
    const hj = started != null ? started : lastDone != null ? lastDone : -1, host = hj >= 0 ? w.exercises[hj].name : null;
    extraPicker(day, host, (name) => takeExtra(day, host, name, go));
  }

  // the extras under a host lift's sets: each logged extra is one compact muted row ("Extra · DB Lateral Raise 6 kg × 15",
  // tap to log another set); a lift moved here from the session (planned) opens as its own page; one just picked has its
  // kg × reps row open. Same number Pad as the main sets. The only way in is the quiet "+ Extra" next to "+ Add set".
  function extrasBlock(day, w, i, host) {
    const X = L.isExtra, hn = host.name.toLowerCase();
    const names = [], planned = [];
    w.exercises.forEach((x, j) => { if (x.extra_of && x.extra_of.toLowerCase() === hn) { if (X(x)) names.push({ name: x.name, j }); else planned.push({ x, j }); } });
    for (const p of xPending(day)) if (p.host && p.host.toLowerCase() === hn && !names.some((x) => x.name.toLowerCase() === p.name.toLowerCase())) names.push({ name: p.name, j: -1 });
    const parts = names.map(({ name, j }) => {
      const x = j >= 0 ? w.exercises[j] : null, saved = x && x.sets ? x.sets : [];
      const open = !saved.length || (live && live.xopen === name.toLowerCase());
      const fmt = (s) => (s.l != null || s.r != null ? L.setsText([s]) : `${s.kg != null ? `${kgNum(s.kg)} kg` : "BW"}${s.reps != null ? ` × ${s.reps}` : ""}`);
      if (!open) return el("button", { class: "ph-xmini", "data-extra": name, "aria-label": `Extra ${name}, ${setsLine(x)}. Log another set`,
        onclick: () => { live.xopen = name.toLowerCase(); drawSession(); } }, "Extra · ", el("b", {}, name), " ", setsLine(x));
      const uni = !!(L.isUnilateral && L.isUnilateral(name)), range = repRange(name);
      const lastS = L.lastSets(S.gym, name, day), lastSet = saved.length ? saved[saved.length - 1] : lastS && lastS.sets.length ? lastS.sets[lastS.sets.length - 1] : null;
      const dk = `xcur:${day}:${name.toLowerCase()}`, d = Draft.get(dk) || {}, str = (v) => (v == null ? "" : String(+v));
      const kg = el("input", { type: "text", "aria-label": `Extra ${name}, set ${saved.length + 1} weight in kg`, value: d.kg != null ? d.kg : lastSet ? str(lastSet.kg) : "", placeholder: "–" });
      const rep0 = lastSet ? str(lastSet.reps != null ? lastSet.reps : lastSet.l != null ? lastSet.l : lastSet.r) : "";
      const reps = el("input", { type: "text", "aria-label": uni ? `Extra ${name}, left reps` : `Extra ${name}, set ${saved.length + 1} reps`, value: d.reps != null ? d.reps : rep0, placeholder: dash(range) });
      const reps2 = uni ? el("input", { type: "text", "aria-label": `Extra ${name}, right reps`, value: d.reps2 != null ? d.reps2 : rep0, placeholder: dash(range) }) : null;
      const keep = () => Draft.set(dk, { kg: kg.value, reps: reps.value, ...(reps2 ? { reps2: reps2.value } : {}), touched: 1 });
      kg.addEventListener("input", keep); reps.addEventListener("input", keep); if (reps2) reps2.addEventListener("input", keep);
      const kgStep = (b) => (L.stepFor ? L.stepFor(name, b || 0) : 2.5);
      const xmw = L.machineFor && !(L.isScale && L.isScale(name)) ? L.machineFor(S.gym, name) : null;   // Coach C 18 Dec: this machine's weights
      const sideOk = (v) => L.cleanReps(v) !== null;
      const valid = () => kgOk(kg.value) && (uni ? sideOk(reps.value) || sideOk(reps2.value) : sideOk(reps.value));
      const log = async () => {
        if (!kgOk(kg.value)) { Pad.open(kg); return toast("Type the weight like 42.5."); }
        if (!valid()) { Pad.open(reps); return toast(reps.value.trim() ? "Reps: a whole number, 1-50." : "Type the reps for this set."); }
        const one = uni ? { ...(sideOk(reps.value) ? { l: reps.value.trim() } : {}), ...(sideOk(reps2.value) ? { r: reps2.value.trim() } : {}) } : { reps: reps.value.trim() };
        const set = { kg: kg.value.trim(), ...one };
        // only the extra's own entry changes; the host's sets stay. Its running rest gets +30 s once (bumpHostRest, D)
        if (!(await changeGym((g) => { L.gymActions.addExtraSet(g, day, host.name, name, set); }))) return;
        Draft.clear(dk); xDrop(day, name); Pad.close(); buzz(10);
        if (live) live.xopen = null;
        bumpHostRest(day, host.name);
        drawSession();
      };
      Pad.bind(kg, { kind: "kg", title: `Extra · ${shortEx(name)} · Weight`, step: kgStep, to: xmw ? (b, dir) => L.nextKg(xmw, b, dir) : null, min: L.minKg ? L.minKg(name) : 0, nextLabel: "Go to reps", next: () => Pad.open(reps) });
      Pad.bind(reps, { kind: "reps", title: `Extra · ${shortEx(name)} · ${uni ? "Left reps" : "Reps"}`, seed: range ? range[0] : null, nextLabel: uni ? "Right reps" : "Log extra set", next: () => (uni ? Pad.open(reps2) : log()) });
      if (reps2) Pad.bind(reps2, { kind: "reps", title: `Extra · ${shortEx(name)} · Right reps`, seed: range ? range[0] : null, nextLabel: "Log extra set", next: () => log() });
      const dropSet = (q) => confirmSheet(`Delete extra set ${q + 1}?`, `${name}: ${fmt(saved[q])}`, "Delete", async () => {
        const rest = saved.filter((_, k) => k !== q).map((s) => ({ kg: s.kg, ...(s.reps != null ? { reps: s.reps } : {}), ...(s.l != null ? { l: s.l } : {}), ...(s.r != null ? { r: s.r } : {}) }));
        await changeGym((g) => { if (rest.length) L.gymActions.setSets(g, day, j, rest); else L.gymActions.removeExercise(g, day, j); });
        drawSession();
      }, "Keep this set");
      return el("div", { class: "ph-xrow", "data-extra": name },
        el("div", { class: "ph-xhead" }, el("span", {}, "Extra · ", el("b", {}, name)),
          el("button", { class: "ph-xrm", "aria-label": saved.length ? `Close extra ${name}` : `Remove extra ${name}`, onclick: () => { if (!saved.length) { xDrop(day, name); Draft.clear(dk); } if (live) live.xopen = null; Pad.close(); drawSession(); } }, icon(saved.length ? "chev" : "minus"))),
        ...saved.map((s, q) => el("div", { class: "ph-xdone" }, el("i", {}, icon("check")), el("span", {}, `Set ${q + 1} · ${fmt(s)}`),
          el("button", { class: "ph-xrm", "aria-label": `Delete extra set ${q + 1} of ${name}`, onclick: () => dropSet(q) }, icon("minus")))),
        el("div", { class: `ph-xcur${uni ? " uni" : ""}` },
          el("label", { class: "ph-kg" }, kg, el("small", {}, "kg")), el("small", { class: "ph-x2" }, "×"),
          el("label", { class: "ph-reps" }, reps, uni ? el("small", {}, "Left") : null),
          reps2 ? el("label", { class: "ph-reps" }, reps2, el("small", {}, "Right")) : null,
          el("button", { class: "ph-xlog ghost", "aria-label": `Log extra set ${saved.length + 1} of ${name}`, onclick: log }, "Log extra")));
    });
    // lifts moved here from today's session: compact rows that open their own full page
    const moved = planned.map(({ x, j }) => {
      const co = !x.done ? coachFor(x.name, day) : null;
      const tail = x.done ? setsLine(x) : co && co.target != null ? `${kgNum(co.target)} kg${Array.isArray(co.range) ? ` × ${dash(co.range)}` : ""}` : "";
      return el("button", { class: "ph-xmini", "data-extra": x.name, "aria-label": `Extra ${x.name}${tail ? `, ${tail}` : ""}. Open`, onclick: () => { live.i = j; drawSession(); } },
        "Extra · ", el("b", {}, x.name), tail ? " " : "", tail);
    });
    return moved.length || parts.length ? el("div", { class: "ph-xtras", "data-key": "extras" }, ...moved, ...parts) : null;
  }

  function drawSession() {
    if (!live) return;
    const { day, node } = live;
    const w = (S.gym.workouts || {})[day];
    if (!w || !S.gym.sessions[day] || !w.open) { closeSession(); return; }
    const name = sessionLabel(S.gym.sessions[day]), X = L.isExtra;
    const allJ = w.exercises.map((x, j) => j).filter((j) => !X(w.exercises[j]));     // extras are not lifts (16 Dec)
    const liftJ = allJ.filter((j) => !isNest(w, w.exercises[j])), n = liftJ.length;  // a lift moved under a host nests there (its own page, no segment)
    if (live.i >= w.exercises.length) live.i = Math.max(0, w.exercises.length - 1);
    const go = (j) => { live.i = j; drawSession(); };
    if (live.i < 0) { drawList(day, w, name, go); return; }
    const i = live.i, e = w.exercises[i], xe = !!e && X(e);     // xe: an extra done on its own (no host lift)
    const rank = liftJ.indexOf(i), rankAll = allJ.indexOf(i);
    const hostJ = e && e.planned && e.extra_of ? hostIx(w, e) : -1;     // a lift moved under a host: the page goes back to the host

    const top = el("div", { class: "ph-s-top" },
      el("button", { class: "ph-text end ph-back", "aria-label": hostJ >= 0 ? `Back to ${w.exercises[hostJ].name}` : "All exercises", onclick: () => { if (e && e.done) Draft.set(`last:${day}`, e.name); live.extra = 0; go(hostJ >= 0 ? hostJ : -1); } }, icon("back"), hostJ >= 0 ? shortEx(w.exercises[hostJ].name) : "All exercises"),
      el("div", { class: "ph-s-mid" }, el("b", { class: "ph-clock" }, fmtClock(Date.now() - startedAt(day))), el("small", {}, name)),
      el("button", { class: `ph-text fin-s${n && liftJ.every((j) => w.exercises[j].done) ? " ready" : ""}`, onclick: () => finish(day) }, "Finish"), sessLen(day, w, live.i));
    const segs = el("div", { class: "ph-segs" }, ...liftJ.map((j) => [w.exercises[j], j]).map(([x, j]) => el("button", { class: x.done ? "done" : j === i ? "cur" : "",
      "aria-label": `${x.name}${x.done ? ", logged" : ""}`, "aria-current": j === i ? "step" : null, onclick: () => go(j) })));
    if (!e) {
      node.replaceChildren(top, el("div", { class: "ph-s-body" },
        el("p", { class: "ph-none" }, "No exercises lined up yet."),
        el("button", { class: "primary wide", onclick: () => pickExercise(day, S.gym.sessions[day], (nm) => addEx(day, nm)) }, "Add exercise")));
      return;
    }
    Draft.set("open", { day, name: e.name });
    // coach: main lift first while fresh. One gentle hint per session when an isolation move is opened first, never a block.
    const first0 = w.exercises[0], coI = coachFor(e.name, day);
    if (!xe && i > 0 && first0 && !first0.done && coI && Array.isArray(coI.range) && coI.range[0] >= 12 && !Draft.get(`hint:${day}:main`)) {
      Draft.set(`hint:${day}:main`, 1);
      toast("Tip: do your main lift first, while you're fresh.");
    }
    const co0 = coachFor(e.name, day) || Draft.get(`swap:${day}:${e.name.toLowerCase()}`);
    // an extra done on its own: only its range and targets (once done twice) count; never a failure cue, a ladder or a main-lift day
    const co = xe ? (co0 ? { ...co0, cue: null, effort: null, ramp: null, ramp_text: null, day: null, plateau: null, plateau_text: null, warmup: null, form: null, more_note: null, hurt: null, sets: 2 } : null) : co0;
    const lastS = L.lastSets(S.gym, e.name, day);
    const saved = e.done ? (e.sets || [{ kg: e.kg, reps: e.reps != null ? e.reps : null }]) : [];
    const range = co && Array.isArray(co.range) ? co.range : repRange(e.name);
    const oneArm = !!(L.isOneArm && L.isOneArm(e.name));      // weight = one arm, reps = per side
    const oneLeg = !!(L.isOneLeg && L.isOneLeg(e.name));      // weight = one leg, reps = per leg
    const perLeg = oneLeg || /single-leg/i.test(e.name);
    const perSide = oneArm ? " per side" : perLeg ? " per leg" : "";
    const smith = !!(L.isSmith && L.isSmith(e.name));       // The owner 14 Dec: kg = plates added on both sides, no bar
    // spec §25: one-sided lifts take a left and a right rep count, the weaker side first; reps stays the weaker side
    const uni = !!(L.isUnilateral && L.isUnilateral(e.name));
    // Coach C 14 Dec: a set today with a gap of 3+ reps and 15%+ between sides makes that set's weaker side lead the next set
    // Coach C 22 Dec (the owner: "right arm box should always be on the right"): the boxes stay Left | Right. A side flagged
    // weaker (L.flagSide: 3+ reps and 15%+ behind, released after 2 even sessions) gets an amber outline, "first", leads
    // the pad and the other side matches it from set 2. Set 1 is a check set (each side on its own, saved check: true);
    // today's check set can move the flag (the even-out sheet then says so) but never the box order.
    const lastLR = uni && saved.length && saved[0].l != null && saved[0].r != null ? saved[0] : null;
    const histK = uni && L.flagSide ? L.flagSide(S.gym, e.name, day) : null;
    const chkK = lastLR ? evenOutSide(+lastLR.l, +lastLR.r) : null;
    const flagK = uni ? chkK || histK : null;
    const evenK = saved.length === 1 && chkK && chkK !== histK ? chkK : null;   // today's set 1 flagged a side (new or flipped)
    const weakK = flagK || "l", strongK = weakK === "l" ? "r" : "l";
    const sideWord = (k) => (k === "l" ? "Left" : "Right");
    // [first side's box, other side's box] -> always Left then Right on screen
    const lrOrder = (pair) => (weakK === "r" ? [pair[1], pair[0]] : pair).filter(Boolean);
    const sideCue = !uni ? "" : !saved.length ? "Set 1 is a check set: each side on its own, stop 1-2 reps short."
      : flagK ? `${sideWord(weakK)} first, then match its reps with the ${sideWord(strongK).toLowerCase()}.` : "Each side on its own, same rep aim.";
    const keepSet = (s) => ({ kg: s.kg, reps: s.reps, ...(s.more ? { more: true } : {}), ...(s.aim ? { aim: s.aim } : {}), ...(s.l != null ? { l: s.l } : {}), ...(s.r != null ? { r: s.r } : {}), ...(s.check ? { check: true } : {}), ...(s.guess ? { guess: s.guess, guess_from: s.guess_from } : {}) });
    const oneKey = `one:${day}:${e.name.toLowerCase()}`;      // "One side only" for the set he is on
    // set style (coach, 2026-12-09): about 60% straight sets, 40% a top set or a finisher; always optional
    const styleKey = `style:${day}:${e.name.toLowerCase()}`;
    const slot = w.exercises.slice(0, i).filter((x) => !X(x) && !((coachFor(x.name, day) || {}).day)).length;
    // Coach C 14 Dec: one set-style lift a session at most (L.sessionStyles); none on Tired / Not well days.
    // Coach C 15 Dec: the to-failure last set is on every isolation lift again and does not count toward that cap;
    // the lift that has a style has no failure set (plan is set below, failLift is only asked when there is no plan).
    const styleItems = allJ.map((k) => {
      const x = w.exercises[k], cx = coachFor(x.name, day) || {};
      return { name: x.name, picked: Draft.get(`style:${day}:${x.name.toLowerCase()}`) || x.style || null,
        opts: { main: !!cx.day, kind: cx.kind, slot: w.exercises.slice(0, k).filter((y) => !X(y) && !((coachFor(y.name, day) || {}).day)).length, tired: tiredOn(day) || unwellOn(day) } };
    });
    let style = co && co.ramp ? "straight" : L.sessionStyles ? L.sessionStyles(S.gym, day, styleItems)[rankAll] || "straight"
      : Draft.get(styleKey) || e.style || "straight";
    const baseKg = co && co.target != null ? Number(co.target) : saved.length && saved[0].kg != null ? Number(saved[0].kg)
      : lastS && lastS.sets.length && lastS.sets[0].kg != null ? Number(lastS.sets[0].kg) : null;
    let plan = style !== "straight" && L.styleSets ? L.styleSets(style, e.name, baseKg, co ? co.rep_goal : null, range) : null;
    if (!plan || plan.style === "straight") { plan = null; style = "straight"; }
    const dkey = `set:${day}:cur:${e.name.toLowerCase()}`, d = Draft.get(dkey) || {};
    const str = (v) => (v == null ? "" : String(+v));
    // the weight the next set starts from: what you just did, else the coach's aim, else the same set last time
    // too light (coach, 2026-12-09): the last set went well past the range, so the next one starts heavier (never in an easy week)
    const lastSet = saved.length ? saved[saved.length - 1] : null;
    // Coach C 18 Dec: the weights this machine really has (his setting, else learned from his logs); null = any weight
    const mw = L.machineFor && !(L.isScale && L.isScale(e.name)) ? L.machineFor(S.gym, e.name) : null;
    const kgTo = mw ? (b, dir) => L.nextKg(mw, b, dir) : null;
    const light = lastSet && L.tooLight && !(co && co.ramp) && !(S.coach && S.coach.easy && day === today()) && (style === "straight" || saved.length === 1)
      ? L.tooLight(e.name, lastSet.kg != null ? Number(lastSet.kg) : null, Number(lastSet.reps) || 0, range, co ? co.rep_goal : null, co ? co.kind : null, checkOf(day), e.added ? "added" : co && co.scale, mw) : null;
    // too heavy (Coach C 2026-12-13): 2+ reps under the range -> the next set one step lighter
    const heavy = !light && lastSet && L.tooHeavy && !(co && co.ramp) && (style === "straight" || saved.length === 1)
      ? L.tooHeavy(e.name, lastSet.kg != null ? Number(lastSet.kg) : null, Number(lastSet.reps) || 0, range, co ? co.kind : null, e.added ? "added" : co && co.scale, mw) : null;
    // Fresh (coach, 2026-12-09): one optional bonus top set after the planned sets, first main lift of the session only
    const plannedN = plan ? plan.sets.length : xe ? 2 : (co && co.sets) || 3;
    // the session's first main lift: the first with a heavy/light day, else the first exercise (presets put the main lift first)
    const dayIx = w.exercises.findIndex((x) => { const c2 = !X(x) && coachFor(x.name, day); return c2 && c2.day; });
    const firstMain = dayIx >= 0 ? dayIx : liftJ.length ? liftJ[0] : 0;
    const bestToday = saved.reduce((m, s) => (s.kg != null && Number(s.kg) > (m || 0) ? Number(s.kg) : m), null);
    const fb = checkOf(day) === "fresh" && !(co && (co.ramp || co.hurt)) && L.freshBonus && i === firstMain && saved.length <= plannedN ? L.freshBonus(co, bestToday, e.name) : null;
    const pl = (j) => (plan && plan.sets[j]) || (fb && j === plannedN ? { kg: fb.kg, reps: fb.reps, label: "Bonus" } : null);
    const hintKg = light ? str(light.kg) : heavy ? str(heavy.kg) : pl(saved.length) && pl(saved.length).kg != null ? str(L.planKg ? L.planKg(e.name, pl(saved.length), saved) : pl(saved.length).kg) : saved.length ? str(saved[saved.length - 1].kg) : co && co.target != null ? str(co.target)
      : lastS && lastS.sets.length ? str(lastS.sets[Math.min(saved.length, lastS.sets.length - 1)].kg) : "";
    // the reps the next set starts from: the set before it, else the same set last time (so "Log set" is one tap)
    const repStr = (v) => (v != null && v !== "" && Number.isFinite(+v) ? String(+v) : "");
    let hintReps = pl(saved.length) ? repStr(pl(saved.length).reps) : saved.length ? repStr(saved[saved.length - 1].reps) : co && co.rep_goal != null ? repStr(co.rep_goal)
      : lastS && lastS.sets.length ? repStr(lastS.sets[Math.min(saved.length, lastS.sets.length - 1)].reps) : "";
    // Coach C 13 Dec (the owner: "predict the rep max and I aim for that"): the to-failure last set gets a predicted
    // number to beat, never a cap: same weight earlier today -> that set's reps (it stopped 1-2 short, fatigue evens
    // it out); else same weight as last time's last set -> its reps + 1; else no number.
    let failAim = null;
    if (!uni && !plan && L.failLift && L.failLift(e.name, co, checkOf(day), xe) && saved.length === plannedN + (live.extra || 0) - 1 && !(pl(saved.length) && pl(saved.length).label)) {
      const kgN = L.cleanKg(hintKg), same = (x) => x && x.kg != null && Number(x.kg) === kgN && Number(x.reps) > 0;
      // today's sets at this weight: the last one stopped ~2 short (capacity = reps + 2), minus the fatigue drop of one
      // more set (the drop seen today between sets at this weight, else ~12% at 1½ min rest), plus 1 to reach for
      // (the owner 13 Dec: "overshoot a little to motivate, count in that you're already tired")
      const todayS = saved.filter(same).map((x) => Number(x.reps));
      let prevToday = null, fadeCap = null;
      if (todayS.length && same(saved[saved.length - 1])) {
        const r = todayS[todayS.length - 1], drops = todayS.slice(1).map((v, k) => todayS[k] - v).filter((d) => d >= 0);
        const drop = drops.length ? drops.reduce((a, b2) => a + b2, 0) / drops.length : (r + 2) * 0.12;
        const reach = L.failReach ? L.failReach(S.gym, e.name) : 2;   // tunes itself toward a ~40% hit rate
        prevToday = Math.min(r + reach, Math.max(1, Math.round(r + 2 - Math.max(1, drop))) + reach);   // reach of 2, never more than 2 above the set before (the owner 13 Dec)
        // reps already fading today (e.g. 8 then 7): the aim is at most one above the last set and never above today's best
        // set; last time's number can't lift it past that either (the owner 16 Dec: "I do less than expected and the last set expects more")
        if (todayS.length >= 2 && r < todayS[0]) fadeCap = Math.min(r + 1, Math.max(...todayS));
      }
      const lastLast = lastS && lastS.sets.length && same(lastS.sets[lastS.sets.length - 1]) ? Number(lastS.sets[lastS.sets.length - 1].reps) + 1 : null;
      failAim = kgN != null ? Math.max(prevToday || 0, lastLast || 0) || null : null;
      if (failAim && fadeCap) failAim = Math.min(failAim, fadeCap);
      if (failAim && !(Number(hintReps) >= failAim)) hintReps = String(failAim);
    }

    // the aim card: the big number is today's target, the reason sits under it
    const body = co && co.kind === "bodyweight";
    const label = !co ? (lastS ? "Last time" : "First time") : co.guess && co.target != null ? "Starting guess" : co.target == null ? (body ? "Today" : "First time")
      : co.kind === "easy" ? (unwellOn(day) ? "Easy today, about" : "Easy week, about") : co.kind === "down" ? "Go a bit lighter, about" : /^stay/i.test(co.aim || "") ? "Stay at about" : "Aim for about";
    const big = co && co.scale === "bodyweight" ? "Bodyweight" : co && co.scale && co.target != null ? (co.scale === "assist" ? `${kgNum(co.target)} kg help` : `+${kgNum(co.target)} kg`)
      : co && co.target != null ? `${kgNum(co.target)} kg` : body ? "Bodyweight" : !co && lastS && lastS.sets[0].kg != null ? `${kgNum(Math.max(...lastS.sets.map((x) => x.kg || 0)))} kg` : !co && lastS ? "Bodyweight" : "Find a weight";
    const why = co ? (co.target == null && co.aim ? co.aim : co.last) : lastS ? L.setsText(L.cleanSets(lastS.sets)) : `Pick one you can do ${dash(range)} good reps with`;
    const aim = el("div", { class: "ph-aim" }, el("small", {}, label), el("b", {}, big), why ? el("p", {}, why) : null);

    // at most two coach lines
    const c = S.coach || {}, back = L.easeBack(S.gym, today());
    const lines = [];
    const tn = xe ? null : tiredNote(e.name, day) || (i === 0 && tiredOn(day) ? w.exercises.map((x) => tiredNote(x.name, day, true)).find(Boolean) : null);
    if (tn) lines.push(["coach", tn]);
    if (fb) lines.push(["flame", fb.note]);
    if (c.easy && day === today()) lines.push(["coach", `${c.easy.title}: ${c.easy.text}`]);
    else if (back && day === today()) lines.push(["coach", `First session back: you were ${back} last week, so half the sets, stop 3 reps short.`]);
    if (!xe && i === 0 && !w.exercises.some((x) => x.done && !X(x)) && c.primer && c.for === today()) lines.push(["flame", `First: ${c.primer}`]);
    if (co && co.warmup && !saved.length) lines.push(["flame", co.warmup]);
    if (smith && !saved.length) lines.unshift(["clock", "Plates added (kg, both sides). Don't count the bar."]);
    if (co && co.form && !saved.length) lines.push(["coach", co.form]);      // coach spec 2026-12-10: one form cue, before the first set
    if (!co) lines.push(["clock", `${dash(range)} reps · ${L.defaultCue ? L.defaultCue(e.name) : "stop with 1-2 left"}`]);   // no coach item (added or first time): still a rep aim
    if (co && (co.cue || co.effort) && !(failAim && L.failCue && L.failCue(`${co.cue || ""} ${co.effort || ""}`))) lines.push(["clock", L.noFail(e.name, co.cue || co.effort) + (uni ? ` · ${sideCue}` : "")]);   // the aim line already says "to failure"   // cue: the rep mindset (coach); rest sits in the line above
    else if (uni) lines.push(["clock", sideCue]);
    if (xe) {         // Coach C 16 Dec: an extra is light, 1-2 reps short, never to failure
      lines.length = 0; lines.push(["clock", `${dash(range)} reps · ${L.EXTRA_CUE}`]);
      if (uni) lines.push(["clock", sideCue]);
    }
    // (Coach C 22 Dec: the side line is now sideCue above, from the flagged side; co.side_note is no longer shown here)
    if (co && co.more_note && !saved.length) lines.unshift(["coach", co.more_note]);   
    if (failAim) lines.unshift(["coach", `Last set: at least ${failAim}, then keep going until a clean rep won't come.`]);   // Coach C 13 Dec: last time's failure set had reps left
    if (co && co.plateau_text && !saved.length) lines.unshift(["coach", co.plateau_text]);   // §17 plateau ladder: the step for today, first
    const coach = lines.length ? el("div", { class: "ph-clines" }, ...lines.slice(0, uni ? 3 : 2).map(([ic, t]) => el("p", {}, icon(ic), el("span", {}, t)))) : null;

    // sets (the owner, 2026-12-09): no "Log set" per set. Fill weight + reps and move to the next set row: that set counts.
    // Three rows by default; the bottom button finishes the exercise and goes back to the list.
    // a finished exercise (all planned sets logged) shows no new set row: reopening it must never add a set (the owner, 2026-12-09)
    const planned = plannedN;      // Not well: the coach says 2 sets
    const full = e.done && saved.length >= planned && !fb;
    const baseRows = full ? saved.length : Math.max(planned + (fb ? 1 : 0), saved.length + 1);
    const onBonus = !!fb && saved.length === planned;
    const total = baseRows + (live.extra || 0);
    const showCur = saved.length < total;
    // last set to failure (the owner, 2026-12-13): when the rep rule says so, the last set row is marked and its reps box
    // reads "12+" (go all out). Same flag as the rule line: the coach cue/effort, else the default cue. A finisher plan
    // (drop set / rest-pause) carries its own labels, so it is left alone. Adding a set moves the mark to the new last row.
    const failJ = !plan && L.failLift && L.failLift(e.name, co, checkOf(day), xe) ? total - 1 : -1;   // one source of truth (logic.js failLift)
    const failTag = (j, cur) => (j === failJ ? el("small", { class: "ph-fail" }, cur ? "to failure" : " · to failure") : null);
    const curFail = showCur && saved.length === failJ;
    const kg = el("input", { type: "text", "aria-label": `Set ${saved.length + 1} weight in kg`, value: d.kg != null ? d.kg : hintKg, placeholder: "–" });
    const reps = el("input", { type: "text", "aria-label": uni ? `${sideWord(weakK)} reps` : `Set ${saved.length + 1} reps`, value: d.reps != null ? d.reps : hintReps, placeholder: pl(saved.length) && pl(saved.length).reps == null ? "max" : curFail && range ? `${range[0]}+` : dash(range) });
    // spec §25: the second rep box (the stronger side); `reps` is the weaker side's
    const reps2 = uni ? el("input", { type: "text", "aria-label": `${sideWord(strongK)} reps`, value: d.reps2 != null ? d.reps2 : hintReps, placeholder: dash(range) }) : null;
    // rt: he typed or stepped this set's reps himself (a prefill he never touched doesn't count)
    const keep = (ev) => { const was = Draft.get(dkey) || {}, mine = !!(ev && (ev.target === reps || ev.target === reps2));
      Draft.set(dkey, { kg: kg.value, reps: reps.value, ...(reps2 ? { reps2: reps2.value } : {}), touched: 1, rt: mine || was.rt ? 1 : 0, rtAt: mine ? Date.now() : was.rtAt || null }); };
    kg.addEventListener("input", keep); reps.addEventListener("input", keep); if (reps2) reps2.addEventListener("input", keep);
    const oneOnly = () => uni && !!Draft.get(oneKey);
    // the typed sides as strings: {[weakK]: .., [strongK]: ..}; an empty box is left out
    const sidesTyped = () => ({ [weakK]: reps.value.trim(), [strongK]: reps2 ? reps2.value.trim() : "" });
    // assisted pull-up / dip (coach spec 2026-12-10): one scale, help -> bodyweight -> added. The label under the kg says
    // which; tap it to switch help / added (no minus typing). 0 or blank = bodyweight.
    const isSc = !!(L.isScale && L.isScale(e.name));
    const addKey = `added:${day}:${e.name.toLowerCase()}`;
    let added = isSc && (Draft.get(addKey) != null ? !!Draft.get(addKey) : e.done ? !!e.added : !!(co && co.scale === "added"));
    const unit = el("small", {}, "kg");
    const drawUnit = () => { if (isSc) unit.textContent = !(L.cleanKg(kg.value) > 0) ? "bodyweight" : added ? "kg added" : "kg help"; };
    // the unit is plain text: tapping anywhere on the box opens the pad; switching help / added is a button in the pad
    const flipAdded = () => { added = !added; Draft.set(addKey, added ? 1 : 0); drawUnit(); };
    // 18 Dec (the owner: "the stuff looks weird"): a two-word unit sits on two short lines ("kg" over "plates") so the weight box stays narrow
    const uTxt = oneArm ? "kg per arm" : oneLeg ? "kg per leg" : smith ? "kg plates" : /\bDB\b|dumbbell/i.test(e.name) ? "kg each" : "kg";
    const uRest = uTxt.slice(3);
    const unitBox = isSc ? unit : el("small", uRest ? { class: "two", "aria-label": uTxt } : {}, uRest ? "kg " : "kg", uRest ? el("br") : null, uRest || null);   // DB lifts: one dumbbell's weight (the owner, 16 Dec)
    kg.addEventListener("input", drawUnit); drawUnit();
    // one step is the exercise's own (Coach C, 2026-12-11): 5 kg on leg press, machine chest press and machine help,
    // 2 kg on small dumbbells and added weight on bodyweight moves, 2.5 kg otherwise. Any weight can still be typed.
    const kgStep = (base) => (isSc ? (added ? 2.5 : 5) : L.stepFor ? L.stepFor(e.name, base || 0) : 2.5);
    const step = (dir) => { const base = L.cleanKg(kg.value) ?? 0, to = kgTo ? kgTo(base, dir) : null; kg.value = String(to !== null ? to : Math.max(L.minKg ? L.minKg(e.name) : 0, Math.round((base + dir * kgStep(base)) * 100) / 100)); kg.dispatchEvent(new Event("input")); };
    // a logged bonus set makes it a top-set exercise, so the coach judges progress on set 1 (not the bonus weight)
    const store = (sets, st = style) => changeGym((g) => { L.gymActions.setSets(g, day, i, sets, isSc ? added : undefined); if (L.gymActions.setStyle) L.gymActions.setStyle(g, day, i, st); });
    const sideOk = (v) => L.cleanReps(v) !== null;
    const valid = () => kgOk(kg.value) && (!uni ? L.cleanReps(reps.value) !== null : oneOnly() ? sideOk(reps.value) || sideOk(reps2.value) : sideOk(reps.value) && sideOk(reps2.value));
    // commit the set you're on; quiet = don't nag when it isn't filled in
    const commit = async (quiet) => {
      if (!kgOk(kg.value)) { if (!quiet) { Pad.open(kg); toast("Type the weight like 42.5."); } return false; }
      if (!uni && L.cleanReps(reps.value) === null) { if (!quiet) { Pad.open(reps); toast(reps.value.trim() ? "Reps: a whole number, 1-50." : "Type the reps for this set."); } return false; }
      if (uni && !valid()) {
        if (!quiet) { const bad = !sideOk(reps.value) && !(oneOnly() && sideOk(reps2.value)) ? reps : reps2; Pad.open(bad); toast(bad.value.trim() ? "Reps: a whole number, 1-50." : `Type the ${sideWord(bad === reps ? weakK : strongK).toLowerCase()} reps, or tap One side only.`); }
        return false;
      }
      const sd = uni ? sidesTyped() : null;
      const one = uni ? { ...(sideOk(sd.l) ? { l: sd.l } : {}), ...(sideOk(sd.r) ? { r: sd.r } : {}) } : { reps: reps.value.trim() };
      // Coach C 18 Dec: set 1 of a lift never logged keeps the starting guess shown, so the coach can check (and tune) it
      const guessed = !saved.length && co && co.guess && co.guess.kg ? { guess: co.guess.kg, guess_from: co.guess.key } : {};
      const sets = [...saved.map(keepSet), { kg: kg.value.trim(), ...one, ...(failAim ? { aim: failAim } : {}), ...guessed, ...(uni && !saved.length ? { check: true } : {}) }];
      // the typed set is cleared only once it is queued (kept on this phone), never before
      const ok = await store(sets, onBonus ? "topset" : style);
      if (!ok) return false;
      Draft.clear(dkey); Draft.clear(oneKey);
      buzz(10);
      return true;
    };
    // rest (the owner, 2026-12-10): saving a set starts a quiet countdown; never blocks logging the next set early
    const restS = restOf(co, e.name);
    let logging = false;
    // auto: logged by leaving the pad after typing the reps. Coach C: the rest then counts from his last reps key
    // (a late close hands him no extra rest), and a short line says it was saved.
    const nextSet = async (focus, auto) => {
      if (logging) return;
      logging = true;
      const typedAt = auto ? (Draft.get(dkey) || {}).rtAt : null, from = typedAt && typedAt <= Date.now() ? typedAt : Date.now();
      const typedReps = uni ? null : L.cleanReps(reps.value);
      if (!(await commit(!!auto))) { logging = false; return; }
      // a lift moved under a host (B): a set logged while the host's rest runs adds 30 s to that rest (once per gap) and
      // starts no rest of its own; when the host's rest is over it rests like any lift
      const hostBusy = hostJ >= 0 && hostRestRunning(day, e.extra_of);
      const more = saved.length + 1 < total;
      const resting = !xe && more && !hostBusy;      // an extra never starts the rest timer
      // dynamic rest (Coach C 14 Dec): a big rep drop at the same weight, still in range, earns more rest; not after set 1.
      // Coach C 16 Dec: +30 s before the to-failure last set of a FAIL_SAFE lift when reps dropped today at that weight.
      const nowSets = ((((S.gym.workouts || {})[day] || {}).exercises || [])[i] || {}).sets || [];
      const mainLift = !!(co && co.day);
      const parts = resting && nowSets.length >= 2 && L.restParts
        ? [L.dropPart(e.name, nowSets[nowSets.length - 2], nowSets[nowSets.length - 1], range, mainLift),
          failJ >= 0 && saved.length + 1 === failJ ? L.failPart(e.name, nowSets) : null].filter(Boolean) : [];
      const dyn = parts.length ? L.restParts(e.name, restS, mainLift, parts) : null;
      const restNow = dyn ? dyn.rest : restS, left = Math.round((from + restNow * 1000 - Date.now()) / 1000);
      if (hostBusy) bumpHostRest(day, e.extra_of);
      else if (resting) Draft.set(`rest:${day}`, { name: e.name, from, until: from + restNow * 1000, set: saved.length + 2, base: restS, main: mainLift,
        ...(dyn ? { extra: dyn.text, parts } : {}) });
      else if (!xe && !more) {
        // Coach C 2026-12-13 (the owner: no rest timer between lifts): after the last set, the rest runs toward the next
        // exercise not done yet, at that exercise's own rest (its first set gets full rest; setup happens inside it)
        const nxE = w.exercises.slice(i + 1).find((x) => !X(x) && !x.done) || w.exercises.slice(0, i).find((x) => !X(x) && !x.done);
        if (nxE) {
          const nxCo = coachFor(nxE.name, day) || Draft.get(`swap:${day}:${nxE.name.toLowerCase()}`);
          const nxS0 = restOf(nxCo, nxE.name);
          // Coach C 14 Dec: a hard lift (failure last set or a 25% rep drop) followed by the same main muscle: +1:00
          const btw = L.extraBetween ? L.extraBetween(e.name, nowSets, failJ >= 0 && !uni, nxE.name, nxS0, !!(nxCo && nxCo.day)) : null;
          const nxS = btw ? btw.rest : nxS0;
          Draft.set(`rest:${day}`, { name: nxE.name, from, until: from + nxS * 1000, set: 1, ...(btw ? { extra: btw.text } : {}) });
        }
      }
      Pad.close();                       // logged: the pad steps aside for the rest ring
      if (live) live.justSaved = e.name.toLowerCase();     // the redraw may explain what changed for the next set
      drawSession();
      if (auto) toast(`Set ${saved.length + 1} saved${resting && left > 0 ? ` · rest ${L.restText(restNow)}` : ""}`);
      // the ping for this rest; after the last set there is no rest, so a pending ping is dropped
      // safety net (Coach C 13 Dec, the owner): the to-failure last set logged at exactly the suggested reps may have
      // stopped at the number, not at failure: one quick question; "had reps left" marks it and next time says so
      if (!xe && !more && !uni && typedReps != null && String(typedReps) === hintReps && !plan && L.failLift && L.failLift(e.name, co, checkOf(day))) {
        let closeQ;
        const mark = async () => {
          closeQ();
          const cur = (((S.gym.workouts || {})[day] || {}).exercises || [])[i];
          const sets = ((cur && cur.sets) || []).map(keepSet);
          if (sets.length) { sets[sets.length - 1].more = true; if (await store(sets)) toast("Noted. Next time, keep going on the last set until you can't do one more."); }
        };
        closeQ = sheet("Was the last set to failure?", `You did exactly ${typedReps}, the number shown. This set should end when you can't do one more clean rep.`,
          el("div", { class: "ph-acts" },
            el("button", { class: "ghost", onclick: mark }, "No, I had reps left"),
            el("button", { class: "primary", onclick: () => closeQ() }, "Yes, I couldn't do another")));
      }
      if (restVia() === "shortcut") { if (resting && left > 0 && !document.hidden && restAlertOn()) pingShortcut(left); }   // the countdown lives in Draft, so the trip to Shortcuts loses nothing
      else if (!xe) syncRestPing(day);
    };
    const setNo = saved.length + 1;
    // The owner, 2026-12-11: he types the reps and forgets the next step, so the set wasn't saved and no rest started.
    // Typing the reps is the set: once he has typed them, leaving the pad any way (Log set, hide, a tap elsewhere,
    // locking the phone) logs the set and starts the rest. A prefilled set he never touched is not logged by leaving.
    const leftPad = (to) => { if (to !== kg && to !== reps && to !== reps2 && (Draft.get(dkey) || {}).rt && valid()) nextSet(null, true); };
    Pad.bind(kg, { kind: "kg", title: smith ? `Set ${setNo} · Plates added (kg, both sides)` : `Set ${setNo} · Weight`, step: kgStep, to: kgTo,
      extra: isSc ? { label: () => (added ? "Switch to help" : "Switch to added weight"), tap: flipAdded } : null, min: L.minKg ? L.minKg(e.name) : 0, nextLabel: "Go to reps", next: () => Pad.open(reps), leave: leftPad });
    Pad.bind(reps, { kind: "reps", title: uni ? `Set ${setNo} · ${sideWord(weakK)} reps` : `Set ${setNo} · Reps${perSide}`, seed: range ? range[0] : null, nextLabel: uni ? `${sideWord(strongK)} reps` : "Log set", next: () => (uni ? Pad.open(reps2) : nextSet()), leave: leftPad });
    if (reps2) Pad.bind(reps2, { kind: "reps", title: `Set ${setNo} · ${sideWord(strongK)} reps`, seed: range ? range[0] : null, nextLabel: "Log set", next: () => nextSet(), leave: leftPad });
    const undo = async (j) => {
      const before = saved.map(keepSet);
      const sets = before.filter((_, k) => k !== j);
      await store(sets);
      toast(`Set ${j + 1} deleted.`);                     // The owner: an "Are you sure?" first, no Undo
      drawSession();
    };
    const fmt = (s) => (s.l != null || s.r != null ? L.setsText([s]) : `${s.kg != null ? `${kgNum(s.kg)} kg` : "BW"}${s.reps != null ? ` × ${s.reps}` : ""}`);
    const later = [];
    for (let j = saved.length + 1; j < total; j++) {
      const hk = pl(j) && pl(j).kg != null ? str(L.planKg ? L.planKg(e.name, pl(j), saved) : pl(j).kg) : hintKg, hr = pl(j) ? (pl(j).reps == null ? "max" : String(pl(j).reps)) : hintReps;
      const go2 = (what) => (ev) => { ev.preventDefault(); nextSet(what); };
      const fj = j === failJ, pr = fj && hr && hr !== "max" ? `${hr}+` : hr;   // "12+" on the to-failure set
      const wrow = el("div", { class: `ph-set wait${fj ? " fail" : ""}`, "data-del": "Delete" }, el("span", {}, `Set ${j + 1}`, failTag(j), pl(j) && pl(j).label ? el("small", { class: "ph-tag" }, pl(j).label) : null),
        el("button", { class: "ph-wait", "aria-label": `Set ${j + 1}${fj ? ", to failure" : ""}: start it (saves set ${saved.length + 1})`, onclick: go2("kg") },
          el("b", {}, hk ? `${hk} kg` : "– kg"), el("b", {}, uni ? (hr ? `× ${pr} · ${pr}` : "× – · –") : hr ? `× ${pr}` : "× –")));
      // a set added by mistake: swipe it away
      later.push(j >= baseRows && live.extra > 0 ? swipeDelete(wrow, () => { live.extra = Math.max(0, live.extra - 1); drawSession(); }) : wrow);
    }
    // a logged set stays editable (the owner, 2026-12-09: changing set 1's reps must stick). Saves when you leave the field;
    // clearing both fields removes the set (with Undo).
    function doneRow(s, j) {
      const k0 = s.kg != null ? String(+s.kg) : "", sv = (key) => (uni ? (s[key] != null ? String(s[key]) : s.l == null && s.r == null && s.reps != null ? String(s.reps) : "") : ""),
        r0 = uni ? sv(weakK) : s.reps != null ? String(s.reps) : "", q0 = uni ? sv(strongK) : "";
      const k = el("input", { type: "text", "aria-label": `Set ${j + 1} weight in kg`, value: k0, placeholder: "Bodyweight" });
      const r = el("input", { type: "text", "aria-label": uni ? `Set ${j + 1} ${sideWord(weakK).toLowerCase()} reps` : `Set ${j + 1} reps`, value: r0, placeholder: "reps" });
      const r2 = uni ? el("input", { type: "text", "aria-label": `Set ${j + 1} ${sideWord(strongK).toLowerCase()} reps`, value: q0, placeholder: "reps" }) : null;
      // saves when the pad leaves this row (Done, another row, or a tap elsewhere)
      const save = async () => {
        const kv = k.value.trim(), rv = r.value.trim(), qv = r2 ? r2.value.trim() : "";
        if (kv === k0 && rv === r0 && qv === q0) return;
        if (!kv && !rv && !qv) { k.value = k0; r.value = r0; if (r2) r2.value = q0; return confirmSheet(`Delete set ${j + 1}?`, fmt(s), "Delete", () => undo(j), "Keep this set"); }
        if (kv && !kgOk(kv)) { k.value = k0; return toast("Type the weight like 42.5."); }
        if (uni ? (!rv && !qv) || (rv && L.cleanReps(rv) === null) || (qv && L.cleanReps(qv) === null) : L.cleanReps(rv) === null) { r.value = r0; if (r2) r2.value = q0; return toast("Reps: a whole number, 1-50."); }
        const typed = uni ? { [weakK]: rv, [strongK]: qv } : null;
        const sets = saved.map((x, q) => (q === j ? { kg: L.cleanKg(kv) != null ? kv : null, ...(uni ? { ...(typed.l ? { l: typed.l } : {}), ...(typed.r ? { r: typed.r } : {}) } : { reps: rv }) } : keepSet(x)));
        await store(sets);
        if (live && live.i === i) drawSession();
      };
      Pad.bind(k, { kind: "kg", title: `Set ${j + 1} · Weight`, step: kgStep, to: kgTo, nextLabel: "Go to reps", next: () => Pad.open(r), leave: (to) => { if (to !== r) save(); } });
      Pad.bind(r, { kind: "reps", title: uni ? `Set ${j + 1} · ${sideWord(weakK)} reps` : `Set ${j + 1} · Reps${perSide}`, seed: range ? range[0] : null, nextLabel: uni ? `${sideWord(strongK)} reps` : "Save set", next: () => (r2 ? Pad.open(r2) : Pad.close()), leave: (to) => { if (to !== k && to !== r2) save(); } });
      if (r2) Pad.bind(r2, { kind: "reps", title: `Set ${j + 1} · ${sideWord(strongK)} reps`, seed: range ? range[0] : null, nextLabel: "Save set", next: () => Pad.close(), leave: (to) => { if (to !== k && to !== r) save(); } });
      return swipeDelete(el("div", { class: "ph-set done", "data-del": "Delete" }, el("i", {}, icon("check")), el("span", {}, `Set ${j + 1}`),
        el("label", { class: "ph-dkg" }, k, el("small", {}, "kg")), el("small", { class: "ph-x2" }, "×"), ...lrOrder([el("label", { class: "ph-dreps" }, r), r2 ? el("label", { class: "ph-dreps" }, r2) : null])), () =>
        confirmSheet(`Delete set ${j + 1}?`, fmt(s), "Delete", () => undo(j), "Keep this set"));
    }
    // the style, once per exercise; optional: tap for straight sets any time before the last set
    const styleChip = plan && saved.length < total ? el("button", { class: "ph-style", onclick: () => confirmSheet("Straight sets instead?", "Same weight and reps goal on every set.", "Straight sets",
      async () => { Draft.set(styleKey, "straight"); if (saved.length) await changeGym((g) => L.gymActions.setStyle(g, day, i, "straight")); drawSession(); }, "Keep current style") },
      el("b", {}, plan.title), plan.line ? el("small", {}, plan.line) : null) : null;
    const setCard = el("div", { class: "ph-sets" },
      ...saved.map((s, j) => doneRow(s, j)),
      !showCur ? null : el("div", { class: `ph-set cur${uni ? " uni" : ""}${curFail ? " fail" : ""}` }, el("span", {}, `Set ${saved.length + 1}`, failTag(saved.length, true), pl(saved.length) && pl(saved.length).label ? el("small", { class: "ph-tag" }, pl(saved.length).label) : null),
        el("button", { class: "ph-step", "aria-label": "Lower the weight one step", onclick: () => step(-1) }, icon("minus")),
        el("label", { class: isSc ? "ph-kg sc" : "ph-kg" }, light && d.kg == null ? el("i", { class: "ph-up" }, "↑") : heavy && d.kg == null ? el("i", { class: "ph-up" }, "↓") : null, kg, unitBox),
        el("button", { class: "ph-step", "aria-label": "Raise the weight one step", onclick: () => step(1) }, icon("plus")),
        ...lrOrder([el("label", { class: `ph-reps${flagK ? " weak" : ""}` }, reps, uni ? el("small", {}, flagK ? `${sideWord(weakK)} · first` : sideWord(weakK)) : null, curFail ? el("i", { class: "ph-plus", "aria-hidden": "true" }, "+") : null),
          reps2 ? el("label", { class: "ph-reps" }, reps2, el("small", {}, sideWord(strongK)), curFail ? el("i", { class: "ph-plus", "aria-hidden": "true" }, "+") : null) : null])),
      !showCur || !uni ? null : el("button", { class: `ghost ph-oneside${oneOnly() ? " on" : ""}`, "aria-pressed": String(oneOnly()),
        onclick: () => { Draft.set(oneKey, oneOnly() ? 0 : 1); tint(); drawSession(); } }, "One side only"),
      ...later,
      el("div", { class: "ph-addrow" },
        el("button", { class: "ph-addset", onclick: () => { live.extra = (live.extra || 0) + 1; drawSession(); } }, icon("plus"), "Add set"),
        // the only way in to an extra (not advertised anywhere else): quiet grey text, same row as Add set
        xe || e.extra_of ? null : el("button", { class: "ph-addextra", "aria-label": "Add an extra exercise in this rest", onclick: () => extraPicker(day, e.name, (n) => takeExtra(day, e.name, n, go)) }, icon("plus"), "Extra")));
    const onLast = saved.length + 1 >= total;
    const finishEx = async () => {
      // the set you're on counts if you filled it in (or it's the last one); a prefilled set you never touched doesn't
      const empty = !kg.value.trim() && !reps.value.trim();
      if (showCur && !empty && (onLast || d.touched) && !(onBonus && !(Draft.get(dkey) || {}).touched) && !(await commit(!onLast)) && onLast) return;   // last set half filled: say what's missing
      const wNow = (S.gym.workouts || {})[day], eNow = wNow && wNow.exercises[i];
      if (eNow && eNow.done) { Draft.set(`last:${day}`, eNow.name); Draft.set(`fin:${day}:${eNow.name.toLowerCase()}`, 1); }
      if (live) { live.extra = 0; Draft.clear(dkey); live.i = hostJ >= 0 ? hostJ : -1; live.scrollNext = hostJ < 0; drawSession(); }
    };
    const tint = () => { const b = node.querySelector(".ph-logset"); if (b) { const on = valid(); b.classList.toggle("primary", on); b.classList.toggle("ghost", !on); } };
    kg.addEventListener("input", tint); reps.addEventListener("input", tint);
    live.focus = null;
    // what comes next
    const nxJ = liftJ.find((k) => k > i), nx = nxJ != null ? w.exercises[nxJ] : null, nt = nx && (coachFor(nx.name, day) || Draft.get(`swap:${day}:${nx.name.toLowerCase()}`));
    const next = nx ? el("button", { class: "ph-next", onclick: () => go(nxJ) }, `Next exercise: ${shortEx(nx.name)}${nt && nt.target != null ? ` · ${nt.scale ? kgWords(nt.scale, nt.target) : `${kgNum(nt.target)} kg`}` : ""}`)
      : finPlan() && !unwellOn(day) && !w.cardio.some((x) => x.when === "end") ? el("button", { class: "ph-next", onclick: () => { live.i = -1; drawSession(); } }, `Next: cardio finisher (Stairmaster, ${finPlan().kcal} kcal at level ${finPlan().level})`)
        : el("button", { class: "ph-next", onclick: () => finish(day) }, "Last exercise done: finish session");

    const noteSheet = () => {
      const lastN = L.lastNote(S.gym, e.name, day), dflt = !e.note && !lastN && L.defaultNote ? L.defaultNote(e.name) : null;
      const ta = el("textarea", { rows: 3, placeholder: "Bar holder height, seat, grip …", "aria-label": "Note for next time" }, e.note || (lastN ? lastN.note : dflt || ""));
      let close;
      close = sheet(`Note · ${shortEx(e.name)}`, lastN && !e.note ? `From ${dayName(lastN.date)}` : dflt ? "Suggested setup" : "",
        el("div", { class: "field" }, ta),
        el("div", { class: "row end" }, el("button", { class: "ghost", onclick: () => close() }, "Cancel"),
          el("button", { class: "primary", onclick: async () => { close(); await changeGym((g) => L.gymActions.setNote(g, day, i, ta.value), "Note saved."); drawSession(); } }, "Save")));
    };
    // Note and Remove sit behind "···" beside Swap; + Exercise and Cardio live on the list only (the owner, 2026-12-11:
    // the lift screen must fit an iPhone 13 mini without scrolling)
    // the note is one tap away (the owner, 2026-12-11): a Note button beside Swap, and the note itself shown under the cue
    // 2026-12-13 (the owner: the buttons took a row each): the tools are one compact chip row, short labels, full names in aria-label
    // 2026-12-18 (the owner: "there used to be a small card showing my note"): the card also shows the last session's
    // note (seat, rack height) when today's has none; before, a note only showed in the session it was typed in
    const pastN = e.note ? null : L.lastNote(S.gym, e.name, day);
    const moreBtn = el("button", { class: `ph-swap ph-notebtn${e.note || pastN ? " on" : ""}`, "aria-label": "Note for next time", title: "Note for next time", onclick: noteSheet }, icon("pencil"), "Note");
    const noteLine = e.note ? el("button", { class: "ph-noteline", onclick: noteSheet }, e.note)
      : pastN ? el("button", { class: "ph-noteline", onclick: noteSheet }, pastN.note)   // no date (the owner, 18 Dec)
      : L.defaultNote && L.defaultNote(e.name) ? el("button", { class: "ph-noteline", onclick: noteSheet }, L.defaultNote(e.name)) : null;

    // the rest countdown: a donut ring beside Finish exercise that empties as the rest runs out (the owner, 2026-12-11);
    // mint "Go" at zero, one short buzz; gone after the last set
    const rs = Draft.get(`rest:${day}`);
    let restChip = null;
    clearInterval(live.restTimer);
    clearInterval(live.setupTimer);
    Pad.rest("");
    const ringOn = rs && (rs.name === e.name || (hostJ >= 0 && rs.name === e.extra_of));     // a moved lift's page shows its host's rest
    if (ringOn && showCur && Date.now() - rs.until < 60000) {
      const NS = "http://www.w3.org/2000/svg", R = 26, C = 2 * Math.PI * R;
      const svg = document.createElementNS(NS, "svg"); svg.setAttribute("viewBox", "0 0 64 64");
      const mk = (cls) => { const c = document.createElementNS(NS, "circle"); c.setAttribute("cx", "32"); c.setAttribute("cy", "32"); c.setAttribute("r", String(R)); c.setAttribute("class", cls); svg.append(c); return c; };
      mk("bg"); const arc = mk("arc"); arc.setAttribute("stroke-dasharray", String(C));
      const word = rs.setup ? "Set up" : "Rest";
      const txt = el("b", {}), cap = el("small", {}, word);
      restChip = el("div", { class: "ph-ring", role: "timer", "aria-live": "off", "aria-label": rs.setup ? `Set-up time left for ${shortEx(e.name)}` : "Rest time left" }, svg, el("span", {}, txt, cap));
      const total = Math.max(1, (rs.until - (rs.from || rs.until - restS * 1000)) / 1000);
      const tick = () => {
        const left = Math.ceil((rs.until - Date.now()) / 1000);
        if (left > 0) {
          txt.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`; cap.textContent = word; Pad.rest(rs.setup ? `Set up for ${shortEx(e.name)}: ${txt.textContent}` : `Rest left ${txt.textContent}`);
          arc.setAttribute("stroke-dashoffset", String(C * (1 - Math.min(1, left / total)))); restChip.classList.remove("go"); return;
        }
        // 14 Dec (the owner: "Rest Done is obscured"): a check + a small caption, always inside the ring
        txt.replaceChildren(icon("check")); cap.textContent = rs.setup ? "Go" : "Rested";   // "Rest over" didn't fit the 76 px ring (the owner 16 Dec)
        Pad.rest(rs.setup ? "Set-up time over" : "Rest over"); arc.setAttribute("stroke-dashoffset", "0"); restChip.classList.add("go");
        if (!rs.buzzed) { rs.buzzed = 1; Draft.set(`rest:${day}`, rs); buzz(60); }
        clearInterval(live && live.restTimer);
      };
      tick();
      live.restTimer = setInterval(tick, 1000);
    } else if (rs && rs.name === e.name && !showCur) Draft.clear(`rest:${day}`);

    node.replaceChildren(top, segs, el("div", { class: "ph-s-body" },
      el("p", { class: "ph-over" }, xe ? `Extra on its own · ${dash(range)} reps${perSide}` : hostJ >= 0 ? `Extra with ${shortEx(e.extra_of)}${range ? ` · ${dash(range)} reps${perSide}` : ""} · Rest ${L.restText(restS)}` : `Exercise ${rank + 1} of ${n}${co && co.day && range ? ` · ${cap1(co.day)} ${dash(range)}` : range ? ` · ${dash(range)} reps${perSide}` : ""} · Rest ${L.restText(restS)}`),
      ringOn && rs.extra && showCur && rs.until > Date.now() ? el("p", { class: "ph-over ph-rest-extra" }, rs.extra) : null,
      el("div", { class: "ph-s-name" }, el("h1", {}, shortEx(e.name)), el("div", { class: "ph-s-tools" },
        window.openLift ? el("button", { class: "ph-swap ph-how", "aria-label": "How to do it & your stats", title: "How to do it & your stats", onclick: () => openLift(e.name) }, "How-to & stats") : null,
        L.canOneArm && L.canOneArm(e.name) ? el("button", { class: `ph-swap ph-arm${oneArm ? " on" : ""}`, "aria-pressed": String(oneArm),
          "aria-label": oneArm ? "Logging weight for one arm" : "Logging weight for both arms", title: oneArm ? "Logging weight for one arm" : "Logging weight for both arms",
          onclick: async () => { let nn = null; if (await changeGym((g) => { nn = L.gymActions.toggleOneArm(g, day, i); }) && nn) { buzz(10); drawSession(); } } }, oneArm ? "Arms: one" : "Arms: both") : null,
        L.canOneLeg && L.canOneLeg(e.name) ? el("button", { class: `ph-swap ph-arm${oneLeg ? " on" : ""}`, "aria-pressed": String(oneLeg),
          "aria-label": oneLeg ? "Logging weight for one leg" : "Logging weight for both legs", title: oneLeg ? "Logging weight for one leg" : "Logging weight for both legs",
          onclick: async () => { let nn = null; if (await changeGym((g) => { nn = L.gymActions.toggleOneLeg(g, day, i); }) && nn) { buzz(10); drawSession(); } } }, oneLeg ? "Legs: one" : "Legs: both") : null,
        // coach spec §9d: "Cable | Z-bar" for forearm moves 2 and 3, before the first set; remembered for next time
        L.twinOf && L.twinOf(e.name) && !saved.length ? el("div", { class: "ph-seg2", role: "group", "aria-label": "Cable or Z-bar" },
          ...[["Cable", !L.isZbar(e.name)], ["Z-bar", L.isZbar(e.name)]].map(([t, on]) => el("button", { class: `ph-swap ph-arm${on ? " on" : ""}`, "aria-pressed": String(on),
            onclick: on ? null : async () => { let nn = null; if (await changeGym((g) => { nn = L.gymActions.toggleTwin(g, day, i); }) && nn) { buzz(10); drawSession(); } } }, t))) : null,
        el("button", { class: "ph-swap", "aria-label": saved.length ? "Swap remaining sets" : "Swap exercise", title: saved.length ? "Swap remaining sets" : "Swap exercise",
          onclick: () => swap(day, i, co, saved.length > 0) }, icon("swap"), "Swap"), moreBtn)),
      aim, coach, noteLine, styleChip, setCard, xe || e.extra_of ? null : extrasBlock(day, w, i, e),
      hostJ >= 0 ? el("button", { class: "ph-text ph-ownlift", onclick: async () => { let ix = -1; if (await changeGym((g) => { ix = L.gymActions.doOwnLift(g, day, i); }) && ix >= 0) { go(ix); } } }, "Do as its own lift") : null, light && showCur && !d.touched ? el("p", { class: "ph-light" }, el("i", { class: "ph-up" }, "↑"), light.text) : heavy && showCur && !d.touched ? el("p", { class: "ph-light" }, el("i", { class: "ph-up" }, "↓"), heavy.text)
        : heavy && !showCur && heavy.add !== 0 ? el("p", { class: "ph-light" }, el("i", { class: "ph-up" }, "↓"), `${heavy.text.split(":")[0]} · Next time: ${heavy.text.split(": ").slice(1).join(": ").replace(/ next set$/, "")}`) : null),
      el("div", { class: `ph-s-foot${restChip ? " ph-foot-ring" : ""}` }, restChip,
        // The owner, 2026-12-11: a clear Log button that saves the set and starts the rest. It shows while a set is open;
        // once the sets are in it becomes Finish exercise ("List" leaves early).
        showCur ? el("button", { class: `wide ph-log ph-logset ${valid() && L.cleanReps(reps.value) !== null ? "primary" : "ghost"}`, onclick: () => nextSet() }, `Log set ${saved.length + 1}`)
          : el("button", { class: "wide ph-log primary", onclick: finishEx }, "Finish exercise")));
    Pad.sync(node);
    if (live.justSaved === e.name.toLowerCase()) {
      live.justSaved = null;
      if (showCur) changeSheet(day, e.name, changeWhy({ light, heavy, evenK, lastLR, failAim, range, oneLeg: perLeg, failFrom: saved.length && L.cleanKg(hintKg) === Number(saved[saved.length - 1].kg) ? "today" : "last" }));
    }
  }

  // Coach C 14 Dec (the owner: "when the sets adapt mid session I need a pop up to tell me what happened and why"): one sheet
  // when the app changes the next set's numbers. Reasons: even out sides, too heavy, too light, the to-failure aim.
  // Once per lift, per reason, per session; the inline line keeps saying it after the sheet closes.
  // Coach C 15 Dec: the to-failure aim sheet shows once per SESSION (any lift); the other lifts get the inline line only.
  function evenOutSide(l, r) {
    if (!(l >= 0) || !(r >= 0)) return null;
    const hi = Math.max(l, r), gap = hi - Math.min(l, r);
    return gap >= 3 && gap >= 0.15 * hi ? (l < r ? "l" : "r") : null;
  }
  function changeWhy(o) {
    const lr = o.range && o.range.length > 1 ? `${o.range[0]}–${o.range[1]}` : null;
    if (o.heavy) {
      const floor = o.heavy.add === 0;
      return { key: "heavy", title: floor ? "This is the lightest weight here" : "Next set goes lighter",
        // The owner 16 Dec: "Too heavy: only 5 reps. Next set: 30 kg so you can get in 8 reps."
        lines: [`Too heavy: only ${(/(\d+) reps?/.exec(o.heavy.text) || [, "a few"])[1]} reps.`,
          floor ? "Keep 5 kg and take the reps you get, or switch to one arm." : `Next set: ${o.heavy.text.split(": ").slice(1).join(": ").replace(/ next set$/, "")}${o.range ? ` so you can get in ${o.range[0]} reps` : ""}.`] };
    }
    if (o.light) {
      const reps = parseInt(o.light.text, 10);
      return { key: "light", title: "Next set goes heavier",
        lines: [`${reps} reps${lr ? ` went past your ${lr} range` : " is more than planned"}, so the weight is too light.`,
          /assistance|bodyweight/.test(o.light.text) ? `Next set: ${o.light.text.split(": ").slice(1).join(": ")}.`
            : `Next set: ${L.weightText ? L.weightText(o.light.kg) : `${o.light.kg} kg`}, ${o.light.add} kg more.`] };
    }
    if (o.evenK) {
      const w = o.evenK === "l" ? "left" : "right", st = w === "left" ? "right" : "left", limb = o.oneLeg ? "leg" : "arm";
      return { key: "sides", title: "Even out your sides",
        lines: [`${w[0].toUpperCase()}${w.slice(1)} ${limb} was ${Math.abs(o.lastLR.l - o.lastLR.r)} reps behind.`,   // The owner 16 Dec: simple, says why
          `Next set: ${w} first, then match it with the ${st} to even them out.`] };
    }
    if (o.failAim) {
      return { key: "fail", title: "Last set: go to failure",
        lines: ["This is the last set. Keep going until you can't do one more clean rep.",
          `Aim for at least ${o.failAim} reps${o.failFrom === "today" ? ", worked out from your sets today" : ", one more than last time"}.`] };
    }
    return null;
  }
  function changeSheet(day, name, why) {
    if (!why) return;
    const k = why.key === "fail" ? `why:${day}:fail` : `why:${day}:${name.toLowerCase()}:${why.key}`;
    if (Draft.get(k)) return;                       // once per lift, per reason, per session
    Draft.set(k, 1);
    let close;
    close = sheet(why.title, null, ...why.lines.map((t) => el("p", { class: "sub" }, t)),
      el("button", { class: "primary wide", onclick: () => close() }, "Got it"));
  }

  async function addEx(day, name) {
    let j = -1;
    if (await changeGym((g) => { j = L.gymActions.addExercise(g, day, { name }); }) && live && j >= 0) { live.i = j; drawSession(); }
  }

  // Swap: the same suggestions and weight conversion as before (L.swapsFor); the pick opens straight in the session
  function swap(day, index, co, mid) {   // mid: sets already logged, so the substitute takes the rest (logic.js)
    const e = (((S.gym.workouts || {})[day] || {}).exercises || [])[index];
    if (!e) return;
    const tgt = co && co.target != null ? co.target : null;
    const range = co && Array.isArray(co.range) ? co.range : repRange(e.name);
    const opts = L.swapsFor(S.gym, L.baseName ? L.baseName(e.name) : e.name, tgt, day);
    const each = (n) => (/\bdb\b|dumbbell/i.test(n) ? " each hand" : "");
    let close;
    const go = async (n, kg, from) => {
      close();
      let j = index;
      if (!(await changeGym((g) => { j = L.gymActions.swapExercise(g, day, index, n); }, `Swapped: ${shortEx(e.name)} → ${shortEx(n)}.`))) return;
      if (kg != null && !coachFor(n, day))
        Draft.set(`swap:${day}:${n.toLowerCase()}`, { target: kg, range, aim: `Aim for ${L.weightText(kg)}${each(n)}`,
          last: from === "history" ? "Your last weight on this one" : `Swapped in for ${shortEx(e.name)}${tgt != null ? ` (${L.weightText(tgt)})` : ""}`,
          effort: co && L.noFail(n, co.effort), rest: co && co.rest });
      if (live) { live.i = j; drawSession(); }
    };
    const sub = (o) => [o.kg != null ? `${L.weightText(o.kg)}${each(o.name)}${o.from === "history" ? " (your last)" : ""}`
      : `find a weight for ${dash(range)} reps`, o.why].join(" · ");
    const body = el("div", {},
      opts.length ? el("div", { class: "ph-tile ph-opts" }, ...opts.map((o) => el("button", { onclick: () => go(o.name, o.kg, o.from) }, el("b", {}, o.name), el("small", {}, sub(o)))))
        : el("p", { class: "ph-none" }, "No suggestions for this one yet. Pick anything that works the same muscles."),
      el("div", { class: "ph-sh-foot" },
        el("button", { class: "ph-text fin", onclick: () => { close(); pickExercise(day, S.gym.sessions[day] || [], (n) => go(n, null, "new")); } }, "Something else…"),
        el("button", { class: "ph-text", onclick: () => close() }, "Back")));
    close = sheet(mid ? `Swap remaining sets of ${shortEx(e.name)}` : `Swap ${shortEx(e.name)}`,
      mid ? `Your logged sets stay on ${shortEx(e.name)}.` : "Busy? These train the same muscles. Tap one to log it instead.", body);
  }

  function endSheet(day) {
    const w = (S.gym.workouts || {})[day], any = w && (w.exercises.some((e) => e.done) || w.cardio.length);
    let close;
    close = sheet("End session?", any ? "What you logged so far is saved either way." : "Nothing is logged yet.",
      el("div", { class: "ph-acts" },
        el("button", { class: "ghost", onclick: () => { close(); closeSession(); render(); } }, "Leave and continue later (sets are kept)"),
        any ? el("button", { class: "ghost", onclick: () => { close(); finish(day, true); } }, "Finish with what's logged")
          : el("button", { class: "ghost danger", onclick: () => { close(); closeSession(); changeGym((g) => L.gymActions.markDone(g, day, false), "Session discarded."); } }, "Discard this session"),
        el("button", { class: "primary", onclick: () => close() }, "Keep going")));
  }

  async function finish(day, sure) {
    const w = (S.gym.workouts || {})[day];
    if (!w) return;
    const lifts = w.exercises.filter((e) => !L.isExtra(e)), todo = lifts.filter((e) => !e.done).length, planned = lifts.length;   // extras are not lifts
    const done = async (early) => {
      const ms = Date.now() - startedAt(day);
      if (!(await changeGym((g) => L.gymActions.finishWorkout(g, day, early)))) return;
      Draft.clear(`session:${day}:started`);
      closeSession();
      buzz([20, 40, 30]);
      summary(day, planned, ms);
    };
    if (todo && checkOf(day) !== "unwell") earlySheet(day, todo, done);     // spec 24: why are you stopping early?
    else done();
  }

  // spec 24 (Coach C, 13 Dec 2026): "Why are you stopping early?" Tap an answer = answer, then finish. "Something hurt" asks what.
  function earlySheet(day, todo, done) {
    const w = (S.gym.workouts || {})[day];
    let close;
    const go = (early) => { close(); done(early); };
    const step1 = () => {
      close = sheet("Finish session early?", `${todo} exercise${todo === 1 ? "" : "s"} not started will be left out. Why are you stopping?`,
        el("div", { class: "ph-acts" },
          ...[["time", "Out of time"], ["tired", "Tired"], ["sick", "Feeling sick"]].map(([why, label]) => el("button", { class: "ghost", onclick: () => go({ why }) }, label)),
          el("button", { class: "ghost", onclick: () => { close(); step2(); } }, "Something hurt"),
          el("button", { class: "ghost", onclick: () => go({ why: "busy" }) }, "Machine was taken"),
          el("button", { class: "ph-text", onclick: () => go(null) }, "Finish without saying"),
          el("button", { class: "primary", onclick: () => close() }, "Keep going")));
    };
    const step2 = () => {
      let lift = null, where = null, side = null;
      const row = (label, items, get, set, optional) => {
        const box = el("div", { class: "chips", role: "group", "aria-label": label, style: "gap: 8px; margin-bottom: 12px" });
        const draw = () => box.replaceChildren(...items.map(([v, t]) => el("button", { class: `tog${get() === v ? " on" : ""}`, "aria-pressed": String(get() === v),
          onclick: () => { set(optional && get() === v ? null : v); draw(); upd(); } }, t)));
        draw();
        return el("div", {}, el("p", { class: "hint" }, label), box);
      };
      const save = el("button", { class: "primary", disabled: true, onclick: () => go({ why: "hurt", lift, where, side }) }, "Save and finish");
      const upd = () => { save.disabled = !(lift && where); };
      const cap = (x) => x.charAt(0).toUpperCase() + x.slice(1);
      close = sheet("What hurt?", "Coach C holds that lift's weight next time and checks in.",
        row("Which exercise?", (w ? w.exercises : []).filter((x) => !L.isExtra(x)).map((x) => [x.name, shortEx(x.name)]), () => lift, (v) => { lift = v; }),
        row("Where?", L.EARLY_WHERE.map((x) => [x, cap(x)]), () => where, (v) => { where = v; }),
        row("Side (optional)", L.EARLY_SIDES.map((x) => [x, cap(x)]), () => side, (v) => { side = v; }, true),
        el("div", { class: "ph-sh-foot" }, el("button", { class: "ph-text", onclick: () => { close(); step1(); } }, "Back"), save));
    };
    step1();
  }

  // Session done (the owner + Coach C, 13 Dec 2026; /mnt/project-files/gym-coach/done-screen-rewards.md). Two screens:
  // 1) week ring (celebrates only when this session meets the week goal), Coach C line, today's wins;
  // 2) every lift with how set 1 went vs the last non-late session of that lift, plus time and the kcal estimate.
  // Wins are judged on set 1 (weaker side on one-sided lifts). No volume, no streaks, no estimated-max "PRs".
  function liftHistory(day) {
    const out = {};
    for (const iso of Object.keys(S.gym.workouts || {}).sort()) {
      if (iso >= day) continue;
      (S.gym.workouts[iso].exercises || []).forEach((e, ix) => { const r = firstSet(e, ix, iso); if (r) (out[e.name.toLowerCase()] = out[e.name.toLowerCase()] || []).push(r); });
    }
    return out;
  }
  function firstSet(e, ix, iso) {
    if (!e || !e.done) return null;
    const s = (e.sets && e.sets[0]) || { kg: e.kg, reps: e.reps };
    const side = s.l != null || s.r != null ? Math.min(...[s.l, s.r].filter((x) => x != null)) : null;
    const reps = s.reps != null ? +s.reps : side;
    const sv = L.scaleValue(e.name, s.kg, e.added);
    const late = !!(e.pos && e.pos - (e.plan || ix + 1) >= 2);        // same as chores_coach.order_flags: done 2+ places later than planned
    return { date: iso, kg: s.kg, reps, v: sv != null ? +sv : +(s.kg || 0), late, assist: L.isScale(e.name) };
  }
  // How set 1 went vs the last non-late session (chores_sessions.change); dir up / same / down / new / late.
  function liftChange(cur, prior) {
    const prev = [...prior].reverse().find((r) => !r.late);
    if (!prev) return { dir: "new", chip: "New lift", text: "First time logged" };
    const dv = Math.round((cur.v - prev.v) * 100) / 100, a = kgNum(Math.abs(dv));
    let out;
    if (dv) {
      if (cur.assist && cur.v <= 0 && prev.v <= 0) out = { dir: dv > 0 ? "up" : "down", chip: `${a} kg ${dv > 0 ? "less" : "more"} help`, text: `${a} kg ${dv > 0 ? "less" : "more"} help than last time` };
      else if (dv > 0) out = { dir: "up", chip: `+${a} kg`, text: `${kgNum(cur.kg)} kg on set 1 (last time ${kgNum(prev.kg)} kg)` };
      else out = { dir: "down", chip: `${a} kg lighter`, text: `${a} kg lighter than last time` };
    } else {
      const dr = cur.reps != null && prev.reps != null ? cur.reps - prev.reps : 0, at = cur.kg != null && !cur.assist ? ` at ${kgNum(cur.kg)} kg` : "";
      if (dr > 0) out = { dir: "up", chip: `+${dr} rep${dr === 1 ? "" : "s"}`, text: `${cur.reps} reps on set 1${at} (last time ${prev.reps})` };
      else if (dr === 0) out = { dir: "same", chip: cur.kg != null && !cur.assist ? `Held ${kgNum(cur.kg)} kg` : "Held", text: "Same as last time" };
      else out = { dir: "down", chip: `${-dr} rep${dr === -1 ? "" : "s"} fewer`, text: `${-dr} fewer reps than last time` };
    }
    return out.dir === "down" && cur.late ? { dir: "late", chip: "Done later", text: "Done later than planned, not counted" } : out;
  }
  // A true best on set 1 (chores_sessions.best_kind): heavier than every earlier session, or more reps at the top load.
  function bestKind(cur, prior) {
    if (!prior.length) return null;
    const top = Math.max(...prior.map((r) => r.v));
    if (cur.v > top) return "load";
    const seen = prior.filter((r) => r.v === top && r.reps).map((r) => r.reps);
    return cur.v === top && cur.reps && seen.length && cur.reps > Math.max(...seen) ? "reps" : null;
  }
  // Double progression's milestone: every set at the top of the coach's range at one weight.
  function readyToGoUp(e) {
    const t = target(e.name), rng = t && t.range;
    if (!rng || !e.sets || !e.sets.length || L.isScale(e.name)) return false;
    const k0 = e.sets[0].kg;
    return e.sets.every((s) => s.kg === k0 && (s.reps != null ? s.reps : Math.min(...[s.l, s.r].filter((x) => x != null))) >= rng[1]);
  }
  // sets as "7.5 kg × 10, 5 kg × 10" when the weight changes, "30 kg × 8, 5, 6" when it doesn't
  function sumSets(e) {
    if (scaleOf(e.name, e.kg, e.added) || !e.sets) return setsLine(e);
    const k0 = e.sets[0].kg, same = e.sets.every((x) => x.kg === k0 && x.l == null && x.r == null && x.reps != null);
    if (same) return setsLine(e);
    return e.sets.map((x) => `${x.kg != null ? `${kgNum(x.kg)} kg` : "BW"}${x.l != null || x.r != null ? ` × ${L.sidesText(x)}` : x.reps != null ? ` × ${x.reps}` : ""}`).join(", ");
  }
  const WORDS = { 2: "Two", 3: "Three", 4: "Four", 5: "Five", 6: "Six" };
  // Coach C voice, style B (the owner 16 Dec): the numbers first, then one action.
  // "Lateral raises: 12, 12, 10 at 5 kg. Get that last set to 12 next time, then you're ready for 13."
  // Rep goal follows double progression: every set reaches the goal before it goes up by 1; set 1 sets the goal.
  // Closing praise, rotated so it never reads like a stock phrase (the owner 16 Dec picked these). "effort" = work pushed
  // through (failure sets, finishers); "result" = a best or a goal hit. Same seed -> same pick, so a screen never flips.
  const PRAISE = { effort: ["Good effort.", "That's how it's done.", "Solid effort."],
    result: ["Good work.", "Well done.", "Nicely done.", "That's progress."] };
  const praise = (kind, seed) => { const xs = PRAISE[kind]; let h = 0; for (const c of String(seed)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return xs[h % xs.length]; };
  function plainSets(e) {                       // same kg, two-sided sets -> {reps:[..], kg}; else null
    if (!e.sets || !e.sets.length || scaleOf(e.name, e.kg, e.added)) return null;
    const k0 = e.sets[0].kg;
    if (k0 == null || !e.sets.every((x) => x.kg === k0 && x.reps != null && x.l == null && x.r == null)) return null;
    return { kg: k0, reps: e.sets.map((x) => Number(x.reps)) };
  }
  function voiceLine(r, tail) {                 // "{Lift}: 12, 12, 10 at 5 kg[, tail]. {action}"
    const p = plainSets(r.e), nm = r.nm;
    if (!p) return `${nm}: ${setsLine(r.e)}${tail ? `, ${tail}` : ""}. Beat one of those numbers next time.`;
    const nums = `${nm}: ${p.reps.join(", ")} at ${kgNum(p.kg)} kg${tail ? `, ${tail}` : ""}.`;
    if (r.ready) return `${nums} Every set at the top of the range, so the weight goes up next time.`;
    const goal = p.reps[0], low = Math.min(...p.reps);
    if (low >= goal) return `${nm}: every set hit ${goal} reps. Next time, go for ${low + 1} reps on every set.`;
    const lastLow = p.reps[p.reps.length - 1] === low && p.reps.filter((x) => x === low).length === 1;
    return `${nums} Get ${lastLow ? "that last set" : "every set"} to ${goal} reps next time, then you're ready for ${goal + 1}.`;
  }
  // Coach C's one line on Session done. The wins list sits right under it, so it doesn't restate them (the owner 16 Dec):
  // it takes ONE lift and says what to do with it next time.
  function doneLine(rows, check, early, n, goal) {
    const ups = rows.filter((r) => r.ch.dir === "up"), downs = rows.filter((r) => r.ch.dir === "down"), bests = rows.filter((r) => r.best);
    const easy = check === "unwell" || check === "notwell", ready = rows.filter((r) => r.ready);
    const short = rows.filter((r) => { const p = plainSets(r.e); return p && Math.min(...p.reps) < p.reps[0]; });
    if (early && (early.why === "sick" || early.why === "hurt"))
      return early.why === "hurt" && early.lift ? `Stopped early. ${shortEx(early.lift)} stays at the same weight next time.` : "Stopped early. Next time starts a bit lighter.";
    if (easy) return "Easy session done. Right call today.";
    if (ready.length) return voiceLine(ready[0]);
    if (bests.length) {                      // The owner 16 Dec: "That's a new best on X: … Next time … Good work." (praise last, no "!")
      const r = bests[0], c = r.cur;
      if (c && c.reps != null) return `That's a new best on ${r.nm.toLowerCase()}: ${c.kg != null ? `${kgNum(c.kg)} kg × ` : ""}${c.reps} reps. Next time, ${c.kg != null ? `${kgNum(c.kg)} kg for ` : ""}${Number(c.reps) + 1} reps. ${praise("result", `${r.e.name}:${c.kg}:${c.reps}`)}`;
    }
    if (bests.length || ups.length) return voiceLine(bests[0] || ups[0], "up from last time");
    if (rows.length && rows.every((r) => r.ch.dir === "new")) return "First time on these lifts. Today's numbers are your starting point.";
    if (check === "tired" && !downs.length) return "Tired, and every weight held. Same targets next time.";
    if (downs.length === 1) return `${voiceLine(downs[0], "down from last time")} One off day isn't a trend.`;
    if (short.length) return voiceLine(short[0]);
    if (downs.length) return "A few lifts dipped today. Same targets next time.";
    return rows.length ? voiceLine(rows[0]) : "Session logged.";
  }

  // The owner (13 Dec): a quote from a big name under the week ring, a new one each session. Sourced list: /mnt/project-files/done-screen/quotes.json
  const QUOTES = [
    ["Everybody wants to be a bodybuilder, but don't nobody wanna lift no heavy ass weight.", "Ronnie Coleman"],
    ["The last three or four reps is what makes the muscle grow.", "Arnold Schwarzenegger"],
    ["If you want it, you will get it, and will eventually prove the haters wrong.", "Zyzz"],
    ["I'm not trying to be average.", "Phil Heath"],
    ["If you're capable of sending a legible text message between sets, you probably aren't working hard enough.", "Dave Tate"],
    ["The road to nowhere is paved with excuses.", "Mark Bell"],
    ["It took me 20 years of hard training to get the physique I have today. What you need is what I had – belief in yourself!", "Branch Warren"],
    ["The key to building massive, powerful muscles is to doggedly increase the training weights you use.", "Lee Haney"],
    ["There's nothing better than proving people wrong.", "Hafthor Bjornsson"],
    ["Light weight, baby!", "Ronnie Coleman"],
    ["If you don't find the time, if you don't do the work, you don't get the results.", "Arnold Schwarzenegger"],
    ["If you don't enjoy it and want to do it just for the end result, might as well give up, because you won't be consistent.", "Zyzz"],
    ["To keep winning, I have to constantly outdo myself.", "Phil Heath"],
    ["Yeah buddy!", "Ronnie Coleman"],
    ["Always keep in mind that training stimulates growth, but that actual growth takes place while you are resting.", "Arnold Schwarzenegger"],
    ["Go hard, mate. The gym lifestyle is the best! Train hard, eat well, party hard.", "Zyzz"],
    ["I train as smart as I can. I'm not concerned what others think. I do what works for me.", "Phil Heath"],
    ["Ain't nothin' but a peanut!", "Ronnie Coleman"],
    ["Vision creates faith and faith creates willpower. With faith there is no anxiety, no doubt—just absolute confidence.", "Arnold Schwarzenegger"],
    ["I'd rather be a person that's hated on than a person that does the hating.", "Zyzz"],
    ["Being negative and lazy is a disease that leads to pain, hardships, depression, poor health and failure.", "Phil Heath"],
    ["When you hit failure, your workout has just begun.", "Ronnie Coleman"],
    ["The worst thing I can be is the same as everybody else.", "Arnold Schwarzenegger"],
    ["Everyone has a little bit of Zyzz in them.", "Zyzz"],
    ["Hard work and training. There's no secret formula. I lift heavy, work hard and aim to be the best.", "Ronnie Coleman"],
    ["Strength does not come from winning.", "Arnold Schwarzenegger"],
    ["I don't work out for chicks; I workout to create an aura.", "Zyzz"],
    ["My biggest competition is always myself.", "Ronnie Coleman"],
    ["Just remember, you can't climb the ladder of success with your hands in your pockets.", "Arnold Schwarzenegger"],
    ["I've attained my mass basically by training hard and very, very heavy.", "Ronnie Coleman"],
    ["To be successful, you must dedicate yourself 100% to your training, diet and mental approach.", "Arnold Schwarzenegger"],
    ["I've been training so long, it's second nature to push myself to the limit.", "Ronnie Coleman"],
    ["I'm addicted to exercising and I have to do something every day.", "Arnold Schwarzenegger"],
    ["I loved challenging myself every day. The weight room was my therapy for everyday life stresses.", "Ronnie Coleman"],
    ["Failure is not an option. Everyone has to succeed.", "Arnold Schwarzenegger"],
    ["Progress takes time and discipline.", "Ronnie Coleman"],
    ["What I learned is that we are always stronger than we know.", "Arnold Schwarzenegger"],
    ["I always say to myself before a set in the gym, ain't nothing to it, but to do it.", "Ronnie Coleman"],
    ["Start wide, expand further, and never look back.", "Arnold Schwarzenegger"],
    ["I train heavy and hard every workout. That's the only way I knew. I know it was the key to my success.", "Ronnie Coleman"],
    ["You have to train the best way that is suited to you, a way that will allow you to progress.", "Ronnie Coleman"],
    ["What I've always tried to do is pick short term goals.", "Ronnie Coleman"],
    ["I was always trying to stay one to two steps ahead of the game.", "Ronnie Coleman"],
    ["It's almost better than winning the lottery because you worked for it.", "Ronnie Coleman"],
    ["The gym is one of the few places where I can just be myself without any hindrances and inhibitions.", "Ronnie Coleman"],
    ["It is important to have people believe in you. With this support, what you can achieve is limitless.", "Ronnie Coleman"],
    ["Time between sets should be short and just long enough so that you are sufficiently recovered to hit the next set hard.", "Ronnie Coleman"]];
  function summary(day, planned, ms) {
    const w = (S.gym.workouts || {})[day] || { exercises: [], cardio: [] };
    const [, m, d] = day.split("-").map(Number);
    const check = checkOf(day), easy = check === "unwell" || check === "notwell";
    const hist = liftHistory(day);
    const rows = w.exercises.map((e, ix) => {
      if (L.isExtra(e)) return null;                       // extras: no progress chip, not a win
      const cur = firstSet(e, ix, day);
      if (!cur) return null;
      const prior = hist[e.name.toLowerCase()] || [];
      let ch = liftChange(cur, prior);
      if (easy && (ch.dir === "up" || ch.dir === "down")) ch = { dir: "same", chip: "Easy day", text: "Easy day, not compared" };
      const best = easy || cur.late ? null : bestKind(cur, prior);
      const ready = !easy && ch.dir !== "new" && readyToGoUp(e);
      return { e, cur, ch, best, ready, nm: shortEx(e.name) };
    }).filter(Boolean);
    const n = L.weekCount(S.gym, L.mondayOf(day)), goal = S.gym.goal || 4, mins = Math.round(ms / 60000);
    const metNow = n === goal;                                        // this session met the goal: the one moment for confetti
    const timed = ms > 60000 && ms < 6 * 3.6e6;
    const kcal = L.cardioKcal(w.cardio);
    const burn = L.sessionKcal ? L.sessionKcal(S.gym, day) : null;
    const wins = rows.filter((r) => r.best || r.ready || r.ch.dir === "up");
    const early = L.cleanEarly ? L.cleanEarly(w.early) : null;
    const over = `${sessionLabel(S.gym.sessions[day] || [])} · ${L.NAMES[L.weekday(day)]} ${d} ${L.MONTHS[m - 1].slice(0, 3)}`;
    const node = el("div", { class: "ph-session ph-summary", role: "dialog", "aria-modal": "true", "aria-label": "Session done" });
    const close = () => { node.remove(); if (!document.querySelector(".sheet-wrap:not(.closing)")) document.documentElement.classList.remove("locked"); S.tab = "gym"; render(); };

    // the ring: a full circle split into `goal` arcs
    const R = 54, C = 2 * Math.PI * R, NS = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", "0 0 132 132"); svg.setAttribute("class", "ph-wring-svg"); svg.setAttribute("aria-hidden", "true");
    const arc = (cls, len, off) => { const c = document.createElementNS(NS, "circle"); for (const [k, v] of Object.entries({ cx: 66, cy: 66, r: R, class: cls, "stroke-dasharray": `${len} ${C}`, "stroke-dashoffset": off })) c.setAttribute(k, v); return c; };
    const gap = goal > 1 ? 6 : 0, seg = C / goal;
    const fills = [];
    for (let i = 0; i < goal; i++) { svg.append(arc("ph-wring-bg", seg - gap, -i * seg)); if (i < n) { const f = arc("ph-wring-on", seg - gap, -i * seg); fills.push(f); svg.append(f); } }
    const ringHead = n >= goal ? "Week goal met" : `${goal - n} more session${goal - n === 1 ? "" : "s"} to reach the week goal`;
    const nth = Math.max(0, [...new Set([...(S.gym.done || []), day])].sort().indexOf(day)), [qt, qby] = QUOTES[nth % QUOTES.length];   // the same quote every time this session is shown
    const hero = el("section", { class: `card ph-hero${n >= goal ? " met" : ""}` },
      el("div", { class: "ph-wring" }, svg, el("div", { class: "ph-wring-in" }, el("b", {}, `${n} of ${goal}`), el("small", {}, "sessions this week"))),
      el("h3", {}, ringHead), GYM_ED ? null : el("blockquote", { class: "ph-quote" }, el("p", {}, `“${qt}”`), el("small", {}, qby)));   // the friend's edition shows no quote
    const coachCard = el("section", { class: "card ph-cline" }, el("span", { class: "ph-cav", "aria-hidden": "true" }, "C"),
      el("p", {}, el("small", {}, "Coach C"), doneLine(rows, check, early, n, goal)));
    const winRow = (r) => lk(el("div", { class: "ph-win" },
      el("span", { class: "ph-win-ic", "aria-hidden": "true" }, r.best ? "★" : r.ready ? "✓" : "↑"),
      el("div", { class: "grow" }, el("b", {}, r.nm), el("small", {}, r.best ? `${r.cur.kg != null ? `${kgNum(r.cur.kg)} kg × ` : ""}${r.cur.reps} on set 1, your best yet` : r.ready && r.ch.dir !== "up" ? "Every set hit the top of the range" : r.ch.text)),
      el("span", { class: `ph-chip-w${r.best ? " solid" : ""}` }, r.best ? "New best" : r.ready && r.ch.dir !== "up" ? "Ready to go up" : r.ch.chip)), r.e.name);
    const page1 = el("div", { class: "ph-s-body ph-page" },
      el("p", { class: "ph-over" }, over), el("h1", {}, "Session done"),
      hero, coachCard,
      wins.length ? el("h2", {}, "Today's wins") : null,
      wins.length ? el("section", { class: "card ph-wins" }, ...wins.slice(0, 3).map(winRow)) : null,
      wins.length > 3 ? el("p", { class: "hint" }, `${wins.length - 3} more on the next screen.`) : null);

    const liftRow = (r) => lk(el("div", { class: "ph-ex" },
      el("div", { class: "grow" }, el("b", {}, r.nm), el("small", {}, sumSets(r.e))),
      el("span", { class: `ph-chip-w${r.best ? " solid" : r.ch.dir === "up" || r.ready ? "" : " grey"}` }, r.best ? "New best" : r.ch.dir === "up" ? r.ch.chip : r.ready ? "Ready to go up" : r.ch.chip)), r.e.name);
    const cardioNames = [...new Set(L.cleanCardio(w.cardio).filter((c) => Number(c.kcal) > 0).map((c) => (c.machine && c.machine !== L.CARDIO_LABEL ? c.machine : "cardio")))].join(" + ");
    const page2 = el("div", { class: "ph-s-body ph-page" },
      el("p", { class: "ph-over" }, over), el("h1", {}, "All lifts today"),
      (timed || burn) ? el("div", { class: "ph-stats" },
        timed ? el("div", {}, el("small", {}, "Time"), el("b", {}, String(mins), el("i", { class: "ph-stat-u" }, " min"))) : null,
        burn ? el("div", {}, el("small", {}, "Burned"), el("b", {}, `≈ ${burn.kcal}`, el("i", { class: "ph-stat-u" }, " kcal")),
          el("p", { class: "ph-burn" }, `Estimate, ${burn.lo}-${burn.hi} kcal` + (burn.cardio && cardioNames ? ` incl. ${cardioNames}` : ""))) : null) : null,
      rows.length || kcal ? el("section", { class: "card ph-sess" },
        el("div", { class: "ph-exs" }, ...rows.map(liftRow),
          kcal ? el("div", { class: "ph-ex" }, el("div", { class: "grow" }, el("b", {}, "Cardio"), el("small", {}, w.cardio.map(L.cardioText).join(" · ")))) : null)) : null);

    const pages = el("div", { class: "ph-pages" }, page1, page2);
    const dots = el("div", { class: "ph-dots", "aria-hidden": "true" }, el("i", { class: "on" }), el("i"));
    const foot = el("div", { class: "ph-s-foot" });
    let at = 0;
    const go = (p) => {
      at = p;
      pages.style.transform = `translateX(${-p * 100}%)`;
      [...dots.children].forEach((x, i) => x.classList.toggle("on", i === p));
      page1.inert = p !== 0; page2.inert = p !== 1;
      node.scrollTop = 0;
      foot.replaceChildren(dots, p === 0
        ? el("button", { class: "primary wide", onclick: () => go(1) }, `See all ${rows.length} lift${rows.length === 1 ? "" : "s"} ›`)
        : el("div", { class: "ph-s-btns" }, el("button", { class: "ghost", onclick: () => go(0) }, "‹ Back to summary"), el("button", { class: "primary", onclick: close }, "Close")));
    };
    let x0 = null, y0 = null;
    pages.addEventListener("touchstart", (e) => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
    pages.addEventListener("touchend", (e) => {
      if (x0 == null) return;
      const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
      x0 = null;
      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : 0);
    });
    node.append(el("div", { class: "ph-pages-wrap" }, pages), foot);
    go(0);
    document.body.append(node);
    document.documentElement.classList.add("locked");
    if (calm.matches || !node.animate) return;
    node.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: "ease-out" });
    fills.forEach((f, i) => f.animate([{ strokeDasharray: `0 ${C}` }, { strokeDasharray: `${seg - gap} ${C}` }], { duration: 380, delay: 150 + i * 160, easing: "ease-out", fill: "backwards" }));
    if (metNow) {
      const t = 150 + goal * 160;
      setTimeout(() => buzz([30, 60, 30, 60, 60]), t);
      hero.animate([{ transform: "scale(1)" }, { transform: "scale(1.03)" }, { transform: "scale(1)" }], { duration: 420, delay: t, easing: "cubic-bezier(.34, 1.56, .64, 1)" });
      confetti(hero, t);
    }
    const bestEl = page1.querySelector(".ph-chip-w.solid");
    if (bestEl) { bestEl.animate([{ transform: "scale(.6)" }, { transform: "scale(1)" }], { duration: 450, delay: 500, easing: "cubic-bezier(.34, 1.56, .64, 1)", fill: "backwards" }); if (!metNow) setTimeout(() => buzz(20), 500); }
  }
  // a short burst of mint/white/amber bits from the ring (≈1.2 s, then removed)
  function confetti(host, delay) {
    const cols = ["#8fe3b5", "#f5f5f5", "#ffd27a"];
    for (let i = 0; i < 28; i++) {
      const b = el("i", { class: "ph-confetti", style: `background:${cols[i % 3]}` });
      host.append(b);
      const a = (Math.PI * 2 * i) / 28 + Math.random() * 0.3, dist = 80 + Math.random() * 90;
      const dx = Math.cos(a) * dist, dy = Math.sin(a) * dist * 0.8 + 40, rot = Math.random() * 540 - 270;
      b.animate([{ transform: "translate(-50%, -50%) scale(.4)", opacity: 1 }, { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) rotate(${rot}deg)`, opacity: 0 }],
        { duration: 1100 + Math.random() * 400, delay, easing: "cubic-bezier(.15, .7, .3, 1)", fill: "both" }).onfinish = () => b.remove();
    }
  }

  return { active, lk, kgNum, dash, shortEx, scaleOf, kgWords, restOf, target, coachName, buzz, setsLine, aimLine, board, planFits, coachInCard, restAlertOn, restVia, restAlertSet, restAlertSheet, pingTest, RestPush, finPlan, session, drawSession, get live() { return live ? live.day : null; } };
})();
