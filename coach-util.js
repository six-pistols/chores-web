// CoachUtil: the shared helpers of the JS coach (port of chores_coach.py). Classic script: loads in the browser and in
// node's vm (tests/coach_parity_runner.js). Load order: exercises.js, logic.js, coach-util.js, coach-targets.js, coach.js.
// Dates are ISO strings "YYYY-MM-DD" (Python's dt.date); the Python names are kept in snake_case so the two files diff.
// Python semantics kept on purpose: banker's round(), f"{x:g}", floor division, stable sorts on tuple keys.
const CoachUtil = (function () {
  "use strict";

  // ---------------------------------------------------------------- Python numbers
  const isNum = (x) => typeof x === "number" && Number.isFinite(x);
  const truthy = (x) => !(x === null || x === undefined || x === false || x === 0 || x === "" || x !== x ||
    (Array.isArray(x) && x.length === 0) || (typeof x === "object" && !Array.isArray(x) && Object.keys(x).length === 0));
  const nz = (x) => (x === undefined ? null : x);                       // Python .get() -> None

  // round(x) -> int, round(x, n) -> float, both half-to-even on the exact binary value (like CPython)
  function pyRound(x, n) {
    const r = _pyRound(x, n);
    if (!n) return r === 0 ? 0 : r;                                      // round(x) is an int: no negative zero
    return r === 0 && (x < 0 || Object.is(x, -0)) ? -0 : r;              // round(x, n) is a float: round(-0.04, 1) is -0.0 and prints "-0"
  }
  function _pyRound(x, n) {
    if (x === null || x === undefined || !Number.isFinite(x)) return x;
    n = n || 0;
    const s = x * Math.pow(10, n);
    if (Math.abs(s % 1) === 0.5) {                                       // maybe an exact tie: check the exact decimal expansion
      const dec = Math.abs(x).toFixed(100);
      const dot = dec.indexOf(".");
      const rest = dec.slice(dot + 1 + n);
      if (/^50*$/.test(rest)) {
        const t = Math.trunc(s), even = t % 2 === 0 ? t : t + Math.sign(s);
        return n ? Number(`${even}e-${n}`) : even;
      }
    }
    if (n === 0) {
      const r = Number(Math.abs(x).toFixed(0));                          // toFixed is exact; ties already handled
      return x < 0 ? -r : r;
    }
    return Number(x.toFixed(n));
  }
  // f"{x:g}" (6 significant digits, trailing zeros dropped)
  function gfmt(x) {
    if (x === 0) return Object.is(x, -0) ? "-0" : "0";
    const e = Number(x.toExponential(5).split("e")[1]);
    if (e < -4 || e >= 6) {
      let [m, ex] = x.toExponential(5).split("e");
      m = m.includes(".") ? m.replace(/0+$/, "").replace(/\.$/, "") : m;
      const sign = ex[0] === "-" ? "-" : "+";
      return `${m}e${sign}${ex.replace(/^[+-]/, "").padStart(2, "0")}`;
    }
    const f = x.toFixed(Math.max(0, 5 - e));
    return f.includes(".") ? f.replace(/0+$/, "").replace(/\.$/, "") : f;
  }
  const fmt = (v) => gfmt(pyRound(v, 1));                               // f"{round(v, 1):g}": 60.0 -> "60"
  function num(v) {                                                     // float(str(v).strip().replace(",", ".")) or None
    if (typeof v === "boolean" || v === null || v === undefined) return null;
    const s = String(v).trim().replace(/,/g, ".");
    if (!/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(s)) return null;
    const x = Number(s);
    return Number.isFinite(x) ? x : null;
  }
  const floorDiv = (a, b) => Math.floor(a / b);                         // a // b
  const pyMod = (a, b) => a - b * Math.floor(a / b);                    // a % b (sign of the divisor)
  const divmod = (a, b) => [Math.floor(a / b), pyMod(a, b)];
  function sum(arr) {                                                  // Python 3.12+ sum(): compensated (Neumaier) for floats
    let f = 0, c = 0;
    for (const x of arr) {
      const t = f + x;
      c += Math.abs(f) >= Math.abs(x) ? (f - t) + x : (x - t) + f;
      f = t;
    }
    return c && Number.isFinite(c) ? f + c : f;
  }
  const int = (x) => Math.trunc(x);                                     // int(x)

  // ---------------------------------------------------------------- sorting: Python's order on numbers, strings and tuples
  function cmp(a, b) {
    if (Array.isArray(a) && Array.isArray(b)) {
      for (let i = 0; i < Math.min(a.length, b.length); i++) { const c = cmp(a[i], b[i]); if (c) return c; }
      return a.length - b.length;
    }
    if (a === null || a === undefined) return (b === null || b === undefined) ? 0 : -1;
    if (b === null || b === undefined) return 1;
    if (typeof a === "boolean") a = +a;
    if (typeof b === "boolean") b = +b;
    return a < b ? -1 : a > b ? 1 : 0;                                  // strings compare by UTF-16 unit (= code point below U+10000)
  }
  // sorted(arr, key=keyFn, reverse=...): a new array, stable (reverse keeps the original order of equal items, like Python)
  function sorted(arr, keyFn, reverse) {
    const k = keyFn || ((x) => x);
    const dec = arr.map((x, i) => ({ x, k: k(x), i }));
    dec.sort((p, q) => (reverse ? cmp(q.k, p.k) : cmp(p.k, q.k)) || p.i - q.i);
    return dec.map((p) => p.x);
  }
  const maxBy = (arr, keyFn) => { let best, bk, has = false; for (const x of arr) { const k = keyFn ? keyFn(x) : x; if (!has || cmp(k, bk) > 0) { best = x; bk = k; has = true; } } return has ? best : undefined; };   // first maximal, like max()
  const minBy = (arr, keyFn) => { let best, bk, has = false; for (const x of arr) { const k = keyFn ? keyFn(x) : x; if (!has || cmp(k, bk) < 0) { best = x; bk = k; has = true; } } return has ? best : undefined; };
  const items = (o) => sorted(Object.keys(o || {})).map((k) => [k, o[k]]);   // sorted(d.items()) for string keys

  // ---------------------------------------------------------------- dates (ISO strings)
  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const MON_ABBR = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const DAY_LONG = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  // core.d(s): the ISO string back when it is a date, else null (Python: date or None)
  function d(s) { return typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null; }
  function to_ord(iso) { const [y, m, dd] = iso.split("-").map(Number); return Math.round(Date.UTC(y, m - 1, dd) / 86400000); }
  function from_ord(n) { const x = new Date(n * 86400000); return `${String(x.getUTCFullYear()).padStart(4, "0")}-${String(x.getUTCMonth() + 1).padStart(2, "0")}-${String(x.getUTCDate()).padStart(2, "0")}`; }
  const parse = (iso) => { const [y, m, dd] = iso.split("-").map(Number); return { year: y, month: m, day: dd }; };
  const add_days = (iso, n) => from_ord(to_ord(iso) + n);
  const days_between = (a, b) => to_ord(b) - to_ord(a);                 // (b - a).days
  const weekday = (iso) => pyMod(to_ord(iso) + 3, 7);                   // Monday = 0 (1970-01-01 was a Thursday)
  const monday_of = (iso) => add_days(iso, -weekday(iso));
  const short = (iso) => `${parse(iso).day} ${MON_ABBR[parse(iso).month - 1]}`;
  function day_short(x, td) {
    if (x === td) return "Today";
    if (x === add_days(td, 1)) return "Tomorrow";
    return `${DAY_NAMES[weekday(x)]} ${short(x)}`;
  }
  function around_month(x, td) {
    const m = MONTHS[parse(x).month - 1] + (days_between(td, x) < 300 ? "" : ` ${parse(x).year}`);
    const dd = parse(x).day;
    return dd <= 10 ? `early ${m}` : dd <= 20 ? `mid-${m}` : `late ${m}`;
  }

  // ---------------------------------------------------------------- the profile (default values; opts.profile overrides them)
  // Same keys as tests/coach_profile.py. Coach.build swaps CoachUtil.P for the length of a build.
  const DEFAULT_PROFILE = {
    goal_kg: 85.0, height_cm: 184, phase_names: { cut: "Getting to 85", hold: "Hold and build" }, archer_from: "2026-12-11",
    keepalive_lifts: ["Machine Chest Press", "Leg Press", "Assisted Pull-Up", "Military Press"], stat_lifts: ["legpress", "chestpress", "ohp"],
    rel_lifts: [["chestpress", "Machine chest press"], ["legpress", "Leg press"], ["ohp", "Military press"], ["pullup", "Pull-up"]],
    card_label: { chestpress: "Chest press", legpress: "Leg press", ohp: "Military press", pullup: "Pull-up" },
    lift_area: { chestpress: "chest", legpress: "legs", ohp: "shoulders", pullup: "back" },
    lift_targets: [["military|overhead press|shoulder press", 0.65, 0.8, false], ["incline bench", 0.9, 1.1, false], ["incline smith", 0.6, 0.8, true],
      ["machine chest press", 1.0, 1.25, true], ["leg press", 2.0, 2.5, true], ["cable row", 1.0, 1.25, true],
      ["wide-grip cable lat pulldown|wide-grip pulldown", 1.0, 1.2, true]],
    coach_name: "Coach C",
  };
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const profile = { P: clone(DEFAULT_PROFILE) };
  const MODE = { gym: false };                                          // Coach.build(opts.gym): the friend's edition (the owner's runs never set it)
  // Rhythm GO: a friend who skipped target weight or height has none; the default numbers above are never used for them
  const GYM_PROFILE = { goal_kg: null, height_cm: null, phase_names: { cut: "Getting to your target", hold: "Hold and build" }, archer_from: null };
  function make_profile(p, gym) { return Object.assign(clone(DEFAULT_PROFILE), gym ? clone(GYM_PROFILE) : {}, clone(p || {})); }
  function use_profile(p, fn, gym) {                                    // run fn with the profile in force, then put the old one back; gym: the friend's edition
    const old = profile.P;
    profile.P = make_profile(p, gym);
    try { return fn(); } finally { profile.P = old; }
  }

  // ---------------------------------------------------------------- constants
  const MAIN_RANGE = [4, 6], ACCESSORY_RANGE = [8, 12], ISO_RANGE = [12, 20];
  const BICEP_CURL = /lying leg curl|z-bar curl|ez-bar curl|db twist curl|zottman|alternating db curl|incline db curl|hammer curl|^cable curl|^db curl/;
  const ISOLATION = /lateral raise|forearm|pushdown|\bfly\b|flye|face pull|curl|calf raise|archer|tricep.*extension|straight-arm|shrug|crunch|side bend|leg extension|leg curl|rear delt|pec deck/;
  const REPS_FIRST = /leg raise|knee raise/, REPS_FIRST_RANGE = [8, 15];
  const BW_START = /back extension|hyperextension/;
  const HEAVY_RANGE = [4, 6], LIGHT_RANGE = [8, 10], TOO_LIGHT = 3, HEAVY_PCT = 0.85, LIGHT_PCT = 0.725, ASSUMED_REPS = 5;
  const UNDULATE = new Set(["squat", "bench", "deadlift", "ohp", "row", "legpress", "chestpress"]);
  const DAY_RANGES = { legpress: [[6, 8], [10, 12], 0.80, 0.72, 9], chestpress: [[6, 8], [10, 12], 0.80, 0.72, 9] };
  const BIG_UP = /squat|deadlift|calf raise|leg press|hip thrust/;
  const STEP = 2.5, BIG_STEP = 5.0, DB_STEP = 2.0;
  const PACE_LO = 0.25, PACE_HI = 0.5, PACE_FAST = 0.5, CUT_FAST = 0.5;
  const EASY_DAYS = 7, FINISHERS = 2, PULSE_UP = 5, DELOAD = 0.85;
  const ASSIST_RANGE = [6, 10], ASSIST_STEP = 5.0, ADDED_STEP = 2.5, DIP_ADDED_RANGE = [8, 12];
  const CABLE = /cable|pulldown|pushdown|archer|face pull/i, CABLE_MIN = 5.0;
  const NO_SPOTTER = /bench|incline.*press/, NO_SPOTTER_NOT = /\bdb\b|dumbbell|machine|smith|cable|fly|flye/;
  const BIG_COMPOUND = /squat|deadlift|press|row|pulldown|pull-?up|chin-?up|dip|lunge|hip thrust/;
  const SLIDE_PCT = 0.05, RESET_PCT = 0.9;
  const WARMUP_KCAL = 50, FIN_KCAL = [75, 50, 100];
  const SLEEP_LINE = "Short on sleep: high reps today, low reps next time.";
  const TRACKED = ["chest", "back", "shoulders", "biceps", "triceps", "quads", "hamstrings", "glutes", "calves"];
  const MUSCLE_NAMES = { quads: "Quads", hamstrings: "Hamstrings", glutes: "Glutes", calves: "Calves", chest: "Chest", back: "Back",
    shoulders: "Shoulders", biceps: "Biceps", triceps: "Triceps", forearms: "Forearms", abs: "Abs" };
  const MUSCLES = [                                                     // first match wins: (name test, {muscle: sets counted per set})
    [/leg curl/, { hamstrings: 1 }], [/leg extension/, { quads: 1 }], [/calf/, { calves: 1 }], [/wrist|forearm|reverse curl/, { forearms: 1 }],
    [/leg raise|knee raise|crunch|plank|side bend/, { abs: 1 }],
    [/back extension|hyperextension|romanian|rdl|deadlift|hip thrust|pull-through|good ?morning/, { hamstrings: 1, glutes: 1 }],
    [/single-leg leg press/, { quads: 1, glutes: 0.5 }], [/split squat|lunge|step-?up/, { quads: 1, glutes: 1 }],
    [/leg press|squat/, { quads: 1, glutes: 0.5 }], [/\bdip/, { chest: 1, triceps: 1 }], [/\bfly\b|flye|pec deck/, { chest: 1 }],
    [/bench|chest press|incline.*press|push-?up/, { chest: 1, triceps: 0.5, shoulders: 0.5 }],
    [/military|overhead press|shoulder press|\bohp\b/, { shoulders: 1, triceps: 0.5 }], [/archer/, { shoulders: 1, back: 0.5 }],
    [/straight-arm/, { back: 1 }], [/lateral raise|face pull|rear delt|reverse pec|rear raise/, { shoulders: 1 }],
    [/pushdown|tricep|kickback|skull/, { triceps: 1 }], [/hammer curl/, { biceps: 1, forearms: 0.5 }], [/curl/, { biceps: 1 }],
    [/pulldown|pull-?up|chin-?up|\brow\b|straight-arm|pullover/, { back: 1, biceps: 0.5 }],
  ];
  const FORM = [
    [/straight-arm/, "Arms almost straight, slight lean forward, pull the bar to your thighs with your lats, slow on the way up."],
    [/twist curl/, "Curl up with palms up, turn to a hammer grip (thumbs up) at the top, lower slowly as a hammer curl, turn back at the bottom."],
    [/machine chest press \(one arm\)/, "Sit side-on, working shoulder almost touching the backrest, free hand on the seat. Press across your body toward the opposite shoulder."],
    [/incline smith/, "Set the safety stops just above your chest at the bottom."],
    [/machine chest press/, "Seat height so the handles line up with mid-chest. Shoulder blades back and down, press without shrugging."],
    [/machine fly|pec deck/, "Seat so your hands are at chest height. Slight bend in the elbows, open wide for a full stretch, squeeze together without shrugging."],
    [/single-leg leg press/, "Weaker leg first, same reps on the other. Knee tracks over the foot, hips stay square on the pad, safety stops set."],
    [/leg press/, "Lower to about 90° at the knee, hips and lower back stay on the pad, don't snap the knees straight."],
    [/back extension|hyperextension/, "Hinge at the hips, squeeze glutes, don't over-arch at the top."],
    [/\bdip/, "Lower until upper arms are about level with the floor, no deeper."],
    [/leg raise|knee raise/, "No swinging. Curl the hips up, lower slowly."],
    [/high-cable wrist curl/, "Cable on the top hole, arm at about 45°, curl the wrist down through the full range."],
    [/low-cable reverse wrist curl/, "Cable on the bottom hole, bar attachment, palms down, lift the backs of the hands."],
    [/archer/, "Cable at about face height, pull the elbow back and out like drawing a bow, chest stays facing the machine."],
    [/pull-up \(wide\)/, "Wide overhand grip: lats."],
    [/pull-up \(neutral\)/, "Neutral grip, palms facing: easiest on the shoulders."],
    [/pull-up \(chin-up\)/, "Underhand, shoulder width: more biceps."],
  ];
  // main lifts: key, label, target x body weight, loose name test ("Barbell Back Squat" -> squat)
  const LIFTS = [
    ["squat", "Squat", 1.5, (n) => n.includes("squat") && !/split|pistol|hack|smith|goblet|jump|sissy|bulgarian/.test(n)],
    ["bench", "Bench press", 1.2, (n) => n.includes("bench") && n.includes("press") && !/incline|decline|close|\bdb\b|dumbbell|smith|machine/.test(n)],
    ["deadlift", "Deadlift", 2.0, (n) => n.includes("deadlift") && !/romanian|rdl|stiff|single|\bdb\b|dumbbell/.test(n)],
    ["ohp", "Overhead press", 0.75, (n) => /overhead press|military press|strict press|\bohp\b/.test(n) && !/\bdb\b|dumbbell|machine|push press/.test(n)],
    ["row", "Row", 1.0, (n) => /barbell row|pendlay|bent.over row|t-bar row/.test(n)],
    ["pullup", "Pull-up", 1.25, (n) => /pull-?up|chin-?up/.test(n) && !n.includes("assist")],
    ["legpress", "Leg press", 2.5, (n) => n.includes("leg press") && !/single|calf|one/.test(n)],
    ["chestpress", "Chest press", 1.0, (n) => n === "machine chest press"],
  ];
  const OPTIONAL = new Set(["row", "pullup", "deadlift", "squat", "bench"]);
  const BIG = new Set(["squat", "deadlift"]);

  // ---------------------------------------------------------------- words and names
  function nice(name) {
    return name.split(/\s+/).filter(Boolean).map((w) => (w === w.toUpperCase() && w !== w.toLowerCase() && w.length > 1 ? w : w.toLowerCase())).join(" ");
  }
  function lift_key(name) {
    const n = String(name).toLowerCase();
    for (const [key, , , test] of LIFTS) if (test(n)) return key;
    return null;
  }
  const is_reps_first = (name) => REPS_FIRST.test(name.toLowerCase());
  const is_assisted = (name) => /assist/.test(name.toLowerCase());
  const is_smith = (name) => String(name || "").toLowerCase().includes("smith");
  const is_isolation = (name) => !lift_key(name) && ISOLATION.test(name.toLowerCase());
  const is_fail_safe = (name) => Logic.failSafe(name);     // the one SAFE list lives in logic.js (chores_coach.FAIL_SAFE)
  const no_spotter = (name) => { const n = name.toLowerCase(); return NO_SPOTTER.test(n) && !NO_SPOTTER_NOT.test(n); };
  function min_kg(name) { return CABLE.test(name || "") && !/assisted/i.test(name || "") ? CABLE_MIN : 0.0; }
  function plate(name, kg) {
    const n = name.toLowerCase();
    const stp = /\bdb\b|dumbbell/.test(n) && kg < 20 ? 1.0 : 2.5;
    return Math.max(min_kg(name), pyRound(pyRound(kg / stp) * stp, 2));
  }
  function rep_range(name, overrides) {
    const ov = overrides || {};
    if (is_assisted(name) && !truthy(ov[name.toLowerCase()])) return ASSIST_RANGE.slice();
    const o = ov[name.toLowerCase()];
    if (Array.isArray(o) && o.length === 2 && o.every(Number.isInteger) && o[0] > 0 && o[0] <= o[1]) return o.slice();
    const k = lift_key(name);
    if (k in DAY_RANGES) return DAY_RANGES[k][0].slice();
    if (k) return MAIN_RANGE.slice();
    if (is_reps_first(name)) return REPS_FIRST_RANGE.slice();
    if (BICEP_CURL.test(name.toLowerCase())) return ACCESSORY_RANGE.slice();
    return (is_isolation(name) ? ISO_RANGE : ACCESSORY_RANGE).slice();
  }
  function effort(name, mode, ranges) {
    if (mode === "easy") return "Easy week: stop 3 or more reps short of failure";
    if (no_spotter(name)) return "No spotter: stop 2-3 reps short, never to failure; safety arms just below your chest";
    if (is_fail_safe(name)) { const [lo, hi] = rep_range(name, ranges); return `Last set to failure (${lo}-${hi} reps, clean form)`; }
    return "Stop 1-2 reps short of failure; push every rep up fast";
  }
  function effort_cue(name, mode) {
    if (mode === "easy") return "Easy: stop with 3+ reps left";
    if (no_spotter(name)) return "Goal is a minimum · stop 2-3 short · safety arms set";
    if (name.toLowerCase().includes("lying leg curl")) return "Hips pressed into the pad, curl all the way up, lower slowly for 2-3 seconds" + (is_fail_safe(name) ? " · last set to failure" : "");
    if (is_fail_safe(name)) return "Goal is a minimum · last set to failure";
    return "Goal is a minimum · stop with 1-2 reps left";
  }
  function rest_s(name, day) {
    if (lift_key(name) && (day === "heavy" || day === "light")) return day === "heavy" ? 180 : 120;
    if (lift_key(name)) return 180;
    const n = name.toLowerCase();
    if (n.includes("single-leg leg press")) return 90;
    if (is_isolation(name) || is_reps_first(name) || (!BIG_COMPOUND.test(n) && !/back extension|hyperextension/.test(n))) return 90;
    return 120;
  }
  function rest_text(sec) {
    const [m, half] = divmod(int(sec), 60);
    return half >= 30 && m ? `${m}½ min` : m ? `${m} min` : `${sec} s`;
  }
  const rest = (name, day) => `Rest ${rest_text(rest_s(name, day))}`;
  function form_cue(name) {
    const n = name.toLowerCase();
    const hit = FORM.find(([r]) => r.test(n));
    return hit ? hit[1] : null;
  }
  function step_for(name, kg) {
    const n = name.toLowerCase();
    if (is_smith(name)) return STEP;
    if (lift_key(name) === "legpress" || lift_key(name) === "chestpress") return BIG_STEP;
    if (is_reps_first(name)) return DB_STEP;
    if (/\bdb\b|dumbbell/.test(n) && kg < 20) return DB_STEP;
    return BIG_UP.test(n) && kg > 60 ? BIG_STEP : STEP;
  }
  function e1rm(kg, reps) {                                             // Epley: kg x (1 + reps / 30); 1 rep is the max itself
    let r = reps !== null && reps !== undefined ? reps : ASSUMED_REPS;
    r = Math.max(1, Math.min(int(r), 12));
    return r === 1 ? kg : kg * (1 + r / 30);
  }
  function est_max(log) {
    const w = log.filter((x) => x.kg !== null && x.kg !== undefined).slice(-6);
    return w.length ? pyRound(Math.max(...w.map((x) => e1rm(x.kg, nz(x.reps)))), 1) : null;
  }
  function day_type(x, m, cut) {
    cut = cut === undefined ? 7 : cut;
    if (x.kg === null || x.kg === undefined) return null;
    if (x.reps !== null && x.reps !== undefined) return x.reps <= cut ? "heavy" : "light";
    return m && x.kg >= m * 0.8 ? "heavy" : "light";
  }
  function muscles_of(name) {
    const n = name.toLowerCase();
    const hit = MUSCLES.find(([r]) => r.test(n));
    return hit ? Object.assign({}, hit[1]) : {};
  }
  function primary_muscles(name) { return new Set(Object.entries(muscles_of(name)).filter(([, v]) => v >= 1).map(([m]) => m)); }
  const clock = (s) => `${floorDiv(s, 60)}:${String(pyMod(s, 60)).padStart(2, "0")}`;
  // Coach C 14 Dec: dynamic rest after a set that dropped 25%+ in reps at the same kg but stayed in range. -> {rest, add, text} | null
  function extra_rest(name, base, prev, cur, rng, main) {
    if (!prev || !cur || !rng || rng.length < 2) return null;
    const pk = prev.kg === null || prev.kg === undefined ? null : Number(prev.kg);
    const ck = cur.kg === null || cur.kg === undefined ? null : Number(cur.kg);
    const pr = Number(prev.reps), cr = Number(cur.reps);
    if (!(prev.reps !== null && prev.reps !== undefined && cur.reps !== null && cur.reps !== undefined) || Number.isNaN(pr) || Number.isNaN(cr)) return null;
    if (pk !== ck || !(pr > 0) || !(cr >= 0) || cr > pr * 0.75 || cr < rng[0]) return null;
    const iso = is_isolation(name) || is_reps_first(name), is_main = truthy(main) || !!lift_key(name);
    const cap = is_main ? 240 : iso ? 120 : 180, add = iso && !is_main ? 30 : 60;
    const r = Math.min(cap, base + add), got = r - base;
    if (got <= 0) return null;
    return { rest: r, add: got, text: `Rest ${clock(r)} (+${clock(got)}: reps dropped from ${int(pr)} to ${int(cr)})` };
  }
  function extra_between(prev_name, prev_sets, prev_failed, next_name, base, next_main) {
    const reps = [];
    for (const x of prev_sets || []) { const v = Number(x && x.reps); if (x && x.reps !== null && x.reps !== undefined && !Number.isNaN(v)) reps.push(v); }
    const dropped = reps.length >= 2 && reps[0] > 0 && reps[reps.length - 1] <= reps[0] * 0.75;
    if (!(prev_failed || dropped)) return null;
    const a = primary_muscles(prev_name), b = primary_muscles(next_name);
    const same = sorted([...a].filter((m) => b.has(m)));
    if (!same.length) return null;
    const cap = truthy(next_main) || lift_key(next_name) ? 240 : 180;
    const r = Math.min(cap, base + 60), got = r - base;
    if (got <= 0) return null;
    return { rest: r, add: got, text: `Rest ${clock(r)} (+${clock(got)}: ${(MUSCLE_NAMES[same[0]] || same[0]).toLowerCase()} again after a hard set)` };
  }

  return {
    pyRound, gfmt, fmt, num, floorDiv, pyMod, divmod, sum, int, isNum, truthy, nz,
    cmp, sorted, maxBy, minBy, items,
    MONTHS, MON_ABBR, DAY_NAMES, DAY_LONG, d, to_ord, from_ord, parse, add_days, days_between, weekday, monday_of, short, day_short, around_month,
    DEFAULT_PROFILE, GYM_PROFILE, profile, MODE, make_profile, use_profile, clone,
    MAIN_RANGE, ACCESSORY_RANGE, ISO_RANGE, BICEP_CURL, ISOLATION, REPS_FIRST, REPS_FIRST_RANGE, BW_START, HEAVY_RANGE, LIGHT_RANGE, TOO_LIGHT,
    HEAVY_PCT, LIGHT_PCT, ASSUMED_REPS, UNDULATE, DAY_RANGES, BIG_UP, STEP, BIG_STEP, DB_STEP, PACE_LO, PACE_HI, PACE_FAST, CUT_FAST, EASY_DAYS,
    FINISHERS, PULSE_UP, DELOAD, ASSIST_RANGE, ASSIST_STEP, ADDED_STEP, DIP_ADDED_RANGE, CABLE, CABLE_MIN, NO_SPOTTER, NO_SPOTTER_NOT, BIG_COMPOUND,
    SLIDE_PCT, RESET_PCT, WARMUP_KCAL, FIN_KCAL, SLEEP_LINE, TRACKED, MUSCLE_NAMES, MUSCLES, FORM, LIFTS, OPTIONAL, BIG,
    nice, lift_key, is_reps_first, is_assisted, is_smith, is_isolation, is_fail_safe, no_spotter, min_kg, plate, rep_range, effort, effort_cue, rest_s, rest_text, rest,
    form_cue, step_for, e1rm, est_max, day_type, muscles_of, primary_muscles, extra_rest, extra_between,
  };
})();

if (typeof module !== "undefined") module.exports = CoachUtil;
