// CoachTargets: the targets core of the JS coach, a port of chores_coach.py (history, fair_log, early_cap, undulating,
// twin_start, _load_zone, assisted, rep_goal, next_session, targets, finishers) and of chores_sessions.py
// (estimate_for / estimate_minutes). Classic script: loads in the browser and in node's vm. Needs exercises.js, logic.js and
// coach-util.js first. Python names in snake_case on purpose, so a diff against the Python reads line by line.
// Dates are ISO strings. Python's None is null; every key Python writes is written here (even when null), because the
// parity test compares the JSON of the plan.
//
// PART 2 (bottom of this file) holds the pieces `targets` and `next` cannot be worked out without: the ramp (return from a
// break), away mode, the plateau ladder, the easy week, the weekly-sets volume and the weight pace / phase (the cut call
// feeds "hold the loads", the plateau and the ramp). They are ported here as the MINIMUM for the targets parity. WP2b
// (weight and body) and WP2c (adaptation) own them: when they ship the same functions in their own file,
// Coach.build prefers theirs (see `pick` in coach.js) and these become the fallback.
const CoachTargets = (function () {
  "use strict";
  const U = CoachUtil, L = Logic;
  const { pyRound, fmt, truthy, nz, lift_key, plate, step_for, e1rm, est_max, day_type, is_assisted, is_reps_first, rep_range, effort, effort_cue, rest, rest_s, form_cue, is_isolation, nice } = U;
  const P = () => U.profile.P;                                            // the profile in force (the default values unless Coach.build got one)
  const get = (o, k) => (o && o[k] !== undefined ? o[k] : null);          // Python o.get(k)
  const isDict = (x) => !!x && typeof x === "object" && !Array.isArray(x);
  const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

  // ---------------------------------------------------------------- body weights
  // spec §26: weigh-ins minus the weigh-in ticks (chores_gym.adjusted_weights: round to 0.1 only when a tick moved it)
  function adjusted_weights(g) {
    const tags = g.weigh_tags || {}, out = {};
    for (const [k, v] of Object.entries(g.weights || {})) {
      const off = L.weighOffset(tags[k]);
      out[k] = off ? pyRound(Number(v) - off, 1) : Number(v);
    }
    return out;
  }
  function weigh_ins(g) {                                                 // [[iso, kg]] by date
    const w = adjusted_weights(g);
    return U.sorted(Object.keys(w).filter((k) => U.d(k)).map((k) => [k, Number(w[k])]), (p) => p);
  }
  function bw_on(pts, day) {
    if (!pts.length || !day) return null;
    const win = pts.filter(([d]) => { const n = U.days_between(d, day); return 0 <= n && n < 7; }).map((p) => p[1]);
    if (win.length) return U.sum(win) / win.length;
    const before = pts.filter(([d]) => d <= day);
    return before.length ? before[before.length - 1][1] : pts[0][1];
  }

  // ---------------------------------------------------------------- history per exercise
  function early_check(w) {                                               // chores_gym.early_check: an early finish "tired" counts as a Tired check-in
    w = w || {};
    const c = L.cleanCheck(w.check), e = L.cleanEarly(w.early);
    return e && e.why === "tired" && c !== "unwell" ? "tired" : c;
  }
  function order_flags(e, ix) {
    const pos = get(e, "pos"), plan = e.plan || ix + 1;
    if (!pos || L.isExtra(e)) return {};          // an extra has no place in the order (the owner, 2026-12-16)
    const late = pos - plan >= 2 || (plan === 1 && !!lift_key(e.name) && pos !== 1);
    return late ? { late: true } : pos < plan ? { early: true } : {};
  }
  // One Coach.build asks for history(g) about 25 times on the same g (about 450 ms on 6 months of data). While a build runs
  // (begin_history_cache ... end_history_cache) the first result is kept and every later call gets a copy of it (callers may
  // edit what they get). Calls on a different object (history({...g, workouts: x})) are never cached.
  let _hc = null;
  const _copy = (out) => { const c = {}; for (const [k, h] of Object.entries(out)) c[k] = { ...h, log: h.log.map((r) => ({ ...r, ...(r.ws ? { ws: r.ws.map((w) => ({ ...w })) } : {}) })) }; return c; };
  function begin_history_cache(g) { _hc = { g, out: null }; }
  function end_history_cache() { _hc = null; }
  function history(g) {
    if (_hc && _hc.g === g) {
      if (!_hc.out) _hc.out = _copy(_history(g));
      return _copy(_hc.out);
    }
    return _history(g);
  }
  function _history(g) {
    const out = {}, xout = {}, pts = weigh_ins(g);        // xout: extras (the owner, 2026-12-16), kept apart from the lifts
    for (const iso of U.sorted(Object.keys(g.workouts))) {
      const raws = (g.workouts[iso] || {}).exercises || [];
      raws.forEach((raw, ix) => {
        const e = L.cleanExercise(raw);
        if (!e || !e.done) return;
        const reps = nz(e.reps), kg = nz(e.kg), sets = e.sets || [];
        const reals = sets.filter((x) => nz(x.reps) !== null).map((x) => x.reps);
        const low = reals.length ? Math.min(...reals) : reps;
        const key = e.name.toLowerCase();
        const tgt = L.isExtra(e) ? xout : out;
        const h = tgt[key] || (tgt[key] = { name: e.name, log: [] });
        const row = { date: iso, kg, reps, low, ws: sets.length ? sets.map((x) => ({ ...x })) : [{ kg, reps }] };
        Object.assign(row, order_flags(e, ix));
        if (L.isScale(e.name)) {                                          // assisted pull-up / dip: one scale, assistance -> bodyweight -> added
          row.s = L.scaleValue(e.name, kg, e.added);
          const bw = bw_on(pts, iso);
          row.eff = bw ? pyRound(bw + row.s, 2) : null;
        }
        const last = h.log[h.log.length - 1];
        if (last && last.date === iso) {
          const better = has(row, "s") ? row.s > last.s : (kg !== null && (last.kg === null || kg >= last.kg));
          if (better) {
            for (const k of Object.keys(row)) if (k !== "reps" && k !== "ws") last[k] = row[k];
            last.reps = reps !== null ? reps : last.reps;
          }
          last.ws = (last.ws || []).concat(row.ws);
        } else h.log.push(row);
      });
    }
    // An extra never touches a lift's ladder or progression: it has targets of its own only once done twice.
    for (const [k, h] of Object.entries(xout)) if (!(k in out) && h.log.length >= 2) out[k] = h;
    for (const h of Object.values(out)) h.log = fair_log(h.log);          // spec §22: a late session never counts against him
    return out;
  }
  function _row_max(x) {
    const eff = nz(x.eff), s = nz(x.s);
    const v = eff !== null ? eff : s !== null ? s : nz(x.kg);
    return v === null ? null : s === null ? e1rm(v, nz(x.reps)) : v + (x.reps || 0) * 0.01;
  }
  function fair_log(log) {
    const out = [];
    for (const x of log) {
      if (x.late && out.length) {
        const a = _row_max(x), b = _row_max(out[out.length - 1]);
        if (a === null || b === null || a <= b) continue;
      }
      out.push(x);
    }
    return out;
  }
  function early_cap(name, log, z) {
    if (log.length < 2 || !log[log.length - 1].early || nz(z.target) === null || nz(z.s) !== null) return z;
    const a = log[log.length - 1], b = log[log.length - 2];
    if (a.kg === null || b.kg === null || e1rm(a.kg, a.reps) <= 1.05 * e1rm(b.kg, b.reps)) return z;
    const cap = plate(name, b.kg + step_for(name, b.kg));
    if (z.target <= cap) return z;
    return { ...z, target: cap, aim: `Aim for ${fmt(cap)} kg`, hint: `${fmt(cap)}`,
      why_cap: "Last time you did it earlier than usual and fresher, so one step up for now" };
  }
  const series = (h) => h.log.filter((x) => x.kg !== null).map((x) => [x.date, x.kg]);

  // ---------------------------------------------------------------- undulating main lifts
  function undulating(name, log, mode, light) {
    const m = est_max(log);
    const w = log.filter((x) => x.kg !== null);
    const last = w[w.length - 1];
    const [hr, lr, hp, lp, cut] = U.DAY_RANGES[lift_key(name)] || [U.HEAVY_RANGE, U.LIGHT_RANGE, U.HEAVY_PCT, U.LIGHT_PCT, 7];
    let day = day_type(last, m, cut) === "heavy" ? "light" : "heavy";
    const swap = !!light && day === "heavy" && mode !== "easy";
    if (swap) day = "light";
    const [lo, hi] = day === "heavy" ? hr : lr;
    let t = plate(name, m * (day === "heavy" ? hp : lp));
    const same = w.filter((x) => day_type(x, m, cut) === day);
    if (same.length) {
      const ls = same[same.length - 1];
      const step = step_for(name, ls.kg);
      if (ls.reps !== null && ls.reps >= hi + U.TOO_LIGHT) t = Math.max(t, plate(name, ls.kg + 2 * step));
      else if (ls.reps !== null && ls.reps >= hi) t = Math.max(t, plate(name, ls.kg + step));
      else if (ls.reps !== null && ls.reps < lo) t = Math.min(t, ls.kg);
      else if (ls.reps === null && same.length >= 2 && same[same.length - 2].kg === ls.kg) t = Math.max(t, plate(name, ls.kg + step));
      t = Math.min(t, plate(name, ls.kg + 2 * step));
      if (mode === "hold") t = Math.min(t, ls.kg);
    }
    const word = day === "heavy" ? "Low reps" : "High reps";     // The owner 16 Dec: no "heavy / light day" words
    const xr = last.reps ? ` × ${last.reps}` : "";
    const out = { name, key: lift_key(name), last_kg: last.kg, reps: last.reps, range: [lo, hi], day, max: m };
    const lastline = `Last time ${fmt(last.kg)} kg${xr}`;
    if (mode === "easy") {
      const e = Math.min(t, last.kg);
      return { ...out, kind: "easy", target: e, aim: `Easy week: ${fmt(e)} kg, 2 sets instead of 3`, last: lastline + "; same lifts, half the sets", hint: `${fmt(e)}` };
    }
    const kind = t > last.kg ? "up" : t === last.kg ? "hold" : "down";
    const res = { ...out, kind, target: t, aim: `${word}: aim for ${fmt(t)} kg, ${lo}-${hi} reps`, last: lastline, hint: `${fmt(t)}` };
    if (swap) res.swap = true;
    if (day === "heavy") res.warmup = `Warm-up: ${fmt(plate(name, t * 0.5))} kg × 5, then ${fmt(plate(name, t * 0.75))} kg × 3`;
    return res;
  }
  function sliding(log) {
    const w = log.filter((x) => x.kg !== null && x.reps).slice(-3);
    if (w.length < 3) return null;
    if (w.slice(1).some((b, i) => b.kg <= w[i].kg * 0.925)) return null;
    const e = w.map((x) => e1rm(x.kg, x.reps));
    if (e[2] <= e[0] * (1 - U.SLIDE_PCT) && e[2] <= e[1]) return pyRound((1 - e[2] / e[0]) * 100);
    return null;
  }

  // ---------------------------------------------------------------- one-arm twins, first starts
  const ONE_ARM = " (one arm)", TWIN_TWO = 1.8, TWIN_ONE = 0.55;
  function twin_name(name) {
    const n = name.toLowerCase();
    if (/\barcher\b/.test(n) || n.endsWith(" (one leg)") || n.startsWith("single-leg")) return null;
    return n.endsWith(ONE_ARM) ? name.slice(0, -ONE_ARM.length) : name + ONE_ARM;
  }
  const lastWithKg = (th) => { const l = ((th || {}).log || []); for (let i = l.length - 1; i >= 0; i--) if (l[i].kg) return l[i]; return null; };
  function twin_start(name, z, hist, td, ranges) {
    // Coach C 18 Dec: the same rule as every starting guess (see chores_coach.twin_start)
    if (z.kind !== "new" || z.assisted || !truthy(hist)) return z;
    const tw = twin_name(name);
    const found = tw ? guess_source(tw.toLowerCase(), hist, td || null, ranges) : null;
    if (!found) return z;
    const th = hist[tw.toLowerCase()], last = found[1];
    const one = name.toLowerCase().endsWith(ONE_ARM);
    const key = `${tw.toLowerCase()}>${name.toLowerCase()}`;
    const ratio = guess_ratio(key, one ? TWIN_ONE : TWIN_TWO, hist, ranges);
    const t = floor_step(name, last.kg * ratio);
    if (t <= 0) return z;
    const lo = z.range[0];
    const xr = last.reps ? ` × ${last.reps}` : "";
    const cross = name.toLowerCase().includes("chest press") ? " cross-body" : "";
    const src = one ? `Starting weight from your two-arm sets: ${fmt(last.kg)} kg${xr}` : `Starting weight from your one-arm${cross} sets: ${fmt(last.kg)} kg${xr} per arm`;
    return { ...z, kind: "hold", target: t, twin: th.name, aim: `Start at ${fmt(t)} kg${one ? " per arm" : ""}, aim for ${lo} reps`, last: src, hint: `${fmt(t)}`,
      guess: { kg: t, reps: lo, from: th.name, key, ratio } };
  }
  const OLD_NAMES = { "machine fly": ["cable fly", "pec deck", "pec deck fly", "machine chest fly"],
    "tricep cable pushdown": ["tricep pushdown", "triceps pushdown", "cable pushdown", "triceps cable pushdown"],
    "db lateral raise": ["dumbbell lateral raise", "lateral raise"] };
  const START_KG = { "machine fly": 30.0, "tricep cable pushdown": 20.0, "db lateral raise": 5.0 };
  function first_start(name, z, hist) {
    if (z.kind !== "new" || z.assisted) return z;
    const n = name.toLowerCase(), lo = z.range[0];
    for (const old of OLD_NAMES[n] || []) {
      const last = lastWithKg((hist || {})[old]);
      if (last) {
        const t = plate(name, last.kg);
        return { ...z, kind: "hold", target: t, aim: `Start at ${fmt(t)} kg, ${lo} clean reps`,
          last: `Your last ${hist[old].name}: ${fmt(last.kg)} kg` + (last.reps ? ` × ${last.reps}` : ""), hint: `${fmt(t)}` };
      }
    }
    if (has(START_KG, n)) {
      const t = plate(name, START_KG[n]);
      const each = /\bdb\b|dumbbell/.test(n) ? " each hand" : "";
      return { ...z, kind: "hold", target: t, first: true, aim: `Start at ${fmt(t)} kg${each}, ${lo} clean reps; the app adjusts after this session`,
        last: `First time · ${lo}-${z.range[1]} reps`, hint: `${fmt(t)}` };
    }
    return z;
  }

  // ---------------------------------------------------------------- assisted scale
  const scale_words = (v) => (v === null || v === undefined || Math.abs(v) < 0.01 ? ["bodyweight", 0.0] : v < 0 ? ["assist", -v] : ["added", v]);
  function scale_text(v) {
    const [lab, kg] = scale_words(v);
    return lab === "bodyweight" ? "bodyweight" : `${fmt(kg)} kg ${lab === "assist" ? "assistance" : "added"}`;
  }
  function assisted(name, log, lo, hi, mode, base) {
    const last = log[log.length - 1];
    const v = nz(last.s) !== null ? last.s : (L.scaleValue(name, last.kg, last.added) || 0.0);
    const r = last.reps, low = nz(last.low) !== null ? last.low : last.reps;
    const dip = name.toLowerCase().includes("dip");
    if (dip && v > 0) [lo, hi] = U.DIP_ADDED_RANGE;
    const lastline = "Last time " + scale_text(v) + (r ? ` × ${r}` : "");
    const aim_for = (t) => {
      const [lab, kg] = scale_words(t);
      return lab === "bodyweight" ? `Bodyweight · aim for ${low === null ? hi : Math.min(hi, Math.max(lo, (r || lo) + 1))} reps`
        : `Aim for ${fmt(kg)} kg ${lab === "assist" ? "assistance" : "added"}`;
    };
    const res = (kind, t, aim, why, rng) => {
      why = why === undefined ? lastline : why;
      rng = rng || [lo, hi];
      const [lab, kg] = scale_words(t);
      return { ...base, kind, target: kg, last_kg: scale_words(v)[1], reps: r, range: rng.slice(), assisted: lab === "assist", scale: lab, s: t, s_last: v,
        aim: aim || aim_for(t), last: why, hint: lab === "bodyweight" ? "bodyweight" : `${fmt(kg)} kg ${lab === "assist" ? "help" : "added"}`, display: L.scaleName(name, t) };
    };
    const step = v < 0 ? U.ASSIST_STEP : U.ADDED_STEP;
    if (mode === "easy" || mode === "hold" || r === null) return res("hold", v, v === 0 ? null : `Same ${scale_text(v)}`);
    if (low !== null && low >= hi) {
      if (dip && v === 0 && hi <= 10)
        return res("up", U.ADDED_STEP, `Aim for ${fmt(U.ADDED_STEP)} kg added`,
          `You've reached bodyweight dips: every set at ${hi}. Now it's Dip with added weight, ${U.DIP_ADDED_RANGE[0]}-${U.DIP_ADDED_RANGE[1]} reps`, U.DIP_ADDED_RANGE);
      let t = v + step * (r >= hi + U.TOO_LIGHT ? 2 : 1);
      if (v < 0 && 0 < t) t = 0.0;
      if (dip && v < 0 && t >= 0) t = 0.0;
      const why = `${lastline}, every set at the top of your ${lo}-${hi} range`;
      if (t === 0) return res("up", 0.0, `Bodyweight · aim for ${lo} reps`, why + ": time for bodyweight " + (dip ? "dips" : "pull-ups"));
      return res("up", t, null, why);
    }
    if (r < lo) {
      let t = v - (v <= 0 ? U.ASSIST_STEP : U.ADDED_STEP);
      if (v > 0 && 0 > t) t = 0.0;
      return res("down", t, null, `${lastline}, under your ${lo}-${hi} range`);
    }
    const more = r < hi;
    return res(more ? "more" : "hold", v, (v ? `Same ${scale_text(v)}` : "Bodyweight") + (more ? `, go for ${Math.min(hi, r + 1)} reps` : ""), lastline);
  }

  // ---------------------------------------------------------------- load_zone
  // Coach C 18 Dec: back extension with a weight held at the chest, port of chores_coach.held
  const HELD_STEP = 2.5;
  function held(name, last, base, lo, hi, mode) {
    const kg = last.kg, r = last.reps, low = get(last, "low") !== null ? last.low : r;
    const lastline = `Last time ${fmt(kg)} kg held` + (r ? ` × ${r}` : "");
    const out = { ...base, last_kg: kg, reps: r, held: true };
    if (mode === "easy") return { ...out, kind: "easy", target: kg, aim: `Easy week: ${fmt(kg)} kg held, 2 sets instead of 3`, last: lastline + "; same lifts, half the sets", hint: `${fmt(kg)}` };
    if (mode === "hold") return { ...out, kind: "hold", target: kg, aim: `Stay at ${fmt(kg)} kg held`, last: lastline + "; hold while the cut slows", hint: `${fmt(kg)}` };
    if (low !== null && low !== undefined && low >= hi) {
      const t = plate(name, kg + HELD_STEP);
      return { ...out, kind: "up", target: t, aim: `${fmt(t)} kg held, at least ${lo} on every set`, last: `${lastline}, every set at the top of your ${lo}-${hi} range`, hint: `${fmt(t)}`, rep_goal_fixed: lo };
    }
    const goal = low === null || low === undefined || low < lo ? lo : Math.min(hi, low + 1);
    return { ...out, kind: low !== null && low !== undefined && low >= lo ? "more" : "hold", target: kg, aim: `${fmt(kg)} kg held, at least ${goal} on every set`, last: lastline, hint: `${fmt(kg)}`, rep_goal_fixed: goal };
  }
  function _load_zone(name, h, mode, ranges, light) {
    let [lo, hi] = rep_range(name, ranges);
    let base = { name, key: lift_key(name), target: null, last_kg: null, reps: null, range: [lo, hi] };
    const log = h ? h.log : [];
    if (!log.length && (is_reps_first(name) || U.BW_START.test(name.toLowerCase())))
      return { ...base, kind: "bodyweight", scale: "bodyweight", aim: `Bodyweight · aim for ${lo} reps`,
        last: `First time · bodyweight, ${lo}-${hi} clean reps` + (is_reps_first(name) ? ", no swinging" : "; a plate at the chest once 12 is easy"), hint: "bodyweight" };
    if (!log.length && is_assisted(name))
      return { ...base, kind: "new", scale: "assist", assisted: true, aim: `Find the help (kg) that lets you do ${lo}-${hi} clean reps`, last: `First time · ${lo}-${hi} reps`, hint: `help for ${lo}-${hi} reps` };
    if (!log.length) return { ...base, kind: "new", aim: `Find a weight you can do ${lo} good reps with`, last: `First time · ${lo}-${hi} reps`, hint: `${lo} good reps` };
    const last = log[log.length - 1];
    const xr = last.reps ? ` × ${last.reps}` : "";
    if (is_assisted(name)) return assisted(name, log, lo, hi, mode, base);
    if (is_reps_first(name) && last.kg !== null && !truthy((ranges || {})[name.toLowerCase()])) {
      [lo, hi] = [8, 12];
      base = { ...base, range: [lo, hi] };
    }
    if (last.kg === null) {                                               // bodyweight, reps first (coach spec 2026-12-10)
      const r = last.reps, low = get(last, "low");
      if (is_reps_first(name) && low !== null && low >= 15 && log.length >= 1 && log.slice(-1).filter((x) => (x.low || 0) >= 15).length)
        return { ...base, kind: "up", target: 2.0, scale: "added", last_kg: null, reps: r, range: [8, 12], aim: "Aim for 2 kg added: a light dumbbell between your feet",
          last: `Last time bodyweight × ${r}: every set at 15 with straight legs`, hint: "2 kg added" };
      if (U.BW_START.test(name.toLowerCase()) && low !== null && low >= hi)
        return { ...base, kind: "up", target: 5.0, last_kg: null, reps: r, aim: "Aim for 5 kg: a plate held at the chest",
          last: `Last time bodyweight × ${r}, every set at the top of your ${lo}-${hi} range`, hint: "5" };
      const n = r ? Math.min(hi, (r || lo - 1) + 1) : lo;
      return { ...base, kind: "bodyweight", scale: "bodyweight", aim: `Bodyweight · aim for ${n} reps`, last: `Last time bodyweight${xr}`, hint: "bodyweight", reps: r, rep_goal_fixed: n };
    }
    if (U.BW_START.test(name.toLowerCase()) && truthy(last.kg)) return held(name, last, base, lo, hi, mode);
    if (U.UNDULATE.has(lift_key(name)) && !truthy((ranges || {})[name.toLowerCase()])) return undulating(name, log, mode, light);
    const kg = last.kg;
    const lastline = `Last time ${fmt(kg)} kg${xr}`;
    const out = { ...base, last_kg: kg, reps: last.reps };
    if (mode === "easy") return { ...out, kind: "easy", target: kg, aim: `Easy week: ${fmt(kg)} kg, 2 sets instead of 3`, last: lastline + "; same lifts, half the sets", hint: `${fmt(kg)}` };
    if (mode === "hold") return { ...out, kind: "hold", target: kg, aim: `Stay at ${fmt(kg)} kg`, last: lastline + "; hold while the cut slows", hint: `${fmt(kg)}` };
    const prev = log.length >= 2 ? log[log.length - 2] : null;
    const step = step_for(name, kg);
    const up = (reason, steps) => {
      let t = plate(name, kg + step * (steps || 1));
      if (t <= kg) t = plate(name, kg + step * 1.5);
      return { ...out, kind: "up", target: t, aim: `Aim for ${fmt(t)} kg`, last: reason, hint: `${fmt(t)}` };
    };
    const hold = (reason, aim, kind) => ({ ...out, kind: kind || "hold", target: kg, aim: aim || `Stay at ${fmt(kg)} kg`, last: reason, hint: `${fmt(kg)}` });
    if (last.reps !== null) {
      const r = last.reps;
      if (r >= hi + U.TOO_LIGHT) return up(`${lastline}, well past your ${lo}-${hi} range`, 2);
      if (r >= hi) return up(`${lastline}, top of your ${lo}-${hi} range`);
      if (r >= lo) return hold(lastline, `Stay at ${fmt(kg)} kg, go for one more rep`, "more");
      if (prev && prev.reps !== null && prev.reps < lo) {
        let t = plate(name, kg * 0.9);
        t = t < kg ? t : plate(name, kg - step);
        return { ...out, kind: "down", target: t, aim: `Go a bit lighter: ${fmt(t)} kg`, last: `Under ${lo} reps twice (last time ${fmt(kg)} kg × ${r})`, hint: `${fmt(t)}` };
      }
      return hold(`${lastline}, under your ${lo}-${hi} range: build the reps back up`);
    }
    if (prev && prev.kg === kg) return up(`${fmt(kg)} kg two sessions running`);
    if (prev && prev.kg !== null && kg > prev.kg) return hold(`Last time ${fmt(kg)} kg, up from ${fmt(prev.kg)}`);
    if (prev && prev.kg !== null && kg < prev.kg) return hold(`Last time ${fmt(kg)} kg, below your ${fmt(prev.kg)}`);
    return hold(lastline);
  }
  function rep_goal(z, mode) {
    const rng = z.range || [null, null];
    const lo = rng[0], hi = rng[1];
    if (lo === null || lo === undefined) return { rep_goal: null, trend: null };
    let t = get(z, "target"), last_kg = get(z, "last_kg");
    const r = get(z, "reps");
    if (nz(z.s) !== null && nz(z.s_last) !== null) { t = z.s; last_kg = z.s_last; }
    if (mode === "easy" || mode === "hold" || ((z.kind === "easy" || z.kind === "hold") && mode)) return { rep_goal: r ? r : lo, trend: null };
    if (z.rep_goal_fixed) return { rep_goal: z.rep_goal_fixed, trend: r && z.rep_goal_fixed > r ? "reps" : null };
    if (z.kind === "bodyweight") return r ? { rep_goal: Math.min(hi, r + 1), trend: "reps" } : { rep_goal: lo, trend: null };
    if (t === null || last_kg === null) return { rep_goal: lo, trend: null };
    if (t > last_kg) return { rep_goal: lo, trend: "weight" };
    if (t < last_kg) return { rep_goal: lo, trend: z.kind === "down" ? "down" : null };
    if (r === null) return { rep_goal: lo, trend: null };
    const goal = r < hi ? Math.min(hi, Math.max(lo, r + 1)) : hi;
    return { rep_goal: goal, trend: goal > r ? "reps" : null };
  }
  // ---------------------------------------------------------------- starting guess (Coach C 18 Dec), port of chores_coach.guess_start
  const ONE_LEG_RATIO = 0.45;
  const GUESS_RELATIVES = { "incline smith press": [["incline bench press", 1.0]], "smith incline bench press": [["incline bench press", 1.0]],
    "db bench press": [["machine chest press", 0.35]], "cable row": [["wide-grip cable lat pulldown", 1.0], ["lat pulldown", 1.0]] };
  const GUESS_MIN_SESSIONS = 2, GUESS_WINDOW_DAYS = 42, GUESS_TUNE_EVERY = 3, GUESS_TUNE_STEP = 0.10, GUESS_TUNE_CAP = 0.25;
  const DB_RE = /\bdb\b|dumbbell/;
  function guess_sources(name) {
    const n = name.toLowerCase();
    const base = n.startsWith("single-leg ") ? n.slice("single-leg ".length) : n.endsWith(" (one leg)") ? n.slice(0, -" (one leg)".length) : null;
    const out = base ? [[base, ONE_LEG_RATIO, "leg"]] : [];
    return out.concat((GUESS_RELATIVES[n] || []).map(([s, r]) => [s, r, null]));
  }
  function floor_step(name, kg) {
    const stp = DB_RE.test(name.toLowerCase()) && kg < 20 ? 1.0 : 2.5;
    return Math.max(U.min_kg(name), pyRound(Math.floor(kg / stp + 1e-9) * stp, 2));
  }
  function source_range(name, ranges) {
    const k = lift_key(name);
    if (k && has(U.DAY_RANGES, k) && !truthy((ranges || {})[name.toLowerCase()])) {
      const [a, b] = U.DAY_RANGES[k];
      return [Math.min(a[0], b[0]), Math.max(a[1], b[1])];
    }
    return rep_range(name, ranges);
  }
  function guess_source(src, hist, td, ranges) {
    const h = (hist || {})[src];
    if (!h) return null;
    const [lo, hi] = source_range(h.name, ranges);
    const since = td ? U.add_days(td, -GUESS_WINDOW_DAYS) : "";
    const ok = [];
    for (const x of h.log) {
      if (x.date < since) continue;
      let best = null;
      for (const w of x.ws || []) if (w.kg && nz(w.reps) !== null && lo <= w.reps && w.reps <= hi && (best === null || w.kg > best.kg)) best = w;
      if (best) ok.push(best);
    }
    return ok.length >= GUESS_MIN_SESSIONS ? [h.name, ok[ok.length - 1]] : null;
  }
  function guess_record(hist, ranges) {
    const out = [];
    for (const h of Object.values(hist || {})) {
      const [lo, hi] = rep_range(h.name, ranges), mid = Math.floor((lo + hi) / 2);
      for (const x of h.log) {
        const w = (x.ws || [null])[0];
        if (!w || !w.guess || !w.guess_from || !w.kg || nz(w.reps) === null) continue;
        const ideal = w.kg * (1 + w.reps / 30) / (1 + mid / 30);
        out.push({ date: x.date, lift: h.name, key: w.guess_from, guess: w.guess, kg: w.kg, reps: w.reps, hit: w.kg === w.guess && lo <= w.reps && w.reps <= hi,
          miss: pyRound(ideal / w.guess - 1, 4) });
      }
    }
    return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.lift < b.lift ? -1 : a.lift > b.lift ? 1 : 0));
  }
  function guess_family(key) {
    const i = key.indexOf(">"), src = i < 0 ? key : key.slice(0, i), tgt = i < 0 ? "" : key.slice(i + 1);
    if (tgt.startsWith("single-leg ") || tgt.endsWith(" (one leg)")) return "one-leg";
    if (tgt.endsWith(ONE_ARM)) return "one-arm";
    if (src.endsWith(ONE_ARM)) return "two-arm";
    return key;
  }
  function guess_ratio(key, dflt, hist, ranges) {
    const rec = guess_record(hist, ranges);
    let misses = rec.filter((r) => r.key === key).map((r) => r.miss);
    if (misses.length < GUESS_TUNE_EVERY) misses = rec.filter((r) => guess_family(r.key) === guess_family(key)).map((r) => r.miss);
    let r = dflt;
    for (let i = 0; i + GUESS_TUNE_EVERY <= misses.length; i += GUESS_TUNE_EVERY) {
      const avg = misses.slice(i, i + GUESS_TUNE_EVERY).reduce((a, b) => a + b, 0) / GUESS_TUNE_EVERY;
      r *= 1 + Math.max(-GUESS_TUNE_STEP, Math.min(GUESS_TUNE_STEP, avg));
      r = Math.max(dflt * (1 - GUESS_TUNE_CAP), Math.min(dflt * (1 + GUESS_TUNE_CAP), r));
    }
    return pyRound(r, 4);
  }
  function guess_start(name, z, hist, td, ranges) {
    if (z.kind !== "new" || z.assisted || !truthy(hist)) return z;
    const [lo, hi] = z.range, mid = Math.floor((lo + hi) / 2);
    for (const [src, dflt, leg] of guess_sources(name)) {
      const found = guess_source(src, hist, td, ranges);
      if (!found) continue;
      const [sname, s] = found;
      const key = `${src}>${name.toLowerCase()}`;
      const ratio = guess_ratio(key, dflt, hist, ranges);
      const t = floor_step(name, s.kg * ratio);
      if (t <= 0) continue;
      const each = DB_RE.test(name.toLowerCase()) ? " each hand" : leg ? " per leg" : "";
      const how = leg ? `one leg takes about ${pyRound(ratio * 100)}% of it` : ratio >= 0.95 && ratio <= 1.05 ? "about the same weight" : `about ${pyRound(ratio * 100)}% of it${each}`;
      return { ...z, kind: "hold", target: t, rep_goal_fixed: mid, aim: `Starting guess: ${fmt(t)} kg${each} × ${mid} (from your ${sname.toLowerCase()})`,
        last: `Your ${sname.toLowerCase()} ${fmt(s.kg)} kg × ${s.reps}: ${how}, rounded down. Stop with 2 reps left`, hint: `${fmt(t)}`,
        guess: { kg: t, reps: mid, from: sname, key, ratio } };
    }
    return z;
  }
  function load_zone(name, h, mode, ranges, light, hist, td) {
    mode = mode === undefined ? null : mode;
    let z = first_start(name, guess_start(name, twin_start(name, _load_zone(name, h, mode, ranges, light), hist, td || null, ranges), hist, td || null, ranges), hist);
    if (h && mode === null) z = early_cap(name, h.log, z);
    if (h && mode === null && is_assisted(name) && nz(z.s_last) !== null) {
      // slow slide on the assisted scale: judged on the effective load; the reset is more help
      const eff = h.log.filter((x) => x.eff).map((x) => ({ kg: x.eff, reps: x.reps }));
      const pct = eff.length === h.log.filter((x) => x.reps).length ? sliding(eff) : null;
      if (pct && eff.length) {
        const t = pyRound((z.s_last - eff[eff.length - 1].kg * (1 - U.RESET_PCT)) / U.ASSIST_STEP) * U.ASSIST_STEP;
        const [lab, kg] = scale_words(t);
        z = { ...z, kind: "down", target: kg, s: t, scale: lab, assisted: lab === "assist", slide: pct, aim: `Reset: ${scale_text(t)}, then build back up`,
          last: `Down ${pct}% over your last 3 sessions; a bit more help and 2 weeks of building back usually beats grinding`, hint: scale_text(t), display: L.scaleName(name, t) };
      }
    }
    const pct = h && mode === null && !is_assisted(name) && !["new", "bodyweight", "easy"].includes(z.kind) ? sliding(h.log) : null;
    if (pct && nz(z.target) !== null && nz(z.last_kg) !== null) {
      const t = plate(name, (z.day ? z.target : z.last_kg) * U.RESET_PCT);
      z = { ...z, kind: "down", target: t, slide: pct, aim: `Reset: ${fmt(t)} kg, then build back up`,
        last: `Your sets have slid about ${pct}% over your last 3 sessions; a lighter reset and 2 weeks of building back usually beats grinding`, hint: `${fmt(t)}` };
    }
    let ref = z;
    if (z.day && h) {                                                     // heavy / light days: compare with the last session of the same kind
      const [lo, hi] = z.range || [0, 0];
      const same = h.log.filter((x) => x.kg !== null && x.reps && lo - 1 <= x.reps && x.reps <= hi + 1);
      if (same.length) ref = { ...z, last_kg: same[same.length - 1].kg, reps: same[same.length - 1].reps };
    }
    return { ...z, ...rep_goal(ref, mode), effort: effort(name, mode, ranges), cue: effort_cue(name, mode), rest: rest(name, get(z, "day")),
      rest_s: rest_s(name, get(z, "day")), form: form_cue(name) };
  }

  // ---------------------------------------------------------------- weights on this machine (Coach C 18 Dec), port of chores_coach.machine_snap
  const SNAP_PREFIX = ["Low reps", "High reps", "Easy week", "First session back", "Back from a break", "New range", "Reset"];
  function machine_snap(g, z) {
    if (!z || nz(z.target) === null || nz(z.s) !== null || truthy(z.assisted) || truthy(z.scale) || ["new", "bodyweight"].includes(z.kind)) return z;
    const m = z.machine;
    if (m && m.kg === z.target) return z;
    const spec = L.machineFor(g, z.name);
    if (!spec) return z;
    const ideal = z.target;
    let s = L.snapKg(spec, ideal);
    const rng = z.range || [null, null], lo = nz(rng[0]), hi = nz(rng[1]);
    const last = get(z, "last_kg"), r = has(z, "reps") ? get(z, "reps") : get(z, "last_reps");
    let jumped = false, big = false;
    if (z.kind === "up" && last !== null && s <= last && hi && (r || 0) >= hi) {
      const nx = L.nextKg(spec, last, 1);
      if (nx !== null && nx > last && nx <= last * L.MACHINE_JUMP_MAX + 1e-6) { s = nx; jumped = true; }
      else if (nx !== null && nx > last) { s = last; big = true; }       // Coach C 18 Dec: a jump over 15% -> one more rep first
    }
    if (Math.abs(s - ideal) < 1e-6) return { ...z, machine: { ideal, kg: s, reps: 0 } };
    const gap = s < ideal ? ((ideal - s) / ideal) * 100 : 0.0;
    let extra = gap >= L.MACHINE_GAP_PCT ? Math.floor(gap / L.MACHINE_PCT_PER_REP + 0.5) : 0;
    const goal0 = z.rep_goal || z.rep_goal_fixed || lo;
    const goal = jumped ? lo : big ? Math.max(hi, r || 0) + 1 : goal0 !== null && goal0 !== undefined && hi ? Math.min(hi, goal0 + extra) : goal0;
    if (big) extra = 0;
    z = { ...z, target: s, machine: { ideal, kg: s, reps: extra } };
    if (z.hint === fmt(ideal)) z.hint = fmt(s);
    let aim = String(z.aim || "").split(`${fmt(ideal)} kg`).join(`${fmt(s)} kg`);
    if (truthy(z.guess)) {
      aim = aim.split(`× ${goal0} `).join(`× ${goal} `);
      z.guess = { ...z.guess, kg: s, reps: goal };
      z.rep_goal_fixed = goal;
    }
    z.aim = aim;
    if (goal !== null && goal !== undefined) z.rep_goal = goal;
    if (last !== null && goal !== null && goal !== undefined)
      z.trend = s > last ? "weight" : s === last ? (r && goal > r ? "reps" : null) : z.kind === "down" ? "down" : null;
    if (z.warmup && z.day === "heavy") z.warmup = `Warm-up: ${fmt(L.snapKg(spec, s * 0.5))} kg × 5, then ${fmt(L.snapKg(spec, s * 0.75))} kg × 3`;
    if (z.plateau === 1 && String(z.plateau_text || "").startsWith("Plus one back-off set at"))
      z.plateau_text = `Plus one back-off set at ${fmt(L.snapKg(spec, s * 0.9))} kg for the top of the range`;
    if (big) {
      const note = `Next weight up is a big jump: 1 more rep at ${fmt(s)} kg first`;
      Object.assign(z, { machine_note: note, aim: note, kind: "more" });
    } else if (extra || jumped) {
      const note = (/\bdb\b|dumbbell/i.test(z.name) ? `${fmt(ideal)} kg dumbbells aren't in your gym` : `${fmt(ideal)} kg isn't on this machine`) + `: ${fmt(s)} kg, aim for ${goal} reps`;
      z.machine_note = note;
      if (truthy(z.guess)) z.last = `${z.last || ""}. ${note}`.replace(/^[. ]+/, "");
      else {
        const pre = SNAP_PREFIX.find((p) => aim.startsWith(p + ":"));
        z.aim = pre ? `${pre} · ${note}` : note;
      }
    }
    return z;
  }

  // ---------------------------------------------------------------- the phone's targets
  const EXTRA_FIELDS = ["rest_s", "form", "scale", "display", "sets", "plateau", "plateau_text", "ramp", "ramp_text", "side_note", "weak", "guess", "machine", "machine_note"];
  const had_more = (g, name, before) => {                                 // chores_gym.had_more (Coach C 13 Dec)
    const lo = String(name || "").toLowerCase();
    for (const day of U.sorted(Object.keys(g.workouts || {}), null, true)) {
      if (before !== null && before !== undefined && day >= String(before)) continue;
      for (const e of (g.workouts[day] || {}).exercises || [])
        if (String(e.name || "").toLowerCase() === lo && truthy(e.sets)) return !!e.sets[e.sets.length - 1].more;
    }
    return false;
  };
  const MORE_NOTE = "Last time the last set had reps left. Today keep going until you can't do one more clean rep.";
  const extras_of = (z) => { const o = {}; for (const k of EXTRA_FIELDS) if (z[k] !== undefined && z[k] !== null) o[k] = z[k]; return o; };
  function targets(g, td, mode, ranges, light, only) {
    mode = mode === undefined ? null : mode;
    const before = {};
    for (const [k, v] of Object.entries(g.workouts)) if (k < td) before[k] = v;
    const h = history({ ...g, workouts: before });
    const presets = isDict(g.presets) ? g.presets : L.PRESETS;
    const names = {};
    for (const x of Object.values(h)) names[x.name.toLowerCase()] = x.name;
    const progs = Object.values(L.PROGRAMS);
    const extra = [];
    for (const p of progs) for (const ns of Object.values(p.presets)) extra.push(...ns);
    for (const p of progs) for (const sp of Object.keys(p.tail)) extra.push(...L.allTailNames(p, sp));
    for (const p of progs) for (const sets of Object.values(p.accessories)) for (const pair of sets) extra.push(...pair);
    for (const x of L.GRIPS) extra.push(`Assisted Pull-Up (${x})`);
    const lib = (typeof EXERCISES !== "undefined" ? EXERCISES : []).map((e) => e[0]);
    const all = [];
    for (const ns of Object.values(presets)) all.push(...(ns || []));
    all.push(...extra, ...lib);
    for (const n of all) if (!has(names, n.toLowerCase())) names[n.toLowerCase()] = n;
    const out = {};
    for (const [k, n] of U.items(names)) {
      if (only && !only.has(k)) continue;
      const z = machine_snap(g, load_zone(n, h[k], mode, ranges, light, h, td));
      out[k] = { name: n, kind: z.kind, aim: z.aim, last: z.last, target: get(z, "target"), range: z.range, day: get(z, "day"), effort: get(z, "effort"),
        rest: get(z, "rest"), warmup: get(z, "warmup"), ...extras_of(z), rep_goal: get(z, "rep_goal"), trend: get(z, "trend"),
        last_kg: get(z, "last_kg"), last_reps: get(z, "reps") };
      if (z.swap) out[k].swap = true;
      if (L.isUnilateral(n)) {                                            // spec §25: weaker side first; one line when the gap is real
        out[k].weak = L.weakSide(g, n, td);
        const sn = L.sideNote(g, n, td);
        if (sn) out[k].side_note = sn;
      }
      if (had_more(g, n, td)) out[k].more_note = MORE_NOTE;               // Coach C 13 Dec
      const hf = L.hurtFlag(g, n, td);                                    // spec 24: it hurt last time: hold at last time's weight, with a note
      if (hf) {
        const o = out[k];
        if (o.last_kg !== null) o.target = o.target === null ? o.last_kg : Math.min(o.target, o.last_kg);
        Object.assign(o, { kind: "hold", trend: null, hurt: true, hurt_note: L.hurtNote(hf) });
      }
    }
    return out;
  }

  // ---------------------------------------------------------------- finishers
  function finishers(g, td) {
    const mon = U.monday_of(td);
    let n = 0, total = 0;
    for (const [iso, w] of Object.entries(g.workouts)) {
      if (iso <= td && L.cleanCardio(w.cardio).some((c) => c.when === "end")) { total++; n += mon <= iso ? 1 : 0; }
    }
    let kcal = U.FIN_KCAL[total % U.FIN_KCAL.length];
    let level = kcal <= 50 ? 7 : 6;
    let gym = null;
    if (U.MODE.gym) {                                                       // Coach C (friend edition): one target, L.finisherGym; the 2 a week count starts the first full week
      const f = L.finisherGym(g, td), first = L.firstSession(g);
      kcal = f.kcal; level = f.level;
      gym = { counting: !!first && mon > U.monday_of(first) };
    }
    // Coach C 18 Dec: 2 short finishers in a row step the target down a level, 2 hits step it back (L.finisherShift)
    const base = kcal, sh = L.finisherShift(g, U.add_days(td, 1), base);
    kcal = sh.kcal;
    const bursts = n >= 1 && kcal >= 75;
    const zone = `Level ${level} → ${kcal} kcal` + (bursts ? ", 30 s at 8-9 every 2 min" : "");
    const text = `Finisher: Stairmaster level ${level} to ${kcal} kcal` + (bursts ? ", with 30 s at level 8-9 every 2 min" : "");
    return { done: n, goal: U.FINISHERS, behind: n < U.FINISHERS, zone, text, kcal, level, bursts, base_kcal: base, shift: sh.shift, shift_line: sh.line, ...(gym || {}) };
  }
  const INTERVALS_FROM = "2027-01-07", FIN_SHORT_LINE = "Finisher today: one of your shorter sessions";
  const isnum = (x) => typeof x === "number";
  function finisher_slots(sessions, done, goal, intervals) {
    goal = goal === undefined ? U.FINISHERS : goal;
    const need = Math.max(0, Math.trunc(goal || 0) - Math.trunc(done || 0));
    const ok = sessions.filter((x) => !x.before_legs);
    const pick = U.sorted(ok, (x) => [x.legs ? 1 : 0, isnum(x.minutes) ? x.minutes : 999, x.day]).slice(0, need);
    let inter = null;
    if (intervals && pick.length) inter = U.minBy(pick, (x) => [isnum(x.minutes) ? x.minutes : 999, x.day]).day;
    return { days: U.sorted(pick.map((x) => x.day)), interval: inter };
  }
  const is_legs = (groups) => (groups || []).includes("legs");

  // ---------------------------------------------------------------- session length (chores_sessions.py)
  const SET_S = { compound: 40, isolation: 50, assisted: 35 }, CHANGEOVER_MIN = 2, START_MIN = 3, HEAVY_RAMP_MIN = 3, BURST_MIN = 2;
  const CARDIO_DEFAULT_MIN = { 50: 5, 75: 7, 100: 10 };
  const is_one_side = (name) => { const n = String(name || "").toLowerCase(); return n.endsWith(" (one arm)") || n.endsWith(" (one leg)"); };
  function set_seconds(name, kind, scale) {
    const s = is_assisted(name) || scale || kind === "bodyweight" || is_reps_first(name) ? SET_S.assisted : is_isolation(name) ? SET_S.isolation : SET_S.compound;
    return is_one_side(name) ? s * 2 : s;
  }
  const _round5 = (m) => Math.trunc(m / 5 + 0.5) * 5;
  function cardio_pace(g) {
    let mins = 0, kcal = 0, n = 0;
    for (const w of Object.values((g || {}).workouts || {})) {
      for (const c of (w && Array.isArray(w.cardio) ? w.cardio : [])) {
        if (!isDict(c)) continue;
        const m = c.minutes !== undefined ? c.minutes : c.min, k = c.kcal;
        if (isnum(m) && isnum(k) && m > 0 && k > 0) { mins += m; kcal += k; n++; }
      }
    }
    return n >= 3 ? mins / kcal : null;
  }
  const cardio_minutes = (kcal, pace) => (pace ? kcal * pace : has(CARDIO_DEFAULT_MIN, kcal) ? CARDIO_DEFAULT_MIN[kcal] : Math.trunc(kcal / 10));
  function estimate_minutes(items, finisher, g, usual, warmup_kcal) {
    const pace = cardio_pace(g);
    let work = 0, rst = 0, change = 0, ramp = 0;
    for (const x of items) {
      const n = x.sets || (x.kind === "easy" ? 2 : 3), day = get(x, "day");
      work += n * set_seconds(x.name, get(x, "kind"), get(x, "scale"));
      rst += (n - 1) * rest_s(x.name, day);
      change += CHANGEOVER_MIN * 60;
      if (day === "heavy" && lift_key(x.name)) ramp += HEAVY_RAMP_MIN * 60;
    }
    const warm = cardio_minutes(warmup_kcal || U.WARMUP_KCAL, pace);
    let fin = 0;
    if (finisher && finisher.kcal) fin = cardio_minutes(Math.trunc(finisher.kcal), pace) + (finisher.bursts ? BURST_MIN : 0);
    const total = (work + rst + change + ramp) / 60 + warm + fin + START_MIN;
    const mins = Math.max(5, _round5(total));
    let u = 0;
    if (usual) { const x = Number(usual); u = Number.isFinite(x) ? Math.trunc(x) : 0; }
    const over = u && mins - u > 10 ? `About ${_round5(mins - u)} min longer than your usual ${u}.` : null;
    return { minutes: mins, text: `About ${mins} min, rest included`, over_text: over,
      parts: { work: pyRound(work / 60, 2), rest: pyRound(rst / 60, 2), changeover: pyRound(change / 60, 2), ramp: pyRound(ramp / 60, 2),
        warmup: pyRound(warm, 1), finisher: pyRound(fin, 1), start: START_MIN } };
  }
  function estimate_for(g, ns, items, fin) {
    items = items !== null && items !== undefined ? items : ns.items || [];
    if (!items.length) return null;
    const due = ns.finisher || ((fin || {}).behind && (!has(fin || {}, "slots") || (fin.slots || []).includes(ns.when)));
    let f = null;
    if (due && fin && fin.kcal) {
      const b = ns.finisher_bursts;
      f = { kcal: fin.kcal, bursts: ns.ramp ? false : typeof b === "boolean" ? b : !!fin.bursts };
    }
    return estimate_minutes(items, f, g, (g || {}).minutes);
  }

  // ---------------------------------------------------------------- to failure (Coach C 15 Dec)
  // The last set of every isolation lift goes to failure (effort / effort_cue say so); set styles are capped on the phone
  // (logic.js sessionStyles) and the lift with a style has no failure set. See chores_coach.py.
  const FAIL_TEXT = /to failure/i, NOT_FAIL_TEXT = /never to failure|short of failure|not to failure/i;
  const fail_text = (t) => !!t && FAIL_TEXT.test(t) && !NOT_FAIL_TEXT.test(t);

  // ---------------------------------------------------------------- next session
  function preferred_twin(g, name, before) {                             // cable or Z-bar: whichever was done last (chores_gym.preferred_twin; not logic.js preferredName, which also does one arm / one leg)
    const tw = L.twinOf(name);
    if (!tw) return name;
    const a = L.lastWeight(g, name, before), b = L.lastWeight(g, tw, before);
    return b && (!a || b.date > a.date) ? tw : name;
  }
  function next_session(g, td, planned, mode, finisher, ranges, light, only) {
    planned = planned || [];
    mode = mode === undefined ? null : mode;
    finisher = finisher === undefined ? null : finisher;
    const splits = g.splits;
    const days = U.sorted(planned.filter((x) => !has(g.sessions, x) && x >= td));
    let i, when;
    if (only) { i = only[1]; when = only[0]; }
    else if (days.length) { i = L.planSplits(g, days)[days[0]]; if (i === undefined) i = -1; when = days[0]; }
    else { i = L.nextSplit(g, td); when = null; }
    if (!(0 <= i && i < splits.length)) return { name: null, when: null, when_label: null, items: [], source: "none", finisher: null };
    let sp = splits[i];
    const on = when || td;
    light = !!light && (when === null || when <= td);
    const prog = L.program(g);
    const pair = only ? null : L.catchUp(g, on);
    if (pair) {                                                           // catch-up: two overdue split days pulled into one 4-exercise session
      const [a, b] = pair.map((k) => splits[k]);
      sp = { name: `${a.name} + ${b.name}`, groups: L.GROUPS.filter((x) => a.groups.concat(b.groups).includes(x)) };
      const names = L.mergedNames(g, pair, on);
      const h = history(g);
      return { name: sp.name, groups: sp.groups, when, when_label: when ? U.day_short(when, td) : "Next visit",
        items: names.map((n) => machine_snap(g, load_zone(n, h[n.toLowerCase()], mode, ranges, light, h, td))), source: "catch-up", finisher, primer: "", program: prog.name, catch_up: true };
    }
    const back = L.easeBack(g, on);
    if (back && mode === null) mode = "easy";                             // the first session after a sick / sore week: easy
    const names = L.sessionNames(g, sp, on).map((n) => preferred_twin(g, n, on));
    let source = names.length ? "preset" : "none";
    if (!((prog.accessories || {})[sp.name] || []).length) {              // no A/B rotation (the original program): add what you did last time
      for (const e of L.lastExercises(g, sp.groups, U.add_days(td, 1))) {
        if (!names.some((n) => n.toLowerCase() === e.name.toLowerCase())) {
          names.push(e.name);
          if (source === "none") source = "last";
        }
      }
    }
    const h = history(g);
    const items = names.map((n) => machine_snap(g, load_zone(n, h[n.toLowerCase()], mode, ranges, light && !back, h, td)));
    if (back) for (const x of items) for (const k of ["aim", "effort"]) if (typeof x[k] === "string") x[k] = x[k].split("Easy week:").join("First session back:");
    return { name: sp.name, groups: sp.groups, when, when_label: when ? U.day_short(when, td) : "Next visit", items, source, finisher,
      primer: L.primer(g, sp), program: prog.name, ease_back: back };
  }
  function week_sessions(g, td, planned, nxt) {
    const days = U.sorted((planned || []).filter((x) => !has(g.sessions, x) && x >= td));
    const plan = days.length ? L.planSplits(g, days) : {};
    const first = nxt.when;
    const sun = U.add_days(U.monday_of(first || td), 6);
    const groups = {};
    for (const x of days) {
      const i = has(plan, x) ? plan[x] : -1;
      if (first === x && truthy(nxt.groups)) groups[x] = nxt.groups;
      else if (0 <= i && i < g.splits.length) groups[x] = g.splits[i].groups;
    }
    const out = [];
    for (const x of days) {
      if (x > sun || !has(groups, x)) continue;
      let ns;
      if (first === x) ns = nxt;
      else { try { ns = next_session(g, td, days, null, null, null, false, [x, plan[x]]); if (plan[x] === undefined) throw new Error("plan"); } catch (e) { ns = { items: [] }; } }
      let est;
      try { est = estimate_for(g, { ...ns, finisher: null }, null, null); } catch (e) { est = null; }
      const nd = U.add_days(x, 1);
      out.push({ day: x, minutes: est ? est.minutes : null, legs: is_legs(groups[x]), before_legs: has(groups, nd) && is_legs(groups[nd]) && !is_legs(groups[x]) });
    }
    return out;
  }
  const visits = (g, start, end) => g.done.filter((x) => start <= x && x <= end).length;

  // ================================================================ PART 2: minimal pieces the targets depend on
  // (ramp, away, plateau, easy week, volume, pace, phase). WP2b / WP2c own these; see the note at the top of the file.
  const RAMP_MIN = 10, BACK_DAYS = 14, CREATINE_QUIET = 28, CREATINE_FIT = 21;
  const AWAY_NOTE = "You're away. Nothing to do. Your strength holds for about three weeks.";
  const KEEPALIVE_LINE = "One short session a week is enough to keep your strength while you're away.";
  const WELCOME_BACK = "Welcome back. Lighter on purpose today: strength comes back fast, soreness comes first.";
  const INJURED_LINE = "Tell Coach C what was hurt before you load it.";
  const CREATINE_TEXT = "Settling in: creatine adds about a kilo of water, so the scale isn't telling the truth for a few weeks.";
  const dsub = (a, b) => U.days_between(b, a);                            // (a - b).days

  function ramp_steps(gap, why) {
    if (gap < RAMP_MIN) return [];
    const steps = gap <= 20 ? [[0.0, 2, 3]] : gap <= 41 ? [[-0.10, 2, 3], [-0.05, 3, 2]] : gap <= 90 ? [[-0.20, 2, 3], [-0.10, 3, 2], [-0.05, 3, 2]] : [[-0.30, 2, 3]];
    return why === "sick" ? [steps[0]].concat(steps) : steps;
  }
  function _split_of(g, iso) {
    const grp = (g.sessions || {})[iso] || [];
    for (const sp of g.splits || []) if (grp.includes(sp.name) || (sp.groups.length && grp.includes(sp.groups[0]))) return sp.name;
    return null;
  }
  function _gap_why(g, a, b) {
    const pers = (g.breaks || []).concat(g.away ? [g.away] : []).filter((x) => x.from > a && (b === null || x.from < b));
    return pers.length ? pers[pers.length - 1].why : null;
  }
  const stepInfo = (steps, k, gap, why) => ({ step: k + 1, of: steps.length, load: steps[k][0], sets: steps[k][1], short: steps[k][2], gap, why, fast: gap > 90 });
  function ramp_map(g, td) {
    const done = U.sorted((g.done || []).filter((x) => x <= td));
    const days = {};
    let nxt = {}, ret = null;
    const gaps = [];
    for (let i = 0; i + 1 < done.length; i++) if (U.days_between(done[i], done[i + 1]) >= RAMP_MIN) gaps.push([done[i], done[i + 1]]);
    gaps.forEach(([a, b], gi) => {
      const gap = U.days_between(a, b), why = _gap_why(g, a, b);
      const steps = ramp_steps(gap, why);
      const until = gi + 1 < gaps.length ? gaps[gi + 1][0] : "9999";
      ret = { date: b, gap, why };
      const per = new Map();
      for (const iso of done.filter((x) => b <= x && x <= until)) {
        const sp = _split_of(g, iso);
        const [k, rep_] = per.has(sp) ? per.get(sp) : [0, false];
        if (k >= steps.length) continue;
        days[iso] = stepInfo(steps, k, gap, why);
        const bad = ["tired", "unwell"].includes(early_check(g.workouts[iso] || {}));
        per.set(sp, bad && !rep_ ? [k, true] : [k + 1, false]);
      }
      if (gi === gaps.length - 1) {
        for (const s of g.splits || []) {
          const [k] = per.has(s.name) ? per.get(s.name) : [0, false];
          if (k < steps.length) nxt[s.name] = stepInfo(steps, k, gap, why);
        }
      }
    });
    if (done.length && dsub(td, done[done.length - 1]) >= RAMP_MIN) {     // the coming return: every split starts at step 1
      const gap = dsub(td, done[done.length - 1]), why = _gap_why(g, done[done.length - 1], null);
      const steps = ramp_steps(gap, why);
      nxt = {};
      for (const s of g.splits || []) nxt[s.name] = stepInfo(steps, 0, gap, why);
      ret = { date: null, gap, why };
    }
    return { days, next: nxt, return: ret };
  }
  const ramp_day = (g, d) => has(ramp_map(g, d).days, d);
  const back_from_break = (g, td) => { const r = ramp_map(g, td).return; return !!(r && r.date && r.gap >= 21 && 0 <= dsub(td, r.date) && dsub(td, r.date) < BACK_DAYS); };
  function apply_ramp(z, step, bw) {
    if (!step) return z;
    z = { ...z, ramp: step.step, sets: step.sets, style: null };
    const name = z.name, ld = step.load, short_ = step.short;
    z.effort = `Stop ${short_} reps short`;
    z.cue = `Stop ${short_} reps short: lighter on purpose`;
    if (U.UNDULATE.has(lift_key(name)) && z.day) {
      const [lo, hi] = (U.DAY_RANGES[lift_key(name)] || [U.HEAVY_RANGE, U.LIGHT_RANGE])[1];
      Object.assign(z, { day: "light", range: [lo, hi], warmup: null });
    }
    const lo = (z.range || [null])[0];
    if (nz(z.s_last) !== null) {                                          // assisted scale
      let v = z.s_last + (ld * (bw || 0) || 0);
      if (ld) v = Math.min(z.s_last, v < 0 ? pyRound(v / U.ASSIST_STEP) * U.ASSIST_STEP : Math.floor(v / U.ADDED_STEP) * U.ADDED_STEP);
      const [lab, kg] = scale_words(v);
      Object.assign(z, { s: v, target: kg, scale: lab, assisted: lab === "assist", hint: scale_text(v), display: L.scaleName(name, v),
        aim: `Back from a break: ${scale_text(v)}, ${step.sets} sets`, kind: ld === 0 ? "hold" : "down", rep_goal: lo, trend: null });
    } else if (nz(z.last_kg) !== null && !["bodyweight", "new"].includes(z.kind)) {
      const t = ld ? plate(name, z.last_kg * (1 + ld)) : z.last_kg;
      Object.assign(z, { target: t, aim: `Back from a break: ${fmt(t)} kg, ${step.sets} sets`, hint: `${fmt(t)}`, kind: ld === 0 ? "hold" : "down", rep_goal: lo, trend: null });
    } else z.aim = (z.aim || "") + ` · ${step.sets} sets`;
    z.ramp_text = `Session ${step.step} of ${step.of} back` + (ld ? `: ${pyRound(-ld * 100)}% lighter` : ": same weights") + `, ${step.sets} sets, stop ${short_} short`;
    return z;
  }
  function away_info(g, td) {
    const a = L.awayNow(g, td);
    const out = { active: !!a, why: a ? a.why : null, from: a ? a.from : null, to: a ? nz(a.to) : null, note: a ? AWAY_NOTE : null, keepalive: null, ask: a ? null : L.awayAsk(g, td) };
    if (a && a.why === "holiday") {
      const mon = U.monday_of(td);
      const done_week = g.done.some((x) => mon <= x && x <= td && truthy(((g.workouts[x] || {}).keepalive)));
      out.keepalive = { line: KEEPALIVE_LINE, lifts: P().keepalive_lifts.slice(), sets: 2, short: 2, done_this_week: done_week };
    }
    return out;
  }
  // ---- plateau ladder (spec §17)
  const PLATEAU_STEPS = [3, 5, 8], PLATEAU_CUT_NOTE = "Holding your strength while getting lighter is progress.";
  const PLATEAU_SHIFT = { main: [4, 6], incline: [8, 10], acc: [6, 8], iso: [8, 12] };
  function _beats(a, b) {
    const ka = has(a, "s") ? a.s : a.kg, kb = has(b, "s") ? b.s : b.kg;
    if (nz(ka) === null || nz(kb) === null) return (a.reps || 0) > (b.reps || 0) && ka === kb;
    if (ka !== kb) return ka > kb;
    return (a.reps || 0) > (b.reps || 0);
  }
  function _skip_day(g, st, x) {
    const frm = U.d((st || {}).easy_from || "");
    const w = g.workouts[x] || {};
    return w.check === "unwell" || !!(frm && frm <= x && x < U.add_days(frm, 7)) || !!L.easeBack(g, x) || ramp_day(g, x) || !!w.keepalive;
  }
  function flat_streak(g, st, name, h) {
    const n0 = name.toLowerCase();
    let log = [];
    for (const [k, x] of Object.entries(h)) if (k === n0 || (k.startsWith(n0 + " (") && !k.includes("one arm") && !k.includes("one leg"))) log.push(...x.log);
    log = U.sorted(log, (y) => y.date);
    const after = (((st.plateau_reset || {})[n0]) || {}).after || "";
    log = log.filter((y) => y.date > after && !_skip_day(g, st, y.date) && early_check(g.workouts[y.date] || {}) !== "tired");
    if (!log.length) return [0, null];
    const main = U.UNDULATE.has(lift_key(name));
    const m = main ? est_max(log) : null;
    const cut = main ? (U.DAY_RANGES[lift_key(name)] || [0, 0, 0, 0, 7])[4] : 7;
    let n = 0;
    for (let i = log.length - 1; i >= 0; i--) {
      const x = log[i], kind = main ? day_type(x, m, cut) : null;
      let prev = null;
      for (let j = i - 1; j >= 0; j--) if (!main || day_type(log[j], m, cut) === kind) { prev = log[j]; break; }
      if (prev === null || _beats(x, prev)) break;
      n++;
    }
    return [n, log[log.length - 1].date];
  }
  function plateau(g, st, td, pc, ph) {
    const presets = isDict(g.presets) ? g.presets : L.PRESETS;
    if ((g.program || "coach") === "og") return { lifts: {}, note: null };
    const wk = {};
    for (const [k, v] of Object.entries(g.workouts)) if (k < td) wk[k] = v;
    const h = history({ ...g, workouts: wk });
    const resets = { ...(st.plateau_reset || {}) };
    const cutting = ph.id === "cut" && (pc.rate || 0) >= U.PACE_LO && !["checking", "early", "none"].includes(pc.verdict);
    const out = {};
    let held = false;
    for (const sp of g.splits || []) {
      const cands = [];
      for (const n of presets[sp.name] || []) {
        const k = n.toLowerCase();
        const r = resets[k] || {};
        if (r.after && !r.applied) {                                      // a reset waits for its session
          if (Object.values(h).some((x) => x.name.toLowerCase() === k && x.log.some((y) => y.date > r.after))) resets[k] = { ...r, applied: true };
          else { out[k] = { name: n, step: 3, flat: null, split: sp.name }; continue; }
        }
        const [flat, last] = flat_streak(g, { ...st, plateau_reset: resets }, n, h);
        if (flat < PLATEAU_STEPS[0]) continue;
        if (cutting) { held = true; continue; }                           // the cut is working and strength holds: no plateau
        if (flat >= PLATEAU_STEPS[2]) { resets[k] = { after: last, applied: false }; out[k] = { name: n, step: 3, flat, split: sp.name }; continue; }
        cands.push([flat, n]);
      }
      if (cands.length) {
        const [flat, n] = U.maxBy(cands);
        out[n.toLowerCase()] = { name: n, step: flat < PLATEAU_STEPS[1] ? 1 : 2, flat, split: sp.name };
      }
    }
    st.plateau_reset = resets;
    let note = null;
    if (held) {
      let seen = U.d(st.plateau_cut_note || "");
      if (!seen) { st.plateau_cut_note = td; seen = td; }
      note = dsub(td, seen) < 7 ? PLATEAU_CUT_NOTE : null;
    } else delete st.plateau_cut_note;
    return { lifts: out, note };
  }
  function apply_plateau(z, info) {
    if (!info || ["easy", "new", "bodyweight"].includes(z.kind) || z.slide) return z;
    const name = z.name, step = info.step;
    z = { ...z, plateau: step };
    let kg = get(z, "target");
    if (step === 1) {
      z.sets = 4;
      z.plateau_text = lift_key(name) && kg ? `Plus one back-off set at ${fmt(plate(name, kg * 0.9))} kg for the top of the range` : "One extra set today: the lift has been flat for a while";
    } else if (step === 2) {
      const n = name.toLowerCase();
      const key = n.includes("incline bench") ? "incline" : U.UNDULATE.has(lift_key(name)) ? "main" : is_isolation(name) ? "iso" : "acc";
      if (key === "main" && z.day !== "heavy") return z;                  // light day unchanged
      const [lo, hi] = PLATEAU_SHIFT[key];
      z.range = [lo, hi];
      if (nz(z.s) !== null) kg = null;                                    // assisted scale: only the range moves
      else if (kg && z.max) kg = plate(name, z.max / (1 + hi / 30));
      else if (kg && ["acc", "iso", "main"].includes(key)) kg = plate(name, kg + step_for(name, kg));
      else if (kg && key === "incline") kg = plate(name, kg * 0.9);
      if (kg) Object.assign(z, { target: kg, aim: `New range: ${fmt(kg)} kg, ${lo}-${hi} reps`, hint: `${fmt(kg)}`, rep_goal: lo, trend: null });
      z.plateau_text = `${lo}-${hi} reps for 3 sessions to break the pattern`;
    } else if (step === 3 && kg) {
      const t = plate(name, (z.last_kg || kg) * U.RESET_PCT);
      Object.assign(z, { kind: "down", target: t, aim: `Reset: ${fmt(t)} kg, then build back up`, hint: `${fmt(t)}`,
        last: "Flat for 8 sessions; a lighter reset and building back usually beats grinding", rep_goal: null });
      z.plateau_text = "Reset 10% lighter, then build back up";
    }
    return z;
  }
  // ---- easy week, slow the cut, pulse
  function rep_drops(g, iso) {
    const out = [];
    for (const h of Object.values(history(g))) {
      const log = h.log.filter((x) => x.date <= iso);
      if (log.length >= 2 && log[log.length - 1].date === iso) {
        const a = log[log.length - 2], b = log[log.length - 1];
        if (a.kg === b.kg && a.reps && b.reps && b.reps <= a.reps - 2) out.push(h.name);
      }
    }
    return U.sorted(out);
  }
  function slipping(g, td, days) {
    const cut_ = U.add_days(td, -(days || 21)), out = [];
    for (const h of Object.values(history(g))) {
      if (!lift_key(h.name)) continue;
      const log = h.log.filter((x) => x.kg !== null);
      if (log.length < 2 || log[log.length - 1].date < cut_) continue;
      const a = log[log.length - 2], b = log[log.length - 1];
      const fewer = a.kg === b.kg && a.reps && b.reps && b.reps < a.reps;
      if (b.kg < a.kg || fewer) out.push(h.name);
    }
    return U.sorted(out);
  }
  function stalled_lifts(g, after) {
    after = after || "";
    const out = [];
    for (const h of Object.values(history(g))) {
      if (!lift_key(h.name)) continue;
      const s = series(h).filter((x) => x[0] > after);
      if (s.length >= 3 && s[s.length - 1][1] <= s[s.length - 3][1] && s[s.length - 2][1] <= s[s.length - 3][1]) out.push(h.name);
    }
    return U.sorted(out);
  }
  const _vs_baseline = (pts, td) => [pts.filter(([x]) => { const n = dsub(td, x); return 0 <= n && n < 7; }).map((p) => p[1]),
    pts.filter(([x]) => { const n = dsub(td, x); return 7 <= n && n < 35; }).map((p) => p[1])];
  function hrv_low(days, td) {
    const pts = U.sorted(Object.entries(days || {}).filter(([k, v]) => U.d(k) && isDict(v) && typeof v.hrv === "number").map(([k, v]) => [k, v.hrv]), (p) => p[0]);
    if (!pts.length) return null;
    const [now, base] = _vs_baseline(pts, td);
    return now.length >= 3 && base.length >= 5 && U.sum(now) / now.length < U.sum(base) / base.length;
  }
  function pulse(st, td, days) {
    const pts = U.sorted(Object.entries(st.pulse || {}).filter(([k]) => U.d(k)), (p) => p[0]);
    const [now, base] = _vs_baseline(pts, td);
    const out = { avg: now.length ? pyRound(U.sum(now) / now.length) : null, base: base.length >= 5 ? pyRound(U.sum(base) / base.length) : null, up: false, high: false };
    if (out.avg !== null && out.base !== null && now.length >= 3) {
      out.high = U.sum(now) / now.length - U.sum(base) / base.length >= U.PULSE_UP;
      const low = hrv_low(days, td);
      out.up = out.high && (low === null || low);
    }
    return out;
  }
  function easy_week(g, st, td, days) {
    const frm = U.d(st.easy_from || "");
    if (frm && td < U.add_days(frm, U.EASY_DAYS))
      return { active: true, from: frm, until: U.add_days(frm, U.EASY_DAYS - 1), reasons: st.easy_reasons || [], start_now: false };
    const after = frm ? U.add_days(frm, U.EASY_DAYS - 1) : "";
    let score = 0;
    const reasons = [];
    const checks = U.sorted(Object.keys(g.workouts)).filter((k) => k > after && ["fresh", "ok", "tired", "unwell"].includes(early_check(g.workouts[k]))).map((k) => early_check(g.workouts[k])).slice(-3);
    const tired = checks.filter((c) => c === "tired").length + checks.filter((c) => c === "unwell").length;
    if (tired >= 2) { score += 2; reasons.push(`tired at the start of ${tired} of your last ${checks.length} sessions`); }
    else if (tired === 1 && checks.length && checks[checks.length - 1] === "tired") score += 1;
    const stall = stalled_lifts(g, after);
    if (stall.length) {
      score += 2;
      reasons.push(stall.length === 1 ? `${nice(stall[0])} hasn't moved in 3 sessions` : `${stall.length} main lifts haven't moved in 3 sessions`);
    }
    const pl = pulse(st, td, days);
    if (pl.up) { score += 1; reasons.push(`resting pulse ${pl.avg} vs your usual ${pl.base}`); }
    const ks = Object.keys(g.workouts).filter((k) => k > after);
    const last = ks.length ? U.maxBy(ks) : null;
    if (last) {
      const drops = rep_drops(g, last);
      if (drops.length) {
        score += drops.length === 1 ? 1 : 2;
        reasons.push(drops.length === 1 ? `fewer reps at the same weight on ${nice(drops[0])}` : `fewer reps at the same weight on ${drops.length} lifts`);
      }
    }
    const lifts_stuck = !!stall.length || !!(last && rep_drops(g, last).length);
    const on = tired >= 2 && lifts_stuck;
    return { active: on, from: on ? td : null, until: on ? U.add_days(td, U.EASY_DAYS - 1) : null, reasons, start_now: on };
  }
  function slow_the_cut(g, pc, td) {
    const slip = slipping(g, td);
    return { active: !!slip.length && nz(pc.rate) !== null && pc.rate > U.CUT_FAST, lifts: slip };
  }
  const ASK_TEXT = { sleep: "Short on sleep", stress: "Work / stress", sore: "Sore or something aches", food: "Low energy / not eating enough", unsure: "Not sure" };
  const ASK_REPLY = { sleep: "Tired days hold the weights; 7+ hours makes the cut take fat, not muscle.",
    stress: "Next session is an easy one: same weights, half the sets.",
    sore: "Next session is an easy one: same weights, half the sets. If one spot keeps aching, swap that exercise.",
    food: "Eat at maintenance for a week; loads hold while you refuel.", unsure: "Noted. If it keeps up, an easy week comes automatically." };
  function ask_effect(g, td) {
    const asks = g.asks || {};
    const es = Object.entries(asks);
    if (!es.length) return null;
    const [, v] = U.maxBy(es, (kv) => kv[1].on);
    const on = U.d(v.on);
    if (!on || dsub(td, on) > 14) return null;
    const a = v.a;
    const done_since = (g.done || []).some((x) => v.on <= x && x < td);
    return { answer: a, on: v.on, ease: ["stress", "sore"].includes(a) && !done_since, hold: a === "food" && dsub(td, on) < 7, reply: ASK_REPLY[a], label: ASK_TEXT[a] };
  }
  // ---- volume: sets per muscle, and the weekly extra set
  const VOL_MIN = 6, VOL_SHARE = 0.7;
  function week_sets(g, mon, st) {
    const out = {};
    const frm = U.d((st || {}).easy_from || "");
    for (let k = 0; k < 7; k++) {
      const x = U.add_days(mon, k), w = g.workouts[x];
      if (!w || w.check === "unwell" || (frm && frm <= x && x < U.add_days(frm, 7)) || L.easeBack(g, x) || ramp_day(g, x)) continue;
      for (const raw of w.exercises || []) {
        const e = L.cleanExercise(raw);
        if (!e || !e.done) continue;
        const n = (e.sets || []).length || 3;
        for (const [m, f] of Object.entries(U.muscles_of(e.name))) out[m] = (out[m] || 0) + n * f;
      }
    }
    return out;
  }
  function plan_sets(g) {
    const p = L.program(g), out = {};
    const add = (name, share) => { for (const [m, f] of Object.entries(U.muscles_of(name))) out[m] = (out[m] || 0) + 3 * f * share; };
    for (const sp of g.splits || []) {
      for (const n of p.presets[sp.name] || []) add(n, 1);
      const acc = p.accessories[sp.name] || [];
      for (const pair of acc) for (const n of pair) add(n, 1 / acc.length);
      for (const x of p.tail[sp.name] || []) for (const n of Array.isArray(x) ? x : [x]) add(n, Array.isArray(x) ? 1 / x.length : 1);
    }
    return out;
  }
  function volume(g, st, td) {
    const mon = U.monday_of(td);
    const w1 = U.add_days(mon, -7), w2 = U.add_days(mon, -14);
    const a = week_sets(g, w1, st), b = week_sets(g, w2, st), plan = plan_sets(g);
    const keys = U.TRACKED.concat(["forearms", "abs"]);
    const r1 = (o) => Object.fromEntries(keys.map((m) => [m, pyRound(o[m] || 0, 1)]));
    const out = { week: w1, last: r1(a), plan: r1(plan), flag: null };
    if (visits(g, mon, td) >= 1) {
      out.show = { week: mon, end: td, which: "this", partial: td < U.add_days(mon, 6), sets: r1(week_sets(g, mon, st)) };
    } else out.show = { week: w1, end: U.add_days(w1, 6), which: "last", partial: false, sets: { ...out.last } };
    const trained = [w1, w2].map((x) => visits(g, x, U.add_days(x, 6)));
    const whys = [w1, w2, mon].map((x) => L.weekWhy((g.short_why || {})[x]));
    if ((g.program || "coach") === "og" || Math.min(...trained) < 1 || whys.some((x) => ["sick", "hurt", "sore"].includes(x))) return out;
    const low = [];
    for (const m of U.TRACKED) {
      const avg = ((a[m] || 0) + (b[m] || 0)) / 2, pl = plan[m] || 0;
      if (pl && avg < VOL_MIN && avg < VOL_SHARE * pl) low.push([pl - avg, m, avg, pl]);
    }
    if (low.length) {
      const [, m, avg, pl] = U.maxBy(low);
      out.flag = { muscle: m, avg: pyRound(avg, 1), last: pyRound(a[m] || 0, 1), plan: pyRound(pl, 1) };
    }
    return out;
  }
  function extra_set(g, td, vol, items) {
    const f = (vol || {}).flag;
    if (!f) return null;
    const mon = U.monday_of(td);
    for (const x of items) {
      const n = x.name;
      if (lift_key(n) || U.muscles_of(n)[f.muscle] !== 1) continue;
      const done = Object.entries(g.workouts).some(([k, w]) => mon <= k && k < td && (w.exercises || []).some((r) => {
        const e = L.cleanExercise(r);
        return e && e.done && e.name.toLowerCase() === n.toLowerCase() && (e.sets || []).length >= 4;
      }));
      return done ? null : n;
    }
    return null;
  }
  // ---- weight pace and phase (the cut call feeds slow_the_cut, the plateau ladder and the ramp)
  const FIT_DAYS = 21, FIT_MIN = 8, FIT_SPAN = 14, OUTLIER_KG = 1.5, STALL_RATE = 0.15, CALL_HOLD = 7, PHASE_DAYS = 14;
  function clean_weigh_ins(pts) {
    const out = [];
    for (const [d, v] of pts) {
      const near = U.sorted(pts.filter(([e]) => Math.abs(dsub(e, d)) <= 3).map((p) => p[1]));
      const med = near.length % 2 ? near[Math.floor(near.length / 2)] : (near[near.length / 2 - 1] + near[near.length / 2]) / 2;
      if (near.length < 3 || Math.abs(v - med) <= OUTLIER_KG) out.push([d, v]);
    }
    return out;
  }
  function _slope(pts) {
    const xs = pts.map(([x]) => U.days_between(pts[0][0], x)), ys = pts.map((p) => p[1]);
    const mx = U.sum(xs) / xs.length, my = U.sum(ys) / ys.length;
    const vr = U.sum(xs.map((x) => (x - mx) ** 2));
    return vr ? U.sum(xs.map((x, i) => (x - mx) * (ys[i] - my))) / vr : 0.0;
  }
  function pace_call(rate) {
    if (rate === null) return null;
    if (rate > U.PACE_FAST) return "fast";
    if (rate >= U.PACE_LO) return "on";
    return rate >= STALL_RATE ? "slow" : "stalled";
  }
  function pace(g, goal, td, st, since) {
    const raw = weigh_ins(g).filter((p) => p[0] <= td);
    let pts = clean_weigh_ins(raw);
    const last7 = pts.filter(([d]) => { const n = dsub(td, d); return 0 <= n && n < 7; }).map((p) => p[1]);
    if (since) pts = pts.filter((p) => p[0] >= since);
    const few = last7.length < 3;
    const latest = !few ? U.sum(last7) / last7.length : pts.length ? pts[pts.length - 1][1] : raw.length ? raw[raw.length - 1][1] : null;
    const out = { verdict: "none", tone: null, rate: null, projected: null, projected_label: null, ref: null, latest: latest !== null ? pyRound(latest, 1) : null,
      latest_date: raw.length ? (pts.length ? pts : raw)[(pts.length ? pts : raw).length - 1][0] : null, goal, to_go: latest !== null ? pyRound(latest - goal, 1) : null,
      latest_raw: raw.length ? raw[raw.length - 1][1] : null, few: few && !!raw.length, n: 0, averaged: !few };
    if (latest === null) { Object.assign(out, { title: "Weigh in to start", text: "One weigh-in a week is all the coach needs." }); return out; }
    const last = out.latest;
    if (last <= goal + 0.2) {
      Object.assign(out, { verdict: "goal", tone: "ok", title: `At ${fmt(goal)} kg`, text: "You're at your target weight: eat to hold it and keep pushing the lifts." });
      return out;
    }
    const win = pts.filter((p) => { const n = dsub(td, p[0]); return 0 <= n && n < FIT_DAYS; });
    out.n = win.length;
    const span = win.length ? U.days_between(win[0][0], win[win.length - 1][0]) : 0;
    if (win.length < FIT_MIN || span < FIT_SPAN) {
      Object.assign(out, { verdict: "early", title: "Pace shows soon",
        text: `${fmt(last)} kg${few ? " (few weigh-ins this week)" : ""}. The pace needs ${FIT_MIN} weigh-ins over 2 weeks (${win.length} so far in the last 3 weeks); daily scale syncs get there fastest.` });
      return out;
    }
    const rate = pyRound(-_slope(win) * 7, 2);
    out.rate = rate;
    const ref = U.minBy(win, (p) => Math.abs(dsub(td, p[0]) - 21));
    out.ref = { date: ref[0], kg: ref[1] };
    if (rate > 0.05) {
      const x = U.add_days(td, pyRound((last - goal) / rate * 7));
      out.projected = x;
      out.projected_label = U.around_month(x, td);
    }
    const basis = `over the last 3 weeks (${win.length} weigh-ins)`;
    let call = pace_call(rate);
    if (st !== null && st !== undefined) {                                // a call holds on two checks 7+ days apart before the coach says it
      let pcs = isDict(st.pace_call) ? st.pace_call : {};
      const since_ = U.d(pcs.since || "");
      if (nz(pcs.v) !== call || since_ === null) pcs = { v: call, since: td, said: nz(pcs.said) };
      else if (dsub(td, since_) >= CALL_HOLD) pcs.said = call;
      st.pace_call = pcs;
      const said = nz(pcs.said);
      out.pending = said !== call ? call : null;
      call = said;
    }
    const per = `${fmt(Math.abs(rate))} kg a week`;
    const move = Math.abs(rate) >= 0.05 ? `${rate > 0 ? "Down" : "Up"} ${per} ${basis}` : `About level ${basis}`;
    if (call === null) Object.assign(out, { verdict: "checking", title: "Needs more weigh-ins", text: `${move}. The coach confirms the trend after one more week of weigh-ins.` });
    else if (call === "fast") Object.assign(out, { verdict: "fast", tone: "warn", title: "Losing fast", text: `${move}. You're losing fast; eat a bit more so you keep your strength.` });
    else if (call === "stalled") Object.assign(out, { verdict: "stalled", tone: "warn", title: "Weight has stalled", text: `${move}. Weight has stalled: walk more first, and try the coach's food tip.` });
    else if (call === "on") Object.assign(out, { verdict: "on", tone: "ok", title: "On pace", text: `${move}. On pace for ${fmt(goal)} kg around ${out.projected_label}.` });
    else Object.assign(out, { verdict: "slow", tone: null, title: "A little slow", text: `${move}; aim for ${fmt(U.PACE_LO)}–${fmt(U.PACE_HI)}. Walk a bit more and try the coach's food tip.` });
    return out;
  }
  // Friend edition without a target weight: the trend as it is, no call on it and no date (Coach C)
  function no_goal_pace(pc) {
    const out = { ...pc, goal: null, to_go: null, projected: null, projected_label: null, tone: null };
    if (nz(pc.rate) === null) {
      if (pc.verdict === "early") Object.assign(out, { title: "Trend shows soon", text: pc.text.replace("The pace needs", "The trend needs") });
      return out;
    }
    const move = Math.abs(pc.rate) >= 0.05 ? `${pc.rate > 0 ? "Down" : "Up"} ${fmt(Math.abs(pc.rate))} kg a week` : "About level";
    return Object.assign(out, { verdict: pc.verdict === "checking" ? "checking" : "trend", title: null, text: `${move} over the last 3 weeks (${pc.n} weigh-ins).` });
  }
  function daily_avg7(g, td, days) {
    days = days || 45;
    const pts = clean_weigh_ins(weigh_ins(g).filter((p) => p[0] <= td)), out = [];
    for (let i = days - 1; i >= 0; i--) {
      const d = U.add_days(td, -i);
      const win = pts.filter(([x]) => { const n = dsub(d, x); return 0 <= n && n < 7; }).map((p) => p[1]);
      out.push([d, win.length ? U.sum(win) / win.length : null]);
    }
    return out;
  }
  function _streak(ser, test) {
    let n = 0;
    for (let i = ser.length - 1; i >= 0; i--) { const v = ser[i][1]; if (v === null || !test(v)) break; n++; }
    return n;
  }
  function phase(g, st, td) {
    const names = P().phase_names;
    const ser = daily_avg7(g, td);
    if (!(st.goal_kg || P().goal_kg)) {                                      // friend edition, no target weight: no phase to show or change
      const w = ser.length ? ser[ser.length - 1][1] : null;
      return { id: "cut", name: null, since: td, target: null, band: null, weight: w !== null ? pyRound(w, 1) : null, inside: false, drifting: false, note: null, next: null };
    }
    const target = Number(st.goal_kg || P().goal_kg), lo = target - 1, hi = target + 1;
    const cur = isDict(st.phase) ? st.phase : {};
    let pid = has(names, cur.id) ? cur.id : "cut";
    let since = U.d(cur.since || "") || td;
    if (pid === "cut" && _streak(ser, (v) => lo <= v && v <= hi) >= PHASE_DAYS) { pid = "hold"; since = td; }
    else if (pid === "hold" && _streak(ser, (v) => v > target + 1.5) >= PHASE_DAYS) { pid = "cut"; since = td; }
    st.phase = { id: pid, since };
    const now = ser.length ? ser[ser.length - 1][1] : null;
    let note = null;
    if (pid === "hold" && _streak(ser, (v) => v < target - 1.5) >= PHASE_DAYS) note = "You've been under your target weight for 2 weeks: eat a bit more.";
    const drifting = pid === "hold" && _streak(ser, (v) => !(lo <= v && v <= hi)) >= PHASE_DAYS;
    return { id: pid, name: names[pid], since, target, band: [lo, hi], weight: now !== null ? pyRound(now, 1) : null, inside: now !== null && lo <= now && now <= hi, drifting, note,
      next: pid === "cut" ? `Hold and build starts once your 7-day weight stays between ${fmt(lo)} and ${fmt(hi)} kg for 2 weeks.` : null };
  }
  function hold_pace(pc, ph) {
    const [lo, hi] = ph.band;
    const out = { ...pc, verdict: "hold", tone: "ok", rate_call: pc.verdict, projected: null, projected_label: null, title: "Holding your target weight", note: ph.note };
    out.text = ph.note || (ph.inside ? `Inside ${fmt(lo)}–${fmt(hi)} kg: lifts lead now.` : `Aim to stay between ${fmt(lo)} and ${fmt(hi)} kg; lifts lead now.`);
    return out;
  }

  return {
    // targets core (WP2a)
    adjusted_weights, weigh_ins, bw_on, early_check, order_flags, history, begin_history_cache, end_history_cache, fair_log, early_cap, series, undulating, sliding, twin_name, twin_start, first_start, ONE_LEG_RATIO, GUESS_RELATIVES, GUESS_MIN_SESSIONS, GUESS_WINDOW_DAYS, guess_sources, floor_step, guess_source, guess_record, guess_family, guess_ratio, guess_start,
    scale_words, scale_text, assisted, _load_zone, load_zone, rep_goal, machine_snap, SNAP_PREFIX, EXTRA_FIELDS, targets, had_more, finishers, finisher_slots, is_legs, INTERVALS_FROM, FIN_SHORT_LINE,
    set_seconds, cardio_pace, cardio_minutes, estimate_minutes, estimate_for, fail_text, preferred_twin, next_session, week_sessions, visits,
    // minimal pieces for the targets parity (WP2b / WP2c own these)
    ramp_steps, ramp_map, ramp_day, back_from_break, apply_ramp, away_info, flat_streak, plateau, apply_plateau, rep_drops, slipping, stalled_lifts, pulse, hrv_low,
    easy_week, slow_the_cut, ask_effect, week_sets, plan_sets, volume, extra_set, clean_weigh_ins, pace_call, pace, no_goal_pace, daily_avg7, phase, hold_pace,
    WELCOME_BACK, INJURED_LINE, CREATINE_TEXT, CREATINE_QUIET, CREATINE_FIT,
  };
})();

if (typeof module !== "undefined") module.exports = CoachTargets;
