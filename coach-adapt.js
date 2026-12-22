// CoachAdapt: adaptation and the coach's words (WP2c), a port of chores_coach.py. Classic script (browser and node's vm);
// load after coach-targets.js (and coach-body.js), before coach.js. Dates are ISO strings; Python names in snake_case.
//   ramp_steps, ramp_map, ramp_day, back_from_break, apply_ramp, away_info, easy_week, slow_the_cut, flat_streak, plateau,
//   apply_plateau, volume, week_sets, plan_sets, muscles_of, extra_set     -> the full ports already live in coach-targets.js
//                                                                           (PART 2 is line by line, not a stub), re-exported here
//                                                                           so CoachAdapt is the one place Coach.pick() looks.
//   block, strength, trend, stats, lifts_up, bests, best_line, week_note, checkins, checkin_ask, patterns, one_steps, plan_changes,
//   decisions, forecast, coach_message                                       -> new here.
// Weight / body functions (waist, bodyfat, arm, body_points, waist_points, sleep, walk_first, food tips, creatine_status...) come
// from CoachBody (WP2b) when it is loaded; `relative` and `block_recap` come from WP2d when it exists (without them the two spots
// that need them degrade quietly: an arm remark is skipped, a block recap is null).
const CoachAdapt = (function () {
  "use strict";
  const U = CoachUtil, T = CoachTargets, L = Logic;
  const { pyRound, fmt, truthy, nz } = U;
  const P = () => U.profile.P;
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const isDict = (x) => !!x && typeof x === "object" && !Array.isArray(x);
  const dsub = (a, b) => U.days_between(b, a);                              // (a - b).days
  const nice = U.nice, lift_key = U.lift_key;
  // a function of the body / pages libraries when they are loaded (their Python names), else CoachTargets', else null
  const lib = (name) => {
    for (const n of ["CoachBody", "CoachPages"]) {
      const o = typeof globalThis !== "undefined" ? globalThis[n] : undefined;
      if (o && typeof o[name] === "function") return o[name];
    }
    try { if (typeof CoachBody !== "undefined" && typeof CoachBody[name] === "function") return CoachBody[name]; } catch (e) { /* not loaded */ }
    try { if (typeof CoachPages !== "undefined" && typeof CoachPages[name] === "function") return CoachPages[name]; } catch (e) { /* not loaded */ }
    return typeof T[name] === "function" ? T[name] : null;
  };
  const need = (name) => { const f = lib(name); if (!f) throw new Error(`CoachAdapt needs ${name} (coach-body.js)`); return f; };
  const py = (v) => (v === null || v === undefined ? "None" : v);           // f"{None}"
  const comma = (n) => Math.trunc(n).toLocaleString("en-US");              // f"{n:,}" for ints
  const cap1 = (s) => s.slice(0, 1).toUpperCase() + s.slice(1);
  const up1 = cap1, low1 = (s) => s.slice(0, 1).toLowerCase() + s.slice(1);
  // td + timedelta(weeks=w) (a float number of weeks): whole days of the microsecond-rounded delta
  const add_weeks = (iso, w) => U.add_days(iso, Math.floor(Math.round(7 * w * 86400e6) / 86400e6));
  const dget = (o, k) => (o && o[k] !== undefined ? o[k] : null);

  const STEPS_GOAL = 8000, STEPS_STEP = 1000, SLEEP_GOAL = 7.0, FIT_MIN = 8, WAIST_SHRINK = 1.0;
  const RECENT_WEEKS = 12, TREND_WEEKS = 8, BLOCK_WEEKS = 12, CREATINE_QUIET = 28;
  const ONE_ARM = " (one arm)", TWIN_TWO = 1.8;
  const FOOD_TIPS_FALLBACK = [
    "Drink only water, coffee or zero drinks this fortnight. Liquid calories are the easiest ones to drop.",
    "Protein first on the plate, then vegetables, then rice/pasta/potatoes in what room is left.",
    "One plate at dinner. If you still want more, wait 20 minutes first.",
    "Weekday snack = kvarg or fruit. Keep sweets and crisps for one day a week.",
    "A beer is about 150 kcal, the same as 3,000 steps. Halve the weekend drinks.",
  ];
  const food_tips = () => (typeof CoachBody !== "undefined" && CoachBody.FOOD_TIPS) || FOOD_TIPS_FALLBACK;
  const WAIST_KEEP_GOING = "Scale is flat but your waist is shrinking. Keep going.";
  const keep_going = () => (typeof CoachBody !== "undefined" && CoachBody.WAIST_KEEP_GOING) || WAIST_KEEP_GOING;

  // ---------------------------------------------------------------- lifts up, bests
  function lifts_up(g, td, days) {
    days = days === undefined ? 14 : days;
    const cut = U.add_days(td, -days), out = [];
    for (const h of Object.values(T.history(g)).filter((x) => !U.is_assisted(x.name))) {
      const s = T.series(h);
      if (s.length >= 2 && s[s.length - 1][0] >= cut && s[s.length - 1][1] > s[s.length - 2][1])
        out.push({ name: h.name, gain: pyRound(s[s.length - 1][1] - s[s.length - 2][1], 2), date: s[s.length - 1][0] });
    }
    return U.sorted(out, (r) => [-r.gain, r.name]);
  }

  function bests(g, td, days) {
    days = days === undefined ? 7 : days;
    const cut_ = U.add_days(td, -days), out = [];
    for (const h of Object.values(T.history(g)).filter((x) => !U.is_assisted(x.name))) {
      const log = h.log.filter((x) => x.kg !== null);
      if (log.length < 2) continue;
      const x = log[log.length - 1];
      if (x.date < cut_) continue;
      const old = log.slice(0, -1);
      const top = Math.max(...old.map((o) => o.kg));
      if (x.kg > top) out.push({ name: h.name, kg: x.kg, reps: nz(x.reps), date: x.date, gain: x.kg - top });
      else if (x.kg === top && truthy(x.reps)) {
        const best_reps = Math.max(...old.filter((o) => o.kg === top).map((o) => o.reps || 0));
        if (best_reps && x.reps > best_reps) out.push({ name: h.name, kg: x.kg, reps: nz(x.reps), date: x.date, gain: 0 });
      }
    }
    return U.sorted(out, (r) => [lift_key(r.name) === null || lift_key(r.name) === undefined, -r.gain, r.name]);
  }

  function best_line(bs) {
    if (!bs.length) return null;
    const b = bs[0];
    const reps = truthy(b.reps) ? ` × ${b.reps}` : "";
    const more = bs.length > 1 ? ` (plus ${bs.length - 1} more)` : "";
    return `New best: ${nice(b.name)} ${fmt(b.kg)} kg${reps}${more}.`;
  }

  // ---------------------------------------------------------------- strength rows and stats (phone Gym screen)
  function trend(log, td) {
    const pts = log.filter((x) => x.kg !== null).map((x) => [x.date, U.e1rm(x.kg, nz(x.reps))]);
    if (!pts.length) return { trend: [], e1rm: null, change: null };
    const smooth = pts.map(([d, v], i) => [d, i ? Math.max(v, pts[i - 1][1]) : v]);
    const now = smooth[smooth.length - 1][1];
    const cut = U.add_days(td, -7 * TREND_WEEKS);
    const old = smooth.filter(([d]) => d <= cut).map((p) => p[1]);
    const ref = old.length ? old[old.length - 1] : smooth[0][1];
    return { trend: smooth.map(([d, v]) => [d, pyRound(v, 1)]), e1rm: pyRound(now), change: smooth.length > 1 ? pyRound(now - ref) : null };
  }

  function strength(g, bw, td) {
    const cut = U.add_days(td, -7 * RECENT_WEEKS);
    const found = {}, one_arm = {};
    for (const h of Object.values(T.history(g))) {
      const k = lift_key(h.name);
      if (!k && h.name.toLowerCase() === "machine chest press" + ONE_ARM) {
        let last = null;
        for (let i = h.log.length - 1; i >= 0; i--) if (h.log[i].kg) { last = h.log[i]; break; }
        if (last) one_arm.chestpress = U.plate("Machine Chest Press", last.kg * TWIN_TWO);
        continue;
      }
      if (!k) continue;
      const ser = T.series(h);
      let recent = ser.filter(([iso]) => iso >= cut).map((p) => p[1]);
      if (!recent.length) recent = ser.map((p) => p[1]);
      const best = recent.length ? Math.max(...recent) : null;
      const bw_only = !ser.length && h.log.length > 0;
      const cur = has(found, k) ? found[k] : null;
      if (cur === null || U.cmp([best || 0, bw_only], [cur.best || 0, cur.bw_only]) > 0) found[k] = { best, bw_only, name: h.name, log: h.log };
    }
    const rows = [];
    for (const [key, label, target] of U.LIFTS) {
      const f = has(found, key) ? found[key] : null;
      const row = { key, label, target, logged: f !== null, ratio: null, pct: 0, best: f ? f.best : null, need: null, reached: false };
      if (f === null) {
        if (U.OPTIONAL.has(key)) continue;
        if (has(one_arm, key)) {
          rows.push({ ...row, one_arm_only: true, start_kg: one_arm[key], text: `not done with both arms yet · start at ${fmt(one_arm[key])} kg` });
          continue;
        }
        rows.push({ ...row, text: "not logged yet" });
        continue;
      }
      if (!bw) { rows.push({ ...row, text: "weigh in to compare" }); continue; }
      const load = key === "pullup" ? bw + (f.best || 0) : f.best || 0;
      const ratio = pyRound(load / bw, 2);
      const need_ = pyRound(target * bw - load, 1);
      const text = key === "pullup" ? (f.bw_only || !f.best ? "bodyweight" : `+${fmt(f.best)} kg`) : `${fmt(f.best)} kg best`;
      rows.push({ ...row, ratio, pct: pyRound(Math.min(1.0, ratio / target), 3), need: Math.max(0.0, need_), reached: need_ <= 0, text, name: f.name });
    }
    for (const r of rows) {
      const f = has(found, r.key) ? found[r.key] : null;
      const heavy = (f ? f.log : []).filter((x) => x.kg !== null).map((x) => [x.date, x.kg, nz(x.reps)]);
      r.heavy = heavy;
      if (f && f.best !== null && r.key !== "pullup") {
        const cands = heavy.filter((x) => x[1] === f.best);
        const top = cands.length ? U.maxBy(cands, (x) => [x[2] || 0, x[0]]) : null;
        r.best_reps = top ? top[2] : null;
        r.best_date = top ? top[0] : null;
        r.best_text = `${fmt(f.best)} kg` + (top && truthy(top[2]) ? ` × ${top[2]}` : "");
      }
      Object.assign(r, f && r.key !== "pullup" ? trend(f.log, td) : { trend: [], e1rm: null, change: null });
    }
    return rows;
  }

  function stats(g, strength_rows, td) {
    const lifts = [];
    for (const r of strength_rows) {
      if (P().stat_lifts.includes(r.key) && truthy(r.e1rm))
        lifts.push({ label: r.label, e1rm: r.e1rm, change: nz(r.change), ratio: nz(r.ratio), target: nz(r.target),
          trend: (r.trend || []).map((p) => p[1]).slice(-10), pct: nz(r.pct), need: nz(r.need), best: nz(r.best) });
    }
    const mon = U.monday_of(td);
    const weeks = [];
    for (let i = 7; i >= 0; i--) { const w = U.add_days(mon, -7 * i); weeks.push({ week: w, n: T.visits(g, w, U.add_days(w, 6)) }); }
    const goal = Math.trunc(Number(g.goal));
    const b30 = bests(g, td, 30);
    return { lifts, weeks, goal, on_goal: weeks.slice(0, -1).filter((w) => w.n >= goal).length, bests30: b30.length,
      best_list: b30.map((b) => ({ name: b.name, kg: b.kg, reps: nz(b.reps), date: b.date })).slice(0, 3),
      streak: L.streak(g, td), year: g.done.filter((x) => x.slice(0, 4) === td.slice(0, 4)).length };
  }

  // ---------------------------------------------------------------- this week's note
  function week_note(g, td, pc, w, ups, ctx, limit) {
    ctx = ctx || {}; limit = limit === undefined ? 3 : limit;
    const goal = Math.trunc(Number(g.goal));
    const mon = U.monday_of(td);
    const n = T.visits(g, mon, U.add_days(mon, 6));
    const last_n = T.visits(g, U.add_days(mon, -7), U.add_days(mon, -1));
    const out = [];
    const cut = ctx.cut, easy = ctx.easy, fin = ctx.finisher, pl = ctx.pulse, bf = ctx.bodyfat;
    const cut_on = !!(cut && cut.active);
    if (cut_on) out.push(`Slow the cut: eat a bit more this week. You're down ${fmt(pc.rate)} kg a week and ${nice(cut.lifts[0])} slipped; loads hold until it's back.`);
    if (easy && easy.active) {
      const why = easy.reasons.length ? easy.reasons[0] : "fatigue is piling up";
      out.push(`Easy week: same lifts and weights, half the sets. Why: ${why}.`);
    }
    const before = g.done.some((x) => x < U.add_days(mon, -7));
    let back, pair;
    if (last_n === 0 && n === 0 && before) out.push(`No sessions since ${U.short(U.maxBy(g.done))}; one this week gets you back on track.`);
    else if (last_n === 0 && before && n) out.push(`Last week was empty, but you're back: ${n} this week.`);
    else if (last_n < goal && n === 0 && (back = L.easeBack(g, td))) {
      out.push(`Last week you were ${back}, so no catch-up this time: your first session back is easy, same weights, half the sets, stop 3 reps short.`);
    } else if (0 < last_n && last_n < goal && n === 0 && (pair = L.catchUp(g, td))) {
      const [a, b] = pair.map((k) => g.splits[k].name);
      out.push(`Last week you trained ${last_n} of ${goal} times: your next session catches up, ${a} and ${b} in one (the 2 main exercises of each).`);
    }
    const bs = ctx.bests || [];
    const bnames = new Set(bs.map((b) => b.name));
    ups = ups.filter((u) => !bnames.has(u.name));
    let up_txt = null;
    if (bs.length && !cut_on) {
      const b = bs[0];
      up_txt = `a new best: ${nice(b.name)} ${fmt(b.kg)} kg` + (truthy(b.reps) ? ` × ${b.reps}` : "") + (bs.length > 1 ? ` (plus ${bs.length - 1} more)` : "");
    } else if (ups.length && !cut_on) {
      const u = ups[0];
      up_txt = `your ${nice(u.name)} went up ${fmt(u.gain)} kg`;
      if (ups.length > 1) up_txt += ` (plus ${ups.length - 1} more lift${ups.length > 2 ? "s" : ""})`;
    }
    if (up_txt) out.push(up1(up_txt) + ".");
    const stp = ctx.steps;
    const walk = need("walk_first")(stp);
    if (stp && stp.n >= 4 && !cut_on && (walk || (stp.low && ["stalled", "slow"].includes(pc.verdict)))) {
      const tgt = stp.target || STEPS_GOAL;
      out.push(`Steps averaged ${comma(stp.avg)} a day; this week aim for ${comma(tgt)}` + (tgt < STEPS_GOAL ? ` (on the way to ${comma(STEPS_GOAL)}).` : "."));
    }
    if (w.shrinking && ["stalled", "slow"].includes(pc.verdict) && !cut_on) out.push(keep_going());
    else if (pc.verdict === "stalled" && !cut_on && walk) {
      const r = pc.ref;
      out.push(`Weight ${fmt(pc.latest)} kg, no drop since ${U.short(r.date)}: walk more first, portions stay as they are while steps are low.`);
    } else if (pc.verdict === "stalled" && !cut_on) {
      const r = pc.ref;
      const same = Math.abs(pc.latest - r.kg) < 0.25 ? "the same as" : `vs ${fmt(r.kg)} kg`;
      out.push(`Weight ${fmt(pc.latest)} kg, ${same} on ${U.short(r.date)}: no drop in 3 weeks, so walk more and try the coach's food tip.`);
    } else if (nz(pc.rate) !== null && ["on", "fast", "slow"].includes(pc.verdict) && !cut_on) {
      const r = pc.rate;
      const move = Math.abs(r) >= 0.05 ? `Weight ${r > 0 ? "down" : "up"} ${fmt(Math.abs(r))} kg a week over the last 3 weeks (${pc.n} weigh-ins)`
        : `Weight about level over the last 3 weeks (${pc.n} weigh-ins)`;
      const tail = { on: "right on pace.", fast: "faster than needed; eat a bit more.", slow: `a bit slow for ${fmt(U.PACE_LO)}–${fmt(U.PACE_HI)} kg a week.` }[pc.verdict];
      out.push(`${move}: ${tail}`);
    } else if (pc.verdict === "goal") out.push(`You're at ${fmt(pc.goal)} kg: hold it and keep the bar moving.`);
    else if (pc.verdict === "hold" && truthy(pc.note)) out.push(pc.note);
    if (w.shrinking && ["stalled", "slow"].includes(pc.verdict)) { /* already said above */ }
    else if (nz(w.trend) !== null && Math.abs(w.trend) >= WAIST_SHRINK) {
      const cm = fmt(Math.abs(w.trend)), wks = w.trend_weeks;
      out.push(w.trend < 0 ? `Waist down ${cm} cm in ${wks} week${wks !== 1 ? "s" : ""}.` : `Waist up ${cm} cm in ${wks} week${wks !== 1 ? "s" : ""}; keep the steps up.`);
    } else if (bf && nz(bf.change4) !== null && bf.change4 <= -0.5) out.push(`Body fat trend down ${fmt(-bf.change4)} points (4-week average): the cut is taking fat, not muscle.`);
    else if (bf && nz(bf.avg4) === null && nz(bf.change) !== null && bf.change <= -0.5) out.push(`Body fat trend down ${fmt(-bf.change)} points (7-reading average): the cut is taking fat, not muscle.`);
    if (fin && fin.behind && fin.counting === false && g.done.length && truthy(fin.next)) {     // friend edition, first week: no count yet
      out.push(`End the next session on the Stairmaster, level ${fin.level} to ${fin.kcal} kcal.`);
    } else if (fin && fin.behind && g.done.length && (fin.next === undefined ? true : truthy(fin.next))) {
      out.push(`${fin.done} of ${fin.goal} finishers this week: end the next session on the Stairmaster, level ${fin.level} to ${fin.kcal} kcal` + (fin.bursts ? " with 30 s at 8-9 every 2 min." : "."));
    } else if (fin && fin.behind && fin.counting !== false && g.done.length && truthy(fin.slots)) {
      out.push(`${fin.done} of ${fin.goal} finishers this week: they go on your shorter sessions (` + fin.slots.map((x) => U.DAY_NAMES[U.weekday(x)]).join(", ") + ").");
    }
    if (pl && pl.up) out.push(`Resting pulse ${pl.avg} vs your usual ${pl.base}: sleep well and keep sessions crisp.`);
    if (w.due) out.push("It's Sunday: measure your waist (morning, before eating).");
    if (!out.length) out.push("Log your first session and weigh-in; the coach builds from your own numbers.");
    return out.slice(0, limit);
  }

  // ---------------------------------------------------------------- check-in ask
  const ASK_TEXT = { sleep: "Short on sleep", stress: "Work / stress", sore: "Sore or something aches", food: "Low energy / not eating enough", unsure: "Not sure" };
  function checkins(g, td) {
    return Object.keys(g.workouts).sort().filter((k) => k <= td && ["fresh", "ok", "tired", "unwell"].includes(T.early_check(g.workouts[k])))
      .map((k) => [k, T.early_check(g.workouts[k]) === "unwell" ? "tired" : T.early_check(g.workouts[k])]);
  }
  function checkin_ask(g, td) {
    const ch = checkins(g, td);
    const last4 = ch.slice(-4).map((c) => c[1]);
    const tr = last4.filter((c) => c === "tired").length >= 3 || (last4.length >= 2 && last4[last4.length - 2] === "tired" && last4[last4.length - 1] === "tired");
    if (!tr) return null;
    const ask_id = U.maxBy(ch.filter(([, c]) => c === "tired").map((p) => p[0]));
    if (dsub(td, ask_id) > 10) return null;
    const asks = g.asks || {};
    if (has(asks, ask_id) || Object.values(asks).some((v) => U.d((v && v.on) || "") && dsub(td, v.on) < 14)) return null;
    const n = last4.filter((c) => c === "tired").length;
    return { id: ask_id, question: `You've felt tired ${n} of your last ${last4.length} sessions. What's going on?`,
      answers: Object.entries(ASK_TEXT).map(([k, v]) => ({ id: k, label: v })) };
  }

  // ---------------------------------------------------------------- patterns
  const _sentence = (t) => { t = (t || "").trim(); return t ? up1(t) + (/[.!?]$/.test(t) ? "" : ".") : ""; };
  const OK_PATTERN = () => ({ kind: "ok", topic: "all", what: "Going well, keep it up", why: "", lift: null });

  function patterns(g, td, days, st_stats, pc, st, analysis) {
    const out = [];
    const add = (kind, topic, what, why, lift, score) => out.push({ kind, topic, what, why: _sentence(why), lift: lift === undefined ? null : lift, _s: score || 0 });
    const mon = U.monday_of(td);
    const weeks = [];
    for (let k = 6; k >= 1; k--) weeks.push(U.add_days(mon, -7 * k));
    // 1) strength vs weight on the cut
    const rate = pc ? nz(pc.rate) : null;
    const lifts = ((st_stats || {}).lifts || []).filter((x) => nz(x.change) !== null);
    const ups = U.sorted(lifts.filter((x) => x.change > 0), (x) => -x.change);
    const downs = lifts.filter((x) => x.change < 0);
    if (ups.length && rate !== null && rate < 0) {
      const u = ups[0];
      add("up", "lift", `Your ${u.label.toLowerCase()} is getting stronger while you lose weight`,
        "Your sets on it have climbed over 8 weeks. Getting stronger on a cut means the weight coming off is mostly fat. Keep the protein and the 4 sessions", u.label, 5);
    } else if (ups.length) {
      const u = ups[0];
      add("up", "lift", `Your ${u.label.toLowerCase()} is getting stronger`, "Your sets on it have climbed most over 8 weeks. The plan keeps pushing it", u.label, 3);
    }
    if (downs.length) {
      const d = U.minBy(downs, (x) => x.change);
      add("down", "lift", `Your ${d.label.toLowerCase()} is getting weaker`,
        "Your sets on it have slipped over 8 weeks while others hold. Check sleep and food on its day; the coach resets it if the slide continues", d.label, 6);
    }
    // 2) which weekday gets skipped
    const miss = new Map(), plan = new Map();
    const first = g.done.length ? U.minBy(g.done) : null;
    for (const m of weeks.filter((m) => first && m >= first)) {
      for (const e of L.planWeek(g, m, td, () => null)) {
        const wd = U.weekday(e.date);
        if (e.status === L.GYM.MISSED || e.status === L.GYM.DONE) plan.set(wd, (plan.get(wd) || 0) + 1);
        if (e.status === L.GYM.MISSED) miss.set(wd, (miss.get(wd) || 0) + 1);
      }
    }
    if (miss.size) {
      const [wd, n] = U.maxBy([...miss.entries()], (kv) => kv[1]);
      if (n >= 3 && n >= (plan.get(wd) || 0) / 2) {
        add("watch", "schedule", `You often skip your ${U.DAY_LONG[wd]} session`,
          `Skipped ${n} of the last 6 weeks. Move ${U.DAY_LONG[wd]}'s session to a day that sticks (tap the day on the Gym screen, Move session), or set it as a rest day in your preferred days`, null, 4);
      }
    }
    // 3) steps on gym days vs rest days
    const gd = [], rd = [];
    for (let k = 1; k <= 28; k++) {
      const x = U.add_days(td, -k);
      const v = ((days || {})[x] || {}).steps;
      if (v === undefined || v === null) continue;
      (g.done.includes(x) ? gd : rd).push(v);
    }
    if (gd.length >= 4 && rd.length >= 6) {
      const a = pyRound(U.sum(gd) / gd.length), b = pyRound(U.sum(rd) / rd.length);
      if (b < a * 0.75) add("watch", "steps", "You're skipping steps on rest days",
        `Rest days average ${comma(b)} steps vs ${comma(a)} on gym days. A 20-30 minute walk on rest days closes most of the gap`, null, 4);
    }
    // 4) check-ins: tired on the same weekday
    const tired = checkins(g, td).filter(([k]) => U.d(k) && k >= weeks[0]).filter(([, c]) => c === "tired").map((p) => p[0]);
    if (tired.length >= 3) {
      const wds = [...new Set(tired.map((x) => U.weekday(x)))].sort((p, q) => p - q);
      const cnt = (w) => tired.filter((x) => U.weekday(x) === w).length;
      const wd = U.maxBy(wds, cnt), n = cnt(wd);
      if (n >= 3 && n / tired.length >= 0.6) {
        add("watch", "checkin", `You're often tired on ${U.DAY_LONG[wd]}s`,
          `${n} of your ${tired.length} tired check-ins. Something about ${U.DAY_LONG[wd]}s (late night before, long workday?). Try your lightest split that day`, null, 3);
      }
    }
    // 5) finishers over the last 4 weeks
    const four = weeks.slice(-4);
    const f0 = U.add_days(td, -27);
    const fdone = Object.entries(g.workouts).filter(([iso, w]) => f0 <= iso && iso <= td && L.cleanCardio(w.cardio).some((c) => c.when === "end")).length;
    // friend edition: no verdict on finishers until there are 2 full weeks of history (the weeks after the first session's week)
    const fsGym = U.MODE.gym ? L.firstSession(g) : null;
    const judged = !U.MODE.gym || (!!fsGym && U.days_between(U.add_days(U.monday_of(fsGym), 7), U.monday_of(td)) >= 14);
    if (judged && g.done.length && g.done.some((x) => x >= four[0])) {
      const goal4 = U.FINISHERS * 4;
      if (fdone < goal4 / 2) add("watch", "cardio", "You're skipping finishers",
        `${fdone} of ${goal4} in the last 4 weeks. They keep your conditioning up for agility. Tick even a 50 kcal one; done beats perfect`, null, 2);
      else if (fdone >= goal4) add("up", "cardio", "You're doing every finisher", `${fdone} in 4 weeks, every week on target. Conditioning is on track`, null, 1);
    }
    // 6) wins and warnings from the body, schedule and recovery data
    const stt = st_stats || {};
    if ((stt.streak || 0) >= 3) add("up", "schedule", `You've hit ${py(nz(g.goal))} sessions ${stt.streak} weeks in a row`, "Consistency drives the results more than any single session; keep the streak alive", null, 3);
    if ((stt.bests30 || 0) >= 3) add("up", "lift", `You set ${stt.bests30} personal bests this month`, "The progression is working; trust the numbers", null, 3);
    const verdict = pc ? nz(pc.verdict) : null;
    const bw = pc ? nz(pc.latest) : null;
    const wz = st && isDict(st.waist) ? need("waist")(st, g, td) : {};
    if (verdict === "fast" || (truthy(rate) && truthy(bw) && rate > bw * 0.01)) {
      add("down", "weight", "You're losing weight too fast", `${fmt(rate)} kg a week. Faster than about 1% of body weight a week costs muscle and strength (Helms 2014). Add a small snack or a bit more at dinner`, null, 7);
    } else if (["stalled", "slow"].includes(verdict) && wz.shrinking) {
      add("up", "weight", "Scale is flat but your waist is shrinking", `Waist down ${fmt(-wz.trend)} cm in ${wz.trend_weeks} weeks while the scale holds. That's fat coming off. Keep going`, null, 5);
    } else if (verdict === "stalled") {
      const tip = (st || {}).food_tip || {};
      const tips = food_tips();
      add("tip", "food", "Your weight has stalled", "Steps first: they are the cheapest lever. "
        + (truthy(tip.since) ? `Food tip for the next 2 weeks: ${tips[U.pyMod(tip.i === undefined ? 0 : tip.i, tips.length)]}` : "If it stays flat, I'll give you one small food tip."), null, 4);
    } else if (verdict === "on" && truthy(rate)) {
      add("up", "weight", "Your weight is dropping right on pace", `${fmt(rate)} kg a week. 0.25-0.5 kg a week keeps your strength while the fat comes off`, null, 2);
    }
    if (st && isDict(st.bodyfat) && isDict(st.waist)) {
      const bf = need("bodyfat")(st, td);
      if (nz(bf.change4) !== null && bf.change4 <= -0.5) add("up", "weight", "Your body fat is going down", `Down ${fmt(-bf.change4)} points in 4 weeks. The cut is taking fat, not muscle`, null, 3);
      const w = wz;
      if (nz(w.trend) !== null && !(w.shrinking && ["stalled", "slow"].includes(verdict))) {
        if (w.trend <= -WAIST_SHRINK) add("up", "weight", "Your waist is shrinking", `Waist down ${fmt(-w.trend)} cm in ${w.trend_weeks} weeks. That's fat coming off`, null, 4);
        else if (w.trend >= WAIST_SHRINK) add("watch", "weight", "Your waist is growing", `Waist up ${fmt(w.trend)} cm in ${w.trend_weeks} weeks. Keep the steps up and check the coach's food tip`, null, 4);
      }
    }
    if (st) {                                     // spec §16: the arm, never a warning on one reading
      const am = need("arm")(st, g, td);
      const ch = nz(am.change_3m);
      if (ch !== null) {
        const wa = U.items(need("waist_points")(st, g)).filter(([k]) => U.d(k) && k <= td).sort((p, q) => U.cmp(p, q));
        const w0 = wa.filter(([d]) => d <= am.since_3m).map((p) => p[1]);
        const wflat = wa.length >= 2 && w0.length > 0 && wa[wa.length - 1][1] - w0[w0.length - 1] <= 0.5;
        const cutting = isDict(st.phase) ? ((st.phase.id || "cut") === "cut") : true;
        if (ch >= 0.5 && wflat) {
          add("up", "build", "Arms growing while your waist holds: that's muscle", `Arm +${fmt(ch)} cm in 3 months with the waist flat or down. Keep the curls and the pull-ups going`, null, 4);
        } else if (ch <= -1 && cutting) {
          const rel = lib("relative");
          const v = rel ? (rel(g, st, td) || {}).verdict : null;
          if (["holding", "rising"].includes(v)) add("info", "build", "A little arm size goes with the weight", "Strength per kg is holding, so no concern", null, 1);
        }
      }
    }
    const slpf = lib("sleep");
    const slp = slpf ? slpf(days || {}, td) : null;
    if (slp && slp.n >= 4 && slp.avg < SLEEP_GOAL) {
      add("watch", "sleep", "You're sleeping under 7 hours", `${slp.label} about ${fmt(slp.avg)} h a night this week. Under 7 hours makes a cut take more muscle (Nedeltcheva 2010). An earlier screen-off is the easiest fix`, null, 5);
    }
    const recent = weeks;
    const whys = Object.entries(g.short_why || {}).filter(([k]) => recent.includes(k)).map(([, v]) => L.weekWhy(v));
    const cnt = (x) => whys.filter((y) => y === x).length;
    if (cnt("hurt") + cnt("sore") >= 2) add("down", "checkin", "Something hurt in 2 of your recent short weeks", "If it's the same spot, swap the exercise that aggravates it and get it checked by a physio", null, 6);
    if (cnt("busy") >= 2) add("watch", "schedule", "Busy weeks are cutting your training short", `${cnt("busy")} of your last 6 weeks. Pick fixed gym days that survive busy weeks; a short week still gets a catch-up session`, null, 3);
    const sd = [];
    for (let k = 1; k < 36; k++) sd.push(((days || {})[U.add_days(td, -k)] || {}).steps);
    const okv = (a) => a.filter((v) => v !== undefined && v !== null);
    const now7 = okv(sd.slice(0, 7)), then7 = okv(sd.slice(28, 35));
    if (now7.length >= 5 && then7.length >= 5 && U.sum(now7) / now7.length - U.sum(then7) / then7.length >= 1000) {
      add("up", "steps", "You're walking more than a month ago", `Up ${comma(pyRound(U.sum(now7) / now7.length - U.sum(then7) / then7.length))} steps a day vs 4 weeks ago. Walking more is quietly doing a lot of the cut`, null, 2);
    }
    const strip = (x) => { const o = { ...x }; delete o._s; return o; };
    if (analysis) {
      const bad = U.sorted(out.filter((x) => x.kind !== "up"), (x) => -x._s);
      const good = U.sorted(out.filter((x) => x.kind === "up"), (x) => -x._s);
      return bad.concat(good).slice(0, 8).map(strip);
    }
    let seen = st && isDict(st.patterns_seen) ? st.patterns_seen : {};
    const keys = new Map();
    for (const x of out) keys.set(x.topic + ":" + x.kind + ":" + (x.lift || "") + ":" + x.what.replace(/[\d.,+-]+/g, "").slice(0, 30), x);
    const seen2 = {};
    for (const [k, v] of Object.entries(seen)) if (keys.has(k)) seen2[k] = v;
    seen = seen2;
    const fresh = [];
    for (const [k, x] of keys) {
      if (!has(seen, k)) seen[k] = td;
      const first_ = U.d(seen[k]) || td;
      if (x.kind === "tip" || dsub(td, first_) < (x.kind === "up" ? 3 : 7)) fresh.push(x);
    }
    if (st) st.patterns_seen = seen;
    const bad = U.sorted(fresh.filter((x) => x.kind !== "up"), (x) => -x._s).slice(0, 2);
    const good = U.sorted(fresh.filter((x) => x.kind === "up"), (x) => -x._s).slice(0, 1);
    const show = bad.concat(good);
    if (!show.length && !out.some((x) => x.kind === "down")) return [OK_PATTERN()];
    return show.map(strip);
  }

  function one_steps(pats, chg) {
    const sc = ((chg || {}).changes || []).find((c) => c.topic === "steps");
    if (!sc) return pats;
    const gap = pats.find((p) => p.topic === "steps" && p.what.includes("rest days"));
    if (gap && !sc.why.includes("rest days")) sc.why = sc.why.replace(/\.+$/, "") + ". Most of the gap is on rest days: " + low1(gap.why);
    const rest = pats.filter((p) => p.topic !== "steps");
    return rest.length ? rest : pats.length ? [OK_PATTERN()] : [];
  }

  // ---------------------------------------------------------------- how the plan changes, and why
  const CHANGE_ORDER = { deload: 0, back: 1, plateau: 2, watch: 2, volume: 3, up: 3, reps: 4, add: 5, cycle: 6, hold: 7 };
  const capitalize = (s) => s.slice(0, 1).toUpperCase() + s.slice(1).toLowerCase();       // Python str.capitalize
  function hurt_twice(g, day) {                                                          // chores_gym.hurt_twice
    const hits = [];
    for (const iso of Object.keys(g.workouts || {}).sort()) {
      const e = L.cleanEarly((g.workouts[iso] || {}).early);
      if (e && e.why === "hurt" && e.where && iso <= day) hits.push([iso, e.where]);
    }
    for (let i = hits.length - 1; i > 0; i--) {
      for (let j = i - 1; j >= 0; j--) {
        if (hits[i][1] === hits[j][1] && dsub(hits[i][0], hits[j][0]) <= L.HURT_REPEAT_DAYS && dsub(day, hits[i][0]) <= L.HURT_REPEAT_DAYS)
          return { where: hits[i][1], dates: [hits[j][0], hits[i][0]] };
      }
    }
    return null;
  }

  function plan_changes(g, td, nxt, ez, cut, fin, pc, stp, eff, vol, xtra) {
    const out = [];
    const add = (scope, kind, what, why, short, lift) => out.push({ scope, kind, lift: lift === undefined ? null : lift,
      what: _sentence(what).replace(/\.+$/, ""), why: _sentence(why), short: _sentence(short).replace(/\.+$/, "") });
    const coachP = (g.program || "coach") === "coach";
    if (ez.active) add("week", "deload", "Easy week: same weights, half the sets", (ez.reasons || []).join("; ") || "Fatigue signals piled up", "Easy week to recover");
    else if (truthy(ez.reasons)) add("week", "watch", "Your recovery is slipping", ez.reasons[0] + "; one more sign and an easy week starts", "Your recovery is slipping");
    if (eff && (eff.ease || eff.hold)) {
      add(eff.ease ? "next" : "week", "back", eff.ease ? "Easy session: same weights, half the sets" : "Eat at maintenance this week, loads hold",
        `You said: ${eff.label.toLowerCase()}. ${eff.reply}`, eff.ease ? "Easy session after your check-ins" : "Eat at maintenance this week");
    }
    if (cut.active) {
      const lifts = (cut.lifts || []).map((x) => nice(x)).join(", ");
      add("week", "hold", "Loads held, eat a bit more", `${lifts || "Main lifts"} slipped while weight dropped faster than 0.5 kg a week`, "Weights hold: you're losing weight too fast");
    }
    if (truthy(nxt.ease_back)) add("next", "back", "First session back: same weights, half the sets", `You were ${nxt.ease_back} last week, so you ease back in before pushing`, "Easy first session back");
    const ht = hurt_twice(g, td);
    if (ht && dsub(td, ht.dates[1]) <= 7) {
      add("week", "watch", `${capitalize(ht.where)} hurt twice in 3 weeks`, "Tell Coach C what you feel.", `${capitalize(ht.where)} hurt twice in 3 weeks. Tell Coach C what you feel.`);
    }
    if (truthy(nxt.catch_up)) add("next", "add", `Catch-up session: ${py(nz(nxt.name))}`, "Last week fell short, so two split days that waited longest go into one session", "Next session catches up last week");
    if (xtra && truthy((vol || {}).flag)) {
      const f = vol.flag, mus = U.MUSCLE_NAMES[f.muscle];
      add("next", "volume", `${mus} got ${fmt(f.last)} sets last week. One extra set of ${nice(xtra)} today`,
        `Your 2-week average is ${fmt(f.avg)} sets against about ${fmt(f.plan)} in a full week. Around 10 hard sets a muscle a week grows it best (Schoenfeld 2017)`, `One extra set of ${nice(xtra)}`, xtra);
    }
    const hist = T.history(g);
    const fresh = (since) => td <= since;
    if (coachP && !has(hist, "leg press") && fresh("2026-12-10")) {
      add("week", "add", "Leg press replaces squats", "You can push it hard alone without getting stuck under a bar", "Leg press replaces squats");
      if (!Object.entries(hist).some(([k, v]) => k.endsWith("back extension") && v.log.length >= 2))
        add("week", "add", "Back extension every Legs day", "Hamstrings and glutes were getting the least weekly work without deadlifts", "Back extension every Legs day");
    }
    if (coachP && !has(hist, "machine chest press") && fresh("2026-12-10"))
      add("week", "add", "Machine chest press replaces bench press", "You can push close to your limit alone, which the barbell never let you do safely", "Machine chest press replaces bench press");
    if (coachP && !has(hist, "machine fly") && fresh("2026-12-10"))
      add("week", "add", "Machine fly replaces the cable fly", "Same chest work, steadier to load", "Machine fly replaces the cable fly");
    const archer_from = P().archer_from;
    if (coachP && fresh("2026-12-10") && !["z-bar curl", "db twist curl"].some((k) => has(hist, k) && hist[k].log.some((e) => e.date >= archer_from)))
      add("week", "add", "Back day now rotates your curls and pulldowns", "Z-bar and dumbbell twist curls take turns, and the straight-arm pulldown comes every other session", "Back day rotates curls and pulldowns");
    const arch = hist["archer cable pulls (one arm)"];
    if (coachP && fresh("2026-12-10") && !(arch && arch.log.some((e) => e.date >= archer_from)))
      add("week", "add", "Archer pull replaces face pulls", "Same rear-shoulder work, without the collarbone discomfort", "Archer pull replaces face pulls");
    if (coachP && !has(hist, "lying leg curl") && fresh("2026-12-11"))
      add("week", "add", "Lying leg curl replaces the seated one, and lunges are out", "You keep your hamstring work with a machine you prefer", "Lying leg curl in, lunges out");
    if (coachP && !has(hist, "single-leg leg press") && fresh("2026-12-13"))
      add("week", "add", "Single-leg leg press replaces Bulgarian split squats", "Same single-leg strength work on a machine you'll actually use", "Single-leg leg press replaces Bulgarian split squats");
    const seen = new Set();
    for (const x of nxt.items || []) {
      const n = x.name, k = x.kind, lk = nz(x.last_kg), t = nz(x.target);
      seen.add(n.toLowerCase());
      const rg = x.range || [null, null], lo = nz(rg[0]), hi = nz(rg[1]);
      if (x.swap) add("next", "back", `${nice(n)}: high reps today instead of low`, U.SLEEP_LINE, `${nice(n)}: high reps (sleep)`, n);
      else if (truthy(x.day) && t !== null) {
        if (x.trend === "weight") add("next", "up", `${nice(n)}, ${(x.day === "heavy" ? "low reps" : "high reps")}: ${fmt(t)} kg × ${py(lo)}-${py(hi)}`, `Heavier than your last ${(x.day === "heavy" ? "low reps" : "high reps")} session; you hit the top of the range there`, `${nice(n)} up to ${fmt(t)} kg`, n);
        else add("next", "cycle", `${nice(n)}: ${(x.day === "heavy" ? "low reps" : "high reps")}, ${fmt(t)} kg × ${py(lo)}-${py(hi)}`, "Main lifts take turns between low reps and high reps, so strength and size both get trained", `${nice(n)}: ${(x.day === "heavy" ? "low reps" : "high reps")}`, n);
      } else if (k === "up" && lk !== null && t !== null) add("next", "up", `${nice(n)} ${fmt(lk)} → ${fmt(t)} kg`, x.last || "", `${nice(n)} up to ${fmt(t)} kg`, n);
      else if (k === "down" && t !== null) add("next", "back", `${nice(n)} down to ${fmt(t)} kg`, (x.last || "") + (truthy(x.slide) ? "" : "; lighter to build the reps back"), `${nice(n)} lighter: ${fmt(t)} kg`, n);
      else if (x.trend === "reps" && truthy(x.rep_goal)) {
        add("next", "reps", `${nice(n)} ${t !== null ? fmt(t) + " kg" : "bodyweight"}: go for ${x.rep_goal} reps`,
          `Same weight; ${py(nz(x.reps))} reps last time, one more each session until ${py(hi)}, then the weight goes up`, `${nice(n)}: ${x.rep_goal} reps`, n);
      } else if ((k === "hold" || k === "more") && lk !== null) add("next", "hold", `${nice(n)} stays at ${fmt(lk)} kg`, x.last || "", `${nice(n)} holds`, n);
    }
    for (const n of T.slipping(g, td, 21)) {
      if (!seen.has(n.toLowerCase()) && !cut.active)
        add("week", "watch", `${nice(n)} slipped last time`, "Lighter or fewer reps than the session before; next time it holds the weight until the reps come back", `Your ${nice(n)} slipped last time`, n);
    }
    if (truthy(nxt.finisher) && fin) {
      const burst = fin.bursts;
      add("next", "add", `Finisher: ${fin.kcal} kcal at level ${fin.level}` + (burst ? ", 30 s bursts at 8-9 every 2 min" : ""),
        burst ? "Second finisher this week, so short bursts add the hard intervals"
          : fin.counting !== undefined ? `Level ${fin.level} until ${fin.kcal} kcal: ${fin.kcal === 75 ? "75 kcal for your first 2 weeks, then 100" : "the same every time, the short version is level 7 to 50 kcal"}`
          : `${fin.done} of ${fin.goal} finishers this week; sizes rotate 75, 50, 100 so it stays doable`,
        burst ? "Finisher with intervals" : `End with a ${fin.kcal} kcal finisher`);
    }
    if (pc.walk_first && stp) {
      add("week", "add", `Walk more: aim for ${comma(stp.target)} steps a day`, `Your weight has ${pc.verdict === "stalled" ? "stalled" : "slowed down"} and you average ${comma(stp.avg)} steps. Walking more comes before eating less`,
        `Walk more: aim for ${comma(stp.target)} steps a day`);
      out[out.length - 1].topic = "steps";
    }
    const sorted = U.sorted(out, (c) => [has(CHANGE_ORDER, c.kind) ? CHANGE_ORDER[c.kind] : 9, c.scope !== "week"]);
    const ups = sorted.filter((c) => c.kind === "up").map((c) => c.lift);
    const reps = sorted.filter((c) => c.kind === "reps");
    let head;
    if (ez.active) head = "Easy week: recover now, push again next week";
    else if (cut.active) head = "Holding loads while the cut slows down";
    else if (truthy(nxt.ease_back)) head = "Easing back in after last week";
    else if (ups.length) head = "Heavier on " + ups.slice(0, 2).map((x) => nice(x)).join(" and ") + (reps.length ? `, more reps on ${reps.length}` : "");
    else if (reps.length) head = `Building reps on ${reps.length} lift${reps.length > 1 ? "s" : ""} before the weight goes up`;
    else head = "Same plan: keep showing up";
    return { headline: head, changes: sorted };
  }

  // ---------------------------------------------------------------- the coach's corner: every decision with its evidence
  function _sets_text(log, n) {
    return log.slice(-(n || 3)).map((x) => (x.kg !== null && truthy(x.reps) ? `${fmt(x.kg)}×${x.reps}` : x.kg !== null ? `${fmt(x.kg)} kg` : `BW×${truthy(x.reps) ? x.reps : "?"}`)).join(", ");
  }

  function _lift_decision(name, split, z, h, mode) {
    const rg = z.range || [8, 12], lo = rg[0], hi = rg[1];
    const log = (h || {}).log || [];
    const k = nz(z.kind);
    const ev = [];
    if (log.length) {
      ev.push({ label: log.length === 1 ? "Last session" : `Last ${Math.min(3, log.length)} sessions`, value: _sets_text(log) });
      const w = log.filter((x) => x.kg !== null && truthy(x.reps));
      if (w.length) ev.push({ label: "Heaviest set", value: `${fmt(w[w.length - 1].kg)} kg × ${w[w.length - 1].reps}`
        + (w.length > 1 ? ` (was ${fmt(w[0].kg)} kg × ${w[0].reps} on ${U.short(w[0].date)})` : "") });
    }
    ev.push({ label: "Rep range", value: `${lo}-${hi}` });
    let considered = null, source = null, kind, rule, why;
    if (truthy(z.slide)) {
      kind = "back"; rule = `Slow slide: estimated max down ${z.slide}% over 3 sessions → reset ~10% lighter`;
      why = "Your estimated max has dropped a little every session. Grinding on rarely turns that around; a lighter reset and 2 weeks of building back usually does.";
    } else if (mode === "easy" || k === "easy") {
      kind = "deload"; rule = "Easy week: same weights, half the sets, stop 3+ reps short";
      why = "Recovery comes first this week. Keeping the weights means you lose nothing; halving the sets lets you recover.";
    } else if (truthy(z.day)) {
      kind = z.trend === "weight" ? "up" : "cycle";
      rule = "Low reps / high reps: low-rep sessions 4-6 reps, high-rep sessions about 15% lighter for 8-10";
      why = `Main lifts take turns between low reps and high reps; this time it's ${z.day === "heavy" ? "low reps" : "high reps"}. ` + (kind === "up" ? "You beat the top of the range last time, so the weight goes up. " : "")
        + "Low reps build strength, high reps add muscle.";
      source = "Daily undulating periodization: as good or better for strength than fixed reps (meta-analyses of DUP vs linear).";
    } else if (k === "up") {
      const two = (z.last || "").includes("well past");
      kind = "up"; rule = two ? "3+ reps past the range → two steps up" : `Double progression: top of ${lo}-${hi} → heavier`;
      why = (two ? "You did more reps than the range asks, so the weight was too light. " : "You reached the top of the range, so the weight goes up and the reps restart at the bottom. ")
        + "Reps first, then weight: steady progress without guessing.";
      considered = "Holding another session: not needed, you hit the target cleanly.";
      source = "Plotkin 2022: adding reps or adding load both build strength and muscle.";
    } else if (k === "more") {
      kind = "reps"; rule = `Double progression: inside ${lo}-${hi} → same weight, one more rep`;
      why = `You're inside the range, so the weight stays and you add a rep. At ${hi} reps the weight goes up.`;
      considered = "Adding weight now: it would likely drop you under the range.";
      source = "Plotkin 2022: adding reps or adding load both build strength and muscle.";
    } else if (k === "down") {
      kind = "back"; rule = `Under ${lo} reps twice → about 10% lighter`;
      why = "Two sessions under the range means the weight got ahead of you. A bit lighter lets the reps come back, then it climbs again.";
    } else if (k === "new") {
      kind = "add"; rule = "First time: find a weight for the bottom of the range";
      why = `No history yet. Pick a weight you can do ${lo} clean reps with; from then on the coach sets it.`;
    } else if (k === "bodyweight") {
      kind = "reps"; rule = "Bodyweight: one more rep than last time";
      why = "No weight to add, so progress is reps. When reps get high, add a weight or a harder version.";
    } else {
      kind = "hold";
      rule = mode === "hold" ? "Holding while the cut slows" : "Hold: build the reps back first";
      why = z.last || "Same weight as last time.";
    }
    if (mode === "hold" && !["back", "deload"].includes(kind)) {
      kind = "hold"; rule = "Slow the cut: loads hold until lifts stop slipping";
      why = "Main lifts slipped while weight dropped fast, so the coach holds every load and you eat a bit more for a week.";
    }
    const nm = nice(name);
    return { id: "lift:" + name.toLowerCase(), scope: "next", topic: "lift", lift: name, kind, title: up1(nm) + (split ? ` · ${split}` : ""),
      verdict: z.aim || "", why, evidence: ev, rule, considered, recheck: split ? `After your next ${split} session` : "After the next time you do it",
      source, target: nz(z.target), rep_goal: nz(z.rep_goal), effort: nz(z.effort) };
  }

  function decisions(g, st, td, o) {
    const { mode, ez, cut, fin, pc, stp, chg, ranges, light, vol, tip } = o;
    const out = [];
    const wk = {};
    for (const [k, v] of Object.entries(g.workouts)) if (k < td) wk[k] = v;
    const h = T.history({ ...g, workouts: wk });
    const prog = L.program(g);
    const seen = new Set();
    for (const sp of g.splits) {
      let names = (prog.presets[sp.name] || []).slice();
      for (const pair of prog.accessories[sp.name] || []) names = names.concat(pair);
      names = names.concat(L.allTailNames(prog, sp.name));
      names = names.map((n) => L.gripName(g, n, td));
      for (const n of names) {
        if (seen.has(n.toLowerCase())) continue;
        seen.add(n.toLowerCase());
        const hh = has(h, n.toLowerCase()) ? h[n.toLowerCase()] : null;
        const z = T.load_zone(n, hh, mode, ranges, light, h, td);
        out.push(_lift_decision(n, sp.name, z, hh, mode));
      }
    }
    for (const c of (chg || {}).changes || []) {
      if (truthy(c.lift)) continue;
      const tp = c.kind === "add" ? (c.what.includes("inisher") ? "cardio" : c.what.includes("teps") ? "steps" : "schedule") : "checkin";
      out.push({ id: "week:" + c.what.toLowerCase().replace(/[^a-z]+/g, "-").slice(0, 30), scope: c.scope, kind: c.kind, topic: tp, lift: null, title: c.what, verdict: c.short,
        why: c.why, evidence: [], rule: null, considered: null, recheck: c.scope === "week" ? "Next week" : "After your next session", source: null });
    }
    const bw = (pc || {}).latest;
    const tired3 = Object.keys(g.workouts).sort().map((k) => T.early_check(g.workouts[k])).filter((x) => truthy(x)).slice(-3);
    const mon = U.monday_of(td), next_mon = U.add_days(mon, 7);
    const std = (i, topic, title, verdict, why, ev, rule, recheck, source, considered, kind) => out.push({ id: "standing:" + i, scope: "standing", topic, lift: null,
      kind: kind || "hold", title, verdict, why, evidence: ev, rule, considered: considered || null, recheck, source: source || null });
    std("program", "program", prog.name, `${py(nz(g.goal))} sessions a week, 4 exercises each`,
      "Each muscle gets a hard session every week, with 2 fixed lifts per day and 2 rotating accessories. Short weeks are caught up the next week, or eased back in after sickness or pain.",
      [{ label: "This week", value: `${L.weekCount(g, mon)} of ${py(nz(g.goal))}` }, { label: "Streak", value: `${L.streak(g, td)} weeks on goal` }],
      "4-day split; after a short week the 2 longest-waiting days merge into one session", "Your call: you chose it (7 Dec)");
    std("progression", "lift", "How weights go up", "Reps first, then weight",
      "Every lift has a rep range. Same weight until you reach the top, then a step up. You've trained on and off for about 10 years, so weekly jumps aren't realistic; this keeps progress steady without guessing.",
      [], "Double progression; 3+ reps past the range = two steps", "Every session", "Plotkin 2022");
    std("spotter", "lift", "Incline bench without a spotter", "Stop 2-3 reps short, straight sets, safety arms",
      "You train alone. Stopping 2-3 short builds as much muscle as going to failure, and the safety arms catch a missed rep. The machine chest press is your main chest lift because you can push it close to your limit alone.",
      [], "Barbell incline (and bench if you ever do it): 2-3 reps in reserve, no set-style variations", "Standing", "Refalo 2023/2024: failure isn't needed for growth");
    std("no-hinge", "lift", "No deadlifts, hip thrusts or squats", "Legs = leg press + lying leg curl + back extension",
      "You train alone, so the leg press lets you push hard without getting stuck under a bar; it builds the legs as well as squats (Rossi 2018). Lying leg curls and back extensions cover the hamstrings and glutes without deadlifts.",
      [], "Your call (9 Dec, 11 Dec)", "Standing", "Maeo 2021: seated curls grew hamstrings a bit more, but you prefer the lying machine, and the one you train hard wins");
    std("single-leg", "lift", "Single-leg work on a machine", "Single-leg leg press and leg extension take turns",
      "Single-leg work on a machine keeps both legs equally strong. It does not train balance the way free-standing moves do; that is a deliberate trade-off. Weaker leg first, same reps on the other.",
      [], "Single-leg leg press 8-12 reps per leg, stop 1-2 short every set, rest 90 s after both legs", "Standing", "Your call (13 Dec): no Bulgarian split squats or lunges");
    if (stp) {
      std("steps", "steps", "Steps ramp", `${comma(stp.target)} a day this week, building to ${comma(STEPS_GOAL)}`,
        "Walking is the cheapest lever for the cut. The target goes up 1,000 each Monday once you're within 500 of it.",
        [{ label: "7-day average", value: comma(stp.avg) }, { label: "Steps today", value: nz(stp.today) !== null ? comma(stp.today) : "–" }],
        "+1,000 a week when the average is within 500 of the target; cap 8,000", `Monday ${U.short(next_mon)}`,
        "Paluch 2022: benefits keep rising to ~8,000-10,000 a day under 60", null, "add");
    }
    if (st.goal_kg || P().goal_kg) std("pace", "weight", "Cut pace", `${U.PACE_LO}-${U.PACE_HI} kg a week down to ${fmt(st.goal_kg || P().goal_kg)} kg`,
      "Slow enough to keep your strength, fast enough to see progress. Too fast: eat a bit more. Stalled: walk more first, plus one food habit at a time.",
      [{ label: "Rate", value: nz(pc.rate) !== null ? `${fmt(pc.rate)} kg/week` : "not enough weigh-ins yet" }, { label: "7-day average", value: truthy(bw) ? `${fmt(bw)} kg` : "–" }],
      "Corridor 0.25-0.5 kg/week (7-day average); faster than 0.5 while lifts slip = hold loads", "Every weigh-in", "Helms 2014: about 0.5-1% of body weight a week keeps muscle");
    if (fin) {
      std("finisher", "cardio", "Finishers", `Next finisher: ${fin.kcal} kcal at level ${fin.level}` + (fin.bursts ? " with 30 s bursts" : ""),
        fin.counting !== undefined ? "Two a week keep your conditioning up for agility. Level 6 until 75 kcal for your first 2 weeks, then 100 kcal; the short version is level 7 to 50 kcal."
          : "Two a week keep your conditioning up for agility. Sizes rotate 75, 50, 100 so they stay doable; the second one in a week gets intervals.",
        [fin.counting === false ? { label: "Counting starts", value: "Next full week" } : { label: "This week", value: `${fin.done} of ${fin.goal}` }],
        fin.counting !== undefined ? "Level 6 until 75 kcal for 2 weeks after your first session, then 100; short version level 7 to 50 kcal" : "Rotate 75/50/100 kcal; 2nd of the week adds 30 s at 8-9 every 2 min", "After each finisher", null, null, "add");
    }
    if (truthy(vol)) {
      const f = vol.flag;
      std("volume", "lift", "Sets per muscle", f ? `${U.MUSCLE_NAMES[f.muscle]} is low: one extra set next time` : "Every muscle is close to plan",
        "Each logged set counts 1 for the main muscle and half for a helper. When a muscle's 2-week average drops under 6 sets and under 70% of a full week, its first accessory gets a 4th set once that week.",
        U.TRACKED.filter((m) => truthy(vol.plan[m])).map((m) => ({ label: U.MUSCLE_NAMES[m], value: `${fmt(vol.last[m] || 0)} of ${fmt(vol.plan[m] || 0)}` })),
        "Last week vs a full 4-session plan week; at most one muscle flagged a week", `Monday ${U.short(next_mon)}`,
        "Schoenfeld 2017: about 10+ hard sets a muscle a week grows it best", null, f ? "volume" : "hold");
    }
    if (tip) {
      std("food-tip", "weight", "Food tip while the weight is stalled", tip.text,
        "Walking more comes first. Alongside it, one food habit at a time for 2 weeks: no counting, no logging. If the weight still doesn't move, the next tip follows.",
        [{ label: "Tip", value: `${tip.i + 1} of ${food_tips().length}` }, { label: "Tip lasts until", value: U.short(tip.until) }],
        "Only while the 7-day average isn't dropping 0.25 kg a week; one tip per 14 days", U.short(tip.until),
        "Helms 2014: a slow cut keeps strength; small habits beat strict tracking for most people", null, "add");
    }
    const blk = block(g, st, td);
    std("block", "program", `Training block: week ${blk.week} of ${blk.of}`, !blk.due ? `Review on ${U.short(blk.review_on)}` : "12-week review is due",
      "Every 12 weeks the coach looks back at the whole block (sessions, strength, weight, what worked) and sets up the next one.",
      [{ label: "Started", value: U.short(blk.start) }].concat(blk.summary.map((x) => ({ label: "Training block", value: x }))),
      "12-week blocks, reviewed together", U.short(blk.review_on));
    const crs = need("creatine_status")(g, td);
    if (crs && crs.start && dsub(td, crs.start) < CREATINE_QUIET + 14) {
      std("creatine", "weight", `Creatine started ${U.short(crs.start)}`, "I'm ignoring the scale's jump for four weeks",
        "Creatine pulls about a kilo of water into the muscles in the first weeks. For 28 days the coach makes no weight call; after that the trend only uses weigh-ins from day 21 on.",
        [{ label: "Doses taken", value: crs.text.replace("Creatine · ", "") }], "28 quiet days, then fit from day 21", U.short(U.add_days(crs.start, CREATINE_QUIET)));
    }
    std("plateau", "lift", "When a lift sits flat", "Extra set, then a new rep range, then a reset",
      "3 flat sessions in a row: one extra set for 2 sessions. Still flat at 5: 3 sessions in a different rep range. Still flat after that: 10% lighter and build back. Any better session clears it. Not while you're getting lighter and holding your strength: that is progress.",
      [], "3 flat → +1 set × 2; 5 → new range × 3; 8 → reset −10%", "Every session", "Schoenfeld 2017; Plotkin 2022");
    std("easy-week", "checkin", "When an easy week starts", "Only when tired and stuck together",
      "No fixed deloads. An easy week starts when 2 of your last 3 check-ins say Tired AND a lift has stalled or lost reps. Tired alone just makes that day lighter.",
      [{ label: "Last 3 check-ins", value: tired3.length ? tired3.join(", ") : "none yet" }, { label: "Easy week status", value: ez.active ? "Easy week now" : "Not needed" }],
      "2 Tired of last 3 + a stalled lift → 7 easy days", "Every session");
    return out;
  }

  // ---------------------------------------------------------------- forecasts and the coach's message
  const _month_part = (x) => { const p = U.parse(x); return `${p.day <= 10 ? "early" : p.day <= 20 ? "mid" : "late"} ${U.MONTHS[p.month - 1]}`; };

  function forecast(g, st, td, pc, sts, stp) {
    const out = [];
    const goal = st.goal_kg || P().goal_kg;
    const latest = nz(pc.latest), rate = nz(pc.rate), n = pc.n || 0;
    if (!goal) { /* friend edition, no target weight: no weight forecast */ }
    else if (latest === null || rate === null) {
      out.push({ id: "weight", topic: "weight", lift: null, what: `${fmt(goal)} kg`, when: null, range: null, confidence: "none",
        basis: `${n} weigh-ins in the last 3 weeks; ${FIT_MIN} spread over 2 weeks give a first forecast`, if_then: "Weigh in most days, any time (the app adjusts for the time of day)" });
    } else if (latest <= goal) {
      out.push({ id: "weight", topic: "weight", lift: null, what: `${fmt(goal)} kg`, when: "reached", range: null, confidence: "high", basis: `7-day average ${fmt(latest)} kg`, if_then: null });
    } else {
      const gap = latest - goal;
      const conf = n >= 16 ? "high" : n >= 12 ? "medium" : "low";
      if (rate > 0.05 && pc.verdict !== "stalled") {
        const at = add_weeks(td, gap / rate);
        const a = add_weeks(td, gap / (rate + 0.1)), b = add_weeks(td, gap / Math.max(rate - 0.1, 0.05));
        const walk = stp && nz(stp.avg) !== null && stp.avg < STEPS_GOAL;
        const extra = walk ? 0.13 * Math.min(1.0, (STEPS_GOAL - stp.avg) / 3500) : 0;
        const sooner = extra ? pyRound(gap / rate - gap / (rate + extra)) : 0;
        out.push({ id: "weight", topic: "weight", lift: null, what: `${fmt(goal)} kg`, when: `around ${_month_part(at)}`,
          range: `${_month_part(a)} to ${_month_part(b)}` + (rate - 0.1 > 0.05 ? "" : " or later"), confidence: conf,
          basis: `7-day average ${fmt(latest)} kg, down ${fmt(rate)} kg a week over the last 3 weeks (${n} weigh-ins)`,
          if_then: sooner >= 1 ? `Hitting ${comma(STEPS_GOAL)} steps a day brings it about ${sooner} weeks closer` : null });
      } else {
        const lo_d = add_weeks(td, gap / U.PACE_HI), hi_d = add_weeks(td, gap / U.PACE_LO);
        out.push({ id: "weight", topic: "weight", lift: null, what: `${fmt(goal)} kg`, when: null, range: null, confidence: "low",
          basis: `7-day average ${fmt(latest)} kg and not dropping over the last 3 weeks (${n} weigh-ins)`,
          if_then: `At ${U.PACE_LO}-${U.PACE_HI} kg a week you'd get there ${_month_part(lo_d)} to ${_month_part(hi_d)}; steps are the first lever` });
      }
    }
    const six = (m) => `${fmt(pyRound(m / U.e1rm(1, 6) / 2.5) * 2.5)} kg for 6 reps`;
    for (const x of (sts || {}).lifts || []) {
      const e = nz(x.e1rm), ch = nz(x.change);
      if (!truthy(e) || ch === null) continue;
      const nxt = (Math.floor(e / 10) + 1) * 10;
      if (ch <= 0) {
        out.push({ id: "lift:" + x.label.toLowerCase(), topic: "lift", lift: x.label, what: six(nxt), when: null, range: null, confidence: "low",
          basis: "Your sets on it are flat or down over 8 weeks, so no date yet", if_then: "Two sessions at the top of the range restarts the climb" });
        continue;
      }
      const wk = (nxt - e) / (ch / 8);
      const a = add_weeks(td, wk * 0.7), b = add_weeks(td, wk * 1.5);
      out.push({ id: "lift:" + x.label.toLowerCase(), topic: "lift", lift: x.label, what: six(nxt), when: `around ${_month_part(add_weeks(td, wk))}`,
        range: `${_month_part(a)} to ${_month_part(b)}`, confidence: ch >= 2.5 ? "medium" : "low",
        basis: "Your sets on it have climbed over 8 weeks" + (truthy(rate) && rate > 0 ? " while cutting" : ""), if_then: "Progress slows on a cut; holding strength is already a win" });
    }
    if (stp && truthy(stp.target) && stp.target < STEPS_GOAL) {
      const nn = Math.ceil((STEPS_GOAL - stp.target) / STEPS_STEP);
      const at = U.add_days(U.monday_of(td), 7 * nn);
      out.push({ id: "steps", topic: "steps", lift: null, what: `${comma(STEPS_GOAL)} steps a day`, when: `around ${_month_part(at)}`,
        range: `${_month_part(at)} at the earliest; each week you miss the target adds one`, confidence: stp.avg >= stp.target - 500 ? "medium" : "low",
        basis: `Target ${comma(stp.target)} this week, +${comma(STEPS_STEP)} each Monday you're within 500 (7-day average ${comma(stp.avg)})`,
        if_then: "One 20-minute walk a day keeps the ramp on schedule" });
    }
    return out;
  }

  function coach_message(g, td, pc, stp, chg, anal, ask, ez, fin) {
    const mon = U.monday_of(td);
    const n = L.weekCount(g, mon), goal = nz(g.goal);
    const plain = (t) => !!t && !/\d/.test(t);
    const early = U.weekday(td) <= 1 && n < goal;
    let seen;
    if (early) {
      const nl = L.weekCount(g, U.add_days(mon, -7));
      seen = [`Last week you trained ${nl} of ${py(goal)} times` + (nl >= goal ? ", right on track." : ".") + ` New week: ${py(goal)} sessions planned.`];
    } else seen = [`You've trained ${n} of ${py(goal)} times this week` + (n >= goal ? ", right on track." : ".")];
    const bad = anal.filter((x) => x.kind !== "up" && plain(x.what));
    const good = anal.filter((x) => x.kind === "up" && plain(x.what));
    if (good.length) seen.push(`${good[0].what}, which is good.`);
    const rest_days = bad.length > 0 && bad[0].topic === "steps" && bad[0].what.toLowerCase().includes("rest day");
    if (rest_days) seen.push("Rest days are where you fall short, so add a walk on those.");
    else if (bad.length) seen.push(`I'm keeping an eye on one thing: ${low1(bad[0].what)}.`);
    const doing = (chg || {}).headline;
    if (doing && doing !== "Same plan: keep showing up" && plain(doing)) seen.push(`My plan: ${low1(doing)}.`);
    let need_;
    if (ask) need_ = "Answer the quick question about your tired check-ins so I can adjust.";
    else if (!T.weigh_ins(g).some((p) => dsub(td, p[0]) <= 7)) need_ = "Step on the scale this week; I can't steer the cut without it.";
    else if (stp && nz(stp.avg) !== null && stp.avg < (stp.target === undefined ? 0 : stp.target) && !rest_days) need_ = "Walk a bit more each day; it's the easiest win right now.";
    else if (fin && fin.behind && n) need_ = "End one session on the Stairmaster with your finisher.";
    else if (rest_days) need_ = "Otherwise, keep the sessions coming.";
    else need_ = "Keep doing exactly what you're doing.";
    seen.push(need_);
    const title = ez.active ? "Easy week" : n >= goal || (good.length && !bad.length && !early) ? "Strong week" : early ? "New week" : bad.length ? "Let's tighten up" : "This week";
    return { title, body: seen.length > 5 ? seen.slice(0, 4).concat([need_]).join(" ") : seen.join(" "), ask: need_, signed: P().coach_name };
  }

  // ---------------------------------------------------------------- the 12-week block
  function block(g, st, td) {
    const first = U.d(st.block_start || "2026-12-07") || td;
    const iso_min = (a, b) => (a < b ? a : b), iso_max = (a, b) => (a > b ? a : b);
    const per = truthy(g.away) || truthy(g.breaks)
      ? L.awayPeriods(g, td).map(([a, b]) => [a, iso_min(b, td)]).filter(([a, b]) => dsub(b, a) + 1 >= 14) : [];
    const paused = (a, b) => per.reduce((s, [x, y]) => s + Math.max(0, dsub(iso_min(y, U.add_days(b, -1)), iso_max(x, a)) + 1), 0);
    let start = first, k = 0, end;
    for (;;) {
      end = U.add_days(start, 7 * BLOCK_WEEKS);
      for (let i = 0; i < 5; i++) end = U.add_days(start, 7 * BLOCK_WEEKS + paused(start, end));
      if (td >= end && k < 200) { start = end; k++; } else break;
    }
    const review = end;
    const week = Math.max(1, U.floorDiv(dsub(td, start) - paused(start, U.add_days(td, 1)), 7) + 1);
    const out = { start, week: Math.min(week, BLOCK_WEEKS), of: BLOCK_WEEKS, review_on: review, number: k + 1, due: k > 0 && dsub(td, start) < 7, summary: [], recap: null };
    if (!out.due) return out;
    const prev = per.length ? U.add_days(start, -(7 * BLOCK_WEEKS + paused(U.add_days(start, -7 * (BLOCK_WEEKS + 52)), start))) : U.add_days(start, -7 * BLOCK_WEEKS);
    out.prev_start = prev;
    const done = g.done.filter((x) => prev <= x && x < start);
    out.summary.push(`${done.length} sessions in ${BLOCK_WEEKS} weeks (${fmt(done.length / BLOCK_WEEKS)} a week, goal ${py(nz(g.goal))})`);
    const pts = T.weigh_ins(g).filter((p) => prev <= p[0] && p[0] < start);
    if (pts.length >= 2) out.summary.push(`Weight ${fmt(pts[0][1])} → ${fmt(pts[pts.length - 1][1])} kg`);
    const h = T.history(g);
    for (const key of P().stat_lifts) {
      let best = null;
      for (const x of Object.values(h)) {
        if (lift_key(x.name) !== key) continue;
        const w = x.log.filter((y) => y.kg !== null && truthy(y.reps) && prev <= y.date && y.date < start);
        if (w.length >= 2) best = [x.name, `${fmt(w[0].kg)} kg × ${w[0].reps}`, `${fmt(w[w.length - 1].kg)} kg × ${w[w.length - 1].reps}`];
      }
      if (best) out.summary.push(`${up1(nice(best[0]))} ${best[1]} → ${best[2]}`);
    }
    const rec = lib("block_recap");
    out.recap = rec ? rec(g, st, prev, start) : null;
    return out;
  }

  return {
    // full ports that live in coach-targets.js (PART 2), re-exported: ramp, away, easy week, cut, plateau, volume
    ramp_steps: T.ramp_steps, ramp_map: T.ramp_map, ramp_day: T.ramp_day, back_from_break: T.back_from_break, apply_ramp: T.apply_ramp, away_info: T.away_info,
    easy_week: T.easy_week, slow_the_cut: T.slow_the_cut, flat_streak: T.flat_streak, plateau: T.plateau, apply_plateau: T.apply_plateau,
    volume: T.volume, week_sets: T.week_sets, plan_sets: T.plan_sets, muscles_of: U.muscles_of, extra_set: T.extra_set,
    slipping: T.slipping, stalled_lifts: T.stalled_lifts, rep_drops: T.rep_drops, ask_effect: T.ask_effect,
    // new here
    block, lifts_up, bests, best_line, trend, strength, stats, week_note, checkins, checkin_ask, patterns, one_steps, _sentence, hurt_twice,
    plan_changes, decisions, forecast, coach_message, ASK_TEXT, CHANGE_ORDER,
  };
})();

if (typeof module !== "undefined") module.exports = CoachAdapt;
