// The Body tab (Figma 64:151): a hero with the 7-day average, a real weight chart (gridlines, kg axis, the 7-day line, the target corridor
// and the dashed goal), ONE "Weigh in or measure" button (opens the existing weighSheet / waistSheet), waist / shoulders / arm tiles with cm
// targets, and a body log. Weights come from logic.js adjustedWeights (meals and clothes taken off), the corridor from CoachBody.corridor.
// No target weight -> the plain 7-day trend and one quiet prompt; no height -> measurements without targets, with their change.
"use strict";

const TabBody = (() => {
  const NS = "http://www.w3.org/2000/svg";
  const sv = (tag, attrs = {}, ...kids) => {
    const n = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    for (const k of kids) if (k) n.append(k);
    return n;
  };
  const short = (iso) => { const [, m, d] = iso.split("-").map(Number); return `${L.NAMES[L.weekday(iso)]} ${d} ${L.MONTHS[m - 1].slice(0, 3)}`; };
  const kg1 = (v) => (Math.round(v * 10) / 10).toFixed(1);
  const num = (v) => String(Math.round(v * 10) / 10);
  const RANGES = [["4w", "4 weeks", 28], ["3m", "3 months", 91], ["all", "All", null]];
  let range = "3m", logAll = false;

  const goalKg = () => {
    const g = (S.coach && S.coach.pace && S.coach.pace.goal) ?? (TabKit.st().profile || {}).goal_kg ?? TabKit.st().goal_kg;
    return g != null && Number(g) > 0 ? Number(g) : null;
  };
  const series = () => Object.entries(L.adjustedWeights(S.gym)).filter(([, v]) => Number.isFinite(v)).sort((a, b) => a[0].localeCompare(b[0]));
  const avg7 = (pts) => pts.map(([d], i) => {
    const win = pts.slice(0, i + 1).filter(([x]) => L.daysBetween(x, d) < 7).map((p) => p[1]);
    return [d, win.reduce((a, b) => a + b, 0) / win.length];
  });
  // The owner's phone does not run the coach (rule: show the PC's numbers, never recompute): no CoachBody there, so the shoulder:waist
  // stage targets, the target corridor and the arm reading from the coach are left out; the tiles show his last tape reading from gym.json.
  const maths = () => TabKit.friend() && typeof CoachBody !== "undefined";
  const lastTape = (key) => {
    const pts = Object.entries(L.adjustedMeasure ? L.adjustedMeasure(S.gym, key) : S.gym[key] || {}).filter(([d, v]) => d <= today() && Number.isFinite(Number(v))).sort((a, b) => a[0].localeCompare(b[0]));
    return pts.length ? Number(pts[pts.length - 1][1]) : null;
  };
  const shape = () => { if (!maths()) return { shoulders: lastTape("shoulders") }; try { return CoachUtil.use_profile(S.st.profile, () => CoachBody.shape(S.st, today(), S.gym, ((S.coach || {}).pace || {}).latest, goalKg()), true); } catch (e) { return {}; } };
  const arm = () => { if (!maths()) return { value: lastTape("arm") }; try { return CoachBody.arm(S.st, S.gym, today()); } catch (e) { return {}; } };

  // ---------------------------------------------------------------- the chart
  const niceStep = (span) => { for (const s of [0.5, 1, 2, 5, 10, 20]) if (span / s <= 4.5) return s; return 50; };
  function chart(pts, avg, goal) {
    const W = 333, H = 190, pl = 4, pr = 30, pt = 10, pb = 24, t0 = today(), r = RANGES.find((x) => x[0] === range);
    const first = pts[0][0], xmin = r[2] ? (L.addDays(t0, -r[2]) > first ? L.addDays(t0, -r[2]) : first) : first, xmax = t0;
    const span = Math.max(1, L.daysBetween(xmin, xmax));
    const X = (d) => pl + (Math.max(0, Math.min(span, L.daysBetween(xmin, d))) / span) * (W - pl - pr);
    const seen = avg.filter(([d]) => d >= xmin), raw = pts.filter(([d]) => d >= xmin);
    const stt = TabKit.st(), start = stt.start && stt.start.kg != null ? stt.start : { date: first, kg: pts[0][1] };
    let cor = null; if (maths()) try { cor = CoachBody.corridor(start, goal); } catch (e) { cor = null; }
    const at = (rate, d) => Math.max(goal || 0, start.kg - (rate * L.daysBetween(start.date, d)) / 7);
    const vals = [...seen.map((p) => p[1]), ...raw.map((p) => p[1]), ...(goal != null ? [goal] : [])];
    if (cor) vals.push(at(cor.lo, xmin), at(cor.hi, xmax), at(cor.hi, xmin), at(cor.lo, xmax));
    let lo = Math.min(...vals), hi = Math.max(...vals);
    const step = niceStep(hi - lo || 1);
    lo = Math.floor((lo - step * 0.2) / step) * step; hi = Math.ceil((hi + step * 0.2) / step) * step;
    const Y = (v) => pt + (H - pt - pb) * (1 - (v - lo) / (hi - lo));
    const svg = sv("svg", { viewBox: `0 0 ${W} ${H}`, class: "gb-chart", role: "img", "aria-label": `Body weight, 7-day average ${kg1(avg[avg.length - 1][1])} kg${goal != null ? `, target ${num(goal)} kg` : ""}` });
    const defs = sv("defs", {}, sv("linearGradient", { id: "gbfill", x1: 0, x2: 0, y1: 0, y2: 1 }, sv("stop", { offset: 0, "stop-color": "#8fe3b5", "stop-opacity": .3 }), sv("stop", { offset: 1, "stop-color": "#8fe3b5", "stop-opacity": 0 })));
    svg.append(defs);
    for (let v = lo; v <= hi + 1e-6; v += step) {
      svg.append(sv("line", { x1: pl, x2: W - pr + 4, y1: Y(v), y2: Y(v), class: "grid" }));
      const t = sv("text", { x: W, y: Y(v) + 4, "text-anchor": "end", class: "ax" }); t.textContent = num(v); svg.append(t);
    }
    if (cor) {                                           // the corridor: where you should be if you lose 0.25-0.5 kg a week
      const days = [0, span / 2, span].map((i) => L.addDays(xmin, Math.round(i)));
      const up = days.map((d) => `${X(d).toFixed(1)},${Y(at(cor.lo, d)).toFixed(1)}`), dn = days.slice().reverse().map((d) => `${X(d).toFixed(1)},${Y(at(cor.hi, d)).toFixed(1)}`);
      svg.append(sv("polygon", { points: [...up, ...dn].join(" "), class: "corridor" }));
    }
    if (goal != null) {
      svg.append(sv("line", { x1: pl, x2: W - pr + 4, y1: Y(goal), y2: Y(goal), class: "goal" }));
      const gt = sv("text", { x: pl + 2, y: Y(goal) - 5, class: "gl" }); gt.textContent = `${num(goal)} kg target`; svg.append(gt);
    }
    if (seen.length >= 2) {
      const line = seen.map(([d, v]) => `${X(d).toFixed(1)},${Y(v).toFixed(1)}`);
      svg.append(sv("polygon", { points: `${X(seen[0][0]).toFixed(1)},${Y(lo)} ${line.join(" ")} ${X(seen[seen.length - 1][0]).toFixed(1)},${Y(lo)}`, fill: "url(#gbfill)" }));
      svg.append(sv("polyline", { points: line.join(" "), class: "avg" }));
    }
    if (TabKit.friend()) raw.forEach(([d, v]) => svg.append(sv("circle", { cx: X(d), cy: Y(v), r: 2, class: "raw" })));
    if (seen.length) { const [d, v] = seen[seen.length - 1]; svg.append(sv("circle", { cx: X(d), cy: Y(v), r: 5, class: "now" })); }
    const lab = (d, anchor, x) => { const t = sv("text", { x, y: H - 6, "text-anchor": anchor, class: "ax" }); const [, m, dd] = d.split("-").map(Number); t.textContent = `${dd} ${L.MONTHS[m - 1].slice(0, 3)}`; svg.append(t); };
    lab(xmin, "start", pl); lab(L.addDays(xmin, Math.round(span / 2)), "middle", (pl + W - pr) / 2); lab(xmax, "end", W - pr);
    return svg;
  }

  // ---------------------------------------------------------------- hero
  function paceLine() {
    const pc = (S.coach && S.coach.pace) || {};
    const rate = pc.rate != null && goalKg() == null && Math.abs(pc.rate) < 0.05 ? "About level over 3 weeks" : pc.rate != null ? `${pc.rate > 0 ? "−" : "+"}${num(Math.abs(pc.rate))} kg a week` : null;
    const tail = pc.verdict === "on" && pc.projected_label ? `on pace for ${num(pc.goal)} kg around ${pc.projected_label}` : pc.title ? pc.title : null;
    return [rate, tail].filter(Boolean).join(" · ");
  }
  function hero(goal) {
    const pts = series(), avg = avg7(pts), pc = (S.coach && S.coach.pace) || {};
    const cur = pc.latest != null ? Number(pc.latest) : avg.length ? avg[avg.length - 1][1] : null;
    const seg = el("div", { class: "gb-seg", role: "group", "aria-label": "Chart range" }, ...RANGES.map(([k, label]) =>
      el("button", { class: k === range ? "on" : "", "aria-pressed": String(k === range), onclick: () => { range = k; render(); } }, label)));
    const wk = Object.keys(S.gym.weights || {}).sort(), last = wk[wk.length - 1];
    const toGo = cur != null && goal != null ? cur - goal : null;
    return el("section", { class: "card gb-hero" },
      el("div", { class: "gb-hrow" }, el("span", { class: "ph-kick" }, "7-day average"), seg),
      cur != null ? el("div", { class: "gb-big" }, kg1(cur), el("i", {}, " kg")) : el("div", { class: "gb-big dash" }, "–"),
      cur != null ? toGo == null ? null : el("span", { class: "gb-tag" }, toGo > 0.05 ? `${num(toGo)} kg to your ${num(goal)} kg target` : `At your ${num(goal)} kg target`)
        : el("p", { class: "gs-sub" }, "Your first weigh-in starts the chart."),
      pts.length ? chart(pts, avg, goal) : null,
      paceLine() ? el("p", { class: "gb-pace" }, paceLine()) : null,
      ((S.coach || {}).board || {}).phase_line ? el("p", { class: "gb-pace dim" }, S.coach.board.phase_line) : null,
      goal == null && TabKit.friend() ? el("button", { class: "gs-link gb-ask", onclick: () => Tabs.profile() }, "Add a target weight to get weight advice") : null,
      last ? el("p", { class: "gb-last" }, el("i", { "aria-hidden": "true" }), `Last weigh-in ${short(last)} · ${kg1(S.gym.weights[last])} kg`) : null);
  }

  // ---------------------------------------------------------------- the one button
  function chooser() {
    let close;
    const go = (fn) => () => { close(); fn(); };
    close = sheet("Weigh in or measure", "Pick what you are logging. Any day works.",
      el("button", { class: "primary wide", onclick: go(() => weighSheet()) }, "Weigh in: body weight"),
      el("button", { class: "ghost wide", style: "margin-top: 8px", onclick: go(() => waistSheet({ all: true })) }, "Measure waist, shoulders and arm"),
      el("div", { class: "row end", style: "margin-top: 8px" }, el("button", { class: "ghost", onclick: () => close() }, "Cancel")));
  }
  const action = () => el("button", { class: "primary wide gb-act", onclick: chooser }, el("span", { "aria-hidden": "true" }, "+"), "Weigh in or measure");

  // ---------------------------------------------------------------- measurements: waist / shoulders / arm
  const nextSunday = () => { const t = today(), add = (6 - L.weekday(t) + 7) % 7 || 7; return L.addDays(t, add); };
  const nextFirstSunday = () => {
    let d = L.addDays(today(), 1);
    for (let i = 0; i < 70; i++, d = L.addDays(d, 1)) if (L.weekday(d) === 6 && Number(d.slice(8)) <= 7) return d;
    return nextSunday();
  };
  function tile(key, label, tone, glyph, value, target, whenIso, trend) {
    return el("div", { class: `gb-m ${value == null ? "empty" : ""}` },
      el("div", { class: "gb-mh" }, el("span", { class: `gb-ico ${tone}`, "aria-hidden": "true" }, glyph), el("small", {}, label)),
      value != null ? el("b", {}, num(value), el("i", {}, " cm")) : el("b", { class: "dash" }, "—"),
      value != null ? el("small", { class: "t" }, target != null ? `Target about ${target}` : trend || "Your latest reading")
        : el("small", { class: "when" }, `Measure on ${short(whenIso)}`));
  }
  // no height: no targets, so each tile says how the number moved since the reading before
  function moved(key) {
    let pts = []; if (!maths()) return null; try { pts = Object.entries(CoachBody.body_points(TabKit.st(), S.gym, key)).filter(([d]) => d <= today()).sort((a, b) => a[0].localeCompare(b[0])); } catch (e) { pts = []; }
    if (pts.length < 2) return null;
    const [d0, v0] = pts[pts.length - 2], diff = Math.round((pts[pts.length - 1][1] - v0) * 10) / 10;
    return diff ? `${diff > 0 ? "Up" : "Down"} ${num(Math.abs(diff))} cm since ${short(d0)}` : `Same as ${short(d0)}`;
  }
  function measures() {
    const plain = !(Number((TabKit.st().profile || {}).height_cm) > 0), tr = (k) => (plain ? moved(k) : null);
    const wa = ((S.coach || {}).waist || {}), sh = shape(), ar = arm(), st0 = (sh.stages || [])[0] || {};
    return [el("h3", { class: "gs-sec" }, "Measurements"),
      el("div", { class: "gb-ms" },
        tile("waist", "Waist", "mint", "W", wa.latest, st0.waist, nextSunday(), tr("waist")),
        tile("shoulders", "Shoulders", "blue", "S", sh.shoulders, st0.shoulders, nextFirstSunday(), tr("shoulders")),
        tile("arm", "Arm", "violet", "A", ar.value, null, nextFirstSunday(), tr("arm")))];
  }

  // ---------------------------------------------------------------- body log
  function logRows() {
    const rows = {}, tagsW = S.gym.weigh_tags || {}, adj = L.adjustedWeights(S.gym);
    const add = (d, r) => { (rows[d] = rows[d] || []).push(r); };
    for (const [d, v] of Object.entries(S.gym.weights || {})) {
      const t = tagsW[d] || {}, notes = [t.ate ? "ate" : null, t.clothes ? `${t.clothes} clothes` : null].filter(Boolean);
      add(d, { title: "Weigh-in", sub: notes.length ? `Scale ${num(v)} kg · ${notes.join(", ")}` : null, val: `${num(adj[d] ?? v)} kg` });
    }
    const adjM = (k) => (L.adjustedMeasure ? L.adjustedMeasure(S.gym, k) : S.gym[k] || {});
    for (const [k, label] of [["waist", "Waist"], ["shoulders", "Shoulders"], ["arm", "Arm"]])
      for (const [d, v] of Object.entries(adjM(k))) add(d, { title: label, sub: "Tape measure", val: `${num(v)} cm` });
    return Object.keys(rows).sort().reverse().flatMap((d) => rows[d].map((r) => ({ d, ...r })));
  }
  function log() {
    const all = logRows();
    if (!all.length) return [el("h3", { class: "gs-sec" }, "Body log"), el("section", { class: "card" }, el("p", { class: "ph-none" }, "Your weigh-ins and measurements are listed here, newest first."))];
    const shown = logAll ? all.slice(0, 40) : all.slice(0, 4);
    return [el("div", { class: "gs-sec-row" }, el("h3", { class: "gs-sec" }, "Body log"),
        all.length > 4 ? el("button", { class: "gs-link", onclick: () => { logAll = !logAll; render(); } }, logAll ? "Show fewer" : "See all") : null),
      el("section", { class: "card gs-list" }, ...shown.map((r) => el("div", { class: "gb-row" },
        el("span", { class: "gb-date" }, el("small", {}, L.NAMES[L.weekday(r.d)].toUpperCase()), el("b", {}, String(Number(r.d.slice(8))))),
        el("span", { class: "grow" }, el("b", {}, r.title), r.sub ? el("small", {}, r.sub) : null), el("span", { class: "gb-val" }, r.val))))];
  }

  function view() {
    const t0 = today(), [, m, d] = t0.split("-").map(Number), over = `${L.LONG[L.weekday(t0)]} ${d} ${L.MONTHS[m - 1]}`;
    const goal = goalKg();
    return [TabKit.head("Body", over), hero(goal), action(), ...measures(), ...log()];
  }
  return { view };
})();
