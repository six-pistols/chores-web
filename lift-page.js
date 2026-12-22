// A full page for one lift (the owner, 13 Dec 2026: "each lift its own full page with info, statistics and a how-to").
// Opens over whatever you were looking at (a session sheet, Overview, Progress, the phone's Gym tab) and "‹ Back"
// returns you there. Same page on the PC and the phone. What it shows is Coach C's spec
// (/mnt/project-files/lift-pages/coach-spec.md): coach line, one chart picked by the kind of lift, target bar,
// 2 personal bests, last 5 sessions, then the info block and the how-to (web/lift-guide.js). No volume, no
// percentages, no averages. Data: S.gym.workouts (every set) and S.coach (coach_plan.json: targets + lifts).
//   openLift(name)        open the page
//   liftLink(node, name)  make any element open it (pointer, keyboard, the press state)
"use strict";

(function () {
  const GRIP_RE = /\s*\((wide|neutral|chin-up)\)$/i;
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const n1 = (v) => `${Math.round(Number(v) * 10) / 10}`;
  const dateTxt = (iso) => { const [, m, d] = iso.split("-").map(Number); return `${d} ${MON[m - 1]}`; };
  const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
  const LL = () => (typeof L !== "undefined" ? L : {});
  const oneArm = (n) => /\(one arm\)$/i.test(n || ""), oneLeg = (n) => /\(one leg\)$/i.test(n || "");
  // the lift's base name: no one arm / one leg / grip on the end
  function baseOf(name) {
    let n = String(name || "").trim();
    n = n.replace(/\s*\((one arm|one leg)\)$/i, "").replace(GRIP_RE, "");
    return n;
  }
  // the lift's name as the app logs it ("leg press" -> "Leg Press"; the strength tiles' labels too)
  const LABELS = { "overhead press": "Military Press", "chest press": "Machine Chest Press", "bench": "Machine Chest Press" };
  function canon(name) {
    const raw = String(name || "").trim(), lc = raw.toLowerCase(), t = (coach().targets || {})[lc];
    if (t && t.name) return t.name;
    const rn = (LL().RENAMED || {})[lc];                                   // an old name ("45° Back Extension") opens the lift it became
    if (rn) return rn;
    for (const w of Object.values((S.gym && S.gym.workouts) || {})) for (const e of w.exercises || []) if (String(e.name).toLowerCase() === lc) return e.name;
    if (LABELS[lc]) return LABELS[lc];
    const l = (coach().lifts || []).find((x) => String(x.name || "").toLowerCase() === lc);
    return l ? l.name : raw;
  }
  const sideOf = (n) => (oneArm(n) ? "arm" : oneLeg(n) ? "leg" : "both");
  function guideFor(base) {
    const G = window.LIFT_GUIDE || {}, A = window.LIFT_GUIDE_ALIASES || {}, k = base.toLowerCase();
    return G[k] || G[A[k]] || null;
  }
  const coach = () => (typeof S !== "undefined" && S.coach) || {};
  const targetFor = (name) => { const t = coach().targets || {}; return t[name.toLowerCase()] || t[baseOf(name).toLowerCase()] || null; };
  // Coach C 18 Dec: done today -> "Next time" comes from today's sets (coach targets_after), not this morning's target
  const afterFor = (name) => { const t = coach().targets_after || {}; return t[name.toLowerCase()] || t[baseOf(name).toLowerCase()] || null; };
  const liftFor = (base) => (coach().lifts || []).find((l) => String(l.name || "").toLowerCase() === base.toLowerCase()) || null;

  // the kind of lift decides the chart (spec §1.2)
  function kindOf(base, t, l, hist) {
    const L = LL();
    if (L.isScale ? L.isScale(base) : /assist/i.test(base)) return "scale";
    if ((L.REPS_FIRST && L.REPS_FIRST.test(base)) || (t && t.kind === "bodyweight")
      || (hist.length && hist.every((h) => h.sets.every((x) => !(Number(x.kg) > 0))))) return "reps";
    if (t && t.day) return "max";                              // heavy/light main lifts
    if (ISO_RE.test(base) || /^last set to failure/i.test((t && t.effort) || "")) return "iso";
    return "max";
  }
  // small moves judged by top-set weight (same list as logic.js ISOLATION)
  const ISO_RE = /lateral raise|forearm|pushdown|\bfly\b|flye|face pull|curl|calf raise|archer|tricep.*extension|straight-arm|shrug|crunch|side bend|leg extension|rear delt|pec deck/i;
  const sets = (e) => ((e.sets || []).length ? e.sets : e.kg != null || e.reps != null ? [{ kg: e.kg, reps: e.reps ?? null }] : []);

  // every logged session of this lift, oldest first: {day, name, sets, added, note, check}
  function historyOf(base, side) {
    const out = [], b = base.toLowerCase();
    for (const [day, w] of Object.entries((S.gym && S.gym.workouts) || {})) for (const e of w.exercises || []) {
      if (baseOf(e.name).toLowerCase() !== b || sideOf(e.name) !== side) continue;
      const s = sets(e).filter((x) => x.kg != null || x.reps != null);
      if (s.length) out.push({ day, name: e.name, sets: s, added: !!e.added, note: e.note || "", check: w.check || null });
    }
    return out.sort((a, c) => a.day.localeCompare(c.day));
  }
  // one number per session for the chart (higher = better)
  function valueOf(h, kind) {
    const xs = h.sets.map((x) => ({ kg: x.kg == null ? null : Number(x.kg), reps: x.reps == null ? null : Number(x.reps) }));
    if (kind === "scale") return Math.max(...xs.map((x) => (x.kg == null ? 0 : h.added ? x.kg : -x.kg)));
    if (kind === "reps") return Math.max(...xs.map((x) => x.reps || 0));
    if (kind === "iso") return Math.max(...xs.map((x) => x.kg || 0));
    const ok = xs.filter((x) => x.kg > 0);                                  // heavy/light main lifts: the heaviest kg of the session, no estimate
    return ok.length ? Math.max(...ok.map((x) => x.kg)) : null;
  }
  const scaleWords = (v) => (v < 0 ? `${n1(-v)} kg help` : v === 0 ? "Bodyweight" : `+${n1(v)} kg added`);
  function valueWords(v, kind) {
    if (v == null) return "–";
    if (kind === "scale") return scaleWords(v);
    if (kind === "reps") return `${v} reps`;
    return `${n1(v)} kg`;
  }
  function setWords(x, h, kind) {
    if ((x.l != null || x.r != null) && LL().setsText) return LL().setsText([{ kg: x.kg == null || !(Number(x.kg) > 0) ? null : x.kg, reps: x.reps ?? null, l: x.l, r: x.r }]);   // spec §25: "7.5 kg × L 10 · R 14"
    if (x.kg == null || !(Number(x.kg) > 0)) return `${kind === "scale" ? "Bodyweight" : "Bodyweight"}${x.reps != null ? ` × ${x.reps}` : ""}`;
    const kg = kind === "scale" ? (h.added ? `+${n1(x.kg)} kg` : `${n1(x.kg)} kg help`) : `${n1(x.kg)} kg`;
    return `${kg}${x.reps != null ? ` × ${x.reps}` : ""}`;
  }

  // ------------------------------------------------------------------------------------------------ the chart
  function chart(hist, kind) {
    const cut = new Date(Date.now() - 26 * 7 * 864e5).toISOString().slice(0, 10);   // the last 26 weeks at most
    const pts = hist.filter((h) => h.day >= cut).map((h) => ({ h, v: valueOf(h, kind) })).filter((p) => p.v != null && Number.isFinite(p.v));
    if (!pts.length) return el("div", { class: "lp-empty-chart" }, svgEl(640, 120, "lp-chart ghost", '<polyline points="12,100 140,84 270,88 400,60 530,52 628,28"/>'),
      el("p", {}, "Your line starts with your first session."));
    if (pts.length < 3) {
      const one = pts.length === 1;
      const W = 640, H = 150, y = 70, xs = one ? [320] : [180, 460];
      return el("div", {}, svgEl(W, H, "lp-chart early", `<line class="zero" x1="12" x2="628" y1="${y}" y2="${y}"/>`
        + xs.map((x, i) => `<circle cx="${x}" cy="${y - (one ? 0 : (pts[i].v > pts[0].v ? 24 : pts[i].v < pts[0].v ? -24 : 0) * i)}" r="7"/><text class="last" x="${x}" y="${y - 22 - (one ? 0 : (pts[i].v > pts[0].v ? 24 : pts[i].v < pts[0].v ? -24 : 0) * i)}" text-anchor="middle">${valueWords(pts[i].v, kind).replace(" kg added", "").replace(" kg help", " help")}</text><text class="lo" x="${x}" y="${H - 8}" text-anchor="middle">${dateTxt(pts[i].h.day)}</text>`).join(""),
        `${pts.length} session${one ? "" : "s"} so far`),
        el("p", { class: "lp-cap" }, `The trend line shows after 3 sessions (${pts.length} logged).`));
    }
    const W = 640, H = 190, padL = 12, padR = 12, padT = 28, padB = 26;
    const vs = pts.map((p) => p.v), lo = Math.min(...vs), hi = Math.max(...vs), sp = hi - lo || 1;
    const xy = pts.map((p, i) => [padL + (i / (pts.length - 1)) * (W - padL - padR), padT + (1 - (p.v - lo) / sp) * (H - padT - padB)]);
    const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    s.setAttribute("viewBox", `0 0 ${W} ${H}`); s.setAttribute("class", "lp-chart"); s.setAttribute("role", "img");
    s.setAttribute("aria-label", `From ${valueWords(vs[0], kind)} on ${dateTxt(pts[0].h.day)} to ${valueWords(vs[vs.length - 1], kind)} on ${dateTxt(pts[pts.length - 1].h.day)}`);
    const zero = kind === "scale" && lo < 0 && hi > 0 ? padT + (1 - (0 - lo) / sp) * (H - padT - padB) : null;
    const lab = (v, p) => kind === "iso" || kind === "max" ? `${n1(v)}×${Math.max(...p.h.sets.filter((x) => Number(x.kg) === v).map((x) => Number(x.reps) || 0))}` : valueWords(v, kind).replace(" kg added", "").replace(" kg help", " help");
    const [lx, ly] = xy[xy.length - 1];
    s.innerHTML = (zero != null ? `<line class="zero" x1="${padL}" x2="${W - padR}" y1="${zero.toFixed(1)}" y2="${zero.toFixed(1)}"/><text class="lo" x="${W - padR}" y="${(zero - 5).toFixed(1)}" text-anchor="end">Bodyweight</text>` : "")
      + `<defs><linearGradient id="lpg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#8fe3b5" stop-opacity=".28"/><stop offset="1" stop-color="#8fe3b5" stop-opacity="0"/></linearGradient></defs>`
      + `<path class="area" fill="url(#lpg)" d="M${xy[0][0].toFixed(1)},${H - padB} ${xy.map(([x, y]) => `L${x.toFixed(1)},${y.toFixed(1)}`).join(" ")} L${xy[xy.length - 1][0].toFixed(1)},${H - padB}Z"/>`
      + `<polyline points="${xy.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ")}"/>`
      + xy.map(([x, y], i) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${i === xy.length - 1 ? 4.5 : 3}"><title>${dateTxt(pts[i].h.day)}: ${valueWords(pts[i].v, kind)}</title></circle>`).join("")
      + `<text class="last" x="${Math.min(lx, W - 70).toFixed(1)}" y="${Math.max(16, ly - 10).toFixed(1)}">${lab(vs[vs.length - 1], pts[pts.length - 1])}</text>`
      + `<text class="lo" x="${padL}" y="${H - 6}">${dateTxt(pts[0].h.day)}</text><text class="lo" x="${W - padR}" y="${H - 6}" text-anchor="end">${dateTxt(pts[pts.length - 1].h.day)}</text>`;
    return s;
  }
  const CHART_TITLE = { max: "Heaviest set each session", iso: "Heaviest set each session", scale: "Machine help → bodyweight → added weight", reps: "Most reps each session" };
  const CHART_HELP = {
    max: "Your heaviest set each time, its reps on the last dot. Higher is stronger.",
    iso: "Your heaviest set each time, its reps on the last dot. Higher is stronger.",
    scale: "Less help from the machine is progress; the line goes up as the help goes down, through bodyweight to added weight.",
    reps: "Your best set each time. More reps is stronger.",
  };

  // ------------------------------------------------------------------------------------------------ visuals
  const SVGNS = "http://www.w3.org/2000/svg";
  const svgEl = (w, h, cls, inner, label) => {
    const x = document.createElementNS(SVGNS, "svg");
    x.setAttribute("viewBox", `0 0 ${w} ${h}`); x.setAttribute("class", cls);
    if (label) { x.setAttribute("role", "img"); x.setAttribute("aria-label", label); } else x.setAttribute("aria-hidden", "true");
    x.innerHTML = inner; return x;
  };
  // which muscles light up: words in the guide's "trains" line -> body regions (front/back figure below)
  const MUSCLE_WORDS = [
    [/upper chest/, ["chest"]], [/\bchest\b/, ["chest"]], [/rear shoulder|rear delt/, ["reardelt"]],
    [/side shoulder/, ["delt", "reardelt"]], [/front shoulder/, ["delt"]], [/\bshoulders?\b/, ["delt"]],
    [/triceps/, ["triceps"]], [/biceps|brachialis/, ["biceps"]], [/forearm|grip|brachioradialis|wrist/, ["forearm"]],
    [/quads/, ["quad"]], [/glutes/, ["glute"]], [/hamstrings/, ["ham"]], [/calves|ankle/, ["calf"]],
    [/lats/, ["lat"]], [/upper back|mid back/, ["upback"]], [/traps/, ["trap"]], [/lower back/, ["lowback"]],
    [/\babs\b|core/, ["abs"]], [/hip flexor/, ["hipflex"]],
  ];
  function musclesOf(text) {
    const set = new Set(), t = String(text || "").toLowerCase();
    let rest = t;                     // a phrase is used once: "side shoulders" doesn't also count as "shoulders"
    for (const [re, parts] of MUSCLE_WORDS) if (re.test(rest)) { parts.forEach((p) => set.add(p)); rest = rest.replace(new RegExp(re.source, "g"), " "); }
    return set;
  }
  // a stylised front + back figure; primary muscles mint, helpers soft mint
  function muscleMap(trains) {
    const [pri, help] = String(trains || "").split(/\s*·\s*helps:\s*/);
    const P = musclesOf(pri), H = musclesOf(help || "");
    const c = (k) => (P.has(k) ? "m p" : H.has(k) ? "m h" : "m");
    // left half drawn once, the right half is its mirror image (so both sides always match)
    const half = (inner) => `<g>${inner}</g><g transform="translate(120 0) scale(-1 1)">${inner}</g>`;
    const shape = (k, d) => `<path class="${c(k)}" d="${d}"/>`;
    const bodyHalf = `<path class="b" d="M60 31 L52 31 L51 36 L42 38 L33 44 L29 56 L27 74 L24 100 L23 112 L28 113 L32 100 L35 78 L38 64 L41 76 L42 102 L44 112 L45 150 L44 160 L46 196 L48 206 L56 206 L57 196 L58 160 L59 120 L60 112 Z"/>`;
    const head = `<circle class="b" cx="60" cy="18" r="11"/>`;
    const front = head + half(bodyHalf
      + shape("delt", "M42 39 C35 40 31 45 30 53 C34 51 38 51 42 52 Z")
      + shape("chest", "M44 40 C50 38 55 38 59 40 L59 56 C54 59 48 58 44 54 Z")
      + shape("biceps", "M31 56 C29 62 28 68 29 74 C32 75 35 74 36 72 C37 66 37 60 35 55 Z")
      + shape("forearm", "M28 78 C26 86 25 94 25 100 C27 101 29 101 31 99 C32 92 33 85 33 78 Z")
      + shape("abs", "M50 60 L59 60 L59 92 C55 94 52 93 50 90 Z")
      + shape("hipflex", "M47 94 C50 99 54 103 58 106 L58 98 C54 97 50 95 47 94 Z")
      + shape("quad", "M45 110 C43 124 44 140 47 152 C51 154 55 153 57 150 C58 136 58 122 56 110 Z")
      + shape("calf", "M46 162 C45 172 46 182 48 192 C51 193 54 192 55 190 C56 180 56 170 55 162 Z"));
    const back = head + half(bodyHalf
      + shape("trap", "M52 33 L60 31 L60 50 L54 46 L46 39 Z")
      + shape("reardelt", "M42 39 C35 40 31 45 30 53 C34 51 38 51 42 52 Z")
      + shape("upback", "M45 42 L53 47 L59 52 L59 62 C53 61 48 58 45 54 Z")
      + shape("lat", "M42 56 C45 64 50 72 58 78 L58 88 C51 86 45 80 42 72 Z")
      + shape("triceps", "M31 56 C29 62 28 68 29 74 C32 75 35 74 36 72 C37 66 37 60 35 55 Z")
      + shape("forearm", "M28 78 C26 86 25 94 25 100 C27 101 29 101 31 99 C32 92 33 85 33 78 Z")
      + shape("lowback", "M53 80 L59 82 L59 100 L53 98 Z")
      + shape("glute", "M45 100 C50 98 55 99 59 102 L59 116 C54 119 48 118 45 114 Z")
      + shape("ham", "M45 120 C44 131 45 142 47 152 C51 154 55 153 57 150 C58 140 58 130 57 120 Z")
      + shape("calf", "M46 158 C44 166 44 176 47 186 C50 188 54 187 55 184 C56 175 56 166 55 158 Z"));
    const words = [pri, help].filter(Boolean).join("; helps: ");
    return el("div", { class: "lp-body" },
      svgEl(120, 212, "lp-fig", front, `Front: ${words}`), svgEl(120, 212, "lp-fig", back, `Back: ${words}`),
      el("div", { class: "lp-key" }, el("span", {}, el("i", { class: "p" }), "Main"), el("span", {}, el("i", { class: "h" }), "Helps")));
  }
  // a ring like the Steps one: pct 0..1, the big words in the middle
  function ring(pct, big, small, label) {
    const r = 42, C = 2 * Math.PI * r, f = Math.max(0, Math.min(1, pct || 0));
    return el("div", { class: "lp-ring" }, svgEl(100, 100, "", `<circle class="t" cx="50" cy="50" r="${r}"/>`
      + `<circle class="v" cx="50" cy="50" r="${r}" stroke-dasharray="${(C * f).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 50 50)"/>`, label),
      el("div", { class: "lp-ring-c" }, el("b", {}, big), small ? el("small", {}, small) : null));
  }
  const tile = (k, big, sub, cls = "") => el("div", { class: `lp-tile ${cls}` }, el("small", {}, k), el("b", { class: String(big).length > 8 ? "long" : "" }, big), sub ? el("span", {}, sub) : null);
  // one session's sets as little bars (height = kg, reps under each)
  function setBars(h, kind, top) {
    const val = (x) => (kind === "reps" ? Number(x.reps) || 0 : x.kg == null ? 0 : Number(x.kg));
    const mx = top || Math.max(1, ...h.sets.map(val));
    return el("div", { class: "lp-bars", "aria-hidden": "true" }, ...h.sets.map((x) => el("span", {},
      el("i", { style: `height:${Math.max(10, (val(x) / mx) * 100).toFixed(0)}%` }), el("small", {}, x.reps != null ? `×${x.reps}` : ""))));
  }

  // ------------------------------------------------------------------------------------------------ the page
  let open = null;
  function close() {
    if (!open) return;
    const w = open; open = null;
    document.removeEventListener("keydown", w._key);
    if (!document.querySelector(".sheet-wrap:not(.closing)")) document.documentElement.classList.remove("locked");
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches || !Element.prototype.animate;
    if (still) w.remove();
    else w.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "scale(.98)" }], { duration: 160, easing: "ease-in", fill: "forwards" })
      .finished.then(() => w.remove(), () => w.remove());
    setTimeout(() => w.remove(), 400);              // a hidden window pauses animations: never leave the page up
    if (w._from && w._from.isConnected) w._from.focus({ preventScroll: true });
  }

  function infoBlock(base, t, l, kind, g) {
    const L = LL(), r = (t && t.range) || (l && l.range);
    const rows = [];
    if (g && g.trains) rows.push(["What it trains", g.trains]);
    const tagWord = g && g.tag ? `${g.tag} lift` : t && t.day ? "Main lift" : "Lift";
    if (l && l.group || g && g.tag) rows.push(["Role in your plan", `${tagWord}${l && l.group ? ` on ${l.group} days` : ""}${t && t.day ? " · low reps and high reps take turns" : ""}`]);
    const rr = r ? `${r[0]}–${r[1]}` : null;
    const how = kind === "scale" ? `${rr || "6–10"} reps. Hit ${r ? r[1] : 10} on every set and next time the machine helps less.`
      : kind === "reps" ? `${rr || "8–12"} reps. When 3 sets of 15 are easy, hold a weight.`
      : kind === "iso" ? `${rr || "12–20"} reps, last set to failure. Go past ${r ? r[1] : 20} reps and it gets heavier next time.`
      : t && t.day ? `Low reps and high reps take turns (next time: ${t.day === "heavy" ? "low reps" : "high reps"}, ${rr || "?"} reps). Hit the top of the range on every set and next time it gets heavier.`
      : `${rr || "8–12"} reps. Hit ${r ? r[1] : "the top"} on every set and next time it gets heavier.`;
    rows.push(["Reps and how it goes up", how]);
    const rest = (t && t.rest) || (l && l.rest) || (L.restText && L.defaultRest ? `Rest ${L.restText(L.defaultRest(base))}` : null);
    if (rest) rows.push(["Rest between sets", rest.replace(/^Rest /, "")]);
    const effort = (t && t.effort) || (l && l.rule);
    if (effort) rows.push(["How hard", L.noFail ? L.noFail(base, effort) : effort]);
    const sw = L.SWAPS ? (L.SWAPS[base.toLowerCase()] || []).map((x) => x.name || x[0] || x).filter((x) => typeof x === "string") : [];
    if (sw.length) rows.push(["If the machine is taken", sw.join(" · ")]);
    const ICON = { "Role in your plan": "◆", "Reps and how it goes up": "↑", "Rest between sets": "◷", "How hard": "◉", "If the machine is taken": "⇄" };
    return el("div", { class: "lp-card lp-info" }, el("div", { class: "lp-ch" }, el("b", {}, "How it fits your plan")),
      ...rows.filter(([k]) => k !== "What it trains").map(([k, v]) => el("div", { class: "lp-irow" }, el("i", { "aria-hidden": "true" }, ICON[k] || "•"), el("div", {}, el("small", {}, k), el("span", {}, v)))));
  }

  // "Weights on this machine" (Coach C 18 Dec; the owner: "My leg press machine doesn't have 75 kg"). Learned from his
  // logged weights, or his own setting: a step (10) or every weight (5, 12, 19). Targets and the −/+ keys use it.
  function machineCard(base, kind) {
    const L = LL();
    if (!L.machineFor || kind === "scale" || kind === "reps" || /assist/i.test(base)) return null;
    const db = /\bdb\b|dumbbell/i.test(base), word = db ? "Dumbbells in your gym" : "Weights on this machine";
    const own = L.cleanMachine(((S.gym && S.gym.machine_weights) || {})[L.machineKey(base)]);
    const spec = L.machineFor(S.gym, base), logged = L.machineLogged(S.gym, base);
    const now = own ? `Your setting: ${L.machineText(own)}`
      : spec ? `Learned from your sets (${logged.slice(0, 8).join(", ")}${logged.length > 8 ? ", …" : ""} kg): ${L.machineText(spec)}`
      : `Not known yet, so any weight. Coach C learns it after 3 different weights, or set it here.`;
    const inp = el("input", { type: "text", inputmode: "text", class: "lp-mw-in", "aria-label": `${word}: a step like 10, or every weight like 5, 12, 19`,
      placeholder: "Step like 10, or every weight: 5, 12, 19", value: own ? (own.list ? own.list.join(", ") : String(own.step)) : "" });
    const save = async (spec2, text) => {
      if (typeof changeGym !== "function") return;
      if (await changeGym((g) => L.gymActions.setMachine(g, base, spec2), text)) openLift(base, true);
    };
    const saveBtn = el("button", { class: "primary sm", onclick: () => {
      const v = L.parseMachine(inp.value);
      if (!v) { if (typeof toast === "function") toast("Type a step like 10, or every weight like 5, 12, 19."); inp.focus(); return; }
      save(v, `Saved: ${word.toLowerCase()} for ${base}, ${L.machineText(v)}.`);
    } }, `Save ${db ? "dumbbells" : "machine weights"}`);
    const clearBtn = own ? el("button", { class: "ghost sm", onclick: () => save(null, `Cleared your setting: Coach C learns ${db ? "the dumbbells" : "the machine"} from your sets again.`) }, "Clear my setting") : null;
    return el("div", { class: "lp-card lp-mw" }, el("div", { class: "lp-ch" }, el("b", {}, word)),
      el("p", { class: "lp-cap" }, now),
      el("p", { class: "lp-cap" }, "Targets land on a weight you have, rounded down, with more reps to make up the gap. The − and + keys when you log a set jump between these weights."),
      el("div", { class: "lp-mw-row" }, inp, saveBtn, clearBtn));
  }

  function howTo(g, n) {
    const d = el("details", { class: "lp-card lp-how" }, el("summary", {}, el("b", {}, "How to do it"), el("small", {}, n < 3 ? "" : "Tap to open")));
    if (n < 3) d.open = true;             // spec §4: open until the lift has 3 sessions, then folded so the page is about progress
    if (!g) { d.append(el("p", { class: "lp-none" }, "Coach C hasn't written a how-to for this lift yet.")); return d; }
    const sec = (title, kids) => el("div", { class: "lp-hsec" }, el("small", {}, title), kids);
    d.append(...[sec("Setup", el("p", {}, g.setup)),
      sec("Cues, in order", el("ol", { class: "lp-steps" }, ...g.cues.map((c, i) => el("li", {}, el("i", {}, String(i + 1)), el("span", {}, c))))),
      sec("Common mistakes", el("ul", { class: "lp-bad" }, ...g.mistakes.map((c) => el("li", {}, el("i", {}, "✕"), el("span", {}, c))))),
      g.safety ? sec("Training alone", el("p", { class: "lp-safe" }, el("i", {}, "!"), el("span", {}, g.safety))) : null,
      g.one ? sec("One arm or one leg", el("p", {}, g.one.replace(/^(one-arm|one-leg):\s*/i, ""))) : null,
      g.note ? sec("Note", el("p", {}, g.note)) : null].filter(Boolean));
    return d;
  }

  function body(name) {
    const base = baseOf(name), side = sideOf(name);
    const sidesLogged = ["both", "arm", "leg"].filter((s) => s === side || historyOf(base, s).length);
    const hist = historyOf(base, side), shown = side === "both" ? base : `${base} (one ${side})`;
    const doneToday = hist.length && LL().localToday && hist[hist.length - 1].day === LL().localToday();
    const t = (doneToday && afterFor(shown)) || targetFor(shown), l = liftFor(shown) || liftFor(base) || liftFor(name), g = guideFor(base);
    const kind = kindOf(base, t, l, hist);
    const kids = [];

    if (sidesLogged.length > 1) kids.push(el("div", { class: "lp-chips", role: "group", "aria-label": "Which version" },
      ...sidesLogged.map((s) => el("button", { class: `tog sm ${s === side ? "on" : ""}`, "aria-pressed": String(s === side),
        onclick: () => openLift(s === "both" ? base : `${base} (one ${s})`, true) }, s === "both" ? (/leg/i.test(base) || side === "leg" ? "Both legs" : "Both arms") : `One ${s}`))));

    // 1. Coach C's line for next time (coach.targets; no new logic)
    const range = (t && t.range) || (l && l.range) || null;
    const coachTxt = t && hist.length ? `Next time: ${t.aim}` : kind === "scale"
      ? `First time: set the machine help so you can do ${range ? range[0] : 6} reps with 2 left in the tank. That sets your starting point.`
      : `First time: find a weight you can do for ${range ? range[0] : 8} reps with 2 left in the tank. That sets your starting point.`;
    kids.push(el("div", { class: "lp-card lp-coach" }, el("small", {}, "Coach C's plan for next time"), el("b", {}, coachTxt),
      t && hist.length && t.last ? el("span", {}, t.last) : null, t && t.from ? el("span", {}, `Starting weight converted from ${t.from}`) : null));

    // 2. one chart
    kids.push(el("div", { class: "lp-card" }, el("div", { class: "lp-ch" }, el("b", {}, CHART_TITLE[kind]),
      l && l.provisional && hist.length && hist.length < 3 && kind === "max" ? el("span", { class: "lp-tag" }, "Few sessions so far") : null),
      chart(hist, kind), hist.length >= 3 ? el("p", { class: "lp-cap" }, CHART_HELP[kind]) : null,
      (() => { const lr = hist.length && LL().sideAvgText ? LL().sideAvgText(S.gym, hist[hist.length - 1].name, null) : null; return lr ? el("p", { class: "lp-cap" }, lr) : null; })()));   // spec §25

    // the hero: what it trains (muscle map) + the 4 numbers that matter (the owner, 13 Dec: "nothing to catch your eye")
    let top = null, most = null;
    if (hist.length) {
      const all = hist.flatMap((h) => h.sets.map((x) => ({ x, h })));
      const score = (p) => kind === "scale" ? (p.x.kg == null ? 0 : p.h.added ? Number(p.x.kg) : -Number(p.x.kg)) * 1000 + (Number(p.x.reps) || 0)
        : kind === "reps" ? (Number(p.x.reps) || 0) * 1000 + (Number(p.x.kg) || 0) : (Number(p.x.kg) || 0) * 1000 + (Number(p.x.reps) || 0);
      top = all.reduce((a, b) => (score(b) > score(a) ? b : a));
      const last = hist[hist.length - 1], lastTop = last.sets.reduce((a, b) => ((Number(b.kg) || 0) > (Number(a.kg) || 0) ? b : a));
      const atNow = all.filter((p) => Number(p.x.kg || 0) === Number(lastTop.kg || 0) && p.h.added === last.added);
      most = atNow.reduce((a, b) => ((Number(b.x.reps) || 0) > (Number(a.x.reps) || 0) ? b : a), atNow[0]);
      if (most && (most.h === top.h && most.x === top.x || kind === "reps")) most = null;
    }
    const tiles = [];
    const nextBig = !hist.length || !t ? "Find it" : t.target != null ? (kind === "scale" ? scaleWords(t.scale === "added" ? Number(t.target) : -Number(t.target)) : `${n1(t.target)} kg`) : kind === "reps" || t.kind === "bodyweight" ? "Bodyweight" : "Find it";
    // Coach C (13 Dec late): the rep goal is a minimum for every set, judged on the lowest set; show all of last time's sets beside it
    const lastH0 = hist[hist.length - 1];
    const allSets = (h) => { const kgs = new Set(h.sets.map((x) => String(x.kg))); return kgs.size === 1 && h.sets.every((x) => x.reps != null)
      ? `${setWords({ kg: h.sets[0].kg, reps: null }, h, kind)} × ${h.sets.map((x) => x.reps).join(", ")}` : h.sets.map((x) => setWords(x, h, kind)).join(", "); };
    const repsList = lastH0 ? lastH0.sets.map((x) => x.reps).filter((r) => r != null).join(", ") : "";
    const minLine = hist.length && t && t.rep_goal != null && !t.day ? `At least ${t.rep_goal} on every set${repsList ? ` (last time ${repsList})` : ""}` : null;
    tiles.push(tile("Next time", nextBig, minLine || (!hist.length ? `first time · ${range ? `${range[0]}–${range[1]}` : ""} reps` : [t && t.rep_goal ? `× ${t.rep_goal} reps` : range ? `${range[0]}–${range[1]} reps` : "", t && t.day ? `${t.day} day` : ""].filter(Boolean).join(" · ")), "accent"));
    tiles.push(tile(kind === "scale" ? "Best: least help" : kind === "reps" ? "Most reps" : "Heaviest set", top ? setWords(top.x, top.h, kind) : "–", top ? `on ${dateTxt(top.h.day)}${most ? ` · most at today's weight ${setWords(most.x, most.h, kind)}` : ""}` : "nothing logged yet"));
    const lastH = hist[hist.length - 1];     // the heaviest set (all-time, with its date) is the tile above
    tiles.push(tile("Last time", lastH ? allSets(lastH) : "–", lastH ? dateTxt(lastH.day) : "not logged yet"));
    // the ring: toward the coach's stage target when there is one, else toward 3 sessions (when the trend starts)
    const tgt = l && l.target_kg && kind !== "iso" ? Number(l.target_kg) : null;
    // Coach C: the ring is the heaviest set you have lifted ÷ the goal kg, never an estimated max (the Strength tab says "50 of 80 kg")
    const heavy = kind === "scale" ? null : l && l.best && l.best.kg != null ? Number(l.best.kg) : top && Number(top.x.kg) > 0 ? Number(top.x.kg) : null;
    const byKg = tgt && l.pct != null && kind !== "scale" && heavy != null;
    const fr = byKg ? Math.min(1, heavy / tgt) : Number(l && l.pct);
    let ringNode;
    if (byKg) ringNode = ring(fr, n1(heavy), `of ${n1(tgt)} kg`, `Heaviest set ${n1(heavy)} kg of the ${n1(tgt)} kg target`);
    else if (tgt && l.pct != null && kind !== "scale" && hist.length) ringNode = ring(0, "–", `of ${n1(tgt)} kg`, `No weighted set yet, the target is ${n1(tgt)} kg`);
    else if (tgt && l.pct != null) {                                       // assisted lifts: the machine help you have dropped to, in kg (no percent)
      const bv = Math.max(...hist.map((h) => valueOf(h, "scale")).filter((v) => Number.isFinite(v)), -Infinity);
      ringNode = Number.isFinite(bv) ? ring(Number(l.pct), bv < 0 ? n1(-bv) : bv === 0 ? "BW" : `+${n1(bv)}`, bv < 0 ? "kg help" : bv === 0 ? "bodyweight" : "kg added", `Best so far: ${scaleWords(bv)}`)
        : ring(0, "–", "no sets yet", "No sets logged yet");
    }
    else if (hist.length < 3) ringNode = ring(hist.length / 3, `${hist.length}/3`, "sessions", `${hist.length} of 3 sessions before the trend shows`);
    else ringNode = ring(1, String(hist.length), "sessions", `${hist.length} sessions logged`);
    const ringCap = tgt && l.pct != null ? (l.milestone_text || `Target ${n1(tgt)} kg`) : hist.length < 3 ? "Trend starts at 3" : "Logged so far";
    const hero = el("div", { class: "lp-hero" },
      g && g.why ? el("div", { class: "lp-why" }, el("span", { class: `lp-tagc t-${String(g.tag || "").toLowerCase().replace(/[^a-z]+/g, "-")}` }, g.tag || "Why"),
        el("p", {}, g.why)) : null,
      el("div", { class: "lp-card lp-hbody" }, el("small", {}, "What it trains"), muscleMap(g && g.trains), g && g.trains ? el("span", { class: "lp-trains" }, g.trains.replace(" · helps: ", " · helped by ")) : null),
      el("div", { class: "lp-tiles" }, ...tiles, el("div", { class: "lp-tile lp-rtile" }, el("small", {}, tgt && l.pct != null ? "Toward your target" : "Sessions"), ringNode, el("span", {}, ringCap))));
    if (kind === "iso") kids.push(el("p", { class: "lp-cap lp-pad" }, "A small move like this is judged by its trend only: no strength target."));

    // 5. last 5 sessions (+ all history, folded)
    const rowOf = (h, i, list) => {
      const v = valueOf(h, kind), pv = i + 1 < list.length ? valueOf(list[i + 1], kind) : null;
      const dir = v == null || pv == null ? null : v > pv + 0.01 ? "up" : v < pv - 0.01 ? "down" : "same";
      const grip = (GRIP_RE.exec(h.name) || [])[1];
      const L = LL(), chk = h.check && L.CHECK_LABEL ? L.CHECK_LABEL[h.check] : null;
      return el("div", { class: "lp-srow" },
        el("span", { class: "d" }, dateTxt(h.day), el("small", {}, [grip ? `${cap(grip)} grip` : "", chk ? `Felt ${chk.toLowerCase()}` : ""].filter(Boolean).join(" · "))),
        setBars(h, kind, barTop),
        el("span", { class: "s" }, h.sets.map((x) => setWords(x, h, kind)).join("  ·  "), h.note ? el("small", {}, `Note: ${h.note}`) : null),
        dir ? el("span", { class: `a ${dir}`, title: dir === "up" ? "Better than the session before" : dir === "down" ? "Lower than the session before" : "Same as the session before" },
          dir === "up" ? "↑" : dir === "down" ? "↓" : "=") : el("span", { class: "a" }));
    };
    const newest = hist.slice().reverse();
    const barTop = Math.max(1, ...hist.flatMap((h) => h.sets.map((x) => (kind === "reps" ? Number(x.reps) || 0 : Number(x.kg) || 0))));
    const sess = el("div", { class: "lp-card" }, el("div", { class: "lp-ch" }, el("b", {}, "Last 5 sessions"),
      el("small", {}, hist.length ? `${hist.length} logged` : "")));
    if (!newest.length) sess.append(el("p", { class: "lp-none" }, "Not logged yet. Your sets show here after your first session."));
    else sess.append(...newest.slice(0, 5).map((h, i) => rowOf(h, i, newest)));
    if (newest.length > 5) {
      const more = el("details", { class: "lp-more" }, el("summary", {}, `Show all ${newest.length} sessions`), ...newest.slice(5).map((h, i) => rowOf(h, i + 5, newest)));
      sess.append(more);
    }
    kids.push(sess);

    // the info block and the how-to
    // on a wide screen (PC) the info and how-to sit in a second column beside the stats
    const side2 = [infoBlock(base, t, l, kind, g), machineCard(base, kind), howTo(g, hist.length)].filter(Boolean);
    // the owner 18 Dec: the Smith calf raise says it is standing (logged name stays "Calf Raise (Smith)")
    const shownBase = /^calf raise \(smith\)$/i.test(base) ? "Standing Smith Calf Raise" : base;
    return { title: side === "both" ? shownBase : `${shownBase} (one ${side})`, kids, side: side2, hero };
  }

  function openLift(name, replace) {
    if (!name || typeof S === "undefined" || !S.gym) return;
    const from = replace && open ? open._from : document.activeElement;
    if (open) { const w = open; open = null; document.removeEventListener("keydown", w._key); w.remove(); }
    const { title, kids, side, hero } = body(canon(name));
    // The owner (13 Dec, late): a modal window over the page you were on, not a full page; click outside or Close to go back
    const back = el("button", { class: "lp-back", onclick: () => close(), "aria-label": "Close and go back to where you were" }, "✕ Close");
    const wrap = el("div", { class: "lp-wrap", onclick: (e) => { if (e.target === wrap) close(); } },
      el("div", { class: "lp-modal", role: "dialog", "aria-modal": "true", "aria-label": `${title}: your stats and how to do it` },
        el("div", { class: "lp-page" }, el("header", { class: "lp-head" }, el("h1", {}, title), back), hero,
          el("div", { class: "lp-cols" }, el("div", { class: "lp-main" }, ...kids), el("div", { class: "lp-side" }, ...side)))));
    wrap._from = from;
    wrap._key = (e) => { if (e.key === "Escape" && open === wrap && !document.querySelector(".sheet-wrap:not(.closing)")) { e.stopPropagation(); close(); } };
    document.addEventListener("keydown", wrap._key);
    document.body.append(wrap);
    document.documentElement.classList.add("locked");
    open = wrap;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches || !Element.prototype.animate;
    if (!still && !replace) {
      wrap.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180 });
      wrap.firstChild.animate([{ opacity: 0, transform: "translateY(10px) scale(.97)" }, { opacity: 1, transform: "none" }], { duration: 240, easing: "cubic-bezier(.22,.8,.26,1)" });
    }
    back.focus({ preventScroll: true });
  }

  // make any element open the lift's page: the whole element is the target, with a small "›" so it reads as tappable
  function liftLink(node, name) {
    if (!node || !name) return node;
    node.classList.add("lp-link");
    node.setAttribute("role", "button"); node.tabIndex = 0;
    if (!node.getAttribute("aria-label")) node.setAttribute("aria-label", `${node.textContent.trim().slice(0, 80)}. Open ${baseOf(name)}: stats and how to do it`);
    node.addEventListener("click", (e) => { if (e.target.closest("button, a, input, summary") && e.target.closest("button, a, input, summary") !== node) return; e.stopPropagation(); openLift(name); });
    node.addEventListener("keydown", (e) => { if (e.target === node && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); e.stopPropagation(); openLift(name); } });
    return node;
  }

  window.openLift = openLift;
  window.liftLink = liftLink;
  window.LiftPage = { open: openLift, link: liftLink, close, baseOf, historyOf, kindOf, valueOf };
})();
