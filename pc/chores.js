// Chores pages of the PC app: Dashboard, To do, a chore's ticket, History (pc_pages/chores.py).
// Everything shown is worked out in Python; this only draws it.
"use strict";
(() => {
  const HUE = { emerald: "ok", slate: "mut", cyan: "partner", amber: "warn", indigo: "event", sky: "accent", red: "late", orange: "dinner" };
  const tag = (text, hue) => el("span", { class: `tag ch-${HUE[hue] || "mut"}` }, text);
  const stop = (fn) => (e) => { e.stopPropagation(); fn(); };
  const badge = (data) => { if (data && data.todo != null) PC.badge("todo", data.todo); };

  // Opening a chore remembers where you came from, for Back (and closing it returns there, as on the PC).
  const openTicket = (num) => PC.open("ticket", { num, from: S.tab === "ticket" ? (PC.state.ticket?.params?.from || "todo") : S.tab });
  // The task forms live on the Recurring tasks page (another page group).
  function editTask(task) {
    if (!task) return;
    if (PC.pages.recurring) PC.open("recurring", { edit: task.id || task });
    else toast("The task forms aren't in the web app yet. Edit it in the Chores window.");
  }
  const onceButton = (cls = "primary sm") => (PC.pages.recurring
    ? el("button", { class: cls, onclick: () => PC.open("recurring", { new: "once" }) }, "+ One-time task") : null);
  const doIt = (num, what, extra = {}) => PC.act("chores.do", { num, what, ...extra });

  // a header with extra buttons before the refresh button
  function head(title, sub, over, ...buttons) {
    const h = header(title, sub, over);
    h.classList.add("ch-head");
    const refresh = h.querySelector("button.icon");
    for (const b of buttons.filter(Boolean)) h.insertBefore(b, refresh);
    return h;
  }
  const count = (n, late) => el("span", { class: `count ${late ? "late" : ""}` }, String(n));
  const side = (text) => el("span", { class: "ch-side" }, text);

  // A table: cols [{label, cls}], rows [{cells: [node|string], click, key}]
  function table(cols, rows, { headRow = true } = {}) {
    return el("table", { class: "pc-table ch-t" },
      headRow ? el("thead", {}, el("tr", {}, ...cols.map((c) => el("th", { class: c.cls || "" }, c.label)))) : null,
      el("tbody", {}, ...rows.map((r) => el("tr", { class: r.click ? "click" : "", "data-key": r.key, onclick: r.click || null },
        ...r.cells.map((x, i) => el("td", { class: cols[i].cls || "" }, x))))));
  }
  const subj = (title, sub, extra) => [el("div", { class: "ch-subj" }, title), sub ? el("small", {}, sub) : null, extra || null];
  const dueCell = (d) => [el("span", { class: d.late ? "late" : "" }, d.text), d.sub ? el("small", { class: d.late ? "late" : "" }, d.sub) : null];
  const acts = (...b) => el("div", { class: "ch-acts" }, ...b.filter(Boolean));
  const btn = (label, fn, cls = "ghost sm") => el("button", { class: cls, onclick: stop(fn) }, label);

  // ---------------------------------------------------------------- To do
  // reminders (the daily stretch): not chores, so no ticket, no count, never overdue. Just there to tick off.
  // coach spec §11: the Sunday waist check. One cm field prefilled with the last reading, a 3 cm sanity check.
  // spec §16: the first Sunday of the month adds shoulders and arm (r.fields); each field saves on its own.
  const RANGE = { waist: [40, 200, "92.5"], shoulders: [70, 200, "124"], arm: [20, 70, "38.5"] };
  const bodyField = (f, sub) => {
    const last = f.last != null ? Number(f.last) : null, big = Number(f.big) || 3, [lo, hi, eg] = RANGE[f.key];
    const input = el("input", { type: "text", inputmode: "decimal", value: last != null ? String(last) : "", placeholder: eg, "aria-label": `${f.label} in cm`, style: "width:5em" });
    let warned = null;
    const save = () => {
      const cm = Number(String(input.value).replace(",", "."));
      if (!(cm >= lo && cm <= hi)) { sub.textContent = `Type your ${f.key} in cm, like ${eg}.`; return; }
      if (last != null && Math.abs(cm - last) > big && warned !== cm) {
        warned = cm; sub.textContent = `That's a big change from ${last} cm. Check the tape and save again?`; return;
      }
      PC.act(`coach.${f.key}`, { cm: String(cm) });
    };
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") save(); });
    return [input, save];
  };
  const waistRem = (r) => {
    const sub = el("small", {}, r.sub);
    const fields = r.fields && r.fields.length ? r.fields : [{ key: "waist", label: "Waist", last: r.latest, big: r.big }];
    const ins = fields.map((f) => [f, ...bodyField(f, sub)]);
    return el("div", { class: "ch-rem-row", "data-key": "rem:waist" },
      el("span", { class: "ch-rem-ic" }, icon("scale")),
      el("div", { class: "grow" }, el("b", {}, r.subject), sub),
      acts(...ins.map(([f, input, save]) => el("span", { class: "co-in", title: f.cue || "" }, fields.length > 1 ? el("span", { class: "muted" }, `${f.label} `) : null,
        input, el("span", { class: "muted" }, " cm "), btn("Save", save, "primary sm")))));
  };
  // The owner 16 Dec: 7 g or more of creatine is 2 doses ("… in 2 doses (5 g + 4 g)"), so 2 taps; the day counts after the
  // 2nd. After the 1st tap the button is locked for 5 s so a double click can't log both. Kept on this PC only.
  const crBtn = (r) => {
    const m = /in 2 doses \((\d+) g \+ (\d+) g\)/.exec((r.steps || [])[0] || "");
    if (!m) return null;
    const key = `chores.creatine1:${((d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`)(new Date(Date.now() - 2 * 3.6e6))}`;   // local app day, starts 02:00
    const b = btn("", () => {
      if (!localStorage.getItem(key)) { localStorage.setItem(key, String(Date.now())); paint(); }
      else if (Date.now() - Number(localStorage.getItem(key)) >= 5000) PC.act("chores.remind", { task: r.task });
    }, "primary sm");
    const paint = () => {
      const t1 = Number(localStorage.getItem(key)) || 0, left = t1 ? Math.ceil((5000 - (Date.now() - t1)) / 1000) : 0;
      b.textContent = !t1 ? `Dose 1 taken (${m[1]} g)` : left > 0 ? `Wait ${left} s` : `Dose 2 taken (${m[2]} g)`;
      b.disabled = left > 0;
      if (left > 0) setTimeout(paint, 1000);
    };
    paint();
    return b;
  };
  const reminderBox = (list, compact) => {
    if (!list || !list.length) return null;
    // coach spec §20: the creatine reminder ticks in place (one tap "Taken"), no stretch page
    const pill = (r) => el("div", { class: `ch-rem-row ${r.done ? "done" : ""}`, "data-key": `rem:${r.task}` },
      el("span", { class: "ch-rem-ic" }, icon(r.done ? "check" : "clock")),
      el("div", { class: "grow" }, el("b", {}, r.subject), el("small", {}, r.done ? "Taken today" : (r.steps[0] || "").replace(/^Creatine: /, ""))),
      acts(r.done ? el("span", { class: "muted ch-rem-ok" }, "Taken") : crBtn(r) || btn("Taken", () => PC.act("chores.remind", { task: r.task }), "primary sm")));
    return el("div", { class: `ch-rem ${compact ? "compact" : ""}` }, ...list.map((r) => r.kind === "waist" ? waistRem(r) : pill(r)));
  };

  const Q_COLS = [{ label: "Subject" }, { label: "Due by", cls: "ch-due" }, { label: "Status", cls: "ch-st" }, { label: "", cls: "ch-act" }];
  const ticketRow = (r) => ({
    key: `k:${r.num}`, click: () => openTicket(r.num),
    cells: [subj(r.subject, r.sub, el("span", { class: "ch-st-inline" }, tag(r.status, r.hue))), dueCell(r.due), tag(r.status, r.hue),
      acts(btn("Move to later", () => doIt(r.num, "plan")), btn("Done", () => doIt(r.num, "close"), "primary sm"))],
  });

  // To do (Figma "PC · To do"): one list of what to do now, grouped Overdue / Today / Planned / Coming up; on the
  // right what was done recently (the old History page) and the way in to the recurring tasks.
  const mins = (rows) => rows.reduce((n, r) => {
    const m = /about (?:(\d+)h)?\s*(?:(\d+)m)?/.exec(r.sub || "");
    return n + (m ? (+m[1] || 0) * 60 + (+m[2] || 0) : 0);
  }, 0);
  const about = (m) => (m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}` : `${m} min`);
  const tidy = (sub) => (sub || "").replace(/ after done/, "").replace(/\s+·\s+/g, " · ").replace(/about (\d+)m\b/, "$1 min").replace(/about (\d+)h(?: (\d+)m)?/, (_, h, m) => `${h} h${m ? ` ${m} min` : ""}`);
  const lastBit = (sub) => { const x = tidy(sub).split(" · ").pop(); return /min$|\d h/.test(x) ? x : ""; };
  const tick = (label, fn) => el("button", { class: "fx-tick", "aria-label": label, title: label, onclick: stop(fn) });
  const choreRow = (r, sub, late, ...buttons) => el("div", { class: `fx-row click ${late ? "late" : ""}`, "data-key": r.num ? `k:${r.num}` : `c:${r.task}:${r.due.text}`,
    onclick: () => (r.num ? openTicket(r.num) : editTask(r.task)) },
    r.num ? tick(`Done: ${r.subject}`, () => doIt(r.num, "close")) : el("span", { class: "fx-tick off" }),
    el("div", { class: "grow" }, el("b", {}, r.subject), el("small", {}, sub)), ...buttons);
  const openRow = (r, late) => choreRow(r, late ? `${r.due.text} · ${r.due.sub ? r.due.sub.replace(/^(\d+)d over$/, "overdue by $1 days").replace(/^overdue by 1 days$/, "overdue by 1 day") : "overdue"}` : tidy(r.sub), late,
    btn("Move to later", () => doIt(r.num, "plan")), btn("Done", () => doIt(r.num, "close"), "primary sm"));

  PC.page({
    id: "todo", title: "To do", group: "Chores", order: 2, icon: "list",
    load: async () => {
      const [d, done, rec, sug] = await Promise.all([PC.view("chores.todo"), PC.view("chores.history").catch(() => null),
        PC.view("planning.recurring").catch(() => null), PC.view("planning.rec_count").catch(() => null)]);
      return { ...d, done, rec, sug };
    },
    draw(d) {
      badge(d);
      const m = mins(d.today);
      const over = d.today.length ? `${d.today.length} chore${d.today.length === 1 ? "" : "s"}${m ? ` · about ${about(m)}` : ""}` : null;
      const h = FX.head("To do", null, over, PC.manageRecurring ? PC.manageRecurring() : null, onceButton());

      // Today is the main card (big title, mint edge); Planned and Coming up sit in a quieter "Later" card under it
      // (the owner, 2026-12-11: "more distinction between today tasks and what's coming up or planned").
      const dayName = new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
      const list = FX.tile("td-list td-now", null, null, el("div", { class: "td-now-head" }, el("h2", {}, "Today"), el("small", {}, dayName)));
      const later = FX.tile("td-list td-later", null, null, el("div", { class: "td-later-head" }, el("h3", {}, "Later")));
      const group = (name, rows, tone, into = list) => { if (rows.length) into.append(...(name ? [FX.label(name, null, tone)] : []), ...rows); };
      const rem = reminderBox(d.reminders);
      if (rem) list.append(FX.label("Reminder"), rem);
      const late = d.today.filter((r) => r.due.late), now = d.today.filter((r) => !r.due.late);
      group("Overdue", late.map((r) => openRow(r, true)), "late");
      const todayRows = now.map((r) => openRow(r));
      if (d.shop) todayRows.push(el("div", { class: "fx-row click", "data-key": "shop", onclick: () => PC.go("shop") },
        el("span", { class: "fx-tick off" }), el("div", { class: "grow" }, el("b", {}, "Go shopping"), el("small", {}, d.shop.sub)),
        btn("Open shopping list", () => PC.go("shop"))));
      group(late.length || rem ? "Chores" : "", todayRows);
      if (!d.today.length && !d.shop) list.append(empty("check", "All clear. Nothing to do today. Enjoy it."));
      group("Planned", d.planned.map((r) => choreRow(r, `${r.due.text} · moved to a later day`, false,
        btn("Move to later", () => doIt(r.num, "plan")), btn("Done", () => doIt(r.num, "close")))), "", later);
      group("Coming up", d.coming.filter((r) => r.next).map((r) => choreRow(r, [r.due.text, lastBit(r.sub)].filter(Boolean).join(" · "), false,
        btn("Done early", () => PC.act("chores.early", { task: r.task })))), "", later);
      const main = el("div", { class: "td-main" }, list, later.querySelector(".fx-row") ? later : null);

      // Done recently: the last few finished chores (History used to be its own rail item; 2026-12 declutter)
      const done = (d.done && d.done.rows) || [];
      const doneTile = FX.tile("td-done", "Done recently",
        done.length > DONE_SHOWN ? el("button", { class: "fx-link", onclick: () => PC.open("history") }, `See all ${done.length}`) : null,
        done.length ? done.slice(0, DONE_SHOWN).map((r) => el("div", { class: "fx-row click done", "data-key": `h:${r.num}`, onclick: () => openTicket(r.num) },
          el("span", { class: "fx-tick on" }, icon("check")),
          el("div", { class: "grow" }, el("b", {}, r.subject), el("small", {}, r.closed)),
          r.reopen ? btn("Undo", () => doIt(r.num, "reopen")) : null))
          : el("p", { class: "fx-note" }, "Chores you finish show up here."));
      const n = d.rec ? d.rec.count : 0, sug = d.sug ? d.sug.n : 0;
      const recTile = FX.tile("td-rec", "Recurring", null,
        el("p", { class: "fx-text" }, `${n} task${n === 1 ? " repeats" : "s repeat"} on ${n === 1 ? "its" : "their"} own.${sug ? ` ${sug} new suggestion${sug === 1 ? "" : "s"}.` : ""}`),
        PC.manageRecurring ? PC.manageRecurring() : null);
      return [h, FX.page("td", main, el("div", { class: "td-side" }, doneTile, recTile))];
    },
  });

  // ---------------------------------------------------------------- History
  const DONE_SHOWN = 5;
  const historyRow = (r) => ({
    key: `h:${r.num}`, click: () => openTicket(r.num),
    cells: [subj(r.subject, r.sub, el("span", { class: "ch-st-inline" }, tag(r.status, r.hue))),
      el("span", { class: "num" }, r.closed), tag(r.status, r.hue),
      r.reopen ? acts(btn("Reopen", () => doIt(r.num, "reopen"))) : ""],
  });
  const C_COLS = [{ label: "Subject" }, { label: "Finished", cls: "ch-due ch-fin" }, { label: "Result", cls: "ch-st" }, { label: "", cls: "ch-act" }];
  PC.page({
    id: "history", title: "History", group: "Chores", order: 10, icon: "check", hidden: true,
    load: () => PC.view("chores.history"),
    draw(d) {
      badge(d);
      const out = [head("History", d.sub, null, el("button", { class: "ghost sm", onclick: () => PC.open("todo") }, "Back to To do"))];
      const box = el("section", { class: "card wide" });
      if (!d.rows.length) box.append(empty("check", "Nothing finished yet. Mark a chore as done and it shows up here."));
      else box.append(table(C_COLS, d.rows.map(historyRow)));
      out.push(box);
      return out;
    },
  });

  // ---------------------------------------------------------------- a chore (ticket)
  PC.page({
    id: "ticket", title: "Chore", group: "Chores", order: 99, hidden: true,
    load: (p) => PC.view("chores.ticket", { num: p.num }),
    draw(d, p) {
      badge(d);
      const from = p.from && p.from !== "ticket" ? p.from : "todo";
      const back = el("button", { class: "ghost sm", onclick: () => PC.go(from) }, "‹ Back");
      const withBack = (h) => { h.prepend(back); return h; };
      if (d.missing) return [withBack(head("Chore", "This chore isn't there any more.")),
        el("section", { class: "card" }, empty("alert", "It may have been removed, or the change was undone."))];
      const out = [withBack(head(d.subject, d.meta, `Chore #${d.num}`, tag(d.status, d.hue)))];

      out.push(section("Activity"));
      const act = el("section", { class: "card ch-activity" });
      if (d.note) act.append(el("div", { class: "well ch-desc" }, el("div", { class: "grow" },
        el("div", { class: "sub" }, "Description"), el("p", {}, d.note))));
      if (d.steps.length) {
        act.append(el("h3", {}, `Steps  ${d.steps_done}/${d.steps.length}`));
        d.steps.forEach((s, i) => act.append(el(d.open ? "button" : "div", {
          class: `ch-step ${s.done ? "on" : ""}`, "data-key": `step:${i}`,
          onclick: d.open ? () => PC.act("chores.step", { num: d.num, i }, { quiet: true }) : null },
        el("span", { class: "ch-dot" }, s.done ? icon("check") : null), el("span", {}, s.text))));
      }
      const log = el("div", { class: "ch-log" });
      for (const e of d.events) log.append(el("div", { class: `ch-ev ${e.note ? "note" : ""}` },
        el("span", { class: "ch-evdot" }), el("span", { class: "grow" }, e.text), el("small", {}, e.at)));
      act.append(log);
      const input = el("input", { type: "text", placeholder: "Write a note…", "aria-label": "Note",
        onkeydown: (e) => { if (e.key === "Enter") add(); } });
      const add = async () => {
        const text = input.value.trim();
        if (!text) return;
        await doIt(d.num, "note", { text });
      };
      act.append(el("div", { class: "ch-compose" }, el("label", { class: "field grow" }, input),
        el("button", { class: "ghost", onclick: add }, "Add note")));
      out.push(act);

      out.push(section("Properties"));
      out.push(el("section", { class: "card ch-props" }, ...d.props.map((r) =>
        el("div", { class: "ch-prop" }, el("span", {}, r.key), el("b", { class: r.late ? "late" : "" }, r.value)))));

      out.push(section("Actions"));
      const box = el("section", { class: "card ch-actions" });
      const closeAnd = async (what) => {
        const r = await doIt(d.num, what);
        if (r && r.ok) PC.go(from);                   // closing a chore returns you to the list
      };
      if (d.open) {
        box.append(el("button", { class: "primary", onclick: () => closeAnd("close") }, icon("check"), "Mark as done"));
        for (const a of d.actions) box.append(el("button", { class: "ghost",
          onclick: () => (a.what === "skip" ? closeAnd("skip") : doIt(d.num, a.what)) }, a.label));
      } else if (d.task) box.append(el("button", { class: "primary", onclick: () => doIt(d.num, "reopen") }, "Reopen"));
      if (d.task) box.append(el("button", { class: "ghost muted", onclick: () => editTask(d.task) }, "Edit task"));
      else box.append(el("p", { class: "muted" }, "The task behind this chore was deleted."));
      out.push(box);
      return out;
    },
  });

  // ---------------------------------------------------------------- Dashboard
  // "What needs my attention now?" One page for the day (it took over the phone's Today tab on the PC): a hero row
  // (tonight's cooking and decision tiles: value, target, status word), what needs attention (from the Insights
  // logic, each with its button), today's timeline, what to do now and cooking.
  const person = () => {
    const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("class", "i"); s.setAttribute("aria-hidden", "true");
    s.innerHTML = '<circle cx="12" cy="8" r="4"/><path d="M5 20c.8-3.4 3.6-5 7-5s6.2 1.6 7 5"/>';
    return s;
  };
  const people = (n) => el("span", { class: `ck-people n${n || 0}` }, ...(n ? Array.from({ length: n }, person) : [el("b", {}, "?")]));
  const cookWord = (n) => (n === 2 ? "Cook for two" : n === 1 ? "Cook for one" : "Not known yet");

  function cookStrip(days) {
    return el("section", { class: "card ck-strip" }, ...days.map((x) =>
      el("div", { class: `ck-day ${x.today ? "today" : ""} ${x.n === 1 ? "solo" : x.n === 2 ? "two" : "unknown"}`, "data-key": `ck:${x.iso}`,
        title: x.sub || "The partner's schedule doesn't reach this day yet" },
        el("b", {}, x.day), el("small", {}, x.date), people(x.n), el("span", {}, x.n ? String(x.n) : "–"))));
  }

  const panel = (area, title, extra, ...cards) => el("div", { class: `fp dash-p dash-${area}` }, section(title, extra), ...cards);

  PC.page({
    id: "dashboard", title: "Dashboard", group: "Chores", order: 1, icon: "dash", start: true,
    load: async () => {
      const [d, sug, review] = await Promise.all([PC.view("chores.dashboard"), PC.view("planning.rec_count").catch(() => ({ n: 0 })),
        PC.view("review.week").catch(() => null)]);      // the weekly review card (web/pc/review.js)
      d.review = review;
      // new suggestions show here, now that Suggestions isn't in the side rail (2026-12 declutter)
      if (sug.n) d.attention = [...d.attention, { tone: "ok", icon: "clock", text: `${sug.n} new suggestion${sug.n === 1 ? "" : "s"} for recurring tasks`,
        sub: "Chores you might want to repeat", action: { label: "Have a look", page: "recurring" } }];
      return d;
    },
    // Figma "PC · All done for today": decision tiles, today's timeline, what needs attention, what to do now,
    // then cooking for 1 or 2 as a slim week row.
    draw(d) {
      badge(d);
      // the week's review: on top on Sunday (and Monday morning), a quiet button in the header on other days
      const wr = typeof PCReview !== "undefined" && d.review ? PCReview : null;
      const review = wr && d.review.prominent ? wr.card(d.review) : null;
      const h = FX.head(d.title, d.sub, d.over, wr && !review ? wr.button() : null, onceButton("primary"));

      // tiles: tonight first, then one number each with one line under it (the status word only when it isn't fine)
      const tonight = (d.cook || [])[0] || { n: null, sub: "" };
      const line = (t) => [t.status && t.status.tone !== "ok" ? el("span", { class: t.status.tone === "late" ? "late" : "warnc" }, t.status.word + " · ") : null,
        [t.unit && t.unit !== "kg" ? t.unit : "", t.hint].filter(Boolean).join(" · ").replace(/\s+·\s+/g, " · ")];
      const tiles = [
        FX.stat("Dinner tonight", cookWord(tonight.n), null, tonight.sub || "Partner's schedule isn't out yet", "dinner"),
        ...d.tiles.map((t) => FX.stat(t.label, t.value, t.unit === "kg" ? "kg" : null, line(t)))];

      // what needs attention now, worst first, each with the button that deals with it
      const goTo = (a) => (a.page === "ticket" ? PC.open("ticket", { ...a.params, from: "dashboard" })
        : PC.pages[a.page] ? PC.open(a.page, a.params) : PC.go(a.page));
      const attn = FX.tile("dx-attn", "Needs attention", null,
        d.attention.length ? d.attention.map((a) => {
          const r = FX.row(a.text, a.sub, a.action ? btn(a.action.label, () => goTo(a.action)) : null);
          // the whole row does what its button does (13 Dec: rows that looked tappable did nothing)
          if (a.action) { r.classList.add("click"); r.setAttribute("role", "button"); r.tabIndex = 0;
            r.addEventListener("click", (e) => { if (!e.target.closest("button")) goTo(a.action); });
            r.addEventListener("keydown", (e) => { if (e.target === r && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); goTo(a.action); } }); }
          return r;
        })
          : el("div", { class: "fx-clear" }, icon("check"), "Nothing needs attention."));

      const todayCard = typeof timeline === "function" ? timeline(today()) : null;
      const day = FX.tile("dx-today", "Today", null, todayCard);

      const rem = reminderBox(d.reminders, true);
      const now = FX.tile("dx-todo", "To do now", btn("Open To do", () => PC.open("todo")),
        rem,
        d.now.map((r) => el("div", { class: `fx-row click ${d.now_late && /overdue/.test(r.sub) ? "late" : ""}`, "data-key": `n:${r.num}`, onclick: () => openTicket(r.num) },
          el("div", { class: "grow" }, el("b", {}, r.subject), el("small", {}, r.sub)),
          btn("Move to later", () => doIt(r.num, "plan")), btn("Done", () => doIt(r.num, "close"), "primary sm"))),
        d.now_more ? el("button", { class: "fx-link", onclick: () => PC.open("todo") }, `+${d.now_more} more in To do`) : null,
        !d.now.length ? el("div", { class: "fx-clear" }, icon("check"), "All clear: nothing is waiting.") : null);

      // (The Shopping and Week ahead panels were dropped in the 2026-12 declutter: the Shopping and Calendar pages have them.)
      const solo = (d.cook || []).filter((x) => x.n === 1).length;
      const cook = FX.tile("dx-cook", "Cooking this week",
        solo ? el("span", { class: "fx-aside" }, `Partner works ${solo} evening${solo === 1 ? "" : "s"}`) : null,
        el("div", { class: "ck-row" }, ...(d.cook || []).map((x) => el("div", { class: `ck-cell ${x.today ? "today" : ""} ${x.n === 1 ? "solo" : x.n === 2 ? "two" : "unknown"}`, "data-key": `ck:${x.iso}`,
          title: x.sub || "The partner's schedule doesn't reach this day yet" },
          el("small", {}, x.today ? "Today" : L.NAMES[L.weekday(x.iso)]), people(x.n),
          el("em", {}, x.n === 1 ? "1 person" : x.n === 2 ? "2 people" : "Not known"),
          el("span", {}, (S.days[x.iso] || {}).dinner || "")))));
      return [h, FX.page(review ? "dash2 wr-on" : "dash2", review, ...tiles, day, attn, now, cook)];
    },
  });

  // The To do badge follows every change, on any page (web/pc.js refreshes all badges after each draw).
  PC.badges(() => PC.view("chores.count").then(badge));
})();
