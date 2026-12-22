// The phone layout (Figma "Phone app", 2026-12): Today on the go, the Gym tab as one session card you start
// from, a full-screen session with a summary at the end, Shopping, and the + sheet. Loaded after app.js; it only
// draws: every save goes through the same actions as before (changeTask, changeGym, changeShop, Store).
// The PC app (page served by chores_service.pyw) keeps its own pages and never turns this on.
"use strict";

const Phone = (() => {
  const active = !LOCAL;
  if (!active) return { active };
  const { lk, kgNum, dash, shortEx, scaleOf, kgWords, restOf, target, coachName, buzz, setsLine, aimLine, board, planFits, coachInCard, restAlertOn, restVia, restAlertSet, pingTest, RestPush, finPlan, session, drawSession } = Session;
  document.documentElement.classList.add("phone");

  // iOS home-screen app bug (the owner, 2026-12-11: "navigation bar lifted"): after the keyboard has been open, or after a trip
  // to another app, iOS can leave the viewport shorter than the screen, so the tab bar and + float ~50 pt too high until
  // the app is force-quit. When that happens, hide and show the page once so iOS measures the full height again.
  (() => {
    let tallest = innerHeight;
    addEventListener("resize", () => { if (innerHeight > tallest) tallest = innerHeight; });
    addEventListener("orientationchange", () => { tallest = 0; setTimeout(() => { tallest = innerHeight; }, 400); });
    const typing = () => { const a = document.activeElement; return a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName); };
    const fix = () => setTimeout(() => {
      if (typing() || innerHeight >= tallest - 4) return;
      const sess = document.querySelector(".ph-session"), y = scrollY, sy = sess ? sess.scrollTop : 0;
      document.body.style.display = "none"; void document.body.offsetHeight; document.body.style.display = "";
      scrollTo(0, y); if (sess) sess.scrollTop = sy;
      if (innerHeight > tallest) tallest = innerHeight;
    }, 140);
    // iOS 26 home-screen apps can also report a viewport ~50 pt shorter than the screen from launch (force-quit doesn't help),
    // so bottom-fixed bars float (iOS draws its own bar below the page). Portrait only.
    const gap = () => {
      // when iOS draws its own bar there, the page already ends above the home indicator, so the safe-area inset is
      // counted twice: sit 10px above the page's real bottom instead (moving past it gets clipped, 2026-12-11)
      const g = navigator.standalone && innerHeight > innerWidth ? Math.max(0, screen.height - innerHeight) : 0;
      document.documentElement.classList.toggle("ios-short", g > 8);
    };
    gap(); addEventListener("resize", () => { if (!typing()) gap(); });
    document.addEventListener("visibilitychange", () => setTimeout(gap, 200));
    document.addEventListener("focusout", fix);
    document.addEventListener("visibilitychange", () => { if (!document.hidden) fix(); });
    addEventListener("pageshow", fix);
  })();

  // ---------------------------------------------------------------- small helpers
  const kick = (text, right) => el("div", { class: "ph-kick" }, el("span", {}, text), right ? el("span", { class: "ph-kick-r" }, right) : null);
  const head = (title, over, right) => el("header", { class: "ph-head" },
    el("div", { class: "grow" }, over ? el("p", { class: "ph-over" }, over) : null, el("h1", {}, title)),
    right ? el("div", { class: "ph-head-r" }, right) : null);
  const vShow = (v) => (/^building/i.test(v || "") ? "Needs 3 sessions" : v);   // coach verdict "Building" is a key; show words
  const shortSplit = (name) => { const w = String(name || "").split(/[\s,&]+/)[0]; return w === "Shoulders" ? "Shoulder" : w.slice(0, 6); };

  // the session planned for a day: {name, groups, names}; after a short week the catch-up pair comes first
  function planFor(day, labels) {
    const pair = day <= today() ? L.catchUp(S.gym, day) : null;
    if (pair) return { name: pair.map((i) => S.gym.splits[i].name.split(/[\s,&]+/)[0]).join(" + "), catchUp: pair,
      groups: L.GROUPS.filter((g) => pair.some((i) => S.gym.splits[i].groups.includes(g))), names: L.mergedNames(S.gym, pair, day) };
    const sp = S.gym.splits.find((x) => x.name === (labels || {})[day]) || S.gym.splits[L.nextSplit(S.gym, day)];
    return sp ? { name: sp.name, groups: sp.groups, names: L.sessionNames(S.gym, sp, day).map((nm) => (L.preferredName ? L.preferredName(S.gym, nm, day) : nm)), split: sp } : null;
  }

  // ---------------------------------------------------------------- the coach's brief (two lines at most)
  // Rule: gym-coach/today-coach-brief-rule.md. Numbers come from coach_plan.json so they match the session screen.
  function coachBrief(plan) {
    const c = S.coach;
    if (!c || !plan) return [];
    const items = plan.names.map((n) => ({ name: n, ...(target(n) || {}) }));
    const about = (x) => (x && x.target != null ? `${shortEx(x.name).toLowerCase()} ${x.scale ? kgWords(x.scale, x.target).replace("BW", "bodyweight") : `${kgNum(x.target)} kg`}` : "");
    const main = items[0];
    const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
    const back = L.easeBack(S.gym, today());
    let one = "";
    if (c.easy && /easy week/i.test(c.easy.title || "")) one = `Easy week: same weights, half the sets.${about(main) ? ` ${cap(about(main))}.` : ""}`;
    else if (back || (c.easy && /first session back/i.test(c.easy.title || ""))) one = "First session back: same weights, half the sets, stop 3 reps short.";
    else if (plan.catchUp) {
      const [a, b] = [items[0], items[2] || items[1]];
      one = `Catch-up: ${plan.name} in one.${about(a) ? ` ${cap(about(a))}${about(b) ? `, then ${about(b)}` : ""}.` : ""}`;
    } else if (main && main.target != null && Array.isArray(main.range)) {
      const pr = plan.split && L.primer(S.gym, plan.split);
      const primer = !pr ? "" : /jump/i.test(pr) ? "jump primer, then " : /bound|slam/i.test(pr) ? "skater bounds, then " : "primer, then ";
      if (main.day === "heavy") one = `Low reps: ${primer}${about(main)} × ${dash(main.range)}, stop 1–2 reps short.`;
      else if (main.day === "light") one = `High reps: ${about(main)} × ${dash(main.range)}, fast reps.`;
      else one = `${cap(about(main))} × ${dash(main.range)}${plan.names.some((n) => /lateral raise/i.test(n)) ? "; lateral raise to failure" : ""}.`;
    } else if (main && main.aim) one = `${shortEx(main.name)}: ${main.aim.charAt(0).toLowerCase() + main.aim.slice(1)}.`;
    let two = "";
    // Coach C 22 Dec: breathing and pulse both up two nights running (chores_coach.run_down); only on the day the plan is for
    if (c.run_down && c.for === today()) two = c.run_down;
    // short on sleep: the heavy day became the light day (the PC sets "swap" on the target); outranks the finisher
    else if (c.sleep && main && main.swap) two = c.sleep;
    else if (c.cut) two = "Eat a bit more this week; loads hold.";
    else if (finPlan()) { const f = finPlan(); two = `Finish with ${f.kcal} kcal on the Stairmaster at level ${f.level}${f.bursts ? ", with 30 s bursts at level 8–9 every 2 min" : ""}.`; }
    else if (main && main.kind === "up" && main.last) two = `${main.last.split(",")[0]}, so today's a step up.`;
    else if (c.food_tip) two = `Food tip: ${c.food_tip}`;      // coach spec 2026-12-10: only while the cut is stalled
    return [one, two].filter(Boolean);
  }
  const briefBox = (lines) => (lines.length ? el("div", { class: "ph-brief" }, icon("coach"), el("p", {}, lines.join(" "))) : null);

  // ---------------------------------------------------------------- Today
  const DOT = { partner: "var(--c-partner)", gym: "var(--c-gym)", dinner: "var(--c-dinner)", event: "var(--c-event)" };
  // what happens on a day, in time order: {at, kind, text, sort}
  function dayRows(x, rest) {
    const info = S.days[x] || {}, t0 = today(), now = nowHM(), rows = [];
    const isToday = x === t0;
    const shifts = info.partner || [], away = shifts.some((s) => s[2]);
    for (const [a, b] of shifts) {
      const over = b < a;                                  // a shift that ends after midnight
      if (isToday && rest && !over && b <= now) continue;
      if (isToday && a <= now && (over || now < b)) rows.push({ at: "Now", sort: "00:00", kind: "partner", text: `Partner at work until ${b}`, now: true });
      else rows.push({ at: a, sort: a, kind: "partner", text: `Partner ${shiftKind(a, b)} until ${b}` });
    }
    if (!shifts.length && info.partner_known && !rest) rows.push({ at: "", sort: "00:00", kind: "partner", text: "Partner is off" });
    const g = gymWeek(L.mondayOf(x))[L.weekday(x)];
    if (g.status === G.PLANNED || g.status === G.DONE) {
      const what = gymLabels(L.daysBetween(t0, x) + 1)[x] || (S.gym.sessions[x] ? sessionLabel(S.gym.sessions[x]) : "");
      rows.push({ at: g.status === G.DONE ? "Done" : S.gym.time, sort: S.gym.time, kind: "gym", keep: true, text: "Gym" + (what ? ` · ${what}` : "") });
    }
    if (info.lunch) rows.push({ at: "12:00", sort: "12:00", kind: "dinner", text: `Lunch box · ${info.lunch}` });
    if (info.dinner || away) {
      const left = (info.dinner || "").startsWith("Leftovers: ");
      rows.push({ at: DINNER_AT, sort: DINNER_AT, kind: "dinner",
        text: (info.dinner ? (left ? info.dinner.replace(": ", " · ") : `Dinner · ${info.dinner}`) : "Dinner") + (away ? " · on your own" : "") });
    }
    for (const line of info.events || []) {
      const [at, text] = splitTime(line);
      rows.push(at ? { at, sort: at, kind: "event", text } : { at: "All day", sort: "00:00", kind: "event", text });
    }
    rows.sort((p, q) => p.sort.localeCompare(q.sort));
    return isToday && rest ? rows.filter((r) => r.keep || r.now || !/^\d\d:\d\d$/.test(r.at) || r.at > now) : rows;
  }
  const rowNode = (r) => el("div", { class: `ph-ev${r.now ? " now" : ""}` },
    el("span", { class: "ph-ev-t" }, r.at), el("i", { style: `background:${DOT[r.kind]}` }), el("span", { class: "ph-ev-x" }, r.text));

  function dotsFor(x) {
    const info = S.days[x] || {}, out = [];
    if ((info.partner || []).length) out.push("partner");
    const g = gymWeek(L.mondayOf(x))[L.weekday(x)];
    if (g.status === G.PLANNED || g.status === G.DONE) out.push("gym");
    if ((info.events || []).length) out.push("event");
    return out;
  }

  function daySheet(x) {
    const [, m, d] = x.split("-").map(Number);
    const rows = dayRows(x, false), wx = (S.days[x] || {}).weather;
    const chores = S.tasks.filter((t) => t.active && !t.rotate && (x === today() ? t.next_due <= x : L.occurrences(t, x, x).includes(x)));
    let close;
    close = sheet(`${L.LONG[L.weekday(x)]} ${d} ${L.MONTHS[m - 1]}`, wx ? `${WX[wx.icon] || ""} ${wx.max}° / ${wx.min}°` : "",
      el("div", { class: "ph-tile ph-evs" }, ...(rows.length ? rows.map(rowNode) : [el("p", { class: "ph-none" }, S.days[x] ? "Nothing planned." : "No plans from your PC for this day yet.")])),
      chores.length ? el("div", { class: "ph-sheet-sec" }, kick("Chores"), el("div", { class: "ph-tile ph-lines" },
        ...chores.map((t) => el("div", { class: "ph-line lp-link lp-chev", role: "button", tabindex: "0", onclick: () => choreSheet(t),
          onkeydown: (ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); choreSheet(t); } } },
          el("b", {}, t.name), t.minutes ? el("small", {}, fmtMinutes(t.minutes)) : null)))) : null,
      el("div", { class: "row end" }, el("button", { class: "ghost", onclick: () => close() }, "Close")));
  }

  function weekCard(t0) {
    const mon = L.mondayOf(t0);
    const strip = el("div", { class: "ph-strip" }, ...[...Array(7)].map((_, i) => {
      const x = L.addDays(mon, i), dots = dotsFor(x);
      return el("button", { class: `ph-day${x === t0 ? " today" : ""}${x < t0 ? " past" : ""}`, "aria-label": dayName(x), onclick: () => daySheet(x) },
        el("small", {}, L.NAMES[i].charAt(0)), el("b", {}, String(Number(x.slice(8)))),
        el("span", { class: "ph-dots" }, ...dots.map((k) => el("i", { style: `background:${DOT[k]}` }))));
    }));
    const rows = dayRows(t0, true);
    const stale = S.generated && (Date.now() - new Date(S.generated).getTime()) / 3.6e6 > 6;
    return el("section", { class: "card ph-week", "data-key": "week" }, strip, el("hr"),
      el("div", { class: "ph-evs" }, ...(rows.length ? rows.map(rowNode)
        : [el("p", { class: "ph-none" }, S.days[t0] ? "Nothing more today." : "Open the PC app once today to see moved chores and plans here.")])),
      stale ? updatedNote() : null);
  }

  // spec §20: creatine is one tap. The first tap is day 1 (the coach keeps weight calls quiet for 4 weeks after it).
  // The owner 16 Dec: 7 g or more comes as 2 doses (the PC writes "… in 2 doses (5 g + 4 g)"), so 2 taps a day; the day only
  // counts after the 2nd. After the 1st tap the pill is locked for CR_LOCK_S seconds so a double tap can't log both.
  const CR_LOCK_S = 5;
  const crDoses = (t) => { const m = /in 2 doses \((\d+) g \+ (\d+) g\)/.exec((t.steps || [])[0] || ""); return m ? [+m[1], +m[2]] : null; };
  const crFirst = () => Draft.get(`creatine1:${today()}`);          // ms of today's 1st dose tap, or null
  function takeCreatine(t) {
    const ds = crDoses(t), t1 = crFirst();
    if (ds && !t1) {                                                // dose 1 of 2: remember it and lock the pill; the day counts after dose 2
      buzz(10);
      Draft.set(`creatine1:${today()}`, Date.now());
      toast(`Dose 1 taken (${ds[0]} g). Take the other ${ds[1]} g later today and tap again.`);
      render();
      for (let k = 1; k <= CR_LOCK_S; k++) setTimeout(render, k * 1000 + 50);   // the "wait N s" countdown
      return;
    }
    if (ds && Date.now() - t1 < CR_LOCK_S * 1000) return;           // still locked: ignore the accidental 2nd tap
    buzz(10);
    const c = S.coach && S.coach.creatine, first = !(c && c.start) && !t.last_done;
    changeTask(t.id, (x) => L.complete(x, false, today()), first ? "Creatine day 1. Weight calls pause for 4 weeks." : ds ? "Both creatine doses taken." : "Creatine taken.");
  }
  function creatineLabel(t, done) {
    const ds = crDoses(t), t1 = crFirst();
    if (done || !ds) return "Creatine";
    if (!t1) return `Creatine · dose 1 of 2 (${ds[0]} g)`;
    const left = Math.ceil((CR_LOCK_S * 1000 - (Date.now() - t1)) / 1000);
    return left > 0 ? `Dose 1 taken · wait ${left} s` : `Creatine · dose 2 of 2 (${ds[1]} g)`;
  }

  function remSheet(t) {
    let close;
    const steps = (t.steps || []).map((s) => { const i = s.indexOf(":"); return i > 0 ? [s.slice(0, i).trim(), s.slice(i + 1).trim()] : [s, ""]; });
    close = sheet(t.name, t.minutes ? `About ${fmtMinutes(t.minutes)}` : "",
      steps.length ? el("div", { class: "ph-tile ph-lines" }, ...steps.map(([a, b]) => el("div", { class: "ph-line col" }, el("b", {}, a), b ? el("small", {}, b) : null))) : null,
      el("div", { class: "row end" }, el("button", { class: "ghost", onclick: () => close() }, "Later"),
        el("button", { class: "primary", onclick: () => { close(); changeTask(t.id, (x) => L.complete(x, false, today()), `Done: ${t.name}`); } }, "Mark done")));
  }

  function choreSheet(t) {
    let close;
    const recurring = t.rule.type !== "once";
    close = sheet(t.name, taskSub(t),
      el("div", { class: "ph-acts" },
        el("button", { class: "primary", onclick: () => { close(); changeTask(t.id, (x) => L.complete(x, false, today()), `Done: ${t.name}`); } }, icon("check"), "Mark done"),
        el("button", { class: "ghost", onclick: () => { close(); let to; changeTask(t.id, (x, all) => { to = L.shift(x, all, L.addDays(today(), 1), today()); }, () => `“${t.name}” moved to ${dayName(to)}.`); } }, "Move to later"),
        recurring ? el("button", { class: "ghost", onclick: () => { close(); changeTask(t.id, (x) => L.complete(x, true, today()), `Skipped “${t.name}” this time.`); } }, "Skip this time") : null));
  }

  // the coach's session length (coach_plan.json "estimate": {text, over_text}); only for the day the plan is for
  const estLine = (day) => {
    const e = S.coach && S.coach.for === day && S.coach.estimate;
    if (!e) return null;
    // finish time from the planned gym time, or from now when that time has passed (the owner, 13 Dec: "done at 19:30")
    const now = new Date(), [h, m] = String(S.gym.time || "").split(":").map(Number);
    const late = day === L.localToday() && Number.isFinite(h) && now.getHours() * 60 + now.getMinutes() > h * 60 + (m || 0);
    const done = L.doneAround && e.minutes ? L.doneAround(late ? now : S.gym.time, e.minutes) : "";
    return el("p", { class: "ph-est" }, e.text + (done ? ` · ${done}` : ""), e.over_text ? el("small", {}, e.over_text) : null);
  };

  // the session card's length: the coach's estimate for this very session, never the "usual length" setting (16 Dec: ~75)
  const sessMin = (day, plan) => {
    const c = S.coach || {}, f = finPlan(day);
    const mins = c.for === day && planFits(plan.name) && c.estimate && c.estimate.minutes ? c.estimate.minutes
      : !plan.names.length ? 0 : L.sessionMinutes(plan.names.map((n) => ({ ...(target(n) || {}), name: n })),
        { finisher: f, warmupKcal: (c.cardio && c.cardio.warmup_kcal) || 50, pace: L.cardioPace(S.gym) }).minutes;
    return mins ? ` · ${mins} min` : "";
  };

  function gymToday(t0) {
    const live = L.openWorkout(S.gym);
    if (live && S.gym.sessions[live]) return el("section", { class: "card ph-gym raised", "data-key": "gym" },
      kick("Gym · in progress"), el("h2", {}, sessionLabel(S.gym.sessions[live])),
      el("button", { class: "primary wide", onclick: () => session(live) }, "Continue session"));
    const g = gymWeek(L.mondayOf(t0))[L.weekday(t0)];
    const labels = gymLabels(14);
    if (g.status === G.PLANNED) {
      const plan = planFor(t0, labels), n = L.weekCount(S.gym, L.mondayOf(t0));
      if (!plan) return null;
      return el("section", { class: "card ph-gym raised", "data-key": "gym" },
        kick(`Gym · ${S.gym.time}`, `Session ${n + 1} of ${S.gym.goal}`), el("h2", {}, plan.name), estLine(t0), briefBox(coachBrief(plan)),
        el("button", { class: "primary wide", onclick: () => startSheet(t0) }, "Start session"));
    }
    if (g.status === G.DONE) return null;                       // the week card already says "Done · Gym"
    const next = Object.keys(labels).filter((x) => x > t0 && !S.gym.sessions[x]).sort()[0];
    return next ? el("section", { class: "card ph-gym rest", "data-key": "gym" },
      briefBox([`Rest day. Next session: ${labels[next]} ${L.NAMES[L.weekday(next)]}.`])) : null;
  }

  // Steps (coach_plan.json "steps": {avg, target, goal, today} or null). Numbers come straight from the coach; no logic here.
  // coach (2026-12-09): after a run of Tired check-ins the coach asks what's going on; one tap answers it
  const ASK_SAY = { sleep: "Tired days hold the weights; 7+ hours helps the cut.", stress: "Next session is an easy one.", sore: "Next session is an easy one.",
    food: "Eat at maintenance for a week; loads hold.", unsure: "Noted." };
  function askCard() {
    const a = S.coach && S.coach.ask;
    if (!a || !a.id || Draft.get(`ask:${a.id}`) || (S.gym.asks && S.gym.asks[a.id])) return null;
    return el("section", { class: "card ph-ask", "data-key": `ask:${a.id}` }, kick(coachName()), el("h2", { class: "sm" }, a.question),
      el("div", { class: "ph-ask-a" }, ...a.answers.map((x) => el("button", { class: "ph-chip", onclick: async () => {
        Draft.set(`ask:${a.id}`, x.id);
        if (await changeGym((g) => L.gymActions.answerAsk(g, a.id, x.id, today()))) toast(ASK_SAY[x.id] || "Noted.");
      } }, x.label))));
  }

  function stepsCard() {
    const st = S.coach && S.coach.steps;
    if (!st || !(Number(st.target) > 0)) return null;
    const f = (n) => Math.round(Number(n) || 0).toLocaleString("en-US");
    const pct = Math.max(0, Math.min(100, ((Number(st.today) || 0) / Number(st.target)) * 100));
    // coach (2026-12-09): one walking line under the bar. Today's count only counts if the plan was made today
    // (it is as fresh as the last Health sync to the PC), so the line says when it is from.
    const gen = S.coach.generated || "", genDay = gen ? L.addDays(gen.slice(0, 10), Number(gen.slice(11, 13)) < 2 ? -1 : 0) : "";
    const fresh = genDay === today() && st.today != null;
    const nudge = fresh && L.stepsNudge ? L.stepsNudge(Number(st.today), Number(st.target), ((h) => (h < 2 ? h + 24 : h))(new Date().getHours())) : null;
    const text = `${f(st.today)} / ${f(st.target)} today · ${f(st.avg)} avg` + (Number(st.goal) > Number(st.target) ? ` (goal ${f(st.goal)})` : "");
    return el("section", { class: "card ph-steps", "data-key": "steps" },
      el("div", { class: "ph-steps-top" }, el("small", {}, "Steps"), el("b", {}, text)),
      el("div", { class: "ph-bar", role: "progressbar", "aria-valuemin": "0", "aria-valuemax": String(st.target), "aria-valuenow": String(Number(st.today) || 0), "aria-label": "Steps today" },
        el("i", { style: `width:${pct.toFixed(1)}%` })),
      nudge ? el("p", { class: `ph-nudge ${nudge.kind}` }, nudge.text, el("small", {}, ` · as of ${gen.slice(11, 16)}`)) : null);
  }

  // waistSheet (the tape-measure sheet) lives in app.js so the PC Body page opens the same one (13 Dec)

  function viewToday() {
    const t0 = today(), [, m, d] = t0.split("-").map(Number);
    const rem = S.tasks.filter((t) => t.active && t.rotate && t.rotate !== "stretch" && !/stretch/i.test(t.name) && (t.next_due <= t0 || t.last_done === t0));
    const due = S.tasks.filter((t) => t.active && !t.rotate && t.next_due <= t0).sort((a, b) => (!!b.priority - !!a.priority) || a.next_due.localeCompare(b.next_due));
    const w = S.weather, wd = (S.days[t0] || {}).weather;
    const pills = rem.map((t) => {
      const done = t.last_done === t0 && t.next_due > t0;
      const cr = t.rotate === "creatine", crLock = cr && !done && crDoses(t) && crFirst() && Date.now() - crFirst() < CR_LOCK_S * 1000;
      return el("button", { class: `ph-pill${done ? " done" : ""}`, "data-key": `rem:${t.id}`, disabled: crLock ? "" : null, onclick: () => (done ? toast(`${t.name}: done today.`) : cr ? takeCreatine(t) : remSheet(t)) },
        icon(done ? "check" : "bell"), cr ? creatineLabel(t, done) : t.name.replace(/^daily\s+/i, "").replace(/^./, (c) => c.toUpperCase()) + (!done && t.minutes ? ` · ${t.minutes} min` : ""));
    });
    if (L.weighStatus(S.gym, t0).due) pills.push(el("button", { class: "ph-pill", "data-key": "weigh-due", onclick: weighSheet }, icon("scale"), "Weigh in"));
    // spec §11: the Sunday waist check, a reminder (not a chore): only on Sunday, gone once logged or the day ends
    const wst = L.waistStatus ? L.waistStatus(S.gym, t0, S.coach && S.coach.waist) : null;
    if (wst && wst.due)
      pills.push(el("button", { class: "ph-pill", "data-key": "waist-due", onclick: waistSheet }, icon("scale"), wst.monthly ? "Measure waist, shoulders, arm" : "Measure your waist"));
    const out = [head("Today", `${L.LONG[L.weekday(t0)]} ${d} ${L.MONTHS[m - 1]}`,
      [w || wd ? el("p", { class: "ph-wx" }, w ? `${WX[w.icon] || ""} ${w.temp}°` : `${WX[wd.icon] || ""} ${wd.max}°`) : null, ...pills])];
    // the Sunday weekly review (week_review.json from the PC): Sunday, and Monday until noon for last week
    if (typeof WeekReview !== "undefined") {
      if (S.review === undefined) {
        S.review = WeekReview.cached(Store);
        WeekReview.load(Store).then((d) => { const was = JSON.stringify(S.review); S.review = d; if (JSON.stringify(d) !== was) render(); });
      }
      if (WeekReview.due(S.review)) { const rv = WeekReview.compact(S.review); if (rv) { rv.dataset.key = "review"; out.push(rv); } }
    }
    out.push(weekCard(t0));
    const gym = gymToday(t0);
    if (gym) out.push(gym);
    const steps = stepsCard();
    if (steps) out.push(steps);
    const ask = askCard();
    if (ask) out.push(ask);

    const mins = due.reduce((a, t) => a + (t.minutes || 0), 0);
    const list = el("section", { class: "card ph-list", "data-key": "chores" });
    for (const t of due) {
      const late = L.overdueBy(t, t0);
      const sub = [late > 0 ? `Overdue ${late} day${late === 1 ? "" : "s"}` : "", t.minutes ? fmtMinutes(t.minutes).replace(/m$/, " min") : "",
        late > 0 ? "" : L.describeRule(t.rule)].filter(Boolean).join(" · ");
      list.append(el("div", { class: "ph-row", "data-key": `task:${t.id}`, "data-exit": "" },
        el("button", { class: "ph-check", "aria-label": `Done: ${t.name}`, onclick: () => { buzz(10); changeTask(t.id, (x) => L.complete(x, false, today()), `Done: ${t.name}`); } }, el("i")),
        el("button", { class: "ph-row-main", onclick: () => choreSheet(t) },
          el("b", {}, t.name), sub ? el("small", { class: late > 0 ? "late" : "" }, sub) : null)));
    }
    const sec = el("div", { class: "ph-sec" }, kick("Later today", mins ? `~${fmtMinutes(mins).replace(/m$/, " min")}` : null),
      due.length ? list : el("section", { class: "card ph-list" }, el("p", { class: "ph-none" }, "No chores waiting at home.")));
    out.push(sec);
    return out;
  }

  // ---------------------------------------------------------------- Gym tab
  function tile(name, big) {
    const v = L.tileWeight(S.gym, name, target(name), L.addDays(today(), 1));      // never a bare "–" (the owner, 16 Dec)
    return lk(el("div", { class: `ph-lift${big ? "" : " sm"}` },
      el("small", {}, shortEx(name)),
      el("b", { class: v.find ? "find" : "" }, v.big, v.unit ? el("i", {}, v.unit) : null),
      el("small", { class: "r" }, v.sub)), name, false);
  }

  function gymDaySheet(x, e, labels) {
    const t0 = today(), acts = [];
    let close;
    const run = (fn) => () => { close(); fn(); };
    const what = (e.status === G.PLANNED || e.status === G.DONE) ? labels[x] : null;
    const state = e.status === G.DONE ? "Gym done" : e.status === G.PLANNED ? `Gym at ${S.gym.time}` : STATUS[e.status][0];
    if (e.status === G.DONE) {
      const watch = (S.gym.watch || []).includes(x);        // from the Apple Watch: nothing to remove, a session can be logged
      acts.push(el("button", { class: "primary", onclick: run(() => sessionSheet(x)) }, watch ? "Log the session" : "Edit session"));
      if (!watch && window.WorkoutHistory && !((S.gym.workouts || {})[x] || {}).open) acts.push(el("button", { class: "ghost", onclick: run(() => WorkoutHistory.openDay(x, { onEdit: sessionSheet })) }, "See session details"));
      if (!watch) acts.push(el("button", { class: "ghost", onclick: run(() => {
        const undo = () => changeGym((s) => L.gymActions.markDone(s, x, false), "Visit removed.");
        const sum = workoutSummary((S.gym.workouts || {})[x]);
        sum ? confirmSheet("Remove this visit?", `${dayName(x)} · ${sum} will be deleted.`, "Remove", undo) : undo();
      }) }, "Remove visit"));
    } else {
      // coach, 2026-12-09: the next planned session starts here; any other planned day can be done today or moved
      const nextUp = Object.keys(labels).filter((d) => d >= t0 && !S.gym.sessions[d]).sort()[0];
      if (e.status === G.PLANNED && x === nextUp) acts.push(el("button", { class: "primary", onclick: run(() => startSheet(t0, (planFor(x, labels) || {}).groups)) }, "Start session"));
      else if (x === t0) acts.push(el("button", { class: "primary", onclick: run(() => startSheet(x)) }, "Start a session"));
      if (x < t0) acts.push(el("button", { class: "ghost", onclick: run(() => sessionSheet(x)) }, "Log a visit"));
      if (e.status === G.PLANNED) acts.push(el("button", { class: "ghost", onclick: run(() => changeGym((s) => L.gymActions.skip(s, x), "Moved to another day.")) }, "Not this day"));
      else if (e.status === G.SKIPPED || S.gym.picked.includes(x)) acts.push(el("button", { class: "ghost", onclick: run(() => changeGym((s) => L.gymActions.reset(s, x), "Back to the automatic plan.")) }, "Back to the automatic plan"));
      else if (x >= t0) acts.push(el("button", { class: "ghost", onclick: run(() => changeGym((s) => L.gymActions.pick(s, x), `Gym planned for ${dayName(x)}.`)) }, "Plan gym this day"));
    }
    // what the day holds (coach, 2026-12-09): planned exercises with targets, the logged session, or "Skipped"
    let body = null;
    if (e.status === G.PLANNED) {
      const plan = planFor(x, labels), coachDay = !!(S.coach && S.coach.for === x);
      if (plan && plan.names.length) body = el("div", { class: "ph-tile ph-lines" }, ...plan.names.map((nm) => {
        const t = coachDay ? target(nm) : null, lw = t ? null : L.lastWeight(S.gym, nm, x);
        const sub = t ? aimLine(t, "", nm, x) : lw && lw.kg != null ? `last ${L.weightText(lw.kg)}` : "";
        return lk(el("div", { class: "ph-line col" }, el("b", {}, shortEx(nm)), sub ? el("small", {}, sub) : null), nm);
      }));
      const moves = L.moveChoices(S.gym, x, t0, gymBusy);
      const splitIx = S.gym.splits.findIndex((sp) => sp.name === labels[x]);
      if (moves.length) acts.splice(1, 0, el("button", { class: "ghost", onclick: run(() => moveSheet(x, moves, splitIx)) }, "Move to…"));
      // coach, 2026-12-09: make this split the next planned session; the rotation carries on after it
      const nextUp2 = Object.keys(labels).filter((d) => d >= t0 && !S.gym.sessions[d]).sort()[0];
      if (x !== nextUp2 && splitIx >= 0 && L.gymActions.makeNext)
        acts.unshift(el("button", { class: "primary", onclick: run(() => changeGym((g) => L.gymActions.makeNext(g, splitIx, today()), `${S.gym.splits[splitIx].name} is your next session.`)) }, "Move to next session"));
    } else if (e.status === G.DONE) {
      const w = (S.gym.workouts || {})[x];
      if (w && w.exercises.some((z) => z.done)) body = exRows(w, x);
    }
    const nt = acts.findIndex((b) => b.textContent === "Not this day");
    if (nt >= 0) acts.push(acts.splice(nt, 1)[0]);            // the quiet option goes last
    const head = e.status === G.MISSED ? "Skipped" : state;
    const estDay = e.status === G.PLANNED && S.coach && S.coach.for === x && S.coach.estimate ? S.coach.estimate.text : null;
    close = sheet(dayName(x), [head, what || e.why, estDay].filter(Boolean).join(" · "), el("div", {}, body, el("div", { class: "ph-acts" }, ...acts)));
  }
  function moveSheet(frm, moves, splitIx) {
    let close;
    const go = (to) => async () => { close(); await changeGym((g) => L.gymActions.moveSession(g, frm, to, splitIx >= 0 ? splitIx : undefined, today()), `Moved to ${L.NAMES[L.weekday(to)]}.`); };
    close = sheet("Move to…", dayName(frm), el("div", { class: "ph-tile ph-opts" }, ...moves.map((m) =>
      el("button", { onclick: go(m.date) }, el("b", {}, dayName(m.date)), m.note ? el("small", {}, m.note) : null))));
  }

  function gymStrip(t0, labels) {
    const page = (mon) => el("div", { class: "ph-gstrip" }, ...gymWeek(mon).map((e, i) => {
      const x = e.date, done = e.status === G.DONE, plan = e.status === G.PLANNED;
      const cls = done ? "done" : x === t0 ? "today" : plan ? "plan" : e.status === G.MISSED ? "missed" : "rest";
      return el("button", { class: `ph-gday ${cls}`, "aria-label": `${dayName(x)}: ${e.status === G.MISSED ? "Skipped" : STATUS[e.status][0] || "planned"}`, onclick: () => gymDaySheet(x, e, labels) },
        el("small", {}, L.NAMES[i].charAt(0)), el("b", {}, done ? icon("check") : String(Number(x.slice(8)))),
        el("small", { class: "l" }, (done || plan) && labels[x] ? shortSplit(labels[x]) : e.status === G.MISSED ? "Skipped" : "—"));
    }));
    const mon = L.mondayOf(t0);
    return el("section", { class: "card ph-gweek", "data-key": "gweek" }, el("div", { class: "ph-gpages" }, page(mon), page(L.addDays(mon, 7))));
  }

  // a new best: heavier than anything logged before that day (and not the first time)
  function isBest(name, e, day) {
    if (e.kg == null) return false;
    let best = null;
    for (const iso of Object.keys(S.gym.workouts || {})) {
      if (iso >= day) continue;
      for (const x of S.gym.workouts[iso].exercises || []) if (x.done && x.kg != null && x.name.toLowerCase() === name.toLowerCase() && (best === null || x.kg > best)) best = x.kg;
    }
    return best !== null && e.kg > best;
  }
  const exRows = (w, day) => el("div", { class: "ph-exs" }, ...w.exercises.filter((e) => e.done).map((e) => lk(el("div", { class: `ph-ex${L.isExtra(e) || L.isNested(e) ? " ph-ex-x" : ""}` },
    el("div", { class: "grow" }, el("b", {}, (L.isExtra(e) || L.isNested(e) ? "+ " : "") + shortEx(e.name)), el("small", {}, (L.isExtra(e) || L.isNested(e) ? (e.extra_of ? `Extra with ${shortEx(e.extra_of)} · ` : "Extra · ") : "") + setsLine(e))),
    !L.isExtra(e) && isBest(e.name, e, day) ? el("span", { class: "ph-best" }, "New best") : null), e.name)));

  // Stats (coach_plan.json "stats", coach 2026-12-09): lifts, 8 weeks of consistency, recent bests. Numbers come straight from the coach.
  function spark(vals) {
    const v = (vals || []).map(Number).filter((x) => isFinite(x));
    if (v.length < 2) return null;
    const lo = Math.min(...v), hi = Math.max(...v), W = 64, H = 22, sp = hi - lo || 1;
    const pts = v.map((y, i) => `${((i / (v.length - 1)) * W).toFixed(1)},${(H - 2 - ((y - lo) / sp) * (H - 4)).toFixed(1)}`).join(" ");
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`); svg.setAttribute("class", "ph-spark"); svg.setAttribute("aria-hidden", "true");
    const pl = document.createElementNS("http://www.w3.org/2000/svg", "polyline");
    pl.setAttribute("points", pts); svg.append(pl);
    return svg;
  }
  function statsCard() {
    const st = S.coach && S.coach.stats;
    if (!st) return null;
    const lifts = Array.isArray(st.lifts) ? st.lifts.filter((x) => x && x.e1rm != null) : [];
    const weeks = Array.isArray(st.weeks) ? st.weeks : [], goal = Number(st.goal) || 0;
    const parts = [];
    if (lifts.length) parts.push(el("div", { class: "ph-slifts" }, ...lifts.map((x) => {
      const ch = Number(x.change) || 0, need = Number(x.need);
      return el("div", { class: "ph-slift" }, x.pct != null ? ring(x.pct) : null,
        el("div", { class: "grow" }, el("small", {}, x.label), el("b", {}, `≈ ${kgNum(x.e1rm)} kg`),
          el("small", { class: ch > 0 ? "mint" : "" }, `${ch > 0 ? "+" : ""}${kgNum(ch)} kg in 8 weeks`),
          x.pct != null ? el("small", {}, need > 0 ? `${kgNum(Math.round(need * 2) / 2)} kg to go · strength for your size` : "Strong for your size") : null),
        el("div", { class: "ph-sside" }, spark(x.trend)));
    })));
    const streak = Number(st.streak) || 0, year = Number(st.year) || 0;
    if (streak || year) parts.push(el("div", { class: "ph-sline" },
      streak ? el("span", { class: "ph-streak" }, icon("flame"), `${streak} week${streak === 1 ? "" : "s"} on goal in a row`) : null,
      year ? el("span", {}, `${year} sessions this year`) : null));
    if (weeks.length && goal) {
      const top = Math.max(goal, ...weeks.map((w) => Number(w.n) || 0));
      parts.push(el("div", { class: "ph-cons" },
        el("div", { class: "ph-wbars", role: "img", "aria-label": `Sessions per week, last ${weeks.length} weeks` },
          el("span", { class: "goal", style: `bottom:${((goal / top) * 100).toFixed(1)}%` }),
          ...weeks.map((w, i) => el("i", { class: i === weeks.length - 1 ? "now" : (Number(w.n) || 0) >= goal ? "ok" : "", style: `height:${Math.max(4, ((Number(w.n) || 0) / top) * 100).toFixed(1)}%` }))),
        st.on_goal != null ? el("small", {}, `${st.on_goal} of last 7 weeks on goal`) : null));
    }
    const pbs = Array.isArray(st.best_list) ? st.best_list.filter((b) => b && b.name) : [];
    if (pbs.length) parts.push(el("div", { class: "ph-pbs" }, ...pbs.map((b) => lk(el("span", { class: "ph-pb" },
      `${shortEx(b.name)} ${b.kg != null ? kgNum(b.kg) : "BW"}${b.reps ? ` × ${b.reps}` : ""} · ${b.date ? L.NAMES[L.weekday(b.date)] : ""}`), b.name, false))));
    return parts.length ? el("section", { class: "card ph-stats-card", "data-key": "stats" }, el("h2", { class: "sm" }, "Stats"), ...parts) : null;
  }

  // body weight: the 7-day average (as the coach uses it), a sparkline, and the coach's pace
  function weightCard(t0) {
    const wk = Object.keys(S.gym.weights || {}).sort(), ws = L.weighStatus(S.gym, t0), pc = S.coach && S.coach.pace;
    let avg = null;
    if (wk.length) { const last = wk[wk.length - 1], win = wk.filter((x) => L.daysBetween(x, last) < 7); avg = win.reduce((a, x) => a + Number(S.gym.weights[x]), 0) / win.length; }
    if (pc && pc.latest != null) avg = Number(pc.latest);
    const line = pc && pc.rate != null ? `${pc.rate > 0 ? "−" : "+"}${kgNum(Math.abs(pc.rate))} kg/wk${pc.verdict === "on" && pc.projected_label ? ` · on pace for ${kgNum(pc.goal)} kg around ${pc.projected_label}` : pc.title ? ` · ${pc.title.toLowerCase()}` : ""}`
      : pc && pc.title ? pc.title : "";
    return el("section", { class: "card ph-bw", "data-key": "weight" },
      el("div", { class: "grow" }, el("small", {}, "Body weight · 7-day average"),
        el("b", {}, avg != null ? `${avg.toFixed(1)} kg` : "No weigh-ins yet"), line ? el("p", { class: "ph-pace" }, line) : null),
      el("div", { class: "ph-sside" }, spark(wk.slice(-12).map((x) => S.gym.weights[x])),
        el("button", { class: ws.due ? "primary sm" : "ghost sm", onclick: weighSheet }, "Weigh in"),
        el("button", { class: "ghost sm", onclick: () => waistSheet({ all: true }) }, "Measure waist, shoulders, arm")));
  }
  function ring(pct) {
    const NS = "http://www.w3.org/2000/svg", r = 19, C = 2 * Math.PI * r, v = Math.max(0, Math.min(1, Number(pct) || 0));
    const svg = document.createElementNS(NS, "svg"); svg.setAttribute("viewBox", "0 0 44 44"); svg.setAttribute("class", "ph-ring"); svg.setAttribute("aria-hidden", "true");
    const mk = (cls, extra) => { const c = document.createElementNS(NS, "circle"); c.setAttribute("cx", "22"); c.setAttribute("cy", "22"); c.setAttribute("r", String(r)); c.setAttribute("class", cls); for (const k in extra) c.setAttribute(k, extra[k]); return c; };
    svg.append(mk("bg", {}), mk("fg", { "stroke-dasharray": `${(C * v).toFixed(1)} ${C.toFixed(1)}`, transform: "rotate(-90 22 22)" }));
    return el("div", { class: "ph-ringbox" }, svg, el("b", {}, `${Math.round(v * 100)}%`));
  }

  // The owner, 16 Dec: "I want to see my workout history, tap on a session and see all the details" (web/history.js)
  function historyRow() {
    const n = WorkoutHistory.sessions(S.gym, S.coach).length;
    return gymRows("hist", [[ "book", "#6b7cff", "Workout history", n ? `${n} finished session${n === 1 ? "" : "s"}` : "Your finished sessions will show here.", () => WorkoutHistory.openList({ onEdit: sessionSheet }),
      `Workout history, ${n ? `${n} finished session${n === 1 ? "" : "s"}` : "none yet"}. Open the list` ]]);
  }
  // GO's iOS grouped list: one rounded card, a coloured icon tile, title + subtitle and a chevron per row ([icon, colour, title, sub, onclick, aria-label])
  function gymRows(key, rows) {
    return el("section", { class: "gt-card gt-list", "data-key": key }, ...rows.map(([ic, color, title, sub, fn, label]) => el("button", { class: "gt-row gx-row", "aria-label": label || title, onclick: fn },
      el("span", { class: "gt-sq big", style: `background:${color}` }, TabKit.ico(ic)), el("div", { class: "gt-lm" }, el("b", {}, title), sub ? el("small", {}, sub) : null), TabKit.ico("chev", "gt-i chev"))));
  }

  // The Gym tab (2026-12-18, the owner): GO's date eyebrow + big title, an iOS segmented control (Train / Coach C / Strength / Body), and under it
  // Train (everything the Gym tab had, restyled) or GO's stat pages (web/tab-coach.js, tab-strength.js, tab-body.js), drawn from S.coach.
  // Coach C is never pushed: no pop-up, no badge; an open session keeps the tab on Train.
  let gymSeg = "train";
  const SEGS = [["train", "Train", () => viewTrain().slice(1)], ["coach", "Coach C", () => TabCoach.view().slice(1)],
    ["strength", "Strength", () => TabStrength.view().slice(1)], ["body", "Body", () => TabBody.view().slice(1)]];
  function viewGym() {
    if (typeof TabKit === "undefined" || typeof TabCoach === "undefined") return viewTrain();
    if (shownTab !== "gym") gymSeg = "train";        // coming from another tab (or resuming an open session): Train
    const t0 = today(), [, m, d] = t0.split("-").map(Number);
    const seg = el("div", { class: "gx-seg", role: "tablist", "aria-label": "Gym" }, ...SEGS.map(([k, label]) =>
      el("button", { class: k === gymSeg ? "on" : "", role: "tab", "aria-selected": String(k === gymSeg), onclick: () => { gymSeg = k; scrollTo(0, 0); render(); } }, label)));
    const body = (SEGS.find((x) => x[0] === gymSeg) || SEGS[0])[2]();
    return [el("div", { class: `gym-view gx-${gymSeg}`, "data-tab": "gym" }, head("Gym", `${L.LONG[L.weekday(t0)]} ${d} ${L.MONTHS[m - 1]}`), seg, ...body)];
  }
  function viewTrain() {
    const t0 = today(), labels = gymLabels(14), out = [head("Gym")];     // out[0] is dropped by viewGym
    out.push(typeof TabSchedule !== "undefined" ? TabSchedule.build(t0, render, { time: true, onDay: (x, e) => gymDaySheet(x, e, gymLabels(14)) }) : gymStrip(t0, labels));
    const live = L.openWorkout(S.gym), doneToday = S.gym.sessions[t0] && live !== t0;
    const upcoming = Object.keys(labels).filter((x) => x >= t0 && !S.gym.sessions[x]).sort();
    let first = null;
    const away = L.awayNow ? L.awayNow(S.gym, t0) : null;
    if (away && !(live && S.gym.sessions[live])) {
      out.push(awayCard(t0, away));
      if (window.WorkoutHistory) out.push(historyRow());   // strength moved to the Strength segment (heaviest sets, no est. max)
      return out;
    }
    const aa = !live && L.awayAsk ? L.awayAsk(S.gym, t0) : null;
    if (aa) out.push(awayAskCard(aa));
    if (live && S.gym.sessions[live]) {
      const w = S.gym.workouts[live], left = w.exercises.filter((e) => !e.done && !L.isExtra(e));
      out.push(el("section", { class: "card ph-sess raised gt-hero", "data-key": "sess" },
        kick(live === t0 ? "In progress" : `Still open from ${dayName(live)}`), el("h2", {}, sessionLabel(S.gym.sessions[live])),
        w.exercises.some((e) => e.done) ? exRows(w, live) : null,
        left.length ? el("div", { class: "ph-lifts" }, ...left.slice(0, 4).map((e) => tile(e.name, true))) : null,
        el("button", { class: "primary wide ph-start", onclick: () => session(live) }, icon("play"), "Continue session")));
    } else if (doneToday) {
      const w = (S.gym.workouts || {})[t0];
      out.push(el("section", { class: "card ph-sess raised gt-hero", "data-key": "sess" },
        kick("Today · done"), el("h2", {}, sessionLabel(S.gym.sessions[t0])),   // no coach line: it's about the next session (11 Dec)
        w && w.exercises.length ? exRows(w, t0) : null,
        w && w.cardio.length ? el("p", { class: "ph-note" }, w.cardio.map(L.cardioText).join(" · ")) : null,
        el("button", { class: "ghost wide", onclick: () => sessionSheet(t0) }, "Edit session")));
    } else {
      first = upcoming[0] || t0;
      const plan = planFor(first, labels);
      if (plan) {
        const isToday = first === t0, c = S.coach || {};
        const notes = [plan.split && L.primer(S.gym, plan.split) ? (/jump/i.test(L.primer(S.gym, plan.split)) ? "Jump primer first" : "Primer first") : "",
          finPlan() ? (c.finisher_note && c.for === first ? (isToday ? c.finisher_note : `Finisher on ${dayName(first)}: one of your shorter sessions`) : "Stairmaster finisher") : "",
          c.easy ? c.easy.title : ""].filter(Boolean);
        out.push(el("section", { class: "card ph-sess raised gt-hero", "data-key": "sess" },
          kick(isToday ? `Today · ${S.gym.time}${sessMin(first, plan)}` : `Next session · ${dayName(first)}`), el("h2", {}, plan.name),
          coachInCard(plan.name, coachBrief(plan)[0]),
          plan.names.length ? el("div", { class: "ph-lifts" }, ...plan.names.map((n) => tile(n, true))) : null,
          planFits(plan.name) ? milestoneLine() : null,
          notes.length ? el("p", { class: "ph-note" }, notes.join(" · ")) : null,
          el("button", { class: `${isToday ? "primary" : "ghost"} wide ph-start`, onclick: () => startSheet(t0) }, icon("play"),
            isToday ? `Start ${plan.name}` : "Start it today")));
      }
    }
    // Coach C's phone layout (2026-12-10): week strip, session card (with his line + the main lift's milestone),
    // strength per kg, one neutral phase row. Charts, stats, steps and lists stay on the PC / Today.
    if (out.length === 2 && !(live && S.gym.sessions[live])) { const cc = coachInCard(); if (cc) out.push(el("section", { class: "card ph-sess", "data-key": "coach" }, cc)); }
    if (window.WorkoutHistory) out.push(historyRow());   // strength moved to the Strength segment (heaviest sets, no est. max)
    out.push(phaseRow(t0));
    out.push(gymRows("more", [...(live ? [] : [["away", "#e0a24a", "I'm away for a while", "Holiday, sick or injured: pauses your plan", awaySheet]]), ["tool", "#6b6b73", "Developer tools", "Test the rest alert, get the newest version", testSheet]]));
    return out;
  }

  // Developer tools (the owner, 2026-12-11): try flows without a gym session. Nothing here writes gym, chore or shopping data.
  function testSheet() {
    const VER = "rhythm-web";   // the shell cache name below says which version is running
    const info = el("p", { class: "sub ph-testinfo" }, "…");
    caches.keys().then((k) => { info.textContent = [
      `Version: ${(k.find((x) => /shell/.test(x)) || "no cache").replace(/^chores-shell-/, "")}`,
      `Screen ${screen.width}×${screen.height} · page ${innerWidth}×${innerHeight}${document.documentElement.classList.contains("ios-short") ? " · iOS cuts the bottom short" : ""}`,
      `Rest alert: ${restAlertOn() ? "on" : "off"} · ${restVia() === "shortcut" ? "old Shortcut way" : RestPush.label()}`].join("\n"); }).catch(() => { info.textContent = VER; });
    const row = (title, sub, fn) => el("button", { onclick: fn }, el("b", {}, title), el("small", {}, sub));
    const lastPing = el("p", { class: "sub ph-testinfo" }, "");
    const close = sheet("Developer tools", "Safe to press: none of these change your sessions, chores or shopping.",
      el("div", { class: "ph-tile ph-opts" },
        // exactly the path a real set takes (pingRest after saving a set), 10 s and 1 min (the owner, 2026-12-11)
        row("Test a real rest: 10 seconds", "Same as saving a set. Lock the phone or swipe home: “Rest over” pings in 10 s", () => { close(); pingTest(10); }),
        row("Test a real rest: 1 minute", "Same path, 60 s", () => { close(); pingTest(60); }),
        row(restAlertOn() ? "Turn Rest alert off" : "Turn Rest alert on", "During a session, each saved set then pings you when its rest is over", () => { close(); restAlertSet(!restAlertOn()); }),
        row("Get the newest version", "Clears the app's saved copy and reloads (your data stays)", async () => {
          try { for (const k of await caches.keys()) await caches.delete(k); } catch { /* ignore */ }
          location.reload(); })),
      info, lastPing);
    RestPush.last().then((l) => { if (l) lastPing.textContent = `Last ping: ${l.status >= 200 && l.status < 300 ? "handed to the phone's push service" : l.status === 404 || l.status === 410 ? "the phone had dropped its registration (fixed on the next rest)" : "failed"} (${l.status}) at ${new Date(l.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}`; }).catch(() => {});
  }

  // spec §18 (the owner OK'd 2026-12-10): "I'm away" freezes the plan; on holiday one optional short keep-alive session a week
  const AWAY_LABEL = { holiday: "Holiday", sick: "Sick", injured: "Injured", other: "Other" };
  function awaySheet() {
    let close, why = "holiday";
    const to = el("input", { type: "date", min: today(), "aria-label": "Back on (optional)" });
    const seg = el("div", { class: "ph-seg" }, ...L.AWAY_WHYS.map((w) => el("button", { "data-w": w, onclick: () => { why = w; paint(); } }, AWAY_LABEL[w])));
    const paint = () => { for (const b of seg.children) { b.classList.toggle("on", b.dataset.w === why); b.setAttribute("aria-pressed", String(b.dataset.w === why)); } };
    close = sheet("I'm away", "Plan, streaks and weight calls pause until you're back.",
      el("div", { class: "ph-away-sheet" }, kick("Reason"), seg, kick("Back on (optional)"), to,
        el("div", { class: "row end" }, el("button", { class: "ghost", onclick: () => close() }, "Cancel"),
          el("button", { class: "primary", onclick: async () => {
            close();
            await changeGym((g) => L.gymActions.setAway(g, today(), to.value || null, why, today()), "Away. Nothing to do until you're back.");
          } }, "Start away mode"))));
    paint();
  }
  function awayCard(t0, a) {
    const c = (S.coach && S.coach.away) || {}, ka = a.why === "holiday";
    const kaDone = ka && Object.keys(S.gym.workouts || {}).some((x) => x >= L.mondayOf(t0) && x <= t0 && S.gym.workouts[x].keepalive);
    return el("section", { class: "card ph-sess raised gt-hero", "data-key": "away" },
      kick(`Away · ${AWAY_LABEL[a.why] || "Away"}${a.to ? ` · back ${dayName(a.to)}` : ""}`), el("h2", {}, "You're away"),
      el("p", { class: "ph-note" }, c.note || "Nothing to do. Your strength holds for about three weeks."),
      ka && !kaDone ? el("p", { class: "ph-note" }, "One short session a week is enough to keep your strength while you're away.") : null,
      ka && !kaDone ? el("button", { class: "ghost wide", onclick: () => keepAlive(t0) }, icon("play"), "Short session (optional)") : null,
      el("button", { class: "primary wide ph-start", onclick: async () => {
        await changeGym((g) => L.gymActions.endAway(g, today()), "Welcome back. Your first sessions ease you in.");
      } }, "I'm back"));
  }
  async function keepAlive(day) {
    const ka = (S.coach && S.coach.away && S.coach.away.keepalive) || {};
    const lifts = ka.lifts || ["Machine Chest Press", "Leg Press", "Assisted Pull-Up", "Military Press"];
    const gs = L.GROUPS.filter((g) => ["chest", "legs", "back", "shoulders"].includes(g));
    if (await changeGym((g) => { L.gymActions.startWorkout(g, day, gs, lifts, "ok"); if (g.workouts[day]) g.workouts[day].keepalive = true; })) {
      Draft.set(`session:${day}:started`, Date.now());
      toast("2 sets each, stop 2 reps short.");
      session(day);
    }
  }
  function awayAskCard(a) {
    if (Draft.get(`away-ask:${a.since}`)) return null;
    return el("section", { class: "card ph-ask", "data-key": `away-ask:${a.since}` }, kick(coachName()), el("h2", { class: "sm" }, a.question),
      el("div", { class: "ph-ask-a" }, ...a.answers.map((x) => el("button", { class: "ph-chip", onclick: async () => {
        Draft.set(`away-ask:${a.since}`, x.id);
        if (await changeGym((g) => L.gymActions.answerAway(g, x.id, today()))) toast(x.id === "busy" ? "Noted." : "Got it. Your first sessions back ease you in.");
      } }, x.label))));
  }

  function milestoneLine() {
    const ms = board().milestone;
    if (!ms || !ms.text) return null;
    return el("p", { class: `ph-ms ${ms.reached ? "ok" : ""}` }, el("i", { "aria-hidden": "true" }, ms.reached ? "✓" : "◎"), ms.text);
  }
  // "Your strength" per session (the owner + Coach C, 2026-12-10): board.strength {headline {verdict, sub}, rows [{name, verdict, pct,
  // points, main {lift, kg, change_kg, text?}, lifts []}]}; tap a session for its lifts. Mint improving, amber slipping, never red.
  const vTone = (v) => /improv|stronger/i.test(v || "") ? "up" : /slip/i.test(v || "") ? "warn" : "";
  const signed = (v, unit) => `${v > 0 ? "↑" : v < 0 ? "↓" : "→"} ${kgNum(Math.abs(Math.round(v * 10) / 10))}${unit}`;
  function liftLine(m) {
    if (!m) return "";
    if (m.text) return m.text;
    const nm = String(m.lift || m.name || m.label || "").toLowerCase(), help = m.assisted ?? m.help ?? /assist|pull-up|pull up|dip/i.test(nm);
    const kg = m.kg == null ? "" : help && Number(m.kg) <= 0 ? "bodyweight" : `${kgNum(Math.round(Number(m.kg) * 2) / 2)} kg${help ? " help" : ""}`;
    const ch = m.change_kg != null && Math.abs(m.change_kg) >= 0.5 ? ` ${signed(Number(m.change_kg), " kg")}` : "";
    return `${nm.replace(/^assisted /, "")} ${kg}${ch}`.trim();
  }
  function strengthCard() {
    const s = board().strength || {}, hd = s.headline || { verdict: s.verdict || s.headline, sub: s.sub };
    const rows = Array.isArray(s.days) && s.days.length ? s.days : Array.isArray(s.rows) && s.rows.length && s.rows[0].name ? s.rows : (S.gym.splits || []).map((sp) => ({ name: sp.name, verdict: "Building", pct: null }));
    const row = (r) => {
      const t = vTone(r.verdict), building = /build/i.test(r.verdict || "") || r.pct == null, lifts = (r.lifts || []).filter(Boolean);
      const vals = (r.points || []).map((p) => (Array.isArray(p) ? p[1] : p));
      return el("details", { class: `ph-srow ${t} ${building ? "bld" : ""}` },
        el("summary", {}, el("div", { class: "grow" }, el("b", {}, r.name),
            el("small", {}, building ? (r.main ? liftLine(r.main) : "") : liftLine(r.main))),
          building ? el("span", { class: "ph-sv" }, "Needs 3 sessions") : el("span", { class: `ph-sv ${t}` }, el("small", {}, vShow(r.verdict)), el("b", {}, signed(Number(r.pct), "%"))),
          !building && vals.length >= 2 ? spark(vals) : null),
        lifts.length ? el("div", { class: "ph-srl" }, ...lifts.map((l) => lk(el("p", {}, el("span", { class: "grow" }, liftLine(l)),
          l.reached ? el("small", { class: "up" }, l.reached) : l.bar && l.bar.label ? el("small", {}, l.bar.label) : l.pct != null ? el("small", {}, signed(Number(l.pct), "%")) : null), l.lift || l.name, false)))
          : el("p", { class: "ph-srl none" }, "Lifts show here once each has 3 sessions."));
    };
    const tone = vTone(hd.verdict);
    return el("section", { class: "card ph-str", "data-key": "strength" }, el("small", { class: "ph-str-k" }, "Your strength"),
      el("b", { class: `ph-str-h ${tone}` }, vShow(hd.verdict) || "Trend shows after 3 sessions"), hd.sub ? el("p", { class: "ph-str-sub" }, hd.sub) : null,
      el("div", { class: "ph-srows" }, ...rows.map(row)),
      el("p", { class: "ph-str-cap" }, "Tap a session for its lifts. kg = your estimated one-rep max."),
      el("button", { class: "ghost wide ph-more", onclick: statsSheet }, "Stats for every lift", icon("chev")));
  }

  // "More stats" (the owner + Coach C, 2026-12-10): every lift grouped by session day, a bar toward its target, tap for the
  // full stats. coach_plan.json "lifts" [{name, group, verdict, pct, bar_text, bar_sub, provisional, history [[iso, best]],
  // recent [{date, sets}], best_text, since_text, milestone_text, plan_line, rule, sessions, block_start}]; texts come from the coach.
  const liftsData = () => (S.coach && Array.isArray(S.coach.lifts) ? S.coach.lifts : []);
  const statBar = (l) => el("div", { class: `ph-lbar ${vTone(l.verdict)}` },
    l.pct != null ? el("span", { class: "track" }, el("i", { style: `width:${(Math.max(0, Math.min(1, Number(l.pct))) * 100).toFixed(0)}%` })) : null,
    el("small", {}, l.bar_text || (l.sessions >= 3 ? "" : l.sessions != null ? `Trend shows after 3 sessions (${l.sessions} logged)` : "Needs 3 sessions")), l.bar_sub ? el("small", { class: "sub" }, l.bar_sub) : null);
  function statsSheet() {
    const ls = liftsData();
    if (!ls.length) return sheet("Stats for every lift", "", el("p", { class: "ph-none" }, "Your lift stats show here once the coach on your PC has worked them out."));
    const groups = [...new Set(ls.map((l) => l.group || "Other"))];
    sheet("Stats for every lift", "Each lift against its target. Tap one for its own page: stats and how to do it.",
      ...groups.map((g) => el("div", { class: "ph-sheet-sec" }, kick(g), el("div", { class: "ph-lstats" },
        ...ls.filter((l) => (l.group || "Other") === g).sort((a, b) => (b.pct != null) - (a.pct != null)).map((l) =>
          el("button", { class: "ph-lstat", onclick: () => (window.openLift ? openLift(l.name) : liftStatSheet(l)) },
            el("div", { class: "ph-lstat-top" }, el("b", {}, shortEx(l.name)), l.provisional ? el("span", { class: "ph-tag" }, "Early estimate") : null,
              el("span", { class: `ph-vw ${vTone(l.verdict)}` }, vShow(l.verdict) || ""), icon("chev")),
            l.pct == null && (l.history || []).length >= 2 ? el("div", { class: "ph-lstat-sp" }, spark(l.history.slice(-8).map((p) => p[1])), el("small", {}, l.bar_text || "")) : statBar(l)))))),
      el("p", { class: "ph-str-cap" }, "Estimated one-rep max = what you could lift for one rep, worked out from your sets."));
  }
  function liftChart(hist) {
    const v = hist.map((p) => Number(p[1])).filter(Number.isFinite);
    if (v.length < 2) return el("p", { class: "ph-none" }, "A chart after 2 sessions.");
    const W = 320, H = 120, lo = Math.min(...v), hi = Math.max(...v), sp = hi - lo || 1;
    const xy = v.map((y, i) => [8 + (i / (v.length - 1)) * (W - 16), H - 14 - ((y - lo) / sp) * (H - 34)]);
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`); svg.setAttribute("class", "ph-lchart"); svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", `Estimated best from ${kgNum(v[0])} to ${kgNum(v[v.length - 1])} kg`);
    const [lx, ly] = xy[xy.length - 1];
    svg.innerHTML = `<polyline points="${xy.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ")}"/>` +
      xy.map(([x, y]) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2.5"/>`).join("") +
      `<text x="${Math.min(lx, W - 30).toFixed(1)}" y="${Math.max(12, ly - 8).toFixed(1)}">${kgNum(Math.round(v[v.length - 1] * 2) / 2)}</text>` +
      `<text class="lo" x="8" y="${H - 2}">${hist[0][0].slice(5).split("-").reverse().join("/")}</text>`;
    return svg;
  }
  function liftStatSheet(l) {
    const hist = (l.history || []).filter((p) => Array.isArray(p)), bs = l.block_start || "";
    let all = false;
    const chartBox = el("div", {}), tog = el("button", { class: "tog sm" });
    const paint = () => {
      const h = all || !bs ? hist : hist.filter((p) => p[0] >= bs);
      chartBox.replaceChildren(liftChart(h.length >= 2 ? h : hist));
      tog.textContent = all ? "This block" : "All time"; tog.setAttribute("aria-pressed", String(all));
    };
    tog.onclick = () => { all = !all; paint(); };
    paint();
    const fmtSets = (sets) => (sets || []).map((x) => `${x.kg != null ? kgNum(x.kg) : "BW"}×${x.reps ?? "?"}`).join("  ");
    const recent = (l.recent || []).slice(0, 5);
    const facts = [l.best_text ? ["Best set", l.best_text] : null, l.since_text ? ["Strength change this block", l.since_text] : null,
      l.milestone_text ? ["Next milestone", l.milestone_text] : null, l.plan_line ? ["Plan for next session", l.plan_line] : null,
      l.sessions != null ? ["Sessions logged", String(l.sessions)] : null].filter(Boolean);
    sheet(shortEx(l.name), vShow(l.verdict) || "",
      l.pct != null || l.bar_text ? statBar(l) : null,
      el("div", { class: "ph-sheet-sec" }, el("div", { class: "ph-kick" }, el("span", {}, "Estimated one-rep max"), tog), chartBox),
      facts.length ? el("div", { class: "ph-tile ph-lines" }, ...facts.map(([k, v]) => el("div", { class: "ph-line" }, el("small", {}, k), el("b", {}, v)))) : null,
      l.rule ? el("p", { class: "ph-cline" }, el("i", {}, "!"), l.rule) : null,
      recent.length ? el("div", { class: "ph-sheet-sec" }, kick("Last sessions"), el("div", { class: "ph-tile ph-lines" },
        ...recent.map((r) => el("div", { class: "ph-line" }, el("small", {}, dayName(r.date)), el("b", {}, fmtSets(r.sets)))))) : null,
      el("p", { class: "ph-str-cap" }, "Estimated one-rep max = what you could lift for one rep, worked out from your sets."));
  }
  function phaseRow(t0) {
    const b = board(), pc = (S.coach && S.coach.pace) || {}, ws = L.weighStatus(S.gym, t0);
    const line = b.phase_line || (pc.latest != null ? `Getting to ${kgNum(pc.goal || 85)} · ${Number(pc.latest).toFixed(1)} kg` : "Weigh in to start your trend");
    return el("section", { class: "card ph-phase", "data-key": "phase" }, el("span", { class: "grow" }, line),
      el("button", { class: ws.due ? "primary sm" : "ghost sm", onclick: weighSheet }, "Weigh in"));
  }

  // Coach card (the owner, 2026-12-09: "only the most important parts"; coach: collapsed to the title mid-session).
  // coach_plan.json: message {title, body}, patterns (news only, max 2, maybe one "ok"), forecast (weight only).
  // Shows the title + the coach's one ask (message.short), one pattern line, one forecast line (only when it has a date).
  function coachCard(inSession) {
    const c = S.coach || {}, m = c.message;
    if (!m || !m.title) return null;
    const card = el("section", { class: `card ph-coach ${inSession ? "mini" : ""}`, "data-key": "coach" }, kick(coachName()), el("h2", { class: "sm" }, m.title));
    if (inSession) return card;
    const ask = m.short || (m.body || "").split(/(?<=[.!?])\s+/)[0];
    if (ask) card.append(el("p", { class: "ph-cbody" }, ask));
    const pat = (c.patterns || [])[0];
    if (pat && pat.what) card.append(el("p", { class: `ph-cline ${pat.kind}` },
      el("i", {}, pat.kind === "up" || pat.kind === "ok" ? "↑" : pat.kind === "down" ? "↓" : "!"), pat.what));
    const f = (c.forecast || [])[0];
    if (f && f.what) card.append(el("p", { class: "ph-cline fc" }, el("i", {}, "→"),
      f.when && f.confidence !== "none" ? `${f.what}: ${f.when}${f.confidence ? ` · ${f.confidence} confidence` : ""}` : `${f.what}: ${f.basis || "not enough data yet"}`));
    return card;
  }

  // ---------------------------------------------------------------- start sheet
  function startSheet(day, groups) {   // groups: a split picked from another day ("Do it today")
    if (L.finishedOn && L.finishedOn(S.gym, day)) return toast("You've already trained today. Edit today's session, or start this one tomorrow.");
    const labels = gymLabels(14);
    const plan = planFor(day, labels);
    const pair = groups ? null : L.catchUp(S.gym, day);
    const picked = new Set(groups || (plan ? plan.groups : []));
    let usePreset = true, check = "ok", close, changing = false;
    const same = (gs) => gs.length === picked.size && gs.every((g) => picked.has(g));
    const nameOf = () => {
      if (pair && same(L.GROUPS.filter((g) => pair.some((i) => S.gym.splits[i].groups.includes(g))))) return pair.map((i) => S.gym.splits[i].name.split(/[\s,&]+/)[0]).join(" + ");
      return picked.size ? sessionLabel([...picked]) : "Pick a session";
    };
    const title = el("b", { class: "ph-sh-title" });
    const splitBtns = S.gym.splits.map((sp) => [sp.groups, el("button", { onclick: () => { picked.clear(); sp.groups.forEach((g) => picked.add(g)); paint(); } }, sp.name)]);
    if (pair) {
      const both = L.GROUPS.filter((g) => pair.some((i) => S.gym.splits[i].groups.includes(g)));
      splitBtns.unshift([both, el("button", { onclick: () => { picked.clear(); both.forEach((g) => picked.add(g)); paint(); } },
        pair.map((i) => S.gym.splits[i].name).join(" + "), el("small", {}, "two days combined because last week was short"))]);
    }
    const chipBtns = L.GROUPS.map((g) => [g, el("button", { class: "tog", onclick: () => { picked.has(g) ? picked.delete(g) : picked.add(g); paint(); } }, cap1(g))]);
    const presetBtn = el("button", { class: "tog wide-tog", onclick: () => { usePreset = !usePreset; paint(); } });
    const picker = el("div", { class: "ph-picker", hidden: true },
      el("div", { class: "split-grid" }, ...splitBtns.map(([, b]) => b)),
      el("div", { class: "tog-grid" }, ...chipBtns.map(([, b]) => b)), presetBtn);
    const seg = el("div", { class: "ph-seg", role: "group", "aria-label": "How do you feel today?" },
      ...L.CHECKS.map((c) => el("button", { "data-c": c, onclick: () => { check = check === c ? null : c; paint(); } }, (L.CHECK_LABEL || {})[c] || cap1(c))));
    const info = el("div", { class: "ph-info" });
    function paint() {
      title.textContent = nameOf();
      for (const b of seg.children) { const on = b.dataset.c === check; b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); }
      for (const [gs, b] of splitBtns) b.classList.toggle("primary", same(gs));
      for (const [g, b] of chipBtns) { b.classList.toggle("on", picked.has(g)); b.setAttribute("aria-pressed", String(picked.has(g))); }
      const p = presetFor([...picked], day);
      presetBtn.style.display = p.length ? "" : "none";
      presetBtn.textContent = `Line up my preset: ${p.length} exercises`;
      presetBtn.classList.toggle("on", usePreset); presetBtn.setAttribute("aria-pressed", String(usePreset));
      const cur = plan && same(plan.groups) ? plan : null;
      const lines = check === "unwell" && L.UNWELL_HINT ? [L.UNWELL_HINT] : check === "tired" ? ["Tired: weights hold, low-rep lifts switch to high reps."] : check === "fresh" ? ["Fresh: one extra heavy set on your first main lift, and hard bursts in the finisher."] : cur ? coachBrief(cur).slice(0, 1) : [];
      info.hidden = !lines.length;
      info.textContent = lines.join(" ");
    }
    const sw = L.shortWeek(S.gym, day);
    // short week: one row per missed session, 3 chips each (the owner, 2026-12-09); stays until every row has an answer
    const whyFirst = sw && !sw.answered && !(S.gym.done || []).some((x) => x >= L.mondayOf(day) && x < day);
    const whyRows = el("div", { class: "ph-why-rows" });
    const paintWhy = () => {
      const w2 = L.shortWeek(S.gym, day) || sw;
      whyRows.replaceChildren(...w2.whys.map((cur, i) => el("div", { class: "ph-why-row" },
        el("span", { class: "ph-why-l" }, w2.missed > 1 ? `Missed session ${i + 1}` : "Missed session"),
        el("div", { class: "ph-seg" }, ...L.WHYS.map((w) => el("button", { class: cur === w ? "on" : "", "aria-pressed": String(cur === w), onclick: async () => {
          const val = cur === w ? null : w;
          if (await changeGym((g) => L.gymActions.setShortWhy(g, w2.week, val, i, w2.missed), null)) paintWhy();
        } }, L.WHY_LABEL[w]))))));
    };
    if (whyFirst) paintWhy();
    const whyBox = whyFirst ? el("div", { class: "ph-why" },
      kick(`Last week: ${sw.count} of ${sw.goal}. Why?`), whyRows,
      el("p", { class: "ph-why-hint" }, "Busy: this week catches up. Sick or something hurt: your first session back is easy.")) : null;
    const go = async () => {
      if (!picked.size) { changing = true; picker.hidden = false; return toast("Pick your session type: a split or at least one muscle group."); }
      const gs = L.GROUPS.filter((g) => picked.has(g)), p = (usePreset ? presetFor(gs, day) : []).map((nm) => (L.preferredName ? L.preferredName(S.gym, nm, day) : nm));
      const p2 = L.trimForCheck ? L.trimForCheck(check, p) : p;           // Not well: only the 2 fixed lifts
      if (await changeGym((g) => L.gymActions.startWorkout(g, day, gs, p2, check))) {
        Draft.set(`session:${day}:started`, Date.now());
        close();
        session(day);
      }
    };
    const body = el("div", { class: "ph-start-sheet" },
      el("div", { class: "ph-sh-head" },
        el("button", { class: "ph-text", onclick: () => close() }, "Cancel"), title,
        el("button", { class: "ph-text", onclick: () => { changing = !changing; picker.hidden = !changing; } }, "Change")),
      picker, whyBox,
      kick("How do you feel today?"), seg, info,
      el("button", { class: "primary wide", onclick: go }, "Start session"));
    close = sheet("Start session", "", body);
    body.closest(".sheet").classList.add("ph-bare");
    paint();
  }


  // ---------------------------------------------------------------- Shopping
  let shopFocus = false;
  // remove with Undo: puts the item back exactly (same id and place) and the rotation dates it touched
  function removeItem(i) {
    const item = JSON.parse(JSON.stringify(i)), at = S.shop.items.findIndex((x) => x.id === i.id);
    const rot = JSON.parse(JSON.stringify(S.shop.rotation || []));
    changeShop(shopRemove(i.id));
    toast(`Removed ${i.name}.`, () => changeShop((d) => {
      if (!d.items.some((x) => x.id === item.id)) d.items.splice(Math.min(Math.max(at, 0), d.items.length), 0, item);
      for (const r of d.rotation || []) { const o = rot.find((x) => x.id === r.id); if (o && `rotation:${r.id}` === (item.source || "")) r.last_bought = o.last_bought; }
    }));
  }
  function viewShop() {
    const items = S.shop.items, left = items.filter((i) => !i.done), got = items.filter((i) => i.done);
    const out = [head("Shopping", null, got.length ? el("button", { class: "ph-text fin", onclick: () => changeShop(shopFinish, `Shop finished: ${got.length} bought.`) }, "Clear bought") : null)];
    const input = el("input", { type: "text", placeholder: "Add an item", enterkeyhint: "done", autocapitalize: "sentences", "aria-label": "Add to shopping list" });
    const chips = el("div", { class: "ph-chips" });
    const fill = () => chips.replaceChildren(...(shopFocus || input.value ? shopSuggestions(input.value).slice(0, 8) : []).map((n) =>
      el("button", { class: "ph-chip", onpointerdown: (e) => e.preventDefault(), onclick: () => { changeShop(shopAdd(n)); } }, n)));
    input.addEventListener("focus", () => { shopFocus = true; fill(); });
    input.addEventListener("blur", () => { shopFocus = false; setTimeout(fill, 150); });
    const add = () => {
      const name = input.value.trim();
      if (!name) return;
      shopFocus = true;
      changeShop(shopAdd(name));
    };
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") add(); });
    input.addEventListener("input", fill);
    out.push(el("section", { class: "card ph-addfield" }, el("label", {}, icon("plus"), input), chips));
    if (shopFocus) queueMicrotask(() => { const again = document.querySelector(".ph-addfield input"); if (again) { again.focus({ preventScroll: true }); } });

    const row = (i) => el("div", { class: `ph-buy${i.done ? " got" : ""}`, "data-key": `buy:${i.id}` },
      el("button", { class: "ph-buy-main", "aria-label": i.done ? `Put ${i.name} back` : `Got ${i.name}`, "aria-pressed": String(!!i.done),
        onclick: () => { buzz(10); changeShop(shopToggle(i.id)); } },
        el("i", {}, i.done ? icon("check") : null), el("span", {}, i.name), i.note ? el("small", {}, i.note) : null),
      i.done ? null : el("button", { class: "ph-x", "aria-label": `Remove ${i.name}`, onclick: () => removeItem(i) }, icon("x")));
    out.push(el("section", { class: "card ph-buys" }, ...(left.length ? left.map(row)
      : [el("p", { class: "ph-none" }, got.length ? "Everything is in the basket." : "Nothing to buy.")])));
    if (got.length) out.push(el("div", { class: "ph-sec" }, kick("Bought"), el("section", { class: "card ph-buys" }, ...got.map(row))));
    return out;
  }

  // ---------------------------------------------------------------- the + sheet
  function addSheet() {
    let kind = "task", when = "today", touched = false, repeat = 0, mins = 0, close;
    const REPEAT = [["Once", ""], ["Every day", "every day"], ["Every week", "every week"], ["Every 2 weeks", "every 2 weeks"], ["Every month", "every month"]];
    const MINS = [0, 5, 10, 20, 30, 45, 60];
    const t0 = today(), sat = L.addDays(t0, (5 - L.weekday(t0) + 7) % 7 || 7);
    const text = el("textarea", { class: "ph-textarea", rows: 2, placeholder: "Clean bathroom", "aria-label": "What to add", autocapitalize: "sentences", enterkeyhint: "done" });
    const date = el("input", { type: "date", min: t0, "aria-label": "Pick a date", class: "ph-date" });
    const seg = el("div", { class: "ph-seg" }, ...[["task", "Task"], ["shop", "Shopping"]].map(([k, t]) =>
      el("button", { "data-k": k, onclick: () => { kind = k; paint(); text.focus(); } }, t)));
    const whenChips = el("div", { class: "ph-chips dots" });
    const shopChips = el("div", { class: "ph-chips" });
    const rep = el("button", { class: "ph-opt", onclick: () => { repeat = (repeat + 1) % REPEAT.length; paint(); } });
    const time = el("button", { class: "ph-opt", onclick: () => { mins = MINS[(MINS.indexOf(mins) + 1) % MINS.length]; paint(); } });
    const opts = el("div", { class: "ph-tile ph-optlist" }, rep, time);
    const addBtn = el("button", { class: "primary wide" });
    const title = el("b", { class: "ph-sh-title" }, "New");
    const dateLabel = () => { const [, m, d] = date.value.split("-").map(Number); return `${d} ${L.MONTHS[m - 1].slice(0, 3)}`; };
    function paint() {
      for (const b of seg.children) { const on = b.dataset.k === kind; b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); }
      const task = kind === "task";
      text.placeholder = task ? "Clean bathroom" : "Milk";
      whenChips.hidden = opts.hidden = !task;
      shopChips.hidden = task;
      whenChips.replaceChildren(...[["today", "Today"], ["tomorrow", "Tomorrow"], ["sat", L.LONG[L.weekday(sat)]]].map(([k, t]) =>
        el("button", { class: `ph-chip${when === k ? " on" : ""}`, "aria-pressed": String(when === k), onclick: () => { when = k; touched = true; paint(); } }, t)),
        el("label", { class: `ph-chip${when === "date" ? " on" : ""}` }, when === "date" && date.value ? dateLabel() : "Date…", date));
      shopChips.replaceChildren(...shopSuggestions(text.value).slice(0, 8).map((n) =>
        el("button", { class: "ph-chip", onpointerdown: (e) => e.preventDefault(), onclick: () => { changeShop(shopAdd(n), `Added ${n}.`); paint(); } }, n)));
      rep.replaceChildren(el("span", {}, el("b", {}, "Repeat"), el("small", {}, REPEAT[repeat][0])), icon("chev"));
      time.replaceChildren(el("span", {}, el("b", {}, "Time"), el("small", {}, mins ? `About ${mins} min` : "Not set")), icon("chev"));
      addBtn.textContent = task ? "Add task" : "Add to shopping list";
    }
    date.addEventListener("change", () => { if (date.value) { when = "date"; touched = true; paint(); } });
    text.addEventListener("input", () => { if (kind === "shop") paint(); });
    const send = () => {
      const v = text.value.replace(/\s+/g, " ").trim();
      if (!v) return text.focus();
      if (kind === "shop") {                      // stays open for the next item
        changeShop(shopAdd(v), `Added ${v}.`);
        text.value = ""; paint(); text.focus();
        return;
      }
      // the PC reads the line like a sentence; chips only add words when the text doesn't already say when
      const own = /\b(every|each|today|tonight|tomorrow|daily|weekly|monthly|after|on the|on (mon|tue|wed|thu|fri|sat|sun))\b|\d{1,2}[/.]\d{1,2}/i.test(v);
      const [, mm, dd] = (when === "sat" ? sat : when === "date" && date.value ? date.value : t0).split("-").map(Number);
      const day = when === "today" ? "today" : when === "tomorrow" ? "tomorrow" : `${dd}/${mm}`;
      const line = [v, own && !touched && !repeat ? "" : REPEAT[repeat][1], own && !touched ? "" : day, mins && !/\(\d+\s*m/i.test(v) ? `(${mins}m)` : ""].filter(Boolean).join(" ");
      close();
      guard(async () => {
        await Store.appendLine("inbox.txt", line);
        toast("Sent. Your PC adds it within a minute (or when it is next on).");
      });
    };
    text.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); send(); } });
    addBtn.addEventListener("click", send);
    const body = el("div", { class: "ph-add-sheet" },
      el("div", { class: "ph-sh-head" }, el("button", { class: "ph-text", onclick: () => close() }, "Cancel"), title, el("span")),
      seg, text, whenChips, shopChips, opts, addBtn);
    close = sheet("New", "", body);
    body.closest(".sheet").classList.add("ph-bare");
    paint();
    setTimeout(() => text.focus(), 60);
  }

  // ---------------------------------------------------------------- wiring
  Object.assign(VIEWS, { today: viewToday, gym: viewGym, shop: viewShop });
  const fab = document.querySelector("nav .fab");
  if (fab) fab.addEventListener("click", addSheet);
  // when anything saved changes what's shown (render()), the open session follows
  return { active, head, kick, session, startSheet, addSheet, shortEx, redraw: drawSession, get live() { return Session.live; } };
})();
