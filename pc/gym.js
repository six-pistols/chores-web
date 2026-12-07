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

  // the scale's extras: body fat as a 7-reading trend, resting pulse vs usual; or the way to connect the scale
  function bodyLine(d) {
    const bits = [];
    if (d.bodyfat.avg != null) bits.push(`Body fat ~${fmt(d.bodyfat.avg)}% (7-reading avg${d.bodyfat.change != null
      ? `, ${d.bodyfat.change > 0 ? "+" : d.bodyfat.change < 0 ? "−" : "±"}${fmt(Math.abs(d.bodyfat.change))}` : ""})`);
    if (d.pulse.avg != null) bits.push(`resting pulse ${d.pulse.avg}${d.pulse.base != null ? ` (usual ${d.pulse.base})` : ""}`);
    return el("div", { class: "co-body" },
      el("small", {}, bits.length ? bits.join(" · ") + (d.bodyfat.avg != null ? ". Single readings are noisy; watch the trend." : "")
        : "Weigh-ins from your BodyCare scale can arrive by themselves."),
      el("button", { class: "linkish", onclick: scaleSheet }, d.health && d.health.connected ? "Scale setup" : "Connect your scale"));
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
    if (e.status === G.DONE) b = ["Undo", "ghost", () => {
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

  // ---------------------------------------------------------------- three pages under Gym in the side rail
  function head(sub, title) {
    const t0 = today(), mon = L.mondayOf(t0);
    const n = L.weekCount(S.gym, mon), st = L.streak(S.gym, t0);
    const h = header(title, `${sub}  ·  ${n} of ${S.gym.goal} this week${st ? ` · ${st} week${st === 1 ? "" : "s"} in a row` : ""}`);
    h.classList.add("ch-head");
    h.insertBefore(el("button", { class: "ghost sm gy-routine-btn", onclick: routineSheet }, "Your routine"), h.querySelector("button.icon"));
    return h;
  }
  const wrap = (cls, ...kids) => el("section", { class: "card wide full gy-wrap" }, el("div", { class: `gy fgrid gy-pg ${cls}` }, ...kids));

  // ---------------------------------------------------------------- Overview: how is it going, what do I do
  function stat(label, value, unit, st, sub, extra) {
    return el("section", { class: "card gx-tile gv-stat" },
      el("div", { class: "gx-tile-top" }, el("p", { class: "caps" }, label), st),
      el("div", { class: "gx-n" }, el("b", {}, value), unit ? el("small", {}, unit) : null),
      sub ? el("p", { class: "co-why" }, sub) : null, extra || null);
  }
  function stats(d, co) {
    const wk = d && d.tiles.find((t) => t.id === "week");
    const week = wk ? stat("This week", wk.value, wk.unit, wk.status ? chip(wk.status.word, wk.status.tone) : null, wk.verdict,
      el("div", { class: "gx-dots" }, ...wk.evidence.days.map((x) => el("span", { class: `gx-d d-${x.status} ${x.today ? "today" : ""}`, title: x.status },
        el("i"), el("small", {}, x.label))))) : stat("This week", "…");
    let streak = stat("Last 4 weeks", "…");
    if (d) {
      const full = d.visits.weeks.filter((w) => !w.partial).slice(-4);
      const hit = full.filter((w) => w.visits >= d.visits.goal).length;
      const avg = full.length ? full.reduce((a, w) => a + w.visits, 0) / full.length : 0;
      streak = stat("Last 4 weeks", full.length ? `${hit} / ${full.length}` : "—", "weeks on goal",
        full.length ? chip(hit >= Math.ceil(full.length * .75) ? "Consistent" : hit ? "Patchy" : "Off track",
          hit >= Math.ceil(full.length * .75) ? "ok" : "warn") : null,
        full.length ? `About ${fmt(avg)} visit${avg === 1 ? "" : "s"} a week; the goal is ${d.visits.goal}.` : "Shows after your first full week.");
    }
    let body = stat("Body weight", "…"), str = stat("Strength", "…");
    if (co) {
      const p = co.pace;
      body = stat(`Body weight → ${fmt(co.goal_kg)} kg`, p.latest != null ? fmt(p.latest) : "—", "kg",
        p.verdict !== "none" && p.verdict !== "early" ? chip(p.title, p.tone) : null,
        p.latest == null ? "Weigh in to start." : p.to_go > 0 ? `${fmt(p.to_go)} kg to go. ${p.text}` : p.text);
      const logged = co.strength.filter((r) => r.logged && r.ratio != null);
      const hit = logged.filter((r) => r.reached).length;
      const close = logged.filter((r) => !r.reached).sort((a, b) => b.pct - a.pct)[0];
      str = stat("Strength for your size", logged.length ? `${hit} / ${co.strength.length}` : "—", "lifts at target",
        co.ups && co.ups.length ? chip(`${co.ups.length} going up`, "ok") : null,
        !logged.length ? "Log squat, bench, deadlift or overhead press with a weight to see this."
          : close ? `Closest next: ${close.label}, about ${Math.ceil(close.need)} kg to go.` : "Every logged lift is at target.");
    }
    return el("div", { class: "gv-stats" }, week, streak, body, str);
  }

  // what to do, in order: this week's visits, a weigh-in, the waist, the coach's flags and notes
  function todo(d, co) {
    const items = [];
    const add = (iconName, title, sub, button) => items.push(el("div", { class: "gv-item" },
      el("span", { class: "gv-ic" }, ic(iconName)), el("div", { class: "grow" }, el("b", {}, title), sub ? el("small", {}, sub) : null), button || null));
    const wk = d && d.tiles.find((t) => t.id === "week");
    if (wk && wk.need) add("calendar", wk.verdict, wk.why, el("button", { class: "ghost sm", onclick: () => PC.go("gym-plan") }, "Open plan"));
    const ws = L.weighStatus(S.gym, today());
    if (ws.due) add("body", "Weigh in", "One weigh-in a week is all the coach needs.", el("button", { class: "primary sm", onclick: weighSheet }, "Weigh in"));
    if (co && co.waist && co.waist.due) add("target", "Measure your waist", "Around the belly button, relaxed. Save it on Progress.",
      el("button", { class: "ghost sm", onclick: () => PC.go("gym-progress") }, "Open Progress"));
    if (co && co.shape && co.shape.due) add("body", "Measure your shoulders", co.shape.shoulders == null
      ? "Once, for the golden-ratio check (shoulders 1.618× your waist)." : "Monthly check for the golden ratio.",
      el("button", { class: "ghost sm", onclick: () => PC.go("gym-progress") }, "Open Progress"));
    if (co && co.easy.active) add("hold", `Easy week until ${shortDate(co.easy.until)}`, "Same lifts, about 15% lighter.");
    if (co && co.cut.active) add("alert", "Slow the cut", "Eat a bit more this week; loads hold.");
    if (co) for (const n of co.note) add("spark", n, null);
    if (!items.length) add("check", "Nothing to do right now", "Follow the next session below.");
    return el("section", { class: "card gv-todo" }, ...items);
  }

  function drawOverview() {
    const d = fetched("insights.gym");
    const co = fetched("coach.page");
    return [head("How is it going, and what do I need to do?", "Gym"), wrap("gy-overview",
      el("div", { class: "gv-top" }, stats(d, co)),
      panel("todo", "To do", null, todo(d, co)),
      panel("nextup", "Next session", null, co ? el("section", { class: "card co gv-next" }, nextCol(co)) : el("section", { class: "card skel-t" })),
      panel("progress", "Visits per week", el("button", { class: "ghost sm", onclick: () => PC.go("gym-progress") }, "All progress"), visitsCard(d)))];
  }

  function drawPlan() {
    const t0 = today(), mon = L.mondayOf(t0), n = L.weekCount(S.gym, mon);
    const labels = gymLabels(14);
    const d = fetched("insights.gym");
    const plan = el("section", { class: "card gy-plan-c" }, ...[0, 7].map((off) => {
      const wk = gymWeek(L.addDays(mon, off));
      return el("div", { class: "gy-wkrow" },
        el("p", { class: "gy-wk caps" }, off ? "Next week" : "This week", el("small", {}, off ? "" : `${n} of ${S.gym.goal}`)),
        el("div", { class: "gy-row" }, ...wk.map((e) => dayCell(e, t0, labels))));
    }));
    return [head("Which days do I go?", "Gym plan"), wrap("gy-planpg",
      panel("plan", "Plan", el("span", { class: "ch-side" }, "Skip or add a day; the rest follows"), plan),
      panel("prog", "Program", el("span", { class: "ch-side" }, "Switch any time; your history stays"), programCard()),
      panel("days", "Which days work", legend([["s-plan", "Planned"], ["s-done", "Went"]]), whichDays(d)))];
  }

  // Training program: the coach's system (default) or the original sessions from the old app (L.PROGRAMS)
  function programCard() {
    const cur = S.gym.program in L.PROGRAMS ? S.gym.program : "coach";
    const co = fetched("coach.page");
    const box = el("section", { class: "card gy-prog" });
    const split = S.gym.splits.map((sp) => {
      const names = L.sessionNames({ ...S.gym, program: cur }, sp, today());
      return el("div", { class: "gy-prog-sp" }, el("b", {}, sp.name), el("small", {}, names.join(" · ") || "Your own choice"),
        L.primer({ ...S.gym, program: cur }, sp) ? el("small", { class: "gy-prog-pr" }, "Primer: " + L.primer({ ...S.gym, program: cur }, sp)) : null);
    });
    box.append(el("div", { class: "gy-prog-pick" }, ...Object.entries(L.PROGRAMS).map(([id, p]) =>
      el("button", { class: id === cur ? "primary sm" : "ghost sm", "aria-pressed": String(id === cur),
        onclick: () => id !== cur && PC.act("coach.program", { program: id }) }, p.name))),
      el("p", { class: "muted gy-prog-why" }, cur === "coach"
        ? "Big lift first, accessories alternate A / B, extra lateral raises, a jump primer on 2 days."
        : "Your original sessions from the old app: 6 exercises, no rotation."),
      ...split,
      co && co.habits && co.habits.length ? el("div", { class: "gy-prog-hab" }, el("p", { class: "caps" }, "Every week"),
        ...co.habits.map((h) => el("small", {}, "• " + h))) : null);
    return box;
  }

  function drawProgress() {
    const d = fetched("insights.gym");
    const co = fetched("coach.page");
    const body = co ? el("section", { class: "card co gv-col" }, weightCol(co), el("div", { class: "co-checks" }, bodyLine(co), waistRow(co)))
      : el("section", { class: "card skel-t" });
    const str = co ? el("section", { class: "card co gv-col" }, strengthCol(co)) : el("section", { class: "card skel-t" });
    const shp = co && co.shape ? el("section", { class: "card co gv-col" }, shapeCard(co)) : el("section", { class: "card skel-t" });
    return [head("Am I getting stronger and closer to my goal?", "Gym progress"), wrap("gy-progpg",
      panel("body", "Body", null, body),
      panel("str", "Strength", null, str),
      panel("shape", "Shape: shoulders ÷ waist", el("span", { class: "ch-side" }, "Golden ratio 1.618"), shp),
      panel("progress", "Visits per week", null, visitsCard(d)),
      panel("recent", "Recent sessions", null, recent()))];
  }

  // "gym" has the phone tab's id: the nav's Gym → Overview entry and every "Open Gym" button open it,
  // and the phone never loads this file
  PC.page({ id: "gym", title: "Overview", group: "Gym", order: 10, icon: "gym", hidden: true, draw: drawOverview });
  PC.page({ id: "gym-plan", title: "Plan", group: "Gym", order: 20, icon: "calendar", draw: drawPlan });
  PC.page({ id: "gym-progress", title: "Progress", group: "Gym", order: 30, icon: "chart", draw: drawProgress });
})();
