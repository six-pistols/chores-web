// Coach: the JS port of chores_coach.py. Classic script (browser and node's vm); load order:
//   exercises.js, logic.js, coach-util.js, coach-targets.js, [coach-body.js, coach-adapt.js, coach-pages.js], coach.js
// Coach.build(g, st, td, opts) -> the coach dict (what chores_coach.build returns), Coach.planForPhone(c, td) -> coach_plan.json.
//   g = gym.json state, st = coach.json state (mutated like Python's: easy_from, phase, pace_call, plateau_reset...),
//   td = ISO date, opts = {profile, planned: [ISO days the planner lined up], health, gym: true for the friend's edition}.
//   opts.profile overrides the default values the way tests/coach_profile.py does (goal_kg, height_cm, phase_names, archer_from,
//   keepalive_lifts, stat_lifts, rel_lifts, card_label, lift_area, lift_targets, coach_name); see CoachUtil.DEFAULT_PROFILE.
//
// STATUS: complete. build() returns every key of chores_coach.build and planForPhone() every key of plan_for_phone; the parity test
// (tests/test_coach_parity.py) checks the whole plan on all fixtures. Where the pieces live:
//   coach-targets.js  CoachTargets  targets core, next session, ramp / away / easy week / plateau / volume, pace and phase (the fallback for pick())
//   coach-body.js     CoachBody     weight and body: waist, shape, bodyfat, build row, tape log, food tip, steps / sleep, creatine
//   coach-adapt.js    CoachAdapt    adaptation: strength, stats, block, bests, patterns, plan changes, decisions, forecast, the coach's message
//   coach-pages.js    CoachPages    pages: relative, milestones, athletic, strength card, lifts page, phone board, program choices
// pick() below prefers CoachAdapt, then CoachBody, then CoachPages, then CoachTargets. "ask_effect" is in the build dict but not in the plan.
const Coach = (function () {
  "use strict";
  const U = CoachUtil, T = CoachTargets;
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const get = (o, k) => (o && o[k] !== undefined ? o[k] : null);

  // a function by its Python name: the adaptation, body or pages library when it has it, else CoachTargets
  function pick(name) {
    const libs = [typeof CoachAdapt !== "undefined" ? CoachAdapt : null, typeof CoachBody !== "undefined" ? CoachBody : null,
      typeof CoachPages !== "undefined" ? CoachPages : null];
    for (const o of libs) if (o && typeof o[name] === "function") return o[name];
    return T[name];
  }

  const DEFAULT_PROGRAM = "coach";
  const HABITS = ["Walk about 8,000 steps a day, and one easy 20-30 min cardio session a week (on top of the finishers)",
    "Stand up and move every hour at the desk",
    "Protein at every meal (about 140 g a day: a palm-sized portion at 3 meals plus skyr or a shake)",
    "Sleep 7 hours or more: it keeps the weight you lose fat, not muscle"];

  function build(g, st, td, opts) {
    opts = opts || {};
    T.begin_history_cache(g);                                                // history(g) is worked out once per build
    let c;
    U.MODE.gym = !!opts.gym;                                                 // friend edition (gym/app-gym.js passes gym: true); the owner's builds leave it off
    try { c = U.use_profile(opts.profile, () => _build(g, st, td, opts.planned || [], opts.health || null), U.MODE.gym); } finally { T.end_history_cache(); U.MODE.gym = false; }
    Object.defineProperty(c, "_profile", { value: opts.profile || null, enumerable: false });   // planForPhone runs under the same profile
    Object.defineProperty(c, "_gym", { value: !!opts.gym, enumerable: false });
    return c;
  }

  function _build(g, st, td, planned, health) {
    const P = U.profile.P;
    const goal = st.goal_kg;
    const days = (health && health.days) || {};
    // WP2b: stp / slp (Apple Health steps and sleep) from `days`; none without health data
    let stp = pick("steps")(days, td);
    const slp = pick("sleep")(days, td);
    const aw = pick("away_info")(g, td);
    const rm = pick("ramp_map")(g, td);
    stp = stp ? pick("with_target")(stp, pick("steps_target")(st, stp, td, aw, rm), days, td) : null;
    const cr = g.creatine && typeof g.creatine === "object" && !Array.isArray(g.creatine) ? g.creatine : {};
    const cstart = (cr.on === undefined ? true : cr.on) ? U.d(cr.start || "") : null;
    const cday = cstart ? U.days_between(cstart, td) : null;
    let pc = pick("pace")(g, goal, td, st, cday !== null && cday >= T.CREATINE_QUIET ? U.add_days(cstart, T.CREATINE_FIT) : null);
    if (!(st.goal_kg || P.goal_kg)) pc = pick("no_goal_pace")(pc);            // friend edition, no target weight: a plain trend, no weight calls
    const ph = pick("phase")(g, st, td);
    if (ph.id === "hold") pc = pick("hold_pace")(pc, ph);                    // rev. 4: at the target weight the cut talk stops; lifts lead
    const ret = rm.return;
    if (cday !== null && 0 <= cday && cday < T.CREATINE_QUIET && !["none", "hold"].includes(pc.verdict))      // spec §20
      pc = { ...pc, verdict: "checking", tone: null, projected: null, projected_label: null, title: "Settling in (creatine water weight)", text: T.CREATINE_TEXT, creatine: true };
    if (aw.active || (ret && ret.date && 0 <= U.days_between(ret.date, td) && U.days_between(ret.date, td) < 7))     // spec §18
      pc = { ...pc, verdict: "checking", tone: null, projected: null, projected_label: null, title: "Needs more weigh-ins",
        text: aw.active ? "You're away: weight calls pause." : "Back from a break: the coach checks the trend again after a week." };
    if (pick("walk_first")(stp) && ["stalled", "slow"].includes(pc.verdict)) {   // steps before portions
      pc.text = pc.text.replace("Weight has stalled: walk more first, and try the coach's food tip.", "Weight has stalled.")
        .replace(" Walk a bit more and try the coach's food tip.", "") + ` Walk more first: ${stp.avg.toLocaleString("en-US")} steps a day now, ${stp.target.toLocaleString("en-US")} this week.`;
      pc.walk_first = true;
    }
    const wst = pick("waist")(st, g, td);
    if (aw.active) wst.due = false;                                          // spec §18: no Sunday measuring while away
    if (wst.shrinking && ["stalled", "slow"].includes(pc.verdict)) {         // spec §11: the scale lies, the tape doesn't
      pc.text = CoachBody.WAIST_KEEP_GOING;
      pc.waist_shrinking = true;
    }
    const tip = !aw.active ? pick("food_tip")(st, pc, td, wst) : null;
    const ez = pick("easy_week")(g, st, td, days);
    if (ez.start_now) { st.easy_from = ez.from; st.easy_reasons = ez.reasons; }
    const cut = pick("slow_the_cut")(g, pc, td);
    const fin = pick("finishers")(g, td);
    const eff = pick("ask_effect")(g, td);
    const mode = ez.active || (eff && eff.ease) ? "easy" : cut.active || (eff && eff.hold) ? "hold" : null;
    const light = !!(slp && slp.swap) && mode !== "easy";                    // short on sleep: a heavy day becomes the light day
    const nxt = pick("next_session")(g, td, planned, mode, null, st.rep_ranges, light);
    const on_day = nxt.when ? nxt.when : td;
    const later_week = U.monday_of(on_day) > U.monday_of(td);                // next session is in next week: a fresh week of finishers
    const fn = later_week ? pick("finishers")(g, on_day) : fin;              // that week's count (0) and whether it gets bursts
    if (fn.behind) {                                                         // Coach C 14 Dec: finishers go on the shortest sessions of the week
      let wk;
      try { wk = pick("week_sessions")(g, td, planned, nxt); } catch (e) { wk = null; }   // never break the coach page
      let slots;
      if (wk === null || !nxt.when) slots = { days: [on_day], interval: null };
      else slots = pick("finisher_slots")(wk, fn.done, U.FINISHERS, on_day >= T.INTERVALS_FROM);
      fin.slots = slots.days; fin.interval_day = slots.interval;
      fin.next = fin.slots.includes(on_day);
      if (fin.next) {
        nxt.finisher = fn.text;
        nxt.finisher_note = T.FIN_SHORT_LINE;
        if (slots.interval) nxt.finisher_bursts = on_day === slots.interval;  // from January: intervals only on the shortest chosen slot
        else if (later_week && !fn.bursts) nxt.finisher_bursts = false;
      }
    } else { fin.slots = []; fin.interval_day = null; fin.next = false; }
    nxt.sleep = nxt.items.some((x) => x.swap) ? U.SLEEP_LINE : null;
    const vol = pick("volume")(g, st, td);
    let xtra = mode === null ? pick("extra_set")(g, td, vol, nxt.items) : null;
    let plat = mode === null && !aw.active ? pick("plateau")(g, st, td, pc, ph) : { lifts: {}, note: null };
    const rstep = mode !== "easy" && !aw.active ? (rm.next[nxt.name] || null) : null;
    if (rstep) {                                                             // spec §18: the return ramp for this split day
      const ls = {};
      for (const [k, v] of Object.entries(plat.lifts)) if (v.split !== nxt.name) ls[k] = v;
      plat = { lifts: ls, note: plat.note };
    }
    if (xtra && has(plat.lifts, xtra.toLowerCase())) xtra = null;           // §17: the sets-per-muscle extra set never stacks on the ladder
    for (const x of nxt.items) if (xtra && x.name === xtra) x.sets = 4;
    nxt.items = nxt.items.map((x) => pick("apply_plateau")(x, plat.lifts[x.name.toLowerCase()]));
    const wi = pick("weigh_ins")(g);
    const bw_now = pc.latest || (wi.length ? wi[wi.length - 1][1] : null);
    if (rstep) {
      nxt.items = nxt.items.map((x) => pick("apply_ramp")(x, rstep, bw_now));
      nxt.ramp = { ...rstep, text: rstep.step === 1 ? T.WELCOME_BACK : `Session ${rstep.step} of ${rstep.of} back: still a bit lighter on purpose.`,
        injured: rstep.why === "injured" ? T.INJURED_LINE : null, no_intervals: true };
      nxt.finisher_bursts = false;
    }
    nxt.items = nxt.items.map((x) => pick("machine_snap")(g, x));             // the ladder / ramp moved a target: back on the machine
    try { nxt.estimate = pick("estimate_for")(g, nxt, null, fin); } catch (e) { nxt.estimate = null; }   // a nicety; never break the coach page
    // WP2c: bests, the plan changes (+ the return / plateau change lines), the check-in ask, the decisions
    const bs = pick("bests")(g, td);
    const chg = pick("plan_changes")(g, td, nxt, ez, cut, fin, pc, stp, eff, vol, xtra);
    const ask = pick("checkin_ask")(g, td);
    const dec = pick("decisions")(g, st, td, { mode, ez, cut, fin, pc, stp, eff, chg, ranges: st.rep_ranges, light, vol, tip });
    const pl = pick("pulse")(st, td, days);
    const bf = pick("bodyfat")(st, td);
    const ctx = { cut, easy: ez, finisher: fin, pulse: pl, bodyfat: bf, bests: bs, steps: stp };
    const ups = pick("lifts_up")(g, td);
    const srows = pick("strength")(g, pc.latest, td), sts = pick("stats")(g, srows, td);
    const blk = pick("block")(g, st, td);
    const tg = pick("targets")(g, td, mode, st.rep_ranges, light);
    if (xtra && has(tg, xtra.toLowerCase())) tg[xtra.toLowerCase()].sets = 4;
    for (const [k, info] of Object.entries(plat.lifts)) if (has(tg, k)) tg[k] = pick("apply_plateau")(tg[k], info);
    if (rstep) for (const x of nxt.items) if (has(tg, x.name.toLowerCase())) tg[x.name.toLowerCase()] = pick("apply_ramp")(tg[x.name.toLowerCase()], rstep, bw_now);
    if (rstep) {                                                             // WP2c: the return change line (before the plateau lines)
      const left = rstep.of - rstep.step;
      chg.changes.unshift({ scope: "next", kind: "return", lift: null, what: `Back from ${rstep.gap} days off: ${U.nice(nxt.name)} starts lighter`,
        why: `Session ${rstep.step} of ${rstep.of} of the way back` + (left ? `, ${left} more after this` : ", the last lighter one") + ". Strength holds about 3 weeks and comes back fast (Bosquet 2013, Ogasawara 2013).",
        short: "Lighter on purpose: back from a break" });
    }
    for (const k of Object.keys(tg)) tg[k] = pick("machine_snap")(g, tg[k]);
    if (aw.keepalive) {
      aw.keepalive.items = P.keepalive_lifts.map((n) => ({ name: n, aim: get(tg[n.toLowerCase()], "aim"), target: get(tg[n.toLowerCase()], "target"), sets: 2, effort: "Stop 2 reps short" }));
    }
    for (const [k, info] of U.items(plat.lifts)) {                           // WP2c: the plateau change lines (each goes first)
      const nm0 = U.nice(info.name), nm = nm0.slice(0, 1).toUpperCase() + nm0.slice(1);
      const what = { 1: `${nm} has been flat for ${info.flat} sessions. One extra set for two weeks`, 2: "Still flat. Three sessions in a different rep range to break the pattern",
        3: `${nm} reset 10% lighter, then build back up` }[info.step];
      const why = { 1: "More weekly sets drive more growth, up to a point (Schoenfeld 2017)", 2: "Progress by reps or by load both work; a new range breaks the pattern (Plotkin 2022)",
        3: "Still flat after the extra set and the new range: a lighter start and building back beats grinding" }[info.step];
      chg.changes.unshift({ scope: "next", kind: "plateau", lift: info.name, what, why: why + ".",
        short: { 1: `${nm}: one extra set`, 2: `${nm}: new rep range`, 3: `${nm}: reset lighter` }[info.step] });
    }
    const rl = pick("relative")(g, st, td, blk.start), mst = pick("milestones")(g, st, td);
    const anal = pick("patterns")(g, td, days, sts, pc, st, true);
    // Coach C 18 Dec: a lift done today shows "Next time" from today's sets (= chores_coach.build targets_after)
    const doneToday = new Set((((g.workouts || {})[td] || {}).exercises || []).map((x) => Logic.cleanExercise(x)).filter((e) => e && e.done).map((e) => e.name.toLowerCase()));
    const tga = {};
    if (doneToday.size) for (const [k, v] of Object.entries(pick("targets")(g, U.add_days(td, 1), mode, st.rep_ranges, false, doneToday))) tga[k] = pick("machine_snap")(g, v);
    return {
      goal_kg: goal, start: get(st, "start"), next: nxt, targets: tg, targets_after: tga, volume: vol, coach_name: P.coach_name,
      td, habit_data: stp || slp ? { steps: stp, sleep: slp } : null, short_sleep: light, watch: (g.watch || []).slice(), pace: pc, easy: ez, cut, finisher: fin, plateau: plat, away: aw,
      weights: U.items(T.adjusted_weights(g)).map(([k, v]) => [k, Number(v)]), corridor: pick("corridor")(get(st, "start"), goal),
      waist: wst, food_tip: tip, shape: pick("shape")(st, td, g, (pc || {}).latest, goal), bodyfat: pick("bodyfat")(st, td),
      creatine: pick("creatine_status")(g, td), build: { ...pick("build_row")(st, g, td), arm: pick("arm")(st, g, td) },
      tape_log: pick("tape_log")(st, g),
      // WP2c: the coach's words
      note: (plat.note ? [plat.note] : []).concat(pick("week_note")(g, td, pc, wst, ups, ctx).filter((x) => !(x.startsWith("Steps averaged") && chg.changes.some((c) => c.topic === "steps")))),
      strength: srows, stats: sts, patterns: pick("one_steps")(pick("patterns")(g, td, days, sts, pc, st), chg), analysis: anal, pulse: pl,
      ups, bests: bs, changes: chg, ask, ask_effect: eff, decisions: dec, block: blk,
      forecast: pick("forecast")(g, st, td, pc, sts, stp).filter((x) => !((ph.id === "hold" || pc.creatine) && x.id === "weight")),
      message: pick("coach_message")(g, td, pc, stp, chg, anal, ask, ez, fin),
      back_from_break: pick("back_from_break")(g, td), habits: (g.program || DEFAULT_PROGRAM) !== "og" ? HABITS : [],
      // WP2d: the pages
      phase: ph, relative: rl, milestones: mst, strength_card: pick("strength_card")(g, st, td, rl, mst, blk),
      lifts: pick("lifts_page")(g, st, td, blk.start, mst, tg), athletic: pick("athletic")(g, td, stp), program: pick("program_info")(g),
    };
  }

  const hhmm = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}T${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;

  function planForPhone(c, td) {
    return U.use_profile(c._profile, () => _plan(c, td || c.td), c._gym);
  }

  function _plan(c, td) {
    const n = c.next;
    const items = n.items.map((x) => {
      const o = { name: x.name, kind: get(x, "kind"), target: get(x, "target"), aim: get(x, "aim"), last: get(x, "last"), hint: get(x, "hint"), range: get(x, "range"),
        day: get(x, "day"), effort: get(x, "effort"), cue: get(x, "cue"), rest: get(x, "rest"), warmup: get(x, "warmup"), rep_goal: get(x, "rep_goal"), trend: get(x, "trend") };
      for (const k of T.EXTRA_FIELDS) if (x[k] !== undefined && x[k] !== null) o[k] = x[k];
      o.last_kg = get(x, "last_kg"); o.last_reps = get(x, "reps");
      if (x.swap) o.swap = true;
      return o;
    });
    const fin = c.finisher;
    const finisher = n.finisher && fin ? {
      kcal: get(fin, "kcal"), level: get(fin, "level"),
      base_kcal: get(fin, "base_kcal"), shift: get(fin, "shift"), shift_line: get(fin, "shift_line"),
      bursts: n.ramp ? false : typeof n.finisher_bursts === "boolean" ? n.finisher_bursts : get(fin, "bursts"),
    } : null;
    const plan = {
      version: 1, generated: hhmm(new Date()), for: n.when || td, split: n.name, groups: n.groups || [],
      estimate: n.estimate ? { minutes: n.estimate.minutes, text: n.estimate.text, over_text: n.estimate.over_text } : null,
      items, finisher: get(n, "finisher"), finisher_note: n.finisher ? get(n, "finisher_note") : null,
      cardio: { warmup_kcal: U.WARMUP_KCAL, finisher },
      away: get(c, "away"), ramp: get(n, "ramp"),
      creatine: get(c, "creatine"),
      primer: n.primer || null, program: get(n, "program"),
      easy: c.easy.active ? { title: "Easy week", text: "Same lifts and weights, half the sets. " + (c.easy.reasons.length ? `Why: ${c.easy.reasons[0]}.` : "") }
        : n.ease_back ? { title: "First session back", text: `You were ${n.ease_back} last week: same weights, half the sets, stop 3 reps short.` } : null,
      cut: c.cut.active ? "Slow the cut: eat a bit more this week; loads hold." : null,
      sleep: c.short_sleep ? U.SLEEP_LINE : null, watch: c.watch || [],
      note: c.note.slice(0, 2),                                           // WP2c
      stats: get(c, "stats"),
      targets: c.targets || {},
      targets_after: c.targets_after || {},
      ask: get(c, "ask"),                                                 // WP2c
      message: c.message ? { title: c.message.title, short: c.message.ask || c.message.body.split(". ").pop(), signed: c.coach_name } : null,
      patterns: (c.patterns || []).slice(0, 1),
      forecast: (c.forecast || []).filter((f) => f.topic === "weight" && f.confidence !== "none").slice(0, 1),
      changes: c.changes ? { headline: c.changes.headline, items: c.changes.changes.slice(0, 4).map((x) => ({ kind: x.kind, short: x.short, lift: get(x, "lift") })) } : null,
      food_tip: (c.food_tip || {}).text !== undefined ? c.food_tip.text : null,
      waist: c.waist ? Object.fromEntries(["latest", "date", "trend", "trend_weeks", "shrinking", "text", "cue", "big", "monthly", "fields"].map((k) => [k, get(c.waist, k)])) : null,
      steps: c.habit_data && c.habit_data.steps ? Object.fromEntries(["avg", "target", "goal", "today"].map((k) => [k, get(c.habit_data.steps, k)])) : null,
      coach_name: c.coach_name,
      pace: c.pace ? Object.fromEntries(["verdict", "rate", "latest", "goal", "projected_label", "title"].map((k) => [k, get(c.pace, k)])) : null,
      board: pick("board_for_phone")(c), lifts: c.lifts || [],
    };
    return plan;
  }

  return { build, planForPhone, pick, HABITS };
})();

if (typeof module !== "undefined") module.exports = Coach;
