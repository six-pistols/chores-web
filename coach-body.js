// CoachBody: weight and body part of the JS coach (WP2b), a port of chores_coach.py: weigh_ins, avg7, nearest_weigh_in, ensure_start,
// _slope, clean_weigh_ins, pace_call, pace, corridor, body_points, waist_points, arm, waist, shape_stages, shape, bodyfat, build_row,
// tape_log, food_tip, daily_avg7, phase, hold_pace, plus the Apple Health pieces (steps, steps_target, with_target, walk_first, hours_text,
// sleep) and creatine_status (chores_creatine.status). Classic script; load after coach-targets.js (it re-exports the weight functions
// that CoachTargets already ports line by line: weigh_ins, clean_weigh_ins, pace_call, pace, daily_avg7, phase, hold_pace. They are the
// same code Coach.build used for the targets parity, so one copy keeps the two from drifting).
// Dates are ISO strings; Python names in snake_case. With opts.health null every Health piece returns null, as Python does with health=None.
const CoachBody = (function () {
  "use strict";
  const U = CoachUtil, T = CoachTargets, L = Logic;
  const { pyRound, fmt, truthy } = U;
  const P = () => U.profile.P;
  const isDict = (x) => !!x && typeof x === "object" && !Array.isArray(x);
  const get = (o, k) => (o && o[k] !== undefined ? o[k] : null);
  const dsub = (a, b) => U.days_between(b, a);                              // (a - b).days

  const WAIST_DAY = 6, WAIST_BIG = 3.0, WAIST_SHRINK = 1.0, WAIST_SPAN = 35;
  const WAIST_TEXT = "Measure your waist";
  const WAIST_CUE = "Morning, before eating. Tape level at the navel, relaxed after a normal breath out, snug but not pulled tight.";
  const WAIST_KEEP_GOING = "Scale is flat but your waist is shrinking. Keep going.";
  const MONTHLY_TEXT = "Measure waist, shoulders and arm";
  const SHOULDER_CUE = "Around the widest point of the shoulders, arms relaxed at your sides, tape level.";
  const ARM_CUE = "Same arm every time (right). Flex hard, tape around the thickest part of the upper arm, in the morning, not after training.";
  const ARM_BIG = 2.0, SHOULDER_EVERY = 28, ADONIS = 1.618, BUILD_RATIO = 1.6;
  const FOOD_TIPS = [
    "Drink only water, coffee or zero drinks this fortnight. Liquid calories are the easiest ones to drop.",
    "Protein first on the plate, then vegetables, then rice/pasta/potatoes in what room is left.",
    "One plate at dinner. If you still want more, wait 20 minutes first.",
    "Weekday snack = kvarg or fruit. Keep sweets and crisps for one day a week.",
    "A beer is about 150 kcal, the same as 3,000 steps. Halve the weekend drinks.",
  ];
  const FOOD_TIP_DAYS = 14;
  const STEPS_GOAL = 8000, STEPS_LOW = 7000, STEPS_STEP = 1000, SLEEP_GOAL = 7.0, SHORT_NIGHT = 6.0;
  const thousands = (n) => Math.trunc(n).toLocaleString("en-US");

  // ---------------------------------------------------------------- weigh-ins
  const weigh_ins = T.weigh_ins, clean_weigh_ins = T.clean_weigh_ins, pace_call = T.pace_call, pace = T.pace;
  const daily_avg7 = T.daily_avg7, phase = T.phase, hold_pace = T.hold_pace;

  function avg7(pts) {
    const out = [];
    pts.forEach(([d], i) => {
      const win = pts.slice(0, i + 1).filter(([x]) => dsub(d, x) < 7).map((p) => p[1]);
      out.push([d, pyRound(U.sum(win) / win.length, 2)]);
    });
    return out;
  }
  function nearest_weigh_in(g, day) {
    const pts = weigh_ins(g);
    if (!pts.length) return null;
    const p = U.minBy(pts, (q) => [Math.abs(dsub(q[0], day)), q[0]]);
    return { date: p[0], kg: p[1] };
  }
  function ensure_start(st, g, td) {
    if (truthy(st.start) || !truthy(g.weights)) return false;
    st.start = { ...nearest_weigh_in(g, td), set: td };
    return true;
  }
  function _slope(pts) {
    const xs = pts.map(([x]) => dsub(x, pts[0][0])), ys = pts.map((p) => p[1]);
    const mx = U.sum(xs) / xs.length, my = U.sum(ys) / ys.length;
    const vr = U.sum(xs.map((x) => (x - mx) ** 2));
    return vr ? U.sum(xs.map((x, i) => (x - mx) * (ys[i] - my))) / vr : 0.0;
  }
  function corridor(start, goal) {
    if (!truthy(start) || goal === null || goal === undefined || start.kg <= goal) return null;
    const s = U.d(start.date);
    const wk = (r) => (start.kg - goal) / r;
    return { date: start.date, kg: start.kg, lo: U.PACE_LO, hi: U.PACE_HI,
      slow_end: U.add_days(s, pyRound(wk(U.PACE_LO) * 7)), fast_end: U.add_days(s, pyRound(wk(U.PACE_HI) * 7)) };
  }

  // ---------------------------------------------------------------- tape
  function adjusted_measure(g, kind) {                                      // chores_gym.adjusted_measure
    const mt = g.measure_tags;
    const tags = (isDict(mt) ? mt[kind] : null) || {};
    const series = isDict(g[kind]) ? g[kind] : {};
    const out = {};
    for (const [k, v] of Object.entries(series)) {
      if (typeof v !== "number" || !Number.isFinite(v)) continue;
      const off = L.MEASURE_OFFSETS[kind] ? L.measureOffset(kind, tags[k]) : 0.0;
      out[k] = off ? pyRound(v - off, 1) : v;
    }
    return out;
  }
  function body_points(st, g, key) {                                        // {date: cm}: coach.json plus gym.json, the phone wins
    const out = { ...((st || {})[key] || {}) };
    const gm = isDict(g) ? adjusted_measure(g, key) : {};
    for (const [d, v] of Object.entries(gm)) if (U.d(d) && U.num(v) !== null) out[d] = Number(v);
    return out;
  }
  const waist_points = (st, g) => body_points(st, g, "waist");
  const first_sunday = (td) => U.weekday(td) === WAIST_DAY && U.parse(td).day <= 7;
  const dated = (pts) => U.items(pts).filter(([k]) => U.d(k) !== null).sort((a, b) => U.cmp([a[0], a[1]], [b[0], b[1]]));

  function arm(st, g, td) {
    const pts = dated(body_points(st, g, "arm")).filter(([k]) => k <= td);
    const out = { value: null, date: null, change: null, change_3m: null, n: pts.length, cue: ARM_CUE, big: ARM_BIG };
    if (!pts.length) return out;
    const last = pts[pts.length - 1];
    out.value = last[1]; out.date = last[0];
    if (pts.length >= 3) out.change = pyRound(last[1] - pts[pts.length - 3][1], 1);
    const old = pts.filter(([d]) => dsub(last[0], d) >= 60);
    if (old.length) {
      const [d0, v0] = U.minBy(old, (p) => Math.abs(dsub(last[0], p[0]) - 91));
      out.change_3m = pyRound(last[1] - v0, 1); out.since_3m = d0;
    }
    return out;
  }

  function waist(st, g, td) {
    const pts = U.items(waist_points(st, g));
    const out = { latest: null, date: null, change: null, since: null, weight_change: null,
      due: U.weekday(td) === WAIST_DAY && !(pts.length && pts[pts.length - 1][0] === td),
      trend: null, trend_since: null, trend_weeks: null, shrinking: false,
      text: WAIST_TEXT, cue: WAIST_CUE, big: WAIST_BIG, monthly: first_sunday(td), fields: null };
    if (pts.length) { out.latest = pts[pts.length - 1][1]; out.date = pts[pts.length - 1][0]; }
    if (out.monthly) {                                                     // spec §16: one sheet, three fields
      const last = (k) => { const p = U.items(body_points(st, g, k)); return p.length ? p[p.length - 1] : [null, null]; };
      out.text = MONTHLY_TEXT;
      out.fields = [["waist", WAIST_CUE, WAIST_BIG], ["shoulders", SHOULDER_CUE, WAIST_BIG], ["arm", ARM_CUE, ARM_BIG]].map(([k, c, b]) =>
        ({ key: k, label: k[0].toUpperCase() + k.slice(1), last: last(k)[1], date: last(k)[0], cue: c, big: b }));
      out.due = out.due && !out.fields.some((f) => f.date === td);
    }
    const last4 = pts.slice(-4);
    if (last4.length >= 3) {
      const days = dsub(last4[last4.length - 1][0], last4[0][0]);
      out.trend = pyRound(last4[last4.length - 1][1] - last4[0][1], 1); out.trend_since = last4[0][0];
      out.trend_weeks = Math.max(1, pyRound(days / 7));
      out.shrinking = out.trend <= -WAIST_SHRINK && days <= WAIST_SPAN;
    }
    if (pts.length >= 2) {
      const a_ = pts[pts.length - 2], b_ = pts[pts.length - 1];
      out.change = pyRound(b_[1] - a_[1], 1); out.since = a_[0];
      const a = nearest_weigh_in(g, a_[0]), b = nearest_weigh_in(g, b_[0]);
      if (a && b && a.date !== b.date) out.weight_change = pyRound(b.kg - a.kg, 1);
    }
    return out;
  }

  const _half_up = (x) => Math.floor(x + 0.5);
  function shape_stages(shoulders, waist_, kg, goal) {
    const lose = kg !== null && kg !== undefined && goal !== null && goal !== undefined ? Math.max(0.0, Number(kg) - Number(goal)) : 0.0;
    const w1 = _half_up(waist_ - lose);
    const w2 = _half_up(Math.min(waist_ - lose, pyRound(0.47 * P().height_cm * 2) / 2));
    const s1 = _half_up(shoulders + 1), s2 = _half_up(shoulders + 4);
    return [{ label: goal !== null && goal !== undefined ? `At ${fmt(goal)} kg` : "Next", shoulders: s1, waist: w1, ratio: pyRound(s1 / w1, 2) },
      { label: "In about a year", shoulders: s2, waist: w2, ratio: pyRound(s2 / w2, 2) }];
  }
  function shape(st, td, g, kg, goal) {
    const sh = U.items(body_points(st, g, "shoulders"));
    const wa = U.items(waist_points(st, g));
    const out = { shoulders: null, date: null, due: true, waist: wa.length ? wa[wa.length - 1][1] : null, ratio: null,
      target: ADONIS, pct: 0, waist_for: null, shoulders_for: null, change: null, since: null };
    if (sh.length) {
      out.shoulders = sh[sh.length - 1][1]; out.date = sh[sh.length - 1][0];
      out.due = dsub(td, sh[sh.length - 1][0]) >= SHOULDER_EVERY;
    }
    if (sh.length >= 2) { out.change = pyRound(sh[sh.length - 1][1] - sh[sh.length - 2][1], 1); out.since = sh[sh.length - 2][0]; }
    if (truthy(out.shoulders) && truthy(out.waist)) {
      const r = out.shoulders / out.waist;
      out.ratio = pyRound(r, 2);
      if (!truthy(P().height_cm)) { out.target = null; return out; }         // friend edition, no height: the numbers only, no tape targets
      out.pct = pyRound(Math.min(1.0, r / ADONIS), 3);
      out.waist_for = pyRound(out.shoulders / ADONIS, 1);
      out.shoulders_for = pyRound(out.waist * ADONIS, 1);
      const [a, b] = shape_stages(out.shoulders, out.waist, kg, goal);
      out.stages = [a, b];
      out.line = `Shoulders ${fmt(out.shoulders)} cm ÷ waist ${fmt(out.waist)} cm = ${out.ratio.toFixed(2)}. ` +
        `Realistic next: about ${a.shoulders} ÷ ${a.waist} (${a.ratio.toFixed(2)}) ${a.label[0].toLowerCase() + a.label.slice(1)}, ` +
        `and about ${b.shoulders} ÷ ${b.waist} (${b.ratio.toFixed(2)}) in a year. ` +
        "1.618 is an ideal few natural lifters reach; 1.4-1.5 looks clearly athletic.";
    }
    return out;
  }

  function bodyfat(st, td) {
    const pts = U.items(st.bodyfat || {}).filter(([k]) => U.d(k) !== null).sort((a, b) => U.cmp([a[0], a[1]], [b[0], b[1]]));
    const vals = pts.map((p) => p[1]);
    const out = { n: vals.length, avg: null, change: null, avg4: null, change4: null };
    const mean = (a) => U.sum(a) / a.length;
    if (vals.length >= 3) out.avg = pyRound(mean(vals.slice(-7)), 1);
    if (vals.length >= 10) {
      const before = vals.length >= 14 ? vals.slice(-14, -7) : vals.slice(0, -7);
      out.change = pyRound(out.avg - mean(before), 1);
    }
    if (pts.length) {
      const end = td || pts[pts.length - 1][0];
      const now = pts.filter(([x]) => { const n = dsub(end, x); return 0 <= n && n < 28; }).map((p) => p[1]);
      const prev = pts.filter(([x]) => { const n = dsub(end, x); return 28 <= n && n < 56; }).map((p) => p[1]);
      if (now.length >= 3) {
        out.avg4 = pyRound(mean(now), 1);
        if (prev.length >= 3) out.change4 = pyRound(mean(now) - mean(prev), 1);
      }
    }
    return out;
  }

  function build_row(st, g, td) {
    const sh = dated(body_points(st, g, "shoulders")), wa = dated(waist_points(st, g));
    const at = (pts, day) => { for (let i = pts.length - 1; i >= 0; i--) if (pts[i][0] <= day) return pts[i][1]; return null; };
    const ratio = sh.length && wa.length ? pyRound(sh[sh.length - 1][1] / wa[wa.length - 1][1], 2) : null;
    const then_day = U.add_days(td, -90);
    const s0 = at(sh, then_day), w0 = at(wa, then_day);
    const w = waist(st, g, td);
    return { ratio, target: BUILD_RATIO, label: "classic athletic proportion",
      change_3m: ratio !== null && truthy(s0) && truthy(w0) ? pyRound(ratio - s0 / w0, 2) : null,
      waist: wa.slice(-8).map(([d, v]) => [d, v]), waist_change: w.trend, waist_weeks: w.trend_weeks };
  }
  const tape_log = (st, g) => Object.fromEntries(["waist", "shoulders", "arm"].map((k) => [k, U.items(body_points(st, g, k))]));

  // ---------------------------------------------------------------- food tip
  function food_tip(st, pc, td, w) {
    let ft = isDict(st.food_tip) ? st.food_tip : {};
    const i0 = () => Math.trunc(Number(ft.i) || 0);
    let quiet = U.d(ft.quiet_until || "");
    const n = FOOD_TIPS.length;
    if (truthy(w) && w.shrinking && ["stalled", "slow"].includes((pc || {}).verdict)) {
      quiet = U.add_days(td, FOOD_TIP_DAYS);
      st.food_tip = { i: U.pyMod(i0(), n), quiet_until: quiet };
      return null;
    }
    if (quiet && td < quiet) return null;
    ft = Object.fromEntries(Object.entries(ft).filter(([k]) => k !== "quiet_until"));
    const stalled = ["stalled", "slow"].includes((pc || {}).verdict) && get(pc, "latest") !== null && pc.latest > (truthy(st.goal_kg) ? st.goal_kg : P().goal_kg);
    if (!stalled) {
      if (truthy(ft.since)) st.food_tip = { i: U.pyMod(i0() + 1, n) };
      return null;
    }
    let i = U.pyMod(i0(), n), since = U.d(ft.since || "");
    if (since === null) since = td;
    else if (dsub(td, since) >= FOOD_TIP_DAYS) { i = U.pyMod(i + 1, n); since = td; }
    st.food_tip = { i, since };
    return { i, text: FOOD_TIPS[i], since, until: U.add_days(since, FOOD_TIP_DAYS) };
  }

  // ---------------------------------------------------------------- creatine (chores_creatine.status)
  function creatine_status(g, td) {
    const cr = isDict(g.creatine) ? g.creatine : null;
    if (!cr || !(cr.on === undefined ? true : truthy(cr.on))) return null;
    const taken = new Set(cr.taken || []);
    let n = 0;
    for (let k = 0; k < 7; k++) if (taken.has(U.add_days(td, -k))) n++;
    const start = cr.start === undefined ? null : cr.start;
    const miss3 = truthy(start) && dsub(td, U.d(start)) >= 3 && ![1, 2, 3].some((k) => taken.has(U.add_days(td, -k))) && !taken.has(td);
    return { on: true, start, days7: n, text: truthy(start) ? `Creatine · ${n} of 7 days` : "Creatine · not started",
      missed3: miss3 ? "Creatine has been skipped for 3 days. Take it today to stay topped up." : null, taken_today: taken.has(td) };
  }

  // ---------------------------------------------------------------- Apple Health (null without opts.health)
  const avgOf = (a) => U.sum(a) / a.length;
  function steps(days, td) {
    const rows = [];
    for (let i = 7; i >= 1; i--) {
      const x = U.add_days(td, -i), v = get(days[x], "steps");
      rows.push({ date: x, label: U.DAY_NAMES[U.weekday(x)], steps: v, met: v !== null && v >= STEPS_GOAL });
    }
    const have = rows.filter((r) => r.steps !== null).map((r) => r.steps);
    if (!have.length) return null;
    const avg = Math.trunc(pyRound(avgOf(have) / 100) * 100);
    const fl = rows.map((r) => get(days[r.date], "flights")).filter((v) => v !== null);
    const flights = fl.length ? pyRound(avgOf(fl)) : null;
    return { avg, goal: STEPS_GOAL, n: have.length, low: avg < STEPS_GOAL, days: rows, flights,
      text: `${thousands(avg)} a day · goal ${thousands(STEPS_GOAL)}` + (truthy(flights) ? ` · ${flights} flights` : "") };
  }
  function steps_target(st, stp, td, aw, rm) {
    if (!truthy(stp)) return null;
    const week = U.monday_of(td);
    const cur = isDict(st.steps_target) ? st.steps_target : null;
    const isInt = (x) => Number.isInteger(x);
    if (aw && aw.active && cur && isInt(cur.target)) return cur.target;
    const ret = (rm || {}).return;
    if (ret && ret.date && ret.gap >= 14 && st.steps_restart !== ret.date) {
      st.steps_restart = ret.date;
      const t = Math.max(500, Math.min(STEPS_GOAL, Math.ceil((stp.avg + 500) / 500.0) * 500));
      st.steps_target = { week, target: t };
      return t;
    }
    if (cur && cur.week === week && isInt(cur.target)) return cur.target;
    let t;
    if (cur && isInt(cur.target)) t = stp.avg >= cur.target - 500 ? cur.target + STEPS_STEP : cur.target;
    else t = Math.ceil((stp.avg + STEPS_STEP) / 500.0) * 500;
    t = Math.max(500, Math.min(STEPS_GOAL, t));
    st.steps_target = { week, target: t };
    return t;
  }
  function with_target(stp, target, days, td) {
    if (!truthy(stp)) return null;
    const today = get(days[td], "steps");
    const rows = stp.days.map((r) => ({ ...r, met: r.steps !== null && r.steps >= target }));
    const head = `${thousands(stp.avg)} a day · target ${thousands(target)}` + (target < STEPS_GOAL ? ` (goal ${thousands(STEPS_GOAL)})` : "");
    return { ...stp, target, today, days: rows, low: stp.avg < STEPS_GOAL, text: head + (truthy(stp.flights) ? ` · ${stp.flights} flights` : "") };
  }
  const walk_first = (stp) => truthy(stp) && stp.n >= 4 && stp.avg < STEPS_LOW;
  function hours_text(h) {
    const m = pyRound(h * 60 / 5.0) * 5;
    return U.pyMod(m, 60) ? `${U.floorDiv(m, 60)} h ${String(U.pyMod(m, 60)).padStart(2, "0")}` : `${U.floorDiv(m, 60)} h`;
  }
  function sleep(days, td) {
    const rows = [];
    const src = [0, 1, 2, 3, 4, 5, 6].some((i) => get(days[U.add_days(td, -i)], "sleep") !== null) ? "sleep" : "bed";
    for (let i = 6; i >= 0; i--) {
      const x = U.add_days(td, -i), v = get(days[x], src);
      rows.push({ date: x, label: U.DAY_NAMES[U.weekday(x)], hours: v, short: v !== null && v < SHORT_NIGHT });
    }
    const have = rows.filter((r) => r.hours !== null).map((r) => r.hours);
    if (!have.length) return null;
    const avg = avgOf(have);
    const last3 = rows.slice(-4).filter((r) => r.hours !== null).slice(-3);
    return { avg: pyRound(avg, 2), goal: SLEEP_GOAL, n: have.length, low: avg < SLEEP_GOAL, nights: rows,
      short: rows.filter((r) => r.short).length, swap: last3.filter((r) => r.short).length >= 2,
      label: src === "sleep" ? "Sleep" : "In bed", bed: src === "bed",
      text: src === "sleep" ? `${hours_text(avg)} avg · goal ${hours_text(SLEEP_GOAL)}` : `${hours_text(avg)} · 7-day avg` };
  }

  return {
    weigh_ins, avg7, nearest_weigh_in, ensure_start, _slope, clean_weigh_ins, pace_call, pace, corridor, body_points, waist_points, first_sunday,
    arm, waist, shape_stages, shape, bodyfat, build_row, tape_log, food_tip, daily_avg7, phase, hold_pace, adjusted_measure, creatine_status,
    steps, steps_target, with_target, walk_first, hours_text, sleep, WAIST_KEEP_GOING, FOOD_TIPS,
  };
})();

if (typeof module !== "undefined") module.exports = CoachBody;
