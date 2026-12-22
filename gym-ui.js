"use strict";
// The gym write queue and the gym sheets, shared by every app that shows gym sessions (the owner's Rhythm and the gym-only app).
// A classic script, loaded in index.html right before app.js; all of it shares the page's global scope.
//
// Host contract. gym-ui.js itself defines: L, ON_PC, DEMO (needed here at load time, so they live here and the
// host must NOT declare them again), then the queue (GQ, keepGQ, restoreGQ, changeGym, flushGym), sheet, Draft,
// confirmSheet, the Coach lookups (rawCoachFor, coachFor, hurtOf, checkOf, tiredOn, unwellOn, tiredNote, repRange),
// repsPicker, exerciseMenu, pickExercise, swapSheet, startSheet, cardioEditor, checkBox, weighSheet, waistSheet.
// It reads these from the host (all used at run time, after the host script has loaded):
//   S (state: S.gym, S.coach, S.busy), Store (update), GYM_DEFAULTS, saving, saveGen, busy, load, render, toast,
//   el, icon, today, dayName, fmtMinutes, presetFor, workoutSummary, exerciseList, sessionSheet, cardioSheet,
//   finishSheet, addAndOpen, liveCard, and Logic (logic.js), exercises.js lookups used through L.
// restoreGQ() must be called once at start-up, before the first load.
const L = Logic;
const ON_PC = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
const DEMO = new URLSearchParams(location.search).has("demo") && ON_PC;

// Gym changes (sets logged in a basement with no signal) must survive a failed save and iOS killing the app.
// Each change is recorded as the gymActions calls it made ([name, args]), kept on the phone in
// localStorage[GQ_KEY] and sent to OneDrive in order, one entry at a time, until it is there. gym.json keeps the
// ids of the last entries it took (phone_ops), so an entry sent twice (a slow save that landed after all) counts once.
// localStorage prefix: the owner's app keeps "chores." (the default); another app on the same origin sets CONFIG.prefix (config.js)
const LS_PFX = (typeof CONFIG !== "undefined" && CONFIG.prefix) || "chores.";
const GQ_KEY = DEMO ? `${LS_PFX}pending.gym.demo` : `${LS_PFX}pending.gym`;     // the demo never takes real pending changes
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
            if (!gymFails++) toast("Couldn't reach OneDrive. Saved on this phone, syncs when the connection is back.");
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
  pfx: LS_PFX === "chores." ? "chores-draft:" : `${LS_PFX}draft:`,       // The owner's keys stay "chores-draft:..."
  k(key) { return `${this.pfx}${key}`; },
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
        const m = key.startsWith(this.pfx) ? /^(?:set|cardio|session):(\d{4}-\d\d-\d\d)/.exec(key.slice(this.pfx.length)) : null;
        if (m && !openDays.includes(m[1])) localStorage.removeItem(key);
      }
    } catch { /* ignore */ }
  },
};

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
// spec 24: it hurt on this lift last time: this session's target holds at last time's weight, no Fresh bonus
function hurtOf(name, day) { return L.hurtFlag && rawCoachFor(name, day) ? L.hurtFlag(S.gym, name, day) : null; }
function coachFor(name, day) {
  let co = rawCoachFor(name, day);
  co = co && tiredOn(day) && L.tiredItem ? L.tiredItem(co, checkOf(day)).item : co;
  if (co && hurtOf(name, day)) {
    co = { ...co, kind: "hold", trend: null, hurt: true };
    if (co.last_kg != null) co.target = co.target != null ? Math.min(co.target, co.last_kg) : co.last_kg;
  }
  return co;
}
const tiredNote = (name, day, noHurt) => {
  const hf = noHurt ? null : hurtOf(name, day);
  return hf ? L.hurtNote(hf) : tiredOn(day) && L.tiredItem ? L.tiredItem(rawCoachFor(name, day), checkOf(day)).note : null;
};
const repRange = (name) => {
  const t = S.coach && S.coach.targets[String(name).toLowerCase()];
  return t && Array.isArray(t.range) ? t.range : L.defaultRange(name);
};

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
      co.effort ? el("p", { class: "hint", style: "font-weight:600" }, [L.noFail ? L.noFail(name, co.effort) : co.effort, co.rest].filter(Boolean).join(" · ")) : null,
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
      Draft.set(`swap:${day}:${n.toLowerCase()}`, { target: kg, range, aim: `Aim for ${L.weightText(kg)}${/\bdb\b|dumbbell/i.test(n) ? " each hand" : ""}`,
        last: from === "history" ? "Your last weight on this one" : `Swapped in for ${e.name}${target != null ? ` (${L.weightText(target)})` : ""}`,
        effort: co && co.effort, rest: co && co.rest });
    exerciseMenu(day, i);
  };
  const sub = (o) => [o.kg != null ? `${L.weightText(o.kg)}${/\bdb\b|dumbbell/i.test(o.name) ? " each hand" : ""}${o.from === "history" ? " (your last)" : ""}`
    : `find a weight for ${range[0]}-${range[1]} reps`, o.why].join(" · ");
  close = sheet(`Swap ${e.name}`, "Busy? These train the same muscles. Tap one to log it instead.",
    opts.length ? el("ul", { class: "pick-list" }, ...opts.map((o) => el("li", {}, el("button", { class: "ex-item", onclick: () => go(o.name, o.kg, o.from) },
      el("span", { class: "grow" }, el("b", {}, o.name), el("small", {}, sub(o))), el("span", { class: "count" }, "›")))))
      : el("p", { class: "hint" }, "No suggestions for this one yet. Pick anything that works the same muscles."),
    el("div", { class: "row end" },
      el("button", { class: "ghost", onclick: () => { close(); pickExercise(day, S.gym.sessions[day] || [], (n) => go(n, null, "new")); } }, "Something else …"),
      el("button", { class: "ghost", onclick: () => { close(); exerciseMenu(day, index); } }, "Back")));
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

// The owner 13 Dec: a yes/no tick must look like a tick box, not a toggle pill
function checkBox(label, on, onchange) {
  const b = el("button", { type: "button", class: `chk${on ? " on" : ""}`, role: "checkbox", "aria-checked": String(!!on),
    onclick: () => { on = !on; b.classList.toggle("on", on); b.setAttribute("aria-checked", String(on)); onchange(on); } },
    el("span", { class: "chk-box", "aria-hidden": "true" }), el("span", {}, label));
  return b;
}

function weighSheet(opts) {
  const keys = Object.keys(S.gym.weights).sort(), last = keys.length ? S.gym.weights[keys[keys.length - 1]] : null;
  const t = today(), todayKg = S.gym.weights[t], tags0 = (S.gym.weigh_tags || {})[t] || {};   // spec §26
  let ate = tags0.ate === true, clothes = tags0.clothes === "light" || tags0.clothes === "full" ? tags0.clothes : null;
  const input = el("input", { type: "text", inputmode: "decimal", placeholder: last ? last.toFixed(1) : "80.0", "aria-label": "Weight in kilograms",
    value: todayKg != null ? Number(todayKg).toFixed(1) : "" });
  let close;
  const save = () => {
    const m = /^\s*(\d{2,3})(?:[.,](\d))?\s*$/.exec(input.value);
    if (!m) return toast("Type your weight like 82.4.");
    const kg = Number(`${m[1]}.${m[2] || 0}`), tags = { ...(ate ? { ate: true } : {}), ...(clothes ? { clothes } : {}) };
    const adj = Math.round((kg - L.weighOffset(tags)) * 10) / 10;
    close();
    changeGym((s) => { L.gymActions.logWeight(s, t, kg); L.gymActions.setWeighTags(s, t, tags); },
      adj !== kg ? `Weight saved: ${kg.toFixed(1)} kg (counts as ${adj.toFixed(1)} kg)` : `Weight saved: ${kg.toFixed(1)} kg.`);
  };
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") save(); });
  const ateBtn = checkBox("Ate in the last 3 hours", ate, (v) => { ate = v; });
  const clOpts = [["None", null], ["Light", "light"], ["Full", "full"]];
  const clBtns = clOpts.map(([label, v]) => el("button", { class: `tog${clothes === v ? " on" : ""}`, "aria-pressed": String(clothes === v), style: "flex: 1 1 0; min-width: 0",
    onclick: () => { clothes = v; clOpts.forEach(([, o], i) => { clBtns[i].classList.toggle("on", clothes === o); clBtns[i].setAttribute("aria-pressed", String(clothes === o)); }); } }, label));
  close = sheet("Weigh in", todayKg != null ? `Today's scale weigh-in: ${Number(todayKg).toFixed(1)} kg. Tick what applies.`
      : last ? `Last time: ${last.toFixed(1)} kg, ${dayName(keys[keys.length - 1])}` : "Underwear or nothing gives the fairest number.",
    el("div", { class: "field kg" }, input, el("span", { class: "unit" }, "kg")),
    el("div", { style: "margin: 12px 0 8px" }, ateBtn),
    el("div", { role: "group", "aria-label": "Clothes", style: "margin: 8px 0" },
      el("p", { class: "hint", style: "margin: 0 0 6px; font-weight: 600" }, "Clothes"),
      el("div", { style: "display: flex; gap: 6px" }, ...clBtns),
      el("p", { class: "hint", style: "margin: 6px 0 0; font-size: 12px" }, "Light: T-shirt and shorts (\u22120.3 kg). Full: jeans and a hoodie (\u22121 kg).")),
    el("p", { class: "hint" }, "Any time of day works: the coach adjusts for meals and what you tick."),
    el("div", { class: "row end" }, el("button", { class: "ghost", onclick: () => { close(); if (opts && opts.back) opts.back(); } }, opts && opts.back ? "Back to the list" : "Cancel"),
      el("button", { class: "primary", onclick: save }, "Save")));
  setTimeout(() => input.focus(), 50);
}

// spec §11 (coach, 2026-12-10): one cm field prefilled with the last reading, 0.5 cm steps, a 3 cm sanity check.
// spec §16: the first Sunday of the month shows waist, shoulders and arm (2 cm check on the arm); any subset saves.
// opts.all (the owner 13 Dec): waist + shoulders + arm any day, from the Body weight card, even when nothing is due
// opts.steps (the owner 13 Dec, PC Body page): one measurement per step with Back / Next; same fields, ticks and save
function waistSheet(opts) {
  const all = !!(opts && opts.all === true), steps = !!(opts && opts.steps === true), cw = (S.coach && S.coach.waist) || {}, ws = L.waistStatus(S.gym, today(), cw, { all });
  const fmtCm = (v) => (Math.round(v * 10) / 10).toString();
  // spec §27: context ticks under the cm field (key: [tick, label]); the coach counts the reading a bit lower
  const TICKS = { waist: [["ate", "Ate in the last 3 hours"], ["shirt", "Over a T-shirt"]], shoulders: [["shirt", "Over a T-shirt"]], arm: [] };
  // The owner 13 Dec: no shoulder/arm readings after training today (the pump skews them): those fields are locked
  const trained = ((((S.gym.workouts || {})[today()] || {}).exercises) || []).some((x) => x.done);
  const locked = (k) => trained && k !== "waist";
  const RANGE = { waist: [40, 200], shoulders: [70, 200], arm: [20, 70] }, HOLD = { waist: "92", shoulders: "124", arm: "38" };
  // opts.only (PC Body page picker): just that one field ("waist" | "shoulders" | "arm"); opts.back: "Back to the list" reopens the picker
  const only = opts && ["waist", "shoulders", "arm"].includes(opts.only) ? opts.only : null, back = opts && typeof opts.back === "function" ? opts.back : null;
  const specs0 = (ws.monthly || all) && ws.fields ? ws.fields
    : [{ key: "waist", label: "Waist", last: ws.latest != null ? Number(ws.latest) : null, date: ws.last, cue: cw.cue, big: Number(cw.big) || 3 }];
  const specs = only && specs0.some((f) => f.key === only) ? specs0.filter((f) => f.key === only) : specs0;
  const rows = specs.map((f) => {
    const last = f.last != null ? Number(f.last) : null;
    const input = el("input", { type: "text", inputmode: "decimal", value: last != null ? fmtCm(last) : "", placeholder: HOLD[f.key], "aria-label": `${f.label} in cm` });
    const warn = el("p", { class: "hint ph-warn" });
    const read = () => { const m = /^\s*(\d{2,3})(?:[.,](\d))?\s*$/.exec(input.value); return m ? Number(`${m[1]}.${m[2] || 0}`) : null; };
    const tags0 = ((S.gym.measure_tags || {})[f.key] || {})[today()] || {}, tags = {};
    const tickBtns = (TICKS[f.key] || []).map(([k, label]) => {
      tags[k] = tags0[k] === true;
      return checkBox(label, tags[k], (v) => { tags[k] = v; });
    });
    if (locked(f.key)) { input.disabled = true; input.value = ""; }
    const r = { f, last, input, warn, read, warned: null, tags, locked: locked(f.key) };
    const nudge = (d) => () => { const v = read() ?? last ?? Number(HOLD[f.key]); input.value = fmtCm(Math.round((v + d) * 2) / 2); r.warned = null; warn.textContent = ""; };
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") (stepped ? nextBtn.click() : save()); });
    r.node = el("div", {},
      specs.length > 1 ? el("p", { class: "ph-field-label" }, el("b", {}, f.label), last != null ? ` · last ${fmtCm(last)} cm` : "") : null,
      specs.length > 1 && (f.cue || (opts && opts.cues && opts.cues[f.key])) ? el("p", { class: "hint" }, f.cue || opts.cues[f.key]) : null,   // opts.cues: how-to text the PC passes in
      el("div", { class: "row" }, el("button", { class: "ghost", "aria-label": "0.5 cm less", onclick: nudge(-0.5) }, "−"),
        el("div", { class: "field kg grow" }, input, el("span", { class: "unit" }, "cm")),
        el("button", { class: "ghost", "aria-label": "0.5 cm more", onclick: nudge(0.5) }, "+")),
      warn,
      el("div", { role: "group", "aria-label": `${f.label} context`, style: "display: flex; gap: 6px; margin: 8px 0" }, ...tickBtns),
      f.key !== "waist" ? el("p", { class: "hint", style: "margin: 0 0 6px; font-size: 12px" }, locked(f.key) ? "You trained today, so the pump would skew this. Measure on a rest day or before training." : "Measure before training or on a rest day.") : null);
    return r;
  });
  // step-by-step: one row at a time; Save on the last step runs the same save(), and a warning jumps back to its row
  const stepped = steps && rows.length > 1;
  let at = 0;
  const stepInfo = el("p", { class: "hint", style: "margin: 0 auto 0 0" });
  const backBtn = el("button", { class: "ghost", onclick: () => (at > 0 ? show(at - 1) : close()) });
  const nextBtn = el("button", { class: "primary", onclick: () => {
    if (at < rows.length - 1) return show(at + 1);
    save();
    const bad = rows.findIndex((r) => r.warn.textContent);
    if (bad >= 0) show(bad);
  } });
  const stepBar = el("div", { class: "row end", style: "align-items: center" }, stepInfo, backBtn, nextBtn);
  const show = (i) => {
    at = i;
    rows.forEach((r, j) => { r.node.hidden = j !== i; });
    stepInfo.textContent = `Step ${i + 1} of ${rows.length}: ${rows[i].f.label}`;
    backBtn.textContent = i ? `Back to ${rows[i - 1].f.label.toLowerCase()}` : "Cancel";
    nextBtn.textContent = i < rows.length - 1 ? `Next: ${rows[i + 1].f.label.toLowerCase()}` : "Save measurements";
    if (!rows[i].locked) setTimeout(() => rows[i].input.focus(), 30);
  };
  let close;
  const save = () => {
    const out = [];
    for (const r of rows) {
      if (r.locked) continue;                                  // trained today: shoulders / arm wait
      const cm = r.read(), [lo, hi] = RANGE[r.f.key];
      if (cm == null && specs.length > 1 && !r.input.value.trim()) continue;          // left empty: skip that one
      if (cm == null || cm < lo || cm > hi) return toast(`Type your ${r.f.key} in cm, like ${HOLD[r.f.key]}.`);
      if (r.last != null && Math.abs(cm - r.last) > r.f.big && r.warned !== cm) {
        r.warned = cm;
        r.warn.textContent = `That's a big change from ${fmtCm(r.last)} cm. Check the tape and save again?`;
        return;
      }
      out.push([r.f.key, cm, { ...r.tags }]);
    }
    if (!out.length) return toast(rows.some((r) => r.locked) ? "Nothing saved: shoulders and arm wait for a rest day or before training." : "Type a measurement first.");
    close();
    const adj = (k, cm, tags) => Math.round((cm - L.measureOffset(k, tags)) * 10) / 10;
    changeGym((s) => out.forEach(([k, cm, tags]) => { L.gymActions.logBody(s, today(), k, cm); L.gymActions.setMeasureTags(s, k, today(), tags); }),
      out.length === 1 ? `${out[0][0][0].toUpperCase() + out[0][0].slice(1)} saved: ${out[0][1].toFixed(1)} cm${adj(...out[0]) !== out[0][1] ? ` (counts as ${adj(...out[0]).toFixed(1)} cm)` : "."}` : "Measurements saved.");
  };
  const one = specs.length === 1, w0 = specs[0];
  close = sheet(only ? `Measure your ${only === "arm" ? "arm (flexed)" : only}` : ws.monthly ? (cw.text && cw.monthly ? cw.text : "Measure waist, shoulders and arm") : all ? "Measure waist, shoulders and arm" : (cw.text || "Measure your waist"),
    one ? (w0.last != null ? `Last time: ${fmtCm(Number(w0.last))} cm, ${dayName(w0.date || ws.last)}` : "Your first one sets the baseline.")
      : ws.monthly ? "Once a month. Clear a field to skip it." : "Any day you like. Clear a field to skip it.",
    one ? el("p", { class: "hint" }, only && only !== "waist" ? (w0.cue || (opts.cues && opts.cues[only]) || "") : (only && opts.cues && opts.cues[only]) || cw.cue || "Morning, before eating. Tape level at the navel, relaxed after a normal breath out, snug but not pulled tight.") : null,
    ...rows.map((r) => r.node),
    stepped ? stepBar : el("div", { class: "row end" }, el("button", { class: "ghost", onclick: () => { close(); if (back) back(); } }, back ? "Back to the list" : "Cancel"),
      el("button", { class: "primary", onclick: save }, "Save")));
  if (stepped) show(0);
  setTimeout(() => rows[0].input.focus(), 50);
}
