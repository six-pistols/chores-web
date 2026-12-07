// Gym → Stretch: "Where am I stiff, and what do I do about it?" A desk reset for office days (Lucas works at a desk). Tap one or more areas and get 3-4 short stretches
// with hold times; or one tap for the muscles of your last session. Plain data here, no Python: nothing is logged.
// The daily 2-minute stretch lives in To do as a recurring task whose moves rotate (chores_stretch.py).
"use strict";

(() => {
  // the moves: web/pc/stretches.json, shared with the daily stretch task's rotation (chores_stretch.py)
  let AREAS = null, AFTER = {}, SESSIONS = [], LIB = {};
  let session = null;                    // the picked session's id, or null: the area routine
  fetch("pc/stretches.json", { cache: "no-store" }).then((r) => r.json())
    .then((d) => { LIB = d; AREAS = d.areas; AFTER = d.after; SESSIONS = d.sessions || []; if (S.tab === "gym-stretch" || S.tab === "stretch-today") render(); })
    .catch((e) => console.error(e));

  const picked = new Set(JSON.parse(localStorage.getItem("stretch.picked") || '["desk","neck","upper"]'));
  const keep = () => localStorage.setItem("stretch.picked", JSON.stringify([...picked]));

  function lastSession() {
    const days = Object.keys(S.gym.sessions || {}).sort();
    const iso = days[days.length - 1];
    return iso ? { iso, groups: S.gym.sessions[iso] || [] } : null;
  }

  function chips(side) {
    return el("div", { class: "st-chips" }, ...Object.entries(AREAS).filter(([, a]) => a.side === side).map(([k, a]) =>
      el("button", { class: `tog ${picked.has(k) ? "on" : ""}`, "aria-pressed": String(picked.has(k)),
        onclick: () => { picked.has(k) ? picked.delete(k) : picked.add(k); keep(); render(); } }, a.label)));
  }

  function routine() {
    const keys = Object.keys(AREAS).filter((k) => picked.has(k));
    if (!keys.length) return [el("section", { class: "card" }, empty("check", "Tap where you feel stiff and the stretches show here."))];
    return keys.map((k) => el("section", { class: "card st-area" },
      el("p", { class: "caps" }, AREAS[k].label),
      ...AREAS[k].list.map(row)));
  }

  const move = (area, name) => (AREAS[area].list.find((m) => m[0] === name) || [name, "", ""]);
  // "Watch": a YouTube search for the move (videos open in the browser; nothing is copied into the app)
  const QUERY = { "Levator stretch": "levator scapulae stretch", "Cross-body hug": "self hug upper back stretch",
    "Chair-back extension": "thoracic extension over chair", "90/90 switches": "90 90 hip switches", "Knee-to-wall": "knee to wall ankle mobility",
    "Figure-4": "figure 4 stretch lying", "Seated figure-4": "seated figure 4 stretch", "Strap hamstring": "lying hamstring stretch with strap",
    "Child's pose, side reach": "child's pose side stretch", "Child's pose reach": "child's pose lat stretch" };
  const watch = (name) => `https://www.youtube.com/results?search_query=${encodeURIComponent((QUERY[name] || name) + " stretch how to")}`;
  // pictures: RepDB exercise dataset, shown straight from its host (not copied into the app), credited below
  const REPDB = "https://huggingface.co/datasets/RepDB/exercise-dataset/resolve/main/images/flat/";
  const pic = (name) => {
    const id = (LIB.img || {})[name];
    if (!id) return el("span", { class: "st-pic none" }, icon("stretch"));
    const img = el("img", { class: "st-pic", src: `${REPDB}${id}-main.webp`, alt: name, loading: "lazy" });
    img.onerror = () => img.replaceWith(el("span", { class: "st-pic none" }, icon("stretch")));
    img.onclick = () => img.classList.toggle("big");
    return img;
  };
  const credit = () => el("p", { class: "st-credit" }, "Pictures: exercise data by ",
    el("a", { href: "https://repdb.co", target: "_blank", rel: "noopener" }, "RepDB (repdb.co)"));
  const row = ([name, hold, how], i) => el("div", { class: "st-row" },
    el("span", { class: "st-n" }, String(i + 1)), pic(name),
    el("div", { class: "grow" }, el("b", {}, name), el("small", {}, how)),
    el("div", { class: "st-right" }, el("span", { class: "st-hold" }, hold),
      el("a", { class: "st-watch", href: watch(name), target: "_blank", rel: "noopener", title: `Videos of ${name}` }, "▶ Watch")));

  function library() {
    return el("div", { class: "st-lib" }, ...SESSIONS.map((x) => el("button", { class: `st-sess ${session === x.id ? "on" : ""}`,
      "aria-pressed": String(session === x.id), onclick: () => { session = session === x.id ? null : x.id; render(); } },
      el("span", { class: "st-min" }, `${x.min} min`), el("b", {}, x.title), el("small", {}, x.why))));
  }

  function sessionView() {
    const x = SESSIONS.find((y) => y.id === session);
    return [el("section", { class: "card st-area st-one" },
      el("div", { class: "st-one-top" }, el("p", { class: "caps" }, `${x.title} · ${x.min} min`),
        el("button", { class: "ghost sm", onclick: () => { session = null; render(); } }, "Back to my areas")),
      ...x.moves.map(([a, n], i) => row(move(a, n), i)))];
  }

  function draw() {
    if (!AREAS) return [header("Stretch", "Loading…")];
    const last = lastSession();
    const after = last ? [...new Set(last.groups.flatMap((g) => AFTER[g] || []))] : [];
    const h = header("Stretch", "Where am I stiff, and what do I do about it?  ·  gentle, about 3 out of 10; stop if it gets sharp or tingles");
    h.classList.add("ch-head");
    const side = el("div", { class: "st-side" },
      el("section", { class: "card st-pick" },
        el("p", { class: "caps" }, "Office days"), chips("desk"),
        el("p", { class: "caps" }, "Upper body"), chips("upper"),
        el("p", { class: "caps" }, "Lower body"), chips("lower"),
        el("div", { class: "st-quick" },
          after.length ? el("button", { class: "primary sm", onclick: () => { picked.clear(); after.forEach((k) => picked.add(k)); keep(); render(); } },
            `After ${sessionLabel(last.groups)}`) : null,
          el("button", { class: "ghost sm", onclick: () => { picked.clear(); keep(); render(); } }, "Clear"))),
      el("section", { class: "card st-daily" },
        el("b", {}, "Daily stretch, 2 min"),
        el("small", {}, "A reminder in To do every day (not a chore): the neck side stretch, then a desk or upper-back move and two for what you trained last."),
        el("button", { class: "ghost sm", onclick: () => PC.go("todo") }, "Open To do")));
    return [h, el("section", { class: "card wide st-wrap" },
      el("h2", { class: "sec" }, "Sessions", el("span", { class: "ch-side" }, "Extras when you feel like it")), library(),
      el("h2", { class: "sec" }, session ? "Your session" : "By area"),
      el("div", { class: "st" }, side, el("div", { class: `st-list ${session ? "one" : ""}` }, ...(session ? sessionView() : routine()))), credit())];
  }

  PC.page({ id: "gym-stretch", title: "Stretch", group: "Gym", order: 40, icon: "stretch", draw });

  // ---------------------------------------------------------------- today's daily stretch (a reminder, not a chore)
  // Opened from the reminder in To do / Dashboard: the moves with pictures, hold, a timer and Watch, then one Done.
  const parseStep = (x) => {
    const m = /^(.+?)\s*\(([^)]+)\):\s*(.*)$/.exec(x);
    if (m) return [m[1], m[2], m[3]];
    const [name, ...rest] = x.split(":");
    const how = rest.join(":").trim(), hold = (/(\d+\s*s\b[^,]*)$/.exec(how) || [])[1] || "";
    return [name.trim(), hold, how];
  };
  const secs = (hold) => +((/(\d+)\s*s\b/.exec(hold || "") || [])[1] || 30);
  let ticking = null;
  function timer(hold) {
    const b = el("button", { class: "ghost sm st-timer" }, `⏱ ${secs(hold)} s`);
    b.onclick = () => {
      if (ticking) { clearInterval(ticking.id); ticking.b.textContent = `⏱ ${ticking.n} s`; ticking.b.classList.remove("on"); if (ticking.b === b) { ticking = null; return; } }
      let left = secs(hold);
      b.classList.add("on"); b.textContent = `${left} s`;
      const id = setInterval(() => {
        left -= 1;
        if (left > 0) { b.textContent = `${left} s`; return; }
        clearInterval(id); ticking = null; b.classList.remove("on"); b.classList.add("ok");
        b.textContent = /side/.test(hold) ? "Other side ↻" : "✓ Done";
      }, 1000);
      ticking = { id, b, n: secs(hold) };
    };
    return b;
  }
  function drawToday(d) {
    const r = (d.reminders || [])[0];
    const back = el("button", { class: "ghost sm", onclick: () => PC.go(PC.state["stretch-today"]?.params?.from || "todo") }, "‹ Back");
    if (!r) return [header("Daily stretch", "Nothing for today."), el("section", { class: "card" }, empty("check", "No stretch reminder today."), back)];
    const moves = r.steps.map(parseStep);
    const h = header(r.subject, `Reminder, not a chore  ·  ${r.sub}  ·  gentle, about 3 out of 10; stop if it gets sharp or tingles`);
    h.classList.add("ch-head");
    const list = el("section", { class: "card wide st-area st-today" }, ...moves.map(([name, hold, how], i) => el("div", { class: "st-row" },
      el("span", { class: "st-n" }, String(i + 1)), pic(name),
      el("div", { class: "grow" }, el("b", {}, name), el("small", {}, how)),
      el("div", { class: "st-right" }, el("span", { class: "st-hold" }, hold), timer(hold),
        el("a", { class: "st-watch", href: watch(name), target: "_blank", rel: "noopener", title: `Videos of ${name}` }, "▶ Watch")))));
    const foot = el("div", { class: "st-today-foot" }, back,
      r.done ? el("span", { class: "st-done-ok" }, "✓ Done for today. New moves tomorrow.")
        : el("button", { class: "primary", onclick: () => PC.act("chores.remind", { task: r.task }).then(() => PC.go("todo")) }, "✓ Done for today"));
    return [h, list, foot, credit()];
  }
  PC.page({ id: "stretch-today", title: "Daily stretch", group: "Gym", order: 41, icon: "stretch", hidden: true,
    load: () => PC.view("chores.todo"), draw: drawToday });
})();
