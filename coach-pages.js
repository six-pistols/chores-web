// CoachPages: the pages of the JS coach, a port of chores_coach.py: relative (strength per kg), milestones, athletic, block_recap,
// strength_days / strength_card, lifts_page, board_for_phone, program_info. Classic script (browser and node's vm). Load order:
// exercises.js, logic.js, coach-util.js, coach-targets.js, coach-body.js, coach-adapt.js, coach-pages.js, coach.js.
// Python names in snake_case on purpose. Dates are ISO strings; Python's None is null.
// CoachAdapt.block() calls lib("block_recap") and patterns calls lib("relative"): both resolve to this global (see `lib` there).
const CoachPages = (function () {
  "use strict";
  const U = CoachUtil, T = CoachTargets, L = Logic;
  const { pyRound, fmt, truthy, nz, lift_key, nice } = U;
  const P = () => U.profile.P;
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const isDict = (x) => !!x && typeof x === "object" && !Array.isArray(x);
  const dsub = (a, b) => U.days_between(b, a);                              // (a - b).days
  const get = (o, k) => (o && o[k] !== undefined ? o[k] : null);
  const cap1 = (s) => s.slice(0, 1).toUpperCase() + s.slice(1);

  const REL_MIN = 3, BLOCK_WEEKS = 12, MILESTONE_REPS = 6, BUILD_RATIO = 1.6, DAY_UP = 2.0, DAY_MIN = 3;
  const MILESTONE_STEP = { ohp: 2.5 };
  const SCALE_TARGETS = [1.0, 1.1, 1.25];
  const ONE_ARM = " (one arm)";
  const AWAY_NOTE = "You're away. Nothing to do. Your strength holds for about three weeks.";

  const _half = (x) => pyRound(x * 2) / 2;
  const ramp_skip = (g, td) => new Set(Object.keys(T.ramp_map(g, td).days));
  const block_fn = () => (typeof CoachAdapt !== "undefined" ? CoachAdapt.block : T.block);
  const _is_pullup = (n) => /pull-?up|chin-?up/.test(n) && !n.includes("pulldown");
  const _is_dip = (n) => n === "assisted dip" || n === "dip" || n.startsWith("assisted dip") || n.startsWith("dip ");

  // ---------------------------------------------------------------- strength per kg
  function lift_sessions(h, key, pts, skip) {
    skip = skip || new Set();
    const by = {};
    for (const x of Object.values(h)) {
      const n = x.name.toLowerCase();
      const ok = key === "pullup" ? _is_pullup(n) : key === "dip" ? _is_dip(n) : lift_key(x.name) === key;
      if (!ok) continue;
      for (const y of x.log) {
        if (skip.has(y.date)) continue;
        const bw = T.bw_on(pts, U.d(y.date));
        if (!bw) continue;
        const sc = has(y, "s") ? y.s : (key === "pullup" || key === "dip") ? (y.kg || 0.0) : null;
        const load = key === "pullup" || key === "dip" ? bw + sc : y.kg;
        if (load === null || load === undefined || load <= 0) continue;
        const row = [y.date, pyRound(U.e1rm(load, nz(y.reps)), 1), pyRound(bw, 2), sc];
        if (!has(by, y.date) || row[1] > by[y.date][1]) by[y.date] = row;
      }
    }
    return Object.keys(by).sort().map((k) => by[k]);
  }

  function relative(g, st, td, start, end) {
    start = start || block_fn()(g, st, td).start;
    end = end || U.add_days(td, 1);
    const h = T.history(g), pts = T.weigh_ins(g);
    const lifts = [], changes = [];
    const skip = ramp_skip(g, td);
    for (const [key, label] of P().rel_lifts) {
      const rows = lift_sessions(h, key, pts, skip);
      const allr = rows.filter((r) => r[0] < end);
      const inb = allr.filter((r) => r[0] >= start);
      const last = allr.length ? allr[allr.length - 1] : null;
      const item = { key, label, sessions: inb.length, e1rm: last ? last[1] : null, x_bw: last ? pyRound(last[1] / last[2], 2) : null, change_pct: null, points: [],
        building: inb.length < REL_MIN };
      if (inb.length) {
        const base = inb[0][1] / inb[0][2];
        item.points = inb.map((r) => [r[0], pyRound(r[1] / r[2] / base * 100, 1)]);
        if (inb.length >= REL_MIN) {
          item.change_pct = pyRound((inb[inb.length - 1][1] / inb[inb.length - 1][2] / base - 1) * 100, 1);
          changes.push(item.change_pct);
        }
      }
      lifts.push(item);
    }
    const avg = changes.length >= 2 ? pyRound(U.sum(changes) / changes.length, 1) : null;
    let verdict = avg === null ? null : avg >= 1 ? "rising" : avg <= -1 ? "slipping" : "holding";
    if (verdict === "slipping" && truthy(T.back_from_break(g, td))) verdict = "back";    // spec §18
    return { lifts, avg_pct: avg, verdict, since: start, enough: avg !== null,
      text: avg === null ? "Needs 3 sessions" : `${avg >= 0 ? "+" : ""}${fmt(avg)}% stronger per kg` };
  }

  // ---------------------------------------------------------------- milestones
  const _next_scale = (s) => (s < 0 ? 0.0 : (Math.floor(s / 5) + 1) * 5.0);
  function _scale_what(key, t) {
    const move = key === "pullup" ? "pull-up" : "dip";
    return t === 0 ? `Bodyweight ${move}` : `${cap1(move)} +${fmt(t)} kg`;
  }

  function _heavy_sessions(g, key, skip) {
    skip = skip || new Set();
    const by = {};
    for (const iso of Object.keys(g.workouts).sort()) {
      if (skip.has(iso)) continue;
      for (const raw of (g.workouts[iso] || {}).exercises || []) {
        const e = L.cleanExercise(raw);
        if (!e || !e.done || lift_key(e.name) !== key) continue;
        let sets = (e.sets || []).filter((x) => nz(x.kg) !== null).map((x) => [x.kg, nz(x.reps)]);
        if (!sets.length && nz(e.kg) !== null) sets = [[e.kg, nz(e.reps)]];
        if (!sets.length) continue;
        const oks = sets.filter(([, r]) => (r || 0) >= MILESTONE_REPS).map((s) => s[0]);
        const ok = oks.length ? Math.max(...oks) : null;
        const top = U.maxBy(sets, (x) => [x[0], x[1] || 0]);
        const cur = has(by, iso) ? by[iso] : null;
        if (cur === null) by[iso] = [iso, ok, top[0], top[1]];
        else {
          const vs = [cur[1], ok].filter((v) => v !== null);
          const o = vs.length ? Math.max(...vs) : null;
          const t = U.maxBy([[cur[2], cur[3] || 0], [top[0], top[1] || 0]], (x) => x);
          by[iso] = [iso, o, t[0], t[1]];
        }
      }
    }
    return Object.keys(by).sort().map((k) => by[k]);
  }

  function milestones(g, st, td) {
    let ms = isDict(st.milestones) ? st.milestones : {};
    if (ms.basis !== "heavy") {                                               // the old est.-max milestones don't carry over
      const nx = {};
      for (const [k, v] of Object.entries(ms.next || {})) if (k === "pullup" || k === "dip") nx[k] = v;
      ms = { basis: "heavy", next: nx, set: {}, reached: (ms.reached || []).filter((r) => r.key === "pullup" || r.key === "dip") };
    }
    const nxt = Object.assign({}, ms.next || {}), since = Object.assign({}, ms.set || {});
    const reached = (ms.reached || []).slice();
    const h = T.history(g), pts = T.weigh_ins(g);
    const skip = ramp_skip(g, td);
    const out = [];
    for (const [key, label] of P().rel_lifts.concat([["dip", "Dip"]])) {
      const scale = key === "pullup" || key === "dip";
      const step = has(MILESTONE_STEP, key) ? MILESTONE_STEP[key] : 5.0;
      const rows = scale ? lift_sessions(h, key, pts, skip).filter((r) => r[0] <= td) : _heavy_sessions(g, key, skip).filter((r) => r[0] <= td);
      if (!rows.length) { delete nxt[key]; delete since[key]; continue; }
      const last = rows[rows.length - 1];
      let cur, fresh;
      if (scale) { cur = last[3]; fresh = _next_scale; }
      else {
        cur = last[1];                                                      // heaviest kg for 6+ reps this session (null: no set reached 6)
        const oks = rows.filter((r) => r[1] !== null).map((r) => r[1]);
        const best_ok = oks.length ? Math.max(...oks) : null;
        const base = best_ok !== null ? best_ok : last[2];
        fresh = best_ok !== null ? () => Math.max(Math.ceil(base * 1.1 / step) * step, Math.ceil((base + 0.01) / step) * step) : () => Math.ceil(base / step) * step;
      }
      let t = nz(nxt[key]), set_on = nz(since[key]);
      if (t === null) { t = fresh(cur); set_on = last[0]; }
      else if (cur !== null && cur >= t && (set_on === null || last[0] > set_on)) {
        const what = scale ? _scale_what(key, t) : `${label}: ${fmt(t)} kg for ${MILESTONE_REPS} reps`;
        reached.push({ key, label, what, date: last[0] });
        t = fresh(cur); set_on = last[0];
      }
      nxt[key] = t; since[key] = set_on;
      let rr = null;
      for (let i = reached.length - 1; i >= 0; i--) if (reached[i].key === key && dsub(td, reached[i].date) < 14) { rr = reached[i]; break; }
      out.push({ key, label, current: cur !== null ? cur : (!scale ? last[2] : 0.0), target: t,
        what: scale ? _scale_what(key, t) : `${fmt(t)} kg for ${MILESTONE_REPS} reps`,
        top_text: scale ? null : `${fmt(last[2])} kg` + (truthy(last[3]) ? ` × ${last[3]}` : ""),
        reached_recent: rr });
    }
    st.milestones = { basis: "heavy", next: nxt, set: since, reached: reached.slice(-40) };
    return { next: out, reached: reached.slice(-40).reverse() };
  }

  // ---------------------------------------------------------------- athletic
  function athletic(g, td, stp) {
    const h = T.history(g), pts = T.weigh_ins(g);
    const out = {};
    const skip = ramp_skip(g, td);
    for (const key of ["pullup", "dip"]) {
      const rows = lift_sessions(h, key, pts, skip);
      if (!rows.length) { out[key] = null; continue; }
      const sc = rows[rows.length - 1][3];
      out[key] = { scale: sc, left: sc < 0 ? pyRound(-sc, 1) : 0, added: sc > 0 ? pyRound(sc, 1) : 0,
        text: sc < 0 ? `${fmt(-sc)} kg help left` : sc === 0 ? "Bodyweight ✓" : `+${fmt(sc)} kg`, date: rows[rows.length - 1][0] };
    }
    const sl = [];
    for (const x of Object.values(h)) {
      if (!x.name.toLowerCase().startsWith("single-leg leg press")) continue;
      for (const y of x.log) {
        if (!truthy(y.kg) || !U.d(y.date) || y.date > td) continue;
        const bw = T.bw_on(pts, y.date);
        if (bw) sl.push([y.date, y.kg / bw]);
      }
    }
    const best = (a, b) => { const v = sl.filter(([d]) => { const n = dsub(td, d); return a <= n && n < b; }).map((p) => p[1]); return v.length ? Math.max(...v) : null; };
    const n_sl = new Set(sl.map((p) => p[0])).size;
    let now = best(0, 28);
    const before = best(28, 56);
    if (now === null && sl.length) now = U.maxBy(sl, (x) => x)[1];            // nothing in the last 4 weeks: the latest session
    out.single_leg = !sl.length ? null : { x_bw: n_sl >= DAY_MIN ? pyRound(now, 2) : null, sessions: n_sl,
      change: n_sl >= DAY_MIN && before !== null ? pyRound(now - before, 2) : null };
    let fdone = 0;
    for (const [iso, w] of Object.entries(g.workouts)) {
      const n = U.d(iso) ? dsub(td, iso) : -1;
      if (0 <= n && n < 28 && L.cleanCardio((w || {}).cardio).some((c) => c.when === "end")) fdone++;
    }
    out.engine = truthy(g.done) ? { finishers: fdone, planned: U.FINISHERS * 4, steps: stp ? { avg: get(stp, "avg"), target: get(stp, "target") } : null } : null;
    return out;
  }

  function block_recap(g, st, prev, start) {
    const rel = relative(g, st, start, prev, start);
    const B = CoachBody;
    const wa = U.items(B.waist_points(st, g)).filter(([k]) => U.d(k)).sort((p, q) => U.cmp(p, q)).filter(([d]) => prev <= d && d < start);
    const done = g.done.filter((x) => prev <= x && x < start).length;
    const lines = [];
    if (rel.avg_pct !== null) lines.push(`Strength per kg ${rel.avg_pct >= 0 ? "+" : ""}${fmt(rel.avg_pct)}%`);
    if (wa.length >= 2) {
      const cm = wa[wa.length - 1][1] - wa[0][1];
      lines.push(`Waist ${cm < 0 ? "−" : "+"}${fmt(Math.abs(pyRound(cm, 1)))} cm`);
    }
    lines.push(`${done} of ${Math.trunc(Number(g.goal) || 4) * BLOCK_WEEKS} sessions`);
    const q = rel.lifts.filter((x) => x.change_pct !== null);
    const lag = q.length >= 2 ? U.minBy(q, (x) => x.change_pct) : null;
    const focus = lag ? nz(P().lift_area[lag.key]) : null;
    return { lines, text: "Last block: " + lines.join(", "), focus, focus_text: focus ? `This block's focus: ${focus}` : null };
  }

  // ---------------------------------------------------------------- per-lift sessions, strength per split day
  function _avg7_at(g, day) {
    const pts = T.clean_weigh_ins(T.weigh_ins(g).filter((p) => p[0] <= day));
    const win = pts.filter(([d]) => { const n = dsub(day, d); return 0 <= n && n < 7; }).map((p) => p[1]);
    return win.length ? U.sum(win) / win.length : null;
  }
  function _skip_day(g, st, x) {
    const frm = U.d((st || {}).easy_from || "");
    const w = g.workouts[x] || {};
    return w.check === "unwell" || !!(frm && frm <= x && x < U.add_days(frm, 7)) || !!L.easeBack(g, x) || !!T.ramp_day(g, x) || !!w.keepalive;
  }
  function _fixed_sessions(g, st, h, pts, name, start, td) {
    const n0 = name.toLowerCase();
    const by = {};
    for (const [k, x] of Object.entries(h)) {
      if (!(k === n0 || (k.startsWith(n0 + " (") && !k.includes("one arm") && !k.includes("one leg")))) continue;
      for (const y of x.log) {
        const d = U.d(y.date);
        if (!d || d < start || d > td || _skip_day(g, st, d)) continue;
        let load, extra;
        if (has(y, "s")) { const bw = T.bw_on(pts, d); load = bw ? bw + y.s : null; extra = y.s; }
        else { load = y.kg; extra = null; }
        if (!truthy(load) || load <= 0) continue;
        const row = [y.date, U.e1rm(load, nz(y.reps)), extra];
        if (!has(by, y.date) || row[1] > by[y.date][1]) by[y.date] = row;
      }
    }
    return Object.keys(by).sort().map((k) => by[k]);
  }
  function _top_set(g, name, iso) {
    const base = name.toLowerCase();
    let best = null;
    for (const raw of (g.workouts[iso] || {}).exercises || []) {
      const e = L.cleanExercise(raw);
      if (!e || !e.done) continue;
      const n = e.name.toLowerCase();
      if (n !== base && !(n.startsWith(base + " (") && !n.endsWith(ONE_ARM))) continue;
      let sets = (e.sets || []).filter((x) => nz(x.kg) !== null).map((x) => [x.kg, x.reps || 0]);
      if (!sets.length) sets = nz(e.kg) !== null ? [[e.kg, e.reps || 0]] : [];
      for (const x of sets) if (best === null || U.cmp(x, best) > 0) best = x;
    }
    return best ? [best[0], best[1] || null] : null;
  }

  function strength_days(g, st, td, start) {
    const presets = isDict(g.presets) ? g.presets : L.PRESETS;
    const prog = L.program(g);
    const h = T.history(g), pts = T.weigh_ins(g);
    const out = [];
    for (const sp of g.splits || []) {
      const names = ((has(prog.presets, sp.name) ? prog.presets : presets)[sp.name] || []).slice();
      const lifts = [], idx = {};
      let main = null;
      names.forEach((n, i) => {
        const rows = _fixed_sessions(g, st, h, pts, n, start, td);
        const last = rows.length ? rows[rows.length - 1] : null;
        const assisted = !!last && last[2] !== null;
        let ch = null, kg = null, top = null;
        if (rows.length) {
          if (rows.length >= 2) {
            ch = assisted && rows[0][2] !== null && last[2] <= 0 && rows[0][2] <= 0 ? _half(-last[2]) - _half(-rows[0][2]) : _half(last[1] - rows[0][1]);
          }
          kg = assisted && last[2] < 0 ? _half(-last[2]) : _half(last[1]);
        }
        if (rows.length && !assisted) {                                       // Coach C 14 Dec: show the heaviest set lifted, not the est. max
          top = _top_set(g, n, last[0]);
          const first = _top_set(g, n, rows[0][0]);
          if (top) { kg = top[0]; ch = first && rows.length >= 2 ? _half(top[0] - first[0]) : null; }
        }
        if (i === 0) {
          main = { lift: n, kg, change_kg: ch, assisted: assisted && last[2] < 0,
            text: kg !== null ? (assisted && last[2] < 0 ? `${fmt(kg)} kg help` : `${fmt(kg)} kg` + (top && top[1] ? ` × ${top[1]}` : "")) : null };
        }
        if (rows.length < DAY_MIN) return;
        const base = (rows[0][1] + rows[1][1]) / 2;
        const pct = pyRound(((rows[rows.length - 1][1] + rows[rows.length - 2][1]) / 2 / base - 1) * 100, 1);
        lifts.push({ name: n, kg, change_kg: ch, pct });
        for (const r of rows) (idx[r[0]] || (idx[r[0]] = [])).push(r[1] / base * 100);
      });
      const pct = lifts.length ? pyRound(U.sum(lifts.map((x) => x.pct)) / lifts.length, 1) : null;
      let verdict = pct === null ? "Building" : pct >= DAY_UP ? "Improving" : pct < -DAY_UP ? "Slipping" : "Holding";
      if (verdict === "Slipping" && truthy(T.back_from_break(g, td))) verdict = "Back from a break";
      out.push({ name: sp.name, verdict, pct, points: lifts.length ? Object.keys(idx).sort().map((d) => [d, pyRound(U.sum(idx[d]) / idx[d].length, 1)]) : [],
        main, lifts });
    }
    return out;
  }

  // ---------------------------------------------------------------- the lifts page
  function _target_of(name) {
    const n = name.toLowerCase();
    if (n.includes("one arm") || n.includes("one leg")) return null;
    if (L.isScale(name)) return ["scale"].concat(SCALE_TARGETS);
    if (U.is_isolation(name) || U.is_reps_first(name) || /straight-arm|leg curl|leg extension|back extension|hanging|single-leg/.test(n)) return null;
    for (const [r, a, b, prov] of P().lift_targets) if (new RegExp(r).test(n)) return ["load", a, b, prov];
    return null;
  }
  function _stage_x(t, stage) {
    if (t[0] === "scale") return t[Math.min(stage, 3)] * Math.pow(1.1, Math.max(0, stage - 3));
    return stage === 1 ? t[1] : t[2] * Math.pow(1.1, Math.max(0, stage - 2));
  }
  function _target_kg(t, stage, goal, bw_now) {
    const x = _stage_x(t, stage);
    if (t[0] === "scale") return pyRound(x * (truthy(bw_now) ? bw_now : goal), 1);
    return pyRound(x * goal / 2.5) * 2.5;
  }
  function _two_trend(rows) {
    if (rows.length < DAY_MIN) return [null, "Building"];
    const base = (rows[0][1] + rows[1][1]) / 2;
    const pct = pyRound(((rows[rows.length - 1][1] + rows[rows.length - 2][1]) / 2 / base - 1) * 100, 1);
    return [pct, pct >= DAY_UP ? "Improving" : pct < -DAY_UP ? "Slipping" : "Holding"];
  }

  function lifts_page(g, st, td, start, ms, tg) {
    const prog = L.program(g);
    const names = [], group = {};
    const add = (n, grp) => { if (!has(group, n.toLowerCase())) { names.push(n); group[n.toLowerCase()] = grp; } };
    for (const sp of g.splits || []) {
      const own = !has(prog.presets, sp.name);                                // the program's split: its current lists, never a stored copy
      for (const n of ((own ? (g.presets || {}) : prog.presets)[sp.name]) || []) add(n, sp.name);
      const acc = ((own ? (g.accessories || {}) : (prog.accessories || {}))[sp.name]) || [];
      for (const ab of acc) for (const n of ab) add(n, sp.name);
      for (const x of ((prog.tail || {})[sp.name]) || []) for (const n of Array.isArray(x) ? x : [x]) add(n, sp.name);
    }
    const h = T.history(g), pts = T.weigh_ins(g);
    let goal = Number(truthy(st.goal_kg) ? st.goal_kg : P().goal_kg) || null, own_bw = false;
    const a7 = _avg7_at(g, td);
    if (goal === null) {                                                     // friend edition, no target weight: goals from the latest 7-day average weight
      const seen = pts.filter((p) => p[0] <= td), w = seen.length ? _avg7_at(g, seen[seen.length - 1][0]) || seen[seen.length - 1][1] : null;
      if (w) { goal = pyRound(w / 2.5) * 2.5; own_bw = true; }               // no weigh-ins either: no lift goals
    }
    const bw_now = truthy(a7) ? a7 : (pts.length ? pts[pts.length - 1][1] : goal);
    const stages = isDict(st.lift_stage) ? st.lift_stage : {};
    const mnext = {};
    for (const m of (ms || {}).next || []) mnext[m.label.toLowerCase()] = m;
    const out = [];
    for (const n of names) {
      const t = goal === null ? null : _target_of(n);
      const scale = L.isScale(n);
      const allr = _fixed_sessions(g, st, h, pts, n, "2000-01-01", td).map((r) => {
        const bw = scale && r[2] !== null ? T.bw_on(pts, U.d(r[0])) : null;
        return [r[0], truthy(bw) ? bw + r[2] : r[1], r[2]];                   // scale lifts: effective load, higher = better
      });
      const inb = allr.filter((r) => r[0] >= start);
      const [pct, v0] = _two_trend(inb);
      let verdict = v0;
      if (verdict === "Slipping" && truthy(T.back_from_break(g, td))) verdict = "Back from a break";
      const x = ((h[n.toLowerCase()]) || { log: [] }).log;
      const e = allr.length ? pyRound(allr[allr.length - 1][1], 1) : null;
      const item = { name: n, group: group[n.toLowerCase()], e1rm: e, sessions: inb.length, verdict, trend_pct: pct,
        target_x: null, target_kg: null, stage: null, provisional: false, pct_of_target: null,
        kg_to_go: null, change_kg: inb.length >= 2 ? _half(inb[inb.length - 1][1] - inb[0][1]) : null,
        best: null, history: allr.map((r) => [r[0], pyRound(r[1], 1)]), recent: [],
        next_milestone: null, range: U.rep_range(n).slice(), rest: U.rest(n) };
      if (allr.length) {
        const b = U.maxBy(allr, (r) => r[1]);
        const y = x.find((z) => z.date === b[0]) || null;
        item.best = { kg: y ? y.kg : null, reps: y ? get(y, "reps") : null, date: b[0] };
      }
      for (const iso of Object.keys(g.workouts).filter((k) => k <= td).sort().reverse()) {
        ((g.workouts[iso] || {}).exercises || []).forEach((raw, ix) => {
          const ex = L.cleanExercise(raw);
          if (ex && ex.done && ex.name.toLowerCase() === n.toLowerCase()) {
            item.recent.push({ date: iso, sets: truthy(ex.sets) ? ex.sets : [{ kg: nz(ex.kg), reps: nz(ex.reps) }], late: !!T.order_flags(ex, ix).late });
          }
        });
        if (item.recent.length >= 5) break;
      }
      const tz = ((tg || {})[n.toLowerCase()]) || {};
      const [lo, hi] = truthy(tz.range) ? tz.range : U.rep_range(n);
      const day = lift_key(n) ? get(tz, "day") : null;
      item.plan_line = (day === "heavy" || day === "light" ? `${cap1(day)} day: ` : "") + `${lo}-${hi} reps · ${U.rest(n, day).toLowerCase()}`;
      item.rule = U.no_spotter(n) ? "Stop 2-3 short, safety arms on" : U.is_fail_safe(n) ? "Last set to failure" : lift_key(n) || L.isScale(n) ? "Stop 1-2 reps short" : null;
      item.block_start = start;
      const last_s = allr.length ? allr[allr.length - 1][2] : null;
      if (item.best) {
        const bb = item.best;
        const bs0 = allr.find((r) => r[0] === bb.date);
        const bs = bs0 ? bs0[2] : null;
        const load = scale && bs !== null ? (bs < 0 ? `${fmt(-bs)} kg help` : bs === 0 ? "Bodyweight" : `+${fmt(bs)} kg`)
          : bb.kg !== null && bb.kg !== undefined ? `${fmt(bb.kg)} kg` : "Bodyweight";
        item.best_text = truthy(bb.reps) ? `${load} × ${bb.reps} on ${U.short(bb.date)}` : `${load} on ${U.short(bb.date)}`;
      } else item.best_text = null;
      const ch = item.change_kg;
      let since;
      if (inb.length >= 2 && scale && inb[0][2] !== null && last_s !== null && inb[0][2] < 0 && last_s <= 0) {
        const d = _half(-last_s) - _half(-inb[0][2]);
        since = d === 0 ? null : `${d < 0 ? "↓" : "↑"} ${fmt(Math.abs(d))} kg help`;
      } else since = ch === null || ch === 0 ? null : `${ch > 0 ? "↑" : "↓"} ${fmt(Math.abs(ch))} kg`;
      item.since_text = since ? `Since ${U.short(start)}: ${since}` : (ch === 0 ? `Since ${U.short(start)}: level` : null);
      item.pct = null; item.bar_sub = null; item.milestone_text = null;
      item.bar_text = inb.length < DAY_MIN ? (inb.length ? `Trend shows after 3 sessions (${inb.length} logged)` : "Needs 3 sessions")
        : (since ? since + ` since ${U.short(start)}` : `No change since ${U.short(start)}`);
      if (t) {
        const k = n.toLowerCase();
        let stage = Math.trunc(truthy(stages[k]) ? stages[k] : 1);
        if (t[0] === "load" && t[3] && !has(stages, k) && allr.length >= DAY_MIN && truthy(e) && e >= 0.9 * _target_kg(t, 1, goal)) stage = 2;   // provisional
        if (truthy(e)) {
          while ((t[0] === "scale" ? _target_kg(t, stage, goal, bw_now) : _target_kg(t, stage, goal)) <= e && stage < 20) {
            stage++;                                                         // reaching a stage moves to the next
            if (has(stages, k)) (st.lift_stage_on || (st.lift_stage_on = {}))[k] = td;
          }
        }
        if (truthy(e) || has(stages, k)) stages[k] = stage;
        const tx = _stage_x(t, stage);
        const tk = t[0] === "scale" ? _target_kg(t, stage, goal, bw_now) : _target_kg(t, stage, goal);
        Object.assign(item, { target_x: pyRound(tx, 2), target_kg: tk, stage, provisional: !!(t[0] === "load" && t[3]),
          target_kg_next: t[0] === "scale" ? _target_kg(t, stage + 1, goal, bw_now) : _target_kg(t, stage + 1, goal) });
        if (truthy(e) && allr.length >= DAY_MIN) {
          item.pct_of_target = pyRound(Math.min(1.0, e / tk), 2);
          item.kg_to_go = _half(Math.max(0.0, tk - e));
        }
        item.next_milestone = t[0] === "load" ? `${fmt(tk)} kg` : (tk <= bw_now + 0.01 ? "Bodyweight" : `+${fmt(_half(tk - bw_now))} kg`);
        const on = U.d(((st.lift_stage_on || {})[k]) || "");
        const what = item.next_milestone === "Bodyweight" ? "bodyweight" : item.next_milestone;
        item.milestone_text = `Next target: ${what}`;
        item.bar_sub = t[0] === "load"
          ? own_bw ? (Math.abs(tx - 1) < 0.01 ? `Goal: ${n.toLowerCase().includes("press") ? "press" : "lift"} your body weight (${fmt(goal)} kg)`
            : `Goal: ${fmt(tk)} kg, set from your body weight (${fmt(goal)} kg)`)
          : (Math.abs(tx - 1) < 0.01 ? `Goal: ${n.toLowerCase().includes("press") ? "press" : "lift"} your target body weight (${fmt(goal)} kg)`
            : `Goal: ${fmt(tk)} kg, set from your ${fmt(goal)} kg target weight`)
          : (what === "bodyweight" ? "target: bodyweight" : `target: bodyweight ${what}`);
        if (item.pct_of_target !== null) {
          item.pct = item.pct_of_target;
          if (on && dsub(td, on) < 14) item.bar_text = `Target reached ✓ · next ${what}`;
          else if (t[0] === "scale" && last_s !== null && last_s < 0 && what === "bodyweight") item.bar_text = `${fmt(_half(-last_s))} kg help left · target bodyweight`;
          else item.bar_text = `${pyRound(item.pct * 100)}% of target · ${fmt(item.kg_to_go)} kg to go`;
        }
      }
      const m = mnext[n.toLowerCase()];
      if (m && !t) item.next_milestone = get(m, "what");
      out.push(item);
    }
    st.lift_stage = stages;
    return out;
  }

  // ---------------------------------------------------------------- the strength card
  function strength_card(g, st, td, rel, ms, blk) {
    const start = blk.start;
    const avg = rel.avg_pct;
    let [verdict, tone] = avg === null ? ["Strength trend not ready yet", null] : avg >= 1 ? ["Stronger for your size", "up"]
      : avg < -1 ? ["Slipping a little", "warn"] : ["Holding steady", "flat"];
    if (truthy(T.back_from_break(g, td)) && tone === "warn") { verdict = "Back from a break"; tone = null; }
    const h = T.history(g), pts = T.weigh_ins(g);
    const nxt = {};
    for (const m of (ms || {}).next || []) nxt[m.key] = m;
    const rows = [], raw = [];
    const skip = ramp_skip(g, td);
    for (const x of rel.lifts) {
      const key = x.key, label = P().card_label[key];
      const allr = lift_sessions(h, key, pts, skip).filter((r) => r[0] <= td);
      const inb = allr.filter((r) => r[0] >= start);
      const row = { key, label, text: null, change: null, bar: null, reached: null, building: inb.length < REL_MIN };
      const m = has(nxt, key) ? nxt[key] : null;
      if (key === "pullup") {
        if (!allr.length) row.text = `${label} · not logged yet`;
        else {
          const sc = allr[allr.length - 1][3];
          row.text = sc < 0 ? `${label} · ${fmt(_half(-sc))} kg help` : sc === 0 ? `${label} · bodyweight ✓` : `${label} · +${fmt(_half(sc))} kg`;
          if (inb.length >= 2 && _half(inb[0][3]) !== _half(sc)) {
            const a0 = inb[0][3], a1 = sc;                                   // in help kg while both are assisted, else in added kg
            const shown = a0 < 0 && a1 <= 0 ? (-a1) - (-a0) : a1 - a0;
            row.change = `${shown > 0 ? "↑" : "↓"} ${fmt(_half(Math.abs(shown)))} kg`;
          }
          if (m && m.reached_recent) row.reached = `Milestone reached: ${m.reached_recent.what.toLowerCase()} ✓`;
          else if (m) {
            const t = m.target;
            if (sc < 0) {
              const first = Math.min(...allr.map((r) => r[3]));
              row.bar = { pct: pyRound(first < 0 ? Math.max(0.0, Math.min(1.0, 1 - sc / first)) : 0.0, 2), label: `${fmt(_half(-sc))} kg to bodyweight` };
            } else row.bar = { pct: pyRound(Math.max(0.0, Math.min(1.0, 1 - (t - sc) / 5)), 2), label: `${fmt(_half(t - sc))} kg to +${fmt(t)}` };
          }
        }
        rows.push(row);
        continue;
      }
      if (row.building) { row.text = `${label} · needs 3 sessions`; rows.push(row); continue; }
      const hv = _heavy_sessions(g, key, skip).filter((r) => r[0] <= td);
      const hb = hv.filter((r) => r[0] >= start);
      if (!hv.length || !hb.length) { row.text = `${label} · needs 3 sessions`; rows.push(row); continue; }
      const cur = hv[hv.length - 1][2], reps = hv[hv.length - 1][3];
      row.text = `${label} · ${fmt(cur)} kg` + (truthy(reps) ? ` × ${reps}` : "");
      const d = _half(cur - hb[0][2]);
      row.change = d === 0 ? null : `${d > 0 ? "↑" : "↓"} ${fmt(Math.abs(d))} kg`;
      raw.push((cur / hb[0][2] - 1) * 100);
      if (m && m.reached_recent) row.reached = `Milestone reached: ${m.reached_recent.what.replace(/^.*?: /, "")} ✓`;
      else if (m) {
        const t = m.target, ok = m.current || 0;
        row.bar = { pct: pyRound(Math.max(0.0, Math.min(1.0, ok / t)), 2), label: ok < t ? `Next milestone: ${m.what}` : `${m.what} next session` };
      }
      rows.push(row);
    }
    let sub;
    if (avg === null) sub = "Needs 3 sessions per lift.";
    else {
      const la = raw.length ? U.sum(raw) / raw.length : 0;
      const lifts = `Lifts ${la >= 0.5 ? "up" : la <= -0.5 ? "down" : "level"}` + (Math.abs(la) >= 0.5 ? ` ${fmt(Math.abs(pyRound(la)))}%` : "");
      const w0 = _avg7_at(g, start), w1 = _avg7_at(g, td);
      const wt = w0 === null || w1 === null || Math.abs(w1 - w0) < 0.3 ? "weight level" : `weight ${w1 < w0 ? "down" : "up"} ${fmt(pyRound(Math.abs(w1 - w0), 1))} kg`;
      sub = `${lifts} · ${wt} since ${U.short(start)}`;
    }
    return { title: "Your strength", verdict, tone, sub, headline: { verdict, sub, tone },
      days: strength_days(g, st, td, start), rows, caption: "kg = your heaviest set in the latest session." };
  }

  // ---------------------------------------------------------------- the phone board
  const _key_of = (name) => { const n = (name || "").toLowerCase(); return _is_pullup(n) ? "pullup" : lift_key(name); };

  // the pre-session line: the split + one focus, only from lifts in this session (mirror of chores_coach.session_line)
  function session_line(name, items) {
    if (!items.length) return "Keep the 4 sessions coming; the lifts lead.";
    const pick = (kind) => items.find((x) => x.kind === kind && x.target !== null && x.target !== undefined);
    const kg = (x) => `${fmt(x.target)} kg${{ assist: " help", added: " added" }[x.scale] || ""}`;
    let x, focus;
    if ((x = pick("up"))) focus = `${nice(x.name)} moves to ${kg(x)}`;
    else if ((x = pick("more"))) focus = `one more rep on ${nice(x.name)} at ${kg(x)}`;
    else if ((x = items.find((y) => y.kind === "new"))) focus = `find your weight on ${nice(x.name)}`;
    else focus = `clean reps on ${nice(items[0].name)}`;
    return `${name || "Today"}: ${focus}.`;
  }

  function board_for_phone(c) {
    const rel = c.relative, ph = c.phase, ms = c.milestones;
    if (!truthy(rel) || !truthy(ph)) return null;
    const ath = c.athletic || {};
    const chips = [];
    for (const x of rel.lifts) {
      let t;
      if (x.key === "pullup") t = (ath.pullup || {}).text || "Not logged";
      else t = truthy(x.x_bw) ? `${x.x_bw.toFixed(2)}× bodyweight` : "Not logged";
      chips.push({ key: x.key, label: x.label, text: t });
    }
    const enough = rel.avg_pct !== null;
    const headline = enough ? `${rel.avg_pct >= 0 ? "+" : "−"}${fmt(Math.abs(pyRound(rel.avg_pct)))}% stronger per kg this block` : "Needs 3 sessions";
    const tgt = nz(ph.target) === null ? null : fmt(ph.target);
    const phase_line = nz(ph.target) === null ? null : ph.id === "hold" ? `Holding ${tgt} ✓` : ph.weight !== null && ph.weight !== undefined ? `Getting to ${tgt} · ${fmt(ph.weight)} kg` : `Getting to ${tgt}`;
    const n = c.next || {};
    const items = n.items || [];
    const main = items.length ? items[0] : null;
    const mkey = main ? _key_of(main.name) : null;
    let mile = null;
    const m = ((ms || {}).next || []).find((x) => x.key === mkey) || null;
    if (m) {
      if (m.reached_recent) mile = { lift: m.label, text: "Milestone reached ✓", reached: true };
      else {
        const gap = m.target - m.current;
        mile = { lift: m.label, reached: false,
          text: m.key !== "pullup" && m.key !== "dip" ? `${m.label}: ${fmt(Math.abs(pyRound(gap, 1)))} kg from your next milestone` : `${m.label}: next milestone ${m.what.toLowerCase()}` };
      }
    }
    let text;
    const rp = n.ramp;
    if ((c.away || {}).active) text = AWAY_NOTE;
    else if (truthy(rp)) text = rp.injured || rp.text;
    else if ((c.easy || {}).active) text = "Easy week: same lifts and weights, half the sets. Recovering now is what gets the lifts moving again.";
    else if (truthy(n.ease_back)) text = "First session back: same weights, half the sets. Easing in keeps a short week from setting you back.";
    else if (truthy(n.catch_up)) text = "Catch-up session: the main lifts of your two most overdue days. Short weeks don't cost you the big lifts.";
    else if (items.some((x) => x.sets === 4)) {
      const x = items.find((y) => y.sets === 4);
      text = `${cap1(nice(x.name))} gets a 4th set today. That muscle has been short on sets lately.`;
    } else if (main && (main.day === "heavy" || main.day === "light") && truthy(main.range) && !(U.MODE.gym && nz(main.last_kg) === null)) {   // friend edition: no tag before the lift has a logged session
      const r = main.range;
      const lo_hi = Array.isArray(r) ? `${r[0]}-${r[1]}` : String(r);
      const label = cap1(nice(main.name));
      text = main.day === "heavy" ? `${label}: low reps today, ${lo_hi} reps. Low and high reps take turns so strength and size both grow.`
        : `${label}: high reps today, ${lo_hi} reps. Same effort, lighter weight: this adds muscle.`;
    } else if (m && !m.reached_recent && m.key !== "pullup" && m.key !== "dip" && (m.current || 0) >= 0.95 * m.target) {
      text = `Your next ${m.label.toLowerCase()} milestone is within reach. Push the last set.`;
    } else if ((c.block || {}).due && ((c.block.recap || {}).focus_text)) {
      text = `New 12-week block. ${c.block.recap.focus_text}.`;
    } else if ((c.cut || {}).active) text = "Slow the cut: eat a bit more this week; loads hold.";
    else {
      text = session_line(n.name, items);
    }
    const name = P().coach_name;
    return { strength: truthy(c.strength_card) ? c.strength_card : { headline, enough, chips }, phase_line, milestone: mile, coach: { title: name, text, signed: name } };
  }

  // the program the coach shows: id, name and the choices
  function program_info(g) {
    return { id: g.program || "coach", name: L.program(g).name, choices: Object.entries(L.PROGRAMS).map(([k, v]) => ({ id: k, name: v.name })) };
  }

  return { lift_sessions, relative, milestones, _heavy_sessions, athletic, block_recap, strength_days, strength_card, lifts_page, board_for_phone, program_info, _half, _key_of };
})();

if (typeof module !== "undefined") module.exports = CoachPages;
