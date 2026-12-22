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

  // The owner, 2026-12-09: "a new day starts at 02:00": until then it is still yesterday (a late session or chore counts
  // for the evening it belongs to). Same rule as chores_core.today().
  const DAY_STARTS = 2;
  function localToday() {
    const t = new Date(Date.now() - DAY_STARTS * 3600 * 1000);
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
  const GYM = { DONE: "done", PLANNED: "planned", MISSED: "missed", BUSY: "busy", SKIPPED: "skipped", REST: "rest", AWAY: "away" };

  // ---------------------------------------------------------------- spec §18: away mode (chores_gym away_*)
  // gym.json "away" {from, to|null, why} now; "breaks" [{from, to, why}] closed ones; "away_asked" = last session
  // date the "Been away?" question was answered for. Keep-alive sessions (workout.keepalive) don't end it.
  const AWAY_WHYS = ["holiday", "sick", "injured", "other"], AWAY_ASK_DAYS = 10;
  const realSessions = (state) => (state.done || []).filter((x) => !((state.workouts || {})[x] || {}).keepalive).sort();
  function awayNow(state, day) {
    const a = state.away;
    if (!a || day < a.from || (a.to && day > a.to)) return null;
    return realSessions(state).some((x) => x >= a.from && x <= day) ? null : a;
  }
  function awayPeriods(state, today) {
    const out = (state.breaks || []).map((b) => [b.from, b.to]);
    const a = state.away;
    if (a) {
      const ends = realSessions(state).filter((x) => x >= a.from).map((x) => addDays(x, -1));
      let end = ends.length ? ends[0] : a.to ? a.to : addDays(today > a.from ? today : a.from, 365);
      if (a.to && ends.length && a.to < end) end = a.to;
      out.push([a.from, end]);
    }
    return out;
  }
  const isAwayDay = (state, day, today) => awayPeriods(state, today || day).some(([a, b]) => a <= day && day <= b);
  function awayAsk(state, today) {
    const rs = (state.done || []).slice().sort();
    if (!rs.length || (state.away && awayNow(state, today))) return null;
    const last = rs[rs.length - 1];
    if (daysBetween(last, today) < AWAY_ASK_DAYS || state.away_asked === last) return null;
    if ((state.breaks || []).some((b) => b.to >= last)) return null;
    return { since: last, question: "Been away?",
      answers: AWAY_WHYS.map((w) => ({ id: w, label: w[0].toUpperCase() + w.slice(1) })).concat([{ id: "busy", label: "No, just busy" }]) };
  }

  // a day that already has a finished session with something logged (same as chores_gym.finished_on)
  function finishedOn(state, iso) {
    const w = (state.workouts || {})[iso] || {};
    return (state.done || []).includes(iso) && !w.open && (w.exercises || []).some((e) => { const c = cleanExercise(e); return c && c.done; });
  }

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
  // a past day planned that morning with no session logged is MISSED (shown as skipped; chores_gym.plan_week)
  // now: the real date when `today` is the planning day (after 19:00 the phone plans from tomorrow); a planned day
  // only counts as skipped once the real day is over
  function planWeek(state, monday, today, busy, past = true, now = today) {
    busy = busy || (() => null);
    const days = [...Array(7)].map((_, i) => addDays(monday, i));
    const done = new Set(days.filter((x) => state.done.includes(x)));
    const picked = new Set(days.filter((x) => state.picked.includes(x) && !done.has(x)));
    const skipped = new Set(days.filter((x) => state.skipped.includes(x) && !done.has(x) && !picked.has(x)));
    const marks = Object.fromEntries(days.map((x) => [x, busy(x)]));

    const anyAway = !!(state.away || (state.breaks || []).length);
    const openDays = days.filter((x) => x >= today && !done.has(x) && !skipped.has(x) && !(anyAway && isAwayDay(state, x, today)));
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
      else if (anyAway && isAwayDay(state, x, today)) status = GYM.AWAY;
      else if (chosen.has(x)) { status = GYM.PLANNED; why = mark ? mark[1] : ""; }
      else if (x < today && (picked.has(x) || state.prefer.includes(weekday(x))
        || (past && x < now && !skipped.has(x) && wasPlanned(state, monday, x, busy)))) status = GYM.MISSED;
      else if (skipped.has(x)) status = GYM.SKIPPED;
      else if (mark && mark[0] === "hard") { status = GYM.BUSY; why = mark[1]; }
      else status = GYM.REST;
      return { date: x, status, why };
    });
  }

  const wasPlanned = (state, monday, day, busy) => planWeek(state, monday, day, busy, false).some((e) => e.date === day && e.status === GYM.PLANNED);
  // move a planned session (chores_gym.move_session / move_choices): `to` = go this day, `frm` = not this day
  function moveChoices(state, frm, today, busy) {
    const week = planWeek(state, mondayOf(frm), today, busy);
    const taken = new Set(week.filter((e) => (e.status === GYM.DONE || e.status === GYM.PLANNED) && e.date !== frm).map((e) => e.date));
    const out = [];
    for (const e of week) {
      const x = e.date;
      if (x < today || x === frm || taken.has(x) || e.status === GYM.BUSY) continue;
      let run = 1;
      for (const step of [-1, 1]) { let y = addDays(x, step); while (taken.has(y)) { run++; y = addDays(y, step); } }
      out.push({ date: x, note: run >= 3 ? "3 days in a row: fine once" : "" });
    }
    return out;
  }
  // Apple Watch strength workouts count as visits "from Watch" (chores_gym.apply_watch). The dates come in
  // coach_plan.json ("watch", worked out on the PC from health.json); a day with a session or a visit in the app
  // keeps its own. Only in memory: state.watch is never a saved field and gym.json never holds these dates.
  function withWatch(state, dates) {
    const old = new Set(state.watch || []), sessions = state.sessions || {};
    const own = (state.done || []).filter((x) => !old.has(x) || sessions[x]);
    const watch = [...new Set((Array.isArray(dates) ? dates : []).filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x) && !own.includes(x) && !sessions[x]))].sort();
    if (watch.length || old.size) { state.watch = watch; state.done = [...new Set([...own, ...watch])].sort(); }
    return state;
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
    { name: "Legs & core", groups: ["legs", "traps", "core"] },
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
  // "Move to next session" (chores_gym._next_up / set_next_up): [split, set date] while it still applies
  function nextUp(state) {
    const nu = state.next_up;
    if (!nu || typeof nu !== "object" || !Number.isInteger(nu.split) || nu.split < 0 || nu.split >= (state.splits || []).length) return null;
    if (Object.keys(state.sessions || {}).some((k) => k > nu.set)) return null;
    return [nu.split, nu.set];
  }
  function nextSplit(state, day) {
    if (!state.splits || !state.splits.length) return -1;
    const nu = nextUp(state);
    if (nu && day >= nu[1]) return nu[0];
    return bestSplit(state.splits, lastTrained(state, day), anchorOf(state, day), day);
  }
  function planSplits(state, days) {
    days = days.slice().sort();
    if (!days.length || !state.splits || !state.splits.length) return {};
    const last = lastTrained(state, days[0]), out = {};
    let anchor = anchorOf(state, days[0]), nu = nextUp(state);
    for (const x of days) {
      let i = bestSplit(state.splits, last, anchor, x);
      if (nu && x >= nu[1]) { i = nu[0]; nu = null; }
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
  // spec §26 (the owner, 13 Dec): weigh-in ticks, same rules as chores_gym.clean_weigh_tags / adjusted_weights
  const ATE_KG = 0.4, CLOTHES_KG = { light: 0.3, full: 1.0 }, WEIGH_TAGS_MAX = 400;
  function cleanWeighTag(v) {
    if (!v || typeof v !== "object" || Array.isArray(v)) return null;
    const out = {};
    if (v.ate === true) out.ate = true;
    if (v.clothes === "light" || v.clothes === "full") out.clothes = v.clothes;
    return Object.keys(out).length ? out : null;
  }
  function cleanWeighTags(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
    const out = {};
    for (const k of Object.keys(raw).sort()) {
      const t = cleanWeighTag(raw[k]);
      if (/^\d{4}-\d{2}-\d{2}$/.test(k) && !isNaN(new Date(k + "T00:00:00Z").getTime()) && new Date(k + "T00:00:00Z").toISOString().slice(0, 10) === k && t) out[k] = t;
    }
    return Object.fromEntries(Object.keys(out).sort().slice(-WEIGH_TAGS_MAX).map((k) => [k, out[k]]));
  }
  function weighOffset(tags) {
    const t = cleanWeighTag(tags) || {};
    return (t.ate ? ATE_KG : 0) + (CLOTHES_KG[t.clothes] || 0);
  }
  function adjustedWeights(state) {
    const tags = state.weigh_tags || {}, out = {};
    for (const [k, v] of Object.entries(state.weights || {})) out[k] = Math.round((Number(v) - weighOffset(tags[k])) * 10) / 10;
    return out;
  }
  // spec §27 (the owner, 13 Dec): tape-measure ticks, same rules as chores_gym.clean_measure_tags / adjusted_measure
  const MEASURE_OFFSETS = { waist: { ate: 1.0, shirt: 0.5 }, shoulders: { pump: 1.5, shirt: 0.5 }, arm: { pump: 0.8 } };
  function cleanMeasureTag(kind, v) {
    if (!MEASURE_OFFSETS[kind] || !v || typeof v !== "object" || Array.isArray(v)) return null;
    const out = {};
    for (const k of Object.keys(MEASURE_OFFSETS[kind])) if (v[k] === true) out[k] = true;
    return Object.keys(out).length ? out : null;
  }
  function cleanMeasureTags(raw) {
    const out = {};
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
    for (const kind of Object.keys(MEASURE_OFFSETS)) {
      const src = raw[kind] && typeof raw[kind] === "object" && !Array.isArray(raw[kind]) ? raw[kind] : {}, d = {};
      for (const k of Object.keys(src).sort()) {
        const t = cleanMeasureTag(kind, src[k]);
        if (/^\d{4}-\d{2}-\d{2}$/.test(k) && !isNaN(new Date(k + "T00:00:00Z").getTime()) && new Date(k + "T00:00:00Z").toISOString().slice(0, 10) === k && t) d[k] = t;
      }
      const ks = Object.keys(d).sort().slice(-WEIGH_TAGS_MAX);
      if (ks.length) out[kind] = Object.fromEntries(ks.map((k) => [k, d[k]]));
    }
    return out;
  }
  function measureOffset(kind, tags) {
    const t = cleanMeasureTag(kind, tags) || {};
    return Math.round(Object.keys(t).reduce((a, k) => a + MEASURE_OFFSETS[kind][k], 0) * 10) / 10;
  }
  function adjustedMeasure(state, kind) {
    const tags = ((state.measure_tags || {})[kind]) || {}, out = {};
    for (const [k, v] of Object.entries(state[kind] || {})) {
      if (typeof v !== "number" || !isFinite(v)) continue;
      out[k] = MEASURE_OFFSETS[kind] ? Math.round((v - measureOffset(kind, tags[k])) * 10) / 10 : v;
    }
    return out;
  }
  function weighStatus(state, today) {
    const keys = Object.keys(state.weights || {}).sort();
    if (!keys.length) return { due: true, last: null, days: null, next: today };
    const last = keys[keys.length - 1], next = addDays(last, Number(state.weigh_every || 14));
    return { due: today >= next, last, days: daysBetween(last, today), next };
  }

  // spec §11 (coach, 2026-12-10): waist every Sunday (app day) until logged that day; no carry-over to Monday.
  // coach = coach_plan.json "waist" (the last PC reading); the phone's own readings live in gym.json "waist".
  // spec §16: on the first Sunday of the month it also asks shoulders and arm (coach.fields = the PC's last readings);
  // any of the three saved today ends it. fields: [{key, label, last, date, cue, big}]
  const BODY_KEYS = ["waist", "shoulders", "arm"];
  // opts.all (the owner 13 Dec: measure any time): the three fields are built even when nothing is due; due/done unchanged
  function waistStatus(state, today, coach, opts) {
    const pts = Object.assign({}, coach && coach.date && coach.latest != null ? { [coach.date]: Number(coach.latest) } : {}, state.waist || {});
    const keys = Object.keys(pts).sort(), last = keys.length ? keys[keys.length - 1] : null;
    const sunday = weekday(today) === 6, monthly = sunday && Number(today.slice(8, 10)) <= 7;
    let fields = null;
    if (monthly || (opts && opts.all)) {
      const pc = {};
      for (const f of (coach && coach.fields) || []) pc[f.key] = f;
      fields = BODY_KEYS.map((k) => {
        const f = pc[k] || {}, all = Object.assign({}, f.date && f.last != null ? { [f.date]: Number(f.last) } : {}, k === "waist" ? pts : state[k] || {});
        const ks = Object.keys(all).sort(), d = ks.length ? ks[ks.length - 1] : null;
        return { key: k, label: k[0].toUpperCase() + k.slice(1), last: d ? all[d] : null, date: d, cue: f.cue || null, big: Number(f.big) || (k === "arm" ? 2 : 3) };
      });
    }
    const done = monthly ? fields.some((f) => f.date === today) : last === today;
    return { due: sunday && !done, last, latest: last ? pts[last] : null, done, monthly, fields };
  }

  // ---------------------------------------------------------------- workouts (port of chores_gym workouts)
  // One line per exercise: the weight of your heaviest set (null = bodyweight), no sets or reps:
  // {name, kg, done, note?}; done is false while it is only lined up. Older saves are read too: a list
  // of sets becomes its heaviest kg; the first {kg, sets: 3, reps} its kg.
  const CARDIO = ["Stairmaster", "Treadmill"], CARDIO_LABEL = "Cardio";   // old saves name a machine
  const CARDIO_WHEN = ["start", "end"], MAX_CARDIO = 12;   // warm-up or finisher; cardio can be done at both
  const OLD_PRESETS = {   // the 6-exercise presets before 2026-12-07: a saved copy is upgraded
    "Chest & triceps": ["Bench Press", "Incline Bench Press", "Low-to-High Cable Fly", "Tricep Cable Pushdown",
      "Overhead Tricep Cable Extension with Bar", "Supported Dips"],
    "Back & biceps": ["Wide-Grip Cable Lat Pulldown", "Cable Row", "Bent-Over Straight-Arm Lat Pulldown",
      "Incline DB Curl", "Cable Curl", "Hammer Curl"],
    "Shoulders & forearms": ["Military Press", "Cable Lateral Raise", "Archer Cable Pulls", "Barbell Forearm Curls",
      "Forearm Cable Curls", "Forearm Cable Raises"],
  };
  // Programs, same as chores_gym.PROGRAMS. gym.json "program": "coach" (default) | "og" (the original sessions).
  const UPPER = ["chest", "back", "shoulders", "triceps", "biceps", "forearms"], LOWER = ["legs", "traps", "core"];
  const PROGRAMS = {
    // 3-4 sessions a week, 4 exercises each; Upper / Lower alternate, each session A / B (chores_gym.PROGRAMS.ul)
    ul: {
      name: "Coach: Upper / Lower",
      presets: { "Upper body": [], "Lower body": [] },
      accessories: {
        "Upper body": [["Bench Press", "Cable Row", "Cable Lateral Raise", "Archer Cable Pulls (one arm)"],
          ["Military Press", "Wide-Grip Cable Lat Pulldown", "Cable Lateral Raise", "Incline DB Curl"]],
        "Lower body": [["Back Squat", "Romanian Deadlift", "Single-Leg Leg Press", "Hanging Leg Raise"],
          ["Back Squat", "Romanian Deadlift", "Calf Raise (Smith)", "Shrug"]],
      },
      tail: {},
      primer: {},     // The owner, 2026-12-09: no jump primer
    },
    coach: {
      name: "Coach: 4-day split",
      presets: {
        // coach spec §13 / §14 (the owner 2026-12-10): machine chest press is the main lift; machine fly for the cable fly
        "Chest & triceps": ["Machine Chest Press", "Incline Bench Press"],
        // The owner 2026-12-10: Leg Press replaces Back Squat; 45° Back Extension every Legs day. No deadlifts, no hip thrusts.
        "Legs & core": ["Leg Press", "Lying Leg Curl", "Back Extension"],   // §21 (the owner 11 Dec): lying replaces seated
        // coach spec §15: the second vertical pull and the curl rotate (accessories)
        "Back & biceps": ["Assisted Pull-Up", "Cable Row"],   // The owner 2026-12-10: bodyweight pull-ups
        "Shoulders & forearms": ["Military Press", "DB Lateral Raise", "Archer Cable Pulls (one arm)"],   // Coach C 13 Dec: 5 kg cable floor too heavy
      },
      accessories: {
        "Chest & triceps": [["Machine Fly", "Tricep Cable Pushdown"], ["Assisted Dip", "Overhead Tricep Cable Extension with Bar"]],
        // §23 (the owner 13 Dec): no Bulgarian split squats; single-leg leg press and leg extension take turns
        "Legs & core": [["Single-Leg Leg Press"], ["Leg Extension"]],
        "Back & biceps": [["Wide-Grip Cable Lat Pulldown", "Z-Bar Curl"], ["Bent-Over Straight-Arm Lat Pulldown", "DB Twist Curl"]],
        // coach spec 2026-12-10: one-handed cable forearm work over the whole forearm, one per Shoulders session
        "Shoulders & forearms": [["High-Cable Wrist Curl (one arm)"], ["Low-Cable Reverse Wrist Curl"], ["Cable Reverse Curl"]],
      },
      // a tail entry that is a list rotates one per session of that split (Legs: leg extension, calves, abs in turn)
      tail: { "Chest & triceps": ["DB Lateral Raise"], "Back & biceps": ["DB Lateral Raise"],
        "Legs & core": [["Calf Raise (Smith)", "Hanging Leg Raise"]] },
      primer: {},     // The owner, 2026-12-09: no jump primer
    },
    og: { name: "Original", presets: OLD_PRESETS, accessories: {}, tail: {}, primer: {} },
  };
  const PRESETS = PROGRAMS.coach.presets, ACCESSORIES = PROGRAMS.coach.accessories;
  const program = (state) => (state.program_def ? state.program_def : PROGRAMS[state.program]) || PROGRAMS.coach;
  function sessionNames(state, split, day) {
    const p = program(state);
    if (!(split.name in p.presets)) return [...(((state.presets && typeof state.presets === "object") ? state.presets : {})[split.name] || [])];
    const fixed = [...p.presets[split.name]];
    const sets = p.accessories[split.name] || [];
    const want = new Set(split.groups);
    const n = Object.entries(state.sessions || {}).filter(([k, gs]) => k < day && gs.length === want.size && gs.every((g) => want.has(g))).length;
    const acc = sets.length ? sets[n % sets.length] : [];
    const out = [...fixed, ...acc.filter((x) => !fixed.includes(x))];
    return [...out, ...tailNames(p, split.name, n).filter((x) => !out.includes(x))].map((x) => gripName(state, x, day));
  }
  // the tail after the 4 exercises: a name is always there, a list of names rotates one per session (n)
  const tailNames = (p, splitName, n) => (p.tail[splitName] || []).filter(Boolean).map((x) => (Array.isArray(x) ? x[n % x.length] : x));
  const allTailNames = (p, splitName) => (p.tail[splitName] || []).flat();
  const primer = (state, split) => program(state).primer[split.name] || "";
  // Swap when the gym is busy (the owner, 2026-12-07): 2-3 substitutes per exercise that train the same muscles in the
  // same movement. f = rough load from the planned exercise's target (DB moves: weight per hand); null = find a
  // weight for the rep range. Your own history on the substitute always wins over the conversion.
  const SW = (name, f, why) => ({ name, f, why });
  const SWAPS = {
    "bench press": [SW("DB Bench Press", 0.4, "same press, no spotter needed: you can drop the dumbbells"), SW("Smith Machine Bench Press", null, "same bar path, fixed"), SW("Machine Chest Press", null, "same press on a machine")],
    "incline bench press": [SW("Incline DB Press", 0.4, "same angle, no spotter needed: you can drop the dumbbells"), SW("Incline Smith Press", null, "same angle, fixed bar"), SW("Machine Incline Press", null, "upper chest on a machine")],
    "back squat": [SW("Smith Machine Squat", null, "same squat, fixed bar"), SW("Hack Squat", null, "quads and glutes, no balance needed"), SW("Leg Press", null, "quads and glutes, back supported")],
    "hip thrust": [SW("Machine Hip Thrust", null, "same move, set up in seconds"), SW("Smith Machine Hip Thrust", null, "same move, fixed bar"), SW("Cable Pull-Through", null, "glutes and hamstrings on a cable")],
    // §21: seated leg curl and DB lunge are never offered (the owner 11 Dec); §23: nor the Bulgarian split squat (13 Dec)
    "lying leg curl": [SW("Lying Leg Curl (one leg)", 0.5, "one leg at a time, same machine"), SW("Stability-Ball Leg Curl", null, "bodyweight, no machine needed")],
    "seated leg curl": [SW("Lying Leg Curl", null, "the one you prefer"), SW("Stability-Ball Leg Curl", null, "bodyweight, no machine needed")],
    "romanian deadlift": [SW("DB Romanian Deadlift", 0.4, "same hinge, a dumbbell in each hand"), SW("Smith Machine RDL", null, "same hinge, fixed bar"), SW("Cable Pull-Through", null, "hamstrings and glutes on a cable")],
    "military press": [SW("Seated DB Shoulder Press", 0.35, "same press, a dumbbell in each hand"), SW("Smith Machine Shoulder Press", null, "same press, fixed bar"), SW("Machine Shoulder Press", null, "same press on a machine")],
    "wide-grip cable lat pulldown": [SW("Pull-Up", null, "same pull with your bodyweight (assisted is fine)"), SW("Close-Grip Lat Pulldown", 1, "same machine, other handle"), SW("Single-Arm Cable Pulldown", 0.45, "one arm at a time on any cable")],
    "cable row": [SW("Chest-Supported DB Row", 0.4, "same row, a dumbbell in each hand"), SW("One-Arm DB Row", 0.45, "same row, one side at a time"), SW("Machine Row", null, "same row on a machine")],
    "bent-over straight-arm lat pulldown": [SW("Straight-Arm Rope Pulldown", 1, "same move, rope on any cable"), SW("DB Pullover", null, "lats without a cable")],
    "cable lateral raise": [SW("DB Lateral Raise", 1, "same raise with a dumbbell"), SW("Lean-Away DB Lateral Raise", 1, "same raise, holding a post"), SW("Machine Lateral Raise", null, "same raise on a machine")],
    "incline db curl": [SW("DB Curl", 1, "same curl, standing"), SW("Cable Curl", null, "biceps on any cable"), SW("Hammer Curl", 1, "biceps and forearms")],
    "hammer curl": [SW("Rope Hammer Curl", null, "same grip on a cable"), SW("DB Curl", 1, "biceps with dumbbells"), SW("Cable Curl", null, "biceps on any cable")],
    "cable curl": [SW("DB Curl", null, "biceps with dumbbells"), SW("Z-Bar Curl", null, "biceps with a bar")],
    // coach spec §15 / 15b: Z-bar curl and DB twist curl take turns on Back day; the old curls stay as swaps
    "z-bar curl": [SW("Incline DB Curl", null, "your incline dumbbell curl"), SW("Cable Curl", null, "biceps on any cable")],
    "db twist curl": [SW("Hammer Curl", null, "biceps and forearms"), SW("Alternating DB Curl", null, "one arm at a time, no twist")],
    "barbell forearm curls": [SW("DB Wrist Curl", 0.4, "same move, a dumbbell in each hand"), SW("Forearm Cable Curls", null, "same move on a cable")],
    "high-cable wrist curl": [SW("DB Wrist Curl", null, "same move with dumbbells"), SW("Barbell Forearm Curls", null, "same move with a bar")],
    // coach spec §9c (the owner): the EZ bar versions first, own history each
    "low-cable reverse wrist curl": [SW("EZ-Bar Reverse Wrist Curl", null, "same move with the EZ bar"), SW("DB Reverse Wrist Curl", null, "same move with dumbbells"), SW("Forearm Cable Raises", null, "same move, both hands")],
    "cable reverse curl": [SW("EZ-Bar Reverse Curl", null, "same move with the EZ bar"), SW("Reverse Curl", null, "same move with a bar"), SW("Hammer Curl", null, "forearms and biceps with dumbbells")],
    "forearm cable raises": [SW("DB Reverse Wrist Curl", null, "same move with dumbbells"), SW("Reverse Curl", null, "forearms and biceps with a bar")],
    "machine chest press": [SW("DB Bench Press", null, "same press, you can drop the dumbbells"), SW("Smith Machine Bench Press", null, "same press, fixed bar")],
    "machine fly": [SW("Low-to-High Cable Fly", null, "your cable fly, low to high"), SW("DB Fly", null, "chest fly with dumbbells")],
    "low-to-high cable fly": [SW("Incline DB Fly", null, "same upper-chest fly with dumbbells"), SW("Pec Deck", null, "chest fly on a machine")],
    "tricep cable pushdown": [SW("Rope Pushdown", 1, "same move, other handle"), SW("DB Kickback", null, "triceps with a dumbbell"), SW("Close-Grip Push-Up", null, "triceps, bodyweight")],
    "assisted pull-up": [SW("Band-Assisted Pull-Up", null, "same pull, a band takes some weight; log the reps"), SW("Negative Pull-Up", null, "jump up, lower for 3-5 s; log the reps"), SW("Wide-Grip Cable Lat Pulldown", null, "same muscles on a cable")],
    "back extension": [SW("Reverse Hyperextension", null, "same muscles, hips fixed"), SW("Cable Pull-Through", null, "glutes and hamstrings on a cable"), SW("Lying Leg Curl", null, "hamstrings on a machine")],
    "assisted dip": [SW("Machine Dip", null, "same dip on a machine"), SW("Close-Grip Bench Press", null, "triceps and chest with a bar"), SW("Bench Dip", null, "triceps, bodyweight")],
    "leg press": [SW("Smith Machine Squat", null, "squat on a fixed bar with safety stops"), SW("Goblet Squat", null, "squat holding one dumbbell, easy to bail")],
    "single-leg leg press": [SW("Leg Extension (one leg)", null, "one leg at a time on a machine"), SW("Lying Leg Curl (one leg)", null, "one leg at a time, hamstrings")],
    "leg extension": [SW("Sissy Squat", null, "quads, bodyweight"), SW("Spanish Squat", null, "quads with a band behind the knees")],
    "overhead tricep cable extension with bar": [SW("Overhead DB Extension", null, "same stretch, one dumbbell"), SW("Rope Overhead Extension", 1, "same move, rope handle"), SW("EZ-Bar Skull Crusher", null, "long head of the triceps")],
    "calf raise (smith)": [SW("Seated Calf Raise", null, "calves on a machine"), SW("Leg Press Calf Raise", null, "calves on the leg press"), SW("Single-Leg DB Calf Raise", null, "calves on a step")],
    "shrug": [SW("DB Shrug", 0.4, "same shrug, a dumbbell in each hand"), SW("Smith Machine Shrug", null, "same shrug, fixed bar"), SW("Cable Shrug", null, "traps on a cable")],
    // coach spec §12: archer pull swaps; face pulls are never suggested (they bother his collarbones)
    "archer cable pulls": [SW("Reverse Pec Deck", null, "rear shoulders on a machine"), SW("Bent-Over DB Rear Raise", null, "rear shoulders with dumbbells")],
    "hanging leg raise": [SW("Captain's Chair Knee Raise", null, "same move, back supported"), SW("Cable Crunch", null, "abs on a cable"), SW("Reverse Crunch", null, "abs on the floor")],
  };
  const DB_SWAP = /\bdb\b|dumbbell/i;
  // -> [{name, kg (about, or null), why, from: "history"|"converted"|"new"}] for the planned exercise `name`
  function swapsFor(state, name, target, day) {
    const list = SWAPS[String(name).toLowerCase().replace(/ \((wide|neutral|chin-up|one arm|one leg)\)$/, "")] || [];
    return list.map((x) => {
      const lw = lastWeight(state, x.name, day);
      if (lw && lw.kg != null) return { name: x.name, kg: lw.kg, why: x.why, from: "history" };
      if (x.f != null && target != null) {
        const step = DB_SWAP.test(x.name) ? 2 : 2.5, kg = Math.max(step, Math.round((target * x.f) / step) * step);
        return { name: x.name, kg, why: x.why, from: "converted" };
      }
      return { name: x.name, kg: null, why: x.why, from: "new" };
    });
  }
  // Calories for one session (the owner, 2026-12-07), net of what you'd burn sitting anyway, as an honest range.
  // Lifting: 2024 Compendium METs 3.5 (02054, multiple exercises, 8-15 reps) to 5.0 (02052, squats/deadlifts);
  // net kcal/min = (MET - 1) × body kg / 60. Time: ~1 min per working set + the rest after it (the owner rests 3 min).
  // Cardio: the machine's number × 0.9-1.0 (stair-climber displays ran ~12% high in UCSF's check; the owner never holds the rails).
  const KCAL_REST_MIN = 3, KCAL_SET_MIN = 1;
  function sessionKcal(state, iso, bodyKg, restMin = KCAL_REST_MIN) {
    const w = (state.workouts || {})[iso];
    const kgs = Object.keys(state.weights || {}).filter((k) => k <= iso).sort();
    const kg = Number(bodyKg) || (kgs.length ? Number(state.weights[kgs[kgs.length - 1]]) : 0);
    if (!w || !kg) return null;
    const sets = (w.exercises || []).filter((e) => e.done).reduce((n, e) => n + (Array.isArray(e.sets) && e.sets.length ? e.sets.length : 3), 0);
    const liftMin = sets * (KCAL_SET_MIN + restMin);
    const lift = [2.5, 4.0].map((m) => (m * kg * liftMin) / 60);
    const shown = cleanCardio(w.cardio).reduce((n, c) => n + (Number(c.kcal) || 0), 0);
    const lo = lift[0] + shown * 0.9, hi = lift[1] + shown;
    const r10 = (x) => Math.round(x / 10) * 10;
    return { kcal: r10((lo + hi) / 2), lo: r10(lo), hi: r10(hi), liftMin, sets, cardio: shown, bodyKg: kg };
  }
  // Recommended exercise order in a session (the owner, 2026-12-09): main lifts first while fresh, then other compounds,
  // isolation last (exercise-order research: what comes first performs best). Inside a tier, the next exercise is the
  // one that shares the fewest working muscles with the one just done (primary 2, secondary 1), so muscles get a
  // rest; ties keep the plan order. Done out of order? The rest is worked out again from what was done last.
  const MUSCLE_MAP = [
    [/jump|primer|box|broad/, ["quads", "glutes", "calves"], []],
    [/calf/, ["calves"], []],
    [/shrug/, ["traps"], []],
    [/leg raise|knee raise|crunch|plank|ab wheel|side bend/, ["abs"], ["hipflex"]],
    [/face pull|rear delt|reverse pec|pull-apart/, ["reardelt"], ["traps"]],
    [/lateral raise/, ["sidedelt"], ["traps"]],
    [/forearm|wrist/, ["forearms"], []],
    [/leg curl/, ["hamstrings"], []],
    [/curl/, ["biceps"], ["forearms"]],
    [/pushdown|kickback|tricep|skull|overhead ext|overhead db ext|rope overhead/, ["triceps"], []],
    [/fly|flye|pec deck|crossover/, ["chest"], ["frontdelt"]],
    [/dip/, ["chest", "triceps"], ["frontdelt"]],
    [/straight-arm|pullover/, ["lats"], ["triceps"]],
    [/pulldown|pull-up|pullup|\bchin/, ["lats"], ["biceps", "reardelt"]],
    [/\brow|archer/, ["back", "lats"], ["biceps", "reardelt"]],
    [/military|shoulder press|overhead press|ohp/, ["frontdelt", "triceps"], ["sidedelt", "abs"]],
    [/incline.*(press|bench)/, ["chest", "frontdelt"], ["triceps"]],
    [/bench|chest press|push-up/, ["chest", "triceps"], ["frontdelt"]],
    [/rdl|romanian|deadlift|pull-through|good morning|back extension|hip thrust/, ["hamstrings", "glutes"], ["lowback"]],
    [/split squat|lunge|step-up|single-leg/, ["quads", "glutes"], ["hamstrings"]],
    [/squat|leg press|hack/, ["quads", "glutes"], ["lowback"]],
    [/leg extension/, ["quads"], []],
  ];
  function musclesOf(name) {
    const n = String(name).toLowerCase(), out = {};
    for (const [re, pri, sec] of MUSCLE_MAP) if (re.test(n)) { pri.forEach((m) => (out[m] = 2)); sec.forEach((m) => (out[m] = out[m] || 1)); break; }
    return out;
  }
  const MAIN_RE = /^(back squat|bench press|military press|squat|deadlift|overhead press|leg press|machine chest press)$/i;
  function tierOf(name) {
    const n = String(name).toLowerCase();
    if (/jump|primer/.test(n)) return 0;
    if (MAIN_RE.test(n)) return 1;
    if (/lateral raise|face pull|curl|pushdown|kickback|fly|flye|calf|shrug|leg raise|straight-arm|forearm|wrist|extension|crunch|rear delt|pec deck|pull-apart/.test(n)) return 3;
    return 2;
  }
  function overlap(a, b) {
    const x = musclesOf(a), y = musclesOf(b);
    return Object.keys(x).reduce((n, m) => n + (y[m] ? Math.min(x[m], y[m]) : 0), 0);
  }
  // names: the session's exercises in plan order; done: names already done; last: the one done most recently
  // -> the names still to do, in the recommended order
  function recommendOrder(names, done, last) {
    const doneSet = new Set((done || []).map((x) => x.toLowerCase()));
    let rest = names.map((n, i) => ({ n, i, t: tierOf(n) })).filter((x) => !doneSet.has(x.n.toLowerCase()));
    const out = [];
    let prev = last || null;
    while (rest.length) {
      const t = Math.min(...rest.map((x) => x.t));
      // The owner, 2026-12-09: once something is done, a fresh muscle beats "main lift first": all compounds (tiers 1-2)
      // compete on overlap with what was just done, then tier, then plan order. A primer still goes first.
      const pool = prev && (t === 1 || t === 2) ? rest.filter((x) => x.t === 1 || x.t === 2) : rest.filter((x) => x.t === t);
      pool.sort((a, b) => (prev ? overlap(prev, a.n) - overlap(prev, b.n) : 0) || a.t - b.t || a.i - b.i);
      const pick = pool[0];
      out.push(pick.n);
      prev = pick.n;
      rest = rest.filter((x) => x !== pick);
    }
    return out;
  }
  // why last week fell short (chores_gym.short_week): busy = catch up; sick / sore = ease back in (the owner, 2026-12-07)
  // The owner, 2026-12-09: asked per missed session; "sore" dropped (training again eases soreness), "hurt" = something
  // actually hurts. Old "sore" answers still mean ease back in. Same as chores_gym.WHYS / week_why.
  const WHYS = ["busy", "sick", "hurt"], EASE_WHYS = ["sick", "hurt", "sore"];
  const WHY_LABEL = { busy: "Busy", sick: "Sick", hurt: "Something hurt" };
  function weekWhy(v) {
    const vals = (Array.isArray(v) ? v : [v]).filter((x) => WHYS.includes(x) || x === "sore");
    for (const w of ["sick", "hurt", "sore"]) if (vals.includes(w)) return w;
    return vals.includes("busy") ? "busy" : null;
  }
  function shortWeek(state, day) {
    const goal = Number(state.goal) || 0, prevMon = addDays(mondayOf(day), -7), prev = weekCount(state, prevMon);
    if (!goal || prev >= goal || !(state.done || []).some((x) => x < prevMon)) return null;
    if ((state.away || (state.breaks || []).length) && [...Array(7)].some((_, k) => isAwayDay(state, addDays(prevMon, k), day))) return null;
    const v = (state.short_why || {})[prevMon], missed = goal - prev;
    const whys = [...(Array.isArray(v) ? v : v ? Array(missed).fill(v) : []), ...Array(missed).fill(null)].slice(0, missed);
    return { week: prevMon, count: prev, goal, missed, whys, answered: whys.every(Boolean), why: weekWhy(v) };
  }
  // spec 24 (mirrors chores_gym.sick_early): the previous session ended early with "Feeling sick", within 14 days
  function sickEarly(state, day) {
    const ks = Object.keys(state.workouts || {}).filter((k) => k < day);
    if (!ks.length) return false;
    const last = ks.sort().pop(), e = cleanEarly(state.workouts[last].early), n = daysBetween(last, day);
    return !!(e && e.why === "sick" && n > 0 && n <= EARLY_SICK_DAYS);
  }
  function easeBack(state, day) {
    if (sickEarly(state, day)) return "sick";
    const sw = shortWeek(state, day), mon = mondayOf(day);
    const first = !(state.done || []).some((x) => x >= mon && x < day);
    return sw && EASE_WHYS.includes(sw.why) && first ? sw.why : "";
  }
  // after a short week, the next week pulls two overdue split days into one 4-exercise session (chores_gym.catch_up)
  function catchUp(state, day) {
    const splits = state.splits || [], goal = Number(state.goal) || 0;
    if (splits.length < 3 || !goal) return null;
    const mon = mondayOf(day), prev = weekCount(state, addDays(mon, -7));
    const done = (state.done || []).filter((x) => x >= mon && x < day).length;
    if (!(prev > 0 && prev < goal) || done >= goal - prev) return null;
    if (EASE_WHYS.includes(weekWhy((state.short_why || {})[addDays(mon, -7)]))) return null;   // ease back in instead
    if ((state.away || (state.breaks || []).length) && [...Array(7)].some((_, k) => isAwayDay(state, addDays(mon, -1 - k), day))) return null;
    const last = lastTrained(state, day), age = {};
    splits.forEach((sp, i) => { if (sp.groups.length) age[i] = Math.min(...sp.groups.map((g) => (last[g] ? daysBetween(last[g], day) : 999))); });
    const [a, b] = Object.keys(age).map(Number).sort((x, y) => age[y] - age[x] || x - y);
    return b !== undefined && age[b] >= 7 ? [a, b] : null;
  }
  function mergedNames(state, pair, day) {
    const out = [];
    for (const i of pair) for (const x of sessionNames(state, state.splits[i], day).slice(0, 2)) if (!out.includes(x)) out.push(x);
    return out;
  }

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
  const CHECKS = ["fresh", "ok", "tired", "unwell"], MAX_REPS = 50;   // "unwell": the owner, 2026-12-09
  function cleanReps(v) {
    // about how many reps on the heaviest set: a whole number 1-50, else null (same rule as chores_gym.clean_reps)
    let n = null;
    if (typeof v === "boolean") return null;
    if (typeof v === "number") n = v;
    else { const m = /^\s*(\d{1,3})\s*$/.exec(v == null ? "" : String(v)); n = m ? Number(m[1]) : null; }
    return n !== null && Number.isInteger(n) && n >= 1 && n <= MAX_REPS ? n : null;
  }
  const MAX_SETS = 12;
  function cleanSets(sets) {
    // the sets you did, in order: [{kg, reps}] (kg null = bodyweight); a set needs a weight or reps
    const out = [];
    for (const x of Array.isArray(sets) ? sets : []) {
      if (!isObj(x)) continue;
      const kg = cleanKg(x.kg), l = cleanSide(x.l), r = cleanSide(x.r);
      let reps = cleanReps(x.reps);
      if (l !== null || r !== null) reps = cleanReps(Math.min(...[l, r].filter((v) => v !== null)));   // spec §25: reps = the weaker side
      if (kg === null && reps === null) continue;
      const s = { kg, reps };
      if (x.more === true) s.more = true;
      if (Number.isInteger(x.aim) && x.aim > 0 && x.aim <= 100) s.aim = x.aim;   // the to-failure target shown (self-tuning)     // Coach C 13 Dec: a to-failure set he says had reps left
      if (l !== null) s.l = l;
      if (r !== null) s.r = r;
      if (x.check === true && (l !== null || r !== null)) s.check = true;   // Coach C 22 Dec: set 1 of a one-sided lift, each side on its own
      const gs = cleanKg(x.guess), gf = x.guess_from;                  // Coach C 18 Dec: the starting guess shown on set 1
      if (gs && typeof gf === "string" && gf.length > 0 && gf.length <= 120) { s.guess = gs; s.guess_from = gf; }
      out.push(s);
    }
    return out.slice(0, MAX_SETS);
  }
  // spec §25 (the owner, 13 Dec): one-sided lifts log a left and a right rep count; reps = the weaker side (same as chores_gym.clean_side)
  function cleanSide(v) {
    if (typeof v === "boolean") return null;
    const n = typeof v === "number" ? v : (/^\s*(\d{1,3})\s*$/.test(v == null ? "" : String(v)) ? Number(String(v).trim()) : null);
    return n !== null && Number.isInteger(n) && n >= 0 && n <= 100 ? n : null;
  }
  // Set styles (the owner, 2026-12-09): see chores_gym.STYLES. No style = straight sets.
  const STYLES = ["topset", "finisher"];
  function topSet(sets, assisted) {
    // the heaviest set (first on a tie; bodyweight counts below any weight). assisted: kg is the machine's help, so the
    // best set has the least help (bodyweight = none)
    let t = null;
    for (const x of sets) {
      if (assisted) { if (!t || (x.kg === null ? 0 : x.kg) < (t.kg === null ? 0 : t.kg)) t = x; }
      else if (!t || (x.kg === null ? -1 : x.kg) > (t.kg === null ? -1 : t.kg)) t = x;
    }
    return t;
  }
  // Coach spec 2026-12-10: assisted pull-ups and dips on one scale, assistance -> bodyweight -> added kg, one history.
  // "added": true on an exercise = kg is extra weight; without it kg on an assisted exercise is the machine's help.
  // Same as chores_gym RENAMED / is_scale / scale_value / scale_name.
  const RENAMED = { "supported dips": "Assisted Dip",
    "forearm cable curls": "High-Cable Wrist Curl (one arm)", "forearm cable curls (one arm)": "High-Cable Wrist Curl (one arm)",
    // coach spec §12: archer pull replaces face pulls; every spelling is one exercise, one arm
    "archer cable pulls": "Archer Cable Pulls (one arm)", "archer cable pull": "Archer Cable Pulls (one arm)", "archer pull": "Archer Cable Pulls (one arm)", "archer pulls": "Archer Cable Pulls (one arm)",
    "cable archer pull": "Archer Cable Pulls (one arm)", "cable archer pulls": "Archer Cable Pulls (one arm)", "cable archer pull (one arm)": "Archer Cable Pulls (one arm)",
    "archer pull (one arm)": "Archer Cable Pulls (one arm)", "archer pulls (one arm)": "Archer Cable Pulls (one arm)",
    "ez-bar curl": "Z-Bar Curl", "ez bar curl": "Z-Bar Curl", "z bar curl": "Z-Bar Curl",
    "calf raise (standing)": "Calf Raise (Smith)",
    "45° back extension": "Back Extension" };   // Coach C 18 Dec (the owner does it at 55°): no angle in the name
  const isScale = (name) => /\bassist/i.test(String(name || ""));
  const scaleValue = (name, kg, added) => (!isScale(name) ? null : kg == null ? 0 : added ? kg : -kg);
  const scaleName = (name, s) => (s == null || s < 0 || !isScale(name) ? name : String(name).replace(/^assisted\s+/i, ""));
  const sidesText = (x) => [x.l != null ? `L ${x.l}` : "", x.r != null ? `R ${x.r}` : ""].filter(Boolean).join(" · ");
  const setsText = (sets) => sets.map((x) => (x.l != null || x.r != null ? `${x.kg !== null ? `${+x.kg} kg` : "BW"} × ${sidesText(x)}` : (x.kg !== null ? String(+x.kg) : "BW") +
    (x.reps !== null ? `×${x.reps}` : x.kg !== null ? " kg" : ""))).join(", ");
  const cleanCheck = (v) => (CHECKS.includes(v) ? v : null);
  function cleanCheckOf(w) { if ("check" in w && cleanCheck(w.check) === null) delete w.check; cleanEarlyOf(w); }
  // spec 24: "Why are you stopping early?" saved as workout.early (mirrors chores_gym.clean_early)
  const EARLY_WHYS = ["time", "tired", "sick", "hurt", "busy"], EARLY_SICK_DAYS = 14, HURT_REPEAT_DAYS = 21;
  const EARLY_WHY_LABEL = { time: "Out of time", tired: "Tired", sick: "Feeling sick", hurt: "Something hurt", busy: "Machine was taken" };
  const EARLY_WHERE = ["shoulder", "elbow", "wrist", "neck", "upper back", "lower back", "hip", "knee", "ankle", "other"];
  const EARLY_SIDES = ["left", "right", "both"];
  function cleanEarly(v) {
    if (!isObj(v) || !EARLY_WHYS.includes(v.why)) return null;
    const out = { why: v.why, skipped: (Array.isArray(v.skipped) ? v.skipped : []).filter((x) => typeof x === "string" && x.trim()).map((x) => x.trim().slice(0, 80)).slice(0, 20), lift: null, where: null, side: null };
    if (v.why === "hurt") {
      out.lift = typeof v.lift === "string" && v.lift.trim() ? v.lift.trim().slice(0, 80) : null;
      out.where = EARLY_WHERE.includes(v.where) ? v.where : null;
      out.side = EARLY_SIDES.includes(v.side) ? v.side : null;
    }
    return out;
  }
  function cleanEarlyOf(w) { if ("early" in w) { const e = cleanEarly(w.early); if (e) w.early = e; else delete w.early; } }
  const earlyText = (w) => {       // the one line "Stopped early: ..." (PC session view)
    const e = cleanEarly((w || {}).early);
    return e ? `Stopped early: ${EARLY_WHY_LABEL[e.why]}` + (e.why === "hurt" && e.lift ? ` (${e.lift}, ${[e.where, e.side].filter(Boolean).join(" ")})` : "") : "";
  };
  // it hurt last time on this lift (the very next session with it only) -> {where, side, date} | null (mirrors chores_gym.hurt_flag)
  function hurtFlag(state, name, day) {
    const want = String(name).trim().toLowerCase();
    for (const iso of Object.keys(state.workouts || {}).sort().reverse()) {
      if (iso >= day) continue;
      const w = state.workouts[iso] || {};
      const had = (w.exercises || []).map(cleanExercise).filter(Boolean).some((x) => x.name.toLowerCase() === want && x.done);
      const e = cleanEarly(w.early), hit = e && e.why === "hurt" && (e.lift || "").toLowerCase() === want && e.where;
      if (hit) return { where: e.where, side: e.side, date: iso };
      if (had) return null;
    }
    return null;
  }
  const hurtNote = (f) => `Last time your ${f.where}${f.side ? ` (${f.side})` : ""} hurt on this. Start light, stop if it hurts, or swap.`;
  function cleanExercise(e) {
    if (!isObj(e)) return null;
    let name = String(e.name || "").trim();
    if (!name) return null;
    name = RENAMED[name.toLowerCase()] || name;
    const added = !!e.added && isScale(name);
    let done, kg, sets = [];
    if ("done" in e) {
      done = !!e.done; kg = cleanKg(e.kg);
      sets = done ? cleanSets(e.sets) : [];
      if (sets.length) kg = topSet(sets, isScale(name) && !added).kg;          // the heaviest set is the exercise's weight
    }
    else if (Array.isArray(e.sets)) {                 // per-set form: the heaviest set
      const kgs = e.sets.filter(isObj).map((x) => cleanKg(x.kg));
      done = kgs.length > 0;
      const real = kgs.filter((k) => k !== null);
      kg = real.length ? Math.max(...real) : null;
    } else if (e.sets != null) { done = true; kg = cleanKg(e.kg); }   // first form: one weight for all sets
    else { done = false; kg = null; }                 // just a name: lined up
    const out = { name, kg: done ? kg : null, done };
    if (added && done) out.added = true;
    const note = String(e.note || "").trim().slice(0, 200);
    if (note) out.note = note;
    const style = STYLES.includes(e.style) ? e.style : null;
    if (style && done) out.style = style;
    let reps = sets.length ? topSet(sets, isScale(name) && !added).reps : done && "done" in e ? cleanReps(e.reps) : null;   // older forms' reps were planned
    if (style && sets.length) { out.kg = sets[0].kg; reps = sets[0].reps; }   // a varied style: judged on set 1
    if (reps !== null) out.reps = reps;
    if (sets.length) out.sets = sets;
    // Extras in rest (the owner, 2026-12-16): extra_of = the host lift it was done beside; extra = a stand-alone extra.
    // An extra has no place in the lift order (no pos / plan), so it never counts as late or out of order.
    // A lift of the day moved under a host as its extra (planned: true, the owner 16 Dec) keeps its plan, progression and failure
    // set and counts as a lift (no `extra`), but has no place in the order either; home = its place in the list before the move.
    const host = String(e.extra_of || "").trim().slice(0, 80);
    if (host) out.extra_of = host;
    const planned = !!host && e.planned === true;
    if (planned) { out.planned = true; if (Number.isInteger(e.home) && e.home >= 0 && e.home <= 60) out.home = e.home; }
    else if (host || e.extra === true) out.extra = true;
    // spec §22: the order it was actually started in (pos), its planned place then (plan) and when (at)
    if (!out.extra && !planned) for (const k of ["pos", "plan"]) if (done && Number.isInteger(e[k]) && e[k] >= 1 && e[k] <= 40) out[k] = e[k];
    if (done && typeof e.at === "string" && e.at) out.at = e.at.slice(0, 25);
    return out;
  }
  // An extra done between the sets of a lift (or alone). Not a lift: not in lift counts, order, ladder or progression.
  // A planned lift moved under a host (planned: true) is NOT an extra in this sense: it stays a lift. isNested: shown under a host.
  const isExtra = (e) => !!(e && (e.extra_of || e.extra) && !e.planned);
  const isNested = (e) => !!(e && e.extra_of);
  const liftsOf = (exs) => (exs || []).filter((e) => !isExtra(e));
  // Coach C 2026-12-16: extras that suit a host lift. Exact library names (exercises.js); same table as chores_gym.EXTRA_FOR.
  const EXTRA_POOL = ["DB Lateral Raise", "Calf Raise (Seated)", "Cable Crunch", "Plate Side Bend (standing)"];
  const EXTRA_FOR = [
    [/\brow|pulldown|pull-?up|chin-?up|pullover|straight-arm|face pull|archer|deadlift|\brdl\b|romanian|good ?morning|back extension|hip thrust/,
      ["DB Lateral Raise", "Calf Raise (Seated)", "Cable Crunch", "Plate Side Bend (standing)"]],
    [/squat|\bleg\b|lunge|step-?up|hack|calf/, ["DB Lateral Raise", "DB Curl", "Tricep Pushdown", "Cable Crunch"]],
    [/press|bench|\bdip|push-?up|\bfly\b|pec deck|military/, ["Calf Raise (Seated)", "Leg Curl (Seated)", "Cable Crunch"]],
  ];
  const EXTRA_AVOID = [[/lateral raise|front raise|rear|face pull|shoulder/, "DB Lateral Raise"], [/calf/, "Calf Raise (Seated)"],
    [/crunch|plank|leg raise|ab wheel|side bend/, "Cable Crunch"], [/crunch|plank|leg raise|ab wheel|side bend/, "Plate Side Bend (standing)"],
    [/curl/, "DB Curl"], [/pushdown|tricep|skull/, "Tricep Pushdown"], [/leg curl/, "Leg Curl (Seated)"]];
  const EXTRA_CUE = "Stop with 1-2 reps left";
  function extraSuggest(host, check) {         // no suggestions on a Tired / Not well day (searching and adding by hand still work)
    if (check === "tired" || check === "unwell") return [];
    const h = String(host || "").toLowerCase(), hit = EXTRA_FOR.find(([re]) => re.test(h));
    return (hit ? hit[1] : EXTRA_POOL).filter((n) => !EXTRA_AVOID.some(([re, bad]) => re.test(h) && bad === n));
  }
  const _exsRev = (state, before) => Object.keys((state && state.workouts) || {}).sort().reverse().filter((iso) => !(before && iso >= before))
    .map((iso) => (state.workouts[iso].exercises || []).map(cleanExercise).filter(Boolean).reverse());
  function recentExtras(state, before, limit = 5) {   // the last 5 different extras he logged, newest first
    const out = [];
    for (const exs of _exsRev(state, before)) for (const e of exs)
      if (e.done && isExtra(e) && !out.some((o) => o.toLowerCase() === e.name.toLowerCase())) out.push(e.name);
    return out.slice(0, limit);
  }
  function lastExtraWith(state, host, before) {       // the extra he last did beside this host lift, or null
    const lo = String(host || "").toLowerCase();
    for (const exs of _exsRev(state, before)) for (const e of exs) if (e.done && String(e.extra_of || "").toLowerCase() === lo) return e.name;
    return null;
  }
  // finisher shift fields (Coach C 18 Dec): target = the kcal it was planned at, short = stopped early, swap = picked by hand
  function cardioExtra(c) {
    const o = {}, t = num(c.target);
    if (t !== null && t > 0 && t < 10000) o.target = Math.floor(t + 0.5);
    if (c.short === true) o.short = true;
    if (c.swap === true) o.swap = true;
    return o;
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
        out.push({ machine: m, kcal: Math.floor(n + 0.5), when: CARDIO_WHEN.includes(c.when) ? c.when : "end", ...cardioExtra(c) });
    }
    out.sort((a, b) => CARDIO_WHEN.indexOf(a.when) - CARDIO_WHEN.indexOf(b.when));
    return out.slice(0, MAX_CARDIO);
  }
  // Coach C 14 Dec (the owner: tap the warm-up / finisher like a lift and pick a variation; "just variations on
  // stairmaster"): Stairmaster-only options. kcal = what a tick logs (the machine shows kcal); only the Steady finisher
  // counts for the monthly test. The logged machine reads "Stairmaster" for the default, "Stairmaster · Pyramid" etc.
  const STAIR_CUES = ["Stand tall, hands light on the rails, don't hang on them.", "Whole foot on the step.", "A pace you can hold to the end."];
  const STAIR = {
    start: [
      { key: "steady", name: "Steady", target: "Level 3-4 until 50 kcal, about 5 min", kcal: 50 },
      { key: "ramp", name: "Ramp", target: "Start at level 2, one level up each minute to 5, about 5 min", kcal: 50 },
      { key: "side", name: "Side steps", target: "Level 2-3: 1 min facing left, 1 min facing right, then 3 min forward", kcal: 50, legs: "suggest" },
    ],
    end: [
      { key: "steady", name: "Steady", target: "Level 6 until 100 kcal, about 10-12 min", kcal: 100, test: true },
      { key: "short", name: "Short", target: "Level 7 until 50 kcal, about 5 min", kcal: 50 },
      { key: "pyramid", name: "Pyramid", target: "1 min each at levels 5-6-7-8-7-6-5, then level 6 until 100 kcal", kcal: 100 },
      { key: "double", name: "Double steps", target: "Level 4-5, every other step, until 100 kcal", kcal: 100, legs: "avoid" },
      { key: "intervals", name: "Intervals", target: "6 × (30 s at level 10 + 60 s at level 4-5), then 2 min easy, about 11 min", kcal: 100 },
    ],
  };
  const STAIR_WHY = { start: "Warms your joints and raises your pulse before lifting.", end: "Your goal: stairs without gasping. This is the closest training for it." };
  // the options for a slot. legs = {today, tomorrow} (is today / tomorrow a Legs day): side steps suggested before Legs
  // day; double steps left out on Legs day and the day before.
  function stairOptions(when, legs = {}) {
    return (STAIR[when] || []).filter((o) => !(o.legs === "avoid" && (legs.today || legs.tomorrow)))
      .map((o) => ({ ...o, suggested: o.legs === "suggest" && !!(legs.today || legs.tomorrow) }));
  }
  const stairMachine = (o) => (!o || o.key === "steady" ? "Stairmaster" : `Stairmaster · ${o.name}`);
  // which option a logged machine name was ("Cardio" / "Stairmaster" = Steady)
  const stairOf = (when, machine) => { const m = /·\s*(.+)$/.exec(String(machine || "")); return (STAIR[when] || []).find((o) => m && o.name.toLowerCase() === m[1].trim().toLowerCase()) || (STAIR[when] || [])[0] || null; };
  // the last logged bout of that slot before `day`: {day, machine, kcal}
  function lastCardio(state, when, day) {
    for (const iso of Object.keys((state && state.workouts) || {}).sort().reverse()) {
      if (day && iso >= day) continue;
      const c = cleanCardio(state.workouts[iso].cardio).filter((x) => x.when === when).pop();
      if (c) return { day: iso, machine: c.machine, kcal: c.kcal };
    }
    return null;
  }
  const cardioKcal = (cardio) => cleanCardio(cardio).reduce((a, c) => a + c.kcal, 0);
  const cardioText = (c) => `${c.when === "start" ? "Warm-up" : "Finisher"} cardio ${c.kcal} kcal`;
  function cleanWorkout(exercises, cardio, early) {
    const out = (exercises || []).map(cleanExercise).filter(Boolean), e = cleanEarly(early);
    return e ? { exercises: out, cardio: cleanCardio(cardio), early: e } : { exercises: out, cardio: cleanCardio(cardio) };
  }
  const SPLIT_RENAMED = { "Legs, traps & core": "Legs & core" };    // coach 2026-12-10: no trap work on Legs day
  function migrate(state) {
    if ("weigh_tags" in state) state.weigh_tags = cleanWeighTags(state.weigh_tags);
    if ("measure_tags" in state) state.measure_tags = cleanMeasureTags(state.measure_tags);
    for (const sp of state.splits || []) if (sp && SPLIT_RENAMED[sp.name]) sp.name = SPLIT_RENAMED[sp.name];
    for (const k of ["presets", "accessories"]) {
      const d = state[k];
      if (d && typeof d === "object") for (const [o, n] of Object.entries(SPLIT_RENAMED)) if (o in d && !(n in d)) { d[n] = d[o]; delete d[o]; }
    }
    // RENAMED on his saved preset / accessory / tail lists too ("45° Back Extension" -> "Back Extension"); = chores_gym._rename_lists
    const walk = (v) => (typeof v === "string" ? RENAMED[v.toLowerCase()] || v : Array.isArray(v) ? v.map(walk) : v);
    const pd = state.program_def && typeof state.program_def === "object" ? state.program_def : {};
    for (const d of ["presets", "accessories", "tail"].flatMap((k) => [state[k], pd[k]])) {
      if (d && typeof d === "object" && !Array.isArray(d)) for (const sp of Object.keys(d)) d[sp] = walk(d[sp]);
    }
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
  // the weight on a session tile: {big, unit, sub, find}. Coach target first, else the last time (an assisted pull-up also
  // finds its other grips), else "Find your weight"; assisted kg reads "kg help"
  function tileWeight(state, name, t, before) {
    const reps = t && Array.isArray(t.range) ? `${t.range[0]}–${t.range[1]} reps` : "";
    const show = (kg, scale, sub) => (kg == null || scale === "bodyweight" ? { big: "BW", unit: "", sub, find: false }
      : { big: String(+kg), unit: scale === "assist" ? "kg help" : scale === "added" ? "kg added" : "kg", sub, find: false });
    if (t && (t.kind === "bodyweight" || t.scale === "bodyweight")) return show(null, null, reps || "last time");
    if (t && t.target != null) return show(t.target, t.scale, reps || "last time");
    const base = (n) => { const x = String(n).toLowerCase(); return x.startsWith("assisted pull-up") ? "assisted pull-up" : x; };
    for (const iso of Object.keys(state.workouts || {}).sort().reverse()) {
      if (iso >= before) continue;
      const e = exsOf(state, iso).find((x) => x.done && base(x.name) === base(name));
      if (e) return show(e.kg, !isScale(name) ? null : !(e.kg > 0) ? "bodyweight" : e.added ? "added" : "assist", "last time");
    }
    return { big: "Find your weight", unit: "", sub: reps || "first time", find: true };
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
  function lastSets(state, name, before) {
    // {sets, date} from the last time you logged this exercise before `before` (one set if only a weight was logged)
    for (const iso of Object.keys(state.workouts || {}).sort().reverse()) {
      if (iso >= before) continue;
      for (const e of exsOf(state, iso))
        if (e.name.toLowerCase() === name.toLowerCase() && e.done)
          return { sets: e.sets || [{ kg: e.kg, reps: "reps" in e ? e.reps : null }], date: iso };
    }
    return null;
  }
  function lastNote(state, name, before) {
    // {note, date}: the latest note on this exercise before `before` (bar height, seat ...), or null
    for (const iso of Object.keys(state.workouts || {}).sort().reverse()) {
      if (iso >= before) continue;
      for (const e of exsOf(state, iso))
        if (e.name.toLowerCase() === name.toLowerCase() && e.note) return { note: e.note, date: iso };
    }
    return null;
  }
  // The owner 13 Dec: a starting note for lifts set up a special way, used only when the lift has no note of its own
  const DEFAULT_NOTES = { "machine chest press (one arm)": "Side-on: working shoulder almost touching the backrest, free hand on the seat. Press across the body." };
  const defaultNote = (name) => DEFAULT_NOTES[String(name || "").toLowerCase()] || null;
  const weightText = (kg) => (kg != null ? `${+kg} kg` : "bodyweight");
  const exerciseText = (e) => `${e.name}  ${!e.done ? "not started" : e.sets ? setsText(e.sets) : weightText(e.kg)}`;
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
  // a renamed host (swap, one arm, Z-bar) keeps its extras: they follow its new name
  const renameHost = (w, from, to) => { for (const x of w.exercises) if (x.extra_of && x.extra_of.toLowerCase() === String(from).toLowerCase()) x.extra_of = to; };

  function toggle(list, iso, on) {
    const i = list.indexOf(iso);
    if (on && i < 0) { list.push(iso); list.sort(); }
    if (!on && i >= 0) list.splice(i, 1);
  }
  const gymActions = {
    // "Weights on this machine" (Coach C 18 Dec): his own setting for a lift's machine; null clears it (learned again)
    setMachine(s, name, spec) {
      if (!s.machine_weights || typeof s.machine_weights !== "object" || Array.isArray(s.machine_weights)) s.machine_weights = {};
      const c = cleanMachine(spec);
      if (c) s.machine_weights[machineKey(name)] = c; else delete s.machine_weights[machineKey(name)];
    },
    markDone(s, iso, on = true) {
      toggle(s.done, iso, on);
      if (on && Array.isArray(s.watch)) toggle(s.watch, iso, false);      // marked in the app: your own visit now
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
      const w = cleanWorkout(exercises, cardio, old.early);
      if (wasOpen) w.open = true;
      if (check) w.check = check;
      if (w.exercises.length || w.cardio.length || wasOpen) s.workouts[iso] = w; else delete s.workouts[iso];
    },
    // live session: log as you go (port of chores_gym start_workout ... finish_workout)
    answerAsk(s, id, answer, today) {   // the coach's "what's going on?" (chores_gym.answer_ask)
      s.asks = s.asks && typeof s.asks === "object" ? s.asks : {};
      if (ASK_ANSWERS.includes(answer)) s.asks[id] = { a: answer, on: today }; else delete s.asks[id];
    },
    setShortWhy(s, week, why, index, missed) {
      // index undefined: one answer for the week (old form); else missed session `index` of `missed`
      s.short_why = s.short_why && typeof s.short_why === "object" ? s.short_why : {};
      if (index === undefined || index === null) { if (WHYS.includes(why)) s.short_why[week] = why; else delete s.short_why[week]; return; }
      const cur = s.short_why[week], n = Math.max(missed || 0, index + 1);
      const lst = [...(Array.isArray(cur) ? cur : cur ? Array(n).fill(cur) : []), ...Array(n).fill(null)].slice(0, n);
      lst[index] = WHYS.includes(why) ? why : null;
      if (lst.some(Boolean)) s.short_why[week] = lst; else delete s.short_why[week];
    },
    startWorkout(s, iso, groups, preset, check) {
      if (finishedOn(s, iso)) return;      // one session a day: never merge into a finished one (11 Dec)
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
        if (ex.done) {
          Object.assign(w.exercises[i], { kg: ex.kg, done: true });
          if ("reps" in ex) w.exercises[i].reps = ex.reps;
          if (ex.sets) w.exercises[i].sets = ex.sets; else delete w.exercises[i].sets;
        }
        return i;
      }
      w.exercises.push(ex);
      return w.exercises.length - 1;
    },
    swapExercise(s, iso, index, name) {
      // the gym is busy: another exercise in the same slot. Before any set: the slot is renamed. After some sets
      // (the machine got taken mid-exercise): those sets stay on the original and the substitute goes right after
      // it for the rest. -> the index to log next.
      const w = workoutOf(s, iso), e = exAt(w, index), n = String(name || "").trim();
      if (!e || !n) return index;
      const j = w.exercises.findIndex((x, k) => k !== index && x.name.toLowerCase() === n.toLowerCase());
      if (e.done) {
        if (j >= 0) return j;
        const ex = cleanExercise({ name: n });
        if (!ex) return index;
        w.exercises.splice(index + 1, 0, ex);
        return index + 1;
      }
      if (j >= 0) { w.exercises.splice(index, 1); return j > index ? j - 1 : j; }
      renameHost(w, e.name, n); e.name = n;
      return index;
    },
    setStyle(s, iso, index, style) {   // the set style used today ("straight" or null clears it: the optional part)
      const w = workoutOf(s, iso), e = exAt(w, index);
      if (!e) return;
      if (STYLES.includes(style)) e.style = style; else delete e.style;
    },
    toggleOneArm(s, iso, index) {
      // one arm <-> both arms for this exercise today (sets already logged go with it). -> the new name or null
      const w = workoutOf(s, iso), e = exAt(w, index);
      if (!e || !canOneArm(e.name)) return null;
      const n = oneArmName(e.name, !isOneArm(e.name));
      if (w.exercises.some((x, k) => k !== index && x.name.toLowerCase() === n.toLowerCase())) return null;
      renameHost(w, e.name, n); e.name = n;
      return n;
    },
    toggleOneLeg(s, iso, index) {
      // one leg <-> both legs for this exercise today (Leg Extension, Lying Leg Curl). -> the new name or null
      const w = workoutOf(s, iso), e = exAt(w, index);
      if (!e || !canOneLeg(e.name)) return null;
      const n = oneLegName(e.name, !isOneLeg(e.name));
      if (w.exercises.some((x, k) => k !== index && x.name.toLowerCase() === n.toLowerCase())) return null;
      renameHost(w, e.name, n); e.name = n;
      return n;
    },
    toggleTwin(s, iso, index) {
      // cable <-> Z-bar for this exercise today (spec 9d; only before the first set). -> the new name or null
      const w = workoutOf(s, iso), e = exAt(w, index), n = e && twinOf(e.name);
      if (!n || w.exercises.some((x, k) => k !== index && x.name.toLowerCase() === n.toLowerCase())) return null;
      renameHost(w, e.name, n); e.name = n;
      return n;
    },
    addExtraSet(s, iso, host, name, set) {
      // one set of an extra (the owner, 2026-12-16): an exercise entry with extra_of = the host lift, right after the host and
      // its other extras; a stand-alone extra (no host) goes last. One entry a day per name. -> its index, -1 if not saved.
      const w = workoutOf(s, iso, true), nm = String(name || "").trim();
      if (!w || !nm || !cleanSets([set]).length) return -1;
      const lo = nm.toLowerCase(), exs = w.exercises;
      let ix = exs.findIndex((x) => x.name.toLowerCase() === lo);
      if (ix >= 0 && !isExtra(exs[ix])) return -1;          // a lift of the day by that name: never turned into an extra
      if (ix < 0) {
        const hi = host ? exs.findIndex((x) => !isExtra(x) && x.name.toLowerCase() === String(host).toLowerCase()) : -1;
        const fresh = cleanExercise({ name: nm, extra: true, ...(hi >= 0 ? { extra_of: exs[hi].name } : {}) });
        if (hi >= 0) {
          let at = hi + 1;
          while (at < exs.length && isExtra(exs[at]) && String(exs[at].extra_of || "").toLowerCase() === exs[hi].name.toLowerCase()) at++;
          exs.splice(at, 0, fresh); ix = at;
        } else { exs.push(fresh); ix = exs.length - 1; }
      }
      gymActions.setSets(s, iso, ix, [...(exs[ix].sets || []), set]);
      return ix;
    },
    moveToExtra(s, iso, name, host) {
      // B (the owner, 16 Dec): a lift still waiting in today's session becomes an extra of the host: it moves right after the host
      // (and its other extras), keeps its plan and counts as a lift (extra_of + planned: true). -> its new index, -1 if not moved.
      const w = workoutOf(s, iso), exs = w && w.exercises, lo = String(name || "").toLowerCase();
      if (!exs) return -1;
      const ix = exs.findIndex((x) => x.name.toLowerCase() === lo);
      if (ix < 0 || exs[ix].done || isNested(exs[ix]) || isExtra(exs[ix])) return -1;
      const hi = exs.findIndex((x, k) => k !== ix && !isNested(x) && !isExtra(x) && x.name.toLowerCase() === String(host || "").toLowerCase());
      if (hi < 0) return -1;
      const [x] = exs.splice(ix, 1);
      const h = hi > ix ? hi - 1 : hi;
      let at = h + 1;
      while (at < exs.length && isNested(exs[at]) && String(exs[at].extra_of).toLowerCase() === exs[h].name.toLowerCase()) at++;
      Object.assign(x, { extra_of: exs[h].name, planned: true, home: ix });
      exs.splice(at, 0, x);
      return at;
    },
    doOwnLift(s, iso, index) {
      // "Do as its own lift": a moved lift goes back to the main list at its original place. -> its new index, -1 if not nested.
      const w = workoutOf(s, iso), exs = w && w.exercises, x = exAt(w, index);
      if (!x || !x.planned || !x.extra_of) return -1;
      const home = Number.isInteger(x.home) ? x.home : exs.length;
      exs.splice(index, 1);
      delete x.extra_of; delete x.planned; delete x.home;
      const at = Math.max(0, Math.min(home, exs.length));
      exs.splice(at, 0, x);
      return at;
    },
    removeExercise(s, iso, index) {
      const w = workoutOf(s, iso);
      if (exAt(w, index)) { w.exercises.splice(index, 1); dropIfEmpty(s, iso); }
    },
    setWeight(s, iso, index, kg) {     // the weight you used (heaviest set); blank = bodyweight
      const e = exAt(workoutOf(s, iso), index);
      if (e) { Object.assign(e, { kg: cleanKg(kg), done: true }); delete e.sets; }
    },
    clearWeight(s, iso, index) {       // back to lined up, not logged
      const e = exAt(workoutOf(s, iso), index);
      if (e) { Object.assign(e, { kg: null, done: false }); delete e.reps; delete e.sets; }
    },
    setSets(s, iso, index, sets, added) {     // the sets you did [{kg, reps}]; kg/reps on the exercise = the heaviest set
      // added (assisted pull-up / dip scale): true = kg is extra weight, false = kg is the machine's help, undefined = keep
      const w = workoutOf(s, iso), e = exAt(w, index);
      if (!e) return;
      const c = cleanSets(sets);
      if (!c.length) { gymActions.clearWeight(s, iso, index); return; }
      if (added !== undefined) { if (added && isScale(e.name)) e.added = true; else delete e.added; }
      const t = topSet(c, isScale(e.name) && !e.added);
      if (!e.pos && !isExtra(e) && !isNested(e)) {          // spec §22: first set of this exercise: stamp the order it was started in (no taps); extras have none
        e.pos = 1 + w.exercises.filter((x) => x !== e && x.pos).length;
        e.plan = 1 + w.exercises.slice(0, index).filter((x) => !isExtra(x) && !isNested(x)).length;
        e.at = new Date().toISOString().slice(0, 19);
      }
      Object.assign(e, { kg: t.kg, done: true, sets: c });
      if (t.reps !== null) e.reps = t.reps; else delete e.reps;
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
    finishWorkout(s, iso, early) {        // early (spec 24): {why, lift?, where?, side?}; "skipped" is filled in here
      const w = workoutOf(s, iso);
      if (w) {
        delete w.open;
        if (early) { const e = cleanEarly({ ...early, skipped: w.exercises.filter((x) => !x.done && !isExtra(x)).map((x) => x.name) }); if (e) w.early = e; }
        w.exercises = w.exercises.filter((e) => e.done);
        dropIfEmpty(s, iso);
      }
    },
    // spec §11: the Sunday waist check, in cm (0.5 steps), kept in gym.json "waist" {date: cm}
    logWaist(s, iso, cm) { gymActions.logBody(s, iso, "waist", cm); },
    // spec §18: "I'm away" on / off, and the answer to "Been away?" (chores_gym.set_away / end_away / answer_away)
    setAway(s, from, to, why, today) {
      if (!AWAY_WHYS.includes(why) || !from) return;
      gymActions.endAway(s, today);
      s.away = { from, to: to && to >= from ? to : null, why };
    },
    endAway(s, today) {
      const a = s.away;
      if (!a) return;
      const per = awayPeriods(Object.assign({}, s, { breaks: [] }), today);
      if (per.length) {
        const [frm, end0] = per[per.length - 1], y = addDays(today, -1), end = end0 < y ? end0 : y;
        if (end >= frm) (s.breaks = s.breaks || []).push({ from: frm, to: end, why: a.why });
      }
      s.away = null;
    },
    answerAway(s, answer, today) {
      const rs = (s.done || []).slice().sort();
      if (!rs.length) return;
      s.away_asked = rs[rs.length - 1];
      if (AWAY_WHYS.includes(answer)) s.away = { from: addDays(rs[rs.length - 1], 1), to: null, why: answer };
    },
    // spec §16: shoulders and arm on the first Sunday, gym.json "shoulders" / "arm" {date: cm}
    logBody(s, iso, key, cm) {
      if (!BODY_KEYS.includes(key)) return;
      s[key] = s[key] && typeof s[key] === "object" ? s[key] : {};
      if (cm === null || cm === undefined || cm === "") delete s[key][iso];
      else s[key][iso] = Math.round(Number(cm) * 10) / 10;
    },
    logWeight(s, iso, kg) {
      s.weights = s.weights || {};
      if (kg === null || kg === undefined || kg === "") delete s.weights[iso];
      else s.weights[iso] = Math.round(Number(kg) * 10) / 10;
    },
    setWeighTags(s, iso, tags) {
      const t = cleanWeighTag(tags), wt = s.weigh_tags && typeof s.weigh_tags === "object" ? s.weigh_tags : {};
      if (t) wt[iso] = t; else delete wt[iso];
      s.weigh_tags = cleanWeighTags(wt);
    },
    setMeasureTags(s, kind, iso, tags) {
      if (!MEASURE_OFFSETS[kind]) return;
      const t = cleanMeasureTag(kind, tags), mt = cleanMeasureTags(s.measure_tags);
      mt[kind] = mt[kind] || {};
      if (t) mt[kind][iso] = t; else delete mt[kind][iso];
      s.measure_tags = cleanMeasureTags(mt);
    },
    pick(s, iso) { toggle(s.picked, iso, true); toggle(s.skipped, iso, false); },
    skip(s, iso) { toggle(s.skipped, iso, true); toggle(s.picked, iso, false); },
    reset(s, iso) { toggle(s.picked, iso, false); toggle(s.skipped, iso, false); },
    // move a planned session to another day. split (optional, the moved day's split index) travels with it when
    // the new day is the next planned session (e.g. Friday's Back moved to today), via next_up
    moveSession(s, frm, to, split, today) {
      gymActions.pick(s, to); gymActions.skip(s, frm);
      if (Number.isInteger(split) && today && to >= today) {
        const week = planWeek(s, mondayOf(to), today), first = week.find((e) => e.date >= today && e.status === GYM.PLANNED);
        if (first && first.date === to) gymActions.makeNext(s, split, today);
      }
    },
    // "Move to next session": that split becomes the next planned session; the rotation carries on after it
    makeNext(s, split, today) { s.next_up = Number.isInteger(split) && split >= 0 && split < (s.splits || []).length ? { split, set: today } : null; },
  };

  // The owner, 2026-12-09: a set 3+ reps past its rep goal and past the top of the range was too light: the next set
  // fills in one step heavier (+2.5 kg, +5 kg on squat/deadlift/leg press over 60 kg, +2 kg small dumbbells).
  // Same step rule as chores_coach.step_for. -> {kg, add, text} or null. Not in an easy week.
  const TOO_LIGHT = 3, BIG_UP = /squat|deadlift|calf raise|leg press|hip thrust/i;
  // The owner 14 Dec: Smith machine lifts log plates added (both sides, no bar), 2.5 kg steps
  const isSmith = (name) => /smith/i.test(name || "");
  function stepFor(name, kg) {
    if (isSmith(name)) return 2.5;
    if (/leg press/i.test(name || "") && !/single|calf|one/i.test(name || "")) return 5;      // main lift: 5 kg steps
    if (/^machine chest press$/i.test(name || "")) return 5;                                   // §13: Chest main lift
    if (isAssisted(name)) return 5;                       // the assisted machine (coach spec 2026-12-10)
    if (REPS_FIRST.test(name || "")) return 2;            // a light dumbbell between the feet
    if (/\bdb\b|dumbbell/i.test(name || "") && kg < 20) return 2;
    return BIG_UP.test(name || "") && kg > 60 ? 5 : 2.5;
  }
  // mw (Coach C 18 Dec): the machine's weights (machineFor): the next set goes to the next real weight up
  function tooLight(name, kg, reps, range, goal, kind, check, scale, mw) {
    if (kind === "easy" || kg == null || !(kg > 0) || !reps || !Array.isArray(range) || range.length < 2) return null;
    const g = goal || range[0], margin = check === "fresh" ? TOO_LIGHT - 1 : TOO_LIGHT;   // Fresh: bumps at 2 over
    if (reps < Math.max(g + margin, range[1] + 1)) return null;
    if (isAssisted(name) && scale !== "added") {  // less help, not more weight (5 kg a step, never below bodyweight)
      const next = Math.max(0, kg - 5);
      return { kg: next, add: -5, text: next ? `${reps} reps, too easy: ${next} kg assistance` : `${reps} reps, too easy: bodyweight next` };
    }
    if (isAssisted(name)) return { kg: kg + 2.5, add: 2.5, text: `${reps} reps, too light: +2.5 kg added` };
    if (mw) {
      const up = nextKg(mw, kg, 1);
      if (up === null || !(up > kg)) return null;
      return { kg: up, add: r2(up - kg), text: `${reps} reps, too light: ${up} kg next set` };
    }
    const add = stepFor(name, kg), next = Math.round((kg + add) * 100) / 100;
    return { kg: next, add, text: `${reps} reps, too light: +${add} kg` };
  }

  // too heavy (Coach C, 2026-12-13, the owner: "7 when 12 was expected"): a set 2+ reps under the bottom of the range
  // means the weight is too heavy for this rep range, so the next set starts one step lighter (assisted: more help).
  // Reps falling set to set inside the range is normal and changes nothing. Never on bodyweight reps-first moves.
  const TOO_HEAVY = 2;
  // The owner 2026-12-13: most cable stacks can't go below 5 kg, so nothing suggests less on a cable exercise
  const CABLE = /cable|pulldown|pushdown|archer|face pull/i, CABLE_MIN = 5;
  const minKg = (name) => (CABLE.test(name || "") && !isAssisted(name) ? CABLE_MIN : 0);
  function tooHeavy(name, kg, reps, range, kind, scale, mw) {
    if (kind === "easy" || kg == null || !reps || !Array.isArray(range) || range.length < 2 || REPS_FIRST.test(name || "")) return null;
    if (reps > range[0] - TOO_HEAVY) return null;
    const why = `${reps} reps, under ${range[0]}`;
    if (isAssisted(name) && scale !== "added") return { kg: kg + 5, add: 5, down: true, text: `${why}: ${kg + 5} kg assistance next set` };
    if (!(kg > 0)) return null;
    const lo = minKg(name);
    if (lo && kg <= lo) return { kg: lo, add: 0, down: true, text: `${why}: ${lo} kg is the lightest this cable goes. Keep it and take the reps you get, or switch to one arm.` };
    const down = mw && !isAssisted(name) ? nextKg(mw, kg, -1) : null;      // Coach C 18 Dec: the next real weight down
    const step = down !== null ? r2(kg - down) : isAssisted(name) ? 2.5 : stepFor(name, Math.max(0, kg - 2.5)), next = Math.max(lo, Math.round((kg - step) * 100) / 100);
    if (next === kg) return null;
    return { kg: next, add: -step, down: true, text: `${why}: ${next} kg next set` };
  }

  // An exercise with no coach item (added mid-session): same rule as chores_coach.rep_range / effort_cue.
  // Isolation moves 12-20 reps with the last set to failure; everything else 8-12, stop 1-2 short.
  // coach spec 2026-12-10: hanging leg raise is "reps first" (bodyweight, 8-15, straight sets, stop 1-2 short)
  const ISOLATION = /lateral raise|forearm|pushdown|\bfly\b|flye|face pull|curl|calf raise|archer|tricep.*extension|straight-arm|shrug|crunch|side bend|leg extension|leg curl|rear delt|pec deck/i;
  const REPS_FIRST = /leg raise|knee raise/i;
  // coach spec §15: biceps curls use 8-12 (last set to failure); wrist / forearm curls stay 12-20
  const BICEP_CURL = /lying leg curl|z-bar curl|ez-bar curl|db twist curl|zottman|alternating db curl|incline db curl|hammer curl|^cable curl|^db curl/i;
  // a lift whose last set goes to failure (the coach's cue says so, else the isolation rule)
  // The owner 13 Dec: the to-failure aim should be hit about 4 times in 10. The reach above the predicted max starts at 2
  // and tunes itself from logged {aim, reps}: this lift's last 10 once it has 10, else all lifts' last 20 (needs 8+).
  function failReach(state, name) {
    const lo = String(name || "").toLowerCase(), mine = [], all = [];
    for (const day of Object.keys((state && state.workouts) || {}).sort().reverse()) {
      for (const ex of state.workouts[day].exercises || []) for (const st of ex.sets || []) {
        if (!st.aim || st.reps == null) continue;
        const hit = Number(st.reps) >= st.aim;
        if (all.length < 20) all.push(hit);
        if (String(ex.name || "").toLowerCase() === lo && mine.length < 10) mine.push(hit);
      }
    }
    const xs = mine.length >= 10 ? mine : all.length >= 8 ? all : null;
    if (!xs) return 2;
    const rate = xs.filter(Boolean).length / xs.length;
    return rate > 0.5 ? 3 : rate < 0.3 ? 1 : 2;
  }
  // 14 Dec fix: only a real to-failure cue counts. "Stop 1-2 reps short of failure" and the no-spotter "never to failure"
  // used to match /failure/, so every compound's last set was tagged To failure (same test as chores_coach / PC toFail)
  const FAIL_CUE = /to failure/i, NOT_FAIL = /never to failure|short of failure|not to failure/i;
  const failCue = (t) => FAIL_CUE.test(t || "") && !NOT_FAIL.test(t || "");
  // Coach C 15 Dec (the owner, replacing the 14 Dec "one special lift" rule): the last set of EVERY isolation lift goes to
  // failure (the coach's to-failure cue; an added lift without a coach item follows the default cue: isolation only).
  // Never: main lifts, incline presses, assisted pull-up / dip (their cues say stop short), easy, Tired / Not well.
  // The lift that gets a set style today has no failure set: the caller leaves it out (session.js: !plan).
  // Coach C 15 Dec (the owner: "not on lifts that can harm me like bench press if im alone"): ONE explicit SAFE list decides
  // which lifts ever go to failure; anything not on it (unknown / new lifts too) never does, whatever a cue says.
  // Same list and matching as chores_coach.FAIL_SAFE / is_fail_safe (tests/test_failure_sets.py checks they are identical).
  // Patterns match the lower-case base name (RENAMED alias, " (one arm)" / " (one leg)" / "One-Arm " dropped).
  const FAIL_SAFE = [
    "^(machine fly|pec deck|chest fly machine)$",
    "^reverse pec deck$",
    "^(tricep cable pushdown|tricep pushdown)$",
    "^overhead tricep cable extension( with bar| [(]wide[)])?$",
    "^(db|cable) lateral raise$",
    "^z-bar curl$",
    "^db twist curl$",
    "wrist curl",
    "reverse curl",
    "^(barbell )?forearm (cable )?curls$",
    "^leg extension$",
    "^(lying|seated) leg curl$",
    "^leg curl [(](lying|seated)[)]$",
    "calf raise",
    "^(kneeling )?straight-arm (rope |lat )?pulldown$",
    "^archer cable pulls?$",
    "^face pulls?$",
    "^cable crunch$",
    "^(low-to-high )?cable fly$",
    "^((alternating )?db|cable|preacher|incline db|barbell|(rope )?hammer) curl$",
    "^rope pushdown$",
    "^tricep cable extension$",
    "^rope overhead (cable )?extension$",
    "^((machine|lean-away db) )?lateral raise$",
    "^front raise$",
    "^rear delt fly$",
    "^bent-over db rear raise$",
    "^(barbell )?forearm (cable )?raises$",
    "^forearm cable pulldown$",
    "shrug",
    "^reverse crunch$"];
  const FAIL_SAFE_RE = FAIL_SAFE.map((x) => new RegExp(x));
  const failBase = (name) => {
    let n = String(name || "").toLowerCase().split(/\s+/).filter(Boolean).join(" ");
    n = String(RENAMED[n] || n).toLowerCase();
    for (const suf of [" (one arm)", " (one leg)"]) if (n.endsWith(suf)) n = n.slice(0, -suf.length);
    for (const pre of ["one-arm ", "single-arm "]) if (n.startsWith(pre)) n = n.slice(pre.length);
    return n;
  };
  const failSafe = (name) => { const n = failBase(name); return FAIL_SAFE_RE.some((r) => r.test(n)); };
  // A stale plan (or a swap that copied the old lift's effort text) must not promise failure on a lift that is not SAFE.
  const noFail = (name, text) => {
    if (!text || failSafe(name) || !failCue(text)) return text;
    if (/^last set to failure/i.test(text)) return "Stop 1-2 reps short of failure; push every rep up fast";
    return String(text).replace(/\s*·\s*last set to failure/i, "").replace(/last set to failure/i, "stop with 1-2 reps left");
  };
  const failLift = (name, co, check, extra) => {
    if (extra) return false;                    // an extra is never to failure, whatever the SAFE list says (Coach C 2026-12-16)
    if (!failSafe(name)) return false;
    if (check === "tired" || check === "unwell" || (co && co.kind === "easy")) return false;
    if (!co) return !isAssisted(name) && failCue(defaultCue(name));
    return failCue([co.cue, co.effort].filter(Boolean).join(" · "));
  };
  const defaultRange = (name) => (REPS_FIRST.test(name || "") ? [8, 15] : BICEP_CURL.test(name || "") ? [8, 12] : ISOLATION.test(name || "") ? [12, 20] : [8, 12]);
  // no spotter (the owner, 2026-12-09): barbell bench / incline bench, same rule as chores_coach.no_spotter
  const noSpotter = (name) => /bench|incline.*press/i.test(name || "") && !/\bdb\b|dumbbell|machine|smith|cable|fly|flye/i.test(name || "");
  const defaultCue = (name) => noSpotter(name) ? "Goal is a minimum · stop 2-3 short · safety arms set" : (failSafe(name) ? "Goal is a minimum · last set to failure" : "Goal is a minimum · stop with 1-2 reps left");

  // The owner, 2026-12-09: one arm at a time (both sides) is its own exercise with its own history and targets:
  // "Machine Chest Press (one arm)". Weight = what one arm moved, reps = per side. The toggle remembers: next
  // session preferredName() picks the way you did it last time.
  const ONE_ARM = " (one arm)", NO_ONE_ARM = /barbell|smith|squat|deadlift|\brdl\b|pull-?up|chin-?up|\bdip|push-?up|plank|crunch|leg raise|hip thrust|bench press$|overhead press$|lunge|split squat|step-?up|jump|\bleg\b|calf|glute|good ?morning|back extension|farmer|archer|side bend|reverse wrist curl|reverse curl/i;
  const isOneArm = (name) => String(name || "").toLowerCase().endsWith(ONE_ARM);
  const baseName = (name) => (isOneArm(name) ? String(name).slice(0, -ONE_ARM.length) : /\(one leg\)$/i.test(String(name || "")) ? String(name).slice(0, -" (one leg)".length) : String(name || ""));
  const canOneArm = (name) => !NO_ONE_ARM.test(baseName(name));     // archer is always one arm; forearm moves 2-3 two hands
  // coach spec §9d (the owner, 2026-12-10): forearm moves 2 and 3 have a cable and a Z-bar version, one tap apart.
  // Each keeps its own history; the one done last is the one planned next time. The UI says "Z-bar" (his word).
  const ZBAR_PAIRS = [["Low-Cable Reverse Wrist Curl", "EZ-Bar Reverse Wrist Curl"], ["Cable Reverse Curl", "EZ-Bar Reverse Curl"]];
  const TWINS = Object.fromEntries(ZBAR_PAIRS.flatMap(([a, b]) => [[a.toLowerCase(), b], [b.toLowerCase(), a]]));
  const twinOf = (name) => TWINS[String(name || "").toLowerCase()] || null;
  const isZbar = (name) => /^ez-bar\b/i.test(String(name || ""));
  const oneArmName = (name, on) => (on ? baseName(name) + ONE_ARM : baseName(name));
  // The owner, 13 Dec (spec §23): the same optional switch for the two leg machines, "Leg Extension (one leg)". Weight =
  // what one leg moved, reps = per leg, own history. Never required; the toggle remembers like the one-arm one.
  const ONE_LEG = " (one leg)", CAN_ONE_LEG = /^(leg extension|lying leg curl)$/i;
  const isOneLeg = (name) => String(name || "").toLowerCase().endsWith(ONE_LEG);
  const canOneLeg = (name) => CAN_ONE_LEG.test(baseName(name));
  const oneLegName = (name, on) => (on ? baseName(name) + ONE_LEG : baseName(name));
  // spec §25: every one-sided lift (one arm, one leg, single-leg) logs left and right reps; reps stays the weaker side
  const isUnilateral = (name) => isOneArm(name) || isOneLeg(name) || /^single-leg\b/i.test(String(name || "").trim()) || /\barcher\b|\bside bend\b/i.test(String(name || ""));
  const sidesOf = (e) => {           // [{l, r}] per set, old sets (reps only) count as both sides equal
    const out = [];
    for (const x of (e && e.sets) || []) {
      const l = x.l != null ? x.l : x.r != null ? null : x.reps, r = x.r != null ? x.r : x.l != null ? null : x.reps;
      if (l != null || r != null) out.push({ l: l != null ? l : r, r: r != null ? r : l });
    }
    return out;
  };
  // the lift's last 3 sessions that have l/r data -> [{date, l, r}] newest first (average per set)
  function sideSessions(state, name, before) {
    const out = [];
    for (const iso of Object.keys(state.workouts || {}).sort().reverse()) {
      if (before && iso >= before) continue;
      for (const e of exsOf(state, iso)) {
        if (e.name.toLowerCase() !== String(name).toLowerCase() || !e.done || !(e.sets || []).some((x) => x.l != null || x.r != null)) continue;
        const s = sidesOf(e);
        out.push({ date: iso, l: s.reduce((a, x) => a + x.l, 0) / s.length, r: s.reduce((a, x) => a + x.r, 0) / s.length });
      }
      if (out.length >= 3) break;
    }
    return out.slice(0, 3);
  }
  function weakSide(state, name, before) {
    const ss = sideSessions(state, name, before);
    if (ss.length && ss[0].l !== ss[0].r) return ss[0].r < ss[0].l ? "r" : "l";   // Coach C 14 Dec: the latest session wins
    const l = ss.reduce((a, x) => a + x.l, 0), r = ss.reduce((a, x) => a + x.r, 0);
    return ss.length && r < l ? "r" : "l";
  }
  // Coach C 22 Dec (the owner: Right box always on the right, the weaker side outlined, back to normal once even):
  // 'l' / 'r' = the side flagged weaker, or null. Oldest to newest: a session whose check set (else, for sets logged
  // before check sets, the average set) is 3+ reps and 15%+ apart flags its weaker side; 2 sessions in a row whose
  // check set is within 1 rep release it; a check set 2 apart changes nothing but breaks the run. Old matched sets never
  // count as even. Same rule: chores_gym.flag_side
  function flagSide(state, name, before) {
    let flag = null, even = 0;
    const lo = String(name || "").toLowerCase();
    for (const iso of Object.keys(state.workouts || {}).sort()) {
      if (before && iso >= before) continue;
      for (const e of exsOf(state, iso)) {
        if (e.name.toLowerCase() !== lo || !e.done) continue;
        const ss = (e.sets || []).filter((x) => x.l != null && x.r != null);
        if (!ss.length) continue;
        const c = ss.find((x) => x.check);
        const l = c ? +c.l : ss.reduce((a, x) => a + +x.l, 0) / ss.length, r = c ? +c.r : ss.reduce((a, x) => a + +x.r, 0) / ss.length;
        const hi = Math.max(l, r), gap = Math.abs(l - r);
        if (gap >= 3 && gap >= 0.15 * hi) { flag = l < r ? "l" : "r"; even = 0; }
        else if (c && gap <= 1) { if (flag && ++even >= 2) { flag = null; even = 0; } }
        else if (c) even = 0;
      }
    }
    return flag;
  }
  // coach item field side_note: last session's gap >= 3 reps and >= 15% of the stronger side
  function sideNote(state, name, before) {
    const last = sideSessions(state, name, before)[0];
    if (!last) return null;
    const hi = Math.max(last.l, last.r), gap = hi - Math.min(last.l, last.r);
    if (gap < 3 || gap < 0.15 * hi) return null;
    const weak = last.l < last.r ? "Left" : "Right", strong = weak === "Left" ? "Right" : "Left";
    return `${weak} first. ${strong} stops at the same reps, so the ${weak.toLowerCase()} catches up.`;
  }
  const SIDE_CUE = "Weaker side first; the other side matches its reps.";
  // "Left vs right, last 3 sessions: 10 vs 13 avg." (lift page), or null
  function sideAvgText(state, name, before) {
    const ss = sideSessions(state, name, before);
    if (!ss.length) return null;
    const a = (k) => Math.round(ss.reduce((t, x) => t + x[k], 0) / ss.length);
    return `Left vs right, last ${ss.length} sessions: ${a("l")} vs ${a("r")} avg.`;
  }
  function preferredName(state, name, before) {
    // the planned name, or its one-arm twin when that is how you logged it most recently
    const tw = twinOf(name);
    if (tw) {         // cable or Z-bar: whichever was done last
      const a = lastWeight(state, name, before), b = lastWeight(state, tw, before);
      return b && (!a || b.date > a.date) ? tw : name;
    }
    if (canOneLeg(name)) {
      const a = lastWeight(state, baseName(name), before), b = lastWeight(state, oneLegName(name, true), before);
      return b && (!a || b.date > a.date) ? oneLegName(name, true) : baseName(name);
    }
    if (!canOneArm(name)) return name;
    const a = lastWeight(state, baseName(name), before), b = lastWeight(state, oneArmName(name, true), before);
    return b && (!a || b.date > a.date) ? oneArmName(name, true) : baseName(name);
  }

  // Which set style an accessory gets today: a fixed 5-step cycle per exercise, 3 straight : 2 varied (60/40, the owner).
  // slot (its place among today's accessories) offsets the cycle so 2 accessories rarely share a style. Main lifts
  // (they alternate heavy/light already), easy weeks and first times stay straight. Always optional on the phone.
  const STYLE_CYCLE = ["straight", "topset", "straight", "finisher", "straight"];
  function styleFor(state, name, day, opts = {}) {
    if (opts.main || opts.tired || noSpotter(name) || isAssisted(name) || opts.kind === "easy" || opts.kind === "new" || opts.kind === "bodyweight") return "straight";
    if (/leg raise|knee raise|back extension|leg press|machine chest press/i.test(name || "")) return "straight";     // coach spec 2026-12-10
    // Coach C 14 Dec: every incline press (barbell, Smith, DB, machine) and every main lift is always straight sets
    if (/incline/i.test(name || "") && /press|bench/i.test(name || "") || /^(bench press|military press|overhead press|back squat)$/i.test(baseName(name || ""))) return "straight";
    const base = baseName(name).toLowerCase();
    let n = 0;
    for (const iso of Object.keys(state.workouts || {})) {
      if (iso >= day) continue;
      if (exsOf(state, iso).some((e) => e.done && baseName(e.name).toLowerCase() === base)) n++;
    }
    return STYLE_CYCLE[(n + (opts.slot || 0)) % STYLE_CYCLE.length];
  }
  // Coach C 14 Dec (the owner: "I don't want to do 2 special set lifts in one session"): at most ONE lift a session gets a
  // top set / drop set / rest-pause. items = [{name, picked (a style he chose or logged, else null), opts (styleFor)}].
  // A picked style wins; otherwise the first lift (session order) whose own pick is a style; the rest go straight.
  // Coach C 15 Dec: only styles count toward the cap; a to-failure last set (failLift) is on every isolation lift.
  function sessionStyles(state, day, items) {
    const own = (items || []).map((x) => x.picked || styleFor(state, x.name, day, x.opts || {}));
    const special = (s) => s && s !== "straight";
    let keep = (items || []).findIndex((x, k) => x.picked && special(own[k]));
    if (keep < 0) keep = own.findIndex(special);
    return own.map((s, k) => (special(s) && k !== keep ? "straight" : s));
  }
  // The per-set plan for a style. kg = set 1's target, goal = its rep goal. -> {style, title, line, sets: [{kg, reps, label}]}
  // reps null = as many good reps as you can.
  function styleSets(style, name, kg, goal, range, n = 3) {
    const r = goal || (range && range[0]) || 8, iso = ISOLATION.test(name || "");
    const straight = { style: "straight", title: "Straight sets", line: "", sets: Array.from({ length: n }, () => ({ kg, reps: r, label: "" })) };
    if (kg == null || !(kg > 0) || style === "straight" || !style) return straight;
    if (style === "topset") {
      const top = Math.round((kg + stepFor(name, kg)) * 100) / 100;
      return { style, title: "Top set + back-off", line: "Set 2 a step heavier, then back to set 1's weight for max reps",
        sets: [{ kg, reps: r, label: "" }, { kg: top, reps: Math.max(1, r - 2), label: "Top set" }, { kg, reps: null, label: "Back-off: max good reps" }] };
    }
    if (style === "finisher" && iso) {
      const s = 2.5, drop = Math.max(s, Math.round((kg * 0.75) / s) * s);
      return { style, title: "Drop set finisher", line: `Last set: to failure, then straight to ${drop} kg to failure again`,
        sets: [...Array.from({ length: n - 1 }, () => ({ kg, reps: r, label: "" })), { kg, reps: r, label: "To failure" },
          { kg: drop, reps: null, label: "Drop: to failure" }] };
    }
    if (style === "finisher")
      return { style, title: "Rest-pause finisher", line: "Last set: to failure, rest 15 s, then a few more reps",
        sets: [...Array.from({ length: n - 1 }, () => ({ kg, reps: r, label: "" })), { kg, reps: r, label: "To failure + 15 s + a few more" }] };
    return straight;
  }

  // The owner 14 Dec ("I do 40 kg sets then the last one wants me heavier"): a styled plan's later sets follow what he
  // actually lifted, not the plan's kg. Back-off / drop never heavier than any set before it; a top set is one step over
  // the set 1 he did; a plain set repeats the last one. planned = the plan's set, saved = today's logged sets.
  function planKg(name, planned, saved) {
    const kgs = (saved || []).map((x) => (x && x.kg != null ? Number(x.kg) : null)).filter((v) => v != null && Number.isFinite(v));
    if (!planned || planned.kg == null || !kgs.length) return planned ? planned.kg : null;
    const label = String(planned.label || "");
    if (/^back-off|^drop/i.test(label)) return Math.min(Number(planned.kg), ...kgs);
    if (/^top set/i.test(label)) return Math.round((kgs[0] + stepFor(name, kgs[0])) * 100) / 100;
    if (/^bonus/i.test(label)) return planned.kg;
    return kgs[kgs.length - 1];
  }

  // The owner, 2026-12-09: a Tired check-in changes today's session. Planned weight ups hold at last time's weight
  // (reps as last time), a heavy main-lift day becomes the light day (~85% of the heavy weight, 8-10 reps), and
  // set styles stay straight (styleFor opts.tired). -> {item, note} (item is a copy; note null when nothing changed).
  const ASK_ANSWERS = ["sleep", "stress", "sore", "food", "unsure"];
  // "unwell" (Not well): only the first 2 exercises (the fixed lifts), 2 easy sets each at last time's weight,
  // stopping 3 reps short, no finisher. Fever, chest or body aches: skip and rest (the "neck check").
  const CHECK_LABEL = { fresh: "Fresh", ok: "OK", tired: "Tired", unwell: "Not well" };
  const UNWELL_HINT = "Not well: 2 exercises, 2 easy sets each, no finisher. Fever, chest cold or body aches? Skip today and rest.";
  const trimForCheck = (check, names) => (check === "unwell" ? (names || []).slice(0, 2) : names || []);
  function tiredItem(co, check = "tired") {
    if (check === "unwell" && co) {
      const it = { ...co, kind: "easy", trend: null, warmup: null, sets: 2 };
      if (it.last_kg != null) it.target = Math.min(it.target != null ? it.target : it.last_kg, it.last_kg);
      if (it.day === "heavy" && it.target != null) { it.day = "light"; it.range = [8, 10]; it.target = Math.round((it.target * 0.85) / 2.5) * 2.5; }
      it.rep_goal = (it.range || [8])[0];
      it.cue = "Easy: stop with 3+ reps left";
      return { item: it, note: "Not well: 2 easy sets, stop 3 reps short, no finisher" };
    }
    if (!co || co.kind === "easy") return { item: co, note: null };
    const it = { ...co }, plate = (kg) => Math.round(kg / 2.5) * 2.5;
    if (it.day === "heavy" && it.target != null) {
      Object.assign(it, { day: "light", target: plate(it.target * 0.85), range: [8, 10], rep_goal: 8, trend: null, warmup: null });
      return { item: it, note: `Tired: ${it.name} goes high reps today, low reps next time` };
    }
    if ((it.trend === "weight" || it.kind === "up") && it.last_kg != null && it.target > it.last_kg) {
      Object.assign(it, { target: it.last_kg, rep_goal: it.last_reps || (it.range || [8])[0], trend: null, kind: "hold" });
      return { item: it, note: "Tired: holding weights today" };
    }
    return { item: it, note: null };
  }

  // Fresh (the owner OK'd 2026-12-09): a green light to push a little, all optional.
  // freshBonus: one bonus top set on the session's first main lift (coach item with a heavy/light day), a step heavier
  // for 2 fewer reps than the goal, after the planned sets; bench stays 2-3 reps short (no spotter). -> {kg, reps, label, note} | null
  // best = the heaviest set already logged on this lift today: a lift with no coach target yet (first time, or no
  // heavy/light history) still gets its bonus, a step above today's best (the owner, 2026-12-11: "said extra set, only 3").
  function freshBonus(co, best, name) {
    if (co && (co.kind === "easy" || co.ramp)) return null;
    const nm = (co && co.name) || name || "";
    const base = co && co.target != null ? co.target : best != null && best > 0 ? best : null;
    const kg = base != null ? Math.round((base + stepFor(nm, base)) * 100) / 100 : null;
    const reps = Math.max(1, ((co && (co.rep_goal || (co.range || [])[0])) || 6) - 2);
    return { kg, reps, label: "Bonus top set (optional)",
      note: `Fresh: bonus top set on ${nm}` + (kg != null ? `, ${kg} kg × ${reps}` : `, a step above today's sets × ${reps}`) + (noSpotter(nm) ? ", stop 2-3 short" : ", stop 1-2 short") };
  }
  // the finisher for today: Fresh gets the interval version (not on a 50 kcal one). fin = coach_plan cardio.finisher
  // Coach C, 14 Dec (chores_coach.finisher_slots): the week's finishers go on the shortest remaining sessions, upper-body
  // first, Legs day last, never the day before Legs; one a session. sessions = [{day, minutes, legs, before_legs}]
  const FINISHERS = 2;
  const finisherSlots = (sessions, done, goal = FINISHERS, intervals = false) => {
    const need = Math.max(0, (goal | 0) - (done | 0));
    const len = (x) => (typeof x.minutes === "number" ? x.minutes : 999);
    const ok = (sessions || []).filter((x) => !x.before_legs).sort((a, b) =>
      (a.legs ? 1 : 0) - (b.legs ? 1 : 0) || len(a) - len(b) || (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
    const pick = ok.slice(0, need);
    let interval = null;
    if (intervals && pick.length)
      interval = pick.slice().sort((a, b) => len(a) - len(b) || (a.day < b.day ? -1 : a.day > b.day ? 1 : 0))[0].day;
    return { days: pick.map((x) => x.day).sort(), interval };
  };
  const FIN_SHORT_LINE = "Finisher today: one of your shorter sessions";

  // Coach C, 18 Dec (the owner stopped at 40 of 100 kcal after Legs): "Stop here" logs what was done (short: true,
  // target = the planned kcal; "40 of 100 kcal. Counts."). 2 short finishers in a row -> the next target steps down one
  // level (100 -> 75 -> 50) in the same Stairmaster option; 2 in a row that hit the target -> one level back up, never
  // above the program's target. A Short (50 kcal) swap picked for the day is neither. A shifted finisher is never the
  // monthly test (only a full Steady 100 kcal is). Lifting targets don't change. Same rule: chores_coach.finisher_shift.
  const FIN_LADDER = [100, 75, 50], FIN_SHIFT_N = 2;
  function finStep(kcal, shift) {
    const k = Math.trunc(Number(kcal) || 0), i = FIN_LADDER.findIndex((x) => x <= k);
    if (!shift || shift < 0 || i < 0) return k;
    return FIN_LADDER[Math.min(FIN_LADDER.length - 1, i + shift)];
  }
  // one logged finisher: "short" (stopped before its target), "hit", or null (a picked Short swap done in full)
  function finOutcome(c) {
    if (!c || c.when !== "end") return null;
    const t = Math.trunc(Number(c.target) || 0);
    if (c.short || (t && c.kcal < t) || (!t && c.kcal < FIN_LADDER[FIN_LADDER.length - 1])) return "short";   // no target: under 50 kcal was cut short
    if (c.swap && /·\s*short\s*$/i.test(String(c.machine || ""))) return null;
    return "hit";
  }
  // the monthly test counts only a full Steady finisher of 100 kcal or more, never a short or shifted one
  const finTest = (c) => !!c && c.when === "end" && String(c.machine || "") === "Stairmaster" && c.kcal >= 100 && finOutcome(c) === "hit"
    && !(Number(c.target) && Number(c.target) < 100);
  // the shift for finishers before `before` (iso, exclusive) on a program target `base`:
  // {shift, base, kcal, line, moved: "down"|"up"|null, hits}
  function finisherShift(state, before, base) {
    let shift = 0, shorts = 0, hits = 0, moved = null;
    const ws = (state && state.workouts) || {};
    for (const iso of Object.keys(ws).sort()) {
      if (before && iso >= before) continue;
      for (const c of cleanCardio(ws[iso].cardio)) {
        const r = finOutcome(c);
        if (!r) continue;
        if (r === "short") {
          hits = 0; shorts++; moved = moved === "down" ? "down" : null;
          if (shorts >= FIN_SHIFT_N && shift < FIN_LADDER.length - 1) { shift++; shorts = 0; moved = "down"; }
        } else {
          shorts = 0; hits++; moved = moved === "up" ? "up" : null;
          if (hits >= FIN_SHIFT_N && shift > 0) { shift--; hits = 0; moved = "up"; }
        }
      }
    }
    const b = Math.trunc(Number(base) || 0), kcal = finStep(b, shift);
    let line = null;
    if (shift > 0 && kcal < b) {
      if (hits >= 1) line = `Shifted to ${kcal} kcal: one more full finisher and it goes back to ${finStep(b, shift - 1)} kcal.`;
      else if (moved === "down") line = `Shifted to ${kcal} kcal: last ${FIN_SHIFT_N} finishers stopped short.`;
      else line = `Shifted to ${kcal} kcal after finishers stopped short.`;
    } else if (moved === "up" && b) line = `Back to ${kcal} kcal.`;
    return { shift: kcal < b ? shift : 0, base: b, kcal, line, moved, hits };
  }
  // the line after "Stop here": "40 of 100 kcal. Counts."
  const finStopText = (kcal, target) => `${kcal} of ${target} kcal. Counts.`;
  // Coach C (gym edition only; the owner's app never calls these): ONE finisher target for the plan review, Train and the session.
  // A new lifter does level 6 until 75 kcal for the 2 weeks after the first session, then level 6 until 100 kcal.
  // The short version stays level 7 until 50 kcal. firstSession = the first day a session was finished (null before that).
  const GYM_FIN = { weeks: 2, level: 6, first_kcal: 75, kcal: 100, short: { level: 7, kcal: 50 } };
  const firstSession = (g) => { const d = ((g && g.done) || []).filter(Boolean).slice().sort(); return d.length ? d[0] : null; };
  function finisherGym(g, on) {
    const first = firstSession(g), early = !first || !on || daysBetween(first, on) < GYM_FIN.weeks * 7;
    return { level: GYM_FIN.level, kcal: early ? GYM_FIN.first_kcal : GYM_FIN.kcal, early, short: { ...GYM_FIN.short } };
  }
  // "level 6 until 75 kcal for your first 2 weeks, then 100 kcal" (before the first session) / "level 6 until 100 kcal" (after)
  function finisherGymLine(g, on) {
    const f = finisherGym(g, on), first = firstSession(g);
    return first && !f.early ? `level ${f.level} until ${f.kcal} kcal` : `level ${f.level} until ${GYM_FIN.first_kcal} kcal for your first ${GYM_FIN.weeks} weeks, then ${GYM_FIN.kcal} kcal`;
  }
  const finisherFor = (fin, check) => (fin ? { ...fin, bursts: !!fin.bursts || (check === "fresh" && fin.kcal >= 75) } : null);

  // The owner, 2026-12-09: a nudge sized to today's step gap vs this week's target (coach_plan steps.target, ramping to
  // 8,000). ~100 steps a minute of walking. Shown from 15:00 (earlier the day is still young); null when there's
  // no data, before 15:00 or when the target is reached... except the done line.
  function stepsNudge(today, target, hour) {
    if (today == null || !target) return null;
    const gap = target - today;
    if (gap <= 0) return { kind: "done", text: `Steps done for today: ${today.toLocaleString("en-US")} of ${target.toLocaleString("en-US")}` };
    if (hour < 15) return null;
    const min = Math.max(5, Math.ceil(gap / 100 / 5) * 5);
    if (today < target * 0.2 || min > 45)
      return { kind: "long", text: `Long walk today: about ${min} min. Walk into town, to the shops or around a lake instead of the bus or car.`, min };
    if (min <= 15) return { kind: "short", text: `A ${min}-minute walk finishes today's steps.`, min };
    return { kind: "mid", text: `About ${min} minutes of walking left today: a loop after dinner does it.`, min };
  }

  // Assisted pull-up (the owner, 2026-12-10): grips rotate wide / neutral / chin-up, one per Back day, each its own
  // exercise ("Assisted Pull-Up (neutral)") so each grip keeps its own assistance. kg = assistance: less is progress.
  const GRIPS = ["wide", "neutral", "chin-up"];
  const GRIP_CUE = { wide: "Wide overhand grip: lats", neutral: "Neutral grip (palms facing): easiest on the shoulders",
    "chin-up": "Underhand, shoulder width: more biceps" };
  const isAssisted = (name) => /assist/i.test(name || "");
  // rest between sets as the phone shows it (coach spec 2026-12-10, 8a): 60 -> "1 min", 90 -> "1½ min", 120 -> "2 min"
  const restText = (sec) => { const m = Math.floor(sec / 60), h = sec % 60 >= 30; return m ? `${m}${h ? "½" : ""} min` : `${sec} s`; };
  // an exercise with no coach item: main lifts 3 min, other compounds 2 min, isolation and small moves 1½ min
  const defaultRest = (name) => (MAIN_RE.test(String(name || "")) ? 180 : ISOLATION.test(name || "") || REPS_FIRST.test(name || "")
    || /single-leg leg press/i.test(name || "") || !/squat|deadlift|press|row|pulldown|pull-?up|chin-?up|dip|lunge|hip thrust|back extension/i.test(name || "") ? 90 : 120);
  // Coach C 14 Dec (the owner: "dynamic rest timers if you under perform a set"): same kg, reps down 25%+ from the set
  // before and still at or above the range bottom -> more rest: +60 s main / compound, +30 s isolation, capped at
  // 4:00 main, 3:00 compound, 2:00 isolation. Lighter OR longer, never both: 2+ under the range bottom is the too-heavy
  // step-down (normal rest). Reps = the weaker side on one-sided lifts (set.reps). Not after set 1 (no set before).
  // -> {rest, add, text} or null. Same rule: chores_coach.extra_rest.
  const clock = (sec) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
  const restCap = (name, main) => {
    const iso = ISOLATION.test(name || "") || REPS_FIRST.test(name || "");
    const isMain = !!main || LIFT_TESTS.some((t) => t(String(name || "").toLowerCase()));
    return isMain ? 240 : iso ? 120 : 180;
  };
  // the parts of a longer rest, [[seconds, reason], ...], applied together under one cap (4:00 main / 3:00 compound / 2:00
  // isolation): "Rest 2:30 (+0:30: extra set)"; two reasons: "(+1:30: reps dropped from 12 to 8, extra set)".
  // Same rule: chores_coach.rest_parts. -> {rest, add, text} or null when nothing is added.
  function restParts(name, base, main, parts) {
    const ps = (parts || []).filter((p) => p && p[0] > 0);
    if (!ps.length) return null;
    const rest = Math.min(restCap(name, main), base + ps.reduce((a, p) => a + p[0], 0)), got = rest - base;
    if (got <= 0) return null;
    return { rest, add: got, text: `Rest ${clock(rest)} (+${clock(got)}: ${ps.map((p) => p[1]).join(", ")})` };
  }
  // D (the owner, 16 Dec): an extra set logged while the host's rest runs adds 30 s to it, once per rest gap
  const EXTRA_SET_REST = [30, "extra set"];
  function dropPart(name, prev, cur, range, main) {
    if (!prev || !cur || !Array.isArray(range) || range.length < 2) return null;
    const pk = prev.kg == null ? null : Number(prev.kg), ck = cur.kg == null ? null : Number(cur.kg);
    const pr = Number(prev.reps), cr = Number(cur.reps);
    if (pk !== ck || !(pr > 0) || !(cr >= 0)) return null;
    if (cr > pr * 0.75 || cr < range[0]) return null;            // a small drop, or under the range (too heavy instead)
    const iso = ISOLATION.test(name || "") || REPS_FIRST.test(name || "");
    const isMain = !!main || LIFT_TESTS.some((t) => t(String(name || "").toLowerCase()));
    return [iso && !isMain ? 30 : 60, `reps dropped from ${pr} to ${cr}`];
  }
  function extraRest(name, base, prev, cur, range, main) {
    const p = dropPart(name, prev, cur, range, main);
    return p ? restParts(name, base, main, [p]) : null;
  }
  // E (Coach C, 16 Dec): the rest right before the to-failure last set of a FAIL_SAFE lift gets +30 s whenever the reps
  // dropped today at that kg (any drop between two sets in a row). `sets` = today's sets so far, the one just logged last.
  // Same rule: chores_coach.fail_part.
  function failPart(name, sets) {
    if (!failSafe(name) || !Array.isArray(sets) || sets.length < 2) return null;
    const last = sets[sets.length - 1], kg = last.kg == null ? null : Number(last.kg);
    const reps = sets.filter((x) => (x.kg == null ? null : Number(x.kg)) === kg).map((x) => Number(x.reps));
    if (reps.length < 2 || reps.some((r) => !(r >= 0))) return null;
    return reps.some((r, k) => k > 0 && r < reps[k - 1]) ? [30, "last set to failure"] : null;
  }
  // Coach C 14 Dec: rest between lifts (chores_coach.extra_between). The lift just finished was hard (its last set was the
  // special to-failure set, or reps dropped 25%+ across its sets) and the next one trains the same main muscle (the
  // sets-per-muscle map, chores_coach.MUSCLES, weight 1) -> +60 s, capped 4:00 before a main lift, 3:00 before others.
  const PRIMARY = [
    [/leg curl/, ["hamstrings"]],
    [/leg extension/, ["quads"]],
    [/calf/, ["calves"]],
    [/wrist|forearm|reverse curl/, ["forearms"]],
    [/leg raise|knee raise|crunch|plank|side bend/, ["abs"]],
    [/back extension|hyperextension|romanian|rdl|deadlift|hip thrust|pull-through|good ?morning/, ["hamstrings", "glutes"]],
    [/single-leg leg press/, ["quads"]],
    [/split squat|lunge|step-?up/, ["quads", "glutes"]],
    [/leg press|squat/, ["quads"]],
    [/\bdip/, ["chest", "triceps"]],
    [/\bfly\b|flye|pec deck/, ["chest"]],
    [/bench|chest press|incline.*press|push-?up/, ["chest"]],
    [/military|overhead press|shoulder press|\bohp\b/, ["shoulders"]],
    [/archer/, ["shoulders"]],
    [/straight-arm/, ["back"]],
    [/lateral raise|face pull|rear delt|reverse pec|rear raise/, ["shoulders"]],
    [/pushdown|tricep|kickback|skull/, ["triceps"]],
    [/hammer curl/, ["biceps"]],
    [/curl/, ["biceps"]],
    [/pulldown|pull-?up|chin-?up|\brow\b|straight-arm|pullover/, ["back"]]];
  const primaryMuscles = (name) => { const n = String(name || "").toLowerCase(); const r = PRIMARY.find(([re]) => re.test(n)); return r ? r[1] : []; };
  function extraBetween(prevName, prevSets, prevFailed, nextName, base, nextMain) {
    const reps = (prevSets || []).map((x) => Number(x && x.reps)).filter((v) => Number.isFinite(v));
    const dropped = reps.length >= 2 && reps[0] > 0 && reps[reps.length - 1] <= reps[0] * 0.75;
    if (!(prevFailed || dropped)) return null;
    const a = primaryMuscles(prevName), same = primaryMuscles(nextName).filter((m) => a.includes(m)).sort();
    if (!same.length) return null;
    const cap = nextMain || LIFT_TESTS.some((t) => t(String(nextName || "").toLowerCase())) ? 240 : 180;
    const rest = Math.min(cap, base + 60), got = rest - base;
    if (got <= 0) return null;
    const label = {"quads": "Quads", "hamstrings": "Hamstrings", "glutes": "Glutes", "calves": "Calves", "chest": "Chest", "back": "Back", "shoulders": "Shoulders", "biceps": "Biceps", "triceps": "Triceps", "forearms": "Forearms", "abs": "Abs"}[same[0]] || same[0];
    return { rest, add: got, text: `Rest ${clock(rest)} (+${clock(got)}: ${label.toLowerCase()} again after a hard set)` };
  }
  const gripOf = (name) => { const m = /\((wide|neutral|chin-up)\)$/i.exec(name || ""); return m ? m[1].toLowerCase() : null; };
  function gripName(state, name, day) {
    if (!/^assisted pull-up$/i.test(String(name || "").trim())) return name;
    let n = 0;
    for (const iso of Object.keys(state.workouts || {})) {
      if (iso >= day) continue;
      if (((state.workouts[iso] || {}).exercises || []).map(cleanExercise).some((e) => e && e.done && /^assisted pull-up/i.test(e.name))) n++;
    }
    return `${name} (${GRIPS[n % GRIPS.length]})`;
  }


  // How long a session takes: the JS mirror of chores_sessions.estimate_minutes (the owner, 13 Dec), plus a work-left variant
  // for the live session. items = [{name, sets, day, kind, scale, logged, started}]; logged/started only matter when
  // opts.remaining: sets already logged on that exercise, and whether you are already at it (no changeover, no ramp).
  // opts = {finisher: {kcal, bursts}|null, warmupKcal, pace, usual, remaining, warmDone}
  const LIFT_TESTS = [
    (n) => n.includes("squat") && !/split|pistol|hack|smith|goblet|jump|sissy|bulgarian/.test(n),
    (n) => n.includes("bench") && n.includes("press") && !/incline|decline|close|\bdb\b|dumbbell|smith|machine/.test(n),
    (n) => n.includes("deadlift") && !/romanian|rdl|stiff|single|\bdb\b|dumbbell/.test(n),
    (n) => /overhead press|military press|strict press|\bohp\b/.test(n) && !/\bdb\b|dumbbell|machine|push press/.test(n),
    (n) => /barbell row|pendlay|bent.over row|t-bar row/.test(n),
    (n) => /pull-?up|chin-?up/.test(n) && !n.includes("assist"),
    (n) => n.includes("leg press") && !/single|calf|one/.test(n),
    (n) => n === "machine chest press",
  ];
  const isMainLift = (name) => { const n = String(name || "").toLowerCase(); return LIFT_TESTS.some((t) => t(n)); };
  // chores_coach.rest_s: rest between sets in seconds
  function restSeconds(name, day) {
    const n = String(name || "").toLowerCase();
    if (isMainLift(n)) return day === "heavy" ? 180 : day === "light" ? 120 : 180;
    if (n.includes("single-leg leg press")) return 90;
    if (ISOLATION.test(n) || REPS_FIRST.test(n) || (!/squat|deadlift|press|row|pulldown|pull-?up|chin-?up|dip|lunge|hip thrust/.test(n) && !/back extension|hyperextension/.test(n))) return 90;
    return 120;
  }
  const isOneSide = (name) => /\((one arm|one leg)\)$/i.test(String(name || ""));
  function setSeconds(name, kind, scale) {
    const n = String(name || "").toLowerCase();
    const s = /assist/.test(n) || scale || kind === "bodyweight" || REPS_FIRST.test(n) ? 35
      : !isMainLift(n) && ISOLATION.test(n) ? 50 : 40;
    return isOneSide(name) ? s * 2 : s;
  }
  const round5 = (m) => Math.floor(m / 5 + 0.5) * 5;
  function cardioPace(g) {
    let mins = 0, kcal = 0, n = 0;
    for (const w of Object.values((g && g.workouts) || {})) {
      for (const c of (w && Array.isArray(w.cardio) ? w.cardio : [])) {
        if (!c || typeof c !== "object") continue;
        const m = c.minutes !== undefined ? c.minutes : c.min, k = c.kcal;
        if (typeof m === "number" && typeof k === "number" && m > 0 && k > 0) { mins += m; kcal += k; n++; }
      }
    }
    return n >= 3 ? mins / kcal : null;
  }
  const cardioMinutes = (kcal, pace) => (pace ? kcal * pace : ({ 50: 5, 75: 7, 100: 10 })[kcal] || Math.trunc(kcal / 10));
  function sessionMinutes(items, opts) {
    const o = opts || {}, rem = !!o.remaining;
    let work = 0, rest = 0, change = 0, ramp = 0, left = 0;
    for (const x of items || []) {
      const n = x.sets || (x.kind === "easy" ? 2 : 3), logged = rem ? Math.min(n, x.logged || 0) : 0, k = n - logged;
      if (k <= 0) continue;
      left++;
      work += k * setSeconds(x.name, x.kind, x.scale);
      rest += (k - 1) * restSeconds(x.name, x.day);
      if (!(rem && (logged > 0 || x.started))) {
        change += 120;
        if (x.day === "heavy" && isMainLift(x.name)) ramp += 180;
      }
    }
    const warm = rem && o.warmDone ? 0 : cardioMinutes(o.warmupKcal || 50, o.pace);
    const f = o.finisher;
    const fin = f && f.kcal && !(rem && o.finDone) ? cardioMinutes(Number(f.kcal), o.pace) + (f.bursts ? 2 : 0) : 0;
    const total = (work + rest + change + ramp) / 60 + warm + fin + (rem ? 0 : 3);
    const done = rem && left === 0 && !warm && !fin;
    const minutes = rem ? (total < 2.5 ? 0 : round5(total)) : Math.max(5, round5(total));
    const u = parseInt(o.usual, 10) || 0;
    const over = !rem && u && minutes - u > 10 ? `About ${round5(minutes - u)} min longer than your usual ${u}.` : null;
    return { minutes, text: `About ${minutes} min, rest included`, over_text: over, done, under5: rem && !done && minutes < 5,
      parts: { work: Math.round(work / 60 * 100) / 100, rest: Math.round(rest / 60 * 100) / 100, changeover: Math.round(change / 60 * 100) / 100,
        ramp: Math.round(ramp / 60 * 100) / 100, warmup: Math.round(warm * 10) / 10, finisher: Math.round(fin * 10) / 10, start: rem ? 0 : 3 } };
  }
  // the phone's one line: "Planned about 45 min · about 30 min left" (left hidden when nothing is left)
  // "done around 19:30": a start (Date, or "HH:MM" today) plus minutes, rounded to the nearest 5 min (the owner, 13 Dec)
  function doneAround(start, minutes) {
    if (!minutes && minutes !== 0) return "";
    let t = start instanceof Date ? start.getHours() * 60 + start.getMinutes() : null;
    if (t == null && typeof start === "string" && /^\d{1,2}:\d{2}$/.test(start)) { const [h, m] = start.split(":").map(Number); t = h * 60 + m; }
    if (t == null) return "";
    const end = Math.round((t + minutes) / 5) * 5 % 1440;
    return `done around ${String(Math.floor(end / 60)).padStart(2, "0")}:${String(end % 60).padStart(2, "0")}`;
  }

  // ---------------------------------------------------------------- weights on this machine (Coach C 18 Dec)
  // The owner 18 Dec: "My leg press machine doesn't have 75 kg". Each machine has its own weights: a step (+ offset) learned
  // from what was logged (3+ distinct weights, common step, min 1 kg; never Smith or assisted), or set on the lift's page
  // ("Weights on this machine": a step or an exact list, state.machine_weights). One-arm / one-leg share the two-sided
  // lift's machine. Same: chores_gym.machine_key / machine_for / snap_kg / next_kg.
  const MACHINE_LEARN_MIN = 3, MACHINE_STEP_MIN = 1.0, MACHINE_GAP_PCT = 5.0, MACHINE_PCT_PER_REP = 2.5, MACHINE_JUMP_MAX = 1.15;
  const r2 = (x) => Math.round(x * 100) / 100;
  function machineKey(name) {
    let n = String(name || "").trim().toLowerCase();
    for (const suf of [" (one arm)", " (one leg)"]) if (n.endsWith(suf)) n = n.slice(0, -suf.length);
    if (n.startsWith("single-leg ")) n = n.slice("single-leg ".length);
    return n;
  }
  const kgNum = (v) => { if (v === null || v === undefined || v === "" || typeof v === "boolean") return null; const x = Number(v); return Number.isFinite(x) && x > 0 ? x : null; };
  function cleanMachine(spec) {
    if (!spec || typeof spec !== "object") return null;
    if (Array.isArray(spec.list)) {
      const xs = [...new Set(spec.list.map(kgNum).filter((x) => x !== null).map(r2))].sort((a, b) => a - b);
      return xs.length ? { list: xs } : null;
    }
    const step = kgNum(spec.step);
    if (step === null) return null;
    let base = Number(spec.base || 0);
    base = Number.isFinite(base) ? r2(((base % step) + step) % step) : 0;
    return { step: r2(step), base: Math.abs(base - step) < 1e-6 ? 0 : base };
  }
  function machineLogged(state, name) {
    const key = machineKey(name), out = new Set();
    for (const w of Object.values((state && state.workouts) || {})) for (const e of (w && w.exercises) || []) {
      if (!e || typeof e !== "object" || machineKey(e.name) !== key) continue;
      for (const v of [e.kg, ...(e.sets || []).filter((x) => x && typeof x === "object").map((x) => x.kg)]) { const x = kgNum(v); if (x !== null) out.add(r2(x)); }
    }
    return [...out].sort((a, b) => a - b);
  }
  const gcd = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a; };
  function machineLearned(state, name) {
    if (/smith|assist|\bdb\b|dumbbell/i.test(String(name || ""))) return null;   // Coach C 18 Dec: dumbbells only by his own setting
    const xs = machineLogged(state, name);
    if (xs.length < MACHINE_LEARN_MIN) return null;
    const t = xs.map((x) => Math.round(x * 10));
    let g = 0;
    for (const a of t.slice(1)) g = gcd(g, a - t[0]);
    const step = g / 10;
    if (step < MACHINE_STEP_MIN) return null;
    return { step, base: r2((t[0] % g) / 10), learned: true };
  }
  function machineFor(state, name) {
    if (/assist/i.test(String(name || "")) || isScale(name)) return null;
    const own = cleanMachine(((state && state.machine_weights) || {})[machineKey(name)]);
    return own || machineLearned(state, name);
  }
  const lowestKg = (spec) => (spec.list ? spec.list[0] : spec.base > 0 ? spec.base : spec.step);
  function snapKg(spec, kg) {
    if (!spec || kg === null || kg === undefined) return kg;
    if (spec.list) { const below = spec.list.filter((x) => x <= kg + 1e-6); return below.length ? below[below.length - 1] : spec.list[0]; }
    const v = r2(spec.base + Math.floor((kg - spec.base) / spec.step + 1e-6) * spec.step);
    return Math.max(v, lowestKg(spec));
  }
  function nextKg(spec, kg, d) {
    if (!spec) return null;
    kg = kg || 0;
    if (spec.list) {
      const xs = spec.list.filter((x) => (d > 0 ? x > kg + 1e-6 : x < kg - 1e-6));
      return xs.length ? (d > 0 ? xs[0] : xs[xs.length - 1]) : d > 0 ? null : spec.list[0];
    }
    const s = spec.step, b = spec.base;
    const v = d > 0 ? r2(b + (Math.floor((kg - b) / s + 1e-6) + 1) * s) : r2(b + (Math.ceil((kg - b) / s - 1e-6) - 1) * s);
    return Math.max(v, lowestKg(spec));
  }
  const fmtKg = (v) => String(Number(v));
  function machineText(spec) {
    if (!spec) return "";
    if (spec.list) return spec.list.map(fmtKg).join(", ") + " kg";
    return `Step: ${fmtKg(spec.step)} kg` + (spec.base ? `, starting at ${fmtKg(spec.base)} kg` : "");
  }
  // "10" -> {step: 10}; "5, 12, 19" -> {list}; "" -> null (clear). Typed on the lift page.
  function parseMachine(text) {
    const parts = String(text || "").replace(/kg/gi, " ").split(/[\s;]+|,\s+/).filter(Boolean).map((x) => x.replace(/,(\d+)$/, ".$1"));
    const nums = parts.map(kgNum);
    if (!parts.length || nums.some((x) => x === null)) return null;
    return nums.length === 1 ? cleanMachine({ step: nums[0] }) : cleanMachine({ list: nums });
  }

  function sessionLine(planned, left, now) {
    const a = planned ? `Planned about ${planned} min` : "";
    const b = !left || left.done ? "" : left.under5 ? "under 5 min left" : `about ${left.minutes} min left`;
    const c = left && !left.done && now ? doneAround(now, left.under5 ? 5 : left.minutes) : "";
    return [a, b, c].filter(Boolean).join(" · ");
  }

  return {
    doneAround, addDays, addMonths, step, weekday, weekWindow, daysBetween, localToday, nextOccurrence, describeRule, complete, snoozeDays,
    shift, SHIFT_DAYS, overdueBy, overdueText,
    occurrences, GYM, mondayOf, planWeek, weekCount, streak, withWatch, gymActions, NAMES, LONG, MONTHS,
    GROUPS, ROUTINE, nextSplit, planSplits, groupDays, weighStatus, waistStatus, adjustedWeights, cleanWeighTags, weighOffset, adjustedMeasure, cleanMeasureTags, measureOffset, MEASURE_OFFSETS,
    AWAY_WHYS, awayNow, awayPeriods, isAwayDay, awayAsk, finishedOn,
    CARDIO, CARDIO_LABEL, CARDIO_WHEN, PRESETS, ACCESSORIES, PROGRAMS, program, primer, sessionNames, tailNames, allTailNames, catchUp, mergedNames, shortWeek, easeBack, sickEarly, cleanEarly, earlyText, hurtFlag, hurtNote, EARLY_WHYS, EARLY_WHY_LABEL, EARLY_WHERE, EARLY_SIDES, HURT_REPEAT_DAYS, WHYS, WHY_LABEL, weekWhy, SWAPS, swapsFor, sessionKcal, moveChoices, recommendOrder, musclesOf, tooLight, stepFor, TOO_LIGHT, defaultRange, defaultCue, noSpotter, isOneArm, isUnilateral, weakSide, sideNote, sideAvgText, sideSessions, SIDE_CUE, cleanSide, sidesText, baseName, canOneArm, oneArmName, isOneLeg, canOneLeg, oneLegName, ONE_LEG, preferredName, twinOf, isZbar, ONE_ARM, GRIPS, GRIP_CUE, isAssisted, gripOf, gripName, restText, defaultRest, extraRest, restParts, dropPart, failPart, EXTRA_SET_REST, restCap, STAIR, STAIR_CUES, STAIR_WHY, stairOptions, stairMachine, stairOf, lastCardio, extraBetween, primaryMuscles, restSeconds, sessionMinutes, sessionLine, cardioPace, REPS_FIRST, isScale, scaleValue, scaleName, RENAMED, STYLES, STYLE_CYCLE, styleFor, styleSets, sessionStyles, planKg, isSmith, failLift, failCue, FAIL_SAFE, failSafe, noFail, failReach, tooHeavy, TOO_HEAVY, minKg, CABLE_MIN, tiredItem, ASK_ANSWERS, CHECK_LABEL, UNWELL_HINT, trimForCheck, freshBonus, finisherFor, GYM_FIN, firstSession, finisherGym, finisherGymLine, finisherSlots, FIN_SHORT_LINE, FIN_LADDER, finStep, finOutcome, finTest, finisherShift, finStopText, stepsNudge, cleanWorkout, cleanCardio, cardioKcal, cardioText, cleanKg, cleanExercise, migrate, isExtra, isNested, isMainLift, liftsOf, extraSuggest, recentExtras, lastExtraWith, EXTRA_CUE, EXTRA_POOL,
    CHECKS, cleanReps, cleanCheck, cleanSets, flagSide, setsText, lastSets, lastNote, defaultNote,
    lastExercises, lastWeight, tileWeight, bestWeight, weightText, exerciseText, openWorkout,
    machineKey, cleanMachine, machineLogged, machineLearned, machineFor, snapKg, nextKg, machineText, parseMachine,
    MACHINE_GAP_PCT, MACHINE_PCT_PER_REP, MACHINE_JUMP_MAX,
  };
})();

if (typeof module !== "undefined") module.exports = Logic;
