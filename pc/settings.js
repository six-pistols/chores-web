// Settings in the full PC app (pc_pages/settings.py):
//  - Gym extras, appended to the phone's Gym tab: your routine (visits per week, preferred days, usual time,
//    visit length, weigh-in interval), the session mix of the last 30 days and the body weight chart.
//  - iPhone & calendar: the phone app link, the Outlook "Chores" calendar, and the iCal links this PC reads.
"use strict";

(() => {
  // copy to the clipboard (App.copy_text)
  async function copyText(text, what) {
    try { await navigator.clipboard.writeText(text); } catch {
      const t = el("textarea", { style: "position:fixed;opacity:0" });
      t.value = text; document.body.append(t); t.select();
      try { document.execCommand("copy"); } finally { t.remove(); }
    }
    toast(`${what} copied.`);
  }
  const tog = (text, on, onclick, extra = "") =>
    el("button", { class: `tog ${on ? "on" : ""} ${extra}`, "aria-pressed": String(!!on), onclick }, text);
  const setRow = (label, ...kids) => el("div", { class: "set-row" }, el("span", { class: "set-label" }, label), el("div", { class: "set-opts" }, ...kids));

  // ---------------------------------------------------------------- gym extras (on the Gym tab)
  // The data comes from Python (settings.gym); it is fetched again whenever the gym file was reloaded.
  const gx = { data: null, for: null, loading: false };
  function gymData() {
    if (gx.for !== S.gym && !gx.loading) {
      const want = S.gym;
      gx.loading = true;
      PC.view("settings.gym").then((d) => { gx.data = d; }, (e) => console.error(e))
        .finally(() => { gx.for = want; gx.loading = false; if (S.tab === "gym") render(); });
    }
    return gx.data;
  }

  function weightChart(points) {
    if (points.length < 2) return el("p", { class: "hint" }, "The chart appears after your second weigh-in.");
    const W = 600, H = 150, pad = 14, top = 14, bot = 26;
    const vals = points.map((p) => p[1]), lo = Math.min(...vals), hi = Math.max(...vals), span = Math.max(hi - lo, 1);
    const xy = points.map(([, v], i) => [pad + i * (W - 2 * pad) / (points.length - 1), top + (hi - v) / span * (H - top - bot)]);
    const pts = xy.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
    const short = (iso) => { const [, m, d] = iso.split("-").map(Number); return `${d} ${L.MONTHS[m - 1].slice(0, 3)}`; };
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`); svg.setAttribute("class", "set-chart");
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", `Body weight, last ${points.length} weigh-ins: ${vals.map((v) => v.toFixed(1)).join(", ")} kg`);
    svg.innerHTML = `<polyline points="${pts}" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>`
      + xy.map(([x, y], i) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4" fill="currentColor" stroke="var(--bg)" stroke-width="2"><title>${short(points[i][0])}: ${vals[i].toFixed(1)} kg</title></circle>`).join("")
      + `<text x="${pad}" y="${H - 6}" text-anchor="start">${short(points[0][0])}</text>`
      + `<text x="${W - pad}" y="${H - 6}" text-anchor="end">${short(points[points.length - 1][0])}</text>`;
    return svg;
  }

  function gymExtras() {
    const d = gymData();
    if (!d) return [];
    const out = [];

    // your routine (render_gym: "Your routine")
    const own = el("input", { type: "text", placeholder: "18:30", "aria-label": "Your own gym time", class: "set-time",
      value: d.times.includes(d.time) ? "" : d.time });
    const setOwn = () => PC.act("settings.gym_time", { time: own.value });
    own.addEventListener("keydown", (e) => { if (e.key === "Enter") setOwn(); });
    out.push(section("Your routine"));
    out.push(el("section", { class: "card wide set-card" },
      el("p", { class: "hint" }, d.free),
      setRow("Visits per week", ...[1, 2, 3, 4, 5, 6, 7].map((n) =>
        tog(String(n), n === d.goal, () => PC.act("settings.gym_goal", { n }), "num"))),
      setRow("Preferred days", ...d.days.map((name, wd) =>
        tog(name, d.prefer.includes(wd), () => PC.act("settings.gym_prefer", { day: wd }))),
        el("span", { class: "set-aside" }, "a preference, not a rule")),
      setRow("Usual time", ...d.times.map((t) => tog(t, t === d.time, () => PC.act("settings.gym_time", { time: t }))),
        el("span", { class: "set-own" }, own, el("button", { class: "ghost sm", onclick: setOwn }, "Set"))),
      setRow("Visit length", ...d.lengths.map(([m, text]) => tog(text, m === d.minutes, () => PC.act("settings.gym_minutes", { minutes: m })))),
      setRow("Weigh in every", ...d.weigh_options.map((n) => tog(`${n} days`, n === d.weigh_every, () => PC.act("settings.weigh_every", { days: n })))),
      el("p", { class: "hint" }, d.order)));

    // last 30 days (gym_stats_card)
    out.push(section("Last 30 days"));
    out.push(el("section", { class: "card" }, d.mix.length
      ? el("div", { class: "set-mix" }, ...d.mix.map(([name, n]) => el("div", {}, el("b", {}, `${n}×`), el("span", {}, name))))
      : el("p", { class: "hint" }, "Log a session to see the mix.")));

    // body weight over time (body_card)
    const b = d.body;
    out.push(section("Weight over time", el("span", { class: `count ${b.due ? "late" : ""}` }, `${b.next} · every ${b.every} days`)));
    out.push(el("section", { class: "card" }, b.last
      ? el("div", { class: "set-weight" },
        el("div", {}, el("div", { class: "big" }, b.last), el("div", { class: "sub" }, b.on),
          b.since_last ? el("p", { class: "hint" }, b.since_last, el("br"), b.since_first) : null),
        weightChart(b.points))
      : el("p", { class: "hint" }, `No weigh-ins yet. Press Weigh in to log your first one; after that the app reminds you every ${b.every} days.`)));
    return out;
  }
  PC.extend("gym", gymExtras);

  // ---------------------------------------------------------------- iPhone & calendar
  let poll = null;
  function keepPolling(on) {
    clearTimeout(poll);
    poll = null;
    if (!on) return;
    poll = setTimeout(async () => {
      poll = null;
      if (S.tab !== "phone") return;
      await PC.reload("phone");
      if (S.tab === "phone") render();
    }, 2500);
  }

  function drawPhone(d) {
    keepPolling(d.starting || !!d.flow || d.busy || d.busy_feeds);
    const steps = (lines) => el("ol", { class: "set-steps" }, ...lines.map((x) => el("li", {}, x)));
    const out = [header("iPhone & calendar", "Your chores and gym days on your phone, also when you're away from home")];

    out.push(section("Phone app"));
    out.push(el("section", { class: "card" },
      el("p", { class: "hint" }, "Today's chores, gym days and quick add. It uses the same OneDrive files as this PC, "
        + "so ticking something off on the phone shows up here within a minute."),
      steps(["On your iPhone, open the link below in Safari and sign in with your Microsoft account.",
        "Tap Share, then “Add to Home Screen”. Chores now has its own icon."]),
      el("p", { class: "set-link" }, d.web_url),
      el("div", { class: "row set-btns" },
        el("button", { class: "ghost sm", onclick: () => copyText(d.web_url, "Link") }, "Copy link"),
        el("button", { class: "ghost sm", onclick: () => window.open(d.web_url, "_blank", "noopener") }, "Open in browser"))));

    const cal = el("section", { class: "card" },
      el("p", { class: "hint" }, "Chores and gym days in a separate “Chores” calendar in your Outlook.com account. "
        + "Gym visits remind you an hour before. Only that calendar is ever changed."));
    const err = d.error ? el("p", { class: "late set-msg" }, d.error) : null;
    if (!d.ready) cal.append(el("p", { class: "set-msg warn" }, "Waiting for the one-time Microsoft app registration."));
    else if (d.flow) {
      cal.append(el("p", {}, "Enter this code on Microsoft's sign-in page:"),
        el("p", { class: "set-code" }, d.flow.user_code),
        el("p", { class: "hint" }, "Waiting for you to finish signing in…"),
        el("div", { class: "row set-btns" },
          el("button", { class: "primary sm", onclick: () => window.open(d.flow.verification_uri, "_blank", "noopener") }, "Open sign-in page"),
          el("button", { class: "ghost sm", onclick: () => copyText(d.flow.user_code, "Code") }, "Copy code"),
          el("button", { class: "ghost sm", onclick: () => PC.act("settings.outlook_cancel", {}, { quiet: true }) }, "Cancel")));
    } else if (d.starting) cal.append(el("p", { class: "hint" }, "Getting a sign-in code from Microsoft…"));
    else if (d.connected) {
      cal.append(...[el("p", { class: "set-msg ok" }, d.status), err].filter(Boolean),
        steps(["On your iPhone: Settings › Apps › Calendar › Calendar Accounts › Add Account › Outlook.com.",
          "Sign in, keep Calendars switched on. The “Chores” calendar appears in the Calendar app."]),
        el("div", { class: "row set-btns" },
          el("button", { class: "ghost sm", onclick: () => PC.act("settings.outlook_sync") }, "Sync now"),
          el("button", { class: "ghost sm", onclick: () => PC.act("settings.outlook_disconnect") }, "Disconnect")));
    } else cal.append(...[err].filter(Boolean), el("div", { class: "row set-btns" },
      el("button", { class: "primary sm", onclick: () => PC.act("settings.outlook_connect") }, "Connect Outlook calendar")));
    out.push(section("iPhone Calendar"), cal);

    out.push(section("Calendars this PC reads"));
    for (const f of d.feeds) {
      const input = el("input", { type: "url", placeholder: "https://… or webcal://…", value: f.url, "aria-label": f.title + " link" });
      const save = () => PC.act("settings.set_url", { which: f.key, url: input.value });
      input.addEventListener("keydown", (e) => { if (e.key === "Enter") save(); });
      out.push(el("section", { class: "card" },
        el("h3", { class: "set-h" }, f.title), el("p", { class: "hint" }, f.sub),
        el("label", { class: "field" }, el("span", {}, "iCal link"), input),
        el("div", { class: "row set-btns" },
          el("button", { class: "primary sm", onclick: save }, "Save"),
          f.url ? el("button", { class: "ghost sm", onclick: () => copyText(f.url, "Link") }, "Copy") : null,
          f.url ? el("button", { class: "ghost sm", onclick: () => PC.act("settings.set_url", { which: f.key, url: "" }) }, "Remove") : null,
          f.note ? el("span", { class: "set-aside" }, f.note) : null)));
    }
    out.push(el("p", { class: "note" }, "The links are kept on this PC (ui.json in the Chores folder) and read every hour."));
    return out;
  }

  PC.page({ id: "phone", title: "iPhone & calendar", group: "Data", order: 40, icon: "phone",
    load: () => PC.view("settings.phone"), draw: drawPhone });
})();
