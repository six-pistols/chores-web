// The phone layout (Figma "Phone app", 2026-12): Today on the go, the Gym tab as one session card you start
// from, a full-screen session with a summary at the end, Shopping, and the + sheet. Loaded after app.js; it only
// draws: every save goes through the same actions as before (changeTask, changeGym, changeShop, Store).
// The PC app (page served by chores_service.pyw) keeps its own pages and never turns this on.
"use strict";

const Phone = (() => {
  const active = !LOCAL;
  if (!active) return { active };
  document.documentElement.classList.add("phone");

  // iOS home-screen app bug (Lucas, 2026-12-11: "navigation bar lifted"): after the keyboard has been open, or after a trip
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

  Object.assign(ICONS, {
    coach: '<path d="M4 5h16v11H9.5L5.5 19.5V16H4z"/>',
    play: '<path d="M7 5v14l11-7z"/>',
    swap: '<path d="M4 8h14M14.5 4.5L18 8l-3.5 3.5M20 16H6M9.5 12.5L6 16l3.5 3.5"/>',
    flame: '<path d="M12 21a6 6 0 0 0 6-6c0-3.5-2.5-5-3.5-8.5-.5 2-2 3-2.5 3C11 7.5 10.5 5 11 3 7.5 5.5 6 9.5 6 15a6 6 0 0 0 6 6z"/>',
    bell: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15zM10 20.5a2 2 0 0 0 4 0"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    minus: '<path d="M5 12h14"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
    chev: '<path d="M9.5 6l6 6-6 6"/>',
    back: '<path d="M14.5 6l-6 6 6 6"/>',
  });

  // ---------------------------------------------------------------- small helpers
  const kick = (text, right) => el("div", { class: "ph-kick" }, el("span", {}, text), right ? el("span", { class: "ph-kick-r" }, right) : null);
  const head = (title, over, right) => el("header", { class: "ph-head" },
    el("div", { class: "grow" }, over ? el("p", { class: "ph-over" }, over) : null, el("h1", {}, title)),
    right ? el("div", { class: "ph-head-r" }, right) : null);
  const kgNum = (kg) => String(+kg);
  const dash = (r) => `${r[0]}–${r[1]}`;
  const SHORT = [[/wide-grip.*pulldown/i, "Pulldown"], [/straight-arm/i, "Straight-arm pulldown"], [/bulgarian/i, "Split squat"],
    [/calf raise/i, "Calf raise"], [/cable lateral raise/i, "Lateral raise"], [/low-to-high cable fly/i, "Cable fly"],
    [/tricep cable pushdown/i, "Pushdown"], [/overhead tricep/i, "Overhead extension"], [/barbell forearm curl/i, "Forearm curl"],
    [/forearm cable raise/i, "Forearm raise"], [/forearm cable curl/i, "Forearm cable curl"], [/incline db curl/i, "Incline curl"],
    [/high-cable wrist curl/i, "High-cable wrist curl"], [/low-cable reverse wrist curl/i, "Reverse wrist curl"], [/45° back extension/i, "Back extension"],
    [/ez-bar reverse wrist curl/i, "Z-bar reverse wrist curl"], [/ez-bar reverse curl/i, "Z-bar reverse curl"], [/archer/i, "Archer pull"]];
  // "Back Squat" -> "Back squat": the short name used on tiles and in the coach's lines. Coach spec 2026-12-10: the
  // assisted scale shows its current name ("Dip" once bodyweight dips are done) and the pull-up keeps its grip.
  function shortEx(name) {
    const t = S.coach && S.coach.targets ? S.coach.targets[String(name).toLowerCase()] : null;
    const shown = t && t.display ? t.display : String(name);
    const grip = L.gripOf ? L.gripOf(shown) : null;
    for (const [re, s] of SHORT) if (re.test(shown)) return s;
    const n = shown.replace(/\s*\(.*?\)\s*/g, " ").trim();
    const out = n.split(" ").map((w, i) => (i === 0 || /^[A-Z]{2,}$/.test(w) ? w : w.toLowerCase())).join(" ");
    return grip ? `${out}, ${grip}${grip === "chin-up" ? "" : " grip"}` : out;
  }
  // the assisted scale (coach spec 2026-12-10): kg on an assisted exercise is the machine's help unless logged as added
  const scaleOf = (name, kg, added) => (!L.isScale || !L.isScale(name) ? null : kg == null || !(+kg > 0) ? "bodyweight" : added ? "added" : "assist");
  const kgWords = (scale, kg) => (scale === "bodyweight" ? "BW" : scale === "assist" ? `${kgNum(kg)} kg help` : scale === "added" ? `+${kgNum(kg)} kg` : `${kgNum(kg)} kg`);
  const restOf = (co, name) => (co && co.rest_s) || (L.defaultRest ? L.defaultRest(name) : 120);
  const shortSplit = (name) => { const w = String(name || "").split(/[\s,&]+/)[0]; return w === "Shoulders" ? "Shldr" : w.slice(0, 6); };
  const target = (name) => (S.coach && S.coach.targets[String(name).toLowerCase()]) || null;
  const coachName = () => (S.coach && S.coach.coach_name) || "Coach C";     // Lucas, 2026-12-10
  const buzz = (ms) => { try { if (navigator.vibrate) navigator.vibrate(ms); } catch { /* no haptics */ } };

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
    const about = (x) => (x && x.target != null ? `${shortEx(x.name).toLowerCase()} about ${x.scale ? kgWords(x.scale, x.target).replace("BW", "bodyweight") : `${kgNum(x.target)} kg`}` : "");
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
      if (main.day === "heavy") one = `Heavy day: ${primer}${about(main)} × ${dash(main.range)}, stop 1–2 reps short.`;
      else if (main.day === "light") one = `Light day: ${about(main)} × ${dash(main.range)}, fast reps.`;
      else one = `${cap(about(main))} × ${dash(main.range)}${plan.names.some((n) => /lateral raise/i.test(n)) ? "; lateral raise to failure" : ""}.`;
    } else if (main && main.aim) one = `${shortEx(main.name)}: ${main.aim.charAt(0).toLowerCase() + main.aim.slice(1)}.`;
    let two = "";
    // short on sleep: the heavy day became the light day (the PC sets "swap" on the target); outranks the finisher
    if (c.sleep && main && main.swap) two = c.sleep;
    else if (c.cut) two = "Eat a bit more this week; loads hold.";
    else if (finPlan()) { const f = finPlan(); two = `Finish with Stairmaster level ${f.level} → ${f.kcal} kcal${f.bursts ? ", with 30 s bursts at level 8–9 every 2 min" : ""}.`; }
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
        ...chores.map((t) => el("div", { class: "ph-line" }, el("b", {}, t.name), t.minutes ? el("small", {}, fmtMinutes(t.minutes)) : null)))) : null,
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
        : [el("p", { class: "ph-none" }, S.days[t0] ? "Nothing more today." : "Open the PC app once today to see shifts and plans here.")])),
      stale ? updatedNote() : null);
  }

  // spec §20: creatine is one tap. The first tap is day 1 (the coach keeps weight calls quiet for 4 weeks after it).
  function takeCreatine(t) {
    buzz(10);
    const c = S.coach && S.coach.creatine, first = !(c && c.start) && !t.last_done;
    changeTask(t.id, (x) => L.complete(x, false, today()), first ? "Creatine day 1. Weight calls pause for 4 weeks." : "Creatine taken.");
  }

  function remSheet(t) {
    let close;
    const steps = (t.steps || []).map((s) => { const i = s.indexOf(":"); return i > 0 ? [s.slice(0, i).trim(), s.slice(i + 1).trim()] : [s, ""]; });
    close = sheet(t.name, t.minutes ? `About ${fmtMinutes(t.minutes)}` : "",
      steps.length ? el("div", { class: "ph-tile ph-lines" }, ...steps.map(([a, b]) => el("div", { class: "ph-line col" }, el("b", {}, a), b ? el("small", {}, b) : null))) : null,
      el("div", { class: "row end" }, el("button", { class: "ghost", onclick: () => close() }, "Later"),
        el("button", { class: "primary", onclick: () => { close(); changeTask(t.id, (x) => L.complete(x, false, today()), `Done: ${t.name}`); } }, "Done")));
  }

  function choreSheet(t) {
    let close;
    const recurring = t.rule.type !== "once";
    close = sheet(t.name, taskSub(t),
      el("div", { class: "ph-acts" },
        el("button", { class: "primary", onclick: () => { close(); changeTask(t.id, (x) => L.complete(x, false, today()), `Done: ${t.name}`); } }, icon("check"), "Done"),
        el("button", { class: "ghost", onclick: () => { close(); let to; changeTask(t.id, (x, all) => { to = L.shift(x, all, L.addDays(today(), 1), today()); }, () => `“${t.name}” shifted to ${dayName(to)}.`); } }, "Shift to a lighter day"),
        recurring ? el("button", { class: "ghost", onclick: () => { close(); changeTask(t.id, (x) => L.complete(x, true, today()), `Skipped “${t.name}” this time.`); } }, "Skip this time") : null));
  }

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
        kick(`Gym · ${S.gym.time}`, `Session ${n + 1} of ${S.gym.goal}`), el("h2", {}, plan.name), briefBox(coachBrief(plan)),
        el("button", { class: "primary wide", onclick: () => startSheet(t0) }, "Start session"));
    }
    if (g.status === G.DONE) return null;                       // the week card already says "Done · Gym"
    const next = Object.keys(labels).filter((x) => x > t0 && !S.gym.sessions[x]).sort()[0];
    return next ? el("section", { class: "card ph-gym rest", "data-key": "gym" },
      briefBox([`Rest day. Next: ${labels[next]} ${L.NAMES[L.weekday(next)]}.`])) : null;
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

  // spec §11 (coach, 2026-12-10): one cm field prefilled with the last reading, 0.5 cm steps, a 3 cm sanity check.
  // spec §16: the first Sunday of the month shows waist, shoulders and arm (2 cm check on the arm); any subset saves.
  function waistSheet() {
    const cw = (S.coach && S.coach.waist) || {}, ws = L.waistStatus(S.gym, today(), cw);
    const fmtCm = (v) => (Math.round(v * 10) / 10).toString();
    const RANGE = { waist: [40, 200], shoulders: [70, 200], arm: [20, 70] }, HOLD = { waist: "92", shoulders: "124", arm: "38" };
    const specs = ws.monthly && ws.fields ? ws.fields
      : [{ key: "waist", label: "Waist", last: ws.latest != null ? Number(ws.latest) : null, date: ws.last, cue: cw.cue, big: Number(cw.big) || 3 }];
    const rows = specs.map((f) => {
      const last = f.last != null ? Number(f.last) : null;
      const input = el("input", { type: "text", inputmode: "decimal", value: last != null ? fmtCm(last) : "", placeholder: HOLD[f.key], "aria-label": `${f.label} in cm` });
      const warn = el("p", { class: "hint ph-warn" });
      const read = () => { const m = /^\s*(\d{2,3})(?:[.,](\d))?\s*$/.exec(input.value); return m ? Number(`${m[1]}.${m[2] || 0}`) : null; };
      const r = { f, last, input, warn, read, warned: null };
      const nudge = (d) => () => { const v = read() ?? last ?? Number(HOLD[f.key]); input.value = fmtCm(Math.round((v + d) * 2) / 2); r.warned = null; warn.textContent = ""; };
      input.addEventListener("keydown", (e) => { if (e.key === "Enter") save(); });
      r.node = el("div", {},
        specs.length > 1 ? el("p", { class: "ph-field-label" }, el("b", {}, f.label), last != null ? ` · last ${fmtCm(last)} cm` : "") : null,
        specs.length > 1 && f.cue ? el("p", { class: "hint" }, f.cue) : null,
        el("div", { class: "row" }, el("button", { class: "ghost", "aria-label": "0.5 cm less", onclick: nudge(-0.5) }, "−"),
          el("div", { class: "field kg grow" }, input, el("span", { class: "unit" }, "cm")),
          el("button", { class: "ghost", "aria-label": "0.5 cm more", onclick: nudge(0.5) }, "+")),
        warn);
      return r;
    });
    let close;
    const save = () => {
      const out = [];
      for (const r of rows) {
        const cm = r.read(), [lo, hi] = RANGE[r.f.key];
        if (cm == null && specs.length > 1 && !r.input.value.trim()) continue;          // left empty: skip that one
        if (cm == null || cm < lo || cm > hi) return toast(`Type your ${r.f.key} in cm, like ${HOLD[r.f.key]}.`);
        if (r.last != null && Math.abs(cm - r.last) > r.f.big && r.warned !== cm) {
          r.warned = cm;
          r.warn.textContent = `That's a big change from ${fmtCm(r.last)} cm. Check the tape and save again?`;
          return;
        }
        out.push([r.f.key, cm]);
      }
      if (!out.length) return;
      close();
      changeGym((s) => out.forEach(([k, cm]) => L.gymActions.logBody(s, today(), k, cm)),
        out.length === 1 ? `${out[0][0][0].toUpperCase() + out[0][0].slice(1)} saved: ${fmtCm(out[0][1])} cm.` : "Measurements saved.");
    };
    const one = specs.length === 1, w0 = specs[0];
    close = sheet(ws.monthly ? (cw.text && cw.monthly ? cw.text : "Measure waist, shoulders and arm") : (cw.text || "Measure your waist"),
      one ? (w0.last != null ? `Last time: ${fmtCm(Number(w0.last))} cm, ${dayName(ws.last)}` : "Your first one sets the baseline.")
        : "Once a month. Clear a field to skip it.",
      one ? el("p", { class: "hint" }, cw.cue || "Morning, before eating. Tape level at the navel, relaxed after a normal breath out, snug but not pulled tight.") : null,
      ...rows.map((r) => r.node),
      el("div", { class: "row end" }, el("button", { class: "ghost", onclick: () => close() }, "Cancel"),
        el("button", { class: "primary", onclick: save }, "Save")));
    setTimeout(() => rows[0].input.focus(), 50);
  }

  function viewToday() {
    const t0 = today(), [, m, d] = t0.split("-").map(Number);
    const rem = S.tasks.filter((t) => t.active && t.rotate && (t.next_due <= t0 || t.last_done === t0));
    const due = S.tasks.filter((t) => t.active && !t.rotate && t.next_due <= t0).sort((a, b) => (!!b.priority - !!a.priority) || a.next_due.localeCompare(b.next_due));
    const w = S.weather, wd = (S.days[t0] || {}).weather;
    const pills = rem.map((t) => {
      const done = t.last_done === t0 && t.next_due > t0;
      return el("button", { class: `ph-pill${done ? " done" : ""}`, "data-key": `rem:${t.id}`, onclick: () => (done ? toast(`${t.name}: done today.`) : t.rotate === "creatine" ? takeCreatine(t) : remSheet(t)) },
        icon(done ? "check" : "bell"), t.name.replace(/^daily\s+/i, "").replace(/^./, (c) => c.toUpperCase()) + (!done && t.minutes ? ` · ${t.minutes} min` : ""));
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
    const t = target(name), lw = L.lastWeight(S.gym, name, L.addDays(today(), 1));
    const kg = t && t.target != null ? t.target : lw && lw.kg != null ? lw.kg : null;
    const body = t && t.kind === "bodyweight" || (!t && lw && lw.kg == null);
    return el("div", { class: `ph-lift${big ? "" : " sm"}` },
      el("small", {}, shortEx(name)),
      el("b", {}, kg != null ? kgNum(kg) : body ? "BW" : "–", kg != null ? el("i", {}, "kg") : null),
      t && Array.isArray(t.range) ? el("small", { class: "r" }, `${dash(t.range)} reps`) : lw ? el("small", { class: "r" }, "last time") : el("small", { class: "r" }, "first time"));
  }

  function gymDaySheet(x, e, labels) {
    const t0 = today(), acts = [];
    let close;
    const run = (fn) => () => { close(); fn(); };
    const what = (e.status === G.PLANNED || e.status === G.DONE) ? labels[x] : null;
    const state = e.status === G.DONE ? "Done" : e.status === G.PLANNED ? `Gym at ${S.gym.time}` : STATUS[e.status][0];
    if (e.status === G.DONE) {
      const watch = (S.gym.watch || []).includes(x);        // from the Apple Watch: nothing to remove, a session can be logged
      acts.push(el("button", { class: "primary", onclick: run(() => sessionSheet(x)) }, watch ? "Log the session" : "Edit session"));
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
      if (x < t0) acts.push(el("button", { class: "ghost", onclick: run(() => sessionSheet(x)) }, "I went: log it"));
      if (e.status === G.PLANNED) acts.push(el("button", { class: "ghost", onclick: run(() => changeGym((s) => L.gymActions.skip(s, x), "Moved to another day.")) }, "Not this day"));
      else if (e.status === G.SKIPPED || S.gym.picked.includes(x)) acts.push(el("button", { class: "ghost", onclick: run(() => changeGym((s) => L.gymActions.reset(s, x), "Back to the automatic plan.")) }, "Back to the automatic plan"));
      else if (x >= t0) acts.push(el("button", { class: "ghost", onclick: run(() => changeGym((s) => L.gymActions.pick(s, x), "Gym planned.")) }, "Go this day"));
    }
    // what the day holds (coach, 2026-12-09): planned exercises with targets, the logged session, or "Skipped"
    let body = null;
    if (e.status === G.PLANNED) {
      const plan = planFor(x, labels), coachDay = !!(S.coach && S.coach.for === x);
      if (plan && plan.names.length) body = el("div", { class: "ph-tile ph-lines" }, ...plan.names.map((nm) => {
        const t = coachDay ? target(nm) : null, lw = t ? null : L.lastWeight(S.gym, nm, x);
        const sub = t ? aimLine(t, "", nm, x) : lw && lw.kg != null ? `last ${L.weightText(lw.kg)}` : "";
        return el("div", { class: "ph-line col" }, el("b", {}, shortEx(nm)), sub ? el("small", {}, sub) : null);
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
    close = sheet(dayName(x), [head, what || e.why].filter(Boolean).join(" · "), el("div", {}, body, el("div", { class: "ph-acts" }, ...acts)));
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

  function setsLine(e) {
    const sc = scaleOf(e.name, e.kg, e.added);
    if (sc) return (e.sets || [{ kg: e.kg, reps: e.reps }]).map((x) => kgWords(scaleOf(e.name, x.kg, e.added), x.kg) + (x.reps != null ? ` × ${x.reps}` : "")).join(", ");
    if (!e.sets) return L.weightText(e.kg) + (e.reps ? ` × ${e.reps}` : "");
    const k0 = e.sets[0].kg;
    if (!e.sets.every((x) => x.kg === k0) || e.sets.some((x) => x.reps == null)) return L.setsText(e.sets);
    return `${k0 != null ? `${kgNum(k0)} kg` : "BW"} × ${e.sets.map((x) => x.reps).join(", ")}`;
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
  const exRows = (w, day) => el("div", { class: "ph-exs" }, ...w.exercises.filter((e) => e.done).map((e) => el("div", { class: "ph-ex" },
    el("div", { class: "grow" }, el("b", {}, shortEx(e.name)), el("small", {}, setsLine(e))),
    isBest(e.name, e, day) ? el("span", { class: "ph-best" }, "New best") : null)));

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
    if (pbs.length) parts.push(el("div", { class: "ph-pbs" }, ...pbs.map((b) => el("span", { class: "ph-pb" },
      `${shortEx(b.name)} ${b.kg != null ? kgNum(b.kg) : "BW"}${b.reps ? ` × ${b.reps}` : ""} · ${b.date ? L.NAMES[L.weekday(b.date)] : ""}`))));
    return parts.length ? el("section", { class: "card ph-stats-card", "data-key": "stats" }, el("h2", { class: "sm" }, "Stats"), ...parts) : null;
  }

  // the target as one line (coach, 2026-12-09): "{kg} kg × {rep_goal}" with the range small; a mint ↑ marks what goes up
  function aimLine(co, fallback, name, day) {
    const rr = co && Array.isArray(co.range) ? co.range : name ? repRange(name) : null;
    if (!co || (co.target == null && co.rep_goal == null)) return fallback || (rr ? `${dash(rr)} reps` : "");
    const up = () => el("i", { class: "ph-up", "aria-label": "up from last time" }, "↑");
    // BW only for bodyweight moves (coach, 2026-12-09); no target yet: last time's weight, else "find a weight"
    const lw = co.target == null && co.kind !== "bodyweight" && name ? L.lastWeight(S.gym, name, day || today()) : null;
    if (co.target == null && co.kind !== "bodyweight" && !(lw && lw.kg != null)) return `${rr ? dash(rr) : "8–12"} reps · find a weight`;
    const kgPart = co.scale && (co.target != null || co.scale === "bodyweight") ? [co.trend === "weight" ? up() : null, kgWords(co.scale, co.target)]
      : co.target != null ? [co.trend === "weight" ? up() : null, `${kgNum(co.target)} kg`] : co.kind === "bodyweight" ? ["BW"] : [`${kgNum(lw.kg)} kg`];
    const repPart = co.rep_goal != null ? [" × ", co.trend === "reps" ? up() : null, String(co.rep_goal)] : [];
    return el("span", { class: "ph-aimline" }, ...kgPart, ...repPart,
      Array.isArray(co.range) ? el("small", { class: "rng" }, ` ${co.range[0]}-${co.range[1]}`) : null);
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
        el("button", { class: ws.due ? "primary sm" : "ghost sm", onclick: weighSheet }, "Weigh in")));
  }
  function ring(pct) {
    const NS = "http://www.w3.org/2000/svg", r = 19, C = 2 * Math.PI * r, v = Math.max(0, Math.min(1, Number(pct) || 0));
    const svg = document.createElementNS(NS, "svg"); svg.setAttribute("viewBox", "0 0 44 44"); svg.setAttribute("class", "ph-ring"); svg.setAttribute("aria-hidden", "true");
    const mk = (cls, extra) => { const c = document.createElementNS(NS, "circle"); c.setAttribute("cx", "22"); c.setAttribute("cy", "22"); c.setAttribute("r", String(r)); c.setAttribute("class", cls); for (const k in extra) c.setAttribute(k, extra[k]); return c; };
    svg.append(mk("bg", {}), mk("fg", { "stroke-dasharray": `${(C * v).toFixed(1)} ${C.toFixed(1)}`, transform: "rotate(-90 22 22)" }));
    return el("div", { class: "ph-ringbox" }, svg, el("b", {}, `${Math.round(v * 100)}%`));
  }

  function viewGym() {
    const t0 = today(), labels = gymLabels(14), out = [head("Gym")];
    out.push(gymStrip(t0, labels));
    const live = L.openWorkout(S.gym), doneToday = S.gym.sessions[t0] && live !== t0;
    const upcoming = Object.keys(labels).filter((x) => x >= t0 && !S.gym.sessions[x]).sort();
    let first = null;
    const away = L.awayNow ? L.awayNow(S.gym, t0) : null;
    if (away && !(live && S.gym.sessions[live])) {
      out.push(awayCard(t0, away));
      out.push(strengthCard());
      return out;
    }
    const aa = !live && L.awayAsk ? L.awayAsk(S.gym, t0) : null;
    if (aa) out.push(awayAskCard(aa));
    if (live && S.gym.sessions[live]) {
      const w = S.gym.workouts[live], left = w.exercises.filter((e) => !e.done);
      out.push(el("section", { class: "card ph-sess raised", "data-key": "sess" },
        kick(live === t0 ? "In progress" : `Still open from ${dayName(live)}`), el("h2", {}, sessionLabel(S.gym.sessions[live])),
        w.exercises.some((e) => e.done) ? exRows(w, live) : null,
        left.length ? el("div", { class: "ph-lifts" }, ...left.slice(0, 4).map((e) => tile(e.name, true))) : null,
        el("button", { class: "primary wide ph-start", onclick: () => session(live) }, icon("play"), "Continue session")));
    } else if (doneToday) {
      const w = (S.gym.workouts || {})[t0];
      out.push(el("section", { class: "card ph-sess raised", "data-key": "sess" },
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
          finPlan() ? "Stairmaster finisher" : "", c.easy ? c.easy.title : ""].filter(Boolean);
        out.push(el("section", { class: "card ph-sess raised", "data-key": "sess" },
          kick(isToday ? `Today · ${S.gym.time} · ~${S.gym.minutes} min` : `Next · ${dayName(first)}`), el("h2", {}, plan.name),
          coachInCard(),
          plan.names.length ? el("div", { class: "ph-lifts" }, ...plan.names.map((n) => tile(n, true))) : null,
          milestoneLine(),
          notes.length ? el("p", { class: "ph-note" }, notes.join(" · ")) : null,
          el("button", { class: `${isToday ? "primary" : "ghost"} wide ph-start`, onclick: () => startSheet(t0) }, icon("play"),
            isToday ? `Start ${plan.name}` : "Start it today")));
      }
    }
    // Coach C's phone layout (2026-12-10): week strip, session card (with his line + the main lift's milestone),
    // strength per kg, one neutral phase row. Charts, stats, steps and lists stay on the PC / Today.
    if (out.length === 2 && !(live && S.gym.sessions[live])) { const cc = coachInCard(); if (cc) out.push(el("section", { class: "card ph-sess", "data-key": "coach" }, cc)); }
    out.push(strengthCard());
    out.push(phaseRow(t0));
    if (!live) out.push(el("button", { class: "ph-text ph-away-link", "data-key": "away-link", onclick: awaySheet }, "I'm away for a while"));
    out.push(el("button", { class: "ph-text ph-away-link ph-testlink", "data-key": "test-link", onclick: testSheet }, "Test tools"));
    return out;
  }

  // Test tools (Lucas, 2026-12-11): try flows without a gym session. Nothing here writes gym, chore or shopping data.
  function testSheet() {
    const VER = "rhythm-web";   // the shell cache name below says which version is running
    const info = el("p", { class: "sub ph-testinfo" }, "…");
    caches.keys().then((k) => { info.textContent = [
      `Version: ${(k.find((x) => /shell/.test(x)) || "no cache").replace(/^chores-shell-/, "")}`,
      `Screen ${screen.width}×${screen.height} · page ${innerWidth}×${innerHeight}${document.documentElement.classList.contains("ios-short") ? " · iOS cuts the bottom short" : ""}`,
      `Rest alert: ${restAlertOn() ? "on" : "off"} · ${restVia() === "shortcut" ? "old Shortcut way" : RestPush.label()}`].join("\n"); }).catch(() => { info.textContent = VER; });
    const row = (title, sub, fn) => el("button", { onclick: fn }, el("b", {}, title), el("small", {}, sub));
    const lastPing = el("p", { class: "sub ph-testinfo" }, "");
    const close = sheet("Test tools", "Safe to press: none of these change your sessions, chores or shopping.",
      el("div", { class: "ph-tile ph-opts" },
        // exactly the path a real set takes (pingRest after saving a set), 10 s and 1 min (Lucas, 2026-12-11)
        row("Test a real rest: 10 seconds", "Same as saving a set. Lock the phone or swipe home: “Rest over” pings in 10 s", () => { close(); pingTest(10); }),
        row("Test a real rest: 1 minute", "Same path, 60 s", () => { close(); pingTest(60); }),
        row(restAlertOn() ? "Turn Rest alert off" : "Turn Rest alert on", "During a session, each saved set then pings you when its rest is over", () => { close(); restAlertSet(!restAlertOn()); }),
        row("Get the newest version", "Clears the app's saved copy and reloads (your data stays)", async () => {
          try { for (const k of await caches.keys()) await caches.delete(k); } catch { /* ignore */ }
          location.reload(); })),
      info, lastPing);
    RestPush.last().then((l) => { if (l) lastPing.textContent = `Last ping: ${l.status >= 200 && l.status < 300 ? "handed to the phone's push service" : l.status === 404 || l.status === 410 ? "the phone had dropped its registration (fixed on the next rest)" : "failed"} (${l.status}) at ${new Date(l.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}`; }).catch(() => {});
  }

  // spec §18 (Lucas OK'd 2026-12-10): "I'm away" freezes the plan; on holiday one optional short keep-alive session a week
  const AWAY_LABEL = { holiday: "Holiday", sick: "Sick", injured: "Injured", other: "Other" };
  function awaySheet() {
    let close, why = "holiday";
    const to = el("input", { type: "date", min: today(), "aria-label": "Back on (optional)" });
    const seg = el("div", { class: "ph-seg" }, ...L.AWAY_WHYS.map((w) => el("button", { "data-w": w, onclick: () => { why = w; paint(); } }, AWAY_LABEL[w])));
    const paint = () => { for (const b of seg.children) { b.classList.toggle("on", b.dataset.w === why); b.setAttribute("aria-pressed", String(b.dataset.w === why)); } };
    close = sheet("I'm away", "Plan, streaks and weight calls pause until you're back.",
      el("div", { class: "ph-away-sheet" }, kick("Why"), seg, kick("Back on (optional)"), to,
        el("div", { class: "row end" }, el("button", { class: "ghost", onclick: () => close() }, "Cancel"),
          el("button", { class: "primary", onclick: async () => {
            close();
            await changeGym((g) => L.gymActions.setAway(g, today(), to.value || null, why, today()), "Away. Nothing to do until you're back.");
          } }, "Start"))));
    paint();
  }
  function awayCard(t0, a) {
    const c = (S.coach && S.coach.away) || {}, ka = a.why === "holiday";
    const kaDone = ka && Object.keys(S.gym.workouts || {}).some((x) => x >= L.mondayOf(t0) && x <= t0 && S.gym.workouts[x].keepalive);
    return el("section", { class: "card ph-sess raised", "data-key": "away" },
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

  // coach_plan.json "board" (built by chores_coach.plan_for_phone): {strength, phase_line, milestone, coach}; calm fallbacks
  const board = () => (S.coach && S.coach.board) || {};
  function coachInCard() {
    const b = board(), m = (S.coach && S.coach.message) || {};
    const co = b.coach || (m.title ? { title: m.title, text: m.short || "" } : null);
    if (!co || !(co.title || co.text)) return null;
    return el("div", { class: "ph-cc" }, el("span", { class: "ph-cc-av", "aria-hidden": "true" }, "C"),
      el("div", { class: "grow" }, co.title && co.title !== coachName() ? el("b", {}, co.title) : null, co.text ? el("p", {}, co.text) : null,
        el("small", {}, coachName())));
  }
  function milestoneLine() {
    const ms = board().milestone;
    if (!ms || !ms.text) return null;
    return el("p", { class: `ph-ms ${ms.reached ? "ok" : ""}` }, el("i", { "aria-hidden": "true" }, ms.reached ? "✓" : "◎"), ms.text);
  }
  // "Your strength" per session (Lucas + Coach C, 2026-12-10): board.strength {headline {verdict, sub}, rows [{name, verdict, pct,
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
            el("small", {}, building ? (r.main ? liftLine(r.main) : "needs 3 sessions") : liftLine(r.main))),
          building ? el("span", { class: "ph-sv" }, "Building") : el("span", { class: `ph-sv ${t}` }, el("small", {}, r.verdict), el("b", {}, signed(Number(r.pct), "%"))),
          !building && vals.length >= 2 ? spark(vals) : null),
        lifts.length ? el("div", { class: "ph-srl" }, ...lifts.map((l) => el("p", {}, el("span", { class: "grow" }, liftLine(l)),
          l.reached ? el("small", { class: "up" }, l.reached) : l.bar && l.bar.label ? el("small", {}, l.bar.label) : l.pct != null ? el("small", {}, signed(Number(l.pct), "%")) : null)))
          : el("p", { class: "ph-srl none" }, "Lifts show here once each has 3 sessions."));
    };
    const tone = vTone(hd.verdict);
    return el("section", { class: "card ph-str", "data-key": "strength" }, el("small", { class: "ph-str-k" }, "Your strength"),
      el("b", { class: `ph-str-h ${tone}` }, hd.verdict || "Building a trend"), hd.sub ? el("p", { class: "ph-str-sub" }, hd.sub) : null,
      el("div", { class: "ph-srows" }, ...rows.map(row)),
      el("p", { class: "ph-str-cap" }, "Tap a session for its lifts. kg = your estimated best for one rep."),
      el("button", { class: "ghost wide ph-more", onclick: statsSheet }, "More stats", icon("chev")));
  }

  // "More stats" (Lucas + Coach C, 2026-12-10): every lift grouped by session day, a bar toward its target, tap for the
  // full stats. coach_plan.json "lifts" [{name, group, verdict, pct, bar_text, bar_sub, provisional, history [[iso, best]],
  // recent [{date, sets}], best_text, since_text, milestone_text, plan_line, rule, sessions, block_start}]; texts come from the coach.
  const liftsData = () => (S.coach && Array.isArray(S.coach.lifts) ? S.coach.lifts : []);
  const statBar = (l) => el("div", { class: `ph-lbar ${vTone(l.verdict)}` },
    l.pct != null ? el("span", { class: "track" }, el("i", { style: `width:${(Math.max(0, Math.min(1, Number(l.pct))) * 100).toFixed(0)}%` })) : null,
    el("small", {}, l.bar_text || (l.sessions >= 3 ? "" : "Building a trend")), l.bar_sub ? el("small", { class: "sub" }, l.bar_sub) : null);
  function statsSheet() {
    const ls = liftsData();
    if (!ls.length) return sheet("More stats", "", el("p", { class: "ph-none" }, "Your lift stats show here once the coach on your PC has worked them out."));
    const groups = [...new Set(ls.map((l) => l.group || "Other"))];
    sheet("More stats", "Each lift against its target. Tap one for its full stats.",
      ...groups.map((g) => el("div", { class: "ph-sheet-sec" }, kick(g), el("div", { class: "ph-lstats" },
        ...ls.filter((l) => (l.group || "Other") === g).sort((a, b) => (b.pct != null) - (a.pct != null)).map((l) =>
          el("button", { class: "ph-lstat", onclick: () => liftStatSheet(l) },
            el("div", { class: "ph-lstat-top" }, el("b", {}, shortEx(l.name)), l.provisional ? el("span", { class: "ph-tag" }, "provisional") : null,
              el("span", { class: `ph-vw ${vTone(l.verdict)}` }, l.verdict || ""), icon("chev")),
            l.pct == null && (l.history || []).length >= 2 ? el("div", { class: "ph-lstat-sp" }, spark(l.history.slice(-8).map((p) => p[1])), el("small", {}, l.bar_text || "")) : statBar(l)))))),
      el("p", { class: "ph-str-cap" }, "Estimated best = what you could lift for one rep, worked out from your sets."));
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
    const facts = [l.best_text ? ["Best set", l.best_text] : null, l.since_text ? ["Change", l.since_text] : null,
      l.milestone_text ? ["Next milestone", l.milestone_text] : null, l.plan_line ? ["Next time", l.plan_line] : null,
      l.sessions != null ? ["Sessions", String(l.sessions)] : null].filter(Boolean);
    sheet(shortEx(l.name), l.verdict || "",
      l.pct != null || l.bar_text ? statBar(l) : null,
      el("div", { class: "ph-sheet-sec" }, el("div", { class: "ph-kick" }, el("span", {}, "Estimated best"), tog), chartBox),
      facts.length ? el("div", { class: "ph-tile ph-lines" }, ...facts.map(([k, v]) => el("div", { class: "ph-line" }, el("small", {}, k), el("b", {}, v)))) : null,
      l.rule ? el("p", { class: "ph-cline" }, el("i", {}, "!"), l.rule) : null,
      recent.length ? el("div", { class: "ph-sheet-sec" }, kick("Last sessions"), el("div", { class: "ph-tile ph-lines" },
        ...recent.map((r) => el("div", { class: "ph-line" }, el("small", {}, dayName(r.date)), el("b", {}, fmtSets(r.sets)))))) : null,
      el("p", { class: "ph-str-cap" }, "Estimated best = what you could lift for one rep, worked out from your sets."));
  }
  function phaseRow(t0) {
    const b = board(), pc = (S.coach && S.coach.pace) || {}, ws = L.weighStatus(S.gym, t0);
    const line = b.phase_line || (pc.latest != null ? `Getting to ${kgNum(pc.goal || 85)} · ${Number(pc.latest).toFixed(1)} kg` : "Weigh in to start your trend");
    return el("section", { class: "card ph-phase", "data-key": "phase" }, el("span", { class: "grow" }, line),
      el("button", { class: ws.due ? "primary sm" : "ghost sm", onclick: weighSheet }, "Weigh in"));
  }

  // Coach card (Lucas, 2026-12-09: "only the most important parts"; coach: collapsed to the title mid-session).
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
        pair.map((i) => S.gym.splits[i].name).join(" + "), el("small", {}, "catch-up: last week was short"))]);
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
      const lines = check === "unwell" && L.UNWELL_HINT ? [L.UNWELL_HINT] : check === "tired" ? ["Tired: weights hold, heavy days go light."] : check === "fresh" ? ["Fresh: bonus top set on your first main lift, intervals on the finisher."] : cur ? coachBrief(cur).slice(0, 1) : [];
      info.hidden = !lines.length;
      info.textContent = lines.join(" ");
    }
    const sw = L.shortWeek(S.gym, day);
    // short week: one row per missed session, 3 chips each (Lucas, 2026-12-09); stays until every row has an answer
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

  // ---------------------------------------------------------------- the session, full screen
  let live = null;                     // {day, i, node, timer}
  const fmtClock = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); const m = Math.floor(s / 60); return `${m >= 60 ? `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}` : m}:${String(s % 60).padStart(2, "0")}`; };
  const startedAt = (day) => { let t = Draft.get(`session:${day}:started`); if (!t) { t = Date.now(); Draft.set(`session:${day}:started`, t); } return t; };
  // lock-screen rest alert (Lucas, 2026-12-11 night): a real push notification, so the app never jumps to Shortcuts.
  // Saving a set tells the small rest server (push-worker/, on his Cloudflare account; address in config.js) when the
  // rest ends; the server then pushes "Rest over" to this phone: lock screen, sound, music keeps playing.
  // The first try (a Shortcut that adds a Reminder) stays as a fallback, off unless he picks it (chores.restVia).
  const REST_SC = "Rhythm rest";
  const restAlertOn = () => { try { return localStorage.getItem("chores.restAlert") === "1"; } catch { return false; } };
  const restVia = () => { try { return localStorage.getItem("chores.restVia") === "shortcut" ? "shortcut" : "push"; } catch { return "push"; } };
  const pingShortcut = (secs) => { if (secs > 0) location.href = `shortcuts://run-shortcut?name=${encodeURIComponent(REST_SC)}&input=text&text=${Math.round(secs)}`; };
  const RestPush = (() => {
    const cfg = typeof CONFIG !== "undefined" && CONFIG.push && CONFIG.push.url && CONFIG.push.key ? CONFIG.push : null;
    let sub = null, queue = Promise.resolve();
    const can = () => !!cfg && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
    const state = () => (!cfg ? "noserver" : !can() ? "unsupported" : Notification.permission === "granted" ? "ready" : Notification.permission === "denied" ? "denied" : "ask");
    const WHY = { noserver: "The rest server isn't set up yet.", unsupported: "Notifications only work when Rhythm is opened from its Home Screen icon.",
      denied: "Notifications are off for Rhythm. Turn them on in the iPhone's Settings › Notifications › Rhythm.", ask: "Notifications weren't allowed, so there is no ping.",
      failed: "Couldn't register this phone for notifications. Try again." };
    const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    const bytes = (t) => Uint8Array.from(atob(t.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
    async function subscription(make) {
      if (sub) return sub;
      const reg = await navigator.serviceWorker.ready;
      let s = await reg.pushManager.getSubscription();
      // made for an older server key: start over
      if (s && s.options && s.options.applicationServerKey && b64(s.options.applicationServerKey) !== cfg.key) { try { await s.unsubscribe(); } catch { /* gone already */ } s = null; }
      if (!s && make) s = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(cfg.key) });
      return (sub = s);
    }
    const post = (path, data) => fetch(cfg.url.replace(/\/+$/, "") + path, { method: "POST", body: JSON.stringify(data), keepalive: true }).then((r) => r.json());
    // one at a time and in order, so a cancel can never overtake the rest it cancels
    const inTurn = (fn) => { const p = queue.then(fn, fn); queue = p.catch(() => {}); return p; };
    return {
      state, why: (st) => WHY[st] || WHY.failed,
      label: () => ({ ready: "notifications ready", noserver: "server not set up", unsupported: "not opened from the Home Screen", denied: "notifications blocked", ask: "notifications not allowed yet" })[state()],
      // from a tap only (iOS asks for permission just then): allow notifications and register this phone
      async setup() {
        if (!can()) return state();
        if (Notification.permission !== "granted" && (await Notification.requestPermission()) !== "granted") return state();
        try { await subscription(true); } catch (e) { console.error(e); return "failed"; }
        return "ready";
      },
      schedule: (secs, title, body) => inTurn(async () => {
        if (state() !== "ready") return false;
        try {
          const msg = { in: Math.max(1, Math.round(secs)), title, body };
          let s = await subscription(true), r = await post("/rest", { sub: s.toJSON(), ...msg });
          if (r && r.last && (r.last.status === 404 || r.last.status === 410)) {    // the phone dropped that registration: make a new one
            try { await s.unsubscribe(); } catch { /* gone already */ }
            sub = null; s = await subscription(true); r = await post("/rest", { sub: s.toJSON(), ...msg });
          }
          return !!(r && r.ok);
        } catch (e) { console.error(e); return false; }
      }),
      cancel: () => inTurn(async () => { try { const s = state() === "ready" && (await subscription(false)); if (s) await post("/cancel", { endpoint: s.endpoint }); } catch { /* it just pings once */ } }),
      async last() { try { const s = state() === "ready" && (await subscription(false)); return s ? (await post("/last", { endpoint: s.endpoint })).last : null; } catch { return null; } },
      // back in the app: take a "Rest over" that is still on the lock screen away
      async tidy() { try { if (!can()) return; const reg = await navigator.serviceWorker.ready; for (const n of await reg.getNotifications({ tag: "rest" })) n.close(); } catch { /* not supported */ } },
    };
  })();
  document.addEventListener("visibilitychange", () => { if (!document.hidden) RestPush.tidy(); });
  // keep the server's one pending ping in step with the rest on screen: a new rest replaces it, no rest cancels it
  function syncRestPing(day) {
    if (restVia() !== "push") return;
    const rs = day && restAlertOn() ? Draft.get(`rest:${day}`) : null;
    const until = rs && rs.until > Date.now() + 1000 ? rs.until : 0;
    if (until === (Draft.get("restPing") || 0)) return;
    if (until) { Draft.set("restPing", until); RestPush.schedule((until - Date.now()) / 1000, "Rest over", `${shortEx(rs.name)}${rs.set ? ` · set ${rs.set}` : ""}`); }
    else { Draft.clear("restPing"); RestPush.cancel(); }
  }
  // the Test tools buttons: exactly what a saved set does, with a fixed time
  async function pingTest(secs) {
    if (restVia() === "shortcut") { pingShortcut(secs); return; }
    const st = await RestPush.setup();
    if (st !== "ready") { toast(RestPush.why(st)); return; }
    toast((await RestPush.schedule(secs, "Rest over", `Test · ${secs < 60 ? `${secs} seconds` : `${Math.round(secs / 60)} min`}`))
      ? `Ping in ${secs} s. Lock the phone or swipe home to see it arrive.` : "Couldn't reach the rest server. Check the signal and try again.");
  }
  async function restAlertSet(on, redraw) {
    if (on && restVia() === "push") { const st = await RestPush.setup(); if (st !== "ready") { toast(RestPush.why(st)); return; } }
    try { localStorage.setItem("chores.restAlert", on ? "1" : "0"); } catch { /* ignore */ }
    if (!on) syncRestPing(null);
    toast(`Rest alert ${on ? "on" : "off"}.`);
    if (redraw) redraw();
  }
  // on, but this phone hasn't allowed notifications yet (e.g. it was on in the Shortcut days)
  const restAlertText = () => (!restAlertOn() ? "Rest alert" : restVia() === "push" && RestPush.state() !== "ready" ? "Rest alert: set up" : "Rest alert on");
  const restAlertSheet = (redraw) => {
    const on = restAlertOn(), sc = restVia() === "shortcut", ready = sc || RestPush.state() === "ready";
    const via = (v) => { try { localStorage.setItem("chores.restVia", v); } catch { /* ignore */ } if (v !== "push") RestPush.cancel(); Draft.clear("restPing"); close(); restAlertSheet(redraw); };
    const close = sheet("Rest alert", sc ? "Old way: each set opens the Shortcuts app, which adds a reminder for when the rest is over."
      : "When a rest is over, your phone pings on the lock screen. You stay in Rhythm and your music keeps playing.",
      !sc && !ready ? el("p", { class: "sub" }, RestPush.state() === "ask" ? "The iPhone asks once if Rhythm may send notifications. Tap Allow." : RestPush.why(RestPush.state())) : null,
      el("button", { class: "primary wide", onclick: () => { close(); restAlertSet(on && !ready ? true : !on, redraw); } }, on && !ready ? "Allow notifications" : on ? "Turn off" : "Turn on"),
      el("button", { class: "ghost wide", onclick: () => { close(); pingTest(10); } }, "Test it (10 seconds)"),
      el("button", { class: "ph-text", onclick: () => via(sc ? "push" : "shortcut") }, sc ? "Use notifications instead (recommended)" : "Use the old Shortcut way instead"));
  };

  // keep the screen on while a session is open (rest timers, logging between sets)
  let wake = null;
  async function holdAwake() {
    if (!live || wake || !("wakeLock" in navigator) || document.visibilityState !== "visible") return;
    try {
      const lock = await navigator.wakeLock.request("screen");
      lock.addEventListener("release", () => { if (wake === lock) wake = null; });
      if (!live) { lock.release().catch(() => {}); return; }
      wake = lock;
    } catch { /* not allowed, low battery, or unsupported: the screen just dims as usual */ }
  }
  function letGo() {
    const lock = wake;
    wake = null;
    try { if (lock) lock.release().catch(() => {}); } catch { /* already released */ }
  }
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") holdAwake(); });
  function closeSession() {
    if (!live) return;
    letGo();
    syncRestPing(null);
    clearInterval(live.timer);
    clearInterval(live.restTimer);
    Pad.close();
    live.node.remove();
    live = null;
    Draft.clear("open");
    if (!document.querySelector(".sheet-wrap:not(.closing)")) document.documentElement.classList.remove("locked");
  }

  function session(day, index) {
    const w0 = (S.gym.workouts || {})[day];
    if (!w0 || !S.gym.sessions[day]) return;
    if (live) closeSession();
    const first = w0.exercises.findIndex((e) => !e.done);
    const node = el("div", { class: "ph-session", role: "dialog", "aria-modal": "true", "aria-label": "Gym session" });
    // opens on the list of the session (Lucas, 2026-12-09); an exercise only when asked for (resume)
    live = { day, i: index != null && index >= 0 && index < w0.exercises.length ? index : -1, node, timer: 0 };
    document.body.append(node);
    document.documentElement.classList.add("locked");
    if (!calm.matches && node.animate) node.animate([{ opacity: 0, transform: "translateY(16px)" }, { opacity: 1, transform: "none" }], { duration: 300, easing: SHEET_EASE });
    const t0 = startedAt(day);
    live.timer = setInterval(() => { const c = node.querySelector(".ph-clock"); if (c) c.textContent = fmtClock(Date.now() - t0); }, 1000);
    drawSession();
    holdAwake();
    if (live) syncRestPing(day);
  }

  // the session as a list: warm-up, the exercises in plan order, the finisher. Tap one to log it, then come back.
  function drawList(day, w, name, go) {
    Pad.close();
    const { node } = live, c = S.coach || {}, n = w.exercises.length;
    Draft.set("open", { day, name: null });              // reopening the app lands back on this list
    const top = el("div", { class: "ph-s-top" },
      el("button", { class: "ph-text end", onclick: () => endSheet(day) }, "End"),
      el("div", { class: "ph-s-mid" }, el("b", { class: "ph-clock" }, fmtClock(Date.now() - startedAt(day))), el("small", {}, name)),
      el("button", { class: `ph-text fin-s${n && w.exercises.every((x) => x.done) ? " ready" : ""}`, onclick: () => finish(day) }, "Finish"));
    const cardioOf = (when) => w.cardio.filter((x) => x.when === when);
    const row = (key, done, title, sub, onclick, extra) => el("button", { class: `ph-lrow${done ? " done" : ""}`, "data-key": key, onclick },
      el("i", { class: "ph-tick" }, done ? icon("check") : null),
      // the Next pill sits on the title line, so it can never cover the subtitle (Lucas, 2026-12-11)
      el("div", { class: "grow" }, el("b", {}, title, extra || null), sub ? el("small", {}, sub) : null), icon("chev"));
    // cardio (coach, 2026-12-09): one tap ticks the planned warm-up / finisher, a second tap takes it off; the chevron edits kcal
    const tickCardio = async (when, kcal) => {
      const has = w.cardio.some((x) => x.when === when);
      const list = has ? w.cardio.filter((x) => x.when !== when) : [...w.cardio, { machine: "Cardio", kcal, when }];
      buzz(10);
      if (await changeGym((g) => L.gymActions.setCardio(g, day, list))) drawSession();
    };
    const crow = (key, done, title, sub, onTick, onEdit) => el("div", { class: `ph-lrow ph-crow${done ? " done" : ""}`, "data-key": key },
      el("button", { class: "ph-ctap", "aria-pressed": String(done), onclick: onTick },
        el("i", { class: "ph-tick" }, done ? icon("check") : null),
        el("div", { class: "grow" }, el("b", {}, title), sub ? el("small", {}, sub) : null)),
      el("button", { class: "ph-cedit", "aria-label": `Edit ${key === "warm" ? "warm-up" : "finisher"} kcal`, onclick: onEdit }, icon("chev")));
    const warm = cardioOf("start"), warmKcal = (c.cardio && c.cardio.warmup_kcal) || 50;
    const rows = [crow("warm", warm.length > 0, warm.length ? "Warm-up" : `Warm-up · ${warmKcal} kcal, easy`, warm.length ? warm.map((x) => `${x.kcal} kcal`).join(" · ") : "",
      () => tickCardio("start", warmKcal), () => cardioSheet(day, "start"))];
    if (c.primer && c.for === day) rows.push(el("div", { class: "ph-lnote" }, icon("flame"), el("span", {}, c.primer)));
    // spec §22: the main lift wasn't first (busy machine): one calm line, no nagging
    if (w.exercises.length > 1 && w.exercises.some((e, j) => j > 0 && e.pos === 1) && w.exercises[0].pos !== 1)
      rows.push(el("div", { class: "ph-lnote" }, icon("coach"), el("span", {}, "Different order today, so I won't hold lower numbers against you.")));
    // order (coach, 2026-12-09): done ones first, then the rest as L.recommendOrder suggests after the last one finished
    const doneIdx = w.exercises.map((e, j) => j).filter((j) => w.exercises[j].done);
    const recNames = L.recommendOrder ? L.recommendOrder(w.exercises.map((e) => e.name), doneIdx.map((j) => w.exercises[j].name), Draft.get(`last:${day}`) || null) : [];
    const taken = new Set(doneIdx), restIdx = [];
    for (const nm of recNames) { const j = w.exercises.findIndex((e, k) => !taken.has(k) && e.name === nm); if (j >= 0) { taken.add(j); restIdx.push(j); } }
    w.exercises.forEach((e, j) => { if (!taken.has(j)) restIdx.push(j); });
    [...doneIdx, ...restIdx].forEach((j, k) => {
      const e = w.exercises[j];
      const co = coachFor(e.name, day) || Draft.get(`swap:${day}:${e.name.toLowerCase()}`);
      const aimSub = e.done ? setsLine(e) : aimLine(co, co && Array.isArray(co.range) ? `${dash(co.range)} reps` : "", e.name, day);
      // rest per exercise (Lucas, 2026-12-10: "so i can also see it in phone app")
      const sub = e.done ? aimSub : el("span", {}, aimSub, el("span", { class: "ph-rest-l" }, ` · Rest ${L.restText(restOf(co, e.name))}`));
      const isNext = restIdx.length && j === restIdx[0];
      rows.push(row(`ex:${j}`, e.done, shortEx(e.name), sub, () => go(j), isNext ? el("span", { class: "ph-nextbadge" }, "Next") : null));
    });
    const fin = cardioOf("end");
    const fp = finPlan(day);
    if ((fp && !unwellOn(day)) || fin.length) rows.push(crow("fin", fin.length > 0, fin.length ? "Finisher" : `Finisher · ${fp.kcal} kcal at level ${fp.level}`,
      fin.length ? fin.map((x) => `${x.kcal} kcal`).join(" · ") : fp && fp.bursts ? "30 s at level 8-9 every 2 min" : "",
      () => tickCardio("end", fp ? fp.kcal : 100), () => cardioSheet(day, "end")));
    const nextJ = restIdx.length ? restIdx[0] : -1;
    node.replaceChildren(top, el("div", { class: "ph-s-body" },
      el("section", { class: "card ph-llist" }, ...rows),
      el("div", { class: "ph-ltools" },
        el("button", { class: "ph-tool ph-ladd", onclick: () => pickExercise(day, S.gym.sessions[day], (nm) => addEx(day, nm)) }, icon("plus"), "Add exercise"),
        el("button", { class: `ph-tool ph-ladd ph-ralert${restAlertOn() ? " on" : ""}`, onclick: () => restAlertSheet(drawSession) }, icon("clock"), restAlertText()))),
      el("div", { class: "ph-s-foot" }, nextJ >= 0
        ? el("button", { class: "primary wide ph-log", onclick: () => go(nextJ) }, `Start ${shortEx(w.exercises[nextJ].name)}`)
        : el("button", { class: "primary wide ph-log", onclick: () => finish(day) }, "Finish session")));
    if (live.scrollNext) { live.scrollNext = false; const b = node.querySelector(".ph-nextbadge"); if (b) b.closest(".ph-lrow").scrollIntoView({ block: "nearest", behavior: calm.matches ? "auto" : "smooth" }); }
  }

  // swipe left to delete a set row (Lucas, 2026-12-09), iOS style: drag past ~90 px and let go; Undo comes in the toast
  // today's finisher from the coach plan: {kcal, level, bursts}; older plans only had a text line
  function finPlan(day) {
    const c = S.coach || {}, chk = day && !c.ramp ? checkOf(day) : null;   // spec §18: no intervals on a return ramp
    const f = c.cardio ? c.cardio.finisher || null : c.finisher ? { kcal: 100, level: 6, bursts: /30 s/.test(c.finisher) } : null;
    return L.finisherFor ? L.finisherFor(f, chk) : f;          // Fresh: intervals on a 75/100 kcal finisher
  }

  // number pad (Lucas, 2026-12-11): weight and reps are typed on the app's own pad, never the iPhone keyboard. The
  // screen doesn't jump, the first digit replaces what's there, and Next walks weight -> reps -> logged.
  // Coach C: a set is logged by one explicit tap only (never on a timeout or when the pad closes); 0 kg stays reachable.
  const Pad = (() => {
    let box = null, cur = null, fresh = false, want = null, host = null, hold = null, shut = null;
    const cfgs = new WeakMap(), K = {};
    const wrapOf = (inp) => inp.closest("label") || inp;
    const mark = () => { if (!cur) return; const w = wrapOf(cur); w.classList.add("pad-on"); w.classList.toggle("pad-fresh", fresh); };
    const unmark = (inp) => { if (inp) wrapOf(inp).classList.remove("pad-on", "pad-fresh", "pad-no"); };
    const nudge = () => { if (!cur) return; const w = wrapOf(cur); w.classList.remove("pad-no"); void w.offsetWidth; w.classList.add("pad-no"); buzz(8); };
    const num = (n) => String(Math.round(n * 100) / 100);
    const put = (v, keepFresh) => { cur.value = v; fresh = !!keepFresh; cur.dispatchEvent(new Event("input")); paint(); };
    function paint() {
      if (!box || !cur) return;
      const c = cfgs.get(cur), kgf = c.kind === "kg";
      const st = kgf ? c.step(L.cleanKg(cur.value) ?? 0) : 1;
      K.title.textContent = c.title || "";
      K.minus.textContent = `−${num(st)}`; K.plus.textContent = `+${num(st)}`;
      K.minus.setAttribute("aria-label", kgf ? `Minus ${num(st)} kg` : "One rep fewer"); K.plus.setAttribute("aria-label", kgf ? `Plus ${num(st)} kg` : "One rep more");
      K.dot.disabled = !kgf;
      K.next.textContent = c.nextLabel || "Next";
      mark();
    }
    function press(k) {
      if (!cur) return;
      const c = cfgs.get(cur), kgf = c.kind === "kg", v = fresh ? "" : cur.value.trim().replace(",", ".");
      if (k === "back") return put(fresh ? "" : v.slice(0, -1));
      if (k === "minus" || k === "plus") {
        const dir = k === "plus" ? 1 : -1;
        if (kgf) {
          const base = L.cleanKg(cur.value) ?? 0;
          if (dir < 0 && base <= 0) return nudge();
          const nv = Math.max(0, Math.round((base + dir * c.step(base)) * 100) / 100);
          if (nv >= 1000) return nudge();
          return put(String(nv), true);
        }
        const r = L.cleanReps(cur.value);
        if (r === null) return dir > 0 ? put(String(c.seed || 1), true) : nudge();
        if (r + dir < 1 || r + dir > 50) return nudge();
        return put(String(r + dir), true);
      }
      if (k === ".") {
        if (!kgf || v.includes(".")) return nudge();
        return put(`${v || "0"}.`);
      }
      const nv = v === "0" ? k : v + k;                      // a digit
      if (kgf ? !/^\d{1,3}(\.\d{0,2})?$/.test(nv) : !(/^[1-9]\d?$/.test(nv) && Number(nv) <= 50)) return nudge();
      put(nv);
    }
    const next = () => { if (!cur) return; const c = cfgs.get(cur); buzz(8); if (c.next) c.next(); else close(); };
    const stopHold = () => { clearTimeout(hold); clearInterval(hold); hold = null; };
    function build() {
      const key = (label, k, cls, aria) => {
        const b = el("button", { class: `ph-key${cls ? ` ${cls}` : ""}`, type: "button", "aria-label": aria || null }, label);
        b.addEventListener("pointerdown", (ev) => {              // acts on touch-down, like the iPhone keys
          ev.preventDefault(); if (b.disabled) return;
          press(k); stopHold();
          if (k === "back" || k === "minus" || k === "plus") hold = setTimeout(() => { hold = setInterval(() => press(k), 90); }, 380);
        });
        for (const t of ["pointerup", "pointercancel", "pointerleave"]) b.addEventListener(t, stopHold);
        return b;
      };
      K.title = el("b", {}); K.rest = el("span", { class: "ph-pad-rest" });
      K.minus = key("", "minus", "fn"); K.plus = key("", "plus", "fn"); K.dot = key(".", ".", "", "Decimal point");
      K.next = el("button", { class: "ph-key go", type: "button", onclick: next });
      const hide = el("button", { class: "ph-key fn", type: "button", "aria-label": "Hide the number pad", onclick: () => close() }, icon("chevdown"));
      const d = (n) => key(String(n), String(n));
      box = el("div", { class: "ph-pad", role: "group", "aria-label": "Number pad" },
        el("div", { class: "ph-pad-top" }, K.title, K.rest),
        el("div", { class: "ph-pad-keys" }, d(1), d(2), d(3), K.minus, d(4), d(5), d(6), K.plus, d(7), d(8), d(9), key("⌫", "back", "fn", "Delete"), K.dot, d(0), hide, K.next));
    }
    // a tap anywhere else puts the pad away (the tap still does its own job); taps on the fields and the row's − + don't
    const onClick = (ev) => {
      const t = ev.target;
      if (!cur || !t || !t.closest || t.closest(".ph-pad, .ph-kg, .ph-reps, .ph-dkg, .ph-dreps, .ph-step")) return;
      close();
    };
    const onKey = (ev) => {                                  // a real keyboard (PC, or one paired with the phone) still types
      if (!cur || ev.metaKey || ev.ctrlKey || ev.altKey || document.querySelector(".sheet-wrap:not(.closing)")) return;
      const k = /^\d$/.test(ev.key) ? ev.key : ev.key === "." || ev.key === "," ? "." : ev.key === "Backspace" ? "back" : ev.key === "ArrowUp" ? "plus" : ev.key === "ArrowDown" ? "minus" : null;
      if (k) { ev.preventDefault(); press(k); } else if (ev.key === "Enter" || ev.key === "Tab") { ev.preventDefault(); next(); } else if (ev.key === "Escape") { ev.preventDefault(); close(); }
    };
    const onHide = () => { if (document.hidden) close(); };   // phone locked or app left: same as putting the pad away
    function reveal() {
      if (!host || !cur) return;
      const h = box.offsetHeight;
      host.style.paddingBottom = `${h}px`;
      const row = cur.closest(".ph-set"), note = row && row.classList.contains("cur") ? host.querySelector(".ph-light") : null;   // the coach's "go heavier" note stays in view
      const bottom = Math.max(row ? row.getBoundingClientRect().bottom : 0, note ? note.getBoundingClientRect().bottom : 0);
      const over = bottom - (window.innerHeight - h - 10);
      if (over > 0) host.scrollBy({ top: over, behavior: calm.matches ? "auto" : "smooth" });
    }
    function open(inp) {
      if (!live || !cfgs.has(inp)) return;
      if (cur === inp) { fresh = true; mark(); return; }
      const prev = cur;
      unmark(prev); cur = inp; want = inp.getAttribute("aria-label"); fresh = true;
      if (!box) build();
      clearTimeout(shut);
      host = live.node;
      if (!box.isConnected) document.body.append(box);
      if (!box.classList.contains("on")) {
        void box.offsetWidth; box.classList.add("on"); host.classList.add("pad-open");
        document.addEventListener("click", onClick, true); document.addEventListener("keydown", onKey); document.addEventListener("visibilitychange", onHide);
      }
      paint(); reveal();
      const pc = prev && cfgs.get(prev);
      if (pc && pc.leave && prev.isConnected) pc.leave(inp);
    }
    function close() {
      const prev = cur; cur = null; want = null; stopHold(); unmark(prev);
      if (box && box.classList.contains("on")) {
        box.classList.remove("on");
        document.removeEventListener("click", onClick, true); document.removeEventListener("keydown", onKey); document.removeEventListener("visibilitychange", onHide);
        const h0 = host, h = box.offsetHeight;
        const done = () => { if (h0) { h0.style.paddingBottom = ""; h0.classList.remove("pad-open"); } };
        clearTimeout(shut);
        const max = h0 && h0.isConnected ? Math.max(0, h0.scrollHeight - h - h0.clientHeight) : 0;
        if (h0 && h0.isConnected && h0.scrollTop > max + 1 && !calm.matches) { h0.scrollTo({ top: max, behavior: "smooth" }); shut = setTimeout(done, 280); } else done();
      }
      const pc = prev && cfgs.get(prev);
      if (pc && pc.leave && prev.isConnected) pc.leave(null);
    }
    return {
      open, close,
      get input() { return cur; },
      bind(inp, cfg) {
        cfgs.set(inp, cfg);
        inp.readOnly = true; inp.setAttribute("inputmode", "none"); inp.tabIndex = -1;
        inp.addEventListener("click", () => { inp.blur(); open(inp); });      // a tap on the field's box (its label) lands here too
        inp.addEventListener("input", () => { if (cur === inp) paint(); });
        return inp;
      },
      refresh: paint,
      rest(text) { if (K.rest) K.rest.textContent = text || ""; },
      // after the screen is redrawn: stay on the same field (found again by its label), or go away with it
      sync(node) {
        if (!want) return;
        const again = node.querySelector(`input[aria-label="${want}"]`);
        if (!again || !cfgs.has(again)) return close();
        if (again !== cur) { if (cur && !fresh) again.value = cur.value; cur = again; host = node; }
        if (box && box.classList.contains("on")) { node.classList.add("pad-open"); node.style.paddingBottom = `${box.offsetHeight}px`; }
        paint();
      },
    };
  })();

  function swipeDelete(row, onDelete) {
    let x0 = null, y0 = 0, dx = 0, on = false;
    row.addEventListener("pointerdown", (ev) => { x0 = ev.clientX; y0 = ev.clientY; dx = 0; on = false; });
    row.addEventListener("pointermove", (ev) => {
      if (x0 == null) return;
      const mx = ev.clientX - x0, my = ev.clientY - y0;
      if (!on && Math.abs(mx) > 10 && Math.abs(mx) > Math.abs(my) * 1.5 && mx < 0) { on = true; row.classList.add("swiping"); try { row.setPointerCapture(ev.pointerId); } catch { /* ok */ } }
      if (!on) return;
      dx = Math.min(0, mx);
      row.style.transform = `translateX(${dx}px)`;
      row.classList.toggle("armed", dx < -90);
    });
    const end = () => {
      if (x0 == null) return;
      x0 = null;
      if (!on) return;
      row.dataset.swiped = "1"; setTimeout(() => delete row.dataset.swiped, 400);
      row.classList.remove("swiping");
      if (dx < -90) { buzz(15); row.style.transform = ""; row.classList.remove("armed"); onDelete(); }   // snaps back; the delete asks first
      else { row.style.transform = ""; row.classList.remove("armed"); }
    };
    row.addEventListener("pointerup", end); row.addEventListener("pointercancel", end);
    // a swipe is not a tap: swallow the click that follows it
    row.addEventListener("click", (ev) => { if (row.dataset.swiped) { delete row.dataset.swiped; ev.stopPropagation(); ev.preventDefault(); } }, true);
    return row;
  }

  function drawSession() {
    if (!live) return;
    const { day, node } = live;
    const w = (S.gym.workouts || {})[day];
    if (!w || !S.gym.sessions[day] || !w.open) { closeSession(); return; }
    const name = sessionLabel(S.gym.sessions[day]), n = w.exercises.length;
    if (live.i >= n) live.i = Math.max(0, n - 1);
    const go = (j) => { live.i = j; drawSession(); };
    if (live.i < 0) { drawList(day, w, name, go); return; }
    const i = live.i, e = w.exercises[i];

    const top = el("div", { class: "ph-s-top" },
      el("button", { class: "ph-text end ph-back", "aria-label": "All exercises", onclick: () => { if (e && e.done) Draft.set(`last:${day}`, e.name); live.extra = 0; go(-1); } }, icon("back"), "List"),
      el("div", { class: "ph-s-mid" }, el("b", { class: "ph-clock" }, fmtClock(Date.now() - startedAt(day))), el("small", {}, name)),
      el("button", { class: `ph-text fin-s${n && w.exercises.every((x) => x.done) ? " ready" : ""}`, onclick: () => finish(day) }, "Finish"));
    const segs = el("div", { class: "ph-segs" }, ...w.exercises.map((x, j) => el("button", { class: x.done ? "done" : j === i ? "cur" : "",
      "aria-label": `${x.name}${x.done ? ", logged" : ""}`, "aria-current": j === i ? "step" : null, onclick: () => go(j) })));
    if (!e) {
      node.replaceChildren(top, el("div", { class: "ph-s-body" },
        el("p", { class: "ph-none" }, "No exercises lined up yet."),
        el("button", { class: "primary wide", onclick: () => pickExercise(day, S.gym.sessions[day], (nm) => addEx(day, nm)) }, "Add exercise")));
      return;
    }
    Draft.set("open", { day, name: e.name });
    // coach: main lift first while fresh. One gentle hint per session when an isolation move is opened first, never a block.
    const first0 = w.exercises[0], coI = coachFor(e.name, day);
    if (i > 0 && first0 && !first0.done && coI && Array.isArray(coI.range) && coI.range[0] >= 12 && !Draft.get(`hint:${day}:main`)) {
      Draft.set(`hint:${day}:main`, 1);
      toast("Main lift first while you're fresh.");
    }
    const co = coachFor(e.name, day) || Draft.get(`swap:${day}:${e.name.toLowerCase()}`);
    const lastS = L.lastSets(S.gym, e.name, day);
    const saved = e.done ? (e.sets || [{ kg: e.kg, reps: e.reps != null ? e.reps : null }]) : [];
    const range = co && Array.isArray(co.range) ? co.range : repRange(e.name);
    const oneArm = !!(L.isOneArm && L.isOneArm(e.name));      // weight = one arm, reps = per side
    // set style (coach, 2026-12-09): about 60% straight sets, 40% a top set or a finisher; always optional
    const styleKey = `style:${day}:${e.name.toLowerCase()}`;
    const slot = w.exercises.slice(0, i).filter((x) => !((coachFor(x.name, day) || {}).day)).length;
    let style = co && co.ramp ? "straight" : Draft.get(styleKey) || e.style || (L.styleFor ? L.styleFor(S.gym, e.name, day, { main: !!(co && co.day), kind: co && co.kind, slot, tired: tiredOn(day) }) : "straight");
    const baseKg = co && co.target != null ? Number(co.target) : saved.length && saved[0].kg != null ? Number(saved[0].kg)
      : lastS && lastS.sets.length && lastS.sets[0].kg != null ? Number(lastS.sets[0].kg) : null;
    let plan = style !== "straight" && L.styleSets ? L.styleSets(style, e.name, baseKg, co ? co.rep_goal : null, range) : null;
    if (!plan || plan.style === "straight") { plan = null; style = "straight"; }
    const dkey = `set:${day}:cur:${e.name.toLowerCase()}`, d = Draft.get(dkey) || {};
    const str = (v) => (v == null ? "" : String(+v));
    // the weight the next set starts from: what you just did, else the coach's aim, else the same set last time
    // too light (coach, 2026-12-09): the last set went well past the range, so the next one starts heavier (never in an easy week)
    const lastSet = saved.length ? saved[saved.length - 1] : null;
    const light = lastSet && L.tooLight && !(co && co.ramp) && !(S.coach && S.coach.easy && day === today()) && (style === "straight" || saved.length === 1)
      ? L.tooLight(e.name, lastSet.kg != null ? Number(lastSet.kg) : null, Number(lastSet.reps) || 0, range, co ? co.rep_goal : null, co ? co.kind : null, checkOf(day), e.added ? "added" : co && co.scale) : null;
    // Fresh (coach, 2026-12-09): one optional bonus top set after the planned sets, first main lift of the session only
    const plannedN = plan ? plan.sets.length : (co && co.sets) || 3;
    // the session's first main lift: the first with a heavy/light day, else the first exercise (presets put the main lift first)
    const dayIx = w.exercises.findIndex((x) => { const c2 = coachFor(x.name, day); return c2 && c2.day; });
    const firstMain = dayIx >= 0 ? dayIx : 0;
    const bestToday = saved.reduce((m, s) => (s.kg != null && Number(s.kg) > (m || 0) ? Number(s.kg) : m), null);
    const fb = checkOf(day) === "fresh" && !(co && co.ramp) && L.freshBonus && i === firstMain && saved.length <= plannedN ? L.freshBonus(co, bestToday, e.name) : null;
    const pl = (j) => (plan && plan.sets[j]) || (fb && j === plannedN ? { kg: fb.kg, reps: fb.reps, label: "Bonus" } : null);
    const hintKg = light ? str(light.kg) : pl(saved.length) && pl(saved.length).kg != null ? str(pl(saved.length).kg) : saved.length ? str(saved[saved.length - 1].kg) : co && co.target != null ? str(co.target)
      : lastS && lastS.sets.length ? str(lastS.sets[Math.min(saved.length, lastS.sets.length - 1)].kg) : "";
    // the reps the next set starts from: the set before it, else the same set last time (so "Log set" is one tap)
    const repStr = (v) => (v != null && v !== "" && Number.isFinite(+v) ? String(+v) : "");
    const hintReps = pl(saved.length) ? repStr(pl(saved.length).reps) : saved.length ? repStr(saved[saved.length - 1].reps) : co && co.rep_goal != null ? repStr(co.rep_goal)
      : lastS && lastS.sets.length ? repStr(lastS.sets[Math.min(saved.length, lastS.sets.length - 1)].reps) : "";

    // the aim card: the big number is today's target, the reason sits under it
    const body = co && co.kind === "bodyweight";
    const label = !co ? (lastS ? "Last time" : "First time") : co.target == null ? (body ? "Today" : "First time")
      : co.kind === "easy" ? (unwellOn(day) ? "Easy today, about" : "Easy week, about") : co.kind === "down" ? "Go a bit lighter, about" : /^stay/i.test(co.aim || "") ? "Stay at about" : "Aim for about";
    const big = co && co.scale === "bodyweight" ? "Bodyweight" : co && co.scale && co.target != null ? (co.scale === "assist" ? `${kgNum(co.target)} kg help` : `+${kgNum(co.target)} kg`)
      : co && co.target != null ? `${kgNum(co.target)} kg` : body ? "Bodyweight" : !co && lastS && lastS.sets[0].kg != null ? `${kgNum(Math.max(...lastS.sets.map((x) => x.kg || 0)))} kg` : !co && lastS ? "Bodyweight" : "Find a weight";
    const why = co ? (co.target == null && co.aim ? co.aim : co.last) : lastS ? L.setsText(L.cleanSets(lastS.sets)) : `Pick one you can do ${dash(range)} good reps with`;
    const aim = el("div", { class: "ph-aim" }, el("small", {}, label), el("b", {}, big), why ? el("p", {}, why) : null);

    // at most two coach lines
    const c = S.coach || {}, back = L.easeBack(S.gym, today());
    const lines = [];
    const tn = tiredNote(e.name, day) || (i === 0 && tiredOn(day) ? w.exercises.map((x) => tiredNote(x.name, day)).find(Boolean) : null);
    if (tn) lines.push(["coach", tn]);
    if (fb) lines.push(["flame", fb.note]);
    if (c.easy && day === today()) lines.push(["coach", `${c.easy.title}: ${c.easy.text}`]);
    else if (back && day === today()) lines.push(["coach", `First session back: you were ${back} last week, so half the sets, stop 3 reps short.`]);
    if (i === 0 && !w.exercises.some((x) => x.done) && c.primer && c.for === today()) lines.push(["flame", `First: ${c.primer}`]);
    if (co && co.warmup && !saved.length) lines.push(["flame", co.warmup]);
    if (co && co.form && !saved.length) lines.push(["coach", co.form]);      // coach spec 2026-12-10: one form cue, before the first set
    if (!co) lines.push(["clock", `${dash(range)} reps · ${L.defaultCue ? L.defaultCue(e.name) : "stop with 1-2 left"}`]);   // no coach item (added or first time): still a rep aim
    if (co && (co.cue || co.effort)) lines.push(["clock", co.cue || co.effort]);   // cue: the rep mindset (coach); rest sits in the line above
    if (co && co.plateau_text && !saved.length) lines.unshift(["coach", co.plateau_text]);   // §17 plateau ladder: the step for today, first
    const coach = lines.length ? el("div", { class: "ph-clines" }, ...lines.slice(0, 2).map(([ic, t]) => el("p", {}, icon(ic), el("span", {}, t)))) : null;

    // sets (Lucas, 2026-12-09): no "Log set" per set. Fill weight + reps and move to the next set row: that set counts.
    // Three rows by default; the bottom button finishes the exercise and goes back to the list.
    // a finished exercise (all planned sets logged) shows no new set row: reopening it must never add a set (Lucas, 2026-12-09)
    const planned = plannedN;      // Not well: the coach says 2 sets
    const full = e.done && saved.length >= planned && !fb;
    const baseRows = full ? saved.length : Math.max(planned + (fb ? 1 : 0), saved.length + 1);
    const onBonus = !!fb && saved.length === planned;
    const total = baseRows + (live.extra || 0);
    const showCur = saved.length < total;
    const kg = el("input", { type: "text", "aria-label": `Set ${saved.length + 1} weight in kg`, value: d.kg != null ? d.kg : hintKg, placeholder: "–" });
    const reps = el("input", { type: "text", "aria-label": `Set ${saved.length + 1} reps`, value: d.reps != null ? d.reps : hintReps, placeholder: pl(saved.length) && pl(saved.length).reps == null ? "max" : dash(range) });
    // rt: he typed or stepped this set's reps himself (a prefill he never touched doesn't count)
    const keep = (ev) => { const was = Draft.get(dkey) || {}, mine = !!(ev && ev.target === reps);
      Draft.set(dkey, { kg: kg.value, reps: reps.value, touched: 1, rt: mine || was.rt ? 1 : 0, rtAt: mine ? Date.now() : was.rtAt || null }); };
    kg.addEventListener("input", keep); reps.addEventListener("input", keep);
    // assisted pull-up / dip (coach spec 2026-12-10): one scale, help -> bodyweight -> added. The label under the kg says
    // which; tap it to switch help / added (no minus typing). 0 or blank = bodyweight.
    const isSc = !!(L.isScale && L.isScale(e.name));
    const addKey = `added:${day}:${e.name.toLowerCase()}`;
    let added = isSc && (Draft.get(addKey) != null ? !!Draft.get(addKey) : e.done ? !!e.added : !!(co && co.scale === "added"));
    const unit = el("small", {}, "kg");
    const drawUnit = () => { if (isSc) unit.textContent = !(L.cleanKg(kg.value) > 0) ? "bodyweight" : added ? "kg added" : "kg help"; };
    const unitBox = isSc ? el("button", { class: "ph-unit", "aria-label": "Switch between help and added weight",
      onclick: () => { added = !added; Draft.set(addKey, added ? 1 : 0); drawUnit(); Pad.refresh(); } }, unit) : el("small", {}, oneArm ? "kg/arm" : "kg");
    kg.addEventListener("input", drawUnit); drawUnit();
    // one step is the exercise's own (Coach C, 2026-12-11): 5 kg on leg press, machine chest press and machine help,
    // 2 kg on small dumbbells and added weight on bodyweight moves, 2.5 kg otherwise. Any weight can still be typed.
    const kgStep = (base) => (isSc ? (added ? 2.5 : 5) : L.stepFor ? L.stepFor(e.name, base || 0) : 2.5);
    const step = (dir) => { const base = L.cleanKg(kg.value) ?? 0; kg.value = String(Math.max(0, Math.round((base + dir * kgStep(base)) * 100) / 100)); kg.dispatchEvent(new Event("input")); };
    // a logged bonus set makes it a top-set exercise, so the coach judges progress on set 1 (not the bonus weight)
    const store = (sets, st = style) => changeGym((g) => { L.gymActions.setSets(g, day, i, sets, isSc ? added : undefined); if (L.gymActions.setStyle) L.gymActions.setStyle(g, day, i, st); });
    const valid = () => kgOk(kg.value) && L.cleanReps(reps.value) !== null;
    // commit the set you're on; quiet = don't nag when it isn't filled in
    const commit = async (quiet) => {
      if (!kgOk(kg.value)) { if (!quiet) { Pad.open(kg); toast("Type the weight like 42.5."); } return false; }
      if (L.cleanReps(reps.value) === null) { if (!quiet) { Pad.open(reps); toast(reps.value.trim() ? "Reps: a whole number, 1-50." : "Type the reps for this set."); } return false; }
      const sets = [...saved.map((s) => ({ kg: s.kg, reps: s.reps })), { kg: kg.value.trim(), reps: reps.value.trim() }];
      // the typed set is cleared only once it is queued (kept on this phone), never before
      const ok = await store(sets, onBonus ? "topset" : style);
      if (!ok) return false;
      Draft.clear(dkey);
      buzz(10);
      return true;
    };
    // rest (Lucas, 2026-12-10): saving a set starts a quiet countdown; never blocks logging the next set early
    const restS = restOf(co, e.name);
    let logging = false;
    // auto: logged by leaving the pad after typing the reps. Coach C: the rest then counts from his last reps key
    // (a late close hands him no extra rest), and a short line says it was saved.
    const nextSet = async (focus, auto) => {
      if (logging) return;
      logging = true;
      const typedAt = auto ? (Draft.get(dkey) || {}).rtAt : null, from = typedAt && typedAt <= Date.now() ? typedAt : Date.now();
      if (!(await commit(!!auto))) { logging = false; return; }
      const resting = saved.length + 1 < total, left = Math.round((from + restS * 1000 - Date.now()) / 1000);
      if (resting) Draft.set(`rest:${day}`, { name: e.name, from, until: from + restS * 1000, set: saved.length + 2 });
      Pad.close();                       // logged: the pad steps aside for the rest ring
      drawSession();
      if (auto) toast(`Set ${saved.length + 1} saved${resting && left > 0 ? ` · rest ${L.restText(restS)}` : ""}`);
      // the ping for this rest; after the last set there is no rest, so a pending ping is dropped
      if (restVia() === "shortcut") { if (resting && left > 0 && !document.hidden && restAlertOn()) pingShortcut(left); }   // the countdown lives in Draft, so the trip to Shortcuts loses nothing
      else syncRestPing(day);
    };
    const setNo = saved.length + 1;
    // Lucas, 2026-12-11: he types the reps and forgets the next step, so the set wasn't saved and no rest started.
    // Typing the reps is the set: once he has typed them, leaving the pad any way (Log set, hide, a tap elsewhere,
    // locking the phone) logs the set and starts the rest. A prefilled set he never touched is not logged by leaving.
    const leftPad = (to) => { if (to !== kg && to !== reps && (Draft.get(dkey) || {}).rt && valid()) nextSet(null, true); };
    Pad.bind(kg, { kind: "kg", title: `Set ${setNo} · Weight`, step: kgStep, nextLabel: "Next", next: () => Pad.open(reps), leave: leftPad });
    Pad.bind(reps, { kind: "reps", title: `Set ${setNo} · Reps${oneArm ? " per side" : ""}`, seed: range ? range[0] : null, nextLabel: "Log set", next: () => nextSet(), leave: leftPad });
    const undo = async (j) => {
      const before = saved.map((s) => ({ kg: s.kg, reps: s.reps }));
      const sets = before.filter((_, k) => k !== j);
      await store(sets);
      toast(`Set ${j + 1} deleted.`);                     // Lucas: an "Are you sure?" first, no Undo
      drawSession();
    };
    const fmt = (s) => `${s.kg != null ? `${kgNum(s.kg)} kg` : "BW"}${s.reps != null ? ` × ${s.reps}` : ""}`;
    const later = [];
    for (let j = saved.length + 1; j < total; j++) {
      const hk = pl(j) && pl(j).kg != null ? str(pl(j).kg) : hintKg, hr = pl(j) ? (pl(j).reps == null ? "max" : String(pl(j).reps)) : hintReps;
      const go2 = (what) => (ev) => { ev.preventDefault(); nextSet(what); };
      const wrow = el("div", { class: "ph-set wait", "data-del": "Delete" }, el("span", {}, `Set ${j + 1}`, pl(j) && pl(j).label ? el("small", { class: "ph-tag" }, pl(j).label) : null),
        el("button", { class: "ph-wait", "aria-label": `Set ${j + 1}: start it (saves set ${saved.length + 1})`, onclick: go2("kg") },
          el("b", {}, hk ? `${hk} kg` : "– kg"), el("b", {}, hr ? `× ${hr}` : "× –")));
      // a set added by mistake: swipe it away
      later.push(j >= baseRows && live.extra > 0 ? swipeDelete(wrow, () => { live.extra = Math.max(0, live.extra - 1); drawSession(); }) : wrow);
    }
    // a logged set stays editable (Lucas, 2026-12-09: changing set 1's reps must stick). Saves when you leave the field;
    // clearing both fields removes the set (with Undo).
    function doneRow(s, j) {
      const k0 = s.kg != null ? String(+s.kg) : "", r0 = s.reps != null ? String(s.reps) : "";
      const k = el("input", { type: "text", "aria-label": `Set ${j + 1} weight in kg`, value: k0, placeholder: "BW" });
      const r = el("input", { type: "text", "aria-label": `Set ${j + 1} reps`, value: r0, placeholder: "reps" });
      // saves when the pad leaves this row (Done, another row, or a tap elsewhere)
      const save = async () => {
        const kv = k.value.trim(), rv = r.value.trim();
        if (kv === k0 && rv === r0) return;
        if (!kv && !rv) { k.value = k0; r.value = r0; return confirmSheet(`Delete set ${j + 1}?`, fmt(s), "Delete", () => undo(j), "Keep it"); }
        if (kv && !kgOk(kv)) { k.value = k0; return toast("Type the weight like 42.5."); }
        if (L.cleanReps(rv) === null) { r.value = r0; return toast("Reps: a whole number, 1-50."); }
        const sets = saved.map((x, q) => (q === j ? { kg: L.cleanKg(kv) != null ? kv : null, reps: rv } : { kg: x.kg, reps: x.reps }));
        await store(sets);
        if (live && live.i === i) drawSession();
      };
      Pad.bind(k, { kind: "kg", title: `Set ${j + 1} · Weight`, step: kgStep, nextLabel: "Next", next: () => Pad.open(r), leave: (to) => { if (to !== r) save(); } });
      Pad.bind(r, { kind: "reps", title: `Set ${j + 1} · Reps${oneArm ? " per side" : ""}`, seed: range ? range[0] : null, nextLabel: "Done", next: () => Pad.close(), leave: (to) => { if (to !== k) save(); } });
      return swipeDelete(el("div", { class: "ph-set done", "data-del": "Delete" }, el("i", {}, icon("check")), el("span", {}, `Set ${j + 1}`),
        el("label", { class: "ph-dkg" }, k, el("small", {}, "kg")), el("small", { class: "ph-x2" }, "×"), el("label", { class: "ph-dreps" }, r)), () =>
        confirmSheet(`Delete set ${j + 1}?`, fmt(s), "Delete", () => undo(j), "Keep it"));
    }
    // the style, once per exercise; optional: tap for straight sets any time before the last set
    const styleChip = plan && saved.length < total ? el("button", { class: "ph-style", onclick: () => confirmSheet("Straight sets instead?", "Same weight and reps goal on every set.", "Straight sets",
      async () => { Draft.set(styleKey, "straight"); if (saved.length) await changeGym((g) => L.gymActions.setStyle(g, day, i, "straight")); drawSession(); }, "Keep it") },
      el("b", {}, plan.title), plan.line ? el("small", {}, plan.line) : null) : null;
    const setCard = el("div", { class: "ph-sets" },
      ...saved.map((s, j) => doneRow(s, j)),
      !showCur ? null : el("div", { class: "ph-set cur" }, el("span", {}, `Set ${saved.length + 1}`, pl(saved.length) && pl(saved.length).label ? el("small", { class: "ph-tag" }, pl(saved.length).label) : null),
        el("button", { class: "ph-step", "aria-label": "Lower the weight one step", onclick: () => step(-1) }, icon("minus")),
        el("label", { class: "ph-kg" }, light && d.kg == null ? el("i", { class: "ph-up" }, "↑") : null, kg, unitBox),
        el("button", { class: "ph-step", "aria-label": "Raise the weight one step", onclick: () => step(1) }, icon("plus")),
        el("label", { class: "ph-reps" }, reps)),
      ...later,
      el("button", { class: "ph-addset", onclick: () => { live.extra = (live.extra || 0) + 1; drawSession(); } }, icon("plus"), "Add set"));
    const onLast = saved.length + 1 >= total;
    const finishEx = async () => {
      // the set you're on counts if you filled it in (or it's the last one); a prefilled set you never touched doesn't
      const empty = !kg.value.trim() && !reps.value.trim();
      if (showCur && !empty && (onLast || d.touched) && !(onBonus && !(Draft.get(dkey) || {}).touched) && !(await commit(!onLast)) && onLast) return;   // last set half filled: say what's missing
      const wNow = (S.gym.workouts || {})[day], eNow = wNow && wNow.exercises[i];
      if (eNow && eNow.done) Draft.set(`last:${day}`, eNow.name);
      if (live) { live.extra = 0; Draft.clear(dkey); live.i = -1; live.scrollNext = true; drawSession(); }
    };
    const tint = () => { const b = node.querySelector(".ph-logset"); if (b) { const on = valid(); b.classList.toggle("primary", on); b.classList.toggle("ghost", !on); } };
    kg.addEventListener("input", tint); reps.addEventListener("input", tint);
    live.focus = null;
    // what comes next
    const nx = w.exercises[i + 1], nt = nx && (coachFor(nx.name, day) || Draft.get(`swap:${day}:${nx.name.toLowerCase()}`));
    const next = nx ? el("button", { class: "ph-next", onclick: () => go(i + 1) }, `Next: ${shortEx(nx.name)}${nt && nt.target != null ? ` · about ${nt.scale ? kgWords(nt.scale, nt.target) : `${kgNum(nt.target)} kg`}` : ""}`)
      : finPlan() && !unwellOn(day) && !w.cardio.some((x) => x.when === "end") ? el("button", { class: "ph-next", onclick: () => { live.i = -1; drawSession(); } }, `Next: Stairmaster finisher · ${finPlan().kcal} kcal at level ${finPlan().level}`)
        : el("button", { class: "ph-next", onclick: () => finish(day) }, "That was the last one: finish");

    const noteSheet = () => {
      const lastN = L.lastNote(S.gym, e.name, day);
      const ta = el("textarea", { rows: 3, placeholder: "Bar holder height, seat, grip …", "aria-label": "Note" }, e.note || (lastN ? lastN.note : ""));
      let close;
      close = sheet(`Note · ${shortEx(e.name)}`, lastN && !e.note ? `From ${dayName(lastN.date)}` : "",
        el("div", { class: "field" }, ta),
        el("div", { class: "row end" }, el("button", { class: "ghost", onclick: () => close() }, "Cancel"),
          el("button", { class: "primary", onclick: async () => { close(); await changeGym((g) => L.gymActions.setNote(g, day, i, ta.value), "Note saved."); drawSession(); } }, "Save")));
    };
    // Note and Remove sit behind "···" beside Swap; + Exercise and Cardio live on the list only (Lucas, 2026-12-11:
    // the lift screen must fit an iPhone 13 mini without scrolling)
    // the note is one tap away (Lucas, 2026-12-11): a Note button beside Swap, and the note itself shown under the cue
    const moreBtn = el("button", { class: `ph-swap ph-notebtn${e.note ? " on" : ""}`, onclick: noteSheet }, "Note");
    const noteLine = e.note ? el("button", { class: "ph-noteline", onclick: noteSheet }, e.note) : null;

    // the rest countdown: a donut ring beside Finish exercise that empties as the rest runs out (Lucas, 2026-12-11);
    // mint "Go" at zero, one short buzz; gone after the last set
    const rs = Draft.get(`rest:${day}`);
    let restChip = null;
    clearInterval(live.restTimer);
    Pad.rest("");
    if (rs && rs.name === e.name && showCur && Date.now() - rs.until < 60000) {
      const NS = "http://www.w3.org/2000/svg", R = 26, C = 2 * Math.PI * R;
      const svg = document.createElementNS(NS, "svg"); svg.setAttribute("viewBox", "0 0 64 64");
      const mk = (cls) => { const c = document.createElementNS(NS, "circle"); c.setAttribute("cx", "32"); c.setAttribute("cy", "32"); c.setAttribute("r", String(R)); c.setAttribute("class", cls); svg.append(c); return c; };
      mk("bg"); const arc = mk("arc"); arc.setAttribute("stroke-dasharray", String(C));
      const txt = el("b", {}), cap = el("small", {}, "Rest");
      restChip = el("div", { class: "ph-ring", role: "timer", "aria-live": "off" }, svg, el("span", {}, txt, cap));
      const total = Math.max(1, (rs.until - (rs.from || rs.until - restS * 1000)) / 1000);
      const tick = () => {
        const left = Math.ceil((rs.until - Date.now()) / 1000);
        if (left > 0) {
          txt.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`; cap.textContent = "Rest"; Pad.rest(`Rest ${txt.textContent}`);
          arc.setAttribute("stroke-dashoffset", String(C * (1 - Math.min(1, left / total)))); restChip.classList.remove("go"); return;
        }
        txt.textContent = "Go"; cap.textContent = ""; Pad.rest("Go"); arc.setAttribute("stroke-dashoffset", "0"); restChip.classList.add("go");
        if (!rs.buzzed) { rs.buzzed = 1; Draft.set(`rest:${day}`, rs); buzz(60); }
        clearInterval(live && live.restTimer);
      };
      tick();
      live.restTimer = setInterval(tick, 1000);
    } else if (rs && rs.name === e.name && !showCur) Draft.clear(`rest:${day}`);

    node.replaceChildren(top, segs, el("div", { class: "ph-s-body" },
      el("p", { class: "ph-over" }, `Exercise ${i + 1} of ${n}${co && co.day && range ? ` · ${cap1(co.day)} ${dash(range)}` : range ? ` · ${dash(range)} reps${oneArm ? " per side" : ""}` : ""} · Rest ${L.restText(restS)}`),
      el("div", { class: "ph-s-name" }, el("h1", {}, shortEx(e.name)),
        L.canOneArm && L.canOneArm(e.name) ? el("button", { class: `ph-swap ph-arm${oneArm ? " on" : ""}`, "aria-pressed": String(oneArm),
          onclick: async () => { let nn = null; if (await changeGym((g) => { nn = L.gymActions.toggleOneArm(g, day, i); }) && nn) { buzz(10); drawSession(); } } }, oneArm ? "One arm" : "Both arms") : null,
        // coach spec §9d: "Cable | Z-bar" for forearm moves 2 and 3, before the first set; remembered for next time
        L.twinOf && L.twinOf(e.name) && !saved.length ? el("div", { class: "ph-seg2", role: "group", "aria-label": "Cable or Z-bar" },
          ...[["Cable", !L.isZbar(e.name)], ["Z-bar", L.isZbar(e.name)]].map(([t, on]) => el("button", { class: `ph-swap ph-arm${on ? " on" : ""}`, "aria-pressed": String(on),
            onclick: on ? null : async () => { let nn = null; if (await changeGym((g) => { nn = L.gymActions.toggleTwin(g, day, i); }) && nn) { buzz(10); drawSession(); } } }, t))) : null,
        el("button", { class: "ph-swap", onclick: () => swap(day, i, co, saved.length > 0) }, icon("swap"), saved.length ? "Swap the rest" : "Swap"), moreBtn),
      aim, coach, noteLine, styleChip, setCard, light && !d.touched ? el("p", { class: "ph-light" }, el("i", { class: "ph-up" }, "↑"), light.text) : null),
      el("div", { class: `ph-s-foot${restChip ? " ph-foot-ring" : ""}` }, restChip,
        // Lucas, 2026-12-11: a clear Log button that saves the set and starts the rest. It shows while a set is open;
        // once the sets are in it becomes Finish exercise ("List" leaves early).
        showCur ? el("button", { class: `wide ph-log ph-logset ${valid() && L.cleanReps(reps.value) !== null ? "primary" : "ghost"}`, onclick: () => nextSet() }, `Log set ${saved.length + 1}`)
          : el("button", { class: "wide ph-log primary", onclick: finishEx }, "Finish exercise")));
    Pad.sync(node);
  }

  async function addEx(day, name) {
    let j = -1;
    if (await changeGym((g) => { j = L.gymActions.addExercise(g, day, { name }); }) && live && j >= 0) { live.i = j; drawSession(); }
  }

  // Swap: the same suggestions and weight conversion as before (L.swapsFor); the pick opens straight in the session
  function swap(day, index, co, mid) {   // mid: sets already logged, so the substitute takes the rest (logic.js)
    const e = (((S.gym.workouts || {})[day] || {}).exercises || [])[index];
    if (!e) return;
    const tgt = co && co.target != null ? co.target : null;
    const range = co && Array.isArray(co.range) ? co.range : repRange(e.name);
    const opts = L.swapsFor(S.gym, L.baseName ? L.baseName(e.name) : e.name, tgt, day);
    const each = (n) => (/\bdb\b|dumbbell/i.test(n) ? " each hand" : "");
    let close;
    const go = async (n, kg, from) => {
      close();
      let j = index;
      if (!(await changeGym((g) => { j = L.gymActions.swapExercise(g, day, index, n); }, `Swapped: ${shortEx(e.name)} → ${shortEx(n)}.`))) return;
      if (kg != null && !coachFor(n, day))
        Draft.set(`swap:${day}:${n.toLowerCase()}`, { target: kg, range, aim: `Aim for about ${L.weightText(kg)}${each(n)}`,
          last: from === "history" ? "Your last weight on this one" : `Swapped in for ${shortEx(e.name)}${tgt != null ? ` (about ${L.weightText(tgt)})` : ""}`,
          effort: co && co.effort, rest: co && co.rest });
      if (live) { live.i = j; drawSession(); }
    };
    const sub = (o) => [o.kg != null ? `about ${L.weightText(o.kg)}${each(o.name)}${o.from === "history" ? " (your last)" : ""}`
      : `find a weight for ${dash(range)} reps`, o.why].join(" · ");
    const body = el("div", {},
      opts.length ? el("div", { class: "ph-tile ph-opts" }, ...opts.map((o) => el("button", { onclick: () => go(o.name, o.kg, o.from) }, el("b", {}, o.name), el("small", {}, sub(o)))))
        : el("p", { class: "ph-none" }, "No suggestions for this one yet. Pick anything that works the same muscles."),
      el("div", { class: "ph-sh-foot" },
        el("button", { class: "ph-text fin", onclick: () => { close(); pickExercise(day, S.gym.sessions[day] || [], (n) => go(n, null, "new")); } }, "Something else…"),
        el("button", { class: "ph-text", onclick: () => close() }, "Back")));
    close = sheet(mid ? `Swap the rest of ${shortEx(e.name)}` : `Swap ${shortEx(e.name)}`,
      mid ? `Your logged sets stay on ${shortEx(e.name)}.` : "Busy? These train the same muscles. Tap one to log it instead.", body);
  }

  function endSheet(day) {
    const w = (S.gym.workouts || {})[day], any = w && (w.exercises.some((e) => e.done) || w.cardio.length);
    let close;
    close = sheet("End session?", any ? "What you logged so far is saved either way." : "Nothing is logged yet.",
      el("div", { class: "ph-acts" },
        el("button", { class: "ghost", onclick: () => { close(); closeSession(); render(); } }, "Leave for now, continue later"),
        any ? el("button", { class: "ghost", onclick: () => { close(); finish(day, true); } }, "Finish with what's logged")
          : el("button", { class: "ghost danger", onclick: () => { close(); closeSession(); changeGym((g) => L.gymActions.markDone(g, day, false), "Session discarded."); } }, "Discard this session"),
        el("button", { class: "primary", onclick: () => close() }, "Keep going")));
  }

  async function finish(day, sure) {
    const w = (S.gym.workouts || {})[day];
    if (!w) return;
    const todo = w.exercises.filter((e) => !e.done).length, planned = w.exercises.length;
    const done = async () => {
      const ms = Date.now() - startedAt(day);
      if (!(await changeGym((g) => L.gymActions.finishWorkout(g, day)))) return;
      Draft.clear(`session:${day}:started`);
      closeSession();
      buzz([20, 40, 30]);
      summary(day, planned, ms);
    };
    if (todo && !sure) confirmSheet("Finish session?", `${todo} exercise${todo === 1 ? "" : "s"} you didn't start will be left out. You can still edit it afterwards.`, "Finish", done, "Keep going");
    else done();
  }

  function summary(day, planned, ms) {
    const w = (S.gym.workouts || {})[day] || { exercises: [], cardio: [] };
    const [, m, d] = day.split("-").map(Number);
    const done = w.exercises.filter((e) => e.done), bests = done.filter((e) => isBest(e.name, e, day)).length;
    const n = L.weekCount(S.gym, L.mondayOf(day)), mins = Math.round(ms / 60000);
    const timed = ms > 60000 && ms < 6 * 3.6e6;                       // a timer that makes sense (not an old open session)
    const node = el("div", { class: "ph-session ph-summary", role: "dialog", "aria-modal": "true", "aria-label": "Session done" });
    const close = () => { node.remove(); if (!document.querySelector(".sheet-wrap:not(.closing)")) document.documentElement.classList.remove("locked"); S.tab = "gym"; render(); };
    let bestsTile = null;
    const kcal = L.cardioKcal(w.cardio);
    const burn = L.sessionKcal ? L.sessionKcal(S.gym, day) : null;   // the coach's estimate (logic.js), no other formula
    const cardioNames = [...new Set(L.cleanCardio(w.cardio).filter((c) => Number(c.kcal) > 0).map((c) => (c.machine && c.machine !== L.CARDIO_LABEL ? c.machine : "cardio")))].join(" + ");
    node.append(el("div", { class: "ph-s-body" },
      el("p", { class: "ph-over" }, `${sessionLabel(S.gym.sessions[day] || [])} · ${L.NAMES[L.weekday(day)]} ${d} ${L.MONTHS[m - 1].slice(0, 3)}`),
      el("h1", {}, "Session done"),
      el("p", { class: "ph-sum-sub" }, [timed ? `${mins} min` : "", `Session ${n} of ${S.gym.goal} this week`].filter(Boolean).join(" · ")),
      el("div", { class: "ph-stats" },
        timed ? el("div", {}, el("small", {}, "Time"), el("b", {}, fmtClock(ms))) : null,
        el("div", {}, el("small", {}, "Exercises"), el("b", {}, `${done.length} / ${Math.max(planned, done.length)}`)),
        bestsTile = el("div", {}, el("small", {}, "Bests"), el("b", { class: bests ? "mint" : "" }, String(bests)))),
      burn ? el("div", { class: "ph-stats" }, el("div", {}, el("small", {}, "Burned"), el("b", {}, `≈ ${burn.kcal} kcal`),
        el("p", { class: "ph-burn" }, [`${burn.lo}-${burn.hi}`, burn.liftMin ? `lifting ~${burn.liftMin} min` : "", ].filter(Boolean).join(" · ") + (burn.cardio ? ` + ${cardioNames}` : "")))) : null,
      done.length || kcal ? el("h2", {}, "What you did") : null,
      done.length || kcal ? el("section", { class: "card ph-sess" }, exRows(w, day),
        kcal ? el("div", { class: "ph-exs" }, el("div", { class: "ph-ex" }, el("div", { class: "grow" }, el("b", {}, "Cardio"), el("small", {}, w.cardio.map(L.cardioText).join(" · "))))) : null) : null),
      el("div", { class: "ph-s-foot" }, el("button", { class: "primary wide", onclick: close }, "Done")));
    document.body.append(node);
    document.documentElement.classList.add("locked");
    if (!calm.matches && node.animate) node.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: "ease-out" });
    if (bests > 0 && bestsTile && !calm.matches && bestsTile.animate) {
      bestsTile.animate([{ transform: "scale(.9)" }, { transform: "scale(1)" }], { duration: 450, delay: 120, easing: "cubic-bezier(.34, 1.56, .64, 1)", fill: "backwards" });
      buzz(20);
    }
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
  return { active, head, kick, session, startSheet, addSheet, shortEx, redraw: drawSession, get live() { return live ? live.day : null; } };
})();
