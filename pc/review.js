// The weekly review on the PC (pc_pages/review.py, chores_review.py): how the week went across gym, steps,
// weight and chores, and Coach C's plan for next week. Drawing only; every line arrives worked out.
//   PCReview.card(d)     the card on top of the Dashboard (Sunday, and Monday until noon)
//   PCReview.button()    the quiet "Week review" button in the Dashboard's header on the other days
//   page "review"        the full view (not in the rail; opened from the card or the button)
"use strict";

const PCReview = (() => {
  const open = () => PC.open("review");
  const verdict = (x) => (x.verdict ? el("em", { class: `wr-v ${x.tone || ""}` }, x.verdict) : null);
  const planLines = (plan) => (plan.lines || []).slice(0, 3).map((p) =>
    el("p", { class: "wr-pl" }, el("b", {}, p.what + "."), p.why ? " " + p.why + "." : null));
  const plan = (d) => {
    const p = d.plan || { lines: [] };
    return el("div", { class: "wr-plan" }, el("p", { class: "fx-label" }, p.title || "Next week"),
      ...planLines(p), el("p", { class: "wr-sign" }, p.signed || "Coach C"));
  };

  // On the Dashboard: one cell per line side by side, the plan beside them. No charts, one number each.
  function card(d) {
    if (!d || !(d.lines || []).length) return null;
    return FX.tile("dx-review wr", d.title || "Your week",
      [el("span", { class: "fx-aside" }, d.range || ""), FX.btn("Open week review", open)],
      el("div", { class: "wr-body" },
        el("div", { class: "wr-cells" }, ...d.lines.map((x) => el("div", { class: "wr-cell", "data-key": `wr:${x.key}` },
          el("small", {}, x.title), el("b", {}, x.text), verdict(x), x.note ? el("span", { class: "wr-note" }, x.note) : null))),
        plan(d)));
  }
  const button = () => FX.btn("Week review", open, "ghost");

  PC.page({
    id: "review", title: "Week review", hidden: true,
    load: () => PC.view("review.week"),
    draw(d) {
      const h = FX.head(d.title || "Week review", `${d.label || ""}  ·  ${d.range || ""}`, "Week review");
      h.prepend(el("button", { class: "ghost sm", onclick: () => PC.open("dashboard") }, "‹ Back"));
      const week = FX.tile("wr-week", "How it went", null,
        (d.lines || []).map((x) => el("div", { class: "fx-row", "data-key": `wr:${x.key}` },
          el("span", { class: "wr-t" }, x.title),
          el("div", { class: "grow" }, el("b", {}, x.text), x.note ? el("small", {}, x.note) : null),
          verdict(x))));
      const next = FX.tile("wr-next", null, null, plan(d),
        d.note ? [el("p", { class: "fx-label wr-notelab" }, "Coach's note"), el("p", { class: "wr-msg" }, d.note)] : null);
      return [h, FX.page("wr-page", week, next)];
    },
  });

  return { card, button };
})();
