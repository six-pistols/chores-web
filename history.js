// Workout history (the owner, 16 Dec 2026: "I want to see my workout history, tap on a session and see all the details").
// One list of every finished session and one read-only Session details view, shared by the owner's phone app, his PC app and
// the friend's gym-only app. Same full-screen modal as the lift page (web/lift-page.js; its CSS classes are reused).
//   WorkoutHistory.sessions(g, coach)     finished sessions, newest first (pure, no DOM)
//   WorkoutHistory.detail(g, day, coach)  everything the details view shows (pure, no DOM)
//   WorkoutHistory.openList(opts)         the list; a row opens the details inside the same modal ("‹ All sessions" goes back)
//   WorkoutHistory.openDay(day, opts)     the details alone
//   opts: { onEdit(day)  the app's own edit sheet (sessionSheet),
//           note(day)    optional, a Promise of {text, signed}: Coach C's frozen recap (PC only) }
// Coach C's rules: never an estimated max, volume / tonnage, streak or ratio. Amber for down, never red. A late lift is never
// shown as worse; on a Tired / Not well day a down chip is grey (holding the weight is expected).
"use strict";

(function () {
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  // chores_sessions.CHECKS (and logic.js CHECK_LABEL)
  const CHECKS = { fresh: "Fresh", ok: "OK", tired: "Tired", unwell: "Not well", notwell: "Not well" };
  // gym.EARLY_WHY_LABEL
  const EARLY_WHY = { time: "Out of time", tired: "Tired", sick: "Feeling sick", hurt: "Something hurt", busy: "Machine was taken" };

  const Lg = () => (typeof L !== "undefined" ? L : typeof require === "function" ? require("./logic.js") : {});
  const parts = (iso) => String(iso).split("-").map(Number);
  const dow = (iso) => { const [y, m, d] = parts(iso); return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); };
  const shortDate = (iso) => { const [, m, d] = parts(iso); return `${d} ${MON[m - 1]}`; };
  const longDate = (iso) => `${DOW[dow(iso)]} ${shortDate(iso)}`;
  const monthTitle = (iso) => { const [y, m] = parts(iso); return `${MONTHS[m - 1]} ${y}`; };
  const fmt = (v) => String(Math.round(Number(v) * 100) / 100);
  const num = (v) => (v === null || v === undefined || v === "" || typeof v === "boolean" ? null : Number.isFinite(Number(v)) ? Number(v) : null);
  const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const isScale = (name) => /assist/i.test(String(name || "")) || !!(Lg().isScale && Lg().isScale(name));
  const isSmith = (name) => /smith/i.test(String(name || ""));

  // chores_coach.LIFTS / web/coach-util.js lift_key: the main lifts (history.js loads on pages that don't load coach-util.js)
  const MAIN = [
    (n) => n.includes("squat") && !/split|pistol|hack|smith|goblet|jump|sissy|bulgarian/.test(n),
    (n) => n.includes("bench") && n.includes("press") && !/incline|decline|close|\bdb\b|dumbbell|smith|machine/.test(n),
    (n) => n.includes("deadlift") && !/romanian|rdl|stiff|single|\bdb\b|dumbbell/.test(n),
    (n) => /overhead press|military press|strict press|\bohp\b/.test(n) && !/\bdb\b|dumbbell|machine|push press/.test(n),
    (n) => /barbell row|pendlay|bent.over row|t-bar row/.test(n),
    (n) => /pull-?up|chin-?up/.test(n) && !n.includes("assist"),
    (n) => n.includes("leg press") && !/single|calf|one/.test(n),
    (n) => n === "machine chest press",
  ];
  const isMain = (name) => { const n = String(name || "").toLowerCase(); return MAIN.some((t) => t(n)); };
  // chores_coach.order_flags: late = started 2+ places later than planned, or a main lift planned first and not done first
  function isLate(e, ix) {
    const pos = num(e.pos), plan = num(e.plan) || ix + 1;
    if (!pos) return false;
    return pos - plan >= 2 || (plan === 1 && isMain(e.name) && pos !== 1);
  }

  // ---------------------------------------------------------------- titles and splits
  // chores_sessions.title_of: the split's name when the groups match a split, else the groups joined
  function titleOf(g, groups) {
    if (!groups || !groups.length) return "Gym session";
    const want = new Set(groups);
    for (const sp of g.splits || []) if (sp.groups.length === want.size && sp.groups.every((x) => want.has(x))) return sp.name;
    const merged = splitsOf(g, groups);                     // a two-in-one day: "Chest & triceps + Back & biceps"
    if (merged.length >= 2) return merged.map((i) => g.splits[i].name).join(" + ");
    return cap(groups.join(", "));
  }
  // which splits (indexes into g.splits) a session counts as: its own, or each split inside a merged two-in-one day
  function splitsOf(g, groups) {
    const want = new Set(groups || []), sps = g.splits || [];
    if (!want.size) return [];
    const exact = sps.map((sp, i) => (sp.groups.length === want.size && sp.groups.every((x) => want.has(x)) ? i : -1)).filter((i) => i >= 0);
    if (exact.length) return exact;
    const inside = sps.map((sp, i) => (sp.groups.length && sp.groups.every((x) => want.has(x)) ? i : -1)).filter((i) => i >= 0);
    const cover = new Set(inside.flatMap((i) => sps[i].groups));
    return inside.length >= 2 && cover.size === want.size ? inside : [];
  }

  // ---------------------------------------------------------------- one exercise's sets
  function cleanSets(e) {
    const raw = Array.isArray(e.sets) && e.sets.length ? e.sets : e.kg != null || e.reps != null ? [{ kg: e.kg, reps: e.reps }] : [];
    const out = [];
    for (const x of raw) {
      if (!x || typeof x !== "object") continue;
      const kg = num(x.kg), l = num(x.l), r = num(x.r);
      let reps = num(x.reps);
      if ((l !== null || r !== null) && reps === null) reps = Math.min(...[l, r].filter((v) => v !== null));
      out.push({ kg: kg !== null && kg > 0 ? kg : null, reps, l, r, aim: num(x.aim) > 0 ? num(x.aim) : null, label: typeof x.label === "string" && x.label.trim() ? x.label.trim() : null });
    }
    return out;
  }
  // one number per set on one scale where higher is more: assisted lifts count the help as negative, "added" as positive
  const valueOf = (s, scale, added) => (scale ? (s.kg === null ? 0 : added ? s.kg : -s.kg) : s.kg === null ? 0 : s.kg);
  // the heaviest set: the top kg, then the most reps (reps = the weaker side of a one-sided lift)
  function topOf(sets, scale, added) {
    let top = null;
    for (const s of sets) {
      const v = valueOf(s, scale, added), r = s.reps === null ? -1 : s.reps;
      if (!top || v > top.v || (v === top.v && r > (top.reps === null ? -1 : top.reps))) top = { v, kg: s.kg, reps: s.reps };
    }
    return top;
  }
  function weightWords(name, kg, added) {
    if (kg === null) return "Bodyweight";
    if (isScale(name)) return `${fmt(kg)} kg ${added ? "added" : "help"}`;
    if (isSmith(name)) return `${fmt(kg)} kg plates`;
    return `${fmt(kg)} kg`;
  }
  // "35 kg × 9", "35 kg × L12 / R9", "15 kg help × 8", "40 kg plates × 8", "Bodyweight × 12", "15 kg · aim 12 · got 11"
  function setView(name, s, added) {
    const w = weightWords(name, s.kg, added);
    const out = { label: s.label, aim: s.aim, got: null, hit: false, text: "" };
    if (s.aim !== null) {
      out.got = s.reps; out.hit = s.reps !== null && s.reps >= s.aim;
      out.text = `${w} · aim ${s.aim}${s.reps !== null ? ` · got ${s.reps}` : ""}`;
      return out;
    }
    const sides = s.l !== null || s.r !== null ? [s.l !== null ? `L${s.l}` : "", s.r !== null ? `R${s.r}` : ""].filter(Boolean).join(" / ") : null;
    const reps = sides || (s.reps !== null ? String(s.reps) : null);
    out.text = reps ? `${w} × ${reps}` : w;
    return out;
  }

  // ---------------------------------------------------------------- every earlier session of every lift
  // {lc name: [{day, ix, name, scale, added, late, sets, top}]} oldest first, finished workouts only
  function liftIndex(g) {
    const out = {};
    for (const day of Object.keys(g.workouts || {}).sort()) {
      const w = g.workouts[day];
      if (!w || w.open) continue;
      (w.exercises || []).forEach((raw, ix) => {
        const c = Lg().cleanExercise ? Lg().cleanExercise(raw) : raw;
        if (!c || !c.done || !raw) return;
        const name = c.name, scale = isScale(name), added = !!(raw.added || c.added) && scale;
        const sets = cleanSets({ ...raw, ...c, sets: Array.isArray(raw.sets) && raw.sets.length ? raw.sets : c.sets });
        (out[name.toLowerCase()] = out[name.toLowerCase()] || []).push({ day, ix, name, scale, added, late: isLate({ ...raw, name }, ix),
          sets, top: topOf(sets, scale, added), extra: !!c.extra, extra_of: c.extra_of || null, note: String(raw.note || "").trim(), pos: num(raw.pos), plan: num(raw.plan), raw, check: w.check || null });
      });
    }
    return out;
  }
  const rangeOf = (name, coach) => {
    const t = ((coach || {}).targets || {})[String(name).toLowerCase()], r = t && t.range;
    return Array.isArray(r) && r.length === 2 && num(r[0]) ? [Number(r[0]), Number(r[1])] : Lg().defaultRange ? Lg().defaultRange(name) : [8, 12];
  };
  // the heaviest value among sets done for at least the bottom of the rep range (-Infinity when none)
  function qualifying(en, lo) {
    let best = -Infinity;
    for (const s of en.sets) if (s.reps !== null && s.reps >= lo && (en.scale || s.kg !== null)) best = Math.max(best, valueOf(s, en.scale, en.added));
    return best;
  }
  // the one chip: this session's heaviest set against the last EARLIER session of the exact same lift that was not done late
  function changeOf(cur, prior) {
    const prev = [...prior].reverse().find((p) => !p.late && p.top);
    if (!prev || !cur.top) return null;
    const on = shortDate(prev.day), dv = Math.round((cur.top.v - prev.top.v) * 100) / 100;
    if (dv) {
      const a = fmt(Math.abs(dv));
      if (cur.scale && cur.top.v <= 0 && prev.top.v <= 0) return { dir: dv > 0 ? "up" : "down", text: `${a} kg ${dv > 0 ? "less" : "more"} help than ${on}` };
      return dv > 0 ? { dir: "up", text: `+${a} kg vs ${on}` } : { dir: "down", text: `${a} kg lighter than ${on}` };
    }
    const dr = cur.top.reps !== null && prev.top.reps !== null ? cur.top.reps - prev.top.reps : 0;
    if (dr > 0) return { dir: "up", text: `+${plural(dr, "rep", "reps")} vs ${on}` };
    if (dr < 0) return { dir: "down", text: `${plural(-dr, "rep", "reps")} fewer than ${on}` };
    return { dir: "same", text: `Same as ${on}` };
  }

  function exercisesOf(g, day, coach, idx) {
    const w = (g.workouts || {})[day] || {}, check = w.check || null;
    const tired = check === "tired" || check === "unwell" || check === "notwell";
    const mine = [];
    for (const list of Object.values(idx)) for (const en of list) if (en.day === day) mine.push(en);
    // logged order: e.pos when there is one, else the planned place
    const lifts = mine.filter((en) => !en.extra && !en.extra_of).sort((a, b) => (a.pos || a.ix + 1) - (b.pos || b.ix + 1) || a.ix - b.ix);
    // extras (the owner, 16 Dec) sit right under their host lift; one with no host stays at the end
    const xs = mine.filter((en) => en.extra || en.extra_of).sort((a, b) => a.ix - b.ix), ordered = [];
    for (const en of lifts) { ordered.push(en); xs.filter((x) => x.extra_of && x.extra_of.toLowerCase() === en.name.toLowerCase()).forEach((x) => ordered.push(x)); }
    xs.filter((x) => !ordered.includes(x)).forEach((x) => ordered.push(x));
    return ordered.map((en) => {
      if (en.extra) return { name: en.name, late: false, best: false, change: null, note: en.note, extra: true, extra_of: en.extra_of,
        sets: en.sets.map((s) => setView(en.name, s, en.added)), tags: [], pos: null };
      const prior = (idx[en.name.toLowerCase()] || []).filter((p) => p.day < day);
      let change = changeOf(en, prior), tone = change ? change.dir : null;
      if (change && change.dir === "down") { if (en.late) change = tone = null; else if (tired) tone = "same"; }
      const lo = rangeOf(en.name, coach)[0], q = qualifying(en, lo);
      const best = prior.length > 0 && q > -Infinity && prior.every((p) => q > qualifying(p, lo));
      return { name: en.name, late: en.late, best, change: change ? { ...change, tone } : null, note: en.note,
        sets: en.sets.map((s) => setView(en.name, s, en.added)), tags: [en.late ? "Done late" : null, best ? "Best yet" : null].filter(Boolean), pos: en.pos,
        ...(en.extra_of ? { extra_of: en.extra_of } : {}) };      // a planned lift moved under its host: a full lift, nested
    });
  }

  // chores_sessions.cardio_text: "Warm-up: 50 kcal · Finisher: 100 kcal"
  function cardioOf(w) {
    const bouts = Lg().cleanCardio ? Lg().cleanCardio((w || {}).cardio) : [];
    const start = bouts.filter((b) => b.when === "start").reduce((a, b) => a + b.kcal, 0), end = bouts.filter((b) => b.when !== "start").reduce((a, b) => a + b.kcal, 0);
    return { kcal: start + end, text: [start ? `Warm-up: ${start} kcal` : "", end ? `Finisher: ${end} kcal` : ""].filter(Boolean).join(" · ") || null };
  }
  // chores_sessions.early_line: "Stopped early: Something hurt, Leg Press, knee (left)"
  function earlyLine(early) {
    const e = Lg().cleanEarly ? Lg().cleanEarly(early) : early && EARLY_WHY[early.why] ? early : null;
    if (!e) return "";
    const p = [EARLY_WHY[e.why]];
    if (e.why === "hurt") { if (e.lift) p.push(e.lift); if (e.where) p.push(String(e.where).toLowerCase() + (e.side ? ` (${e.side})` : "")); }
    return `Stopped early: ${p.join(", ")}`;
  }
  const summaryOf = (lifts, kcal) => [lifts ? plural(lifts, "lift", "lifts") : "", kcal ? `${kcal} kcal cardio` : ""].filter(Boolean).join(" · ") || "Visit logged, no lifts";

  // ---------------------------------------------------------------- best session of a split (Coach C, 16 Dec)
  // Each counted lift is judged against its own best from before that day (exact variant, sets that reached the bottom
  // of its rep range): up = heavier, or the same top kg for more reps; held = the same; down = lower. Extras (not in the
  // plan), late and out-of-order lifts are left out. The session gets the tag when (a) 2+ lifts are up (at least half
  // when fewer than 4 count), (b) none is down, (c) the split's main lift (first of its preset) is up or held. Needs 3
  // earlier sessions of that split; never a merged day or a session that stopped early. No volume, no est. max.
  function bestPoint(en, lo) {
    const v = qualifying(en, lo);
    if (v === -Infinity) return null;
    let reps = 0;
    for (const s of en.sets) if (s.reps !== null && s.reps >= lo && (en.scale || s.kg !== null) && valueOf(s, en.scale, en.added) === v) reps = Math.max(reps, s.reps);
    return { v, reps };
  }
  function liftVerdict(en, prior, lo) {
    let pb = null;
    for (const p of prior) { const b = bestPoint(p, lo); if (b && (!pb || b.v > pb.v || (b.v === pb.v && b.reps > pb.reps))) pb = b; }
    if (!pb) return null;                               // nothing to beat yet: not counted
    const cur = bestPoint(en, lo);
    if (!cur) return "down";
    if (cur.v > pb.v || (cur.v === pb.v && cur.reps > pb.reps)) return "up";
    return cur.v === pb.v && cur.reps === pb.reps ? "held" : "down";
  }
  const splitWord = (name) => String(name).replace(/\s*&\s*(core|forearms)$/i, "");
  function mainLiftOf(g, split) {
    const P = Lg().program ? Lg().program(g) : null;
    const list = (P && P.presets && P.presets[split.name]) || ((g.presets || {})[split.name]) || [];
    return list[0] || null;
  }
  function sessionBest(g, day, coach, idx) {
    const w = (g.workouts || {})[day] || {}, groups = (g.sessions || {})[day] || [];
    if (w.early || !groups.length) return null;
    const want = new Set(groups), split = (g.splits || []).find((sp) => sp.groups.length === want.size && sp.groups.every((x) => want.has(x)));
    if (!split) return null;                            // merged or custom day: not comparable
    const same = (d) => { const gs = (g.sessions || {})[d] || []; return gs.length === want.size && gs.every((x) => want.has(x)); };
    const earlier = (g.done || []).filter((d) => d < day && same(d) && !((g.workouts || {})[d] || {}).open);
    if (new Set(earlier).size < 3) return null;
    const mine = [];
    for (const list of Object.values(idx)) for (const en of list) if (en.day === day) mine.push(en);
    const planned = mine.some((en) => en.plan !== null);
    const base = (n) => String(Lg().baseName ? Lg().baseName(n) : n).replace(/\s*\((one arm|one leg)\)$/i, "").toLowerCase();
    const main = mainLiftOf(g, split);
    let up = 0, n = 0, down = false, mainOk = false;
    for (const en of mine) {
      if (en.late || en.extra || (planned && en.plan === null)) continue;
      const v = liftVerdict(en, (idx[en.name.toLowerCase()] || []).filter((p) => p.day < day), rangeOf(en.name, coach)[0]);
      if (!v) continue;
      n++; if (v === "up") up++; if (v === "down") down = true;
      if (main && base(en.name) === base(main) && v !== "down") mainOk = true;
    }
    const need = n < 4 ? Math.max(1, Math.ceil(n / 2)) : 2;
    return n && !down && up >= need && mainOk ? `Best ${splitWord(split.name)} session yet` : null;
  }

  // ---------------------------------------------------------------- the model
  function sessions(g, coach) {
    g = g || {};
    const idx = liftIndex(g), out = [];
    for (const day of new Set(g.done || [])) {
      const w = (g.workouts || {})[day], groups = (g.sessions || {})[day];
      if ((!w && !groups) || (w && w.open)) continue;
      const ex = exercisesOf(g, day, coach, idx), cardio = cardioOf(w);
      out.push({ day, title: titleOf(g, groups || []), groups: (groups || []).slice(), lifts: ex.filter((x) => !x.extra).length, kcal: cardio.kcal,
        best: sessionBest(g, day, coach, idx), splits: splitsOf(g, groups || []), sub: summaryOf(ex.filter((x) => !x.extra).length, cardio.kcal), month: monthTitle(day) });
    }
    return out.sort((a, b) => b.day.localeCompare(a.day));
  }
  function detail(g, day, coach) {
    g = g || {};
    const w = (g.workouts || {})[day] || {}, groups = (g.sessions || {})[day] || [];
    const ex = exercisesOf(g, day, coach, liftIndex(g)), cardio = cardioOf(w), check = CHECKS[w.check] || null;
    return { day, when: longDate(day), title: titleOf(g, groups), groups: groups.slice(), check, felt: check ? `Felt: ${check}` : null,
      early: earlyLine(w.early) || null, lifts: ex.filter((x) => !x.extra).length, kcal: cardio.kcal, cardio: cardio.text, summary: summaryOf(ex.filter((x) => !x.extra).length, cardio.kcal),
      exercises: ex, empty: ex.length ? null : "No sets were logged for this session." };
  }

  // ---------------------------------------------------------------- the pages
  const SVG = {
    chev: '<path d="M9.5 6l6 6-6 6"/>',
    back: '<path d="M14.5 6l-6 6 6 6"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    star: '<path d="M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9L12 17l-5.2 2.7 1-5.9-4.3-4.1 5.9-.8z"/>',
  };
  const ico = (k, cls = "hs-i") => { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"); s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("class", cls); s.setAttribute("aria-hidden", "true"); s.innerHTML = SVG[k]; return s; };
  const gymData = () => (typeof S !== "undefined" && S.gym) || {};
  const coachData = () => (typeof S !== "undefined" && S.coach) || {};
  let current = null;

  function closeModal() {
    if (!current) return;
    const w = current; current = null;
    document.removeEventListener("keydown", w._key);
    if (!document.querySelector(".sheet-wrap:not(.closing)") && !document.querySelector(".lp-wrap")) document.documentElement.classList.remove("locked");
    w.remove();
    if (w._from && w._from.focus && document.contains(w._from)) w._from.focus({ preventScroll: true });
  }

  // one modal for both pages. start = a day (the details alone) or null (the list)
  function openModal(start, opts) {
    opts = opts || {};
    if (current) { const old = current; current = null; document.removeEventListener("keydown", old._key); old.remove(); }
    const from = document.activeElement;
    const st = { day: start, alone: !!start, filter: "all", listTop: 0 };
    const modal = el("div", { class: "lp-modal hs-modal", role: "dialog", "aria-modal": "true" });
    const wrap = el("div", { class: "lp-wrap hs-wrap", onclick: (e) => { if (e.target === wrap) closeModal(); } }, modal);
    wrap._from = from;
    wrap._key = (e) => {
      if (e.key !== "Escape" || current !== wrap) return;
      if (document.querySelector(".sheet-wrap:not(.closing)") || [...document.querySelectorAll(".lp-wrap")].some((x) => x !== wrap)) return;   // a sheet or a lift page on top closes first
      e.stopPropagation(); closeModal();
    };
    document.addEventListener("keydown", wrap._key);

    const closeBtn = () => el("button", { class: "lp-back hs-close", onclick: closeModal, "aria-label": "Close and go back to where you were" }, "✕ Close");
    function paint() {
      const g = gymData(), coach = coachData();
      if (st.day) { modal.setAttribute("aria-label", "Session details"); modal.replaceChildren(dayPage(g, coach)); modal.scrollTop = 0; }
      else { modal.setAttribute("aria-label", "Workout history"); modal.replaceChildren(listPage(g, coach)); modal.scrollTop = st.listTop; }
    }
    function showDay(day) { st.listTop = modal.scrollTop; st.day = day; paint(); focusFirst(); }
    function showList() { st.day = null; paint(); focusFirst(); }
    function focusFirst() { const b = modal.querySelector(".hs-back, .hs-close"); if (b) b.focus({ preventScroll: true }); }

    // ---- the list
    function listPage(g, coach) {
      const all = sessions(g, coach), splits = g.splits || [];
      if (st.filter !== "all" && !splits[st.filter]) st.filter = "all";
      const shown = st.filter === "all" ? all : all.filter((s) => s.splits.includes(Number(st.filter)));
      const chip = (key, text) => el("button", { class: `hs-chip${String(st.filter) === String(key) ? " on" : ""}`, "aria-pressed": String(String(st.filter) === String(key)),
        onclick: () => { st.filter = key; st.listTop = modal.scrollTop; paint(); const b = modal.querySelector(".hs-chip.on"); if (b) b.focus({ preventScroll: true }); } }, text);
      const kids = [];
      if (!all.length) kids.push(el("p", { class: "hs-empty" }, "Your finished sessions will show here."));
      else {
        kids.push(el("div", { class: "hs-chips", role: "group", "aria-label": "Show sessions of" }, chip("all", "All sessions"), ...splits.map((sp, i) => chip(i, sp.name))));
        if (!shown.length) kids.push(el("p", { class: "hs-empty" }, "No finished sessions of this kind yet."));
        let month = null;
        for (const s of shown) {
          if (s.month !== month) { month = s.month; kids.push(el("h2", { class: "hs-month" }, month)); }
          kids.push(el("button", { class: "hs-row", onclick: () => showDay(s.day), "aria-label": `${longDate(s.day)}, ${s.title}, ${s.sub}${s.best ? `, ${s.best}` : ""}. Open the session details` },
            el("span", { class: "hs-date", "aria-hidden": "true" }, el("small", {}, DOW[dow(s.day)]), el("b", {}, String(parts(s.day)[2]))),
            el("span", { class: "hs-main" }, el("b", {}, s.title), el("small", {}, s.sub)),
            s.best ? el("span", { class: "hs-best" }, ico("star", "hs-i sm"), s.best) : null, ico("chev", "hs-i hs-chev")));
        }
      }
      return el("div", { class: "lp-page hs-page" },
        el("header", { class: "lp-head" }, el("h1", {}, "Workout history"), closeBtn()), ...kids);
    }

    // ---- the details
    function dayPage(g, coach) {
      const d = detail(g, st.day, coach);
      const back = st.alone ? null : el("button", { class: "lp-back hs-back", onclick: showList, "aria-label": "Back to all sessions" }, ico("back", "hs-i sm"), "All sessions");
      const noteBox = el("div", { class: "hs-note", hidden: "" });
      if (typeof opts.note === "function") {
        const day = st.day;
        Promise.resolve().then(() => opts.note(day)).then((n) => {
          if (!n || !n.text || st.day !== day || !noteBox.isConnected) return;
          noteBox.hidden = false; noteBox.append(el("p", {}, n.text), el("small", {}, n.signed || "Coach C"));
        }).catch(() => {});
      }
      const cards = d.exercises.map((x) => {
        const head = el("div", { class: "hs-ex-head" }, el("b", {}, x.name), ...x.tags.map((t) => el("span", { class: `hs-tag ${t === "Best yet" ? "best" : "late"}` }, t === "Best yet" ? ico("star", "hs-i sm") : null, t)));
        if (window.liftLink) { window.liftLink(head, x.name); head.classList.add("lp-chev"); }
        if (x.extra || x.extra_of) head.append(el("span", { class: "hs-tag late" }, x.extra_of ? `Extra with ${x.extra_of}` : "Extra"));
        return el("section", { class: `hs-ex${x.extra ? " hs-xtra" : ""}` }, head,
          x.change ? el("span", { class: `hs-chg ${x.change.tone}` }, x.change.tone === "up" ? "↑ " : x.change.tone === "down" ? "↓ " : "= ", x.change.text) : null,
          el("ul", { class: "hs-sets" }, ...x.sets.map((s) => el("li", { class: s.aim !== null && s.hit ? "hit" : "" }, el("span", {}, s.text),
            s.aim !== null && s.hit ? el("i", { class: "hs-tick", "aria-label": "Reached the aim" }, ico("check", "hs-i sm")) : null, s.label ? el("em", { class: "hs-label" }, s.label) : null))),
          x.note ? el("p", { class: "hs-xnote" }, el("small", {}, "Note"), x.note) : null);
      });
      return el("div", { class: "lp-page hs-page" },
        el("header", { class: "lp-head" }, back || el("span", { class: "hs-sp" }), closeBtn()),
        el("div", { class: "hs-top" }, el("small", {}, d.when), el("h1", {}, d.title),
          d.felt ? el("p", { class: "hs-meta" }, d.felt) : null, d.early ? el("p", { class: "hs-meta hs-early" }, d.early) : null,
          el("p", { class: "hs-sum" }, d.summary)),
        noteBox,
        d.empty ? el("p", { class: "hs-empty" }, d.empty) : el("div", { class: "hs-exs" }, ...cards),
        d.cardio ? el("section", { class: "hs-ex hs-cardio" }, el("div", { class: "hs-ex-head" }, el("b", {}, "Cardio")), el("p", { class: "hs-cardio-t" }, d.cardio)) : null,
        el("div", { class: "hs-actions" },
          typeof opts.onEdit === "function" ? el("button", { class: "ghost", onclick: () => { const day = st.day; closeModal(); opts.onEdit(day); } }, "Edit this session") : null,
          el("button", { class: "primary", onclick: closeModal }, "Close")));
    }

    document.body.append(wrap);
    document.documentElement.classList.add("locked");
    current = wrap;
    paint();
    focusFirst();
    if (!(matchMedia("(prefers-reduced-motion: reduce)").matches || !Element.prototype.animate)) {
      wrap.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180 });
      modal.animate([{ opacity: 0, transform: "translateY(10px) scale(.97)" }, { opacity: 1, transform: "none" }], { duration: 240, easing: "cubic-bezier(.22,.8,.26,1)" });
    }
  }

  const api = {
    sessions, detail, titleOf, splitsOf, isLate, isMain,
    openList: (opts) => openModal(null, opts),
    openDay: (day, opts) => openModal(day, opts),
    close: closeModal,
  };
  if (typeof window !== "undefined") window.WorkoutHistory = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})();
