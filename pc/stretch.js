// Gym → Stretch: "Where am I stiff, and what do I do about it?" A desk reset for office days (the owner works at a desk). Tap one or more areas and get 3-4 short stretches
// with hold times; or one tap for the muscles of your last session. Plain data here, no Python: nothing is logged.
// The daily 2-minute stretch lives in To do as a recurring task whose moves rotate (chores_stretch.py).
"use strict";

(() => {
  // RETIRED (the owner 2026-12): he no longer stretches, so the Stretch page and "stretch-today" are not registered.
  // The file stays so chores_stretch.py / stretches.json keep working; remove this line to bring the page back.
  return;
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
    const h = FX.head("All stretches", "Gentle, about 3 out of 10; stop if it gets sharp or tingles", null,
      el("button", { class: "ghost sm", onclick: () => PC.open("gym-stretch", {}) }, "Back to today"));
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
  // Figma "PC · Stretch": the daily reminder as a small player. One move at a time on the left (picture, a timer
  // you start by pressing it, the cue, Watch and Next), today's moves on the right. A reminder, not a chore:
  // nothing to tick per move and no streak, just one "Done for today".
  const play = { i: 0, key: "", left: 0, side: 0, id: null };
  const stopClock = () => { if (play.id) clearInterval(play.id); play.id = null; };
  const mmss = (n) => `${Math.floor(n / 60)}:${String(n % 60).padStart(2, "0")}`;
  const holdSecs = (hold) => { const m = /(\d+)\s*min/.exec(hold || ""); return m ? +m[1] * 60 : secs(hold); };
  const DOTS = 40;
  function ring(total, left) {
    const NS = "http://www.w3.org/2000/svg", g = document.createElementNS(NS, "svg");
    g.setAttribute("viewBox", "0 0 140 140"); g.setAttribute("class", "sp-ring"); g.setAttribute("aria-hidden", "true");
    const on = Math.round((left / total) * DOTS);
    for (let k = 0; k < DOTS; k++) {
      const a = (k / DOTS) * 2 * Math.PI - Math.PI / 2, c = document.createElementNS(NS, "circle");
      c.setAttribute("cx", 70 + 62 * Math.cos(a)); c.setAttribute("cy", 70 + 62 * Math.sin(a));
      c.setAttribute("r", k < DOTS - on ? 1.6 : 2.8); c.setAttribute("class", k < DOTS - on ? "" : "on");
      g.append(c);
    }
    return g;
  }
  function daily(d, backTo) {
    const r = (d.reminders || [])[0];
    const all = el("button", { class: "ghost sm", onclick: () => PC.open("gym-stretch", { lib: 1 }) }, "All stretches");
    const back = backTo ? el("button", { class: "ghost sm", onclick: () => PC.go(backTo) }, "‹ Back") : null;
    if (!r) return null;
    const moves = r.steps.map(parseStep);
    if (play.key !== r.steps.join("|")) { stopClock(); Object.assign(play, { i: 0, key: r.steps.join("|"), left: 0, side: 0 }); }
    play.i = Math.min(play.i, moves.length - 1);
    const [name, hold, how] = moves[play.i];
    const total = holdSecs(hold), sides = /side/.test(hold) ? 2 : 1;
    if (!play.left) play.left = total;
    const go = (i) => { stopClock(); Object.assign(play, { i, left: 0, side: 0 }); render(); };

    const face = el("button", { class: "sp-clock", "aria-label": "Start or pause the timer", title: "Start or pause" });
    const paint = () => face.replaceChildren(ring(total, play.left),
      el("span", { class: "sp-time" }, el("b", {}, mmss(play.left)),
        el("small", {}, sides === 2 ? (play.side ? "Right side" : "Left side") : play.id ? "Hold" : play.left === total ? "Press to start" : "Paused")));
    face.onclick = () => {
      if (play.id) { stopClock(); paint(); return; }
      if (play.left <= 0) play.left = total;
      play.id = setInterval(() => {
        if (!face.isConnected) { stopClock(); return; }
        play.left -= 1;
        if (play.left <= 0) {
          if (play.side + 1 < sides) { play.side += 1; play.left = total; }
          else { stopClock(); play.side = 0; play.left = 0; }
        }
        paint();
      }, 1000);
      paint();
    };
    paint();
    const picture = pic(name);
    picture.classList.add("sp-pic");
    const now = FX.tile("sp-now", null, null,
      el("p", { class: "fx-label sp-step" }, `Now · ${play.i + 1} of ${moves.length}`),
      el("div", { class: "sp-frame" }, picture, credit()),
      face,
      el("h2", { class: "sp-name" }, name), el("p", { class: "sp-how" }, how),
      el("div", { class: "sp-btns" },
        el("a", { class: "sp-watch", href: watch(name), target: "_blank", rel: "noopener", title: `Videos of ${name}` }, "Watch"),
        play.i + 1 < moves.length ? el("button", { class: "primary", onclick: () => go(play.i + 1) }, "Next") : null));

    const list = FX.tile("sp-list", "Today's moves", null, ...moves.map(([n, h], i) => el("button", {
      class: `sp-move ${i === play.i ? "on" : ""}`, "aria-pressed": String(i === play.i), onclick: () => go(i) },
      el("span", { class: "sp-n" }, String(i + 1)), el("span", { class: "grow" }, el("b", {}, n), el("small", {}, h)))));
    const tipText = (r.note || "").replace(/^Today:[^.]*\.\s*/, "");
    const tip = tipText ? FX.tile("sp-tip", "Desk tip", null, el("p", { class: "fx-text" }, tipText)) : null;
    const done = r.done ? el("span", { class: "sp-done" }, icon("check"), "Done for today")
      : el("button", { class: play.i + 1 < moves.length ? "ghost sm" : "primary", onclick: () => PC.act("chores.remind", { task: r.task }) }, "✓ Done for today");
    return [FX.head("Stretch", null, `Daily reminder · about ${(/(\d+)m/.exec(r.sub) || [0, 5])[1]} minutes`, back, all, done),
      FX.page("sp", now, el("div", { class: "sp-side" }, list, tip))];
  }

  // Stretch in the rail: today's reminder; "All stretches" opens the library (sessions and stretches by area)
  PC.page({ id: "gym-stretch", title: "Stretch", group: "Gym", order: 40, icon: "stretch",
    load: (p) => (p.lib ? null : PC.view("chores.todo").catch(() => null)),
    draw: (d, p) => (!p.lib && d && daily(d)) || draw() });
  // the same view opened from the reminder in To do / the Dashboard, with a way back
  PC.page({ id: "stretch-today", title: "Daily stretch", group: "Gym", order: 41, icon: "stretch", hidden: true,
    load: () => PC.view("chores.todo"),
    draw: (d) => daily(d, PC.state["stretch-today"]?.params?.from || "todo")
      || [FX.head("Stretch", "No stretch reminder today."), el("section", { class: "card" }, empty("check", "Nothing for today."))] });
})();
