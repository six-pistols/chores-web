// The full PC app inside the web app. Only on the PC (page served by chores_service.pyw): the phone never
// turns this on and keeps its four tabs. Pages draw here; all logic runs in Python (chores_pc.py):
//   PC.view(name, params) -> data      PC.act(name, args) -> saves, toasts, offers Undo, redraws
// A page group lives in web/pc/<group>.js and calls PC.page({...}) (and PC.extend for the phone's own tabs).
"use strict";

const PC = (() => {
  const pages = {};          // id -> {id, title, group, icon, order, load(params) -> data, draw(data, params) -> [nodes]}
  const extras = {};         // existing tab id ("gym", "shop", "today", "add") -> [fn() -> nodes appended to that view]
  const state = {};          // id -> {data, params, error}
  const GROUPS = ["Chores", "Planning", "Gym", "Settings"];   // Settings: no heading, sits at the end of the rail
  let on = false;

  const token = () => document.querySelector('meta[name="chores-token"]')?.content || "";
  async function call(path, opts = {}) {
    let res;
    try {
      res = await fetch("/api/pc/" + path, { cache: "no-store", ...opts,
        headers: { "X-Chores-Token": token(), ...(opts.headers || {}) } });
    } catch { throw new Error("The Rhythm background program isn't running. Start chores_service.pyw and try again."); }
    if (res.status === 403) throw new Error("The Rhythm background program refused this page. Reload it.");
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error || `Rhythm answered ${res.status}`);
    return body;
  }
  const post = (path, args) => call(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(args || {}) });

  async function view(name, params = {}) {
    const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v != null && v !== "")).toString();
    return call("view/" + name + (q ? "?" + q : ""));
  }

  // Run an action, then reload what's on screen. -> the action's answer ({ok, say, undo, ...}).
  // opts.quiet: no toast. Throws nothing: problems show as a toast.
  async function act(name, args = {}, opts = {}) {
    let out = null;
    await guard(async () => {
      out = await post("act/" + name, args);
      await refresh();
      if (!opts.quiet || !out.ok) if (out.say) toast(out.say, out.undo ? () => undo() : null);
    });
    return out;
  }
  async function undo() {
    await guard(async () => {
      const out = await post("undo");
      await refresh();
      toast(out.say);
    });
  }

  // reload the shared data (the phone's tabs) and the open PC page, then redraw
  async function refresh() {
    await load();          // app.js: reads the files, then render()
  }
  async function reload(id = S.tab, params) {
    const p = pages[id];
    if (!p) return;
    const st = state[id] || (state[id] = {});
    if (params !== undefined) st.params = params;
    try {
      st.data = p.load ? await p.load(st.params || {}) : null;
      st.error = null;
    } catch (e) { st.error = e.message || String(e); }
  }
  // open a page (optionally with params, e.g. a ticket number)
  async function open(id, params) {
    S.tab = id;
    if (params !== undefined) (state[id] || (state[id] = {})).params = params;
    render();
    await reload(id);
    if (S.tab === id) render();
  }

  function nodes(id) {
    const p = pages[id], st = state[id] || {};
    if (st.error) return [header(p.title), el("section", { class: "card center" }, bubble("alert"),
      el("h2", {}, "Couldn't load this page"), el("p", {}, st.error),
      el("button", { class: "primary", onclick: () => open(id) }, "Try again"))];
    if (p.load && st.data === undefined) return [header(p.title), el("div", { class: "card skel", "aria-hidden": "true" }, el("i"), el("i"), el("i"))];
    return p.draw(st.data, st.params || {});
  }
  const extra = (tab) => (extras[tab] || []).flatMap((fn) => { try { return fn() || []; } catch (e) { console.error(e); return []; } });

  // ---- nav badges (To do count, Suggestions): every page group registers how to fetch its own, and all of
  // them refresh shortly after anything is drawn (any page, any action, the phone's own tabs too).
  const badgeFns = [];
  let badgeTimer = null;
  function badges(fn) { badgeFns.push(fn); }
  function changed() {
    clearTimeout(badgeTimer);
    badgeTimer = setTimeout(() => { for (const fn of badgeFns) Promise.resolve().then(fn).catch((e) => console.error(e)); }, 300);
  }

  // ---- registration (from web/pc/*.js)
  function page(p) { pages[p.id] = { group: "Planning", order: 50, icon: "calendar", ...p }; }
  function extend(tab, fn) { (extras[tab] || (extras[tab] = [])).push(fn); }

  // ---- the PC nav: the phone's tabs plus every page, grouped; a side rail on wide windows
  const NAV_ICONS = {
    today: '<rect x="3" y="4" width="18" height="17" rx="2.5"/><path d="M3 10h18M8 2v4M16 2v4M9 15.5l2 2 4-4"/>',
    gym: '<path d="M7.5 12h9M2.5 9.5v5M21.5 9.5v5"/><rect x="4.5" y="6.5" width="3" height="11" rx="1.2"/><rect x="16.5" y="6.5" width="3" height="11" rx="1.2"/>',
    shop: '<path d="M5 8.5h14l-1 12H6z"/><path d="M8.5 8.5a3.5 3.5 0 0 1 7 0"/>',
    add: '<path d="M12 5v14M5 12h14"/>',
    dash: '<rect x="3" y="3" width="7.5" height="9" rx="2"/><rect x="13.5" y="3" width="7.5" height="5" rx="2"/><rect x="3" y="15" width="7.5" height="6" rx="2"/><rect x="13.5" y="11" width="7.5" height="10" rx="2"/>',
    list: '<path d="M9 6h11M9 12h11M9 18h11"/><path d="M4 6h.01M4 12h.01M4 18h.01"/>',
    check: '<circle cx="12" cy="12" r="9"/><path d="M8 12.5l3 3 5-6"/>',
    calendar: '<rect x="3" y="4" width="18" height="17" rx="2.5"/><path d="M3 10h18M8 2v4M16 2v4"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
    pot: '<path d="M4 10h16v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z"/><path d="M2 10h20M9 6c0-1.5 1-1.5 1-3M14 6c0-1.5 1-1.5 1-3"/>',
    phone: '<rect x="6.5" y="2.5" width="11" height="19" rx="2.5"/><path d="M11 18h2"/>',
    sync: '<path d="M20 11a8 8 0 1 0-2.3 6.4"/><path d="M20 4v7h-7"/>',
    inbox: '<path d="M3 13l2.5-8h13L21 13v6H3z"/><path d="M3 13h5l1.5 2.5h5L16 13h5"/>',
    stretch: '<circle cx="12" cy="4.5" r="2"/><path d="M4 9.5l8 1.5 8-1.5M12 11v4l-4 6.5M12 15l4 6.5"/>',
    chart: '<path d="M3 20.5h18"/><path d="M6.5 16.5v-5M11.5 16.5V5.5M16.5 16.5v-8"/>',
    scale: '<rect x="3.5" y="3.5" width="17" height="17" rx="4"/><path d="M8 10a5.5 5.5 0 0 1 8 0"/><path d="M12 10.5l1.6-2"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    folder: '<path d="M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2.5h8.5A1.5 1.5 0 0 1 21 9v9.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5z"/>',
  };
  const ic = (name) => {
    const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("class", "ic");
    s.innerHTML = NAV_ICONS[name] || NAV_ICONS.calendar;
    return s;
  };
  // Add isn't in the PC nav either: "+ One-time task" sits on the Dashboard and To do (2026-12 declutter).
  // The phone's own tabs keep their place in the groups (Shop and Gym in Planning). Today isn't in the PC nav:
  // the Dashboard shows the same day (its timeline included).
  const OWN = [
    { id: "shop", title: "Shopping", group: "Planning", order: 40, icon: "shop" },
    { id: "gym", title: "Overview", group: "Gym", order: 10, icon: "gym" },
  ];
  // Buttons that do something instead of opening a page: {title, icon, order, run()}
  const tools = [];
  function tool(t) { tools.push({ group: "Data", order: 50, ...t }); }

  function buildNav() {
    const nav = $("nav");
    nav.classList.add("pc");
    const items = [...OWN, ...Object.values(pages).filter((p) => !p.hidden)];
    const kids = [];
    for (const g of GROUPS) {
      const here = [...items.filter((p) => p.group === g), ...tools.filter((t) => t.group === g)].sort((a, b) => a.order - b.order);
      if (!here.length) continue;
      kids.push(g === "Settings" ? el("div", { class: "nav-end" }) : el("p", { class: "nav-group" }, g));
      for (const p of here) {
        kids.push(p.run
          ? el("button", { class: "tool", onclick: () => p.run() }, ic(p.icon), el("span", {}, p.title))
          : el("button", { "data-tab": p.id, onclick: () => go(p.id) }, ic(p.icon), el("span", {}, p.title), el("b", { class: "nav-badge", "data-badge": p.id, hidden: true })));
      }
    }
    nav.replaceChildren(...kids);
  }
  function go(id) {
    if (pages[id]) return open(id);
    S.tab = id;
    render();
  }
  function badge(id, n) {
    const b = document.querySelector(`[data-badge="${id}"]`);
    if (b) { b.textContent = n || ""; b.hidden = !n; }
  }

  async function boot() {
    on = true;
    document.documentElement.classList.add("pc");
    const { scripts } = await call("pages");
    for (const name of scripts) {
      const src = `pc/${name}?v=${Date.now()}`;
      await new Promise((ok, bad) => document.head.append(name.endsWith(".css")
        ? el("link", { rel: "stylesheet", href: src, onload: ok, onerror: ok })
        : el("script", { src, onload: ok, onerror: () => bad(new Error("Could not load " + name)) })));
    }
    buildNav();
    changed();
    const first = Object.values(pages).find((p) => p.start);
    if (first) await open(first.id);
  }

  return {
    get on() { return on; }, pages, extras, state, view, act, undo, reload, open, nodes, extra, page, extend, tool, badge, badges, changed, boot, go, post, call,
  };
})();
