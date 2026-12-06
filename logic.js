// Chores scheduling logic for the phone: a direct port of chores_core.py / chores_gym.py.
// Dates are ISO strings "YYYY-MM-DD" throughout, so time zones never shift a day.
// tests/test_web_parity.py checks these functions against the Python ones.
"use strict";

const Logic = (() => {
  // ---------------------------------------------------------------- dates
  function toUTC(iso) {
    const [y, m, d] = iso.split("-").map(Number);
    return Date.UTC(y, m - 1, d);
  }
  function fromUTC(ms) {
    return new Date(ms).toISOString().slice(0, 10);
  }
  function addDays(iso, n) {
    return fromUTC(toUTC(iso) + n * 86400000);
  }
  function weekday(iso) { // 0 = Monday, like Python
    return (new Date(toUTC(iso)).getUTCDay() + 6) % 7;
  }
  function daysBetween(a, b) { // b - a
    return Math.round((toUTC(b) - toUTC(a)) / 86400000);
  }
  function monthDays(y, m) { // m 1..12
    return new Date(Date.UTC(y, m, 0)).getUTCDate();
  }
  function pad(n) { return String(n).padStart(2, "0"); }
  function make(y, m, d) { return `${y}-${pad(m)}-${pad(d)}`; }

  function addMonths(iso, n, day) {
    const [y0, m0, d0] = iso.split("-").map(Number);
    const mm = m0 - 1 + n;
    const y = y0 + Math.floor(mm / 12);
    const m = ((mm % 12) + 12) % 12 + 1;
    const dd = day || d0;
    return make(y, m, Math.min(dd, monthDays(y, m)));
  }

  function step(iso, n, unit) {
    if (unit === "days") return addDays(iso, n);
    if (unit === "weeks") return addDays(iso, 7 * n);
    if (unit === "months") return addMonths(iso, n);
    if (unit === "years") return addMonths(iso, 12 * n);
    throw new Error("unit " + unit);
  }

  function localToday() {
    const t = new Date();
    return make(t.getFullYear(), t.getMonth() + 1, t.getDate());
  }

  // ---------------------------------------------------------------- rules
  function weekWindow(rule, day) { // [first, last] of the "one of these days" window in day's week
    const mon = addDays(day, -weekday(day));
    return [addDays(mon, Math.min(...rule.days)), addDays(mon, Math.max(...rule.days))];
  }

  function nextOccurrence(rule, after) {
    const t = rule.type;
    if (t === "weekdays" && rule.pick === "one") {
      const x = weekWindow(rule, after)[0];
      return x > after ? x : addDays(x, 7);
    }
    if (t === "weekdays") {
      let x = addDays(after, 1);
      while (!rule.days.includes(weekday(x))) x = addDays(x, 1);
      return x;
    }
    if (t === "monthday") {
      const first = after.slice(0, 8) + "01";
      const x = addMonths(first, 0, rule.day);
      return x > after ? x : addMonths(first, 1, rule.day);
    }
    if (t === "lastwd") {
      let year = Number(after.slice(0, 4));
      for (;;) {
        let x = make(year, rule.month, monthDays(year, rule.month));
        const back = (((weekday(x) - rule.wd) % 7) + 7) % 7; // Python's % is never negative
        x = addDays(x, -back);
        if (x > after) return x;
        year += 1;
      }
    }
    if (t === "every") {
      const anchor = rule.anchor;
      if (anchor > after) return anchor;
      if (rule.unit === "days" || rule.unit === "weeks") {
        const period = rule.n * (rule.unit === "weeks" ? 7 : 1);
        const k = Math.floor(daysBetween(anchor, after) / period) + 1;
        return addDays(anchor, k * period);
      }
      const months = rule.n * (rule.unit === "years" ? 12 : 1);
      const [ay, am] = anchor.split("-").map(Number);
      const [by, bm] = after.split("-").map(Number);
      let k = Math.max(0, Math.floor(((by - ay) * 12 + bm - am) / months) - 1);
      for (;;) {
        const x = addMonths(anchor, k * months);
        if (x > after) return x;
        k += 1;
      }
    }
    return null;
  }

  const NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const LONG = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September",
    "October", "November", "December"];

  function describeRule(rule) {
    const t = rule.type;
    if (t === "once") return "one-time";
    if (t === "every" || t === "after") {
      const base = rule.n === 1 ? `every ${rule.unit.slice(0, -1)}` : `every ${rule.n} ${rule.unit}`;
      return base + (t === "after" ? " after done" : "");
    }
    if (t === "weekdays") {
      const days = [...rule.days].sort((a, b) => a - b);
      if (rule.pick === "one") {
        return days.length <= 2 ? "weekly, " + days.map((i) => NAMES[i]).join(" or ")
          : "weekly, one of " + days.map((i) => NAMES[i]).join(", ");
      }
      const s = days.join(",");
      if (s === "0,1,2,3,4") return "every weekday";
      if (s === "5,6") return "every weekend";
      if (days.length === 7) return "every day";
      return "every " + days.map((i) => NAMES[i]).join(", ");
    }
    if (t === "lastwd") return `last ${LONG[rule.wd]} of ${MONTHS[rule.month - 1]}`;
    if (t === "monthday") {
      const n = rule.day;
      const suf = n % 100 >= 10 && n % 100 <= 20 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" }[n % 10] || "th");
      return `monthly on the ${n}${suf}`;
    }
    return t;
  }

  // ---------------------------------------------------------------- task ops
  function complete(task, skip, on) {
    const due = task.next_due;
    if (!skip) {
      task.last_done = on;
      task.history = (task.history || []).concat([on]);
    }
    task.snoozed_until = null;
    task.flagged = false;
    delete task.overdue_since;
    const r = task.rule;
    if (r.type === "once") {
      task.active = false;
      return;
    }
    task.next_due = r.type === "after" ? step(on, r.n, r.unit) : nextOccurrence(r, on > due ? on : due);
  }

  function snoozeDays(task, days, today) {
    task.next_due = addDays(today, days);
    task.snoozed_until = null;
  }

  function occurrences(task, start, end) {
    if (!task.active) return [];
    const out = [];
    const r = task.rule;
    let x = task.next_due;
    for (let i = 0; i < 400; i++) {
      if (x === null || x > end) break;
      if (x >= start) out.push(x);
      if (r.type === "once") break;
      x = r.type === "after" ? step(x, r.n, r.unit) : nextOccurrence(r, x);
    }
    return out;
  }

  // Move a chore that wasn't done to the lightest day of the coming week (chores_core.shift, without
  // gym and calendar). A fixed chore stays before its next regular date or skips to it.
  const SHIFT_DAYS = 7;
  function lightestDay(tasks, start, end, avoid) {
    if (end < start) end = start;
    let days = [];
    for (let x = start; x <= end; x = addDays(x, 1)) days.push(x);
    const ok = days.filter((x) => !(avoid && avoid(x)));
    if (ok.length) days = ok;
    const load = {};
    for (const x of days) load[x] = 0;
    for (const t of tasks) {
      if (!t.active) continue;
      for (const x of occurrences(t, start, end)) if (x in load) load[x] += t.minutes || 15;
    }
    return days.reduce((b, x) => (load[x] < load[b] ? x : b));
  }
  function shiftWindow(task, start) {
    const r = task.rule;
    let end = addDays(start, SHIFT_DAYS - 1);
    if (r.type === "once" || r.type === "after") {
      if (task.deadline && task.deadline >= start && task.deadline < end) end = task.deadline;
      return [start, end];
    }
    const nxt = nextOccurrence(r, addDays(start, -1));
    if (nxt !== null && addDays(nxt, -1) < end) end = addDays(nxt, -1);
    return end >= start ? [start, end] : null;
  }
  // Days since the chore was first due (before any move), 0 if not late (chores_core.overdue_by).
  function overdueBy(task, today) {
    const since = task.overdue_since || task.next_due;
    return since ? Math.max(0, daysBetween(since, today)) : 0;
  }
  const overdueText = (n) => (n <= 0 ? "" : `overdue by ${n} day${n === 1 ? "" : "s"}`);
  function shift(task, tasks, start, today) {
    if (today && task.next_due < today && !task.overdue_since) task.overdue_since = task.next_due;
    const r = task.rule, others = tasks.filter((t) => t.id !== task.id);
    let day;
    if (r.type === "weekdays" && r.pick === "one") {
      let [first, last] = weekWindow(r, task.next_due);
      let from = first > start ? first : start;
      while (from > last) { first = addDays(first, 7); last = addDays(last, 7); from = first > start ? first : start; }
      day = lightestDay(others, from, last, (x) => !r.days.includes(weekday(x)));
      if (!r.days.includes(weekday(day))) {
        for (let x = from; x <= last; x = addDays(x, 1)) if (r.days.includes(weekday(x))) { day = x; break; }
      }
    } else {
      const win = shiftWindow(task, start);
      day = win ? lightestDay(others, win[0], win[1]) : nextOccurrence(r, addDays(start, -1));
    }
    task.next_due = day;
    task.snoozed_until = null;
    return day;
  }

  // ---------------------------------------------------------------- gym
  const GYM = { DONE: "done", PLANNED: "planned", MISSED: "missed", BUSY: "busy", SKIPPED: "skipped", REST: "rest" };

  function mondayOf(iso) { return addDays(iso, -weekday(iso)); }

  function combinations(arr, n) {
    const out = [];
    (function rec(start, combo) {
      if (combo.length === n) { out.push(combo.slice()); return; }
      for (let i = start; i < arr.length; i++) { combo.push(arr[i]); rec(i + 1, combo); combo.pop(); }
    })(0, []);
    return out;
  }

  function choose(cands, fixed, n, prefer, soft) {
    n = Math.min(n, cands.length);
    if (n <= 0) return [];
    let best = null;
    let bestScore = null;
    for (const combo of combinations(cands, n)) {
      const days = [...new Set(combo.concat(fixed))].sort();
      let score = 0; // whole numbers, same weights as chores_gym._choose
      for (const x of combo) {
        if (prefer.has(weekday(x))) score += 300;
        if (soft.has(x)) score -= 500;
        score -= weekday(x);
      }
      for (let i = 1; i < days.length; i++) if (daysBetween(days[i - 1], days[i]) === 1) score -= 400;
      if (bestScore === null || score > bestScore) { best = combo; bestScore = score; }
    }
    return best.slice().sort();
  }

  // busy: iso -> null | ["hard"|"soft", why]
  function planWeek(state, monday, today, busy) {
    busy = busy || (() => null);
    const days = [...Array(7)].map((_, i) => addDays(monday, i));
    const done = new Set(days.filter((x) => state.done.includes(x)));
    const picked = new Set(days.filter((x) => state.picked.includes(x) && !done.has(x)));
    const skipped = new Set(days.filter((x) => state.skipped.includes(x) && !done.has(x) && !picked.has(x)));
    const marks = Object.fromEntries(days.map((x) => [x, busy(x)]));

    const openDays = days.filter((x) => x >= today && !done.has(x) && !skipped.has(x));
    const fixed = [...picked].filter((x) => x >= today).sort();
    const cands = openDays.filter((x) => !picked.has(x) && !(marks[x] && marks[x][0] === "hard"));
    const need = Math.max(0, state.goal - done.size - fixed.length);
    const soft = new Set(cands.filter((x) => marks[x] && marks[x][0] === "soft"));
    const chosen = new Set(fixed.concat(choose(cands, [...new Set([...done, ...fixed])].sort(), need,
      new Set(state.prefer), soft)));

    return days.map((x) => {
      const mark = marks[x];
      let status, why = "";
      if (done.has(x)) status = GYM.DONE;
      else if (chosen.has(x)) { status = GYM.PLANNED; why = mark ? mark[1] : ""; }
      else if (x < today && (picked.has(x) || state.prefer.includes(weekday(x)))) status = GYM.MISSED;
      else if (skipped.has(x)) status = GYM.SKIPPED;
      else if (mark && mark[0] === "hard") { status = GYM.BUSY; why = mark[1]; }
      else status = GYM.REST;
      return { date: x, status, why };
    });
  }

  function weekCount(state, monday) {
    const end = addDays(monday, 6);
    return state.done.filter((x) => x >= monday && x <= end).length;
  }

  function streak(state, today) {
    let monday = mondayOf(today);
    let n = weekCount(state, monday) >= state.goal ? 1 : 0;
    monday = addDays(monday, -7);
    while (weekCount(state, monday) >= state.goal) { n += 1; monday = addDays(monday, -7); }
    return n;
  }

  // ---------------------------------------------------------------- training (port of chores_gym training)
  const GROUPS = ["chest", "triceps", "back", "biceps", "shoulders", "forearms", "legs", "traps", "core"];
  const ROUTINE = [{ name: "Chest & triceps", groups: ["chest", "triceps"] },
    { name: "Legs, traps & core", groups: ["legs", "traps", "core"] },
    { name: "Back & biceps", groups: ["back", "biceps"] },
    { name: "Shoulders & forearms", groups: ["shoulders", "forearms"] }];
  const RECOVER = 2;

  function lastTrained(state, before) {
    const out = {};
    for (const iso of Object.keys(state.sessions || {}).sort()) if (iso < before) for (const g of state.sessions[iso]) out[g] = iso;
    return out;
  }
  function covers(splits, groups, anchor) {
    const n = splits.length, set = new Set(groups);
    let best = -1, bestKey = null;
    splits.forEach((sp, i) => {
      const hit = sp.groups.filter((g) => set.has(g)).length;
      if (!sp.groups.length || hit < sp.groups.length) return;
      const key = Math.floor(hit * 100 / sp.groups.length) * 10 + (n - 1 - mod(i - anchor - 1, n));
      if (bestKey === null || key > bestKey) { best = i; bestKey = key; }
    });
    return best;
  }
  function mod(a, n) { return ((a % n) + n) % n; }
  function anchorOf(state, before) {
    let idx = -1;
    for (const iso of Object.keys(state.sessions || {}).sort()) {
      if (iso >= before) break;
      const hit = covers(state.splits, state.sessions[iso], idx);
      if (hit >= 0) idx = hit;
    }
    return idx;
  }
  const NEVER = 100000;   // "days since" for a group never trained
  // Most due split (mirrors chores_gym._best): rested, trained longest ago; rotation order breaks ties.
  function bestSplit(splits, last, anchor, day) {
    const n = splits.length;
    let best = -1, bestKey = null, fallback = -1, fbKey = null;
    for (let k = 0; k < n; k++) {
      const i = mod(anchor + 1 + k, n), groups = splits[i].groups;
      if (!groups.length) continue;
      const since = groups.map((g) => (last[g] ? daysBetween(last[g], day) : NEVER));
      const resting = since.filter((s) => s <= RECOVER).length;
      if (resting === 0) {
        const key = Math.min(...since) * 100 - k;
        if (bestKey === null || key > bestKey) { best = i; bestKey = key; }
        continue;
      }
      const key = -resting * 10 - k;
      if (fbKey === null || key > fbKey) { fallback = i; fbKey = key; }
    }
    return best >= 0 ? best : fallback;
  }
  function nextSplit(state, day) {
    if (!state.splits || !state.splits.length) return -1;
    return bestSplit(state.splits, lastTrained(state, day), anchorOf(state, day), day);
  }
  function planSplits(state, days) {
    days = days.slice().sort();
    if (!days.length || !state.splits || !state.splits.length) return {};
    const last = lastTrained(state, days[0]), out = {};
    let anchor = anchorOf(state, days[0]);
    for (const x of days) {
      const i = bestSplit(state.splits, last, anchor, x);
      out[x] = i;
      if (i < 0) continue;
      for (const g of state.splits[i].groups) last[g] = x;
      anchor = i;
    }
    return out;
  }
  function groupDays(state, today) {
    const last = lastTrained(state, addDays(today, 1));
    return Object.fromEntries(GROUPS.map((g) => [g, last[g] ? daysBetween(last[g], today) : null]));
  }
  function weighStatus(state, today) {
    const keys = Object.keys(state.weights || {}).sort();
    if (!keys.length) return { due: true, last: null, days: null, next: today };
    const last = keys[keys.length - 1], next = addDays(last, Number(state.weigh_every || 14));
    return { due: today >= next, last, days: daysBetween(last, today), next };
  }

  // ---------------------------------------------------------------- workouts (port of chores_gym workouts)
  // One line per exercise: the weight of your heaviest set (null = bodyweight), no sets or reps:
  // {name, kg, done, note?}; done is false while it is only lined up. Older saves are read too: a list
  // of sets becomes its heaviest kg; the first {kg, sets: 3, reps} its kg.
  const CARDIO = ["Stairmaster", "Treadmill"], CARDIO_LABEL = "Cardio";   // old saves name a machine
  const CARDIO_WHEN = ["start", "end"], MAX_CARDIO = 12;   // warm-up or finisher; cardio can be done at both
  const PRESETS = {
    "Chest & triceps": ["Bench Press", "Incline Bench Press", "Low-to-High Cable Fly", "Tricep Cable Pushdown",
      "Overhead Tricep Cable Extension with Bar", "Supported Dips"],
    "Back & biceps": ["Wide-Grip Cable Lat Pulldown", "Cable Row", "Bent-Over Straight-Arm Lat Pulldown",
      "Incline DB Curl", "Cable Curl", "Hammer Curl"],
    "Shoulders & forearms": ["Military Press", "Cable Lateral Raise", "Archer Cable Pulls", "Barbell Forearm Curls",
      "Forearm Cable Curls", "Forearm Cable Raises"],
  };
  const isObj = (x) => !!x && typeof x === "object" && !Array.isArray(x);
  const clone = (x) => JSON.parse(JSON.stringify(x));
  function num(v) {
    const m = /^\s*(\d{1,6})(?:[.,](\d{1,3}))?\s*$/.exec(v == null ? "" : String(v));
    return m ? Number(`${m[1]}.${m[2] || 0}`) : null;
  }
  function cleanKg(v) {
    const kg = num(v);
    return kg !== null && kg > 0 && kg < 1000 ? Math.floor(kg * 100 + 0.5) / 100 : null;
  }
  const CHECKS = ["fresh", "ok", "tired"], MAX_REPS = 50;
  function cleanReps(v) {
    // about how many reps on the heaviest set: a whole number 1-50, else null (same rule as chores_gym.clean_reps)
    let n = null;
    if (typeof v === "boolean") return null;
    if (typeof v === "number") n = v;
    else { const m = /^\s*(\d{1,3})\s*$/.exec(v == null ? "" : String(v)); n = m ? Number(m[1]) : null; }
    return n !== null && Number.isInteger(n) && n >= 1 && n <= MAX_REPS ? n : null;
  }
  const cleanCheck = (v) => (CHECKS.includes(v) ? v : null);
  function cleanCheckOf(w) { if ("check" in w && cleanCheck(w.check) === null) delete w.check; }
  function cleanExercise(e) {
    if (!isObj(e)) return null;
    const name = String(e.name || "").trim();
    if (!name) return null;
    let done, kg;
    if ("done" in e) { done = !!e.done; kg = cleanKg(e.kg); }
    else if (Array.isArray(e.sets)) {                 // per-set form: the heaviest set
      const kgs = e.sets.filter(isObj).map((x) => cleanKg(x.kg));
      done = kgs.length > 0;
      const real = kgs.filter((k) => k !== null);
      kg = real.length ? Math.max(...real) : null;
    } else if (e.sets != null) { done = true; kg = cleanKg(e.kg); }   // first form: one weight for all sets
    else { done = false; kg = null; }                 // just a name: lined up
    const out = { name, kg: done ? kg : null, done };
    const note = String(e.note || "").trim().slice(0, 200);
    if (note) out.note = note;
    const reps = done && "done" in e ? cleanReps(e.reps) : null;   // older forms' reps were planned, not done
    if (reps !== null) out.reps = reps;
    return out;
  }
  function cleanCardio(cardio) {
    // cardio bouts in order, warm-ups first: [{machine, kcal, when}]; the old {machine: kcal} is read as finishers
    if (cardio && typeof cardio === "object" && !Array.isArray(cardio))
      cardio = Object.entries(cardio).map(([k, v]) => ({ machine: k, kcal: v, when: "end" }));
    const out = [];
    for (const c of Array.isArray(cardio) ? cardio : []) {
      if (!c || typeof c !== "object" || Array.isArray(c)) continue;
      const m = String(c.machine || "").trim().slice(0, 40) || CARDIO_LABEL, n = num(c.kcal);
      if (n !== null && n > 0 && n < 10000)
        out.push({ machine: m, kcal: Math.floor(n + 0.5), when: CARDIO_WHEN.includes(c.when) ? c.when : "end" });
    }
    out.sort((a, b) => CARDIO_WHEN.indexOf(a.when) - CARDIO_WHEN.indexOf(b.when));
    return out.slice(0, MAX_CARDIO);
  }
  const cardioKcal = (cardio) => cleanCardio(cardio).reduce((a, c) => a + c.kcal, 0);
  const cardioText = (c) => `${c.when === "start" ? "Warm-up" : "Finisher"} cardio ${c.kcal} kcal`;
  function cleanWorkout(exercises, cardio) {
    const out = (exercises || []).map(cleanExercise).filter(Boolean);
    return { exercises: out, cardio: cleanCardio(cardio) };
  }
  function migrate(state) {
    for (const w of Object.values(state.workouts || {})) {
      w.exercises = (w.exercises || []).map(cleanExercise).filter(Boolean);
      w.cardio = cleanCardio(w.cardio);
      cleanCheckOf(w);
    }
  }
  const exsOf = (state, iso) => (state.workouts[iso].exercises || []).map(cleanExercise).filter(Boolean);
  function lastExercises(state, groups, before) {
    const want = [...new Set(groups || [])].sort().join(",");
    for (const iso of Object.keys(state.workouts || {}).sort().reverse()) {
      const exs = exsOf(state, iso).filter((e) => e.done);
      if (iso < before && [...new Set((state.sessions || {})[iso] || [])].sort().join(",") === want && exs.length) return exs;
    }
    return [];
  }
  function lastWeight(state, name, before) {
    // {kg, date} from the last time you logged this exercise before `before` (kg null = bodyweight), or null
    for (const iso of Object.keys(state.workouts || {}).sort().reverse()) {
      if (iso >= before) continue;
      for (const e of exsOf(state, iso))
        if (e.name.toLowerCase() === name.toLowerCase() && e.done) return { kg: e.kg, date: iso };
    }
    return null;
  }
  function bestWeight(state, name) {
    // {kg, date}: the heaviest you ever logged for this exercise (first time on a tie), or null
    let best = null;
    for (const iso of Object.keys(state.workouts || {}).sort())
      for (const e of exsOf(state, iso))
        if (e.name.toLowerCase() === name.toLowerCase() && e.done && e.kg != null && (!best || e.kg > best.kg))
          best = { kg: e.kg, date: iso };
    return best;
  }
  const weightText = (kg) => (kg != null ? `${+kg} kg` : "bodyweight");
  const exerciseText = (e) => `${e.name}  ${e.done ? weightText(e.kg) : "not started"}`;
  function dropIfEmpty(s, iso) {
    const w = (s.workouts || {})[iso];
    if (w && !w.exercises.length && !w.cardio.length && !w.open) delete s.workouts[iso];
  }
  function openWorkout(state) {
    return Object.keys(state.workouts || {}).sort().reverse().find((iso) => state.workouts[iso].open) || null;
  }
  function workoutOf(s, iso, create = false) {
    if (!(s.sessions || {})[iso] || (!create && !(s.workouts || {})[iso])) return null;
    s.workouts = s.workouts || {};
    const w = s.workouts[iso] || (s.workouts[iso] = { exercises: [], cardio: [] });
    w.exercises = (w.exercises || []).map(cleanExercise).filter(Boolean);
    w.cardio = cleanCardio(w.cardio);
    cleanCheckOf(w);
    return w;
  }
  const exAt = (w, i) => (w && i >= 0 && i < w.exercises.length ? w.exercises[i] : null);

  function toggle(list, iso, on) {
    const i = list.indexOf(iso);
    if (on && i < 0) { list.push(iso); list.sort(); }
    if (!on && i >= 0) list.splice(i, 1);
  }
  const gymActions = {
    markDone(s, iso, on = true) {
      toggle(s.done, iso, on);
      if (on) toggle(s.skipped, iso, false);
      else { if (s.sessions) delete s.sessions[iso]; if (s.workouts) delete s.workouts[iso]; }
    },
    logSession(s, iso, groups, exercises, cardio) {
      const set = new Set(groups || []), gs = GROUPS.filter((g) => set.has(g));
      s.sessions = s.sessions || {};
      s.workouts = s.workouts || {};
      if (!gs.length) { delete s.sessions[iso]; delete s.workouts[iso]; return; }
      s.sessions[iso] = gs; gymActions.markDone(s, iso, true);
      if (exercises == null && cardio == null) return;
      const old = s.workouts[iso] || {}, wasOpen = old.open, check = cleanCheck(old.check);
      const w = cleanWorkout(exercises, cardio);
      if (wasOpen) w.open = true;
      if (check) w.check = check;
      if (w.exercises.length || w.cardio.length || wasOpen) s.workouts[iso] = w; else delete s.workouts[iso];
    },
    // live session: log as you go (port of chores_gym start_workout ... finish_workout)
    startWorkout(s, iso, groups, preset, check) {
      gymActions.logSession(s, iso, groups);
      const w = workoutOf(s, iso, true);
      if (!w) return;
      w.open = true;
      if (cleanCheck(check)) w.check = check;
      for (const name of preset || []) gymActions.addExercise(s, iso, { name });
    },
    addExercise(s, iso, exercise) {
      const w = workoutOf(s, iso, true), ex = cleanExercise(exercise);
      if (!w || !ex) return -1;
      const i = w.exercises.findIndex((e) => e.name.toLowerCase() === ex.name.toLowerCase());
      if (i >= 0) {
        if (ex.done) { Object.assign(w.exercises[i], { kg: ex.kg, done: true }); if ("reps" in ex) w.exercises[i].reps = ex.reps; }
        return i;
      }
      w.exercises.push(ex);
      return w.exercises.length - 1;
    },
    removeExercise(s, iso, index) {
      const w = workoutOf(s, iso);
      if (exAt(w, index)) { w.exercises.splice(index, 1); dropIfEmpty(s, iso); }
    },
    setWeight(s, iso, index, kg) {     // the weight you used (heaviest set); blank = bodyweight
      const e = exAt(workoutOf(s, iso), index);
      if (e) Object.assign(e, { kg: cleanKg(kg), done: true });
    },
    clearWeight(s, iso, index) {       // back to lined up, not logged
      const e = exAt(workoutOf(s, iso), index);
      if (e) { Object.assign(e, { kg: null, done: false }); delete e.reps; }
    },
    setReps(s, iso, index, reps) {     // about how many reps on the heaviest set; blank clears it
      const e = exAt(workoutOf(s, iso), index);
      if (!e || !e.done) return;
      const r = cleanReps(reps);
      if (r === null) delete e.reps; else e.reps = r;
    },
    setCheck(s, iso, check) {          // fresh | ok | tired at the start; anything else clears it
      const w = workoutOf(s, iso, true);
      if (!w) return;
      if (cleanCheck(check)) w.check = check; else delete w.check;
    },
    setNote(s, iso, index, note) {
      const e = exAt(workoutOf(s, iso), index);
      if (!e) return;
      const t = String(note || "").trim().slice(0, 200);
      if (t) e.note = t; else delete e.note;
    },
    setCardio(s, iso, cardio) {
      const w = workoutOf(s, iso, true);
      if (!w) return;
      w.cardio = cleanCardio(cardio);
      dropIfEmpty(s, iso);
    },
    finishWorkout(s, iso) {
      const w = workoutOf(s, iso);
      if (w) { delete w.open; w.exercises = w.exercises.filter((e) => e.done); dropIfEmpty(s, iso); }
    },
    logWeight(s, iso, kg) {
      s.weights = s.weights || {};
      if (kg === null || kg === undefined || kg === "") delete s.weights[iso];
      else s.weights[iso] = Math.round(Number(kg) * 10) / 10;
    },
    pick(s, iso) { toggle(s.picked, iso, true); toggle(s.skipped, iso, false); },
    skip(s, iso) { toggle(s.skipped, iso, true); toggle(s.picked, iso, false); },
    reset(s, iso) { toggle(s.picked, iso, false); toggle(s.skipped, iso, false); },
  };

  return {
    addDays, addMonths, step, weekday, weekWindow, daysBetween, localToday, nextOccurrence, describeRule, complete, snoozeDays,
    shift, SHIFT_DAYS, overdueBy, overdueText,
    occurrences, GYM, mondayOf, planWeek, weekCount, streak, gymActions, NAMES, LONG, MONTHS,
    GROUPS, ROUTINE, nextSplit, planSplits, groupDays, weighStatus,
    CARDIO, CARDIO_LABEL, CARDIO_WHEN, PRESETS, cleanWorkout, cleanCardio, cardioKcal, cardioText, cleanKg, cleanExercise, migrate,
    CHECKS, cleanReps, cleanCheck,
    lastExercises, lastWeight, bestWeight, weightText, exerciseText, openWorkout,
  };
})();

if (typeof module !== "undefined") module.exports = Logic;
