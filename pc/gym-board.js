// Coach's corner as Coach C's planning board (coach's spec, gym-coach/coachs-corner-board-spec.md, the owner OK'd
// 2026-12-10: "like his own planning board that he puts together for me so we're on the same page").
// Top to bottom: 1 note from Coach C, 2 where we're heading (90 → 85 kg track + block week), 3 this week (day tiles) |
// 4 what I changed and why, 5 what I'm watching | 6 the lifts, 7 your part; then a closed "How I decide" drawer with
// everything detailed. Max 3 items per list, mint = good / on plan, amber = watching, no red. Reads coach.page only.
// gym.js keeps the data helpers and sheets and hands them over: its drawPlan calls CoachBoard.draw(h).
"use strict";

window.CoachBoard = (() => {
  let drawerOpen = false;
  const SVGNS = "http://www.w3.org/2000/svg";
  const fmt = (v) => `${Math.round(v * 10) / 10}`;
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const shortDate = (iso) => { const [, m, d] = iso.split("-").map(Number); return `${d} ${MONTHS[m - 1]}`; };
  const addDays = (iso, n) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  const mondayOf = (iso) => addDays(iso, -((new Date(`${iso}T12:00:00Z`).getUTCDay() + 6) % 7));
  const svgEl = (markup, cls, label) => {
    const s = document.createElementNS(SVGNS, "svg");
    s.setAttribute("class", cls); s.innerHTML = markup;
    if (label) { s.setAttribute("role", "img"); s.setAttribute("aria-label", label); } else s.setAttribute("aria-hidden", "true");
    return s;
  };
  const section = (cls, title, ...kids) => el("section", { class: `cb-card ${cls}` }, title ? el("h3", { class: "cb-title" }, title) : null, ...kids.flat().filter(Boolean));
  const calm = (text) => el("p", { class: "cb-calm" }, text);
  const cap1s = (t) => t.charAt(0).toUpperCase() + t.slice(1);
  const PACE_WORD = { hold: "Holding", on: "On pace", slow: "Slow", stalled: "Stalled", fast: "Too fast", checking: "Needs more weigh-ins", early: "Needs more weigh-ins",
    goal: "At target", none: "No weigh-ins yet" };
  // the board evolves with him (coach rev 4): coach.page "phase" {id, name}; "hold" = holding 85, no cut talk
  const holding = (co) => !!(co.phase && /hold/i.test(`${co.phase.id || ""} ${co.phase.name || ""}`));
  const dot = (tone) => el("span", { class: `cb-dot ${tone}`, "aria-hidden": "true" });

  // ---------------------------------------------------------------- 1. note from Coach C
  function note(co) {
    const m = co.message || {};
    const rc = co.block_recap || (co.block && co.block.recap);
    if (rc && ((rc.lines || []).length || rc.text)) return section("cb-note", null, el("span", { class: "cb-avatar", "aria-hidden": "true" }, "C"),
      el("div", { class: "cb-ntext" }, el("div", { class: "cb-nhead" }, el("h2", {}, rc.title || (co.block && co.block.number ? `Block ${co.block.number - 1} recap` : "Block recap")), el("small", {}, co.coach_name || "Coach C")),
        ...((rc.lines || []).length ? rc.lines.slice(0, 3) : [rc.text]).map((x) => el("p", { class: "cb-letter" }, x)), (rc.focus_text || rc.focus) ? el("p", { class: "cb-goal-line" }, rc.focus_text || rc.focus) : null));
    const body = m.body || (co.note || []).join(" ");
    return section("cb-note", null,
      el("span", { class: "cb-avatar", "aria-hidden": "true" }, "C"),
      el("div", { class: "cb-ntext" },
        el("div", { class: "cb-nhead" }, el("h2", {}, m.title || "This week"), el("small", {}, `${co.coach_name || "Coach C"} · week of ${shortDate(mondayOf(today()))}`)),
        body ? el("p", { class: "cb-letter" }, body) : calm("Log a session and I'll write you a plan."),
        el("p", { class: "cb-goal-line" }, `Goal: strong, athletic and muscular at ${fmt(Number(co.goal_kg) || 85)} kg.`)));
  }

  // ---------------------------------------------------------------- strength per kg of bodyweight (revision 3)
  const LIFT_ROWS = [
    { label: "Chest press", key: "chestpress", re: /chest press/i, color: "#338ced" },
    { label: "Leg press", key: "legpress", re: /^(?!.*single).*leg press/i, color: "#e76624" },
    { label: "Military press", key: "ohp", re: /military press|overhead press/i, color: "#00a888" },
    { label: "Pull-up", key: "pullup", re: /assisted pull-?up/i, assist: true, color: "#d28e05" },
  ];
  // bodyweight on a day: its 7-day average, else the nearest weigh-in before it, else the first one
  function bwOn(co, iso) {
    const ws = co.weights || [];
    if (!ws.length) return null;
    const a = avg7(ws, iso);
    if (a != null) return a;
    const before = ws.filter(([d]) => d <= iso).pop();
    return before ? before[1] : ws[0][1];
  }
  // each main lift: [date, kg] per session (heaviest kg; pull-up: least assistance) and [date, per kg]
  function liftSeries(co, h) {
    const p = L.program(S.gym);
    const names = [...new Set(Object.values(p.presets || {}).flat().concat(Object.values(S.gym.workouts || {}).flatMap((w) => (w.exercises || []).map((e) => e.name))))];
    return LIFT_ROWS.map((r) => {
      const name = names.find((n) => r.re.test(n));
      if (!name) return null;
      const srow = (co.strength || []).find((x) => x.key === r.key);
      let pts = srow && Array.isArray(srow.heavy) ? srow.heavy.map(([d, v]) => [d, v])     // never the one-arm twin (Coach C 14 Dec)
        : h.liftHistory(name).slice().reverse().map((s) => [s.day, r.assist ? Math.min(...s.sets.map((x) => Number(x.kg)))
          : Math.max(...s.sets.map((x) => Number(x.kg)))]);
      pts = pts.filter(([, v]) => Number.isFinite(v));
      const perKg = pts.map(([d, v]) => { const bw = bwOn(co, d); return bw ? [d, (r.assist ? bw - v : v) / bw] : null; }).filter(Boolean);
      return { ...r, name, pts, perKg, enough: pts.length >= 3, oneArm: srow && srow.one_arm_only ? srow.start_kg : null };
    }).filter(Boolean);
  }
  const blockStart = (co) => (co.block && co.block.start) || "2026-12-07";
  // % change per kg since the block started: base = last session on/before the start, else the first after it
  function sinceBlock(sr, co) {
    if (!sr.enough || sr.perKg.length < 2) return null;
    const st = blockStart(co), base = sr.perKg.filter(([d]) => d <= st).pop() || sr.perKg[0], now = sr.perKg[sr.perKg.length - 1];
    return base === now || !base[1] ? null : (now[1] - base[1]) / base[1] * 100;
  }


  // ---------------------------------------------------------------- "Your strength" (Coach C, 2026-12-10: no "per kg"/"× bodyweight")
  // co.strength_card from the coach when present; otherwise the same texts worked out here from the lift series
  const r05 = (v) => Math.round(v * 2) / 2;
  function strengthCard(co, h) {
    if (co.strength_card && co.strength_card.rows) return co.strength_card;
    const series = liftSeries(co, h), chs = series.map((x) => sinceBlock(x, co)).filter((v) => v != null);
    const avg = chs.length >= 2 ? chs.reduce((a, b) => a + b, 0) / chs.length : null;
    const st = blockStart(co), ws = (co.weights || []).map(([d, v]) => [d, Number(v)]);
    const bw0 = avg7(ws, st) ?? (ws.find(([d]) => d >= st) || [])[1], bw1 = ws.length ? avg7(ws, ws[ws.length - 1][0]) : null;
    const dw = bw0 != null && bw1 != null ? bw1 - bw0 : null;
    const wTxt = dw == null ? "" : Math.abs(dw) < 0.3 ? "weight level" : `weight ${dw < 0 ? "down" : "up"} ${fmt(Math.abs(dw))} kg`;
    const lTxt = avg == null ? "" : Math.abs(avg) < 1 ? "lifts level" : `lifts ${avg > 0 ? "up" : "down"} ${fmt(Math.abs(Math.round(avg)))}%`;
    const msl = co.milestones ? (Array.isArray(co.milestones) ? co.milestones : co.milestones.next || []) : [];
    const rows = series.map((x) => {
      if (!x.enough) return { key: x.key, label: x.label, text: `${x.label} · ${x.pts.length ? "needs 3 sessions" : "not logged yet"}`, building: true };
      const now = x.pts[x.pts.length - 1][1], base = (x.pts.filter(([d]) => d <= st).pop() || x.pts[0])[1], d = now - base;
      const ms = msl.find((m) => m.key === x.key);
      if (x.assist) {
        const help = Math.max(0, now);
        const text = help > 0 ? `${x.label} · ${fmt(r05(help))} kg help` : `${x.label} · bodyweight ✓`;
        const change = Math.abs(d) >= 0.5 ? `${d < 0 ? "↓" : "↑"} ${fmt(r05(Math.abs(d)))} kg` : null;
        const start = Math.max(help, base, 1);
        return { key: x.key, label: x.label, text, change, tone: d < 0 ? "up" : d > 0 ? "down" : "",
          bar: help > 0 ? { pct: 1 - help / start, label: `${fmt(r05(help))} kg to bodyweight` } : null };
      }
      const tgt = ms && ms.target ? Number(ms.target) : Math.ceil(now * 1.1 / 5) * 5;
      const change = Math.abs(d) >= 0.5 ? `${d > 0 ? "↑" : "↓"} ${fmt(r05(Math.abs(d)))} kg` : null;
      const lo = Math.min(base, now);
      return { key: x.key, label: x.label, text: `${x.label} · ${fmt(r05(now))} kg`, change, tone: d > 0 ? "up" : d < 0 ? "down" : "",
        bar: { pct: tgt > lo ? (now - lo) / (tgt - lo) : 1, label: `${fmt(r05(Math.max(0, tgt - now)))} kg to ${fmt(tgt)}` },
        reached: ms && ms.reached_recent ? (ms.what || ms.target != null ? `Milestone reached: ${ms.what || `${fmt(ms.target)} kg`} ✓` : "Milestone reached ✓") : null };
    });
    const verdict = avg == null ? "Strength trend not ready yet" : avg >= 1 ? "Stronger for your size" : avg > -1 ? "Holding steady" : "Slipping a little";
    return { title: "Your strength", verdict, tone: avg == null ? null : avg >= 1 ? "up" : avg > -1 ? "flat" : "warn",
      sub: avg == null ? "Needs 3 sessions per lift." : `${cap1s([lTxt, wTxt].filter(Boolean).join(" · "))} since ${shortDate(st)}`,
      rows, caption: "kg = the heaviest set of each session." };
  }

  // ---------------------------------------------------------------- "Your strength" per session (the owner + Coach C, 2026-12-10)
  // coach.page strength_card {headline {verdict, sub}, rows [{name, verdict, pct, points, main {lift, kg, change_kg}, lifts []}]}
  const vTone = (v) => /improv|stronger/i.test(v || "") ? "ok" : /slip/i.test(v || "") ? "warn" : "plain";
  const signed = (v, unit) => `${v > 0 ? "↑" : v < 0 ? "↓" : "→"} ${fmt(Math.abs(Math.round(v * 10) / 10))}${unit}`;
  function liftLine(m) {
    if (!m) return "";
    if (m.text) return m.text;
    const nm = String(m.lift || m.name || m.label || "").toLowerCase(), help = m.assisted ?? m.help ?? /assist|pull-up|pull up|dip/i.test(nm);
    const kg = m.kg == null ? "" : help && Number(m.kg) <= 0 ? "bodyweight" : `${fmt(r05(Number(m.kg)))} kg${help ? " help" : ""}`;
    const ch = m.change_kg != null && Math.abs(m.change_kg) >= 0.5 ? ` ${signed(Number(m.change_kg), " kg")}` : "";
    return `${nm.replace(/^assisted /, "")} ${kg}${ch}`.trim();
  }
  function sessionStrength(co, h) {
    const sc = co.strength_card && (co.strength_card.days || co.strength_card.rows) ? co.strength_card : null;
    const fb = sc ? null : strengthCard(co, h);
    const head = sc ? sc.headline || { verdict: sc.verdict, sub: sc.sub } : { verdict: fb.verdict, sub: fb.sub };
    const rows = sc ? sc.days || sc.rows : (S.gym.splits || []).map((sp) => ({ name: sp.name, verdict: "Building", pct: null }));
    const vShow = (v) => (/^building/i.test(v || "") ? "Needs 3 sessions" : v);   // the coach verdict "Building" is a key; show words
    const tone = vTone(head.verdict);
    const row = (r) => {
      const t = vTone(r.verdict), building = /build/i.test(r.verdict || "") || r.pct == null;
      const vals = (r.points || []).map((p) => Array.isArray(p) ? Number(p[1]) : Number(p)).filter(Number.isFinite);
      const lifts = (r.lifts || []).filter(Boolean);
      const sum = el("summary", {},
        el("span", { class: "cb-srn" }, r.name),
        el("span", { class: `cb-chip ${t === "ok" ? "up" : t === "warn" ? "warn" : "flat"}` }, vShow(r.verdict) || "Needs 3 sessions"),
        el("b", { class: `cb-srp ${t}` }, building ? "" : signed(Number(r.pct), "%")),
        vals.length >= 2 ? el("span", { class: `cb-srs ${t}` }, sparkline(vals)) : el("span", { class: "cb-srs" }),
        el("small", { class: "cb-srm" }, building ? (r.main ? liftLine(r.main) || "Needs 3 sessions" : "Needs 3 sessions") : liftLine(r.main)));
      return el("details", { class: `cb-srow ${t} ${building ? "bld" : ""}` }, sum,
        lifts.length ? el("div", { class: "cb-srl" }, ...lifts.map((l) => ((n) => (window.liftLink && (l.lift || l.name) ? liftLink(n, l.lift || l.name) : n))(el("div", { class: "cb-srli" },
          el("span", {}, liftLine({ ...l, change_kg: l.change_kg })),
          l.pct != null ? el("small", { class: l.pct >= 2 ? "up" : l.pct <= -2 ? "warn" : "" }, signed(Number(l.pct), "%")) : el("small", {}),
          l.reached ? el("em", { class: "cb-reached" }, l.reached) : l.bar ? el("div", { class: "cb-hbar" }, el("span", {}, el("i", { style: `width:${(Math.max(0, Math.min(1, l.bar.pct)) * 100).toFixed(0)}%` })), el("small", {}, l.bar.label)) : el("span", {})))))
          : el("p", { class: "cb-srl none" }, "Lifts show here once each has 3 sessions."));
    };
    return el("div", { class: `cb-kpi cb-hero cb-shero ${tone}` },
      el("div", { class: "cb-ktop" }, el("small", {}, "Your strength")),
      el("div", { class: "cb-shead" }, el("b", { class: `cb-verdict ${tone}` }, vShow(head.verdict) || "Strength trend not ready yet"), el("p", {}, head.sub || "")),
      el("div", { class: "cb-srows" }, ...rows.map(row)),
      el("div", { class: "cb-shfoot" }, el("p", { class: "cb-hcap" }, "Change = your last 2 sessions vs the first 2 of the block. kg = the heaviest set of each session. Tap a session for its lifts."),
        el("button", { class: "ghost cb-morebtn", onclick: () => moreStats(co, h) }, "Stats for every lift ›")));
  }
  // "More stats" (the owner + Coach C, 2026-12-10): every lift by session day with a bar toward its target; click opens the lift sheet.
  // coach.page "lifts" (same array and texts as the phone's coach_plan.json)
  function moreStats(co, h) {
    const ls = Array.isArray(co.lifts) ? co.lifts : [];
    if (!ls.length) return sheet("Stats for every lift", "", el("p", { class: "cb-sub" }, "No lift stats yet. They appear after your first logged sessions."));
    const groups = [...new Set(ls.map((l) => l.group || "Other"))];
    const bar = (l) => el("div", { class: `cb-msbar ${vTone(l.verdict)}` },
      l.pct != null ? el("span", {}, el("i", { style: `width:${(Math.max(0, Math.min(1, Number(l.pct))) * 100).toFixed(0)}%` })) : null,
      el("small", {}, l.bar_text || (l.sessions >= 3 ? "" : l.sessions ? `Trend shows after 3 sessions (${l.sessions} logged)` : "Needs 3 sessions")), l.bar_sub ? el("small", { class: "sub" }, l.bar_sub) : null);
    const close = sheet("Stats for every lift", "Each lift against its target. Click one for its history.",
      el("div", { class: "cb-ms" }, ...groups.map((g) => el("div", { class: "cb-msg" }, el("h4", {}, g),
        ...ls.filter((l) => (l.group || "Other") === g).sort((a, b) => (b.pct != null) - (a.pct != null)).map((l) =>
          el("button", { class: "cb-msrow", onclick: () => { close(); h.liftSheet(l.name); } },
            el("div", { class: "cb-mstop" }, el("b", {}, l.name), l.provisional ? el("span", { class: "cb-chip flat" }, "Few sessions so far") : null,
              el("span", { class: `cb-chip ${vTone(l.verdict) === "ok" ? "up" : vTone(l.verdict) === "warn" ? "warn" : "flat"}` }, l.verdict || "")),
            l.pct == null && (l.history || []).length >= 2 ? el("div", { class: "cb-msspark" }, sparkline(l.history.slice(-8).map((p) => Number(p[1]))), el("small", {}, l.bar_text || "")) : bar(l)))))),
      el("p", { class: "cb-hcap" }, "Heaviest set = the most weight you lifted in a session, with the reps you did at it."));
  }
  // ---------------------------------------------------------------- 2. KPI strip (revision 2): 4 big numbers, each a gauge + verdict
  // a ring of 24 segments, lit up to the fraction (inspo: segmented progress ring)
  function halfRing(frac, label) {
    const n = 24, f = Math.max(0, Math.min(1, frac || 0)), lit = Math.round(f * n), R = 30, r = 21, gap = 2.2;
    let out = "";
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * 2 * Math.PI - Math.PI / 2 + gap / 2 / R, a1 = ((i + 1) / n) * 2 * Math.PI - Math.PI / 2 - gap / 2 / R;
      const p = (rad, a) => `${(32 + rad * Math.cos(a)).toFixed(2)},${(32 + rad * Math.sin(a)).toFixed(2)}`;
      out += `<path d="M${p(R, a0)} A${R},${R} 0 0 1 ${p(R, a1)} L${p(r, a1)} A${r},${r} 0 0 0 ${p(r, a0)} Z" class="${i < lit ? "on" : "off"}"/>`;
    }
    const s2 = svgEl(out, "cb-seg", label);
    s2.setAttribute("viewBox", "0 0 64 64");
    return s2;
  }
  const avg7 = (weights, endIso) => {
    const xs = weights.filter(([d]) => d <= endIso && d > addDays(endIso, -7)).map(([, v]) => v);
    return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
  };
  function kpi(cls, tone, label, value, unit, gauge, sub, word) {
    return el("div", { class: `cb-kpi ${cls} ${tone}` },
      el("div", { class: "cb-ktop" }, el("small", {}, label), word ? el("span", { class: `cb-word ${tone}` }, word) : null),
      el("div", { class: "cb-kbody" }, el("div", { class: "cb-kval" }, el("b", {}, value), unit ? el("span", {}, unit) : null, sub ? el("p", {}, sub) : null), gauge));
  }
  function kpis(co, h) {
    const series = liftSeries(co, h), chs = series.map((x) => sinceBlock(x, co)).filter((v) => v != null);
    const avgCh = chs.length >= 2 ? chs.reduce((a, b) => a + b, 0) / chs.length : null;
    const sWord = avgCh == null ? null : avgCh > 1 ? "Rising" : avgCh < -1 ? "Slipping" : "Holding";
    const sTone0 = avgCh == null ? "plain" : avgCh > 1 ? "ok" : avgCh < -1 ? "warn" : "plain";
    const strength = sessionStrength(co, h);
    const mon = mondayOf(today()), goalN = S.gym.goal || 4;
    const n = (S.gym.done || []).filter((x) => x >= mon && x <= today()).length;
    const sessions = kpi("k-sess", "ok", "Sessions this week", `${n}`, `of ${goalN}`, halfRing(n / goalN, `${n} of ${goalN} sessions`),
      n >= goalN ? "goal reached" : `${goalN - n} to go by Sunday`, n >= goalN ? "Goal met" : null);
    const b = co.block, bests = co.stats ? co.stats.bests30 : null;
    const block = b ? kpi("k-block", "ok", `Training block: week ${b.week} of ${b.of}`, `${b.week}`, `of ${b.of}`, halfRing(b.week / b.of, `week ${b.week} of ${b.of}`),
      bests != null ? `${bests} personal best${bests === 1 ? "" : "s"} this month` : `review ${shortDate(b.review_on)}`, null)
      : kpi("k-block", "ok", "Personal bests", bests != null ? String(bests) : "–", "this month", el("span", { class: "cb-kicon", "aria-hidden": "true" }, icon("gym")), "beat last time's weight or reps", null);
    const p = co.pace || {}, ws = co.weights || [], goal = Number(co.goal_kg) || 85;
    const now = p.latest != null ? p.latest : ws.length ? ws[ws.length - 1][1] : null;
    const w = co.waist || {};
    // strength rising while the weight is flat reads "holding", never amber (coach, revision 3)
    const flatButStrong = ["stalled", "slow"].includes(p.verdict) && avgCh != null && avgCh > 1;
    const bWord = flatButStrong ? "Holding" : PACE_WORD[p.verdict] || "Needs more weigh-ins";
    const bTone = flatButStrong ? "plain" : ["on", "goal"].includes(p.verdict) ? "ok" : ["slow", "stalled", "fast"].includes(p.verdict) ? "warn" : "plain";
    const body = holding(co) ? el("div", { class: "cb-kpi k-body ok" },
      el("div", { class: "cb-ktop" }, el("small", {}, "Body weight"), el("span", { class: "cb-word ok" }, "Holding")),
      el("div", { class: "cb-kval" }, el("b", {}, now != null ? fmt(now) : "–"), el("span", {}, "kg"),
        el("p", {}, `holding ${fmt(goal)} ✓`), el("p", {}, w.trend != null ? `waist ${w.trend > 0 ? "+" : w.trend < 0 ? "−" : "±"}${fmt(Math.abs(w.trend))} cm over ${w.trend_weeks} week${w.trend_weeks === 1 ? "" : "s"}` : "")))
      : el("div", { class: `cb-kpi k-body ${bTone}` },
      el("div", { class: "cb-ktop" }, el("small", {}, "Body weight"), el("span", { class: `cb-word ${bTone}` }, bWord)),
      el("div", { class: "cb-kval" }, el("b", {}, now != null ? fmt(now) : "–"), el("span", {}, "kg"),
        el("p", {}, `target weight ${fmt(goal)} kg`),
        el("p", {}, w.trend != null ? `waist ${w.trend > 0 ? "+" : w.trend < 0 ? "−" : "±"}${fmt(Math.abs(w.trend))} cm over ${w.trend_weeks} week${w.trend_weeks === 1 ? "" : "s"}` : w.latest != null ? `waist ${fmt(w.latest)} cm` : "waist on Sunday")));
    return el("div", { class: "cb-kpis" }, strength, sessions, block, body);
  }

  // ---------------------------------------------------------------- strength chart: the four lifts per kg, indexed to 100
  function strengthChart(co, h) {
    const series = liftSeries(co, h).filter((x) => x.enough && x.perKg.length >= 2);
    const t = section("cb-strchart", "Your lifts for your size, start of block = 100");
    if (!series.length) { t.append(calm("Three sessions on a main lift and its line starts here. Chest press and military press are closest.")); return t; }
    const W = 900, H = 250, L0 = 38, R0 = 120, T0 = 14, B0 = 26;
    const from = addDays(today(), -84), x0 = Date.parse(from), x1 = Date.parse(today());
    const idx = series.map((x) => { const pts = x.perKg.filter(([d]) => d >= from); const base = (x.perKg.filter(([d]) => d <= blockStart(co)).pop() || pts[0])[1];
      return { ...x, line: pts.map(([d, v]) => [d, v / base * 100]), kgs: x.pts.filter(([d]) => d >= from) }; }).filter((x) => x.line.length);
    const all = idx.flatMap((x) => x.line.map(([, v]) => v)), lo = Math.floor(Math.min(95, ...all) / 5) * 5, hi = Math.ceil(Math.max(105, ...all) / 5) * 5;
    const X = (iso) => L0 + (Date.parse(iso) - x0) / (x1 - x0) * (W - L0 - R0), Y = (v) => T0 + (hi - v) / (hi - lo) * (H - T0 - B0);
    let g = "";
    for (let v = lo; v <= hi; v += 5) g += `<line x1="${L0}" x2="${W - R0}" y1="${Y(v)}" y2="${Y(v)}" stroke="rgba(255,255,255,${v === 100 ? ".22" : ".05"})"${v === 100 ? ' stroke-dasharray="4 4"' : ""}/><text x="${L0 - 8}" y="${Y(v) + 4}" text-anchor="end">${v}</text>`;
    for (let i = 0; i <= 12; i += 3) { const d = addDays(today(), -84 + i * 7); g += `<text x="${X(d)}" y="${H - 6}" text-anchor="middle">${shortDate(d)}</text>`; }
    if (blockStart(co) >= from) g += `<line x1="${X(blockStart(co))}" x2="${X(blockStart(co))}" y1="${T0}" y2="${H - B0}" stroke="rgba(255,255,255,.14)" stroke-dasharray="3 4"/><text x="${X(blockStart(co)) + 5}" y="${T0 + 10}" text-anchor="start">block start</text>`;
    const ends = [];
    for (const x of idx) {
      g += `<path d="${x.line.map(([d, v], i) => `${i ? "L" : "M"}${X(d).toFixed(1)},${Y(v).toFixed(1)}`).join(" ")}" fill="none" stroke="${x.color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;
      g += x.line.map(([d, v], i) => { const kg = x.kgs.find(([dd]) => dd === d); return `<circle cx="${X(d).toFixed(1)}" cy="${Y(v).toFixed(1)}" r="${i === x.line.length - 1 ? 4.5 : 3}" fill="${x.color}" stroke="var(--bg)" stroke-width="2"><title>${x.label} · ${shortDate(d)}: ${kg ? (x.assist ? `${fmt(kg[1])} kg assistance` : `${fmt(kg[1])} kg heaviest set`) : ""} · index ${fmt(v)}</title></circle>`; }).join("");
      const [ld, lv] = x.line[x.line.length - 1]; ends.push([Y(lv), x, lv, X(ld)]);
    }
    ends.sort((a, b) => a[0] - b[0]);
    for (let i = 1; i < ends.length; i++) if (ends[i][0] - ends[i - 1][0] < 14) ends[i][0] = ends[i - 1][0] + 14;   // keep end labels apart
    for (const [y, x, v, lx] of ends) g += `<text x="${lx + 10}" y="${y + 4}" class="cb-endl">${x.label} ${fmt(Math.round(v))}</text>`;
    const svgN = svgEl(g, "cb-wsvg", `Lifts for your size for ${idx.map((x) => x.label).join(", ")}, 100 = block start`);
    svgN.setAttribute("viewBox", `0 0 ${W} ${H}`);
    t.append(svgN, el("p", { class: "cb-sub" }, "100 = where each lift stood, for your bodyweight, when the block started. Above 100 = stronger for your size. Hover a point for the kg."));
    return t;
  }

  // ---------------------------------------------------------------- 3. chart row: weight trend 8 weeks + sessions per week
  function weightChart(co) {
    const ws = (co.weights || []).filter(([d]) => d > addDays(today(), -56));
    const goal = Number(co.goal_kg) || 85, p = co.pace || {};
    const t = section("cb-wchart", "Bodyweight, last 8 weeks");
    if (ws.length < 2) { t.append(calm("A few more weigh-ins and the line appears.")); return t; }
    const W = 560, H = 250, L0 = 34, R0 = 12, T0 = 12, B0 = 26;
    const x0 = Date.parse(addDays(today(), -56)), x1 = Date.parse(addDays(today(), 28));
    const vals = ws.map(([, v]) => v), lo = Math.floor(Math.min(goal, ...vals) - 0.5), hi = Math.ceil(Math.max(...vals) + 0.5);
    const X = (iso) => L0 + (Date.parse(iso) - x0) / (x1 - x0) * (W - L0 - R0), Y = (v) => T0 + (hi - v) / (hi - lo) * (H - T0 - B0);
    const line = ws.map(([d]) => [d, avg7(co.weights, d)]).filter(([, v]) => v != null);
    const now = p.latest != null ? p.latest : line[line.length - 1][1];
    // forecast cone: from today's average, at the coach's pace range (rate ± 0.1 kg a week; 0.25-0.5 when stalled), 4 weeks out
    const rate = p.rate && p.rate > 0.05 && p.verdict !== "stalled" ? p.rate : null;
    const fast = rate ? rate + 0.1 : 0.5, slow = rate ? Math.max(rate - 0.1, 0.05) : 0.25;
    const end = addDays(today(), 28);
    const cone = `${X(today())},${Y(now)} ${X(end)},${Y(Math.max(goal, now - fast * 4))} ${X(end)},${Y(Math.max(goal, now - slow * 4))}`;
    let grid = "";
    for (let v = lo; v <= hi; v++) grid += `<line x1="${L0}" x2="${W - R0}" y1="${Y(v)}" y2="${Y(v)}" stroke="rgba(255,255,255,.05)"/><text x="${L0 - 8}" y="${Y(v) + 4}" text-anchor="end">${v}</text>`;
    let ticks = "";
    for (let i = 0; i <= 12; i += 2) { const d = addDays(today(), -56 + i * 7); ticks += `<text x="${X(d)}" y="${H - 6}" text-anchor="middle">${shortDate(d)}</text>`; }
    const path = line.map(([d, v], i) => `${i ? "L" : "M"}${X(d).toFixed(1)},${Y(v).toFixed(1)}`).join(" ");
    const dots = ws.map(([d, v]) => `<circle cx="${X(d).toFixed(1)}" cy="${Y(v).toFixed(1)}" r="2.5" class="cb-wdot"><title>${shortDate(d)}: ${fmt(v)} kg</title></circle>`).join("");
    const hits = line.map(([d, v]) => `<circle cx="${X(d).toFixed(1)}" cy="${Y(v).toFixed(1)}" r="8" fill="transparent"><title>${shortDate(d)} · 7-day average ${fmt(v)} kg</title></circle>`).join("");
    const [ld, lv] = line[line.length - 1];
    t.append(svgEl(grid + ticks
      + `<line x1="${L0}" x2="${W - R0}" y1="${Y(goal)}" y2="${Y(goal)}" class="cb-goal"/><text x="${W - R0}" y="${Y(goal) - 6}" text-anchor="end" class="cb-goalt">Target ${fmt(goal)} kg</text>`
      + `<line x1="${X(today())}" x2="${X(today())}" y1="${T0}" y2="${H - B0}" stroke="rgba(255,255,255,.12)" stroke-dasharray="3 4"/>`
      + (holding(co) ? (() => { const bd = (co.phase && co.phase.band) || [goal - 1, goal + 1]; return `<rect x="${L0}" width="${W - R0 - L0}" y="${Y(bd[1])}" height="${Y(bd[0]) - Y(bd[1])}" class="cb-band"><title>Holding band ${fmt(bd[0])}-${fmt(bd[1])} kg</title></rect>`; })()
        : `<polygon points="${cone}" class="cb-cone"><title>Where 4 more weeks at ${fmt(slow)}-${fmt(fast)} kg a week would land</title></polygon>`)
      + dots + `<path d="${path}" class="cb-wline"/>` + `<circle cx="${X(ld)}" cy="${Y(lv)}" r="5" class="cb-wend"/>` + hits,
    "cb-wsvg", `Bodyweight over 8 weeks: 7-day average ${fmt(lv)} kg, target ${fmt(goal)} kg`));
    t.lastChild.setAttribute("viewBox", `0 0 ${W} ${H}`);
    t.append(el("div", { class: "cb-legend" }, el("span", { class: "l-line" }, "7-day average"), el("span", { class: "l-dot" }, "single days"), el("span", { class: "l-cone" }, holding(co) ? "holding band" : "next 4 weeks")));
    return t;
  }
  // every day of the last 12 weeks as a dot, lit when trained (inspo: dot-matrix calendar); weeks are columns
  function sessionsChart(co) {
    const s = co.stats, t = section("cb-schart", "Training days");
    const done = new Set(S.gym.done || []), mon = mondayOf(today()), goal = (s && s.goal) || S.gym.goal || 4;
    const weeks = Array.from({ length: 12 }, (_, i) => addDays(mon, (i - 11) * 7));
    const cols = weeks.map((w) => {
      const n = Array.from({ length: 7 }, (_, d) => addDays(w, d)).filter((d) => done.has(d)).length;
      return el("div", { class: `cb-mcol ${n >= goal ? "met" : ""}`, title: `Week of ${shortDate(w)}: ${n} of ${goal}` },
        ...Array.from({ length: 7 }, (_, d) => { const iso = addDays(w, d);
          return el("i", { class: done.has(iso) ? "on" : iso === today() ? "today" : iso > today() ? "later" : "" }); }),
        el("small", {}, String(n)));
    });
    const months = weeks.map((w, i) => (i === 0 || w.slice(5, 7) !== weeks[i - 1].slice(5, 7) ? MONTHS[Number(w.slice(5, 7)) - 1] : ""));
    t.append(el("div", { class: "cb-matrix" },
      el("div", { class: "cb-mdays" }, ...["M", "", "W", "", "F", "", "S"].map((x) => el("span", {}, x)), el("span", {}, "")),
      el("div", { class: "cb-mgrid" }, el("div", { class: "cb-mmon" }, ...months.map((m) => el("span", {}, m))), el("div", { class: "cb-mcols" }, ...cols))),
      s ? el("p", { class: "cb-sub" }, el("b", {}, `Weeks with ${goal} sessions: ${s.on_goal} of ${s.weeks.length - 1}`)) : null);
    return t;
  }

  // ---------------------------------------------------------------- 3. this week: four day tiles
  function thisWeek(co, h) {
    const p = L.program(S.gym), mon = mondayOf(today());
    const done = {};
    // a split counts when a session this week trained all its groups (a catch-up "Chest + Back" day ticks both; 11 Dec)
    for (const [iso, groups] of Object.entries(S.gym.sessions || {})) if (iso >= mon && iso <= today() && (S.gym.done || []).includes(iso))
      for (const sp of S.gym.splits) if (sp.groups.every((g) => groups.includes(g)) && !(done[sp.name] > iso)) done[sp.name] = iso;
    const easy = co.easy && co.easy.active;
    const extra = co.volume && co.volume.flag;
    const tiles = S.gym.splits.map((sp, i) => {
      const main = ((p.presets || {})[sp.name] || [])[0] || L.sessionNames(S.gym, sp, today())[0];
      const t = main && co.targets ? co.targets[main.toLowerCase()] : null;
      const rng = t && t.range ? `${t.range[0]}-${t.range[1]}` : null;
      const aim = !t ? "" : t.target != null ? `aim for ${rng || t.rep_goal} reps at ${fmt(t.target)} kg`
        : t.kind === "bodyweight" ? `bodyweight, ${rng || t.rep_goal} reps` : t.assisted || t.scale === "assist" ? `find the help (kg) that lets you do ${rng || t.rep_goal} reps` : `find a weight you can lift ${t.rep_goal || rng} times`;
      const isNext = co.next && co.next.name === sp.name, doneOn = done[sp.name];
      const state = doneOn ? "done" : isNext ? "next" : "planned";
      const flags = [isNext && easy ? "Easy week" : null, isNext && extra && co.next.items && co.next.items.some((x) => x.sets === 4) ? "One extra set" : null].filter(Boolean);
      return el("button", { class: `cb-day ${state}`, onclick: () => h.daySheet(sp, i, co) },
        el("div", { class: "cb-dtop" }, el("span", { class: `cb-dnum ${state}`, "aria-label": `Day ${i + 1}` }, String(i + 1)),
          state === "done" ? el("span", { class: "cb-state ok" }, icon("check"), shortDate(doneOn))
            : state === "next" ? el("span", { class: "cb-state next" }, co.next.when_label || "Up next") : null),
        el("b", { class: "cb-dname" }, sp.name),
        main ? el("p", { class: "cb-dlift" }, el("span", {}, main.replace(/\s*\(.*\)$/, "")), aim ? el("small", {}, aim) : null) : null,
        flags.length ? el("div", { class: "cb-flags" }, ...flags.map((f) => el("span", { class: "cb-flag", title: f === "One extra set" ? "A muscle fell behind last week, so one exercise gets a 4th set" : "" }, f))) : null);
    });
    return section("cb-week", "This week", el("div", { class: "cb-days" }, ...tiles));
  }

  // ---------------------------------------------------------------- 4. what I changed, and why (newest 3)
  function changed(co, h) {
    const list = ((co.changes && co.changes.changes) || []).slice(0, 3);
    const t = section("cb-changed", "What I changed, and why");
    if (!list.length) t.append(calm("No changes. The plan is working, keep going."));
    for (const c of list) {
      const tone = ["up", "reps"].includes(c.kind) ? "ok" : ["back", "deload", "watch"].includes(c.kind) ? "warn" : "plain";
      t.append(el("div", { class: "cb-chg" }, dot(tone),
        el("div", {}, el("b", {}, c.what), c.why ? el("p", {}, c.why) : null)));
    }
    t.append(el("button", { class: "cb-link", onclick: () => { drawerOpen = true; render(); setTimeout(() => document.querySelector(".cb-drawer")?.scrollIntoView({ behavior: "smooth", block: "start" }), 60); } },
      "All coach decisions", icon("chev")));
    return t;
  }

  // ---------------------------------------------------------------- 5. what I'm watching (2 warnings + 1 win, food tip)
  function watching(co) {
    const all = (co.analysis || co.patterns || []).filter((p) => p.kind !== "ok" && p.kind !== "tip");
    const warn = all.filter((p) => p.kind !== "up").slice(0, 2), win = all.filter((p) => p.kind === "up").slice(0, 1);
    const tip = holding(co) ? null : typeof co.food_tip === "string" ? co.food_tip : co.food_tip && co.food_tip.text;
    const rows = [...warn.map((p) => [p, "warn"]), ...win.map((p) => [p, "ok"])];
    const t = section("cb-watch", "What I'm watching");
    if (!rows.length && !tip) t.append(calm("Nothing worrying."));
    for (const [p, tone] of rows) t.append(el("div", { class: "cb-wrow" }, dot(tone), el("div", {}, el("b", {}, p.what), p.why ? el("p", {}, p.why) : null)));
    if (tip) t.append(el("div", { class: "cb-tip" }, el("small", {}, "Food tip"), el("p", {}, tip)));
    return t;
  }

  // ---------------------------------------------------------------- 6. the lifts: 4 rows, sparkline + arrow + milestone
  function sparkline(vals, lowerIsBetter) {
    const W = 120, H = 34, lo = Math.min(...vals), hi = Math.max(...vals), span = Math.max(hi - lo, 1);
    const xy = vals.map((v, i) => [4 + i * (W - 8) / Math.max(vals.length - 1, 1), 4 + (hi - v) / span * (H - 8)]);
    const pts = xy.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
    const [lx, ly] = xy[xy.length - 1];
    return svgEl(`<polyline points="${pts}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`
      + `<circle cx="${lx.toFixed(1)}" cy="${ly.toFixed(1)}" r="3.5" fill="currentColor"/>`
      + vals.map((v, i) => `<circle cx="${xy[i][0].toFixed(1)}" cy="${xy[i][1].toFixed(1)}" r="7" fill="transparent"><title>${fmt(v)} kg${lowerIsBetter ? " assistance" : ""}</title></circle>`).join(""),
    "cb-spark", null);
  }
  function lifts(co, h) {
    const cards = liftSeries(co, h).map((r) => {
      const pts = r.pts, vals = pts.map(([, v]) => v), now = vals.length ? vals[vals.length - 1] : null;
      const ref = pts.filter(([d]) => d <= addDays(today(), -28)).pop() || (pts.length >= 3 ? pts[0] : null);
      const ch = ref && now != null && ref[1] ? (now - ref[1]) / Math.abs(ref[1]) * 100 : null;
      const good = ch == null ? null : r.assist ? ch < -0.5 : ch > 0.5, bad = ch == null ? null : r.assist ? ch > 0.5 : ch < -0.5;
      const tone = good ? "up" : bad ? "down" : "flat";
      const pk = r.perKg.length ? r.perKg[r.perKg.length - 1][1] : null;
      const fc = (co.forecast || []).find((f) => f.topic === "lift" && f.when && (f.lift || "").toLowerCase() === r.label.toLowerCase());
      const msl = co.milestones ? (Array.isArray(co.milestones) ? co.milestones : Array.isArray(co.milestones.next) ? co.milestones.next : null) : null;
      const ms = msl ? msl.find((m) => m.key === r.key || (m.lift || m.label || "").toLowerCase() === r.label.toLowerCase()) : co.milestones && co.milestones[r.key];
      const bw = bwOn(co, today());
      const step = !r.enough ? null : r.assist ? (now > 0 ? "Next milestone: bodyweight pull-up (0 kg help)" : `Next milestone: +${Math.floor(-now / 5) * 5 + 5} kg added`)
        : (() => { const nx = Math.ceil(now * 1.1 / 5) * 5; return `Next milestone: ${nx} kg (${fmt(Math.max(0, r05(nx - now)))} kg to go)`; })();
      const reached = ms && (ms.reached || ms.reached_recent);
      const mile = ms ? (ms.what ? `Next milestone: ${ms.what}` : ms.text || ms.next || "") : step ? `${step}${fc ? `, ${fc.when}` : ""}` : r.assist ? "Next milestone: a bodyweight pull-up" : "";
      return el("button", { class: `cb-lcard ${r.enough ? tone : ""}`, onclick: () => h.liftSheet(r.name) },
        el("div", { class: "cb-ltop" }, el("span", { class: "cb-ldot", style: `background:${r.color}` }), el("b", {}, r.label),
          r.enough && ch != null ? el("span", { class: `cb-chip ${tone}` }, `${good ? "↑" : bad ? "↓" : "→"} ${fmt(Math.abs(ch))}%`) : null),
        r.enough ? el("div", { class: "cb-lval" }, el("b", {}, r.assist ? (now <= 0 ? "Bodyweight" : fmt(now)) : fmt(Math.round(now * 2) / 2)),
          el("span", {}, r.assist ? (now <= 0 ? "no help needed" : "kg help") : "kg heaviest set, latest session"), null)
          : el("div", { class: "cb-lval none" }, el("span", {}, vals.length ? `Trend shows after 3 sessions (${vals.length} logged)` : r.oneArm != null ? `Not done with both arms yet · start at ${fmt(r.oneArm)} kg` : "Not logged yet")),
        r.enough ? el("span", { class: "cb-sp" }, sparkline(vals, r.assist)) : null,
        el("small", { class: "cb-mile" }, reached ? el("span", { class: "cb-chip up", title: reached.what || "" }, (reached.what || reached.target != null ? `Milestone reached: ${reached.what || `${fmt(reached.target)} kg`}` : "Milestone reached")) : null, reached ? " " : null, mile));
    });
    return section("cb-lifts", "The lifts", cards.length ? el("div", { class: "cb-lcards" }, ...cards) : calm("Log the main lifts and their lines show up here."));
  }

  // ---------------------------------------------------------------- athletic: signs of moving well, from what's logged (rev 3b)
  // nothing here claims to measure agility itself (the owner declined drills and tests)
  function sessionsOf(re) {
    const out = [];
    for (const [day, w] of Object.entries(S.gym.workouts || {})) for (const e of w.exercises || []) {
      if (!re.test(String(e.name))) continue;
      const sets = (e.sets || []).length ? e.sets : e.kg != null ? [{ kg: e.kg, reps: e.reps }] : [];
      const kgs = sets.map((x) => Number(x.kg)).filter((v) => Number.isFinite(v));
      if (kgs.length) out.push([day, kgs, e.name, sets]);
    }
    return out.sort((a, b) => a[0].localeCompare(b[0]));
  }
  function athletic(co) {
    const help = [["Pull-up", /assisted pull-?up/i], ["Dip", /assisted dip|supported dip/i]].map(([label, re]) => {
      const ss = sessionsOf(re).map(([d, kgs]) => [d, Math.min(...kgs)]);
      if (!ss.length) return el("div", { class: "cb-arow" }, el("span", {}, label), el("small", { class: "soft" }, "Not logged yet"));
      const first = Math.max(...ss.map(([, v]) => v), 1), now = ss[ss.length - 1][1];
      return el("div", { class: "cb-arow", title: `${ss.length} sessions; started at ${fmt(first)} kg help` }, el("span", {}, label),
        el("div", { class: "cb-abar" }, el("i", { style: `width:${Math.max(0, now / first * 100).toFixed(1)}%` })),
        el("b", { class: now <= 0 ? "ok" : "" }, now <= 0 ? "Bodyweight ✓" : `${fmt(now)} kg help left`));
    });
    // Single-Leg Leg Press (spec §23): the heaviest set on the machine (one leg at a time), in kg
    const legSess = sessionsOf(/single-leg leg press/i);
    const legs = legSess.map(([d, kgs]) => [d, Math.max(...kgs)]);
    const legSets = legSess.flatMap(([, , , sets]) => sets).filter((x) => Number(x.kg) > 0);
    const legTop = legSets.reduce((a, b) => (!a || Number(b.kg) > Number(a.kg) || (Number(b.kg) === Number(a.kg) && (b.reps || 0) > (a.reps || 0)) ? b : a), null);
    const recent = legs.filter(([d]) => d > addDays(today(), -28)).map(([, v]) => v);
    const lNow = legs.length ? (recent.length ? Math.max(...recent) : legs[legs.length - 1][1]) : null;   // best recent load
    const lRef = legs.filter(([d]) => d <= addDays(today(), -28)).pop();
    const lDir = legs.length < 3 || !lRef ? null : lNow > lRef[1] * 1.01 ? "up" : lNow < lRef[1] * 0.99 ? "down" : "flat";
    const since = addDays(today(), -27), w4 = Object.entries(S.gym.workouts || {}).filter(([d]) => d >= since && d <= today() && (S.gym.done || []).includes(d));
    const fins = w4.filter(([, w]) => (w.cardio || []).some((c) => c && c.when === "end")).length;
    const st = co.habit_data && co.habit_data.steps, tgt = st ? st.target || st.goal : null;
    return section("cb-athletic", "Athletic", el("p", { class: "cb-lead" }, "Signs of moving well, from what you already log."),
      el("div", { class: "cb-atiles" },
        el("div", { class: "cb-atile" }, el("small", {}, "Pull-ups and dips"), ...help),
        el("div", { class: `cb-atile ${lDir || ""}` }, el("small", {}, "Single-leg strength"),
          legTop ? el("div", { class: "cb-lval" }, el("b", {}, `${fmt(Number(legTop.kg))} kg${legTop.reps ? ` × ${legTop.reps}` : ""}`),
            lDir ? el("span", { class: `cb-chip ${lDir}` }, lDir === "up" ? "Up over 4 weeks" : lDir === "down" ? "Down over 4 weeks" : "Level over 4 weeks") : null)
            : el("div", { class: "cb-lval none" }, el("span", {}, "Not logged yet")),
          el("p", {}, "Heaviest single-leg leg press set")),
        el("div", { class: "cb-atile cb-engine" }, el("small", {}, "Conditioning"),
          el("div", { class: "cb-eng" },
            el("div", {}, el("b", {}, w4.length ? `${fins} of ${w4.length}` : "–"), el("p", {}, "cardio finishers done, last 4 weeks")),
            st ? el("div", { class: `cb-eng2 ${st.avg >= tgt ? "ok" : "warn"}` }, halfRing(st.avg / tgt, "steps against this week's target"),
              el("div", {}, el("b", {}, st.avg.toLocaleString("en")), el("p", {}, `steps a day · target ${tgt.toLocaleString("en")}`))) : null))));
  }

  // ---------------------------------------------------------------- 6. sets per muscle, this week (or last) vs plan
  // Coach C 13 Dec: this week Monday to today; last week before the week's first session. Before Sunday the word is
  // "So far" (neutral), from Sunday On plan / Under plan. Plans show as whole sets; the maths stays unrounded.
  const weekRange = (a, b) => { const [, ma, da] = a.split("-").map(Number), [, mb, db] = b.split("-").map(Number);
    return ma === mb ? `${da}-${db} ${MONTHS[mb - 1]}` : `${da} ${MONTHS[ma - 1]}-${db} ${MONTHS[mb - 1]}`; };
  function volShow(vol) {
    return vol.show || { week: vol.week, end: vol.week ? addDays(vol.week, 6) : null, which: "last", partial: false, sets: vol.last || {} };
  }
  function muscleCards(co) {
    const vol = co.volume;
    if (!vol || !vol.plan) return calm("Shows after your first full week on the program.");
    const sh = volShow(vol), sets = sh.sets || {};
    const ms = ["chest", "back", "shoulders", "biceps", "triceps", "quads", "hamstrings", "glutes", "calves"].filter((m) => vol.plan[m] > 0);
    const top = Math.max(18, ...ms.map((m) => Math.ceil(Math.max(vol.plan[m], sets[m] || 0))));
    return el("div", { class: "cb-mcards" }, ...ms.map((m) => {
      const last = sets[m] || 0, plan = vol.plan[m], planR = Math.round(plan);
      const tone = last >= plan ? "ok" : sh.partial ? "" : last < 0.7 * plan ? "warn" : "";
      const word = last >= plan ? "↑ On plan" : sh.partial ? "So far" : tone === "warn" ? "Under plan" : "Nearly there";
      return el("div", { class: `cb-mcard ${tone}`, title: `${fmt(last)} of ${planR} planned sets ${sh.which === "this" ? "this week so far" : "that week"} (Monday to Sunday)` },
        el("b", {}, m[0].toUpperCase() + m.slice(1)),
        el("small", {}, word, el("em", {}, ` ${fmt(last)} / ${planR}`)),
        el("div", { class: "cb-mdots" }, ...Array.from({ length: top }, (_, i) => el("i", { class: `${i < Math.round(last) ? "on" : ""} ${i === planR - 1 ? "plan" : ""}` }))));
    }));
  }
  function muscleTitle(co) {
    const vol = co.volume;
    if (!vol || !vol.plan) return "Sets per muscle";
    const sh = volShow(vol);
    return sh.week && sh.end ? `Sets per muscle, ${sh.which === "this" ? "this" : "last"} week (${weekRange(sh.week, sh.end)})` : "Sets per muscle";
  }
  // the build: tape measures only, no scale body fat (coach rev 4)
  function build(co) {
    const w = co.waist || {};
    const waistTile = el("div", { class: `cb-atile ${w.shrinking ? "up" : ""}` }, el("small", {}, "Waist"),
      el("div", { class: "cb-lval" }, el("b", {}, w.latest != null ? fmt(w.latest) : "–"), el("span", {}, "cm"),
        w.trend != null ? el("span", { class: `cb-chip ${w.trend < 0 ? "up" : "flat"}` }, `${w.trend > 0 ? "+" : w.trend < 0 ? "−" : "±"}${fmt(Math.abs(w.trend))} cm over ${w.trend_weeks} week${w.trend_weeks === 1 ? "" : "s"}`) : null),
      el("p", {}, w.due ? "Measure today" : w.trend != null ? "4-week change" : w.latest != null ? `measured ${shortDate(w.date)}; a trend after 3 Sundays` : "Measure on Sunday mornings"));
    const arm = (co.build || {}).arm || {};
    const armTile = el("div", { class: "cb-atile" }, el("small", {}, "Arm"),
      arm.value != null ? el("div", { class: "cb-lval" }, el("b", {}, fmt(arm.value)), el("span", {}, "cm"),
        (arm.change_3m ?? arm.change) != null ? el("span", { class: `cb-chip ${(arm.change_3m ?? arm.change) > 0 ? "up" : "flat"}` }, (() => { const c = arm.change_3m ?? arm.change; return `${c > 0 ? "+" : c < 0 ? "−" : "±"}${fmt(Math.abs(c))} cm over 3 months`; })()) : null)
        : el("div", { class: "cb-lval none" }, el("span", {}, "Not measured yet")),
      el("p", {}, arm.value != null ? `measured ${shortDate(arm.date)}; monthly` : "First measure on the first Sunday of the month."));
    return section("cb-build", "Build", el("p", { class: "cb-lead" }, "Muscular and athletic: proportions from the tape, and every muscle fed."),
      el("div", { class: "cb-brow" }, waistTile, armTile,
        el("div", { class: "cb-atile cb-bal" }, el("small", {}, muscleTitle(co)), el("p", { class: "cb-mlegend" }, "Dots: sets done · ring: weekly plan"), muscleCards(co))));
  }

  // ---------------------------------------------------------------- 7. your part: steps ring, weigh-ins, waist
  function yourPart(co) {
    const mon = mondayOf(today());
    const wi = (co.weights || []).filter(([d]) => d >= mon && d <= today()).length;
    const daysSoFar = Math.round((Date.parse(today()) - Date.parse(mon)) / 864e5) + 1;
    const w = co.waist || {};
    const weigh = el("div", { class: `cb-part ${wi >= Math.min(5, daysSoFar) ? "ok" : ""}` }, el("div", { class: "cb-week7", "aria-hidden": "true" },
      ...Array.from({ length: 7 }, (_, i) => { const d = addDays(mon, i); return el("span", { class: (co.weights || []).some(([x]) => x === d) ? "on" : d > today() ? "later" : "", title: shortDate(d) }); })),
      el("div", {}, el("small", {}, "Weigh-ins"), el("b", {}, `${wi} so far this week`), el("p", {}, "any time of day; the app adjusts for it")));
    const wtxt = w.due ? "Measure today" : w.latest != null ? `${fmt(w.latest)} cm` : "Sunday";
    const wsub = w.trend != null ? `${w.trend > 0 ? "+" : w.trend < 0 ? "−" : "±"}${fmt(Math.abs(w.trend))} cm over ${w.trend_weeks} week${w.trend_weeks === 1 ? "" : "s"}`
      : w.latest != null ? `measured ${shortDate(w.date)} · trend after 3 readings` : "measure on Sunday mornings";
    const waist = el("div", { class: `cb-part ${w.shrinking ? "ok" : ""}` }, el("span", { class: "cb-pico", "aria-hidden": "true" }, icon("scale")),
      el("div", {}, el("small", {}, "Waist"), el("b", {}, wtxt), el("p", {}, wsub)));
    return section("cb-yours", "Your part", el("div", { class: "cb-parts" }, weigh));
  }

  // ---------------------------------------------------------------- drawer: how I decide
  function drawer(co, h) {
    const decs = h.decisionsOf(co);
    const live = decs.filter((d) => d.scope !== "standing"), standing = decs.filter((d) => d.scope === "standing");
    const pats = (co.analysis || co.patterns || []).filter((p) => p.kind !== "ok");
    const sources = [...new Set(decs.map((d) => d.source).filter(Boolean))];
    const group = (title, ...kids) => el("div", { class: "cb-dgroup" }, el("h4", {}, title), ...kids.flat().filter(Boolean));
    const body = el("div", { class: "cb-dbody" },
      group("Every decision", live.length ? live.map((d) => h.decisionRow(h.liftOnly(d))) : calm("No decisions yet.")),
      standing.length ? group("Standing rules", standing.map((d) => h.decisionRow(h.liftOnly(d)))) : null,
      pats.length ? group("Everything I noticed", pats.map(h.patternRow)) : null,
      h.forecastTile(co),
      sources.length ? group("Evidence", el("ul", { class: "cb-src" }, ...sources.map((s) => el("li", {}, /^https?:/.test(s) ? el("a", { href: s, target: "_blank", rel: "noopener" }, s.replace(/^https?:\/\/(www\.)?/, "")) : s)))) : null);
    const d = el("details", { class: "cb-card cb-drawer" }, el("summary", {}, el("span", {}, "How Coach C decides"), el("small", {}, "Decisions, rules and the research behind them"), icon("chev")), body);
    d.open = drawerOpen;
    d.addEventListener("toggle", () => { drawerOpen = d.open; });
    return d;
  }

  function draw(h) {
    const co = h.co;
    const head = FX.head("Coach's corner", null, null, FX.btn("Gym routine settings", h.routineSheet));
    head.classList.add("fx-slimhead");   // no big page title on Gym pages (the owner, 2026-12-11); the button stays
    if (!co) return [head, el("div", { class: "cb" }, calm("Loading the board…"))];
    return [head, el("div", { class: "cb" },
      note(co), kpis(co, h),
      el("div", { class: "cb-charts" }, strengthChart(co, h), weightChart(co)),
      lifts(co, h),
      athletic(co),
      build(co),
      el("div", { class: "cb-cols3 wk" }, thisWeek(co, h), sessionsChart(co), changed(co, h)),
      el("div", { class: "cb-cols" }, watching(co), yourPart(co)),
      drawer(co, h))];
  }
  return { draw };
})();
