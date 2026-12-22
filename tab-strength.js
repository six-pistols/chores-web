// The Strength tab (Figma 63:392): quiet stat tiles, one hero with the goal lifts (capsule bars), sessions per week as a real bar chart with a
// goal line, and "Every exercise" as an inset list. All numbers come from S.coach (board, lifts, stats). Never an estimated max: lifts show
// the heaviest set ("90 kg × 5"); a lift's own page (openLift, lift-page.js) has the rest. Mint = good, amber = attention, never red.
"use strict";

const TabStrength = (() => {
  const NS = "http://www.w3.org/2000/svg";
  const kg = (v) => String(+v);
  const sv = (tag, attrs = {}, ...kids) => {
    const n = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    for (const k of kids) if (k) n.append(k);
    return n;
  };
  const chev = () => sv("svg", { viewBox: "0 0 24 24", class: "gs-chev", "aria-hidden": "true" }, sv("path", { d: "M9 5.5l6.5 6.5L9 18.5" }));
  const short = (n) => (typeof Session !== "undefined" && Session.shortEx ? Session.shortEx(n) : n);
  const setText = (b) => (b && b.kg != null ? `${kg(b.kg)} kg${b.reps ? ` × ${b.reps}` : ""}` : null);   // the heaviest set, as logged
  const dateOf = (iso) => { const [, m, d] = iso.split("-").map(Number); return `${L.NAMES[L.weekday(iso)]} ${d}`; };
  const open = (name) => () => (window.openLift ? openLift(name) : null);
  const assisted = (l) => /assist/i.test(l.name || "");
  const vTone = (v) => (/improv|stronger/i.test(v || "") ? "up" : /slip/i.test(v || "") ? "warn" : "");
  const isoWeek = (iso) => {   // ISO week number of a date (Monday-based)
    const d = new Date(`${iso}T00:00:00Z`), day = (d.getUTCDay() + 6) % 7;
    d.setUTCDate(d.getUTCDate() - day + 3);
    const y0 = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
    return 1 + Math.round(((d - y0) / 864e5 - 3 + ((y0.getUTCDay() + 6) % 7)) / 7);
  };
  let showAll = false;

  // the owner's phone has no coach.json: the lifts to keep up while away come from his coach plan, and his target weight from its pace
  const keepNames = () => (TabKit.friend() ? (TabKit.st().profile || {}).keepalive_lifts : ((S.coach && S.coach.away && S.coach.away.keepalive) || {}).lifts) || [];
  const ownGoal = () => (TabKit.friend() ? 0 : Number(((S.coach && S.coach.pace) || {}).goal) || 0);
  const lifts = () => (S.coach && Array.isArray(S.coach.lifts) ? S.coach.lifts : []);
  const stats = () => (S.coach && S.coach.stats) || {};
  const board = () => (S.coach && S.coach.board) || {};

  // ---------------------------------------------------------------- the two quiet tiles
  function latestBest() {
    const list = (stats().best_list || []).filter((b) => b && b.name && b.kg != null).slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
    return list[0] || null;
  }
  function tiles() {
    const pb = latestBest(), st = stats();
    return el("div", { class: "gs-tiles" },
      el(pb ? "button" : "div", { class: "gs-tile", ...(pb ? { onclick: open(pb.name) } : {}) },
        el("small", {}, "Latest personal best"),
        pb ? [el("b", {}, kg(pb.kg), el("i", {}, " kg"), pb.reps ? el("span", {}, ` × ${pb.reps}`) : null),
          el("small", { class: "sub" }, `${short(pb.name)}${pb.date ? ` · ${dateOf(pb.date)}` : ""}`)]
          : [el("b", { class: "dash" }, "–"), el("small", { class: "sub" }, "Your first heaviest set shows here")]),
      el("div", { class: "gs-tile" },
        el("small", {}, "Sessions this year"),
        el("b", {}, st.year != null ? String(st.year) : "–", el("i", {}, st.year === 1 ? " session" : " sessions")),
        el("small", { class: "sub" }, st.goal ? `Goal: ${st.goal} a week` : "")));
  }

  // ---------------------------------------------------------------- hero: lifts toward their goals
  function goalLifts() {
    const all = lifts(), keep = keepNames().map((n) => all.find((l) => l.name === n)).filter(Boolean);
    const withBar = (l) => l.pct != null && (l.target_kg != null || assisted(l));
    const pool = [...keep, ...all.filter((l) => !keep.includes(l) && withBar(l))];
    const goal = pool.filter(withBar).slice(0, 3);
    const empty = pool.find((l) => !withBar(l) && !goal.includes(l));
    if (goal.length < 3 && empty) goal.push(empty);
    return goal.slice(0, 3);
  }
  function liftRow(l) {
    const row = (kids) => el("button", { class: "gs-goal", onclick: open(l.name) }, ...kids);
    if (l.pct == null || (l.target_kg == null && !assisted(l))) {
      return row([el("div", { class: "gs-gtop" }, el("b", {}, short(l.name)),
          el("span", { class: "gs-cap" }, l.sessions ? `${3 - Math.min(2, l.sessions)} more ${3 - Math.min(2, l.sessions) === 1 ? "session" : "sessions"}` : "First session sets your start")),
        el("div", { class: "gs-bar empty" }), el("small", { class: "gs-note" }, l.bar_text || "Needs 3 sessions")]);
    }
    const help = assisted(l), best = l.best && l.best.kg != null ? Number(l.best.kg) : null;
    const frac = help || best == null ? Number(l.pct) : Math.min(1, best / Number(l.target_kg));
    const toGo = help ? l.kg_to_go : best != null ? Math.max(0, Number(l.target_kg) - best) : l.kg_to_go;
    const m = /^(\d+(?:\.\d+)?) kg help/.exec(l.bar_text || "");
    const big = help ? (m ? [kg(m[1]), el("i", {}, " kg help")] : [el("i", {}, "Assisted")]) : [best != null ? kg(best) : "–", el("span", {}, ` of ${kg(l.target_kg)} kg`)];
    return row([el("div", { class: "gs-gtop" }, el("b", {}, short(l.name)),
        toGo != null ? el("span", { class: "gs-togo" }, toGo > 0 ? `${kg(Math.round(toGo * 10) / 10)} kg ${help ? "of help to drop" : "to go"}` : "Goal reached") : null),
      el("div", { class: "gs-big" }, ...big),
      el("div", { class: "gs-bar" }, el("i", { style: `width:${(Math.max(0.02, Math.min(1, frac)) * 100).toFixed(0)}%` }))]);
  }
  function hero() {
    const b = board(), hd = (b.strength || {}).headline || {}, ms = b.milestone;
    const noKg = !(Number(TabKit.st().goal_kg || (TabKit.st().profile || {}).goal_kg || ownGoal()) > 0) && !Object.keys(S.gym.weights || {}).length;   // nothing to set lift goals from
    const goal = noKg ? [] : goalLifts();
    return el("section", { class: "card gs-hero" },
      hd.verdict ? el("span", { class: `gs-tag ${vTone(hd.verdict)}` }, /^building/i.test(hd.verdict) ? "Needs 3 sessions" : hd.verdict) : null,
      el("h2", {}, "Your lifts toward their goals"),
      goal.length ? el("div", { class: "gs-goals" }, ...goal.map(liftRow)) : el("p", { class: "ph-none" }, noKg ? "Add your weight to get lift goals" : "Log a few sessions and your lifts show here, each against its goal."),
      hd.sub ? el("p", { class: "gs-sub" }, hd.sub) : null,
      ms && ms.text ? el("p", { class: `gs-ms ${ms.reached ? "ok" : ""}` }, el("i", { "aria-hidden": "true" }, ms.reached ? "✓" : "◎"), ms.text) : null,
      b.phase_line ? el("p", { class: "gs-sub" }, b.phase_line) : null);
  }

  // ---------------------------------------------------------------- sessions per week: bars, gridline, goal line, labels
  function weekChart() {
    const wk = (stats().weeks || []).slice(-6), goal = Number(stats().goal) || 0;
    if (wk.length < 2) return el("p", { class: "ph-none" }, "Your weekly bars show after your second week.");
    const W = 333, H = 190, pl = 6, pr = 6, pt = 14, pb = 26, hi = Math.max(goal, ...wk.map((w) => w.n), 1) + 1, y = (v) => pt + (H - pt - pb) * (1 - v / hi);
    const svg = sv("svg", { viewBox: `0 0 ${W} ${H}`, class: "gs-wchart", role: "img", "aria-label": "Sessions per week" });
    const bw = (W - pl - pr) / wk.length, best = Math.max(...wk.map((w) => w.n));
    svg.append(sv("line", { x1: pl, x2: W - pr, y1: y(0), y2: y(0), class: "base" }));
    wk.forEach((w, i) => {
      const x = pl + i * bw + bw * 0.16, ww = bw * 0.68, h = Math.max(3, y(0) - y(w.n)), cur = i === wk.length - 1;
      svg.append(sv("rect", { x, y: y(0) - h, width: ww, height: h, rx: 6, class: `bar${w.n === best && w.n > 0 ? " best" : ""}${cur ? " cur" : ""}` }));
      if (w.n > 0) { const t = sv("text", { x: x + ww / 2, y: y(0) - h - 5, "text-anchor": "middle", class: "val" }); t.textContent = w.n; svg.append(t); }
      const t = sv("text", { x: x + ww / 2, y: H - 8, "text-anchor": "middle", class: "lab" });
      t.textContent = cur ? "This wk" : `W${isoWeek(w.week)}`;
      svg.append(t);
    });
    if (goal) {
      svg.append(sv("line", { x1: pl, x2: W - pr, y1: y(goal), y2: y(goal), class: "goal" }));
      const t = sv("text", { x: W - pr, y: y(goal) - 4, "text-anchor": "end", class: "gl" }); t.textContent = `Goal: ${goal} a week`; svg.append(t);
    }
    return svg;
  }
  function weeks() {
    const wk = stats().weeks || [], top = wk.reduce((a, w) => (w.n > (a ? a.n : -1) ? w : a), null);
    return [el("h3", { class: "gs-sec" }, "Sessions per week"),
      el("section", { class: "card gs-weeks" },
        top && top.n > 0 ? [el("small", {}, `Best week · ${dateOf(top.week)}`), el("b", {}, String(top.n), el("i", {}, top.n === 1 ? " session" : " sessions"))] : null,
        weekChart())];
  }

  // ---------------------------------------------------------------- every exercise
  function spark(vals, tone) {
    const W = 56, H = 22, lo = Math.min(...vals), hi = Math.max(...vals), sp = hi - lo || 1;
    const pts = vals.map((v, i) => `${(2 + (i / (vals.length - 1)) * (W - 4)).toFixed(1)},${(H - 3 - ((v - lo) / sp) * (H - 6)).toFixed(1)}`).join(" ");
    return sv("svg", { viewBox: `0 0 ${W} ${H}`, class: `gs-spark ${tone}`, "aria-hidden": "true" }, sv("polyline", { points: pts }));
  }
  const lastDate = (l) => ((l.recent || [])[0] || {}).date || ((l.history || []).slice(-1)[0] || [])[0] || "";
  function exRow(l) {
    const n = (l.recent || []).length, sessions = l.sessions != null && l.sessions > 0 ? l.sessions : n, best = setText(l.best);
    const hist = (l.history || []).map((p) => p[1]).filter(Number.isFinite), ready = l.trend_pct != null && hist.length >= 2, tone = vTone(l.verdict);
    const side = ready ? el("span", { class: `gs-trend ${tone}` }, spark(hist.slice(-8), tone), l.change_kg != null && Math.abs(l.change_kg) >= .5 ? el("b", {}, `${l.change_kg > 0 ? "+" : "−"}${kg(Math.abs(Math.round(l.change_kg * 10) / 10))} kg`) : null)
      : el("span", { class: "gs-trend soft" }, el("i", { class: "dots", "aria-hidden": "true" }, el("u"), el("u"), el("u")), l.bar_text && /after|Needs/.test(l.bar_text) ? el("small", {}, `${Math.max(1, 3 - Math.min(2, l.sessions || 0))} more ${3 - Math.min(2, l.sessions || 0) === 1 ? "session" : "sessions"}`) : null);
    return el("button", { class: "gs-ex", onclick: open(l.name) },
      el("span", { class: "grow" }, el("b", {}, short(l.name)),
        el("small", {}, [sessions ? `${sessions} ${sessions === 1 ? "session" : "sessions"}` : "No sessions yet", best ? `heaviest ${best}` : null].filter(Boolean).join(" · "))),
      side, chev());
  }
  function every() {
    const all = lifts().filter((l) => (l.history || []).length || l.best).slice().sort((a, b) => lastDate(b).localeCompare(lastDate(a)));
    if (!all.length) return [el("h3", { class: "gs-sec" }, "Every exercise"), el("section", { class: "card" }, el("p", { class: "ph-none" }, "Each exercise you log gets a row here, with its heaviest set."))];
    const shown = showAll ? all : all.slice(0, 6);
    return [el("div", { class: "gs-sec-row" }, el("h3", { class: "gs-sec" }, "Every exercise"),
        all.length > 6 ? el("button", { class: "gs-link", onclick: () => { showAll = !showAll; render(); } }, showAll ? "Show fewer" : `See all ${all.length}`) : null),
      el("p", { class: "gs-sub top" }, "Sorted by latest session. Tap one for its page."),
      el("section", { class: "card gs-list" }, ...shown.map(exRow))];
  }

  function view() {
    const st = stats(), wk = (st.weeks || []).slice(-1)[0], goal = st.goal;
    const over = goal && wk ? `${wk.n} of ${goal} sessions this week` : "Your lifts";
    return [TabKit.head("Strength", over), tiles(), hero(), ...weeks(), ...every()];
  }
  return { view };
})();
