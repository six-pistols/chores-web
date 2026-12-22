// Coach C tab of Rhythm GO (Figma 63:173), in the trimmed order from Coach C's review:
// the coach note -> What I changed (top 2) -> What I'm watching (top 2) -> Your part -> collapsed drawers.
// All text comes from S.coach (message, note, changes, patterns, stats, board, lifts, waist) and S.gym.
"use strict";

const TabCoach = (() => {
  const { ico, ringSvg, sec, kgNum, head, friend } = TabKit;
  const AMBER = "#e0a24a", MINT = "#8fe3b5";
  const nm = () => (S.coach && S.coach.coach_name) || Session.coachName() || "Coach C";
  const arr = (x) => (Array.isArray(x) ? x : []);

  function openRow(row, name) {
    if (!name) return row;
    row.setAttribute("role", "button"); row.tabIndex = 0;
    const go = () => openLift(name);
    row.addEventListener("click", go);
    row.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } });
    row.classList.add("tap");
    return row;
  }

  // ---------------------------------------------------------------- the coach note
  function note(t0) {
    const c = S.coach || {}, m = c.message || {}, st = c.stats || {}, weeks = arr(st.weeks), goal = Number(st.goal) || 0;
    const [, mm, dd] = L.mondayOf(t0).split("-").map(Number);
    const lines = [m.short, ...arr(c.note).slice(0, 2)].filter(Boolean);
    const prev = weeks.length >= 2 ? weeks[weeks.length - 2] : null;
    const pills = [];
    if (prev && goal && S.loaded && Object.keys(S.gym.sessions || {}).some((d) => d < L.mondayOf(t0))) pills.push(el("span", { class: "gt-pill" }, el("b", {}, `${prev.n} of ${goal}`), " sessions last week"));
    if (st.bests30 != null && Number(st.bests30) > 0) pills.push(el("span", { class: "gt-pill" }, el("b", {}, String(st.bests30)), ` new best${Number(st.bests30) === 1 ? "" : "s"} in 30 days`));
    return el("section", { class: "gt-hero gt-cnote" },
      el("div", { class: "gt-who" }, el("span", { class: "gt-av big" }, nm().charAt(0)), el("div", {}, el("b", {}, nm()), el("small", {}, `Week of ${dd} ${L.MONTHS[mm - 1].slice(0, 3)}`))),
      el("h2", {}, m.title || (friend() ? "Welcome" : "This week")),
      lines.length ? lines.map((t) => el("p", { class: "gt-cbody" }, t))
        : friend() ? el("p", { class: "gt-cbody" }, `${nm()} writes you a note each week once you have trained a few times.`) : null,
      pills.length ? el("div", { class: "gt-pills" }, ...pills) : null);
  }

  // ---------------------------------------------------------------- What I changed / What I'm watching
  const KIND = { up: ["trend", MINT], back: ["down", AMBER], watch: ["alert", AMBER], ok: ["check", MINT], down: ["down", AMBER] };
  const P2 = { down: '<path d="M4 7l5 5 4-4 7 8M15 16h5v-5"/>', trend: '<path d="M4 17l5-5 4 4 7-8M15 8h5v5"/>', alert: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5M12 16.5h.01"/>', check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>' };
  function kindTile(kind) {
    const [name, color] = KIND[kind] || KIND.ok, s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("class", "gt-i"); s.innerHTML = P2[name];
    return el("span", { class: "gt-sq big", style: `background:${color};color:#14281d` }, s);
  }
  // a titled inset list: top n rows, "All N" toggles the rest in place
  function expandList(title, rows, n, empty) {
    const body = el("div", { class: "gt-card gt-list" });
    let all = false;
    const right = rows.length > n ? el("button", { class: "gt-all", "aria-expanded": "false" }) : null;
    const paint = () => {
      const shown = all ? rows : rows.slice(0, n);
      body.replaceChildren(...(shown.length ? shown : [el("p", { class: "gt-emptyline" }, empty)]));
      if (right) { right.textContent = all ? "Show less" : `All ${rows.length}`; right.setAttribute("aria-expanded", String(all)); }
    };
    if (right) right.addEventListener("click", () => { all = !all; paint(); });
    paint();
    return [sec(title, right), body];
  }
  function changed() {
    const items = arr(((S.coach || {}).changes || {}).items).filter((x) => x && x.short);
    const rows = items.map((x) => openRow(el("div", { class: "gt-row" }, kindTile(x.kind), el("div", { class: "gt-lm" }, el("b", {}, x.short)), x.lift ? ico("chev", "gt-i chev") : null), x.lift));
    return expandList("What I changed", rows, 2, "Nothing changed yet. Changes show here after your first week of sessions.");
  }
  function watching() {
    const items = arr((S.coach || {}).patterns).filter((x) => x && x.what);
    const rows = items.map((x) => openRow(el("div", { class: "gt-row" }, kindTile(x.kind), el("div", { class: "gt-lm" }, el("b", {}, x.what), x.why ? el("small", {}, x.why) : null), x.lift ? ico("chev", "gt-i chev") : null), x.lift));
    return expandList("What I'm watching", rows, 2, "Nothing to flag yet. Patterns show after a few weeks of sessions.");
  }

  // ---------------------------------------------------------------- your part
  function part(t0) {
    const goal = Number(S.gym.goal) || 0, n = L.weekCount(S.gym, L.mondayOf(t0)), ws = L.weighStatus(S.gym, t0), every = Number(S.gym.weigh_every) || 14;
    const one = (pct, color, big, small, label) => el("div", { class: "gt-pt" },
      el("div", { class: "gt-ring sm" }, ringSvg(pct, 56, 7, color)),
      el("div", {}, el("p", {}, el("b", {}, big), small ? el("span", {}, ` ${small}`) : null), el("small", {}, label)));
    const wBig = !ws.last ? "Not yet" : ws.due ? "Due" : `${L.daysBetween(t0, ws.next)}`, wSmall = !ws.last ? "" : ws.due ? "today" : L.daysBetween(t0, ws.next) === 1 ? "day" : "days";
    return [sec("Your part this week"), el("section", { class: "gt-card gt-part" },
      one(goal ? n / goal : 0, MINT, String(n), `of ${goal || "?"}`, "Sessions"),
      el("i", { class: "gt-vr" }),
      one(!ws.last ? 0 : ws.due ? 1 : Math.min(1, ws.days / every), AMBER, wBig, wSmall, "Next weigh-in"))];
  }

  // ---------------------------------------------------------------- drawers
  function drawer(icon, color, title, sub, body, open) {
    const d = el("details", { class: "gt-drawer" }, el("summary", { class: "gt-row" }, tile(icon, color), el("div", { class: "gt-lm" }, el("b", {}, title), sub ? el("small", {}, sub) : null), ico("chev", "gt-i chev")), el("div", { class: "gt-dbody" }, ...[].concat(body)));
    if (open) d.open = true;
    return d;
  }
  function tile(icon, color) { return el("span", { class: "gt-sq big", style: `background:${color}` }, ico(icon, "gt-i")); }
  const kv = (a, b, name) => openRow(el("div", { class: "gt-kv" }, el("span", {}, a), el("b", {}, b)), name);

  function liftsDrawer() {
    const lifts = arr((S.coach || {}).lifts).filter((x) => x && x.best && x.best.kg != null);
    const rows = lifts.slice(0, 8).map((x) => kv(Session.shortEx(x.name), `${kgNum(x.best.kg)} kg × ${x.best.reps}`, x.name));
    const ms = (((S.coach || {}).board || {}).milestone) || {};
    const top = lifts.slice().sort((a, b) => b.best.kg - a.best.kg)[0];
    const sub = ms.text || (top ? `Heaviest: ${Session.shortEx(top.name)} ${kgNum(top.best.kg)} kg × ${top.best.reps}` : "Shows after your first sessions");
    const next = lifts.filter((x) => x.next_milestone).slice(0, 3).map((x) => kv(`Next target on ${Session.shortEx(x.name)}`, x.next_milestone, x.name));
    return drawer("bars", "#7a5af8", "Lifts and milestones", sub,
      rows.length ? [el("p", { class: "gt-dh" }, "Your heaviest set on each lift"), ...rows, ...(next.length ? [el("p", { class: "gt-dh" }, "Milestones"), ...next] : [])]
        : el("p", { class: "gt-emptyline" }, "Your heaviest sets show here after you log a few sessions."));
  }
  function setsPerMuscle(t0) {
    const from = L.addDays(t0, -7), n = {};
    for (const [day, w] of Object.entries(S.gym.workouts || {})) {
      if (day < from || day >= t0 || !w || !w.exercises) continue;
      for (const e of w.exercises) {
        if (!e.done) continue;
        const sets = Array.isArray(e.sets) ? e.sets.length : 1;
        for (const [mu, v] of Object.entries(L.musclesOf(e.name))) if (v === 2) n[mu] = (n[mu] || 0) + sets;
      }
    }
    return Object.entries(n).sort((a, b) => b[1] - a[1]);
  }
  function tapeDrawer(t0) {
    const ws = L.waistStatus(S.gym, t0, (S.coach || {}).waist, { all: true }), fields = ws.fields || [];
    const latest = fields.find((f) => f.key === "waist" && f.last != null);
    const sets = setsPerMuscle(t0);
    const body = [el("p", { class: "gt-dh" }, "Tape"),
      ...fields.map((f) => kv(f.label, f.last != null ? `${kgNum(f.last)} cm` : "Not measured yet")),
      el("button", { class: "gt-btn", onclick: () => waistSheet({ all: true }) }, "Measure now"),
      ...(!friend() ? [] : [el("p", { class: "gt-dh" }, "Sets per muscle, last 7 days"),     // set counts are volume: not shown to the owner
      ...(sets.length ? sets.map(([mu, v]) => kv(mu === "abs" ? "Abs" : mu.replace(/^./, (c) => c.toUpperCase()).replace("delt", " delts"), `${v} set${v === 1 ? "" : "s"}`)) : [el("p", { class: "gt-emptyline" }, "Shows after you log sets this week.")])])];
    return drawer("ruler", "#2f9e8f", friend() ? "Tape and sets per muscle" : "Tape", latest ? `Waist ${kgNum(latest.last)} cm` : "Measure your waist to start", body);
  }
  function daysDrawer() {
    const st = (S.coach || {}).stats || {}, weeks = arr(st.weeks), goal = Number(st.goal) || 0;
    let body;
    if (weeks.some((w) => Number(w.n) > 0) && goal) {
      const top = Math.max(goal, ...weeks.map((w) => Number(w.n) || 0));
      body = [el("div", { class: "gt-wbars", role: "img", "aria-label": `Sessions per week, last ${weeks.length} weeks` },
        el("span", { class: "goal", style: `bottom:${((goal / top) * 100).toFixed(1)}%` }),
        ...weeks.map((w, i) => el("div", { class: "gt-wcol" }, el("i", { class: i === weeks.length - 1 ? "now" : (Number(w.n) || 0) >= goal ? "ok" : "", style: `height:${Math.max(4, ((Number(w.n) || 0) / top) * 100).toFixed(1)}%` }), el("small", {}, String(Number(w.week.slice(8))))))),
        el("p", { class: "gt-dh" }, `Bars show sessions per week; the line is your goal of ${goal}. Labels are each week's Monday.`)];
    } else body = el("p", { class: "gt-emptyline" }, "Shows after your first full week.");
    // full weeks only count from the week after the first session (a new user has no "0 of 7 weeks on goal")
    const first = L.firstSession(S.gym), full = first ? weeks.slice(0, -1).filter((w) => w.week > L.mondayOf(first)) : [];
    const sub = full.length ? `${full.filter((w) => goal && Number(w.n) >= goal).length} of the last ${full.length} full week${full.length === 1 ? "" : "s"} on goal` : "Shows after your first full week";
    return drawer("cal", "#3fa56a", "Training days", sub, body);
  }
  function howDrawer() {
    return drawer("book", "#6b6b73", "How Coach C decides", null, [
      el("p", { class: "gt-prose" }, "Every lift has a rep range. When all your sets reach the top of it, the weight goes up one step. When you fall short twice in a row, it comes down a little and builds back."),
      el("p", { class: "gt-prose" }, (L.firstSession(S.gym) ? "Your first lift of a session can be a heavy day or a light day, and they alternate." : "Your first session on each lift finds your weight. After that, your first lift of a session can be a heavy day or a light day, and they alternate.") + " Extra sets and the finisher follow how many sessions you have done and how recovered you are."),
      el("p", { class: "gt-prose" }, "The coach reads only what you log here: your sets, check-ins, weigh-ins and tape.")]);
  }

  function view() {
    const t0 = today();
    const c = S.coach, goal = c && c.pace && Number(c.pace.goal) > 0 ? `Goal · ${kgNum(c.pace.goal)} kg` : "Your coach";
    if (!c) return [head("Coach C", "Your coach"), el("section", { class: "gt-card gt-empty" }, el("p", {}, "Your coach is working on your first plan."))];
    return [head("Coach C", goal), note(t0), ...changed(), ...watching(), ...part(t0),
      sec("Explore"), el("div", { class: "gt-card gt-list" }, liftsDrawer(), tapeDrawer(t0), daysDrawer(), friend() ? howDrawer() : null)];
  }
  return { view };
})();
