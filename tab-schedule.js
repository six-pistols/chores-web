// Schedule card of the Train tab (the owner approved: schedule-this-week / schedule-next-week).
// Header + This week / Next week switch, a 7-day strip, one row per gym day, rest days, and "Move gym days".
// Numbers come from gymWeek / gymLabels / S.gym / S.coach. A time shows only when the friend set one (S.gym.time_set).
// "Move gym days" opens a sheet built on the same engine calls as the owner's phone "Move to…" (L.moveChoices + L.gymActions.moveSession),
// because that sheet lives inside web/phone.js, which the gym app does not load.
"use strict";

const TabSchedule = (() => {
  let which = 0;                                   // 0 = this week, 1 = next week (kept while the app is open)
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const dnum = (x) => String(Number(x.slice(8)));
  const full = (x) => `${L.NAMES[L.weekday(x)]} ${dnum(x)} ${MON[Number(x.slice(5, 7)) - 1]}`;
  const short3 = (x) => L.NAMES[L.weekday(x)].slice(0, 3);
  let opts = {};                                   // the owner's phone passes {onDay(x, entry), time: always}; Rhythm GO passes nothing
  const userTime = () => (opts.time ? S.gym.time || "" : S.gym.time_set && S.gym.time ? S.gym.time : "");
  const hasHistory = () => (S.gym.done || []).length > 0;
  const chev = () => { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"); s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("class", "gt-i chev"); s.setAttribute("aria-hidden", "true"); s.innerHTML = '<path d="M9 5l7 7-7 7"/>'; return s; };
  const check = () => { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"); s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("class", "gs-check"); s.setAttribute("aria-hidden", "true"); s.innerHTML = '<path d="M5 12.5l4.5 4.5L19 7.5"/>'; return s; };
  const range = (mon) => {
    const end = L.addDays(mon, 6), a = Number(mon.slice(8)), b = Number(end.slice(8)), ma = MON[Number(mon.slice(5, 7)) - 1], mb = MON[Number(end.slice(5, 7)) - 1];
    return ma === mb ? `${a}–${b} ${mb}` : `${a} ${ma} – ${b} ${mb}`;
  };
  // what a tap on a gym day does
  function openDay(x, t0, status) {
    if (x === t0 && status === L.GYM.PLANNED && !L.openWorkout(S.gym)) return Tabs.startSession();
    if (x === t0 && L.openWorkout(S.gym) === t0) return Session.session(t0);
    return sessionSheet(x);
  }

  function build(t0, rerender, o) {
    opts = o || {};
    const mon = L.addDays(L.mondayOf(t0), which * 7), week = gymWeek(mon), labels = gymLabels(14), G_ = L.GYM, hist = hasHistory(), time = userTime();
    const est = S.coach && S.coach.estimate && S.coach.estimate.minutes ? Number(S.coach.estimate.minutes) : 0, estDay = S.coach && S.coach.for;
    const missed = (e) => e.status === G_.MISSED && hist && e.date < t0;
    const isGym = (e) => e.status === G_.DONE || e.status === G_.PLANNED || missed(e);
    const label = (x) => labels[x] || (S.gym.sessions[x] ? sessionLabel(S.gym.sessions[x]) : "Gym");

    const seg = el("div", { class: "gs-seg", role: "tablist", "aria-label": "Week" }, ...["This week", "Next week"].map((t, i) =>
      el("button", { class: i === which ? "on" : "", role: "tab", "aria-selected": String(i === which), onclick: () => { which = i; rerender(); } }, t)));
    const strip = el("div", { class: "gs-strip" }, ...week.map((e, i) => {
      const x = e.date, gym = isGym(e), today = x === t0, done = e.status === G_.DONE;
      return el(opts.onDay ? "button" : "div", { class: `gs-day ${gym ? "gym" : ""} ${today ? "today" : ""} ${done ? "done" : ""}`, "aria-label": `${dayName(x)}${gym ? ": gym" : ""}${done ? ", done" : ""}`, ...(opts.onDay ? { onclick: () => opts.onDay(x, e) } : {}) },
        el("small", {}, L.NAMES[i].charAt(0)), el("b", {}, dnum(x)), el("i", {}, gym ? (done ? check() : null) : null));
    }));

    const rows = week.filter(isGym).map((e) => {
      const x = e.date, today = x === t0, done = e.status === G_.DONE, miss = missed(e), parts = ["Gym"];
      let sub;
      if (done) sub = ["Done", time].filter(Boolean).join(" · ");
      else if (miss) sub = "Missed";
      else {
        if (today) parts[0] = "Today";
        if (time) parts.push(time);
        if (est && estDay === x) parts.push(`about ${est} min`);
        if (!today && which === 0) { const n = L.daysBetween(t0, x); parts.push(`in ${n} day${n === 1 ? "" : "s"}`); }
        sub = parts.join(" · ");
      }
      const go = () => (opts.onDay ? opts.onDay(x, e) : openDay(x, t0, e.status));
      return el("div", { class: `gs-row ${today && !done ? "today" : ""} ${done ? "done" : ""} ${miss ? "miss" : ""}`, role: "button", tabindex: "0", "aria-label": `${dayName(x)}, ${label(x)}, ${sub}`,
        onclick: go, onkeydown: (ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); go(); } } },
        el("div", { class: "gs-date" }, el("small", {}, short3(x).toUpperCase()), el("b", {}, dnum(x))),
        el("div", { class: "gs-lm" }, el("b", {}, label(x)), el("small", {}, sub)), chev());
    });
    const rest = week.filter((e) => !isGym(e)).map((e) => short3(e.date));
    return el("section", { class: "gt-card gs-card", "data-key": "schedule" },
      el("div", { class: "gs-head" }, el("div", {}, el("small", { class: "gs-cap" }, "SCHEDULE"), el("h2", {}, range(mon))), seg),
      strip, el("hr", { class: "gs-hr" }),
      rows.length ? el("div", { class: "gs-rows" }, ...rows) : el("p", { class: "gs-none" }, which ? "No gym days planned yet." : "No gym days left this week."),
      rest.length ? el("p", { class: "gs-rest" }, `Rest days: ${rest.join(", ")}`) : null,
      el("button", { class: "gs-move", onclick: () => moveDays(t0) }, "Move gym days"));
  }

  // ---------------------------------------------------------------- Move gym days
  // step 1: pick the planned day to move; step 2: pick the day it goes to (L.moveChoices rules: no past days, no busy days, no double days)
  function moveDays(t0) {
    const labels = gymLabels(14), mon = L.mondayOf(t0), days = [];
    for (const m of [mon, L.addDays(mon, 7)]) for (const e of gymWeek(m)) if (e.status === L.GYM.PLANNED && e.date >= t0) days.push(e.date);
    let close;
    if (!days.length) { close = sheet("Move gym days", "Nothing to move yet.", el("p", { class: "ph-none" }, "Your planned gym days show here once your plan has some."), el("div", { class: "row end" }, el("button", { class: "primary", onclick: () => close() }, "Close"))); return; }
    const first = () => {
      const opts = days.map((x) => el("button", { onclick: () => second(x) }, el("b", {}, full(x)), el("small", {}, labels[x] || "Gym")));
      close = sheet("Move gym days", "Which day do you want to move?", el("div", { class: "ph-tile ph-opts" }, ...opts));
    };
    const second = (frm) => {
      close();
      const moves = L.moveChoices(S.gym, frm, t0, gymBusy), splitIx = S.gym.splits.findIndex((sp) => sp.name === labels[frm]);
      const go = (to) => async () => { close(); await changeGym((g) => L.gymActions.moveSession(g, frm, to, splitIx >= 0 ? splitIx : undefined, today()), `Moved to ${L.NAMES[L.weekday(to)]}.`); };
      close = sheet(`Move ${labels[frm] || "Gym"}`, `Now on ${full(frm)}. Pick the day it moves to.`,
        moves.length ? el("div", { class: "ph-tile ph-opts" }, ...moves.map((m) => el("button", { onclick: go(m.date) }, el("b", {}, full(m.date)), m.note ? el("small", {}, m.note) : null)))
          : el("p", { class: "ph-none" }, "No free day that week to move it to."),
        el("div", { class: "row end" }, el("button", { class: "ghost", onclick: () => { close(); first(); } }, "Back")));
    };
    first();
  }
  return { build, moveDays };
})();
