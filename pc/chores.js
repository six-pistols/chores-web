// Chores pages of the PC app: Dashboard, To do, a chore's ticket, History (pc_pages/chores.py).
// Everything shown is worked out in Python; this only draws it.
"use strict";
(() => {
  const HUE = { emerald: "ok", slate: "mut", cyan: "partner", amber: "warn", indigo: "event", sky: "accent", red: "late", orange: "dinner" };
  const tag = (text, hue) => el("span", { class: `tag ch-${HUE[hue] || "mut"}` }, text);
  const stop = (fn) => (e) => { e.stopPropagation(); fn(); };
  const byTitle = (t) => Object.values(PC.pages).find((p) => p.title === t);
  const goTitle = (t, fallback) => { const p = byTitle(t); if (p) PC.open(p.id); else if (fallback) PC.go(fallback); };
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
  const Q_COLS = [{ label: "Subject" }, { label: "Due by", cls: "ch-due" }, { label: "Status", cls: "ch-st" }, { label: "", cls: "ch-act" }];
  const ticketRow = (r) => ({
    key: `k:${r.num}`, click: () => openTicket(r.num),
    cells: [subj(r.subject, r.sub, el("span", { class: "ch-st-inline" }, tag(r.status, r.hue))), dueCell(r.due), tag(r.status, r.hue),
      acts(btn("Shift", () => doIt(r.num, "plan")), btn("Done", () => doIt(r.num, "close"), "primary sm"))],
  });

  PC.page({
    id: "todo", title: "To do", group: "Chores", order: 2, icon: "list",
    load: () => PC.view("chores.todo"),
    draw(d) {
      badge(d);
      const out = [head("To do", d.sub, null, onceButton())];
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
      return out;
    },
  });

  // ---------------------------------------------------------------- History
  const C_COLS = [{ label: "Subject" }, { label: "Finished", cls: "ch-due ch-fin" }, { label: "Result", cls: "ch-st" }, { label: "", cls: "ch-act" }];
  PC.page({
    id: "history", title: "History", group: "Chores", order: 3, icon: "check",
    load: () => PC.view("chores.history"),
    draw(d) {
      badge(d);
      const out = [head("History", d.sub)];
      const box = el("section", { class: "card wide" });
      if (!d.rows.length) box.append(empty("check", "Nothing finished yet. Mark a chore as done and it shows up here."));
      else box.append(table(C_COLS, d.rows.map((r) => ({
        key: `h:${r.num}`, click: () => openTicket(r.num),
        cells: [subj(r.subject, r.sub, el("span", { class: "ch-st-inline" }, tag(r.status, r.hue))),
          el("span", { class: "num" }, r.closed), tag(r.status, r.hue),
          r.reopen ? acts(btn("Reopen", () => doIt(r.num, "reopen"))) : ""],
      }))));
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
  const PILL = { cyan: "partner", indigo: "event", emerald: "gym", orange: "dinner", amber: "weigh", slate: "faded" };
  function weekAhead(days) {
    const box = el("section", { class: "card ch-week" });
    box.append(el("div", { class: "ch-legend" }, ...[["partner", "Partner"], ["event", "Calendar"], ["gym", "Gym"], ["dinner", "Dinner"], ["chore", "Chores"]]
      .map(([c, t]) => el("span", { class: c }, t))));
    for (const x of days) {
      box.append(el("div", { class: `wk ch-wk ${x.today ? "today" : ""}`, "data-key": `wk:${x.day}`, onclick: () => goTitle("Calendar") },
        el("div", { class: "ch-wkday" }, el("b", {}, x.name), el("span", {}, x.date)),
        el("div", { class: "grow" }, x.items.length
          ? el("div", { class: "wk-line ch-pills" }, ...x.items.map((i) => el("span", { class: PILL[i.hue] || "chore" }, i.text)))
          : el("div", { class: "wk-line muted" }, "Free day")),
        x.wx ? el("div", { class: "wk-wx" }, `${WX[x.wx.icon] || ""} ${x.wx.max}°`, el("small", {}, `low ${x.wx.min}°`)) : null));
    }
    return box;
  }

  PC.page({
    id: "dashboard", title: "Dashboard", group: "Chores", order: 1, icon: "dash", start: true,
    load: () => PC.view("chores.dashboard"),
    draw(d) {
      badge(d);
      const h = head(d.title, d.sub, d.over, onceButton("ghost sm"));
      if (d.tone) h.querySelector("h1").classList.add(d.tone);
      const out = [h];
      out.push(el("section", { class: "card wide ch-kpis" }, ...d.stats.map((s) =>
        el("div", { class: "ch-kpi" }, el("b", {}, s.icon && WX[s.icon] ? `${WX[s.icon]} ${s.value}` : s.value), el("span", {}, s.label)))));

      const cal = byTitle("Calendar");
      out.push(section("The week ahead", cal ? el("button", { class: "ghost sm ch-link", onclick: () => PC.open(cal.id) }, "Open calendar") : null));
      out.push(weekAhead(d.week));

      out.push(section("To do now", count(d.todo, d.now_late)));
      const now = el("section", { class: "card" });
      if (!d.now.length) now.append(el("p", { class: "muted" }, "All clear: nothing is waiting."));
      else now.append(table([{ label: "" }, { label: "", cls: "ch-act" }], [
        ...d.now.map((r) => ({ key: `n:${r.num}`, click: () => openTicket(r.num),
          cells: [subj(r.subject, r.sub), acts(btn("Done", () => doIt(r.num, "close"), "primary sm"))] })),
        ...(d.now_more ? [{ key: "n:more", click: () => PC.open("todo"), cells: [el("span", { class: "muted" }, `+${d.now_more} more`), ""] }] : []),
      ], { headRow: false }));
      out.push(now);

      out.push(section("Shopping", count(d.shop_count)));
      const shop = el("section", { class: "card" });
      if (!d.shop.length) shop.append(el("p", { class: "muted" }, "Nothing on the list."));
      else shop.append(table([{ label: "" }], [
        ...d.shop.map((i, n) => ({ key: `s:${n}`, click: () => PC.go("shop"), cells: [subj(i.name, i.note)] })),
        ...(d.shop_more ? [{ key: "s:more", click: () => PC.go("shop"), cells: [el("span", { class: "muted" }, `+${d.shop_more} more`)] }] : []),
      ], { headRow: false }));
      out.push(shop);

      if (d.dinners.length) {
        out.push(section("Dinners", side("Mon to Sun")));
        out.push(el("section", { class: "card" }, table([{ label: "" }], d.dinners.map((x, n) => ({
          key: `d:${n}`, click: () => goTitle("Meal planner"), cells: [subj(x.title, x.sub)] })), { headRow: false })));
      }
      return out;
    },
  });

  // The To do badge follows every change, on any page (web/pc.js refreshes all badges after each draw).
  PC.badges(() => PC.view("chores.count").then(badge));
})();
