// Coach program builder for the friend's gym app (WP4). Browser classic script: defines the global `CoachProgram`;
// under node it is module.exports. Needs logic.js (global `Logic`) loaded first; under node it requires ./logic.js.
//
// ---------------------------------------------------------------------------------------------------------------
// THE program_def SHAPE (identical to what logic.program(state) returns, so the existing engine runs it unchanged;
// logic.program() returns state.program_def when it is present):
//
//   {
//     name:        "Coach: 4-day split",
//     presets:     { "<split name>": [fixed lifts, same every session] },
//     accessories: { "<split name>": [ [lifts of session A], [lifts of session B], ... ] },   // sets take turns: the
//                                                       // n-th earlier session of that split picks set n % sets.length
//     tail:        { "<split name>": [ "<extra>" | ["<extra 1>", "<extra 2>"] ] },   // after the 4 lifts; a list rotates
//     primer:      {}                                   // always empty here (no jump primer)
//   }
//
//   logic.sessionNames(state, split, day) = presets + the accessory set for this session + tail (rotated), where
//   split = {name, groups}. The split list is NOT inside program_def (it lives in state.splits), so buildProgram also
//   returns `splits` = [{name, groups}] in training order for the shell to store.
//
// buildProgram(answers) -> {
//   program_def, splits, ranges, finisher, warmup, flags, phase, safety, notes
// }
//   answers  {experience: "new"|"returning"|"regular", days: 2-5, alone: bool,
//             cardio: "stairmaster"|"bike"|"incline_walk"|"rower"|"cross_trainer"|"running"|"none",
//             avoid: {areas: [...], lifts: [...]}, about: {height_cm, weight_kg, target_kg}, known: [{name, kg, reps}],
//             today: "YYYY-MM-DD" (optional, for the flag dates; default the device date)}
//   ranges   {"<lift name lower-case>": [lo, hi]} = chores_coach "rep_ranges" overrides (st.rep_ranges). Empty except
//            for New lifters (8-12 mains / accessories, 10-15 isolation, no heavy / light). Assisted lifts stay 6-10.
//   finisher {machine, key, per_week: 2, on: true, rule: "the 2 shortest sessions of the week"}  (cardio "none": off)
//   warmup   {machine, key}
//   flags    {new_until: iso|null, ramp_weeks: 0|2, styles_off_until: iso|null, barbell_offer_after: iso|null}
//            barbell_offer_after = start + 56 days for a New lifter (the coach then offers the barbell versions on one card)
//   cues     {"<lift>": text}: "Set the safety stops just above your chest" (Incline Smith Press), "Safeties set in the
//            rack" (Back Squat / Bench Press with a partner)
//   extra_sets [{split, name, sets: 1}]: sets added when an avoided lift had to be removed (see applyAvoid)
//            New: no set styles / failure sets for 4 weeks (new_until = styles_off_until = today + 28 d);
//            Returning: a 2-week easy ramp (ramp_weeks 2).
//
// Sessions are always about 60 min: 4 lifts + 1 "extra" (a short isolation move, 2-3 sets) + warm-up.
// Defaults are evidence picks, not the owner's dislikes: Seated Leg Curl (Lying = swap), Face Pull (Archer Cable Pulls =
// swap); Romanian Deadlift and Bulgarian Split Squat are swaps.
// Alone: machine mains (chest press, leg press) + safety arms on the barbell lifts, stop 2-3 reps short.
// With a partner: barbell bench and back squat, stop 1-2 short. (A New lifter keeps machine mains either way, also
// Incline Smith Press and a machine shoulder press: "machines first" for the first 8 weeks.)
// ---------------------------------------------------------------------------------------------------------------
(function (root) {
  "use strict";
  const L = (typeof module !== "undefined" && module.exports && typeof require === "function") ? require("./logic.js")
    : (typeof Logic !== "undefined" ? Logic : root.Logic);

  // ------------------------------------------------------------------ lift table
  // One group = same movement pattern + same main muscle (Coach C spec §3). Items are in swap-preference order.
  // role: main | assisted | accessory | isolation. areas: body areas the lift loads (for "anything to avoid").
  // partner: needs a spotter (never offered when alone). adv: not for a New lifter. why: the one-line reason.
  const I = (name, role, areas, why, o) => Object.assign({ name, role, areas, why }, o || {});
  const GROUPS = [
    { id: "hpress", pattern: "horizontal press", muscle: "chest", items: [
      I("Machine Chest Press", "main", ["shoulder", "elbow"], "Same press on a machine: no spotter needed", { tag: "flat" }),
      I("Bench Press", "main", ["shoulder", "elbow", "wrist"], "Same muscles with the bar, better with a partner", { tag: "flat", partner: true, adv: true }),
      I("DB Bench Press", "main", ["shoulder", "elbow", "wrist"], "Same press, you can drop the dumbbells", { tag: "flat" }),
      I("Smith Machine Bench Press", "main", ["shoulder", "elbow", "wrist"], "Same press, fixed bar path", { tag: "flat" }),
      I("Incline Bench Press", "main", ["shoulder", "elbow", "wrist"], "Upper chest with the bar (set the safety arms)", { tag: "incline", adv: true }),
      I("Incline DB Press", "main", ["shoulder", "elbow", "wrist"], "Same angle, you can drop the dumbbells", { tag: "incline" }),
      I("Incline Smith Press", "main", ["shoulder", "elbow", "wrist"], "Same angle, fixed bar", { tag: "incline" }),
      I("Machine Incline Press", "main", ["shoulder", "elbow"], "Upper chest on a machine, easy to do alone", { tag: "incline" }),
    ] },
    { id: "chest_fly", pattern: "chest fly", muscle: "chest", items: [
      I("Machine Fly", "isolation", ["shoulder"], "Chest fly on a machine"),
      I("Low-to-High Cable Fly", "isolation", ["shoulder"], "Same fly on a cable, low to high"),
      I("DB Fly", "isolation", ["shoulder"], "Chest fly with dumbbells"),
      I("Pec Deck", "isolation", ["shoulder"], "Chest fly on a fixed machine"),
    ] },
    { id: "dip", pattern: "dip", muscle: "chest and triceps", items: [
      I("Assisted Dip", "assisted", ["shoulder", "elbow", "wrist"], "Same dip with help from the machine"),
      I("Machine Dip", "assisted", ["shoulder", "elbow"], "Same dip on a machine"),
      I("Bench Dip", "accessory", ["shoulder", "elbow", "wrist"], "Triceps and chest, bodyweight"),
      I("Close-Grip Bench Press", "accessory", ["shoulder", "elbow", "wrist"], "Triceps and chest with a bar", { partner: true, adv: true }),
    ] },
    { id: "pushdown", pattern: "elbow extension", muscle: "triceps", items: [
      I("Tricep Cable Pushdown", "accessory", ["elbow"], "Triceps on a cable"),
      I("Rope Pushdown", "accessory", ["elbow"], "Same move, rope handle"),
      I("DB Kickback", "accessory", ["elbow"], "Triceps with a dumbbell"),
      I("Close-Grip Push-Up", "accessory", ["elbow", "wrist", "shoulder"], "Triceps, bodyweight", { adv: true }),
    ] },
    { id: "oh_triceps", pattern: "overhead elbow extension", muscle: "triceps", items: [
      I("Overhead Tricep Cable Extension with Bar", "accessory", ["elbow", "shoulder"], "Triceps stretched overhead on a cable"),
      I("Rope Overhead Extension", "accessory", ["elbow", "shoulder"], "Same move, rope handle"),
      I("Overhead DB Extension", "accessory", ["elbow", "shoulder"], "Same stretch, one dumbbell"),
      I("EZ-Bar Skull Crusher", "accessory", ["elbow", "wrist"], "Long head of the triceps", { partner: true, adv: true }),
    ] },
    { id: "vpress", pattern: "vertical press", muscle: "shoulders", items: [
      I("Military Press", "main", ["shoulder", "neck", "lower back", "wrist", "elbow"], "Overhead press with the bar (set the safety arms)", { adv: true }),
      I("Shoulder Press Machine", "main", ["shoulder", "elbow"], "Same press on a machine, easy to do alone"),
      I("Seated DB Shoulder Press", "main", ["shoulder", "elbow", "wrist"], "Same press, a dumbbell in each hand"),
      I("Smith Machine Shoulder Press", "main", ["shoulder", "elbow", "wrist"], "Same press, fixed bar"),
    ] },
    { id: "lateral", pattern: "lateral raise", muscle: "side delts", items: [
      I("DB Lateral Raise", "isolation", ["shoulder"], "Side delts with dumbbells"),
      I("Cable Lateral Raise", "isolation", ["shoulder"], "Same raise on a cable"),
      I("Machine Lateral Raise", "isolation", ["shoulder"], "Same raise on a machine"),
      I("Lean-Away DB Lateral Raise", "isolation", ["shoulder"], "Same raise, holding a post"),
    ] },
    { id: "reardelt", pattern: "rear-delt pull", muscle: "rear delts", items: [
      I("Face Pull", "isolation", ["shoulder"], "Rear delts and upper back on a cable"),
      I("Archer Cable Pulls (one arm)", "isolation", ["shoulder"], "One arm at a time on a cable"),
      I("Reverse Pec Deck", "isolation", ["shoulder"], "Rear delts on a machine, easy to do alone"),
      I("Bent-Over DB Rear Raise", "isolation", ["shoulder", "lower back"], "Rear delts with dumbbells"),
    ] },
    { id: "vpull", pattern: "vertical pull", muscle: "lats", items: [
      I("Assisted Pull-Up", "assisted", ["shoulder", "elbow"], "Same pull, the machine takes some of your weight"),
      I("Wide-Grip Cable Lat Pulldown", "accessory", ["shoulder", "elbow"], "Same muscles on a cable, easy to do alone"),
      I("Close-Grip Lat Pulldown", "accessory", ["shoulder", "elbow"], "Same machine, other handle"),
      I("Band-Assisted Pull-Up", "assisted", ["shoulder", "elbow"], "Same pull, a band takes some weight"),
      I("Pull-Up", "accessory", ["shoulder", "elbow"], "Same pull with your whole bodyweight", { adv: true }),
    ] },
    { id: "lat_iso", pattern: "straight-arm pull", muscle: "lats", items: [
      I("Bent-Over Straight-Arm Lat Pulldown", "isolation", ["shoulder", "lower back"], "Lats with straight arms on a cable"),
      I("Straight-Arm Rope Pulldown", "isolation", ["shoulder"], "Same move, rope on any cable"),
      I("DB Pullover", "isolation", ["shoulder"], "Lats with one dumbbell"),
      I("Kneeling Straight-Arm Pulldown", "isolation", ["shoulder"], "Lats with straight arms on a cable, kneeling so your back stays upright"),
    ] },
    { id: "hrow", pattern: "horizontal row", muscle: "mid back", items: [
      I("Cable Row", "main", ["lower back"], "Same row on a cable"),
      I("Machine Row", "main", [], "Same row on a machine, back supported"),
      I("Chest-Supported DB Row", "main", [], "Same row, chest supported so the back rests"),
      I("One-Arm DB Row", "main", ["lower back"], "Same row, one side at a time"),
      I("Chest-Supported Row", "main", [], "Same row with your chest on the pad, so your lower back rests"),
    ] },
    { id: "squat", pattern: "squat", muscle: "quads and glutes", items: [
      I("Leg Press", "main", ["knee"], "Same quads and glutes, back supported, easy to do alone"),
      I("Back Squat", "main", ["knee", "lower back", "neck", "wrist"], "Same muscles with the bar, better with a partner", { partner: true, adv: true }),
      I("Smith Machine Squat", "main", ["knee", "lower back"], "Same squat on a fixed bar with safety stops"),
      I("Hack Squat", "main", ["knee"], "Quads and glutes, no balance needed"),
      I("Goblet Squat", "main", ["knee", "wrist"], "Squat holding one dumbbell, easy to bail"),
    ] },
    { id: "single_leg", pattern: "single-leg squat", muscle: "quads and glutes", items: [
      I("Single-Leg Leg Press", "accessory", ["knee"], "One leg at a time on the machine"),
      I("Bulgarian Split Squat", "accessory", ["knee", "lower back"], "One leg at a time with dumbbells", { adv: true }),
      I("Leg Extension (one leg)", "accessory", ["knee"], "One leg at a time on a machine"),
      I("DB Step-Up", "accessory", ["knee"], "One leg at a time on a step", { adv: true }),
    ] },
    { id: "knee_ext", pattern: "knee extension", muscle: "quads", items: [
      I("Leg Extension", "accessory", ["knee"], "Quads on a machine"),
      I("Sissy Squat", "accessory", ["knee"], "Quads, bodyweight", { adv: true }),
      I("Spanish Squat", "accessory", ["knee"], "Quads with a band behind the knees"),
    ] },
    { id: "leg_curl", pattern: "knee flexion", muscle: "hamstrings", items: [
      I("Seated Leg Curl", "accessory", ["knee"], "Hamstrings on the seated machine"),
      I("Lying Leg Curl", "accessory", ["knee"], "Hamstrings on the lying machine"),
      I("Stability-Ball Leg Curl", "accessory", [], "Hamstrings, bodyweight, no machine needed"),
    ] },
    { id: "hinge", pattern: "hip hinge", muscle: "hamstrings and glutes", alt: ["leg_curl"], items: [
      I("45° Back Extension", "accessory", ["lower back"], "Hamstrings, glutes and lower back on the bench"),
      I("Romanian Deadlift", "accessory", ["lower back"], "The classic hinge with a bar", { adv: true }),
      I("DB Romanian Deadlift", "accessory", ["lower back", "wrist"], "Same hinge, a dumbbell in each hand", { adv: true }),
      I("Reverse Hyperextension", "accessory", ["lower back"], "Same muscles, hips fixed"),
      I("Cable Pull-Through", "accessory", ["lower back"], "Hamstrings and glutes on a cable"),
    ] },
    { id: "calves", pattern: "calf raise", muscle: "calves", items: [
      I("Calf Raise", "isolation", [], "Calves standing on a step or a fixed bar"),
      I("Seated Calf Raise", "isolation", [], "Calves on a machine"),
      I("Leg Press Calf Raise", "isolation", [], "Calves on the leg press"),
    ] },
    { id: "abs", pattern: "trunk flexion", muscle: "abs", items: [
      I("Hanging Leg Raise", "isolation", ["shoulder", "wrist", "lower back"], "Abs, hanging from the bar"),
      I("Captain's Chair Knee Raise", "isolation", ["wrist"], "Same move, back supported"),
      I("Cable Crunch", "isolation", [], "Abs on a cable"),
      I("Reverse Crunch", "isolation", [], "Abs on the floor"),
    ] },
    { id: "curl", pattern: "elbow flexion", muscle: "biceps", items: [
      I("Z-Bar Curl", "accessory", ["elbow", "wrist"], "Biceps with a bar"),
      I("DB Twist Curl", "accessory", ["elbow", "wrist"], "Biceps and forearms with a twist"),
      I("Cable Curl", "accessory", ["elbow"], "Biceps on any cable"),
      I("Incline DB Curl", "accessory", ["elbow", "shoulder"], "Biceps stretched on an incline bench"),
      I("Hammer Curl", "accessory", ["elbow"], "Biceps and forearms"),
      I("Alternating DB Curl", "accessory", ["elbow"], "One arm at a time, no twist"),
    ] },
    { id: "forearm", pattern: "wrist", muscle: "forearms", items: [
      I("High-Cable Wrist Curl (one arm)", "isolation", ["wrist"], "Forearms on a cable, one hand"),
      I("Low-Cable Reverse Wrist Curl", "isolation", ["wrist"], "Forearm extensors on a cable"),
      I("Cable Reverse Curl", "isolation", ["wrist", "elbow"], "Forearms and biceps on a cable"),
      I("DB Wrist Curl", "isolation", ["wrist"], "Same move with dumbbells"),
      I("EZ-Bar Reverse Curl", "isolation", ["wrist", "elbow"], "Same move with the EZ bar"),
    ] },
  ];
  const ITEM = {}, GROUP_OF = {};
  for (const g of GROUPS) for (const it of g.items) { ITEM[it.name.toLowerCase()] = it; GROUP_OF[it.name.toLowerCase()] = g; }
  const lc = (s) => String(s || "").trim().toLowerCase();
  const itemOf = (name) => ITEM[lc(name)] || null;
  // "Overhead Tricep Cable Extension (wide)" style suffixes and grips are ignored when looking a name up
  const baseOf = (name) => lc(name).replace(/ \((wide|neutral|chin-up|one arm|one leg)\)$/, "");
  const lookup = (name) => ITEM[lc(name)] || ITEM[baseOf(name)] || null;

  const AREAS = ["shoulder", "lower back", "knee", "wrist", "neck", "elbow"];
  const SETS = { main: 3, assisted: 3, accessory: 3, isolation: 3, extra: 2 };

  // ------------------------------------------------------------------ the templates (Coach C, 60 min)
  const MAINS_ALONE = { chest: "Machine Chest Press", legs: "Leg Press" };
  const MAINS_PARTNER = { chest: "Bench Press", legs: "Back Squat" };
  // A New lifter gets machines first, fully: the incline press is the Smith one and the shoulder press a machine.
  const NEW_MAINS = { incline: "Incline Smith Press", vpress: "Shoulder Press Machine" };
  const BARBELL_MAINS = { incline: "Incline Bench Press", vpress: "Military Press" };
  function templates(m) {
    // m = {chest, legs, incline, vpress}: the main lifts for this lifter
    const chest = { name: "Chest & triceps", groups: ["chest", "triceps"], preset: [m.chest, m.incline],
      acc: [["Machine Fly", "Tricep Cable Pushdown"], ["Assisted Dip", "Overhead Tricep Cable Extension with Bar"]], tail: ["DB Lateral Raise"] };
    const legs = { name: "Legs & core", groups: ["legs", "traps", "core"], preset: [m.legs, "Seated Leg Curl", "45° Back Extension"],
      acc: [["Single-Leg Leg Press"], ["Leg Extension"]], tail: [["Calf Raise", "Hanging Leg Raise"]] };
    const back = { name: "Back & biceps", groups: ["back", "biceps"], preset: ["Assisted Pull-Up", "Cable Row"],
      acc: [["Wide-Grip Cable Lat Pulldown", "Z-Bar Curl"], ["Bent-Over Straight-Arm Lat Pulldown", "DB Twist Curl"]], tail: ["DB Lateral Raise"] };
    const shoulders = { name: "Shoulders & forearms", groups: ["shoulders", "forearms"], preset: [m.vpress, "DB Lateral Raise", "Face Pull"],
      acc: [["High-Cable Wrist Curl (one arm)"], ["Low-Cable Reverse Wrist Curl"], ["Cable Reverse Curl"]], tail: [] };
    // 2 and 5 days: Coach C review applied. 3 days (PPL): Coach C said OK as is.
    // 3 days: Push / Pull / Legs
    const push = { name: "Push", groups: ["chest", "triceps", "shoulders"], preset: [m.chest, m.incline, m.vpress],
      acc: [["Tricep Cable Pushdown"], ["Overhead Tricep Cable Extension with Bar"]], tail: ["DB Lateral Raise"] };
    const pull = { name: "Pull", groups: ["back", "biceps", "forearms"], preset: ["Assisted Pull-Up", "Cable Row", "Face Pull"],
      acc: [["Z-Bar Curl"], ["DB Twist Curl"]], tail: [["High-Cable Wrist Curl (one arm)", "Low-Cable Reverse Wrist Curl", "Cable Reverse Curl"]] };
    const legsPpl = Object.assign({}, legs, { name: "Legs" });
    // 2 days: Full body A / B (one split; the two sets take turns each session)
    // Compounds first; the arms get their work from the compounds. Coach C: A = leg press, chest press, row, seated curl +
    // Extra lateral raise; B = single-leg press, incline press, assisted pull-up, shoulder press + Extra back extension.
    const full = { name: "Full body", groups: ["chest", "triceps", "back", "biceps", "shoulders", "forearms", "legs", "traps", "core"], preset: [],
      acc: [[m.legs, m.chest, "Cable Row", "Seated Leg Curl"], ["Single-Leg Leg Press", m.incline, "Assisted Pull-Up", m.vpress]],
      tail: [["DB Lateral Raise", "45° Back Extension"]] };
    // 5 days: the 4-day split plus "Arms & shoulders"; week order chest, back, shoulders, legs, arms (no lateral raise on the arms day)
    const arms = { name: "Arms & shoulders", groups: ["shoulders", "biceps", "triceps", "forearms"], preset: ["Seated DB Shoulder Press", "Reverse Pec Deck"],
      acc: [["Z-Bar Curl", "Tricep Cable Pushdown"], ["DB Twist Curl", "Overhead Tricep Cable Extension with Bar"]], tail: ["Hanging Leg Raise"] };
    return { 2: [full], 3: [push, pull, legsPpl], 4: [chest, legs, back, shoulders], 5: [chest, back, shoulders, legs, arms] };
  }

  // ------------------------------------------------------------------ small helpers
  const clone = (x) => JSON.parse(JSON.stringify(x));
  function isoToday() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }
  function addDays(iso, n) {
    const [y, m, d] = iso.split("-").map(Number), t = new Date(Date.UTC(y, m - 1, d + n));
    return t.toISOString().slice(0, 10);
  }
  const arr = (x) => (Array.isArray(x) ? x : x ? [x] : []);
  const DAY_NAMES = { 2: "Coach: Full body A / B", 3: "Coach: Push / Pull / Legs", 4: "Coach: 4-day split", 5: "Coach: 5-day split" };

  // Every slot of a program_def: {split, list: "presets"|"accessories"|"tail", set, pos, sub, name, role}
  // sub is the index inside a rotating tail entry (null when the tail entry is a plain name).
  function slots(def) {
    const out = [];
    const add = (split, list, set, pos, sub, name) => {
      const it = lookup(name);
      out.push({ split, list, set, pos, sub, name, role: list === "tail" ? "extra" : it ? it.role : "accessory" });
    };
    for (const [split, names] of Object.entries(def.presets || {})) names.forEach((n, i) => add(split, "presets", null, i, null, n));
    for (const [split, sets] of Object.entries(def.accessories || {}))
      sets.forEach((names, s) => names.forEach((n, i) => add(split, "accessories", s, i, null, n)));
    for (const [split, ents] of Object.entries(def.tail || {}))
      ents.forEach((e, i) => (Array.isArray(e) ? e.forEach((n, j) => add(split, "tail", null, i, j, n)) : add(split, "tail", null, i, null, e)));
    return out;
  }
  const allNames = (def) => [...new Set(slots(def).map((s) => s.name))];
  function splitNames(def, split) { return [...new Set(slots(def).filter((s) => s.split === split).map((s) => s.name))]; }
  function replaceName(def, split, from, to) {
    const out = clone(def), f = lc(from), sw = (n) => (lc(n) === f ? to : n);
    if (out.presets[split]) out.presets[split] = out.presets[split].map(sw);
    if (out.accessories[split]) out.accessories[split] = out.accessories[split].map((names) => names.map(sw));
    if (out.tail[split]) out.tail[split] = out.tail[split].map((e) => (Array.isArray(e) ? e.map(sw) : sw(e)));
    return out;
  }

  // ------------------------------------------------------------------ rep rules
  const isNew = (a) => lc(a && a.experience) === "new";
  // the slot's rep range: {range: [lo, hi] (heavy/light mains: the whole 4-10 span), text}
  function repsFor(role, answers) {
    const n = isNew(answers);
    if (role === "assisted") return { range: [6, 10], text: "6-10" };
    if (role === "main") return n ? { range: [8, 12], text: "8-12" } : { range: [4, 10], text: "heavy 4-6 / light 8-10", heavy: [4, 6], light: [8, 10] };
    if (role === "isolation" || role === "extra") return n ? { range: [10, 15], text: "10-15" } : { range: [12, 20], text: "12-20" };
    return { range: [8, 12], text: "8-12" };
  }
  // chores_coach "rep_ranges" overrides: only New lifters need them (the engine's own defaults are the rules for the rest)
  function rangesFor(def, answers) {
    const out = {};
    if (!isNew(answers)) return out;
    for (const s of slots(def)) {
      if (s.role === "assisted") continue;
      out[lc(s.name)] = repsFor(s.role, answers).range;
    }
    return out;
  }

  // ------------------------------------------------------------------ avoid
  const normAvoid = (avoid) => ({
    areas: arr(avoid && avoid.areas).map(lc).filter(Boolean),
    lifts: arr(avoid && avoid.lifts).map(lc).filter(Boolean),
  });
  function avoidReason(name, avoid) {
    const av = normAvoid(avoid);
    if (av.lifts.includes(lc(name)) || av.lifts.includes(baseOf(name))) return { kind: "lift", text: "you asked to skip it" };
    const it = lookup(name);
    const hit = it ? it.areas.find((a) => av.areas.includes(a)) : null;
    return hit ? { kind: "area", area: hit, text: `it loads your ${hit}` } : null;
  }
  const isAvoided = (name, avoid) => !!avoidReason(name, avoid);

  // ------------------------------------------------------------------ swaps
  // All safe candidates for a lift (same group), in preference order, filtered by avoid / alone / New.
  function candidates(def, split, name, answers) {
    const g = GROUP_OF[baseOf(name)] || GROUP_OF[lc(name)];
    if (!g) return [];
    const cur = lookup(name), here = new Set(splitNames(def, split).map(lc));
    const alone = !!(answers && answers.alone), fresh = isNew(answers);
    let list = g.items.filter((x) => lc(x.name) !== lc(name) && !here.has(lc(x.name)));
    const ok = (x) => !(alone && x.partner) && !(fresh && x.adv) && !isAvoided(x.name, answers && answers.avoid) && !here.has(lc(x.name));
    list = list.filter(ok);
    // a lift with no safe same-pattern swap borrows from a group that trains the same muscle (hinge -> leg curl)
    if (list.length < 2) for (const id of g.alt || []) list = list.concat(GROUPS.find((z) => z.id === id).items.filter((x) => lc(x.name) !== lc(name) && ok(x)));
    // the same flavour first (incline with incline), then the group's own order
    return list.map((x, i) => ({ x, i, same: cur && cur.tag && x.tag === cur.tag ? 0 : 1 })).sort((p, q) => p.same - q.same || p.i - q.i).map((p) => p.x);
  }
  function roleOfSlot(def, split, name) {
    const s = slots(def).find((z) => z.split === split && lc(z.name) === lc(name));
    return s ? s.role : "accessory";
  }
  // slotRef = {split, name}: the lift to swap in that split (every turn it appears in).
  // -> 2-4 [{name, why, role, sets, reps (text), range}]; each keeps the slot's sets / reps / role.
  function swapsForSlot(def, slotRef, answers) {
    const role = roleOfSlot(def, slotRef.split, slotRef.name), r = repsFor(role, answers || {});
    return candidates(def, slotRef.split, slotRef.name, answers).slice(0, 4).map((x) => {
      const w = warnIfMuscleEmpty(def, slotRef, x.name);
      return { name: x.name, why: x.why, role, sets: SETS[role] || 3, reps: r.text, range: r.range, warn: w };
    });
  }
  // The muscles the whole plan trains; a swap that drops one to nothing -> warning text, else null.
  // The group's own muscle label counts (Logic.musclesOf files Archer pulls under back, but they are a rear-delt move);
  // a lift outside the table falls back to Logic.musclesOf.
  // Each lift counts for every muscle it trains: a leg curl for hamstrings, a leg press for quads and glutes, a hinge for
  // hamstrings and glutes. (The group label "quads and glutes" is two muscles.)
  const MUSCLE_OF = { "leg press": ["quads", "glutes"], "seated leg curl": ["hamstrings"], "lying leg curl": ["hamstrings"], "stability-ball leg curl": ["hamstrings"] };
  const musclesOfLift = (n) => {
    const g = GROUP_OF[lc(n)] || GROUP_OF[baseOf(n)];
    if (!g) return Object.entries(L.musclesOf(n)).filter(([, v]) => v >= 2).map(([m]) => m);
    return MUSCLE_OF[lc(n)] || g.muscle.split(" and ");
  };
  function muscleSet(def) {
    const out = new Set();
    for (const n of allNames(def)) for (const m of musclesOfLift(n)) out.add(m);
    return out;
  }
  function warnIfMuscleEmpty(def, slotRef, newName) {
    const before = muscleSet(def), after = muscleSet(replaceName(def, slotRef.split, slotRef.name, newName));
    const gone = [...before].filter((m) => !after.has(m));
    return gone.length ? `With ${newName} instead of ${slotRef.name}, nothing in your plan trains ${gone.join(" and ")} any more.` : null;
  }
  // Do a swap: -> {program_def, ranges} (ranges: the new lift gets the slot's range when the engine's default would differ)
  function applySwap(def, ranges, slotRef, option, answers) {
    const role = roleOfSlot(def, slotRef.split, slotRef.name), r = repsFor(role, answers || {});
    const next = replaceName(def, slotRef.split, slotRef.name, option.name), rg = Object.assign({}, ranges);
    delete rg[lc(slotRef.name)];
    const dflt = L.defaultRange(option.name), nonMain = role !== "main" || isNew(answers);
    if (nonMain && (dflt[0] !== r.range[0] || dflt[1] !== r.range[1])) rg[lc(option.name)] = r.range;
    return { program_def: next, ranges: rg };
  }

  // Replay a user's swaps [{split, from, to}] over a freshly built program (an avoid may have changed the lifts under them).
  // A swap whose lift is gone, whose new lift is avoided, or that would put the same lift in the day twice is dropped, never half-done.
  // -> {program_def, ranges, kept, dropped: [{split, from, to, text}]}  (text: one plain sentence for the "Changed for what you avoid" card)
  function applySwaps(def, ranges, swaps, answers) {
    let cur = def, rg = ranges || {};
    const kept = [], dropped = [], av = answers && answers.avoid;
    const drop = (sw, why) => dropped.push({ split: sw.split, from: sw.from, to: sw.to, text: `Your swap of ${sw.from} for ${sw.to} was dropped: ${why}.` });
    for (const sw of swaps || []) {
      const here = splitNames(cur, sw.split).map(lc);
      const bad = avoidReason(sw.to, av);
      if (bad) { drop(sw, `${sw.to} is not safe with what you avoid (${bad.text})`); continue; }
      if (!here.includes(lc(sw.from))) {
        const was = avoidReason(sw.from, av);
        drop(sw, was ? `${sw.from} was already replaced because ${was.text}` : `${sw.from} is no longer in ${sw.split}`);
        continue;
      }
      if (here.includes(lc(sw.to))) { drop(sw, `${sw.to} is already in ${sw.split}`); continue; }
      const r = applySwap(cur, rg, { split: sw.split, name: sw.from }, { name: sw.to }, answers);
      cur = r.program_def; rg = r.ranges; kept.push(sw);
    }
    return { program_def: cur, ranges: rg, kept, dropped };
  }

  // Coach C: an avoided lift never stays. It is replaced by the closest lift for the same muscle with a DIFFERENT pattern
  // (same role first, then table order); with none, it is removed and 1 set goes to another lift for that muscle.
  const RELATED = { squat: ["knee_ext"], single_leg: ["knee_ext"], knee_ext: ["squat", "single_leg"], hinge: ["leg_curl"], leg_curl: ["hinge"],
    dip: ["pushdown", "oh_triceps", "chest_fly", "hpress"], hpress: ["dip"], chest_fly: ["dip"], pushdown: ["dip"], oh_triceps: ["dip"] };
  const sameMuscle = (g, h) => g.muscle === h.muscle || (RELATED[g.id] || []).includes(h.id) || (g.alt || []).includes(h.id);
  // Coach C (lower back): only the spine-loading hinge and standing lifts go. A name maps to its safe stand-in; null = removed,
  // no stand-in (the extra set goes to another lift). Cable Row stays but becomes the chest-supported row.
  const LOWER_BACK = { "45° back extension": null, "back extension": null, "romanian deadlift": null, "db romanian deadlift": null,
    "reverse hyperextension": null, "cable pull-through": null,
    "back squat": "Leg Press", "smith machine squat": "Leg Press", "bulgarian split squat": "Single-Leg Leg Press",
    "bent-over straight-arm lat pulldown": "Kneeling Straight-Arm Pulldown", "military press": "Shoulder Press Machine",
    "hanging leg raise": "Cable Crunch", "cable row": "Chest-Supported Row", "one-arm db row": "Chest-Supported DB Row",
    "bent-over db rear raise": "Reverse Pec Deck" };
  function avoidReplacement(def, split, name, ans) {
    const av = normAvoid(ans.avoid), key = baseOf(name);
    if (av.areas.includes("lower back") && Object.prototype.hasOwnProperty.call(LOWER_BACK, key)) {
      const to = LOWER_BACK[key];
      const here = new Set(splitNames(def, split).map(lc));
      return to && !here.has(lc(to)) && !isAvoided(to, ans.avoid) ? lookup(to) : null;   // already in the day: removed, an extra set goes elsewhere
    }
    const g = GROUP_OF[lc(name)] || GROUP_OF[baseOf(name)];
    if (!g) return null;
    const cur = lookup(name), here = new Set(splitNames(def, split).map(lc));
    const alone = !!ans.alone, fresh = isNew(ans);
    const out = [];
    GROUPS.forEach((h, gi) => {
      if (h.id === g.id || !sameMuscle(g, h)) return;
      h.items.forEach((x, xi) => {
        if (here.has(lc(x.name)) || (alone && x.partner) || (fresh && x.adv) || isAvoided(x.name, ans.avoid)) return;
        out.push({ x, k: [cur && x.role === cur.role ? 0 : 1, (RELATED[g.id] || []).includes(h.id) ? (RELATED[g.id].indexOf(h.id) + 1) : 0, gi, xi] });
      });
    });
    out.sort((p, q) => { for (let i = 0; i < 4; i++) if (p.k[i] !== q.k[i]) return p.k[i] - q.k[i]; return 0; });
    return out.length ? out[0].x : null;
  }
  function removeName(def, split, name) {
    const out = clone(def), f = lc(name), keep = (n) => lc(n) !== f;
    if (out.presets[split]) out.presets[split] = out.presets[split].filter(keep);
    if (out.accessories[split]) out.accessories[split] = out.accessories[split].map((names) => names.filter(keep)).filter((names) => names.length);
    if (out.tail[split]) out.tail[split] = out.tail[split].map((e) => (Array.isArray(e) ? e.filter(keep) : keep(e) ? e : null)).filter((e) => e && (!Array.isArray(e) || e.length));
    return out;
  }
  // another lift in the plan for the avoided lift's muscle (same split first, same pattern first): -> {split, name} | null
  function extraSetTarget(def, split, removed, avoid) {
    const g = GROUP_OF[lc(removed)] || GROUP_OF[baseOf(removed)];
    if (!g) return null;
    const rank = (sl) => {
      const h = GROUP_OF[lc(sl.name)] || GROUP_OF[baseOf(sl.name)];
      if (!h || isAvoided(sl.name, avoid)) return null;
      const near = h.id === g.id ? 0 : sameMuscle(g, h) ? 1 : null;
      return near == null ? null : (sl.split === split ? 0 : 2) + near;
    };
    let best = null;
    for (const sl of slots(def)) {
      const r = rank(sl);
      if (r == null || Number.isNaN(r)) continue;
      if (!best || r < best.r) best = { r, split: sl.split, name: sl.name };
    }
    return best ? { split: best.split, name: best.name } : null;
  }

  // applyAvoid(program_def, avoid, answers?) -> {program_def, changes, warnings, extra_sets}
  //   changes: [{split, from, to, reason}] (a swap) or [{split, from, to: null, removed: true, reason: "Removed: you asked to
  //   avoid your <area>", extra_set: {split, name, sets: 1} | null}] (no lift left for that muscle); extra_sets: the extra_set list
  function applyAvoid(def, avoid, answers) {
    const ans = Object.assign({}, answers || {}, { avoid });
    let cur = clone(def);
    const changes = [], warnings = [], removed = [];
    for (const split of Object.keys(def.presets)) {
      for (const name of splitNames(cur, split)) {
        const why = avoidReason(name, avoid);
        if (!why) continue;
        const pick = avoidReplacement(cur, split, name, ans);
        if (pick) {
          const w = warnIfMuscleEmpty(cur, { split, name }, pick.name);
          cur = replaceName(cur, split, name, pick.name);
          changes.push({ split, from: name, to: pick.name, reason: `${name} is swapped for ${pick.name}: ${why.text}. ${pick.why}.` });
          if (w) warnings.push(w);
          continue;
        }
        const before = muscleSet(cur);
        cur = removeName(cur, split, name);
        const gone = [...before].filter((m) => !muscleSet(cur).has(m));
        if (gone.length) warnings.push(`Without ${name}, nothing in your plan trains ${gone.join(" and ")} any more.`);
        const ch = { split, from: name, to: null, removed: true, extra_set: null,
          reason: why.kind === "area" ? `Removed: you asked to avoid your ${why.area}` : `Removed: you asked to avoid ${name}` };
        changes.push(ch); removed.push(ch);
      }
    }
    // the extra set goes to a lift that survived all the removals
    const extra_sets = [];
    for (const ch of removed) {
      const t = extraSetTarget(cur, ch.split, ch.from, avoid);
      if (!t) continue;
      ch.extra_set = { split: t.split, name: t.name, sets: 1 };
      const have = extra_sets.find((e) => e.split === t.split && lc(e.name) === lc(t.name));
      if (have) have.sets += 1; else extra_sets.push({ split: t.split, name: t.name, sets: 1 });
    }
    return { program_def: cur, changes, warnings, extra_sets };
  }

  // ------------------------------------------------------------------ starting weights
  const KNOWN_ALIAS = { "barbell bench": "bench press", "barbell bench press": "bench press", "bench": "bench press", "squat": "back squat",
    "barbell squat": "back squat", "barbell back squat": "back squat", "ohp": "military press", "overhead press": "military press",
    "barbell row": "cable row", "lat pulldown": "wide-grip cable lat pulldown", "back extension": "45° back extension",
    "pull-up (assisted)": "assisted pull-up", "dip (assisted)": "assisted dip", "calf raise (smith)": "calf raise", "calf raise (standing)": "calf raise",
    "standing calf raise": "calf raise" };
  function known(name) { const n = lc(name); return KNOWN_ALIAS[n] || n; }
  // -> {"<lift name>": kg | null} for every lift in the plan. About 90% of a known lift (same lift only), rounded to its step.
  // The assisted machine counts help, not load: the entered help + 5 kg (a little easier to start), rounded to the machine step.
  // null = "Find your weight".
  function startWeights(knownLifts, def) {
    const out = {}, by = {};
    for (const k of arr(knownLifts)) {
      const kg = Number(k && k.kg);
      if (k && k.name && isFinite(kg) && kg >= 0) by[known(k.name)] = kg;
    }
    for (const name of allNames(def)) {
      const kg = by[lc(name)];
      if (kg == null) { out[name] = null; continue; }
      if (L.isAssisted(name)) { const st = L.stepFor(name, kg + 5); out[name] = Math.round(Math.round(((kg + 5) / st) * 1e6) / 1e6) * st; continue; }
      const raw = kg * 0.9, step = L.stepFor(name, raw);
      out[name] = Math.max(step, Math.round(Math.round((raw / step) * 1e6) / 1e6) * step);
    }
    return out;
  }

  // ------------------------------------------------------------------ phase
  // "cut" (target below weight - 1) | "hold" (within +-1) | "gain" (target above weight + 1) | "strength_only" (skipped)
  function phaseFrom(about) {
    const w = about && about.weight_kg != null && about.weight_kg !== "" ? Number(about.weight_kg) : NaN;
    const t = about && about.target_kg != null && about.target_kg !== "" ? Number(about.target_kg) : NaN;
    if (!isFinite(w) || !isFinite(t) || w <= 0 || t <= 0) return "strength_only";
    if (t < w - 1) return "cut";
    if (t > w + 1) return "gain";
    return "hold";
  }

  // ------------------------------------------------------------------ cardio
  const MACHINES = { stairmaster: "Stairmaster", bike: "Bike", incline_walk: "Incline walk", rower: "Rower", cross_trainer: "Cross-trainer", running: "Running" };

  // ------------------------------------------------------------------ cues
  // {"<lift name>": text}: a one-line note for the lift card. Coach C: Smith incline press, and the barbell lifts with a partner.
  function cuesFor(def, answers) {
    const out = {}, a = answers || {}, names = allNames(def);
    for (const n of names) {
      if (lc(n) === "incline smith press") out[n] = "Set the safety stops just above your chest";
      if (a.alone === false && !isNew(a) && (lc(n) === "back squat" || lc(n) === "bench press")) out[n] = "Safeties set in the rack";
    }
    return out;
  }

  // ------------------------------------------------------------------ build
  function buildProgram(answers) {
    const a = answers || {}, notes = [];
    const exp = ["new", "returning", "regular"].includes(lc(a.experience)) ? lc(a.experience) : "regular";
    let days = Math.round(Number(a.days)) || 4;
    const maxDays = exp === "new" ? 4 : 5;
    if (days < 2) days = 2;
    if (days > maxDays) { notes.push(`${days} days a week is more than a ${exp === "new" ? "new lifter" : "plan"} should start with, so the plan uses ${maxDays}.`); days = maxDays; }
    const alone = a.alone !== false;
    const ans = Object.assign({}, a, { experience: exp, days, alone });

    // barbell bench / squat only with a partner, and not for a new lifter (machines first)
    const barbell = !alone && exp !== "new";
    const tpl = templates(Object.assign({}, barbell ? MAINS_PARTNER : MAINS_ALONE, exp === "new" ? NEW_MAINS : BARBELL_MAINS))[days];
    let def = { name: DAY_NAMES[days], presets: {}, accessories: {}, tail: {}, primer: {} };
    for (const t of tpl) {
      def.presets[t.name] = t.preset.slice();
      def.accessories[t.name] = t.acc.map((s) => s.slice());
      def.tail[t.name] = clone(t.tail);
    }
    const splits = tpl.map((t) => ({ name: t.name, groups: t.groups.slice() }));

    const av = normAvoid(a.avoid);
    let changes = [], warnings = [], extra_sets = [];
    if (av.areas.length || av.lifts.length) {
      const r = applyAvoid(def, av, ans);
      def = r.program_def; changes = r.changes; warnings = r.warnings; extra_sets = r.extra_sets;
    }
    const ranges = rangesFor(def, ans);

    const cardio = lc(a.cardio), key = MACHINES[cardio] ? cardio : "none", none = key === "none";
    const start = /^\d{4}-\d{2}-\d{2}$/.test(a.today || "") ? a.today : isoToday();
    const until = exp === "new" ? addDays(start, 28) : null;
    const offer = exp === "new" ? addDays(start, 56) : null;     // the coach offers the barbell versions on one card
    if (none) notes.push("No go-to cardio: warm-up on the bike, finisher off until you want one.");
    if (alone) notes.push("Training alone: machine mains, safety arms on the barbell lifts, stop 2-3 reps short.");
    else notes.push(exp === "new" ? "Machines first for a new lifter, even with a partner for the first 8 weeks; the barbell lifts come later. Stop 2-3 reps short." : "With a partner: barbell bench and squat, stop 1-2 reps short.");

    return {
      program_def: def,
      splits,
      ranges,
      finisher: none ? { machine: "Bike", key: "bike", per_week: 0, on: false, suggest_per_week: 2, rule: "the 2 shortest sessions of the week" }
        : { machine: MACHINES[key], key, per_week: 2, on: true, rule: "the 2 shortest sessions of the week" },
      warmup: { machine: none ? "Bike" : MACHINES[key], key: none ? "bike" : key },
      flags: { new_until: until, ramp_weeks: exp === "returning" ? 2 : 0, styles_off_until: until, barbell_offer_after: offer },
      phase: phaseFrom(a.about),
      safety: { alone, stop_short: alone || exp === "new" ? "2-3" : "1-2", barbell_mains: barbell },
      avoid: { changes, warnings },
      extra_sets,
      cues: cuesFor(def, { alone, experience: exp }),
      start_weights: startWeights(a.known, def),
      days, experience: exp, notes,
    };
  }

  const CoachProgram = { buildProgram, swapsForSlot, applySwap, applyAvoid, applySwaps, startWeights, phaseFrom, rangesFor, repsFor, warnIfMuscleEmpty,
    slots, GROUPS, AREAS, SETS, templates, cuesFor };
  if (typeof module !== "undefined" && module.exports) module.exports = CoachProgram; else root.CoachProgram = CoachProgram;
})(typeof window !== "undefined" ? window : this);
