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
  const reminderBox = (list, compact) => {
    if (!list || !list.length) return null;
    const open = () => (PC.pages["stretch-today"] ? PC.open("stretch-today", { from: S.tab }) : PC.go("gym-stretch"));
    return el("div", { class: `ch-rem ${compact ? "compact" : ""}` }, ...list.map((r) => el("div", { class: `ch-rem-row ${r.done ? "done" : ""}`, "data-key": `rem:${r.task}`, onclick: open, style: "cursor:pointer" },
      el("span", { class: "ch-rem-ic" }, icon(r.done ? "check" : "stretch")),
      el("div", { class: "grow" },
        el("b", {}, r.subject), el("small", {}, r.sub),
        !compact && !r.done && r.steps.length ? el("div", { class: "ch-rem-moves" }, ...r.steps.map((x) => el("span", { class: "chip", title: x }, x.split(":")[0]))) : null),
      acts(btn(r.done ? "Open" : "Start", open),
        r.done ? el("span", { class: "muted ch-rem-ok" }, "Done") : btn("Done", () => PC.act("chores.remind", { task: r.task }), "primary sm")))));
  };

  const Q_COLS = [{ label: "Subject" }, { label: "Due by", cls: "ch-due" }, { label: "Status", cls: "ch-st" }, { label: "", cls: "ch-act" }];
  const ticketRow = (r) => ({
    key: `k:${r.num}`, click: () => openTicket(r.num),
    cells: [subj(r.subject, r.sub, el("span", { class: "ch-st-inline" }, tag(r.status, r.hue))), dueCell(r.due), tag(r.status, r.hue),
      acts(btn("Shift", () => doIt(r.num, "plan")), btn("Done", () => doIt(r.num, "close"), "primary sm"))],
  });

  PC.page({
    id: "todo", title: "To do", group: "Chores", order: 2, icon: "list",
    load: async () => {
      const [d, done] = await Promise.all([PC.view("chores.todo"), PC.view("chores.history").catch(() => null)]);
      return { ...d, done };
    },
    draw(d) {
      badge(d);
      const out = [head("To do", d.sub, null, PC.manageRecurring ? PC.manageRecurring() : null, onceButton())];
      const rem = reminderBox(d.reminders);
      if (rem) out.push(section("Reminder", side("not a chore: never counted or overdue")), el("section", { class: "card wide" }, rem));
      out.push(section(d.day, el("span", { class: "row ch-secx" }, count(d.today.length, d.late), side(d.date))));
      const box = el("section", { class: "card wide" });
      const rows = d.today.map(ticketRow);
      if (d.shop) rows.push({ key: "shop", click: () => PC.go("shop"),
        cells: [subj("Go shopping", d.shop.sub), dueCell({ text: "Next shop" }), tag("Shopping", "cyan"),
          acts(btn("Open list", () => PC.go("shop"), "primary sm"))] });
      if (!rows.length) box.append(empty("check", "All clear. Nothing to do today. Enjoy it."));
      else box.append(table(Q_COLS, rows));
      out.push(box);
      if (d.planned.length) {
        out.push(section("Planned", el("span", { class: "row ch-secx" }, count(d.planned.length), side("moved to a later day"))));
        out.push(el("section", { class: "card wide" }, table(Q_COLS, d.planned.map(ticketRow), { headRow: false })));
      }
      out.push(section("Coming up", el("span", { class: "row ch-secx" }, count(d.coming.length), side(`next ${d.soon_days} days`))));
      const soon = el("section", { class: "card wide" });
      if (!d.coming.length) soon.append(el("p", { class: "muted" }, "Nothing scheduled in this period."));
      else soon.append(table(Q_COLS, d.coming.map((r) => ({
        key: `c:${r.task}:${r.due.text}`, click: () => editTask(r.task),
        cells: [subj(el("span", { class: r.next ? "" : "muted" }, r.subject), r.sub, el("span", { class: "ch-st-inline" }, tag(r.status, r.hue))),
          dueCell(r.due), tag(r.status, r.hue),
          r.next ? acts(btn("Done early", () => PC.act("chores.early", { task: r.task }))) : ""],
      })), { headRow: false }));
      out.push(soon);

      // Done recently: the last few finished chores (History used to be its own rail item; 2026-12 declutter)
      const done = (d.done && d.done.rows) || [];
      if (done.length) {
        out.push(section("Done recently", el("span", { class: "row ch-secx" },
          done.length > DONE_SHOWN ? el("button", { class: "ghost sm ch-link", onclick: () => PC.open("history") }, `See all ${done.length}`) : null)));
        out.push(el("section", { class: "card wide" }, table(C_COLS, done.slice(0, DONE_SHOWN).map(historyRow), { headRow: false })));
      }
      return out;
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
      const [d, sug] = await Promise.all([PC.view("chores.dashboard"), PC.view("planning.rec_count").catch(() => ({ n: 0 }))]);
      // new suggestions show here, now that Suggestions isn't in the side rail (2026-12 declutter)
      if (sug.n) d.attention = [...d.attention, { tone: "ok", icon: "clock", text: `${sug.n} new suggestion${sug.n === 1 ? "" : "s"} for recurring tasks`,
        sub: "Chores you might want to repeat", action: { label: "Have a look", page: "recurring" } }];
      return d;
    },
    draw(d) {
      badge(d);
      const h = head(d.title, d.sub, d.over, onceButton("ghost sm"));
      if (d.tone) h.querySelector("h1").classList.add(d.tone);

      // hero: tonight first, then the decision tiles (value, target or usual, status word)
      const tonight = (d.cook || [])[0] || { n: null, sub: "" };
      const chip = (st) => (window.IN ? IN.statusChip(st) : el("span", { class: "in-st" }, st.word));
      const hero = el("div", { class: "dash-hero" },
        el("div", { class: `dash-tile dash-tonight ${tonight.n === 1 ? "solo" : tonight.n === 2 ? "two" : "unknown"}` },
          people(tonight.n), el("div", {}, el("p", { class: "caps" }, "Dinner tonight"), el("b", {}, cookWord(tonight.n)),
            el("span", {}, tonight.sub || "Partner's schedule isn't out yet"))),
        ...d.tiles.map((t) => (window.IN ? IN.tile({ ...t, why: t.hint }, {}, "dt")
          : el("div", { class: "dash-tile dt" }, el("span", { class: "dt-l" }, t.label),
            el("div", { class: "dt-v" }, el("b", {}, t.value), t.unit ? el("small", {}, t.unit) : null),
            el("div", { class: "dt-row" }, chip(t.status), el("span", { class: "dt-h" }, t.hint))))));

      // what needs attention now, worst first, each with the button that deals with it
      const goTo = (a) => (a.page === "ticket" ? PC.open("ticket", { ...a.params, from: "dashboard" })
        : PC.pages[a.page] ? PC.open(a.page, a.params) : PC.go(a.page));
      const attn = el("section", { class: "card" });
      if (!d.attention.length) attn.append(el("div", { class: "at-row ok" }, el("span", { class: "at-ic" }, icon("check")),
        el("div", { class: "grow" }, el("b", {}, "Nothing needs attention"), el("small", {}, "Chores, gym and weigh-ins are on track."))));
      for (const a of d.attention) attn.append(el("div", { class: `at-row ${a.tone}` },
        el("span", { class: "at-ic" }, icon(a.icon)),
        el("div", { class: "grow" }, el("b", {}, a.text), a.sub ? el("small", {}, a.sub) : null),
        a.action ? el("button", { class: "ghost sm", onclick: () => goTo(a.action) }, a.action.label) : null));

      const t0 = today();
      const todayCard = typeof timeline === "function" ? timeline(t0) : el("section", { class: "card" });

      const now = el("section", { class: "card" });
      const rem = reminderBox(d.reminders, true);
      if (rem) now.append(rem);
      if (!d.now.length) now.append(empty("check", "All clear: nothing is waiting."));
      else now.append(table([{ label: "" }, { label: "", cls: "ch-act" }], [
        ...d.now.map((r) => ({ key: `n:${r.num}`, click: () => openTicket(r.num),
          cells: [subj(r.subject, r.sub), acts(btn("Shift", () => doIt(r.num, "plan")), btn("Done", () => doIt(r.num, "close"), "primary sm"))] })),
        ...(d.now_more ? [{ key: "n:more", click: () => PC.open("todo"), cells: [el("span", { class: "muted" }, `+${d.now_more} more in To do`), ""] }] : []),
      ], { headRow: false }));

      // (The Shopping and Week ahead panels were dropped in the 2026-12 declutter: the Shopping and Calendar pages have them.)
      const grid = el("div", { class: "dash fgrid" },
        el("div", { class: "dash-p dash-hero-p" }, hero),
        panel("today", "Today", null, todayCard),
        el("div", { class: "fp fit dash-p dash-attn" }, section("Needs attention", el("span", { class: "row ch-secx" },
          count(d.attention.length, d.attention.some((a) => a.tone === "late")))), attn),
        panel("todo", "To do now", el("span", { class: "row ch-secx" }, count(d.todo, d.now_late),
          el("button", { class: "ghost sm ch-link", onclick: () => PC.open("todo") }, "Open To do")), now),
        panel("cook", "Cooking this week", side("1 when your partner works the evening"), cookStrip(d.cook || [])));
      return [h, el("section", { class: "card wide full dash-wrap" }, grid)];
    },
  });

  // The To do badge follows every change, on any page (web/pc.js refreshes all badges after each draw).
  PC.badges(() => PC.view("chores.count").then(badge));
})();
