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
    const input = el("input", { type: "text", inputmode: "decimal", value: w.latest != null ? fmt(w.latest) : "", placeholder: "92", "aria-label": "Waist in cm" });
    const sub = el("small", {}, (w.cue || "Around the belly button, relaxed.") + (w.latest ? ` Last ${fmt(w.latest)} cm, ${shortDate(w.date)}.` : ""));
    let warned = null;      // coach spec §11: more than 3 cm off the last reading -> check the tape first (he can keep it)
    const save = () => {
      const cm = Number(String(input.value).replace(",", "."));
      if (w.latest != null && cm > 0 && Math.abs(cm - w.latest) > (w.big || 3) && warned !== cm) {
        warned = cm; sub.textContent = `That's a big change from ${fmt(w.latest)} cm. Check the tape and save again?`; return;
      }
      coachAct("coach.waist", { cm: input.value });
    };
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") save(); });
    return el("div", { class: "co-waist due" },
      el("div", { class: "grow" }, el("b", {}, w.text || "Measure your waist"), sub),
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
    const close = sheet("Connect your scale", "BodyCare → Fitdays+ → Apple Health → a daily Shortcut → Rhythm", body,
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
    else if (e.status === G.DONE) b = ["Edit", "ghost", () => sessionSheet(x)];      // Lucas: edit, not undo; removing the visit lives in the sheet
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
  // Lucas (2026-12-09): "2 / 4" already sits in the Coach card, so the first tile is the work done: kg lifted this week
  // (weight × reps over every logged set; one-arm moves count both sides) against last week up to the same weekday
  function volumeStat() {
    const t0 = today(), mon = L.mondayOf(t0), lastMon = L.addDays(mon, -7), lastCut = L.addDays(t0, -7);
    const sum = (from, to) => Object.entries(S.gym.workouts || {}).filter(([iso]) => iso >= from && iso <= to).reduce((acc, [, w]) =>
      acc + (w.exercises || []).reduce((a2, e) => a2 + (e.sets || []).reduce((a3, x) =>
        a3 + (Number(x.kg) || 0) * (Number(x.reps) || 0) * (L.isOneArm && L.isOneArm(e.name) ? 2 : 1), 0), 0), 0);
    const now = Math.round(sum(mon, t0)), then = Math.round(sum(lastMon, lastCut));
    const k = (v) => v.toLocaleString("en-US");
    if (!now && !then) return FX.stat("Lifted this week", "0", "kg", "Log your sets and the total shows here.");
    const diff = then ? Math.round(((now - then) / then) * 100) : null;
    const sub = then ? el("span", {}, el("span", { class: diff >= 0 ? "okc" : "" }, `${diff >= 0 ? "+" : "−"}${Math.abs(diff)}%`), ` vs ${k(then)} kg by this day last week`)
      : "Nothing logged by this day last week";
    return FX.stat("Lifted this week", k(now), "kg", sub);
  }
  // Lucas (2026-12-09): the Adonis index as a ring: shoulders ÷ waist against the golden ratio 1.618 (coach.page shape)
  function adonisStat(co) {
    if (!co || !co.shape) return FX.stat("Adonis index", "…");
    const sh = co.shape, has = sh.ratio != null;
    const ring = el("div", { class: "gv-ringbox gv-ad-ring" }, ringSvg(has ? sh.pct : 0), el("b", {}, has ? `${Math.round(sh.pct * 100)}%` : "?"));
    const t = el("section", { class: "card fx-tile fx-stat gv-adonis" }, FX.label("Adonis index", null, has && sh.ratio >= sh.target ? "accent" : ""));
    if (has) {
      t.append(el("div", { class: "gv-ad" }, ring, el("div", { class: "grow" },
        el("div", { class: "fx-val" }, el("b", {}, sh.ratio.toFixed(2)), el("small", {}, `of ${sh.target}`)),
        el("p", { class: "fx-sub" }, `Shoulders ${fmt(sh.shoulders)} ÷ waist ${fmt(sh.waist)} cm`
          + (sh.ratio < sh.target && sh.waist_for ? ` · 1.618 at a ${fmt(sh.waist_for)} cm waist` : "")))));
      return t;
    }
    const input = el("input", { type: "text", inputmode: "decimal", placeholder: "120", "aria-label": "Shoulders in cm" });
    const save = () => input.value.trim() && coachAct("coach.shoulders", { cm: input.value });
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") save(); });
    t.append(el("div", { class: "gv-ad" }, ring, el("div", { class: "grow" },
      el("p", { class: "fx-sub gv-ad-ask" }, `Shoulders ÷ waist${sh.waist ? ` (${fmt(sh.waist)} cm)` : ""}, aiming for 1.618`),
      el("div", { class: "gv-ad-in" }, el("span", { class: "co-in" }, input, el("span", { class: "gx-unit" }, "cm")), FX.btn("Save shoulders", save)))));
    return t;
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
    const want = g.includes("legs") ? "legpress" : g.includes("chest") ? "chestpress" : g.includes("shoulders") ? "ohp" : null;
    const r = rows.find((x) => x.key === want) || [...rows].sort((x, y) => (y.change || 0) - (x.change || 0))[0];
    const name = cap1(r.name || r.label);
    if (r.e1rm == null || !r.trend || r.trend.length < 3) return FX.stat(name, `about ${fmt(r.best)} kg`, null, "heaviest so far");
    return FX.stat(`${name} · est. max`, `≈ ${fmt(r.e1rm)} kg`, null, cap1(changeText(r.change)));
  }

  // Lucas (2026-12-09): the newest best itself is the headline, the 30-day count under it
  function bestsStat(co) {
    if (!co || !co.stats) return FX.stat("Latest best", "…");
    const st = co.stats, b = (st.best_list || []).filter((x) => x && x.name)[0];
    if (!b) return FX.stat("Latest best", "—", null, "Beat a weight or reps from last time and it shows here.");
    const when = b.date ? (b.date === today() ? "today" : `${L.NAMES[L.weekday(b.date)]} ${Number(b.date.slice(8))}`) : "";
    return FX.stat("Latest best", `${b.kg != null ? fmt(b.kg) + " kg" : "BW"}${b.reps ? ` × ${b.reps}` : ""}`, null,
      [b.name, when, st.bests30 ? `${st.bests30} new best${st.bests30 === 1 ? "" : "s"} in 30 days` : null].filter(Boolean).join(" · "), "accent");
  }
  // coach: on a cut, strength for your size going up while the weight drops is the real win
  function sizeStat(co) {
    const ls = (co && co.stats && co.stats.lifts) || [];
    if (!co) return FX.stat("Strength for your size", "…");
    if (!ls.length) return liftStat(co);
    const ups = ls.filter((x) => x.change > 0).sort((a, b) => b.change - a.change);
    const r = ups[0] || [...ls].sort((a, b) => (b.pct || 0) - (a.pct || 0))[0];
    const bw = co.pace && co.pace.latest;
    const sub = [(bw && r.best != null && Math.abs(r.best / bw - r.ratio) < 0.02 ? `${fmt(r.best)} kg ÷ ${fmt(bw)} kg body weight` : `Est. max ${fmt(r.e1rm)} kg${bw ? ` ÷ ${fmt(bw)} kg body weight` : ""}`), r.change ? `${r.change > 0 ? "+" : "−"}${fmt(Math.abs(r.change))} kg in 8 wks` : null, r.target ? `goal ${r.target}×` : null].filter(Boolean).join(" · ");
    const t = FX.stat(`${r.label} vs body weight`, `${Number(r.ratio).toFixed(2)}×`, "your weight", sub);
    if (r.pct != null) t.append(el("div", { class: "gv-prog", title: `${Math.round(r.pct * 100)}% of the way to ${r.target}× bodyweight` }, el("i", { style: `width:${Math.max(2, Math.min(100, r.pct * 100))}%` })));
    return t;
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
    const nextCh = (co.changes && co.changes.changes || []).filter((c) => c.scope === "next"), used = new Set();
    for (const x of n.items) {
      // Lucas (2026-12-09): the rep aim instead of the range; upped in mint with ↑, last time in grey to its right
      const effort = x.day ? `${x.day} day` : toFail(x) ? "last set to failure" : "stop 1–2 reps short";
      const ls = L.lastSets ? L.lastSets(S.gym, x.name, L.addDays(today(), 1)) : null;
      const top = ls && ls.sets && ls.sets.length ? ls.sets.reduce((a, b) => (Number(b.kg) || 0) > (Number(a.kg) || 0) ? b : a) : null;
      const oldR = top && top.reps != null ? Number(top.reps) : null, aim = x.rep_goal != null ? Number(x.rep_goal) : null;
      const upR = aim != null && (x.trend === "reps" || (oldR != null && aim > oldR && Number(x.target) === Number(top.kg)));
      const sub = aim == null ? [range(x.range), effort].filter(Boolean).join(" · ")
        : el("span", { class: "gv-reps" }, x.target != null && x.kind !== "new" ? [targetDelta(x), el("span", { class: "gv-x" }, "×")] : null,
          el("span", { class: `gv-rnew ${upR ? "up" : ""}` }, upR ? el("i", {}, "↑") : null, `${aim} reps`),
          oldR != null && oldR !== aim ? el("span", { class: "gv-told" }, String(oldR)) : null, ` · ${effort}`);
      // Lucas (2026-12-09): weight and reps together under the name; the pill only when there's no weight yet
      // the coach's reason sits on the right when this lift changed (Lucas, 2026-12-09)
      const why = nextCh.find((c) => c.lift && c.lift.toLowerCase() === x.name.toLowerCase());
      if (why) used.add(why);
      const r = FX.row(x.name, sub, why ? el("p", { class: `gv-why k-${why.kind}` }, why.why)
        : x.kind === "new" || x.target == null ? FX.pill(x.kind === "bodyweight" ? "bodyweight" : `find your ${x.range ? x.range[0] : ""}-rep weight`) : null);
      r.classList.add("gv-ex");
      r.title = [x.aim, x.kind !== "new" ? x.last : "", x.rest].filter(Boolean).join("\n");
      r.dataset.key = `ex:${x.name}`;
      t.append(r);
    }
    if (n.finisher) t.append(FX.row("Finisher", `Stairmaster ${low1(co.finisher.zone || "level 6 → 100 kcal")} · ${co.finisher.done} of ${co.finisher.goal} this week`));
    if (n.finisher) t.lastChild.classList.add("gv-fin");
    // what the coach changed for this session, and why (Lucas, 2026-12-09: the card's spare room explains the plan)
    const ch = nextCh.filter((c) => !used.has(c));       // the ones not already beside their lift
    if (ch.length) t.append(el("div", { class: "gv-nchanges" }, el("p", { class: "fx-label" }, "What changes this time"),
      ...ch.map((c) => el("div", { class: `gv-nrow gv-ch k-${c.kind}` }, changeIcon(c), el("p", {}, el("b", {}, c.what), el("span", {}, c.why))))));
    return t;
  }

  // Lucas (2026-12-09): today's target in mint with ↑ on what goes up, last time in grey beside it
  function targetDelta(x) {
    const ls = L.lastSets ? L.lastSets(S.gym, x.name, L.addDays(today(), 1)) : null;
    const sets = ls && ls.sets && ls.sets.length ? ls.sets : null;
    const top = sets ? sets.reduce((a, b) => (Number(b.kg) || 0) > (Number(a.kg) || 0) ? b : a) : null;
    const oldKg = top && top.kg != null ? Number(top.kg) : null, oldReps = top && top.reps != null ? Number(top.reps) : null;
    const up = x.trend === "weight" || (oldKg != null && x.target > oldKg), upR = x.trend === "reps";
    const down = oldKg != null && x.target < oldKg;
    const reps = x.rep_goal != null ? x.rep_goal : x.range ? x.range[0] : null;
    const now = el("span", { class: `gv-tnew ${up && !down ? "up" : down ? "down" : ""}` }, up && !down ? el("i", {}, "↑") : down ? el("i", {}, "↓") : null, `${fmt(x.target)} kg`);
    const same = oldKg === Number(x.target) && (reps == null || oldReps === reps);
    const was = oldKg != null && oldKg !== Number(x.target) ? el("span", { class: "gv-told" }, `${fmt(oldKg)} kg`) : null;
    return el("span", { class: "gv-tgt", title: x.last || "" }, now, was);
  }

  // ---- last week fell short: why, in one press (busy = catch up, sick / sore = ease back in)
  function whyTile() {
    const sw = L.shortWeek(S.gym, today()), td = today();
    // asked once at the start of the week, one row per missed session (Lucas, 2026-12-09): gone once every missed
    // session has an answer, or once this week has a session
    if (!sw || sw.answered || (S.gym.done || []).some((x) => x >= L.mondayOf(td) && x < td)) return null;
    const set = (i, w) => changeGym((g) => L.gymActions.setShortWhy(g, sw.week, sw.whys[i] === w ? null : w, i, sw.missed), "Noted.");
    const rows = sw.whys.map((cur, i) => el("div", { class: "fx-why-row" },
      el("span", { class: "fx-note" }, sw.missed > 1 ? `Missed session ${i + 1}` : "Missed session"),
      el("div", { class: "fx-seg" }, ...L.WHYS.map((w) => el("button", { class: cur === w ? "on" : "", "aria-pressed": String(cur === w),
        onclick: () => set(i, w) }, L.WHY_LABEL[w])))));
    return FX.tile("gv-why", `Last week · ${sw.count} of ${sw.goal}`, null, ...rows,
      el("p", { class: "fx-note" }, "Busy: the next session catches up. Sick or something hurt: your first session back is easy."));
  }

  // ---- the coach's note and what it is waiting for (a weigh-in, a measurement)
  function coachTile(co) {
    if (!co) return null;
    const ch = co.changes && co.changes.changes ? co.changes : null;
    const t = FX.tile("gv-coach", co.coach_name || "Coach C", ch ? FX.btn("See the plan", () => PC.go("gym-plan")) : null);
    if (ch && ch.headline) t.append(el("h3", { class: "gv-head" }, ch.headline));
    // coach (2026-12-09): after a run of Tired check-ins it asks what's going on; one click answers (coach.answer)
    const ask = co.ask;
    if (ask && ask.id && !askedHere.has(ask.id)) t.append(el("div", { class: "gv-ask" }, el("b", {}, ask.question),
      el("div", { class: "gv-ask-a" }, ...ask.answers.map((x) => FX.btn(x.label, async () => {
        askedHere.add(ask.id);
        const out = await coachAct("coach.answer", { id: ask.id, answer: x.id });
        toast((out && (out.say || out.text)) || "Noted.");
      })))));
    if (co.easy.active) t.append(FX.row(`Easy week until ${shortDate(co.easy.until)}`, "Same weights, half the sets."));
    if (co.cut.active) t.append(FX.row("Slow the cut", "Eat a bit more this week; loads hold."));
    // each note: an icon for its subject, the headline bold, the advice after it quieter (split at the first ; or :)
    const topic = (x) => /^\s*(weigh|body)|kg|portion|eat/i.test(x) && !/^\s*step/i.test(x) ? "scale" : /step|walk/i.test(x) ? "person" : /sleep|bed/i.test(x) ? "moon" : /week|session|sunday/i.test(x) ? "calendar" : "gym";
    // Lucas (2026-12-09): steps and weight have their own tiles, so the Coach card leaves them out
    // the coach's changes first (why the plan moves), then the week count
    if (ch) for (const c of ch.changes.filter((x) => x.scope === "week").slice(0, 3)) t.append(el("div", { class: `gv-nrow gv-ch k-${c.kind}` }, changeIcon(c),
      el("p", {}, el("b", {}, c.short || c.what), el("span", {}, c.why))));
    // coach (2026-12-09): patterns it found in his data (a sliding lift, skipped weekdays, rest-day steps…), ranked, max 4 (2 warnings + 2 wins)
    for (const p of (co.patterns || []).slice(0, 4)) t.append(patternRow(p));
    for (const line of co.note.filter((x) => !/^\s*(steps|weight)\b/i.test(x))) {
      const m = /^(.*?)([;:])\s*(.+)$/.exec(line);
      t.append(el("div", { class: "gv-nrow" }, el("span", { class: "gv-ni" }, icon(topic(line))),
        el("p", {}, el("b", {}, m ? m[1] : line), m ? el("span", {}, m[3].charAt(0).toUpperCase() + m[3].slice(1)) : null)));
    }
    if (L.weighStatus(S.gym, today()).due) t.append(FX.row("Weigh-in due", null, FX.btn("Log weigh-in", weighSheet, "primary sm")));
    if ((co.waist && co.waist.due) || (co.shape && co.shape.due)) t.append(FX.row(co.waist && co.waist.due ? "Measure your waist" : "Measure your shoulders", null,
      FX.btn("Open Progress", () => PC.go("gym-progress"))));
    return t.children.length > 1 ? t : null;
  }

  // a change's kind as a small round mark: ↑ mint (heavier / more reps), ↓ amber (pull back, easy week), eye (watching), + (added)
  // Lucas (2026-12-09): a change that isn't about a lift gets an icon for its subject (finisher, steps, sleep, food…),
  // tinted by its kind; lift changes keep the ↑ / ↓ marks
  function changeIcon(c) {
    const txt = `${c.what || ""} ${c.short || ""}`, cls = { up: "up", reps: "up", deload: "back", back: "back", watch: "watch" }[c.kind] || "add";
    const topic = c.lift ? null : /finisher|kcal|interval|burst|stairmaster|cardio/i.test(txt) ? "flame" : /step|walk/i.test(txt) ? "walk"
      : /sleep|bed/i.test(txt) ? "moon" : /weigh|eat|food|portion|calorie/i.test(txt) ? "scale" : /stretch|mobility/i.test(txt) ? "stretch"
      : /rest\b|easy|deload|half the sets/i.test(txt) ? "clock" : /session|week|day/i.test(txt) ? "calendar" : null;
    // Lucas (2026-12-09): a change made because something is off (weight stalled, a lift stuck) reads as a warning: amber "!"
    if (!c.lift && /stall|stuck|slow|behind|drop|declin|missed|too (fast|slow)|not moving/i.test(c.why || "")) return el("span", { class: "gv-ki back ico", "aria-hidden": "true" }, icon("alert"));
    return topic ? el("span", { class: `gv-ki ${cls} ico`, "aria-hidden": "true" }, icon(topic)) : kindIcon(c.kind);
  }
  // a pattern the coach found: subject icon tinted by kind (up = mint win, down / watch = amber); "ok" = one calm mint line
  function patternRow(p) {
    if (p.kind === "ok") return el("p", { class: "gv-ok" }, p.what);
    const cls = { up: "up", down: "back", watch: "watch", tip: "watch" }[p.kind] || "add";
    const ic = p.topic === "lift" ? kindIcon(p.kind === "down" ? "back" : p.kind)
      : el("span", { class: `gv-ki ${cls} ico`, "aria-hidden": "true" }, icon({ schedule: "calendar", steps: "walk", checkin: "person", cardio: "flame", weight: "scale", food: "scale", sleep: "moon" }[p.topic] || "gym"));
    return el("div", { class: `gv-nrow gv-ch gv-pat k-${p.kind}` }, ic, el("p", {}, el("b", {}, p.what), p.why ? el("span", {}, p.why) : null));
  }
  function kindIcon(kind) {
    const map = { up: ["↑", "up"], reps: ["↑", "up"], deload: ["↓", "back"], back: ["↓", "back"], watch: ["◉", "watch"], add: ["+", "add"], volume: ["+", "add"], cycle: ["⟳", "cyc"], hold: ["=", "hold"] };
    const [ch, cls] = map[kind] || ["•", "hold"];
    if (ch === "↑" || ch === "↓") return el("span", { class: `gv-ki ${cls} ico`, "aria-hidden": "true" }, icon(ch === "↑" ? "arrowup" : "arrowdown"));
    return el("span", { class: `gv-ki ${cls}`, "aria-hidden": "true" }, ch);
  }

  // ---- Apple Health (chores_coach steps / sleep / pulse): steps and sleep as a 7-day average against the goal with
  // a dot a day, resting pulse against your usual. Nothing without data; coloured only when it needs a look.
  function healthTile(co) {
    const h = (co && co.habit_data) || {}, pl = co && co.pulse, rows = [];
    const dots = (list) => el("span", { class: "gv-hd" }, ...list.map(([cls, title]) => el("i", { class: cls, title })));
    const hm = (v) => { const m = Math.round(v * 60); return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`; };
    if (h.steps) rows.push(stepsBlock(h.steps));
    // without a Watch: time in bed from the iPhone's Sleep Focus, labelled "In bed" (an upper bound, never "sleep")
    if (h.sleep) rows.push(FX.row(h.sleep.label || "Sleep", h.sleep.text + (h.sleep.short ? ` · ${h.sleep.short} short night${h.sleep.short === 1 ? "" : "s"}` : ""),
      dots(h.sleep.nights.map((x) => [x.hours == null ? "none" : x.short ? "short" : !h.sleep.bed && x.hours >= h.sleep.goal ? "on" : "",
        `${x.label}: ${x.hours == null ? "no data" : hm(x.hours)}`]))));
    if (pl && pl.avg != null) rows.push(FX.row("Resting pulse",
      el("span", { class: pl.high ? "warnc" : "" }, `${pl.avg} bpm${pl.base != null ? ` · usual ${pl.base}` : ""}`)));
    return rows.length ? FX.tile("gv-health", rows.length === 1 && h.steps ? "Steps" : "Health", null, ...rows) : null;
  }

  // steps (Apple Fitness feel): a ring for the 7-day average against this week's target, today beside it,
  // then a bar a day with the target as a line; mint = target met
  const fmtK = (v) => (v >= 1000 ? `${(v / 1000).toFixed(v >= 10000 ? 0 : 1)}k` : String(v));
  function ringSvg(pct, size, lap) {
    const NS = "http://www.w3.org/2000/svg", r = 21, C = 2 * Math.PI * r, v = Math.max(0, Math.min(1, Number(pct) || 0));
    const svg = document.createElementNS(NS, "svg"); svg.setAttribute("viewBox", "0 0 52 52"); svg.setAttribute("class", "gv-ring");
    svg.setAttribute("aria-hidden", "true"); if (size) svg.style.width = svg.style.height = `${size}px`;
    const mk = (cls, extra) => { const c = document.createElementNS(NS, "circle"); c.setAttribute("cx", "26"); c.setAttribute("cy", "26"); c.setAttribute("r", String(r)); c.setAttribute("class", cls); for (const k in extra) c.setAttribute(k, extra[k]); return c; };
    svg.append(mk("bg", {}), ...(v > 0 ? [mk("fg", { "stroke-dasharray": `${(C * v).toFixed(1)} ${C.toFixed(1)}`, transform: "rotate(-90 26 26)" })] : []));
    // Lucas (2026-12-09): past 100% the ring keeps going in a reward purple (a second lap, up to 200%)
    // every extra lap wraps again like an Apple ring: lap 2 purple, lap 3 pink, lap 4 purple again… the last full lap stays underneath
    const p0 = Number(pct) || 0;
    if (lap && p0 > 1) {
      svg.classList.add("lap");
      const laps = Math.floor(p0), part = p0 - laps, cls = (n) => (n % 2 === 0 ? "over" : "over2");   // n = lap number from 2
      if (laps >= 2) svg.append(mk(cls(laps), { "stroke-dasharray": `${C.toFixed(1)} 0` }));
      if (part > 0.001) svg.append(mk(cls(laps + 1), { "stroke-dasharray": `${(C * part).toFixed(1)} ${C.toFixed(1)}`, transform: "rotate(-90 26 26)" }));
    }
    return svg;
  }
  // coach (2026-12-09): how much walking is left today, on this week's target (L.stepsNudge; null before 15:00)
  function nudgeLine(s, tgt) {
    const n = s.today != null && L.stepsNudge ? L.stepsNudge(Number(s.today), Number(tgt), ((h) => (h < 2 ? h + 24 : h))(new Date().getHours())) : null;
    return n ? el("p", { class: `gv-nudge ${n.kind}` }, n.text, s.as_of ? el("small", {}, ` · as of ${s.as_of}`) : null) : null;
  }
  function stepsBlock(s) {
    const tgt = s.target || s.goal || 8000, fmt = (v) => Number(v).toLocaleString("en-US");
    const days = [...(s.days || []).map((x) => ({ label: x.label.slice(0, 1), tip: x.label, v: x.steps, met: x.steps != null && x.steps >= tgt }))];
    if (s.today != null) days.push({ label: "Today", tip: "Today so far", v: s.today, met: s.today >= tgt, now: true });
    const top = Math.max(tgt, ...days.map((x) => x.v || 0)) * 1.08;
    // Lucas (2026-12-09): the ring and today's steps big beside it; hover a day's bar to see that day instead
    const pct = (v) => (v == null ? 0 : v / tgt);
    const ringBox = el("div", { class: "gv-ringbox" }), big = el("b", {}), unit = el("small", {}), sub = el("small", { class: "gv-sub" });
    const show = (x) => {
      ringBox.replaceChildren(ringSvg(pct(x.v), null, true), el("b", {}, x.v == null ? "–" : `${Math.round(Math.min(pct(x.v), 9.99) * 100)}%`));
      big.textContent = x.v == null ? "–" : fmt(x.v);
      unit.textContent = x.now ? "steps today" : `steps · ${x.tip}`;
    };
    sub.textContent = `Average ${fmt(s.avg)} a day · target ${fmt(tgt)}${s.goal && s.goal > tgt ? ` (rising to ${fmt(s.goal)})` : ""}`;
    const home = days.find((x) => x.now) || days[days.length - 1];
    show(home);
    const block = el("div", { class: "gv-steps" },
      el("div", { class: "gv-steps-top" }, ringBox,
        el("div", { class: "grow" }, el("div", { class: "gv-big" }, big, unit), sub)),
      el("div", { class: "gv-dbars" },
        el("div", { class: "gv-dplot" },
          el("div", { class: "gv-goal", style: `bottom:${(tgt / top) * 100}%` }),
          ...days.map((x) => el("div", { class: `gv-dcol ${x.met ? "met" : ""} ${x.now ? "now" : ""}`, title: `${x.tip}: ${x.v == null ? "no data" : `${fmt(x.v)} steps`}` },
            el("small", {}, x.v == null ? "–" : fmtK(x.v)),
            el("i", { style: `height:${x.v == null ? 0 : Math.max(3, (x.v / top) * 100)}%` })))),
        el("div", { class: "gv-dx" }, ...days.map((x) => el("span", { class: x.now ? "now" : "" }, x.label)))),
      nudgeLine(s, tgt));
    block.querySelectorAll(".gv-dcol").forEach((col, k) => {
      col.addEventListener("mouseenter", () => { show(days[k]); col.classList.add("hov"); });
      col.addEventListener("mouseleave", () => { show(home); col.classList.remove("hov"); });
    });
    return block;
  }

  // ---- sessions per week: a bar a week with its count, the goal as a line; mint = goal met, this week outlined
  function weekBars(d, n) {
    if (!d) return el("div", { class: "gv-bars" });
    const ws = d.visits.weeks.slice(-n), goal = d.visits.goal, top = Math.max(goal, 1, ...ws.map((w) => w.visits)) * 1.15;
    return el("div", { class: "gv-wk" },
      el("div", { class: "gv-bars" },
        el("div", { class: "gv-goal", style: `bottom:${(goal / top) * 100}%` }, el("span", {}, `Goal ${goal}`)),
        ...ws.map((w) => el("div", { class: `gv-bar ${w.visits >= goal ? "met" : ""} ${w.partial ? "now" : ""}`,
          title: `Week of ${w.label}${w.partial ? " (so far)" : ""}: ${w.visits} of ${goal}` },
          el("span", { class: "gv-bar-box" }, el("small", { class: "gv-v" }, String(w.visits)), el("i", { style: `height:${w.visits ? (w.visits / top) * 100 : 0}%` }))))),
      el("div", { class: "gv-wx" }, ...ws.map((w) => el("span", { class: w.partial ? "now" : "" }, w.partial ? "This week" : `W${weekNo(w.iso)}`))));
  }

  // ---- which days: this week and next, a day can be skipped or added and the rest follows
  function scheduleTile(d) {
    const t0 = today(), mon = L.mondayOf(t0), labels = gymLabels(14);
    return FX.tile("gv-sched", "Schedule", d && d.days && d.days.verdict ? el("span", { class: "fx-aside", title: d.days.why }, d.days.verdict) : null,
      ...[0, 7].map((off) => el("div", { class: "gy-row" }, ...gymWeek(L.addDays(mon, off)).map((e) => dayCell(e, t0, labels)))));
  }

  // ---- the week at a glance (chores_scorecard.py, Coach C's spec 11 Dec): one verdict line, then five rows with a
  // status word each: mint = on track, neutral = watch or not scored yet, amber = off track. No numbers to grade.
  function scoreTile(co) {
    const sc = co && co.scorecard;
    if (!sc || !sc.rows) return null;
    const tone = (s) => (s === "ok" ? "ok" : s === "off" ? "warn" : "plain"), v = sc.verdict || {};
    // compact on purpose (Lucas's window, 11 Dec): the verdict and the week share one line, each row is one line
    return FX.tile("gv-score", null, null,
      el("div", { class: `gs-verdict ${v.tone || "plain"}` }, el("b", {}, v.word || ""), v.text ? el("span", {}, v.text) : null,
        el("small", {}, `This week · ${shortDate(sc.week)} – ${shortDate(sc.until)}`)),
      ...sc.rows.map((r) => el("div", { class: `gs-row ${tone(r.status)}` },
        el("b", { class: "gs-label" }, r.label),
        el("p", { class: "gs-text" }, r.text, r.sub ? el("span", { class: "gs-sub" }, ` · ${r.sub}`) : null),
        el("span", { class: `gs-word ${tone(r.status)}` }, r.word))));
  }

  // no big page title on Gym pages (Lucas, 2026-12-11): noHead hides the header, slimHead keeps only its buttons (z-figma.css)
  const noHead = (head) => { head.classList.add("fx-nohead"); return head; };
  const slimHead = (head) => { head.classList.add("fx-slimhead"); return head; };

  function drawOverview() {
    const d = fetched("insights.gym"), co = fetched("coach.page");
    return [noHead(FX.head("Gym")), FX.page("gv",
      adonisStat(co), bestsStat(co), bodyStat(co), sizeStat(co),
      el("div", { class: "gv-main" }, nextTile(co), scheduleTile(d)),
      el("div", { class: "gv-side" }, scoreTile(co), whyTile(), coachTile(co), healthTile(co)))];   // sessions per week lives on Progress (Lucas)
  }

  // ---------------------------------------------------------------- Plan: the routine, day by day
  function dayColumn(sp, i, co) {
    const state = S.gym, p = L.program(state);
    const tg = (name) => (co && co.targets && co.targets[name.toLowerCase()]) || null;
    const line = (name) => {
      const t = tg(name);
      if (!t) return "";
      const reps = t.day ? (/leg press|machine chest press/i.test(name) ? "6–8 / 10–12 alternating" : "4–6 / 8–10 alternating") : `${range(t.range)}${toFail(t) ? ", last set to failure" : ""}`;
      // the assisted scale (coach spec 2026-12-10): help / bodyweight / added
      const kg = t.scale === "bodyweight" ? "bodyweight" : t.target == null ? "" : t.scale === "assist" ? `about ${fmt(t.target)} kg help`
        : t.scale === "added" ? `about +${fmt(t.target)} kg` : `about ${fmt(t.target)} kg`;
      return [reps, kg].filter(Boolean).join(" · ");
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
    // a tail entry that is a list rotates one per session (Legs: leg extension, calf raise, hanging leg raise)
    for (const x of p.tail[sp.name] || []) {
      if (Array.isArray(x)) rows.push(FX.row(x.join(" / "), "one per session, in turn"));
      else if (!fixed.includes(x)) rows.push(FX.row(x, line(x)));
    }
    if (!rows.length) rows.push(el("p", { class: "fx-note" }, "Your own choice."));
    return FX.tile("gp-day", `Day ${i + 1}`, null, el("h2", { class: "gv-h" }, sp.name), ...rows);
  }

  // Plan (Lucas, 2026-12-09): how the coach is planning (what changes and why), the routine as small cards to open
  function planTile(co) {
    const ch = co && co.changes;
    const t = FX.tile("gp-coach", "Coach's plan");
    if (!co) return t;
    if (!ch || !ch.changes) { t.append(el("p", { class: "fx-note" }, "The coach's reasoning shows here after the next restart of the Rhythm service.")); return t; }
    if (ch.headline) t.append(el("h2", { class: "gp-headline" }, ch.headline));
    const group = (scope, title) => {
      const list = ch.changes.filter((c) => c.scope === scope);
      if (!list.length) return null;
      return el("div", { class: "gp-group" }, el("p", { class: "fx-label" }, title), ...list.map((c) => el("div", { class: `gp-ch k-${c.kind}` }, changeIcon(c),
        el("div", { class: "grow" }, el("b", {}, c.what), el("p", {}, c.why)))));
    };
    const nx = co.next && co.next.name ? `Next session · ${co.next.name}${co.next.when_label ? `, ${co.next.when_label}` : ""}` : "Next session";
    const parts = [group("week", "This week"), group("next", nx)].filter(Boolean);
    t.append(...(parts.length ? parts : [el("p", { class: "fx-note" }, "No changes: same plan as last time, keep going.")]));
    return t;
  }
  // Lucas (2026-12-09): Plan & analyze. Everything the coach currently sees in his data (not only what's news),
  // warnings first, each with what to do; coach.page "analysis" (falls back to the news-only "patterns")
  function analysisTile(co) {
    if (!co) return null;
    const list = (co.analysis || co.patterns || []).filter((p) => p.kind !== "ok");
    const t = FX.tile("gp-analysis", "What the coach sees");
    if (!list.length) { t.append(el("p", { class: "gv-ok" }, "Nothing stands out: training, steps and weight are on track.")); return t; }
    const warn = list.filter((p) => p.kind !== "up"), wins = list.filter((p) => p.kind === "up");
    if (warn.length) t.append(el("div", { class: "gp-group" }, el("p", { class: "fx-label" }, "Needs a look"), ...warn.map(patternRow)));
    if (wins.length) t.append(el("div", { class: "gp-group" }, el("p", { class: "fx-label" }, "Going well"), ...wins.map(patternRow)));
    return t;
  }
  function routineCard(sp, i, co) {
    const p = L.program(S.gym);
    const fixed = sp.name in p.presets ? p.presets[sp.name] : L.sessionNames(S.gym, sp, today());
    const isNext = co && co.next && co.next.name === sp.name;
    return el("button", { class: `card fx-tile gp-rcard ${isNext ? "next" : ""}`, onclick: () => daySheet(sp, i, co) },
      el("div", { class: "gp-rtop" }, el("span", { class: "fx-label" }, `Day ${i + 1}`), isNext ? FX.pill("Next", "accent") : null),
      el("b", { class: "gp-rname" }, sp.name),
      el("small", {}, fixed.slice(0, 4).map((n) => n.replace(/\s*\(.*\)$/, "")).join(" · ")), icon("chev"));
  }
  // Lucas (2026-12-09): a day card opens every exercise with next time's weight × reps and last time's sets
  function daySheet(sp, i, co) {
    const p = L.program(S.gym), tg = (n) => (co && co.targets && co.targets[n.toLowerCase()]) || null;
    const decs = co ? decisionsOf(co).filter((d) => d.lift) : [];
    let nextNames = sp.name in p.presets ? L.sessionNames(S.gym, sp, today()) : [];
    const all = [];
    for (const n of [...(p.presets[sp.name] || []), ...((p.accessories || {})[sp.name] || []).flat(), ...((p.tail || {})[sp.name] || []).flat()]) if (!all.includes(n)) all.push(n);
    if (nextNames.length >= all.length) nextNames = [];
    const exRow = (name) => {
      const t = tg(name), d = decs.find((x) => x.lift.toLowerCase() === name.toLowerCase());
      const h = liftHistory(name)[0];
      const next = t && t.target != null ? `${fmt(t.target)} kg × ${t.rep_goal != null ? t.rep_goal : range(t.range)}` : t && t.kind === "bodyweight" ? `bodyweight × ${t.rep_goal || range(t.range)}` : "find your weight";
      return el("button", { class: "cc-ex", onclick: () => liftSheet(name) },
        el("div", { class: "cc-exn" }, el("b", {}, name, nextNames.includes(name) ? FX.pill("Next", "accent") : null), d && d.verdict ? el("small", {}, d.verdict) : null),
        el("div", { class: "cc-exc" }, el("small", {}, "Next"), el("b", { class: t && t.target != null ? "" : "mut" }, next)),
        el("div", { class: "cc-exc" }, el("small", {}, h ? `Last · ${shortDate(h.day)}` : "Last"),
          el("b", { class: h ? "" : "mut" }, h ? h.sets.map((x) => (x.reps == null ? `${fmt(Number(x.kg))} kg` : `${fmt(Number(x.kg))}×${x.reps}`)).join(", ") : "not logged")),
        icon("chev"));
    };
    const body = el("div", { class: "cc-day" },
      nextNames.length ? el("p", { class: "fx-note" }, "Next: in your next session on this day. The other accessories swap in the time after.") : null,
      ...all.map(exRow));
    const close = sheet(sp.name, `Day ${i + 1} of your routine`, body,
      el("div", { class: "row end" }, el("button", { class: "ghost", onclick: () => { close(); routineSheet(); } }, "Routine settings"),
        el("button", { class: "primary", onclick: () => close() }, "Done")));
    body.closest(".sheet").classList.add("cc-wide");
  }

  // ---------------------------------------------------------------- Coach's corner (Lucas, 2026-12-09: "details for
  // every decision and like a real coach's corner"). Main: the week's call + every decision the coach made, each opening to
  // its reasoning, the numbers behind it, the rule that fired, what else it weighed and when it's rechecked. A lift opens
  // its own view (history, next target, the decision behind the number). Side: routines, what the coach sees, habits.
  // Content: coach.page "decisions" (falls back to "changes").
  const openDec = new Set();
  ICONS.arrowup = '<path d="M12 19V5M6 11l6-6 6 6"/>'; ICONS.arrowdown = '<path d="M12 5v14M6 13l6 6 6-6"/>';
  if (!ICONS.chev) ICONS.chev = '<path d="M9.5 6l6 6-6 6"/>';
  function decisionsOf(co) {
    if (co.decisions && co.decisions.length) return co.decisions;
    return ((co.changes && co.changes.changes) || []).map((c, i) => ({ id: `ch${i}`, scope: c.scope, kind: c.kind, lift: c.lift,
      topic: c.lift ? "lift" : null, title: c.what, verdict: c.short || "", why: c.why, evidence: [], rule: "", recheck: "" }));
  }
  const TOPIC_ICON = { schedule: "calendar", steps: "walk", checkin: "person", cardio: "flame", weight: "scale", sleep: "moon", program: "gym" };
  function decIcon(d) {
    if (d.lift || d.topic === "lift") return kindIcon(d.kind);
    const cls = { up: "up", reps: "up", deload: "back", back: "back", watch: "watch" }[d.kind] || "add";
    const t = TOPIC_ICON[d.topic];
    return t ? el("span", { class: `gv-ki ${cls} ico`, "aria-hidden": "true" }, icon(t)) : changeIcon({ ...d, what: d.title });
  }
  function decisionRow(d) {
    const open = openDec.has(d.id);
    const detail = el("div", { class: "cc-detail" },
      d.why ? el("p", { class: "cc-why" }, d.why) : null,
      d.evidence && d.evidence.length ? el("div", { class: "cc-ev" }, ...d.evidence.map((e) => el("div", { class: "cc-evi" }, el("small", {}, e.label), el("b", {}, e.value)))) : null,
      d.rule ? el("p", { class: "cc-meta" }, el("span", {}, "Rule"), d.rule) : null,
      d.considered ? el("p", { class: "cc-meta" }, el("span", {}, "Also weighed"), d.considered) : null,
      d.recheck ? el("p", { class: "cc-meta" }, el("span", {}, "Rechecked"), d.recheck) : null,
      d.source ? el("p", { class: "cc-meta" }, el("span", {}, "Evidence"), /^https?:/.test(d.source) ? el("a", { href: d.source, target: "_blank", rel: "noopener" }, d.source.replace(/^https?:\/\/(www\.)?/, "").split("/")[0]) : d.source) : null,
      d.lift ? el("div", { class: "row end" }, FX.btn(`Open ${d.lift}`, () => liftSheet(d.lift))) : null);
    const row = el("div", { class: `cc-dec ${open ? "open" : ""}` },
      el("button", { class: "cc-dhead", "aria-expanded": String(open), onclick: () => {
        if (openDec.has(d.id)) openDec.delete(d.id); else openDec.add(d.id);
        row.classList.toggle("open"); row.firstChild.setAttribute("aria-expanded", String(row.classList.contains("open")));
      } }, decIcon(d), el("div", { class: "grow" }, el("b", {}, d.title), d.verdict ? el("small", {}, d.verdict) : null), icon("chev")),
      detail);
    return row;
  }
  // predictions with honest ranges (coach.page "forecast"): what, when, the range, how sure, what it's based on, what moves it
  function forecastTile(co) {
    const list = co && co.forecast;
    if (!list || !list.length) return null;
    const icon2 = (f) => (f.topic === "lift" ? kindIcon("up") : el("span", { class: "gv-ki add ico", "aria-hidden": "true" }, icon({ weight: "scale", steps: "walk", waist: "scale", shape: "person" }[f.topic] || "clock")));
    return FX.tile("cc-fc", "Forecast", el("small", { class: "fx-aside" }, "At your current pace"),
      el("div", { class: "cc-fcs" }, ...list.map((f) => el("div", { class: `cc-fci conf-${f.confidence || "low"}` },
        el("div", { class: "cc-fct" }, icon2(f), el("div", { class: "grow" }, el("small", {}, f.what), el("b", { class: f.when ? "" : "mut" }, f.when || "Not enough data yet"))),
        f.range ? el("p", { class: "cc-fr" }, f.range) : null,
        el("p", { class: "cc-fb" }, f.confidence && f.confidence !== "none" ? el("span", { class: "cc-conf" }, `${cap1(f.confidence)} confidence`) : null, f.basis ? `${f.confidence && f.confidence !== "none" ? " · " : ""}${f.basis}` : ""),
        f.if_then ? el("p", { class: "cc-fif" }, f.if_then) : null))));
  }
  // lift decisions carry their split in the title ("Bench press · Chest & triceps"); the row shows the lift alone
  const splitOf = (d) => { const m = / · (.+)$/.exec(d.title || ""); return m ? m[1] : ""; };
  const liftOnly = (d) => (d.lift ? { ...d, title: (d.title || "").replace(/ · .+$/, "") } : d);
  function decGroup(title, list, note) {
    return list.length ? el("div", { class: "cc-group" }, el("div", { class: "cc-ghead" }, el("p", { class: "fx-label" }, title), note ? el("small", {}, note) : null),
      ...list.map((d) => decisionRow(liftOnly(d)))) : null;
  }
  function decisionsTile(co) {
    const t = FX.tile("cc-decs", "This week's decisions");
    if (!co) return t;
    const all = decisionsOf(co);
    if (!all.length) { t.append(el("p", { class: "fx-note" }, "No decisions yet: log a session and the coach starts planning.")); return t; }
    const nxName = co.next && co.next.name ? co.next.name : "";
    const nx = nxName ? `Next session · ${nxName}${co.next.when_label ? `, ${co.next.when_label}` : ""}` : "Next session";
    const lifts = all.filter((d) => d.lift && d.scope !== "standing"), other = all.filter((d) => !lifts.includes(d));
    const nextLifts = lifts.filter((d) => !splitOf(d) || splitOf(d).toLowerCase() === nxName.toLowerCase());
    t.append(...[decGroup(nx, [...nextLifts, ...other.filter((d) => d.scope === "next")]),
      decGroup("This week", other.filter((d) => d.scope === "week"))].filter(Boolean));
    return t;
  }
  // every lift in the program, split by split: each opens to its decision (the number, the rule that set it, the numbers behind it)
  function liftsTile(co) {
    if (!co) return null;
    const lifts = decisionsOf(co).filter((d) => d.lift && d.scope !== "standing");
    if (!lifts.length) return null;
    const splits = [...new Set(lifts.map(splitOf))];
    return FX.tile("cc-lifts", "Every lift", el("small", { class: "fx-aside" }, "Open one for its history"),
      ...splits.map((sp) => decGroup(sp || "Lifts", lifts.filter((d) => splitOf(d) === sp))));
  }
  function standingTile(co) {
    if (!co) return null;
    return decGroup("Standing rules", decisionsOf(co).filter((d) => d.scope === "standing"), "Long-lived calls that shape every week.")
      ? FX.tile("cc-standing", "Standing rules", el("small", { class: "fx-aside" }, "Long-lived calls behind every week"), ...decisionsOf(co).filter((d) => d.scope === "standing").map((d) => decisionRow(liftOnly(d)))) : null;
  }
  function callTile(co) {
    const t = FX.tile("cc-call", "The coach's call");
    if (!co) return t;
    const ch = co.changes || {}, all = decisionsOf(co);
    const m = co.message;
    t.append(el("h2", { class: "gp-headline" }, (m && m.title) || ch.headline || "Same plan: keep showing up"));
    // the coach's note to Lucas for the week, written like a personal coach (coach.page "message")
    if (m && m.body) t.append(el("p", { class: "cc-letter" }, m.body), el("p", { class: "cc-sign" }, `– ${m.signed || "Coach C"}`));
    const n = (k) => all.filter((d) => d.scope !== "standing" && (Array.isArray(k) ? k.includes(d.kind) : d.kind === k)).length;
    const warn = (co.analysis || co.patterns || []).filter((p) => p.kind === "down" || p.kind === "watch").length;
    // "added" counts only new calls (a finisher, a steps target), not every first-time lift waiting for its weight
    const added = all.filter((d) => d.scope !== "standing" && !d.lift && ["add", "cycle"].includes(d.kind)).length;
    const bits = [[n(["up", "reps"]), "going up", "up"], [n(["back", "deload"]), "pulled back", "back"], [added, "new", ""], [warn, "to watch", "watch"]].filter(([v]) => v);
    if (bits.length) t.append(el("div", { class: "cc-sum" }, ...bits.map(([v, l, c]) => el("span", { class: c }, el("b", {}, String(v)), ` ${l}`))));
    return t;
  }
  // a lift: every logged session (newest first), estimated max per session, the next target and the decision behind it
  function liftHistory(name) {
    const lc = name.toLowerCase(), out = [];
    for (const [day, w] of Object.entries(S.gym.workouts || {})) for (const e of w.exercises || [])
      if (String(e.name).toLowerCase() === lc || (L.baseName && String(L.baseName(e.name)).toLowerCase() === lc && e.name !== name)) {
        // older sessions logged one weight per exercise (no sets): show that as one set
        const sets = (e.sets || []).length ? e.sets : e.kg != null ? [{ kg: e.kg, reps: e.reps ?? null }] : [];
        if (sets.length) out.push({ day, sets, note: [e.name !== name ? e.name.replace(/^.*\(/, "(") : "", e.note].filter(Boolean).join(" · ") });
      }
    return out.sort((a, b) => b.day.localeCompare(a.day));
  }
  const e1rm = (kg, reps) => (kg && reps ? kg * (1 + reps / 30) : 0);
  function liftSheet(name) {
    const co = fetched("coach.page"), hist = liftHistory(name);
    const tg = co && co.targets ? co.targets[name.toLowerCase()] : null;
    const dec = co ? decisionsOf(co).filter((d) => d.lift && d.lift.toLowerCase() === name.toLowerCase()) : [];
    const maxes = hist.slice().reverse().map((h) => Math.max(...h.sets.map((x) => e1rm(Number(x.kg), Number(x.reps)))));
    const sp = maxes.length >= 2 ? spark(maxes) : null;
    const body = el("div", { class: "cc-lift" },
      el("div", { class: "cc-lt" },
        el("div", {}, el("small", {}, "Next time"), el("b", {}, tg && tg.target != null ? `${fmt(tg.target)} kg${tg.rep_goal ? ` × ${tg.rep_goal}` : ""}` : "Find your weight"),
          tg && tg.last ? el("small", {}, tg.last) : null),
        el("div", {}, el("small", {}, "Estimated max"), el("b", {}, maxes.length ? `≈ ${fmt(Math.round(maxes[maxes.length - 1] * 2) / 2)} kg` : "–"), sp)),
      ...dec.map((d) => { const r = decisionRow({ ...liftOnly(d), lift: null }); r.classList.add("open", "static"); return r; }),
      el("p", { class: "fx-label" }, "Sessions"),
      hist.length ? el("div", { class: "cc-hist" }, ...hist.slice(0, 12).map((h) => el("div", { class: "cc-hrow" },
        el("span", {}, shortDate(h.day)), el("b", {}, h.sets.map((x) => (x.reps == null ? `${fmt(Number(x.kg))} kg` : `${fmt(Number(x.kg))}×${x.reps}`)).join("  ·  ")), h.note ? el("small", {}, h.note) : null)))
        : el("p", { class: "fx-note" }, "Not logged yet."));
    const close = sheet(name, tg && tg.range ? `Rep range ${tg.range[0]}–${tg.range[1]}` : "", body,
      el("div", { class: "row end" }, el("button", { class: "primary", onclick: () => close() }, "Done")));
  }
  function drawPlan() {
    const co = fetched("coach.page");
    // Coach's corner is Coach C's planning board (web/pc/gym-board.js); this file lends it its helpers and sheets
    if (window.CoachBoard) return CoachBoard.draw({ co, liftSheet, liftHistory, decisionRow, decisionsOf, liftOnly, routineSheet, daySheet, patternRow, forecastTile });
    const fin = co && co.finisher ? co.finisher.text.replace(/^Finisher:\s*/, "") : "";
    const weekly = FX.tile("gp-week", "Every week", null,
      FX.row(`${S.gym.goal} session${S.gym.goal === 1 ? "" : "s"}`, "Any days; the planner fits them around your calendar"),
      fin ? FX.row("Finisher after each session", cap1(fin).replace(/ to (\d+ kcal)/g, " → $1")) : null,
      ...(co && co.habits ? co.habits.map((h) => FX.row(h.replace(/\s*\(.*\)\s*$/, ""), (/\((.*)\)\s*$/.exec(h) || [])[1] || null)) : []));
    return [slimHead(FX.head("Coach's corner", null, null, FX.btn("Routine settings", routineSheet))),
      FX.page("gp2",
        el("div", { class: "gp-main" }, callTile(co), forecastTile(co), decisionsTile(co), liftsTile(co), standingTile(co)),
        el("div", { class: "gp-side" },
          el("div", { class: "gp-rcards" }, ...S.gym.splits.map((sp, i) => routineCard(sp, i, co))), analysisTile(co), weekly))];
  }

  // ---------------------------------------------------------------- Progress: weight toward the goal, strength kept
  // Lucas (2026-12-09): "all the raw progress": every exercise ever logged, one row each: sessions, first → latest,
  // best set, estimated max change and a line over time. A row opens the lift view (every session's sets).
  function allLifts() {
    const by = {};
    for (const [day, w] of Object.entries(S.gym.workouts || {})) for (const e of w.exercises || []) {
      const sets = (e.sets || []).length ? e.sets : e.kg != null ? [{ kg: e.kg, reps: e.reps ?? null }] : [];
      const kgs = sets.map((x) => Number(x.kg)).filter((v) => v > 0);
      if (!kgs.length) continue;
      const top = sets.reduce((a, b) => (Number(b.kg) || 0) > (Number(a.kg) || 0) || ((Number(b.kg) || 0) === (Number(a.kg) || 0) && (b.reps || 0) > (a.reps || 0)) ? b : a);
      const em = Math.max(...sets.map((x) => (x.reps ? e1rm(Number(x.kg), Number(x.reps)) : Number(x.kg))));
      (by[e.name] = by[e.name] || []).push({ day, top, em });
    }
    return Object.entries(by).map(([name, list]) => {
      list.sort((a, b) => a.day.localeCompare(b.day));
      const first = list[0], last = list[list.length - 1];
      const best = list.reduce((a, b) => (b.em > a.em ? b : a));
      return { name, n: list.length, first, last, best, change: last.em - first.em, series: list.map((x) => x.em) };
    }).sort((a, b) => b.last.day.localeCompare(a.last.day) || a.name.localeCompare(b.name));
  }
  const setTxt = (x) => (x.reps == null ? `${fmt(Number(x.kg))} kg` : `${fmt(Number(x.kg))} × ${x.reps}`);
  function everyLiftTile() {
    const rows = allLifts();
    const t = FX.tile("gr-all", "Every exercise", el("span", { class: "fx-aside" }, `${rows.length} logged · open one for every session`));
    if (!rows.length) { t.append(el("p", { class: "fx-note" }, "Log a session with weights and every exercise shows up here.")); return t; }
    t.append(el("div", { class: "gr-th" }, ...["Exercise", "Sessions", "First", "Latest", "Best", "Est. max", ""].map((h) => el("span", {}, h))));
    for (const r of rows) {
      const ch = r.n > 1 ? r.change : null;
      t.append(el("button", { class: "gr-tr", onclick: () => liftSheet(r.name) },
        el("b", {}, r.name), el("span", {}, String(r.n)),
        el("span", {}, setTxt(r.first.top), el("small", {}, shortDate(r.first.day))),
        el("span", {}, setTxt(r.last.top), el("small", {}, shortDate(r.last.day))),
        el("span", {}, setTxt(r.best.top), el("small", {}, shortDate(r.best.day))),
        el("span", { class: ch == null ? "" : ch > 0.4 ? "upc" : ch < -0.4 ? "warnc" : "" }, `≈ ${fmt(Math.round(r.last.em * 2) / 2)} kg`,
          el("small", {}, ch == null ? "one session" : `${ch > 0 ? "+" : ch < 0 ? "−" : "±"}${fmt(Math.abs(Math.round(ch * 2) / 2))} kg since first`)),
        r.series.length >= 2 ? spark(r.series) : el("span", {})));
    }
    return t;
  }
  // every weigh-in and measurement, newest first (raw numbers, no smoothing)
  function bodyLogTile(co) {
    if (!co) return null;
    const ws = (co.weights || []).slice().reverse();
    const t = FX.tile("gr-blog", "Body log", el("span", { class: "fx-aside" }, `${ws.length} weigh-ins`));
    let prev = null;
    const rows = ws.slice(0, 40).map(([day, kg], i) => {
      const older = ws[i + 1], d = older ? kg - older[1] : null;
      return el("div", { class: "gr-brow" }, el("span", {}, shortDate(day)), el("b", {}, `${fmt(kg)} kg`),
        el("small", { class: d == null ? "" : d < 0 ? "upc" : d > 0 ? "warnc" : "" }, d == null ? "" : `${d > 0 ? "+" : d < 0 ? "−" : "±"}${fmt(Math.abs(d))}`));
    });
    if (co.waist && co.waist.latest != null) rows.push(el("div", { class: "gr-brow sep" }, el("span", {}, shortDate(co.waist.date)), el("b", {}, `Waist ${fmt(co.waist.latest)} cm`), el("small", {}, "")));
    if (co.shape && co.shape.shoulders != null) rows.push(el("div", { class: "gr-brow" }, el("span", {}, shortDate(co.shape.date)), el("b", {}, `Shoulders ${fmt(co.shape.shoulders)} cm`), el("small", {}, `ratio ${co.shape.ratio}`)));
    if (co.bodyfat && co.bodyfat.avg != null) rows.push(el("div", { class: "gr-brow" }, el("span", {}, "7-day avg"), el("b", {}, `Body fat ${fmt(co.bodyfat.avg)} %`), el("small", {}, "")));
    t.append(...(rows.length ? rows : [el("p", { class: "fx-note" }, "No weigh-ins yet.")]));
    return t;
  }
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
    // Lucas (2026-12-09): Progress is about strength first; the weight is one tile on the side
    const lifts = FX.tile("gr-lifts", "Strength", el("span", { class: "fx-aside" }, "Estimated max and best lift ÷ body weight"), co ? strengthCol(co) : null);
    const st = co && co.stats, pbs = st ? (st.best_list || []).filter((b) => b && b.name) : [];
    const bests = FX.tile("gr-pbs", "Personal bests", st && st.bests30 ? el("span", { class: "fx-aside" }, `${st.bests30} in 30 days`) : null,
      ...(pbs.length ? pbs.map((b) => FX.row(b.name, b.date ? dayName(b.date) : null, el("span", { class: "gr-max" }, `${b.kg != null ? fmt(b.kg) + " kg" : "BW"}${b.reps ? ` × ${b.reps}` : ""}`)))
        : [el("p", { class: "fx-note" }, "Beat a weight or reps from last time and it lands here.")]));
    const year = !st ? FX.stat("This year", "…") : FX.stat("Sessions this year", String(st.year || 0), null, st.streak ? `${st.streak}-week streak on goal` : `${st.on_goal || 0} weeks on goal`);
    const wtile = FX.tile("gr-weight gr-wsmall", `Body weight → ${co ? fmt(co.goal_kg) : 85} kg`, FX.btn("Weigh in", weighSheet));
    if (co) wtile.append(el("p", { class: "gr-say" }, p.text), paceChart(co));
    return [noHead(FX.head("Progress")),
      FX.page("gr", liftStat(co), sizeStat(co), bestsStat(co), year,
        el("div", { class: "gr-main" }, lifts, everyLiftTile(),
          FX.tile("gr-weeks", `Sessions per week · goal ${d ? d.visits.goal : S.gym.goal}`, null, weekBars(d, 8))),
        el("div", { class: "gr-side" }, bests, wtile, measure, bodyLogTile(co), recent))];
  }

  // "gym" has the phone tab's id: the nav's Gym → Overview entry and every "Open Gym" button open it,
  // and the phone never loads this file
  PC.page({ id: "gym", title: "Overview", group: "Gym", order: 10, icon: "gym", hidden: true, draw: drawOverview });
  PC.page({ id: "gym-plan", title: "Coach's corner", group: "Gym", order: 20, icon: "calendar", draw: drawPlan });
  PC.page({ id: "gym-progress", title: "Progress", group: "Gym", order: 30, icon: "chart", draw: drawProgress });
})();
