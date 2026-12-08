// Shared drawing bits for the PC pages in the Figma layout (2026-12 redesign, "Charcoal & mint"): a tile is a
// charcoal card with a small caps label inside it, a stat is a tile with one big number and one line under it.
// Loaded before the page groups (web/pc/*.js load in name order); styles in web/pc/z-figma.css. PC only.
"use strict";

const FX = (() => {
  const label = (text, extra, tone) => el("div", { class: "fx-lab" }, el("p", { class: `fx-label ${tone || ""}` }, text), extra || null);
  const tile = (cls, text, extra, ...kids) => el("section", { class: `card fx-tile ${cls || ""}` }, text ? label(text, extra) : null, ...kids.flat().filter(Boolean));
  // one number: label, value (+ a small unit), one line under it (sub may be a node)
  const stat = (text, value, unit, sub, tone) => el("section", { class: "card fx-tile fx-stat" },
    label(text, null, tone),
    el("div", { class: "fx-val" }, el("b", {}, value), unit ? el("small", {}, unit) : null),
    sub ? el("p", { class: "fx-sub" }, sub) : null);
  // a list row: title, a line under it, things on the right
  const row = (title, sub, ...right) => el("div", { class: "fx-row" },
    el("div", { class: "grow" }, el("b", {}, title), sub ? el("small", {}, sub) : null), ...right.flat().filter(Boolean));
  // the page body: one grid that fills the window on a big PC window (class "full", see style.css)
  const page = (cls, ...kids) => el("section", { class: "card wide full fx-page" }, el("div", { class: `fgrid fx-grid ${cls}` }, ...kids.flat().filter(Boolean)));
  // header with buttons on the right (the refresh button stays in the page for the keyboard, hidden on the PC)
  function head(title, sub, over, ...buttons) {
    const h = header(title, sub, over);
    h.classList.add("ch-head", "fx-head");
    const refresh = h.querySelector("button.icon");
    for (const b of buttons.flat().filter(Boolean)) h.insertBefore(b, refresh);
    return h;
  }
  const btn = (text, onclick, cls = "ghost sm") => el("button", { class: cls, onclick: (e) => { e.stopPropagation(); onclick(e); } }, text);
  const pill = (text, cls) => el("span", { class: `fx-pill ${cls || ""}` }, text);

  // the rail's "Synced 23:16" line above Settings: press it to sync now
  if (typeof PC !== "undefined" && PC.tool) {
    PC.tool({ group: "Settings", order: 80, title: "Synced", icon: "sync", run: () => PC.act("data.sync") });
    PC.badges(() => {
      const s = document.querySelector("nav.pc button.tool span");
      if (!s || !S.loaded) return;
      s.parentNode.classList.add("fx-synced");
      s.textContent = `Synced ${String(S.loaded.getHours()).padStart(2, "0")}:${String(S.loaded.getMinutes()).padStart(2, "0")}`;
    });
  }
  return { label, tile, stat, row, page, head, btn, pill };
})();
