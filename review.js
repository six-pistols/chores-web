// The weekly review card, compact, for the phone's Today screen. The card is worked out on the PC
// (chores_review.py) and reaches the phone as week_review.json next to coach_plan.json; this only draws it.
//
//   WeekReview.load(Store)      -> the card's data, or null (no file yet, offline with nothing kept)
//   WeekReview.due(data, now)   -> true on Sunday for this week's card, and on Monday until noon for last week's
//                                  (the app's day starts at 02:00, as in logic.js)
//   WeekReview.compact(data)    -> a <section class="card wrc-card"> to put on the Today screen, or null
//   WeekReview.html(data)       -> the same card as an HTML string
//
// Nothing here depends on app.js or phone.js. Styles: review.css.
"use strict";

const WeekReview = (() => {
  const FILE = "week_review.json";
  const DAY_STARTS_H = 2, NOON = 12;
  const pad = (n) => String(n).padStart(2, "0");
  const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  // the Monday (ISO date) of the week this card should be about at `now`, or null when it isn't review time
  function weekDue(now = new Date()) {
    const day = new Date(now.getTime() - DAY_STARTS_H * 3600e3);       // the app's day
    const wd = (day.getDay() + 6) % 7;                                 // Monday = 0
    const monday = new Date(day.getFullYear(), day.getMonth(), day.getDate() - wd);
    if (wd === 6) return iso(monday);
    if (wd === 0 && now.getHours() < NOON) { monday.setDate(monday.getDate() - 7); return iso(monday); }
    return null;
  }
  const ok = (d) => !!d && typeof d === "object" && Array.isArray(d.lines) && d.lines.length > 0;
  const due = (d, now) => ok(d) && d.week === weekDue(now);

  async function load(store) {
    try {
      const got = await store.readJSON(FILE, null);
      return ok(got && got.data) ? got.data : null;
    } catch { return null; }
  }
  function cached(store) {
    try {
      const got = store.cachedJSON ? store.cachedJSON(FILE, null) : null;
      return ok(got && got.data) ? got.data : null;
    } catch { return null; }
  }

  // Compact: one row per part (the lifts count sits under Gym), then the plan.
  const ROWS = ["gym", "steps", "weight", "chores"];
  function rows(d) {
    const by = {};
    for (const x of d.lines) if (x && x.key) by[x.key] = x;
    return ROWS.filter((k) => by[k]).map((k) => {
      const x = by[k];
      const sub = k === "gym" ? [by.lifts && by.lifts.text, (by.tired || by.best || {}).text].filter(Boolean).join(" · ") : "";
      return { title: x.title || "", text: x.text || "", verdict: x.verdict || "", tone: x.tone || "", sub };
    });
  }
  function html(d) {
    if (!ok(d)) return "";
    const plan = d.plan && Array.isArray(d.plan.lines) ? d.plan : { lines: [] };
    return `<section class="card wrc-card" aria-label="${esc(d.title || "Your week")}">`
      + `<div class="wrc-head"><p class="wrc-over">${esc(d.title || "Your week")}</p><span class="wrc-range">${esc(d.range || "")}</span></div>`
      + `<div class="wrc-rows">` + rows(d).map((r) =>
        `<div class="wrc-row"><span class="wrc-t">${esc(r.title)}</span>`
        + `<span class="wrc-x">${esc(r.text)}${r.sub ? `<small>${esc(r.sub)}</small>` : ""}</span>`
        + (r.verdict ? `<em class="wrc-v ${esc(r.tone)}">${esc(r.verdict)}</em>` : "") + `</div>`).join("") + `</div>`
      + (plan.lines.length ? `<div class="wrc-plan"><p class="wrc-over">${esc(plan.title || "Next week")}</p>`
        + plan.lines.slice(0, 3).map((p) => `<p class="wrc-pl"><b>${esc(p.what)}.</b>${p.why ? ` <span>${esc(p.why)}.</span>` : ""}</p>`).join("")
        + `<p class="wrc-sign">${esc(plan.signed || "Coach C")}</p></div>` : "")
      + `</section>`;
  }
  function compact(d) {
    const s = html(d);
    if (!s) return null;
    const t = document.createElement("template");
    t.innerHTML = s;
    return t.content.firstElementChild;
  }

  return { FILE, weekDue, due, load, cached, rows, html, compact };
})();
if (typeof module !== "undefined") module.exports = WeekReview;
