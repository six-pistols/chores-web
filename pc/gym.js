// The Gym page of the PC app: "What should I train next, and am I progressing?" Replaces the phone's Gym tab on
// the PC only (a hidden page with the tab's own id), so the phone is unchanged. Laid out for a wide window:
//   the Coach, spanning the top (pc_pages/coach.py, coach.page):
//     this week's note | next session with a target per exercise | body weight pace | strength for your size
//   this week | next session (the phone's own card) | the two-week plan
//   recent sessions | visits per week | which days work            (pc_pages/insights.py, insights.gym)
// On a big PC window it fills the window (web/pc/layout.css, class "full"); the lower panels scroll inside.
// Your routine (goal weight, visits, days, time, length, weigh-in) opens from the header and the Coach.
"use strict";

(() => {
  // data from Python, fetched again whenever the gym file changes (S.gym is replaced on every change) or after a
  // Coach action (coach.json is the Coach's own file)
  const cache = {};
  function fetched(name) {
    const c = cache[name] || (cache[name] = { data: null, for: null, loading: false, gen: 0 });
    if (c.for !== S.gym && !c.loading) {
      const want = S.gym;
      c.loading = true;
      PC.view(name).then((d) => { c.data = d; }, (e) => console.error(e))
        .finally(() => { c.for = want; c.loading = false; if (String(S.tab).startsWith("gym")) render(); });
    }
    return c.data;
  }
  const stale = () => { for (const c of Object.values(cache)) c.for = null; };
  async function coachAct(name, args) {
    const out = await PC.act(name, args);
    stale();
    render();
    return out;
  }

  const SVGNS = "http://www.w3.org/2000/svg";
  const svg = (tag, attrs = {}) => {
    const e = document.createElementNS(SVGNS, tag);
    for (const [k, v] of Object.entries(attrs)) if (v != null) e.setAttribute(k, v);
    return e;
  };
  // small icons of the Coach's own (app.js's ICONS has the rest)
  const MINI = {
    up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
    down: '<path d="M12 5v14M6 13l6 6 6-6"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    run: '<circle cx="14" cy="4.5" r="2"/><path d="M9 21l3-6 3 2v4M6 12l3-4h5l2 3 3 1"/>',
    hold: '<path d="M5 12h14"/>',
    target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.5"/>',
    body: '<circle cx="12" cy="5.5" r="2.5"/><path d="M6 10.5h12M12 10.5v5M9 21l3-5.5 3 5.5"/>',
    pen: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
    spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M6 18l2.5-2.5M15.5 8.5L18 6"/>',
  };
  const ic = (name) => {
    if (ICONS[name]) return icon(name);
    const s = svg("svg", { viewBox: "0 0 24 24", class: "i", "aria-hidden": "true" });
    s.innerHTML = MINI[name];
    return s;
  };
  // a status chip: word + icon, one tone
  const TONE_ICON = { ok: "check", warn: "alert", late: "alert" };
  const chip = (word, tone) => el("span", { class: `gx-st ${tone || "plain"}` }, ic(TONE_ICON[tone] || "clock"), word);
  const fmt = (v) => `${Math.round(v * 10) / 10}`;
  const shortDate = (iso) => { const [, m, d] = iso.split("-").map(Number); return `${d} ${MONTHS[m - 1]}`; };
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const dayNum = (iso) => Date.UTC(...iso.split("-").map((x, i) => Number(x) - (i === 1 ? 1 : 0))) / 864e5;

  const tog = (text, on, onclick, extra = "") =>
    el("button", { class: `tog ${on ? "on" : ""} ${extra}`, "aria-pressed": String(!!on), onclick }, text);
  const setRow = (label, ...kids) => el("div", { class: "set-row" }, el("span", { class: "set-label" }, label), el("div", { class: "set-opts" }, ...kids));

  // the routine settings in a dialog; every tap saves and the dialog redraws with the new state
  function routineSheet() {
    const body = el("div", { class: "gy-routine" });
    const paint = (d) => {
      if (!d) { body.replaceChildren(el("p", { class: "hint" }, "Loading…")); return; }
      const own = el("input", { type: "text", placeholder: "18:30", "aria-label": "Your own gym time", class: "set-time",
        value: d.times.includes(d.time) ? "" : d.time });
      const set = async (name, args) => { await PC.act(name, args); paint(await PC.view("settings.gym").catch(() => d)); };
      own.addEventListener("keydown", (e) => { if (e.key === "Enter") set("settings.gym_time", { time: own.value }); });
      const co = cache["coach.page"] && cache["coach.page"].data;
      const goal = el("input", { type: "text", inputmode: "decimal", "aria-label": "Goal weight in kg", class: "set-time",
        placeholder: "85", value: co ? fmt(co.goal_kg) : "" });
      const setGoal = async () => { await coachAct("coach.goal", { kg: goal.value }); };
      goal.addEventListener("keydown", (e) => { if (e.key === "Enter") setGoal(); });
      body.replaceChildren(
        el("p", { class: "hint" }, d.free),
        setRow("Goal weight", el("span", { class: "set-own" }, goal, el("span", { class: "gx-unit" }, "kg"),
          el("button", { class: "ghost sm", onclick: setGoal }, "Set"))),
        setRow("Visits per week", ...[1, 2, 3, 4, 5, 6, 7].map((n) => tog(String(n), n === d.goal, () => set("settings.gym_goal", { n }), "num"))),
        setRow("Preferred days", ...d.days.map((name, wd) => tog(name, d.prefer.includes(wd), () => set("settings.gym_prefer", { day: wd })))),
        setRow("Usual time", ...d.times.map((t) => tog(t, t === d.time, () => set("settings.gym_time", { time: t }))),
          el("span", { class: "set-own" }, own, el("button", { class: "ghost sm", onclick: () => set("settings.gym_time", { time: own.value }) }, "Set"))),
        setRow("Visit length", ...d.lengths.map(([m, text]) => tog(text, m === d.minutes, () => set("settings.gym_minutes", { minutes: m })))),
        setRow("Weigh in every", ...d.weigh_options.map((n) => tog(`${n} days`, n === d.weigh_every, () => set("settings.weigh_every", { days: n })))),
        el("p", { class: "hint" }, d.order));
    };
    paint(fetched("settings.gym"));
    PC.view("settings.gym").then(paint, () => {});
    const close = sheet("Your routine", "Preferred days are a preference, not a rule.", body,
      el("div", { class: "row end" }, el("button", { class: "primary", onclick: () => close() }, "Done")));
  }

  // ---------------------------------------------------------------- the Coach
  function noteCol(d) {
    const col = el("div", { class: "co-col co-talk" },
      el("div", { class: "co-head" }, el("p", { class: "caps" }, "Your coach"),
        el("button", { class: "ghost sm co-goal", onclick: routineSheet, title: "Change your goal weight" },
          ic("target"), `Goal ${fmt(d.goal_kg)} kg`)),
      el("ul", { class: "co-note" }, ...d.note.map((s) => el("li", {}, s))));
    if (d.easy.active || d.cut.active) col.insertBefore(el("p", { class: "co-flag" }, ic(d.easy.active ? "hold" : "alert"),
      d.easy.active ? `Easy week until ${shortDate(d.easy.until)}` : "Slow the cut"), col.children[1]);
    col.append(el("div", { class: "co-checks" }, bodyLine(d), waistRow(d)));
    return col;
  }

  const KIND = { up: ["up", "Heavier"], hold: ["hold", "Hold"], more: ["plus", "One more rep"], down: ["down", "Lighter"], easy: ["down", "Easy week"],
    bodyweight: ["body", "Bodyweight"], new: ["target", "New"] };
  function nextCol(d) {
    const n = d.next;
    const col = el("div", { class: "co-col co-next" },
      el("div", { class: "co-head" }, el("p", { class: "caps" }, n.name ? `Next session · ${n.when_label}` : "Next session")));
    if (!n.name) { col.append(el("p", { class: "co-why" }, "Set up your splits on the phone and the plan shows here.")); return col; }
    col.append(el("h3", { class: "co-h" }, n.name));
    if (!n.items.length) {
      col.append(el("p", { class: "co-why" }, `No exercises saved for ${n.name} yet. Log one session with your weights and the coach plans the next.`));
      return col;
    }
    const allNew = n.items.every((x) => x.kind === "new");
    col.append(el("div", { class: "co-list" }, ...n.items.map((x) => {
      const [ik, word] = KIND[x.kind];
      return el("div", { class: `co-ex k-${x.kind}`, "data-key": `ex:${x.name}` },
        el("span", { class: "co-ex-ic", title: word, "aria-label": word }, ic(ik)),
        el("div", { class: "grow" }, el("b", {}, x.name, x.day ? el("span", { class: `co-day ${x.day}` }, x.day === "heavy" ? "Heavy" : "Light") : null),
          x.kind !== "new" ? el("small", {}, x.last) : null),
        el("span", { class: "co-zone" }, x.kind === "new" ? `find your ${x.range[0]}-rep weight` : x.aim));
    }), n.finisher ? el("div", { class: "co-ex k-fin" }, el("span", { class: "co-ex-ic", "aria-label": "Finisher" }, ic("run")),
      el("div", { class: "grow" }, el("b", {}, "Finisher"), el("small", {}, `${d.finisher.done} of ${d.finisher.goal} this week`)),
      el("span", { class: "co-zone" }, d.finisher.zone || "Stairmaster")) : null));
    if (n.items.some((x) => x.kind === "new"))
      col.append(el("p", { class: "co-foot" }, allNew
        ? "New to the coach: pick a weight you can lift for the reps shown, log it, and next time you get a target."
        : "New ones: pick a weight you can lift for the reps shown and log it."));
    return col;
  }

  // weigh-ins, the goal (dashed) and the 0.25-0.5 kg/week corridor from where the goal was set
  function paceChart(d) {
    const pts = d.weights.map(([iso, kg]) => [dayNum(iso), kg]);
    const box = el("div", { class: "co-chart" });
    if (!pts.length) { box.append(el("p", { class: "co-why" }, "Your weigh-ins draw here.")); return box; }
    const t0 = dayNum(today());
    const x0 = Math.min(pts[0][0], t0 - 35), x1 = Math.max(pts[pts.length - 1][0], t0) + 42;
    const cor = d.corridor;
    const corAt = (x, rate) => cor.kg - rate * (x - dayNum(cor.date)) / 7;
    let lo = Math.min(d.goal_kg, ...pts.map((p) => p[1])), hi = Math.max(...pts.map((p) => p[1]));
    if (cor) hi = Math.max(hi, cor.kg);
    lo -= 0.8; hi += 0.8;
    const W = 300, H = 100;
    const X = (x) => ((x - x0) / (x1 - x0)) * W, Y = (v) => H - ((v - lo) / (hi - lo)) * H;
    const s = svg("svg", { viewBox: `0 0 ${W} ${H}`, preserveAspectRatio: "none", class: "co-svg", "aria-hidden": "true" });
    if (cor) {
      const cs = Math.max(dayNum(cor.date), x0);
      const clip = (rate) => Math.max(d.goal_kg, corAt(x1, rate));
      const endX = (rate) => Math.min(x1, dayNum(cor.date) + (cor.kg - d.goal_kg) / rate * 7);
      const poly = [[cs, corAt(cs, cor.lo)], [endX(cor.lo), clip(cor.lo)], [x1, clip(cor.lo)], [x1, clip(cor.hi)],
        [endX(cor.hi), clip(cor.hi)], [cs, corAt(cs, cor.hi)]];
      s.append(svg("polygon", { class: "co-band", points: poly.map(([x, v]) => `${X(x)},${Y(v)}`).join(" ") }));
    }
    s.append(svg("line", { class: "co-goal-l", x1: 0, x2: W, y1: Y(d.goal_kg), y2: Y(d.goal_kg), "vector-effect": "non-scaling-stroke" }));
    s.append(svg("line", { class: "co-today", x1: X(t0), x2: X(t0), y1: 0, y2: H, "vector-effect": "non-scaling-stroke" }));
    if (pts.length > 1) s.append(svg("polyline", { class: "co-line", points: pts.map(([x, v]) => `${X(x)},${Y(v)}`).join(" "),
      "vector-effect": "non-scaling-stroke" }));
    box.append(s);
    // dots and labels in HTML so they stay round and crisp in a stretched chart
    for (const [i, [x, v]] of pts.entries()) {
      const last = i === pts.length - 1;
      box.append(el("span", { class: `co-dot ${last ? "last" : ""}`, style: `left:${(X(x) / W) * 100}%;top:${(Y(v) / H) * 100}%`,
        title: `${shortDate(d.weights[i][0])}: ${fmt(v)} kg` }));
    }
    box.append(el("span", { class: "co-lab goal", style: `top:${(Y(d.goal_kg) / H) * 100}%` }, `${fmt(d.goal_kg)} kg goal`));
    if (cor) box.append(el("span", { class: "co-lab band", style: `top:${(Y(Math.max(d.goal_kg, corAt(x1, (cor.lo + cor.hi) / 2))) / H) * 100}%` },
      `${cor.lo}–${cor.hi} kg/wk`));
    box.append(el("div", { class: "co-axis" }, el("span", {}, shortDate(new Date(x0 * 864e5).toISOString().slice(0, 10))),
      el("span", {}, "today"), el("span", {}, shortDate(new Date(x1 * 864e5).toISOString().slice(0, 10)))));
    box.querySelector(".co-axis span:nth-child(2)").style.left = `${(X(t0) / W) * 100}%`;
    return box;
  }

  function waistRow(d) {
    const w = d.waist;
    if (!w.due) return el("div", { class: "co-waist" }, el("b", {}, `Waist ${fmt(w.latest)} cm`),
      el("small", {}, w.change == null ? `measured ${shortDate(w.date)}` : `${w.change > 0 ? "+" : w.change < 0 ? "−" : "±"}${fmt(Math.abs(w.change))} cm since ${shortDate(w.since)}`));
    const input = el("input", { type: "text", inputmode: "decimal", placeholder: w.latest ? fmt(w.latest) : "92", "aria-label": "Waist in cm" });
    const save = () => coachAct("coach.waist", { cm: input.value });
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") save(); });
    return el("div", { class: "co-waist due" },
      el("div", { class: "grow" }, el("b", {}, "Measure your waist"), el("small", {}, "Around the belly button, relaxed."
        + (w.latest ? ` Last ${fmt(w.latest)} cm, ${shortDate(w.date)}.` : ""))),
      el("span", { class: "co-in" }, input, el("span", { class: "gx-unit" }, "cm")),
      el("button", { class: "ghost sm", onclick: save }, "Save"));
  }

  // the scale's extra: body fat only as a 4-week trend (never a daily value); or the way to connect the scale.
  // Resting pulse is on the Overview (healthTile).
  function bodyLine(d) {
    const bits = [], bf = d.bodyfat;
    if (bf.avg4 != null) bits.push(`Body fat ~${fmt(bf.avg4)}% (4-week average${bf.change4 != null
      ? `, ${bf.change4 > 0 ? "+" : bf.change4 < 0 ? "−" : "±"}${fmt(Math.abs(bf.change4))} vs the 4 weeks before` : ""})`);
    return el("div", { class: "co-body" },
      el("small", {}, bits.length ? bits.join(" · ") + ". Single readings are noisy; watch the trend."
        : d.health && d.health.apple ? "Body fat shows here once Apple Health has sent a few weeks of scale readings."
        : "Weigh-ins from your BodyCare scale can arrive by themselves."),
      d.health && d.health.apple ? null    // Apple Health sends the scale's readings; its setup is in Settings
        : el("button", { class: "linkish", onclick: scaleSheet }, d.health && d.health.connected ? "Scale setup" : "Connect your scale"));
  }

  // "Connect your scale": the steps from docs/health-shortcut.md in a sheet (a tiny markdown reader)
  function md(text) {
    const out = [], inline = (t) => {
      const span = el("span");
      t.split(/(\*\*[^*]+\*\*|`[^`]+`)/).forEach((part) => span.append(part.startsWith("**") ? el("b", {}, part.slice(2, -2))
        : part.startsWith("`") && part.length > 1 ? el("code", {}, part.slice(1, -1)) : part.replace(/\*([^*]+)\*/g, "$1")));
      return span;
    };
    let list = null, code = null, para = null;
    const deepest = () => { let li = list.lastElementChild; while (li && li.querySelector(":scope > ol > li:last-child"))
      li = li.querySelector(":scope > ol > li:last-child"); return li; };
    for (const raw of text.split("\n")) {
      if (raw.startsWith("```")) { if (code) { out.push(el("pre", {}, code.join("\n"))); code = null; } else code = []; continue; }
      if (code) { code.push(raw); continue; }
      const line = raw.trim();
      const li = /^(\d+\.|-)\s+(.*)$/.exec(line);
      if (li) {
        para = null;
        if (!list) { list = el(li[1] === "-" ? "ul" : "ol", { class: "md-list" }); out.push(list); }
        const item = el("li", {}, inline(li[2]));
        const parent = raw.startsWith("   ") && list.lastElementChild ? list.lastElementChild : null;
        if (parent) (parent.querySelector(":scope > ol") || parent.appendChild(el("ol", { class: "md-list" }))).append(item);
        else list.append(item);
        continue;
      }
      if (line && raw.startsWith("   ") && list && list.lastElementChild) { deepest().append(" ", inline(line)); continue; }
      if (!line) { list = null; para = null; continue; }
      list = null;
      if (line.startsWith("# ")) continue;
      if (line.startsWith("## ")) { out.push(el("h3", {}, line.slice(3))); para = null; continue; }
      if (para) para.append(" ", inline(line));
      else out.push(para = el("p", {}, inline(line)));
    }
    return out;
  }
  async function scaleSheet() {
    const body = el("div", { class: "md" }, el("p", { class: "hint" }, "Loading…"));
    const close = sheet("Connect your scale", "BodyCare → Fitdays+ → Apple Health → a daily Shortcut → Chores", body,
      el("div", { class: "row end" }, el("button", { class: "primary", onclick: () => close() }, "Done")));
    try {
      const d = await PC.view("coach.health");
      body.replaceChildren(...md(d.markdown || "The steps file is missing (docs/health-shortcut.md)."),
        el("p", { class: "hint" }, `The file on this PC: ${d.file}`));
    } catch (e) { body.replaceChildren(el("p", {}, e.message)); }
  }

  function weightCol(d) {
    const p = d.pace;
    const ws = L.weighStatus(S.gym, today());
    return el("div", { class: "co-col co-weight" },
      el("div", { class: "co-head" }, el("p", { class: "caps" }, `Body weight → ${fmt(d.goal_kg)} kg`),
        el("button", { class: `${ws.due ? "primary" : "ghost"} sm`, onclick: weighSheet }, ws.due ? "Weigh in now" : "Weigh in")),
      el("div", { class: "co-kg" }, el("b", {}, p.latest != null ? fmt(p.latest) : "—"), el("small", {}, "kg"),
        p.to_go > 0 ? el("span", { class: "co-togo" }, `${fmt(p.to_go)} kg to go`) : null,
        p.verdict !== "none" && p.verdict !== "early" ? chip(p.title, p.tone) : null),
      el("p", { class: "co-why" }, p.text),
      paceChart(d));
  }

  function strengthCol(d) {
    const bw = d.pace.latest;
    const col = el("div", { class: "co-col co-str" },
      el("div", { class: "co-head" }, el("p", { class: "caps" }, "Strength for your size")),
      el("p", { class: "co-why" }, bw ? `Best lift of the last 12 weeks ÷ ${fmt(bw)} kg body weight.` : "Weigh in to compare lifts with your size."));
    col.append(...d.strength.map((r) => el("div", { class: `co-lift ${r.logged ? "" : "none"} ${r.reached ? "hit" : ""}`, "data-key": `lift:${r.key}` },
      el("div", { class: "co-lift-top" }, el("b", {}, r.label),
        el("span", {}, r.ratio != null ? `${r.ratio.toFixed(2)}× of ${r.target}×` : `target ${r.target}×`)),
      el("div", { class: "co-bar" }, el("i", { style: `width:${Math.round(r.pct * 100)}%` })),
      el("small", {}, !r.logged ? "not logged yet" : r.ratio == null ? r.text
        : r.reached ? `${r.text} · target reached` : `${r.text} · about ${Math.ceil(r.need)} kg to go at ${fmt(bw)} kg`),
      r.trend && r.trend.length > 1 ? trendLine(r) : null)));
    return col;
  }

  // estimated max (Epley, smoothed so a light day doesn't dip) per main lift: one line instead of the heavy/light zigzag
  function trendLine(r) {
    const W = 220, H = 36, P = 3, vals = r.trend.map((p) => p[1]);
    const lo = Math.min(...vals), hi = Math.max(...vals), span = hi - lo || 1;
    const x = (i) => P + (i * (W - 2 * P)) / (vals.length - 1), y = (v) => H - P - ((v - lo) * (H - 2 * P)) / span;
    const NS = "http://www.w3.org/2000/svg", svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`); svg.setAttribute("class", "co-trend");
    svg.setAttribute("role", "img"); svg.setAttribute("aria-label", `Estimated max for ${r.label}: ${vals.join(", ")} kg`);
    const line = document.createElementNS(NS, "polyline");
    line.setAttribute("points", vals.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" "));
    const dot = document.createElementNS(NS, "circle");
    dot.setAttribute("cx", x(vals.length - 1)); dot.setAttribute("cy", y(vals[vals.length - 1])); dot.setAttribute("r", 4);
    const tip = document.createElementNS(NS, "title");
    tip.textContent = r.trend.map(([d, v]) => `${d}: about ${fmt(v)} kg`).join("\n");
    svg.append(tip, line, dot);
    const ch = r.change == null ? "" : r.change > 0 ? ` · up ${r.change} kg in 8 weeks` : r.change < 0 ? ` · down ${-r.change} kg in 8 weeks` : " · steady";
    return el("div", { class: "co-trend-wrap" }, svg, el("small", {}, `Estimated max about ${fmt(r.e1rm)} kg${ch}`));
  }

  // shoulders ÷ waist against the golden ratio (1.618), measured around both about once a month
  function shapeCard(d) {
    const s = d.shape;
    const input = el("input", { type: "text", inputmode: "decimal", placeholder: s.shoulders ? fmt(s.shoulders) : "120", "aria-label": "Shoulders in cm" });
    const save = () => coachAct("coach.shoulders", { cm: input.value });
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") save(); });
    const box = el("div", { class: "co-col gv-shape" });
    if (s.ratio != null) box.append(
      el("div", { class: "co-kg" }, el("b", {}, s.ratio.toFixed(2)), el("small", {}, `× of ${s.target}`),
        s.ratio >= s.target ? chip("Golden ratio", "ok") : null),
      el("div", { class: "co-bar" }, el("i", { style: `width:${Math.round(s.pct * 100)}%` })),
      el("p", { class: "co-why" }, s.ratio >= s.target ? "Shoulders are 1.618× your waist: the classic V-taper."
        : `Shoulders ${fmt(s.shoulders)} cm ÷ waist ${fmt(s.waist)} cm. You hit 1.618 at a ${fmt(s.waist_for)} cm waist, or ${fmt(s.shoulders_for)} cm shoulders; in practice a bit of both.`));
    else box.append(el("p", { class: "co-why" }, s.shoulders == null
      ? "Measure your shoulders once (tape around the widest point, arms relaxed) and the coach tracks your V-taper against the golden ratio, 1.618× your waist."
      : "Measure your waist too and the ratio shows here."));
    box.append(s.due
      ? el("div", { class: "co-waist due" },
        el("div", { class: "grow" }, el("b", {}, "Measure your shoulders"), el("small", {}, "Around the widest point, arms relaxed. About once a month."
          + (s.shoulders ? ` Last ${fmt(s.shoulders)} cm, ${shortDate(s.date)}.` : ""))),
        el("span", { class: "co-in" }, input, el("span", { class: "gx-unit" }, "cm")),
        el("button", { class: "ghost sm", onclick: save }, "Save"))
      : el("div", { class: "co-waist" }, el("b", {}, `Shoulders ${fmt(s.shoulders)} cm`),
        el("small", {}, s.change == null ? `measured ${shortDate(s.date)}` : `${s.change > 0 ? "+" : s.change < 0 ? "−" : "±"}${fmt(Math.abs(s.change))} cm since ${shortDate(s.since)}`)));
    return box;
  }

  function coach(d) {
    if (!d) return el("section", { class: "card co skel-t" });
    return el("section", { class: "card co" }, noteCol(d), nextCol(d), weightCol(d), strengthCol(d));
  }

  // ---------------------------------------------------------------- this week (a decision tile from insights.gym)
  function weekTile(t) {
    const box = el("section", { class: "card gx-tile" });
    if (!t) return box;
    box.append(
      el("div", { class: "gx-tile-top" }, el("p", { class: "caps" }, t.label), t.status ? chip(t.status.word, t.status.tone) : null),
      el("div", { class: "gx-n" }, el("b", {}, t.value), el("small", {}, t.unit)),
      el("p", { class: "gx-v" }, t.verdict), el("p", { class: "co-why" }, t.why),
      el("div", { class: "gx-dots" }, ...t.evidence.days.map((x) => el("span", { class: `gx-d d-${x.status} ${x.today ? "today" : ""}`, title: x.status },
        el("i"), el("small", {}, x.label)))));
    if (t.action) box.append(el("div", { class: "gx-act" }, el("button", { class: "primary sm", onclick: () => startSheet(today()) }, t.action.label)));
    return box;
  }

  // ---------------------------------------------------------------- the plan, one compact row a week
  function dayCell(e, t0, labels) {
    const [label, cls] = STATUS[e.status];
    const x = e.date;
    let b = null;
    if (e.status === G.DONE && (S.gym.watch || []).includes(x)) b = ["Log", "ghost", () => sessionSheet(x)];     // from the Apple Watch
    else if (e.status === G.DONE) b = ["Undo", "ghost", () => {
      const undo = () => changeGym((s) => L.gymActions.markDone(s, x, false), "Visit removed.");
      const sum = workoutSummary((S.gym.workouts || {})[x]);
      sum ? confirmSheet("Remove this visit?", `${dayName(x)} · ${sum} will be deleted.`, "Remove", undo) : undo();
    }];
    else if (x <= t0 && [G.PLANNED, G.MISSED, G.REST, G.BUSY].includes(e.status))
      b = [e.status === G.PLANNED ? "Done" : "I went", e.status === G.PLANNED ? "primary" : "ghost", () => sessionSheet(x)];
    else if (e.status === G.PLANNED) b = ["Skip", "ghost", () => changeGym((s) => L.gymActions.skip(s, x), "Moved to another day.")];
    else if (e.status === G.SKIPPED || S.gym.picked.includes(x)) b = ["Undo", "ghost", () => changeGym((s) => L.gymActions.reset(s, x), "Back to the automatic plan.")];
    else b = ["Go", "ghost", () => changeGym((s) => L.gymActions.pick(s, x), "Gym planned.")];
    const what = (e.status === G.PLANNED || e.status === G.DONE) ? labels[x] : null;
    const [, , dd] = x.split("-").map(Number);
    const gym = e.status === G.PLANNED || e.status === G.DONE;
    return el("div", { class: `gy-day st-${cls} ${gym ? "gym" : ""} ${x === t0 ? "today" : ""} ${x < t0 ? "past" : ""}`, "data-key": `gy:${x}`,
      title: [what, e.why].filter(Boolean).join(" · ") || null },
      el("div", { class: "gy-date" }, el("b", {}, L.NAMES[L.weekday(x)]), el("span", {}, String(dd))),
      el("div", { class: "gy-what" }, el("b", {}, label || `Gym ${S.gym.time}`), what ? el("small", {}, what) : null),
      el("button", { class: `${b[1]} sm`, onclick: b[2] }, b[0]));
  }

  const panel = (area, title, extra, ...cards) => el("div", { class: `fp gy-p gy-${area}` }, section(title, extra), ...cards);

  // ---------------------------------------------------------------- bars: visits per week, which days work
  function bars({ cats, series, value, target, label, tip }) {
    const max = Math.max(1, target ? target.value : 0, ...cats.flatMap((c) => series.map((s) => value(c, s.key))));
    const top = Math.ceil(max);
    const plot = el("div", { class: "gx-plot" });
    if (target) plot.append(el("div", { class: "gx-target", style: `bottom:${(target.value / top) * 100}%` }, el("span", {}, target.label)));
    for (const c of cats) plot.append(el("div", { class: `gx-cat ${c.faded ? "faded" : ""}`, title: tip ? tip(c).filter(Boolean).join("\n") : null },
      el("div", { class: "gx-cols" }, ...series.map((s) => {
        const v = value(c, s.key);
        return el("div", { class: `gx-col ${s.cls}`, style: `height:${(v / top) * 100}%` }, label && label(c, s) ? el("span", {}, label(c, s)) : null);
      }))));
    const axis = el("div", { class: "gx-x" }, ...cats.map((c) => el("span", { class: c.strong ? "strong" : "" }, c.label,
      c.sub ? el("small", {}, c.sub) : null)));
    return el("div", { class: "gx-bars" }, plot, axis);
  }
  const legend = (items) => el("span", { class: "gx-legend" }, ...items.map(([cls, text]) => el("span", {}, el("i", { class: cls }), text)));

  function visitsCard(d) {
    const box = el("section", { class: "card gy-prog-c" });
    if (!d) return box;
    const v = d.visits, last = v.weeks.length - 1;
    box.append(bars({
      cats: v.weeks.map((w) => ({ ...w, sub: w.partial ? "so far" : "", faded: w.partial })),
      series: [{ key: "visits", cls: "s-done" }],
      value: (w) => w.visits,
      target: { value: v.goal, label: `Goal ${v.goal}` },
      label: (w) => (w === v.weeks[last] || w.visits >= v.goal ? String(w.visits) : null),
      tip: (w) => [`Week of ${w.label}${w.partial ? " (so far)" : ""}`, `${w.visits} of ${v.goal} visits`],
    }));
    return box;
  }

  function whichDays(d) {
    const box = el("section", { class: "card gy-days-c" });
    if (!d) return box;
    const w = d.days;
    if (w.verdict) box.append(el("p", { class: "gx-v" }, w.verdict));
    box.append(el("p", { class: "co-why" }, w.why));
    if (w.total) box.append(bars({
      cats: w.rows.map((r) => ({ ...r, strong: r.preferred })),
      series: [{ key: "planned", cls: "s-plan" }, { key: "went", cls: "s-done" }],
      value: (r, k) => r[k],
      tip: (r) => [`${r.label}${r.preferred ? " (preferred)" : ""}`, `Planned ${r.planned}×, went ${r.went}×`, r.skipped ? `Skipped ${r.skipped}×` : null],
    }));
    if (w.action) box.append(el("div", { class: "gx-act" }, el("button", { class: "ghost sm", onclick: routineSheet }, w.action.label)));
    return box;
  }

  function recent() {
    const keys = Object.keys(S.gym.sessions).sort().reverse().slice(0, 3);
    return el("section", { class: "card gy-recent-c" }, ...(keys.length ? keys.map((x) => {
      const w = (S.gym.workouts || {})[x];
      return el("div", { class: "gday", "data-key": `recent:${x}` },
        el("div", { class: "grow" }, el("small", { class: "when" }, dayName(x)),
          el("div", { class: "title" }, sessionLabel(S.gym.sessions[x]) + (w && w.open ? " · in progress" : "")),
          el("div", { class: "sub" }, workoutSummary(w) || "No exercises logged")),
        el("button", { class: "ghost sm", onclick: () => sessionSheet(x) }, "Edit"));
    }) : [empty("gym", "No sessions yet.")]));
  }

  // ---------------------------------------------------------------- the three Gym pages (Figma layout, 2026-12)
  // Overview: how is it going and what is next. Plan: the routine, day by day. Progress: weight and strength.
  // Desktop is for planning and reviewing: sessions are logged on the phone. Every number comes from the coach
  // (coach.page) and the gym insights (insights.gym), the same ones the phone shows.
  const cap1 = (t) => t.charAt(0).toUpperCase() + t.slice(1).toLowerCase();
  const low1 = (t) => t.charAt(0).toLowerCase() + t.slice(1);
  const range = (r) => (r && r.length === 2 ? `${r[0]}–${r[1]}` : "");
  const toFail = (t) => /^last set to failure/i.test((t && t.effort) || "");
  const changeText = (c) => (c == null ? "" : c > 0 ? `up ${fmt(c)} kg in 8 weeks` : c < 0 ? `down ${fmt(-c)} kg in 8 weeks` : "steady over 8 weeks");
  const weekNo = (iso) => {
    const [y, m, d] = iso.split("-").map(Number), x = new Date(Date.UTC(y, m - 1, d));
    x.setUTCDate(x.getUTCDate() + 4 - (x.getUTCDay() || 7));
    return Math.ceil(((x - Date.UTC(x.getUTCFullYear(), 0, 1)) / 864e5 + 1) / 7);
  };

  // ---- tiles
  function weekStat(d) {
    const wk = d && d.tiles.find((t) => t.id === "week");
    if (!wk) return FX.stat("This week", "…");
    return FX.stat("This week", wk.value, null, [wk.need ? `${wk.need} to go` : "Goal met",
      wk.why ? low1(wk.why.replace(/\.$/, "").replace(/^Planned: /, "planned ")) : ""].filter(Boolean).join(" · "));
  }
  function goalStat(d, all) {
    if (!d) return FX.stat("Weeks on goal", "…");
    const full = d.visits.weeks.filter((w) => !w.partial && w.visits + 0 >= 0), goal = d.visits.goal;
    const use = all ? full.slice(-8).filter((w, i, a) => a.slice(0, i + 1).some((x) => x.visits)) : full.slice(-4);
    if (!use.length) return FX.stat("Weeks on goal", "—", null, "Shows after your first full week.");
    const hit = use.filter((w) => w.visits >= goal).length, last = use[use.length - 1];
    return FX.stat("Weeks on goal", all ? `${hit} of ${use.length}` : `${hit} of last ${use.length}`, null,
      all ? `${goal} sessions in a week` : el("span", { class: last.visits >= goal ? "" : "warnc" }, `Last week ${last.visits} of ${goal}`));
  }
  function bodyStat(co, long) {
    if (!co) return FX.stat("Body weight", "…");
    const p = co.pace;
    if (p.latest == null) return FX.stat("Body weight", "—", null, "Weigh in to start.");
    const first = co.weights.length ? co.weights.find(([iso]) => dayNum(today()) - dayNum(iso) <= 56) : null;
    const diff = first ? p.latest - first[1] : null;
    const bits = [p.averaged ? (long ? "7-day avg" : "7-day average") : null];
    if (long) { if (diff != null && Math.abs(diff) >= 0.05) bits.push(`${diff < 0 ? "−" : "+"}${fmt(Math.abs(diff))} kg in 8 weeks`); }
    else {
      if (p.rate) bits.push(`${p.rate > 0 ? "−" : "+"}${fmt(Math.abs(p.rate))} kg a week`);
      if (p.verdict !== "none" && p.verdict !== "early") bits.push(el("span", { class: p.tone === "ok" ? "" : p.tone === "late" ? "late" : "warnc" }, `${low1(p.title)}${p.tone === "ok" ? ` to ${fmt(co.goal_kg)}` : ""}`));
    }
    const sub = el("span", {});
    bits.filter(Boolean).forEach((b, i) => sub.append(i ? " · " : "", b));
    return FX.stat("Body weight", fmt(p.latest), "kg", sub.childNodes.length ? sub : p.text);
  }
  // the main lift of the next session (Legs: squat, Chest: bench press, Shoulders: military press; a Back day shows
  // the lift whose estimated max rose most in 8 weeks). Fewer than 3 logged sessions: the heaviest so far.
  function liftStat(co) {
    if (!co) return FX.stat("Strength", "…");
    const rows = co.strength.filter((r) => r.logged);
    if (!rows.length) return FX.stat("Strength", "—", null, "Log a main lift with its weight to see this.");
    const g = (co.next && co.next.groups) || [];
    const want = g.includes("legs") ? "squat" : g.includes("chest") ? "bench" : g.includes("shoulders") ? "ohp" : null;
    const r = rows.find((x) => x.key === want) || [...rows].sort((x, y) => (y.change || 0) - (x.change || 0))[0];
    const name = cap1(r.name || r.label);
    if (r.e1rm == null || !r.trend || r.trend.length < 3) return FX.stat(name, `about ${fmt(r.best)} kg`, null, "heaviest so far");
    return FX.stat(`${name} · est. max`, `≈ ${fmt(r.e1rm)} kg`, null, cap1(changeText(r.change)));
  }

  // ---- next session: the target per exercise as the big number, the range and effort under the name
  function nextTile(co) {
    if (!co) return FX.tile("gv-next skel-t", "Next session");
    const n = co.next;
    const t = FX.tile("gv-next", n.name ? `Next session · ${n.when_label}` : "Next session");
    if (!n.name) { t.append(el("p", { class: "fx-note" }, "Set up your splits on the phone and the plan shows here.")); return t; }
    t.append(el("h2", { class: "gv-h" }, n.name));
    if (n.ease_back) t.append(el("p", { class: "fx-sub gv-ease" }, n.ease_back));
    if (n.sleep) t.append(el("p", { class: "fx-sub gv-ease" }, n.sleep));
    if (!n.items.length) { t.append(el("p", { class: "fx-note" }, `No exercises saved for ${n.name} yet. Log one session with your weights and the coach plans the next.`)); return t; }
    if (n.primer) t.append(FX.row("Jump primer", n.primer));
    for (const x of n.items) {
      const sub = [range(x.range), x.day ? `${x.day} day` : toFail(x) ? "last set to failure" : "stop 1–2 reps short"].filter(Boolean).join(" · ");
      const r = FX.row(x.name, sub, FX.pill(x.kind === "new" || x.target == null ? (x.kind === "bodyweight" ? "bodyweight" : `find your ${x.range ? x.range[0] : ""}-rep weight`) : `about ${fmt(x.target)} kg`));
      r.title = [x.aim, x.kind !== "new" ? x.last : "", x.rest].filter(Boolean).join("\n");
      r.dataset.key = `ex:${x.name}`;
      t.append(r);
    }
    if (n.finisher) t.append(FX.row("Finisher", `Stairmaster ${low1(co.finisher.zone || "level 6 → 100 kcal")} · ${co.finisher.done} of ${co.finisher.goal} this week`));
    return t;
  }

  // ---- last week fell short: why, in one press (busy = catch up, sick / sore = ease back in)
  function whyTile() {
    const sw = L.shortWeek(S.gym, today());
    if (!sw) return null;
    const set = (w) => changeGym((g) => L.gymActions.setShortWhy(g, sw.week, sw.why === w ? null : w), sw.why === w ? "Cleared." : "Noted.");
    return FX.tile("gv-why", `Last week · ${sw.count} of ${sw.goal}`, null,
      el("div", { class: "fx-seg" }, ...L.WHYS.map((w) => el("button", { class: sw.why === w ? "on" : "", "aria-pressed": String(sw.why === w), onclick: () => set(w) }, cap1(w)))),
      el("p", { class: "fx-note" }, !sw.why ? "What got in the way? The next session adapts."
        : sw.why === "busy" ? "A catch-up session is offered when you start the next one."
          : "First session back: same weights, half the sets, stop 3 reps short."));
  }

  // ---- the coach's note and what it is waiting for (a weigh-in, a measurement)
  function coachTile(co) {
    if (!co) return null;
    const t = FX.tile("gv-coach", "Coach");
    if (co.easy.active) t.append(FX.row(`Easy week until ${shortDate(co.easy.until)}`, "Same weights, half the sets."));
    if (co.cut.active) t.append(FX.row("Slow the cut", "Eat a bit more this week; loads hold."));
    for (const line of co.note) t.append(el("p", { class: "gv-note" }, line));
    if (L.weighStatus(S.gym, today()).due) t.append(FX.row("Weigh-in due", null, FX.btn("Log weigh-in", weighSheet, "primary sm")));
    if ((co.waist && co.waist.due) || (co.shape && co.shape.due)) t.append(FX.row(co.waist && co.waist.due ? "Measure your waist" : "Measure your shoulders", null,
      FX.btn("Open Progress", () => PC.go("gym-progress"))));
    return t.children.length > 1 ? t : null;
  }

  // ---- Apple Health (chores_coach steps / sleep / pulse): steps and sleep as a 7-day average against the goal with
  // a dot a day, resting pulse against your usual. Nothing without data; coloured only when it needs a look.
  function healthTile(co) {
    const h = (co && co.habit_data) || {}, pl = co && co.pulse, rows = [];
    const dots = (list) => el("span", { class: "gv-hd" }, ...list.map(([cls, title]) => el("i", { class: cls, title })));
    const hm = (v) => { const m = Math.round(v * 60); return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`; };
    if (h.steps) rows.push(FX.row("Steps", h.steps.text, dots(h.steps.days.map((x) => [x.steps == null ? "none" : x.met ? "on" : "",
      `${x.label}: ${x.steps == null ? "no data" : `${x.steps.toLocaleString("en-US")} steps`}`]))));
    // without a Watch: time in bed from the iPhone's Sleep Focus, labelled "In bed" (an upper bound, never "sleep")
    if (h.sleep) rows.push(FX.row(h.sleep.label || "Sleep", h.sleep.text + (h.sleep.short ? ` · ${h.sleep.short} short night${h.sleep.short === 1 ? "" : "s"}` : ""),
      dots(h.sleep.nights.map((x) => [x.hours == null ? "none" : x.short ? "short" : !h.sleep.bed && x.hours >= h.sleep.goal ? "on" : "",
        `${x.label}: ${x.hours == null ? "no data" : hm(x.hours)}`]))));
    if (pl && pl.avg != null) rows.push(FX.row("Resting pulse",
      el("span", { class: pl.high ? "warnc" : "" }, `${pl.avg} bpm${pl.base != null ? ` · usual ${pl.base}` : ""}`)));
    return rows.length ? FX.tile("gv-health", "Health", null, ...rows) : null;
  }

  // ---- sessions per week: a bar a week, mint when the goal was met
  function weekBars(d, n) {
    if (!d) return el("div", { class: "gv-bars" });
    const ws = d.visits.weeks.slice(-n), goal = d.visits.goal, top = Math.max(goal, 1, ...ws.map((w) => w.visits));
    return el("div", { class: "gv-bars" }, ...ws.map((w) => el("div", { class: `gv-bar ${w.visits >= goal ? "met" : ""}`,
      title: `Week of ${w.label}${w.partial ? " (so far)" : ""}: ${w.visits} of ${goal}` },
      el("span", { class: "gv-bar-box" }, el("i", { style: `height:${Math.max(4, (w.visits / top) * 100)}%` })),
      el("small", {}, `W${weekNo(w.iso)}`))));
  }

  // ---- which days: this week and next, a day can be skipped or added and the rest follows
  function scheduleTile(d) {
    const t0 = today(), mon = L.mondayOf(t0), labels = gymLabels(14);
    return FX.tile("gv-sched", "Schedule", d && d.days && d.days.verdict ? el("span", { class: "fx-aside", title: d.days.why }, d.days.verdict) : null,
      ...[0, 7].map((off) => el("div", { class: "gy-row" }, ...gymWeek(L.addDays(mon, off)).map((e) => dayCell(e, t0, labels)))));
  }

  function drawOverview() {
    const d = fetched("insights.gym"), co = fetched("coach.page");
    return [FX.head("Gym"), FX.page("gv",
      weekStat(d), goalStat(d), bodyStat(co), liftStat(co),
      el("div", { class: "gv-main" }, nextTile(co), scheduleTile(d)),
      el("div", { class: "gv-side" }, whyTile(), coachTile(co), healthTile(co),
        FX.tile("gv-weeks", "Sessions per week", el("span", { class: "fx-aside" }, d ? `Goal ${d.visits.goal}` : ""), weekBars(d, 8),
          el("p", { class: "fx-note" }, "Mint = goal met. This week is still running."))))];
  }

  // ---------------------------------------------------------------- Plan: the routine, day by day
  function dayColumn(sp, i, co) {
    const state = S.gym, p = L.program(state);
    const tg = (name) => (co && co.targets && co.targets[name.toLowerCase()]) || null;
    const line = (name) => {
      const t = tg(name);
      if (!t) return "";
      const reps = t.day ? "4–6 / 8–10 alternating" : `${range(t.range)}${toFail(t) ? ", last set to failure" : ""}`;
      return [reps, t.target != null ? `about ${fmt(t.target)} kg` : ""].filter(Boolean).join(" · ");
    };
    const rows = [];
    const pr = L.primer(state, sp);
    if (pr) rows.push(FX.row("Jump primer", pr.replace(/^.*?:\s*/, "").replace(/, .*$/, "") + " · first"));
    if (rows.length) rows[0].title = pr;
    const fixed = sp.name in p.presets ? p.presets[sp.name] : L.sessionNames(state, sp, today());
    for (const name of fixed) rows.push(FX.row(name, line(name)));
    const sets = (sp.name in p.presets ? p.accessories[sp.name] : null) || [];
    if (sets.length && sets.every((x) => x.length === 1)) {
      const t = tg(sets[0][0]);
      rows.push(FX.row(sets.map((x) => x[0]).join(" or "), `${t ? range(t.range) : "12–20"} · alternate, never both`));
    } else sets.forEach((names, k) => {
      const t = tg(names[0]);
      rows.push(FX.row(`${"ABC"[k] || k + 1}: ${names.join(" + ")}`, t ? `${range(t.range)}${toFail(t) ? ", last set to failure" : ""}` : ""));
    });
    for (const name of (p.tail[sp.name] || []).filter((x) => !fixed.includes(x))) rows.push(FX.row(name, line(name)));
    if (!rows.length) rows.push(el("p", { class: "fx-note" }, "Your own choice."));
    return FX.tile("gp-day", `Day ${i + 1}`, null, el("h2", { class: "gv-h" }, sp.name), ...rows);
  }

  function drawPlan() {
    const co = fetched("coach.page");
    const cur = S.gym.program in L.PROGRAMS ? S.gym.program : "coach";
    const order = ["coach", "ul", "og"].filter((id) => id in L.PROGRAMS);
    const program = FX.tile("gp-prog", "Program", null,
      el("div", { class: "fx-seg" }, ...order.map((id) => el("button", { class: id === cur ? "on" : "", "aria-pressed": String(id === cur),
        onclick: () => id !== cur && coachAct("coach.program", { program: id }) }, L.PROGRAMS[id].name.replace(/^Coach: /, "").replace(/^4-day split$/, "Coach 4-day")))),
      el("p", { class: "fx-note" }, cur === "og" ? "Your original sessions from the old app: 6 exercises, no rotation."
        : "The number is today's target. Go up once you reach the top of the range."));
    const fin = co && co.finisher ? co.finisher.text.replace(/^Finisher:\s*/, "") : "";
    const weekly = FX.tile("gp-week", "Every week", null,
      FX.row(`${S.gym.goal} session${S.gym.goal === 1 ? "" : "s"}`, "Any days; the planner fits them around your calendar"),
      fin ? FX.row("Finisher after each session", cap1(fin).replace(/ to (\d+ kcal)/g, " → $1")) : null,
      ...(co && co.habits ? co.habits.map((h) => FX.row(h.replace(/\s*\(.*\)\s*$/, ""), (/\((.*)\)\s*$/.exec(h) || [])[1] || null)) : []));
    return [FX.head("Your routine", null, co ? co.program.name.replace(/^Coach: /, "") : null, FX.btn("Edit routine", routineSheet)),
      FX.page(`gp gp-n${Math.min(S.gym.splits.length, 4)}`,
        el("div", { class: "gp-days" }, ...S.gym.splits.map((sp, i) => dayColumn(sp, i, co))),
        el("div", { class: "gp-low" }, program, weekly))];
  }

  // ---------------------------------------------------------------- Progress: weight toward the goal, strength kept
  function drawProgress() {
    const d = fetched("insights.gym"), co = fetched("coach.page");
    const p = co && co.pace;
    const rate = !co ? FX.stat("Rate", "…") : !p.rate ? FX.stat("Rate", "—", null, p.text)
      : FX.stat("Rate", `${p.rate > 0 ? "−" : "+"}${fmt(Math.abs(p.rate))} kg / wk`, null,
        el("span", { class: p.tone === "ok" ? "" : p.tone === "late" ? "late" : "warnc" }, p.verdict === "on" ? "Inside the safe corridor" : p.title));
    const weight = FX.tile("gr-weight", null, null);
    if (co) weight.append(el("p", { class: "gr-say" }, p.text), paceChart(co),
      el("p", { class: "fx-note" }, `Shaded band: losing ${co.corridor ? `${co.corridor.lo}–${co.corridor.hi}` : "0.25–0.5"} kg a week. Dashed line: ${fmt(co.goal_kg)} kg goal. You get a warning only if you lose faster than that.`),
      el("div", { class: "co-checks" }, bodyLine(co)));
    const str = FX.tile("gr-str", "Strength · estimated max");
    if (co) {
      const rows = co.strength.filter((r) => r.logged);
      for (const r of rows) str.append(FX.row(cap1(r.name || r.label), r.e1rm != null && r.trend && r.trend.length >= 3 ? cap1(changeText(r.change)) : "Heaviest so far",
        el("span", { class: "gr-max" }, r.e1rm != null && r.trend && r.trend.length >= 3 ? `≈ ${fmt(r.e1rm)} kg` : `about ${fmt(r.best)} kg`)));
      str.append(el("p", { class: "fx-note" }, rows.length ? "Holding or gaining strength while the scale drops means the cut is costing fat, not muscle."
        : "Log squat, bench press, deadlift or military press with a weight to see this."));
    }
    const keys = Object.keys(S.gym.sessions).sort().reverse().slice(0, 3);
    const recent = FX.tile("gr-recent", "Recent sessions", null, ...(keys.length ? keys.map((x) => {
      const w = (S.gym.workouts || {})[x];
      const r = FX.row(sessionLabel(S.gym.sessions[x]) + (w && w.open ? " · in progress" : ""), dayName(x), FX.btn("Edit", () => sessionSheet(x)));
      r.title = workoutSummary(w) || "No exercises logged";
      r.dataset.key = `recent:${x}`;
      return r;
    }) : [el("p", { class: "fx-note" }, "No sessions yet.")]));
    const measure = co ? FX.tile("gr-measure", "Measurements", el("span", { class: "fx-aside" }, "Shoulders ÷ waist, golden ratio 1.618"), waistRow(co), shapeCard(co)) : null;
    return [FX.head("Progress", null, null, FX.btn("Log weigh-in", weighSheet, "primary")),
      FX.page("gr", bodyStat(co, true), rate, goalStat(d, true), liftStat(co),
        el("div", { class: "gr-main" }, weight,
          FX.tile("gr-weeks", `Sessions per week · goal ${d ? d.visits.goal : S.gym.goal}`, null, weekBars(d, 8))),
        el("div", { class: "gr-side" }, str, recent, measure))];
  }

  // "gym" has the phone tab's id: the nav's Gym → Overview entry and every "Open Gym" button open it,
  // and the phone never loads this file
  PC.page({ id: "gym", title: "Overview", group: "Gym", order: 10, icon: "gym", hidden: true, draw: drawOverview });
  PC.page({ id: "gym-plan", title: "Plan", group: "Gym", order: 20, icon: "calendar", draw: drawPlan });
  PC.page({ id: "gym-progress", title: "Progress", group: "Gym", order: 30, icon: "chart", draw: drawProgress });
})();
