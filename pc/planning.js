// Planning pages of the PC app: Calendar, Recurring tasks (with the task forms) and Suggestions.
// Only draws: the data and every change come from pc_pages/planning.py.
// Other pages edit a task with PC.open("recurring", {edit: taskId}).
"use strict";

(() => {
  const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const UNITS = ["days", "weeks", "months", "years"];

  // ---------------------------------------------------------------- shared bits
  async function badge() {
    try {
      const { n } = await PC.view("planning.rec_count");
      PC.badge("suggestions", n);
    } catch (e) { console.error(e); }
  }
  PC.badges(badge);      // refreshed by web/pc.js after every draw

  // run an action from a form: keep the form open with the reason if it is refused
  async function save(name, args, close, err) {
    const out = await PC.act(name, args);
    if (out && out.ok) { close(); badge(); }
    else if (out && err) err.textContent = out.say || "";
    return out;
  }
  const field = (label, input, hint) => el("label", { class: "field" }, el("span", {}, label), input, hint ? el("small", { class: "pl-hint" }, hint) : null);
  const input = (value, hint, attrs = {}) => el("input", { type: "text", value: value ?? "", placeholder: hint || "", ...attrs });
  function seg(options, value, onPick) {
    const box = el("div", { class: "pl-seg", role: "group" });
    const paint = (v) => box.querySelectorAll("button").forEach((b) => {
      b.classList.toggle("on", b.dataset.v === v);
      b.setAttribute("aria-pressed", String(b.dataset.v === v));
    });
    for (const [v, text] of options) box.append(el("button", { type: "button", class: "tog", "data-v": v, onclick: () => { paint(v); onPick(v); } }, text));
    paint(value);
    return box;
  }
  function toggle(text, on, onFlip) {
    const b = el("button", { type: "button", class: "tog" + (on ? " on" : ""), "aria-pressed": String(on) }, text);
    b.addEventListener("click", () => { on = !on; b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); onFlip(on); });
    return b;
  }
  const buttons = (cancel, okText, onOk) => el("div", { class: "row end" },
    el("button", { type: "button", class: "ghost", onclick: () => cancel() }, "Cancel"),
    el("button", { type: "button", class: "primary", onclick: onOk }, okText));
  const enterSaves = (box, fn) => box.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && e.target.tagName === "INPUT") { e.preventDefault(); fn(); }
  });

  // ---------------------------------------------------------------- task forms (task_form / once_form)
  async function editTask(id) {
    await guard(async () => {
      const t = await PC.view("planning.task", { id });
      if (!t.found) { toast("That task is gone (deleted elsewhere?)."); return; }
      if (t.once) onceForm(t); else taskForm(t);
    });
  }

  function taskForm(t) {
    const edit = !!(t && t.found);
    const r0 = edit ? t.rule : { type: "after", n: 1, unit: "weeks" };
    const name = input(edit ? t.name : "", "e.g.  Vacuum the flat");
    const note = input(edit ? t.note : "", "Optional: what it involves, tips, where things are");
    const steps = input(edit ? t.steps : "", "Separate with ;    e.g.  Empty the shelves; Wipe; Refill");
    const sup = input(edit ? t.supplies : "", "Separate with ,    they go on the shopping list a week before");
    const unitSel = (v) => el("select", { class: "pl-unit" }, ...UNITS.map((u) => el("option", { value: u, selected: u === v ? "" : null }, u)));
    const num = (v) => input(String(v), "", { inputmode: "numeric", class: "pl-num" });

    const everyN = num(r0.type === "every" ? r0.n : 1), everyU = unitSel(r0.type === "every" ? r0.unit : "weeks");
    const afterN = num(r0.type === "after" ? r0.n : 1), afterU = unitSel(r0.type === "after" ? r0.unit : "weeks");
    const mday = num(r0.type === "monthday" ? r0.day : 1);
    const daysOn = new Set(r0.type === "weekdays" ? r0.days : []);
    const dayBtns = el("div", { class: "pl-seg" }, ...DAYS.map((d, i) => toggle(d, daysOn.has(i), (on) => (on ? daysOn.add(i) : daysOn.delete(i)))));
    const panes = {
      once: el("p", {}, "Shows up once on the date below, then it is finished."),
      every: el("div", { class: "pl-inline" }, "Every", everyN, everyU, el("span", {}, "on fixed dates, counted from the first due date")),
      after: el("div", { class: "pl-inline" }, afterN, afterU, el("span", {}, "after it is done (never piles up)")),
      weekdays: dayBtns,
      monthday: el("div", { class: "pl-inline" }, "On day", mday, el("span", {}, "of every month")),
    };
    const modes = [["once", "One-time"], ["every", "Fixed schedule"], ["after", "After it's done"], ["weekdays", "Weekdays"], ["monthday", "Monthly"]];
    if (r0.type === "lastwd") { modes.push(["lastwd", "Yearly rule"]); panes.lastwd = el("p", {}, t.lastwd_text); }
    const panel = el("div", { class: "pl-panel" });
    const flags = { one: !!(edit && t.pick_one), prio: !!(edit && t.priority) };
    const oneBtn = toggle("Only one of these days a week (the lightest)", flags.one, (on) => { flags.one = on; });
    const prioBtn = toggle("Priority: top of To do", flags.prio, (on) => { flags.prio = on; });
    const opts = el("div", { class: "pl-seg pl-opts" }, oneBtn, prioBtn);
    let mode = r0.type;
    const pick = (m) => { mode = m; panel.replaceChildren(panes[m]); oneBtn.hidden = m !== "weekdays"; };
    const modeSeg = seg(modes, mode, pick);
    pick(mode);

    const due = input(edit ? t.next_due : t.default_due, "YYYY-MM-DD");
    const time = input(edit ? t.time : "", `HH:MM  (blank = ${t.default_time})`);
    const mins = input(edit ? String(t.minutes || "") : "", "e.g.  30", { inputmode: "numeric" });
    const err = el("p", { class: "pl-err", role: "alert" });
    const go = () => save("planning.save_task", {
      id: edit ? t.id : "", name: name.value, note: note.value, steps: steps.value, supplies: sup.value, mode,
      every_n: everyN.value, every_unit: everyU.value, after_n: afterN.value, after_unit: afterU.value,
      days: [...daysOn].join(","), one: flags.one, mday: mday.value, prio: flags.prio,
      due: due.value, time: time.value, minutes: mins.value,
    }, close, err);
    const body = el("div", { class: "pl-form" },
      field("Task", name), field("Description", note), field("Steps (optional)", steps), field("Supplies to buy (optional)", sup),
      el("div", { class: "field" }, el("span", {}, "When to trigger"), modeSeg, panel, opts),
      el("div", { class: "pl-three" }, field(edit ? "Next due" : "First due", due), field("Reminder time", time), field("Estimate (minutes)", mins)),
      el("p", { class: "pl-hint" }, "Dates are YYYY-MM-DD. For Weekdays and Monthly you can leave the date blank: the first matching day is used."),
      err);
    enterSaves(body, go);
    let close;
    close = sheet(edit ? "Edit recurring task" : "New recurring task", "Each time it comes due it shows up under To do.",
      body, buttons(() => close(), edit ? "Save" : "Create task", go));
    if (!edit) setTimeout(() => name.focus(), 150);
  }

  function onceForm(t) {
    const edit = !!(t && t.found);
    const name = input(edit ? t.name : "", "e.g.  Fix the squeaky door");
    const note = input(edit ? t.note : "", "Optional");
    let how = edit ? t.how : "week";
    const date = input(edit && how === "date" ? t.next_due : "", "YYYY-MM-DD");
    const dateRow = el("div", { class: "pl-inline pl-date" }, date, el("span", {}, "It shows up under To do on this date."));
    const howSeg = seg([["asap", "ASAP"], ["week", "Within a week"], ["month", "Within a month"], ["date", "On a date"]], how,
      (v) => { how = v; dateRow.hidden = v !== "date"; });
    dateRow.hidden = how !== "date";
    const mins = input(edit ? String(t.minutes || "") : "", "e.g.  30", { inputmode: "numeric" });
    const err = el("p", { class: "pl-err", role: "alert" });
    const go = () => save("planning.save_once", { id: edit ? t.id : "", name: name.value, note: note.value, how, date: date.value, minutes: mins.value }, close, err);
    const body = el("div", { class: "pl-form" },
      field("Task", name), field("Description", note),
      el("div", { class: "field" }, el("span", {}, "How soon"), howSeg, dateRow, edit && t.now_text ? el("small", { class: "pl-hint" }, t.now_text) : null),
      field("Estimate (minutes)", mins), err);
    enterSaves(body, go);
    let close;
    close = sheet(edit ? "Edit one-time task" : "New one-time task",
      edit ? "Change how soon and the deadline moves with it." : "Done once, then it is gone. It goes on the to-do list right away.",
      body, buttons(() => close(), edit ? "Save" : "Create task", go));
    setTimeout(() => name.focus(), 150);
  }

  function deleteTask(row) {
    confirmSheet("Delete recurring task", `“${row.name}” will stop coming back and leaves the to-do list. You can undo right after.`,
      "Delete", () => PC.act("planning.delete", { id: row.id }).then(badge));
  }

  async function newForm(kind) {
    await guard(async () => {
      const t = await PC.view("planning.task", {});
      if (kind === "once") onceForm(t); else taskForm(t);
    });
  }

  // ---------------------------------------------------------------- Calendar
  async function daySheet(iso) {
    await guard(async () => {
      const d = await PC.view("planning.day", { date: iso });
      const kids = [];
      if (d.weather) kids.push(el("p", { class: "pl-wx" }, (WX[d.weather_icon] || "") + " " + d.weather));
      for (const s of d.sections) {
        kids.push(el("div", { class: `pl-daysec ${s.kind}` }, el("h3", {}, s.title),
          ...s.lines.map((line) => el("p", {}, line))));
      }
      let close;
      close = sheet(d.title, d.when, ...kids, el("div", { class: "row end" }, el("button", { class: "ghost", onclick: () => close() }, "Close")));
    });
  }

  function drawMonth(m) {
    const nav = el("div", { class: "pl-monthnav" },
      el("button", { class: "icon", "aria-label": "Previous month", onclick: () => PC.open("calendar", { month: m.prev }) }, "‹"),
      el("button", { class: "ghost sm", disabled: m.this_month ? "" : null, onclick: () => PC.open("calendar", {}) }, "Today"),
      el("button", { class: "icon", "aria-label": "Next month", onclick: () => PC.open("calendar", { month: m.next }) }, "›"));
    const grid = el("div", { class: "pl-month", role: "grid", "aria-label": m.title },
      ...DAYS.map((d) => el("b", { class: "pl-dow" }, d.toUpperCase())));
    for (const week of m.weeks.filter((w) => w.some(Boolean))) {
      for (const c of week) {
        if (!c) { grid.append(el("div", { class: "pl-cell out" })); continue; }
        const cls = ["pl-cell", c.today && "today", c.past && "past", c.busy && "busy"].filter(Boolean).join(" ");
        grid.append(el("button", { class: cls, "aria-label": `${c.day} ${m.title}`, onclick: () => daySheet(c.date) },
          el("span", { class: "pl-num-day" }, String(c.day)),
          el("span", { class: "pl-lines" }, ...c.lines.map((l) => el("span", { class: `pl-line ${l.kind}` }, l.text)),
            c.more ? el("span", { class: "pl-line more" }, c.more) : null),
          el("span", { class: "pl-dots", "aria-hidden": "true" }, ...c.lines.map((l) => el("i", { class: l.kind })))));
      }
    }
    const h = header(m.title, "Click a day to see everything on it", "Calendar");
    h.insertBefore(manageButton(), h.querySelector("button.icon"));
    return [h,
      el("section", { class: "card wide pl-cal" }, nav, grid)];
  }

  PC.page({
    id: "calendar", title: "Calendar", group: "Planning", order: 10, icon: "calendar",
    load: (p) => PC.view("planning.month", { month: p.month }),
    draw: (m) => drawMonth(m),
  });

  // ---------------------------------------------------------------- Recurring tasks (and Suggestions below them)
  // Not in the side rail since the 2026-12 declutter: "Manage recurring tasks" on To do and Calendar opens it.
  const manageButton = () => el("button", { class: "ghost sm", onclick: () => PC.open("recurring", { from: S.tab }) }, "Manage recurring tasks");
  PC.manageRecurring = manageButton;      // used by web/pc/chores.js (To do)

  PC.page({
    id: "recurring", title: "Recurring tasks", group: "Planning", order: 20, icon: "clock", hidden: true,
    load: async () => {
      const [d, sug] = await Promise.all([PC.view("planning.recurring"), PC.view("planning.suggestions").catch(() => null)]);
      return { ...d, sug };
    },
    draw: (d, params) => {
      if (params.edit) {                       // opened from another page to edit a task
        const id = params.edit;
        delete params.edit;
        setTimeout(() => editTask(id), 0);
      }
      if (params.new) {                        // "+ One-time task" on another page
        const kind = params.new;
        delete params.new;
        setTimeout(() => newForm(kind), 0);
      }
      const back = PC.pages[params.from] ? params.from : "todo";
      const head = () => {
        const h = header("Recurring tasks", d.sub);
        h.insertBefore(el("button", { class: "ghost sm", onclick: () => PC.open(back) }, "Back to " + PC.pages[back].title), h.querySelector("button.icon"));
        return h;
      };
      const sug = d.sug ? suggestionNodes(d.sug, true) : [];
      const tools = el("div", { class: "wide pl-tools" },
        el("button", { class: "primary sm", onclick: () => newForm("recurring") }, "+ New recurring task"),
        el("button", { class: "sm", onclick: () => newForm("once") }, "+ New one-time task"));
      if (!d.rows.length) {
        return [head(), tools,
          el("section", { class: "card wide" }, empty("clock", "Nothing here yet. Press New recurring task to create your first one.")), ...sug];
      }
      const table = el("table", { class: "pc-table" },
        el("thead", {}, el("tr", {}, el("th", {}, "Recurring task"), el("th", { class: "pl-narrow-hide" }, "Repeat"),
          el("th", {}, "Next due"), el("th", { class: "pl-narrow-hide" }, "Last done"), el("th", {}, ""))),
        el("tbody", {}, ...d.rows.map((r) => el("tr", { class: "click", onclick: () => editTask(r.id) },
          el("td", {}, el("b", { class: "pl-name" }, r.name), r.sub ? el("small", {}, r.sub) : null),
          el("td", { class: "pl-narrow-hide" }, r.repeat),
          el("td", { class: "num" + (r.next.late ? " late" : "") }, r.next.text, r.next.sub ? el("small", { class: r.next.late ? "late" : "" }, r.next.sub) : null),
          el("td", { class: "num pl-narrow-hide" }, r.last),
          el("td", { class: "pl-acts" },
            el("button", { class: "icon-sm", "aria-label": `Edit ${r.name}`, title: "Edit", onclick: (e) => { e.stopPropagation(); editTask(r.id); } }, "✎"),
            el("button", { class: "icon-sm pl-del", "aria-label": `Delete ${r.name}`, title: "Delete", onclick: (e) => { e.stopPropagation(); deleteTask(r); } }, icon("x")))))));
      return [head(), tools, el("section", { class: "card wide pl-table" }, table), ...sug];
    },
  });

  // ---------------------------------------------------------------- Suggestions
  // Shown under the recurring tasks; still its own (hidden) page for links that open it directly.
  function suggestionNodes(d, below) {
      PC.badge("suggestions", d.badge);
      const out = below ? [section("Suggestions")] : [header("Suggestions", d.sub)];
      for (const g of d.groups) {
        out.push(section(g.title, el("span", { class: "pl-sec-extra" },
          g.right ? el("span", { class: "faint" }, g.right) : null,
          g.count != null ? el("span", { class: "count" + (g.count ? "" : " muted") }, String(g.count)) : null)));
        out.push(el("section", { class: "card wide pl-table" }, el("table", { class: "pc-table" },
          g.title === "This month" ? el("thead", {}, el("tr", {}, el("th", {}, "Suggestion"), el("th", { class: "pl-narrow-hide pl-when" }, "When"), el("th", {}, ""))) : null,
          el("tbody", {}, ...g.items.map((i) => el("tr", { class: i.state === "hidden" ? "pl-hidden" : "" },
            el("td", {}, el("b", { class: "pl-name" }, i.name), el("small", {}, i.sub)),
            el("td", { class: "pl-narrow-hide pl-when" }, i.when),
            el("td", { class: "pl-acts" }, ...(i.state === "added" ? [el("span", { class: "tag ok" }, "Added")]
              : i.state === "hidden" ? [el("button", { class: "sm ghost", onclick: () => PC.act("planning.rec_hide", { id: i.id, hide: false }, { quiet: true }).then(badge) }, "Show again")]
                : [el("button", { class: "sm ghost", onclick: () => PC.act("planning.rec_hide", { id: i.id, hide: true }, { quiet: true }).then(badge) }, "Not for me"),
                  el("button", { class: "sm primary", onclick: () => PC.act("planning.rec_add", { id: i.id }).then(badge) }, "+ Add")]))))))));
      }
      if (!d.groups.length) out.push(el("section", { class: "card wide" }, empty("check", "Every suggestion is in your recurring tasks.")));
      return out;
  }
  PC.page({
    id: "suggestions", title: "Suggestions", group: "Planning", order: 30, icon: "sun", hidden: true,
    load: () => PC.view("planning.suggestions"),
    draw: (d) => suggestionNodes(d, false),
  });
})();
