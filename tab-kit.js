// Shared bits of the GO-style stat pages (tab-coach.js, tab-strength.js, tab-body.js, tab-schedule.js), used by Rhythm GO (gym/) and by the
// owner's phone Gym tab (web/phone.js). Loaded before them. TabKit.friend() is true only in Rhythm GO (CONFIG.edition === "gym");
// the pages use it to keep friend-only wording and the on-phone coach maths out of the owner's version (the owner's numbers come from S.coach).
"use strict";

const TabKit = (() => {
  const SVGNS = "http://www.w3.org/2000/svg";
  const P = {
    list: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    cal: '<rect x="3" y="4" width="18" height="17" rx="2.5"/><path d="M3 10h18M8 2v4M16 2v4"/>',
    flame: '<path d="M12 3c.5 3.5 5 5.5 5 10.5a5 5 0 0 1-10 0c0-2.4 1.2-4 2.6-5.2.2 1.7 1 2.7 2.1 3.2C11.2 9 11 6 12 3z"/>',
    walk: '<path d="M4 12h3l2-5 4 10 2-5h5"/>',
    play: '<path d="M8 5.5v13l11-6.5z"/>',
    scale: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M8 9.5a5 5 0 0 1 8 0l-2.2 2.5h-3.6z"/>',
    trend: '<path d="M4 17l5-5 4 4 7-8M15 8h5v5"/>',
    chev: '<path d="M9 5l7 7-7 7"/>',
    bars: '<path d="M5 20V12M12 20V5M19 20v-5"/>',
    ruler: '<rect x="2.5" y="8" width="19" height="8" rx="1.5"/><path d="M6.5 8v3M10 8v4M13.5 8v3M17 8v4"/>',
    book: '<path d="M5 4h12a2 2 0 0 1 2 2v14H7a2 2 0 0 1-2-2zM5 18a2 2 0 0 1 2-2h12"/>',
    coach: '<path d="M4 5h16v11H9.5L5.5 19.5V16H4z"/>',
    away: '<path d="M3 17l18-6-7 9-2-4z"/>',
    tool: '<path d="M14.5 6.5a4 4 0 0 0-5 5L4 17l3 3 5.5-5.5a4 4 0 0 0 5-5l-2.5 2.5-2-2z"/>',
  };
  const friend = () => typeof CONFIG !== "undefined" && CONFIG.edition === "gym";
  const ico = (name, cls = "gt-i") => { const s = document.createElementNS(SVGNS, "svg"); s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("class", cls); s.setAttribute("aria-hidden", "true"); s.innerHTML = P[name]; return s; };
  const kgNum = (kg) => String(+kg);
  const sec = (title, right) => el("div", { class: "gt-sec" }, el("h3", {}, title), right || null);
  const head = (title, over, right) => el("header", { class: "ph-head" },
    el("div", { class: "grow" }, over ? el("p", { class: "ph-over" }, over) : null, el("h1", {}, title)), right ? el("div", { class: "ph-head-r" }, right) : null);
  function ringSvg(pct, size, stroke, color) {
    const r = (size - stroke) / 2, C = 2 * Math.PI * r, v = Math.max(0, Math.min(1, pct || 0)), s = document.createElementNS(SVGNS, "svg");
    s.setAttribute("viewBox", `0 0 ${size} ${size}`); s.setAttribute("class", "gt-ringsvg"); s.setAttribute("aria-hidden", "true");
    s.innerHTML = `<circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-opacity=".18" stroke-width="${stroke}"/>` +
      (v > 0 ? `<circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="${stroke}" stroke-linecap="round" stroke-dasharray="${(C * v).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 ${size / 2} ${size / 2})"/>` : "");
    return s;
  }
  const bar = (pct, color) => el("div", { class: "gt-bar" }, el("i", { style: `width:${Math.round(Math.max(0, Math.min(1, pct)) * 100)}%;background:${color}` }));
  // coach.json state (profile, goal_kg, start): Rhythm GO has it, the owner's phone does not load it
  const st = () => (typeof S !== "undefined" && S.st) || {};
  return { friend, ico, kgNum, sec, head, ringSvg, bar, st };
})();
