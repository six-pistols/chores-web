// Recipes on the phone and tablet: the PC's Food log (food.json in OneDrive), read like a cookbook.
// The list (a grid of cards on a tablet), then the open recipe on the whole page with ingredients beside the method.
// Servings scale every amount, ingredients tick off while cooking, and the screen stays on while a recipe is open.
// Adding and editing recipes stays on the PC (Food log page). Loaded after app.js; the PC app hides this tab.
"use strict";

(() => {
  const R = { list: null, at: null, sel: null, q: "", sort: "new", error: null, loading: false };

  ICONS.book = '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z"/><path d="M4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5"/>';

  // ---- data
  async function fetchFood() {
    if (R.loading) return;
    R.loading = true;
    if (!R.list && Store.cachedJSON) {             // show the copy kept on the phone while the fresh one loads
      const kept = Store.cachedJSON("food.json", { entries: [] });
      if (kept) { R.list = (kept.data.entries || []).filter((e) => e && e.id && e.title).map(shape); }   // the view goes on to show it
    }
    try {
      const { data } = await Store.readJSON("food.json", { entries: [] });
      R.list = (data.entries || []).filter((e) => e && e.id && e.title).map(shape);
      R.error = null;
    } catch (e) { R.error = e.message || String(e); console.error(e); }
    R.at = Date.now();
    R.loading = false;
    if (S.tab === "recipes") render();
  }
  // reload when the tab opens for the first time, and after every refresh of the app (header button, coming back)
  const stale = () => !R.at || (S.loaded && S.loaded.getTime() > R.at);

  const QTY = /^((?:about\s+)?[\d½¼¾⅓⅔.,/–-]+\s*(?:x\s*)?(?:kg|g|mg|l|dl|cl|ml|cm|mm|tsp|tbsp|msk|tsk|krm|cups?|pcs?|st|cloves?|pinch)?\.?)(\s+|$)/i;
  function splitQty(item) {
    const m = QTY.exec(item);
    if (!m || !/\d/.test(m[1])) return ["", item];
    const rest = item.slice(m[0].length).trim();
    return rest ? [m[1].trim(), rest] : ["", item];
  }
  const fmtMin = (m) => { if (!m) return ""; const h = Math.floor(m / 60), mm = m % 60; return h && mm ? `${h} h ${mm} min` : h ? `${h} h` : `${mm} min`; };
  function shape(e) {
    const src = e.source || {};
    const url = src.url || "";
    const host = url.split("/").length > 2 ? url.split("/")[2].replace(/^www\./, "") : "";
    const ingredients = (e.ingredients || []).map((g) => ({ group: g.group || "", items: (g.items || []).map(splitQty) }));
    const steps = e.steps || [];
    const addons = (e.addons || []).map((a) => ({ name: a.name || "Extra", items: (a.items || []).map(splitQty), step: a.step || "", step_at: Number(a.step_at) || null }));
    return { addons, id: e.id, title: e.title, desc: e.desc || "", rating: Number(e.rating) || 0, date: e.date || e.added || "",
      serves: Number(e.serves) || null, prep: Number(e.prep) || 0, cook: Number(e.cook) || 0,
      source: { name: src.name || host, url }, ingredients, steps, serve: e.serve || "", photo: e.photo || "",
      text: [e.title, e.desc, src.name, ...ingredients.flatMap((g) => [g.group, ...g.items.map((x) => x.join(" "))]), ...steps,
        ...addons.flatMap((a) => [a.name, ...a.items.map((x) => x.join(" "))])].join(" ").toLowerCase() };
  }

  async function rate(r, n) {
    await guard(async () => {
      await Store.update("food.json", { entries: [] }, (d) => {
        const e = (d.entries || []).find((x) => x.id === r.id);
        if (!e) throw new Error("That recipe was removed on the PC.");
        e.rating = n;
      });
      r.rating = n;
      render();
      toast(n ? `Rated ${n} of 5` : "Rating cleared");
    });
  }

  // ---- scaling (same rules as the PC's Food log)
  const FR = { "½": 0.5, "¼": 0.25, "¾": 0.75, "⅓": 1 / 3, "⅔": 2 / 3 };
  const NUM = /(\d+(?:[.,]\d+)?(?:\s*[½¼¾⅓⅔])?|[½¼¾⅓⅔])(\s*[–-]\s*(\d+(?:[.,]\d+)?))?/g;
  const toNum = (t) => { t = t.replace(",", ".").replace(/\s+/g, ""); const m = /^(\d*\.?\d*)([½¼¾⅓⅔]?)$/.exec(t);
    return m ? (Number(m[1] || 0) + (FR[m[2]] || 0)) : Number(t); };
  function fmtNum(x, unit) {
    const u = (unit || "").toLowerCase();
    if (["g", "ml"].includes(u)) return String(x >= 100 ? Math.round(x / 5) * 5 : x >= 10 ? Math.round(x) : String(Math.round(x * 2) / 2).replace(".", ","));
    if (["kg", "l", "dl", "cl", "cm"].includes(u)) return String(Math.round(x * 10) / 10).replace(".", ",");
    const w = Math.floor(x + 1e-9), r = x - w;
    const frac = r < 0.13 ? "" : r < 0.38 ? "¼" : r < 0.63 ? "½" : r < 0.88 ? "¾" : null;
    if (frac === null) return String(w + 1);
    return (w ? String(w) : frac ? "" : "0") + frac || "0";
  }
  function scaleText(text, f) {
    if (f === 1) return text;
    return text.replace(NUM, (m, a, _r, b, off, all) => {
      const unit = (/^\s*([a-zA-Z]+)/.exec(all.slice(off + m.length)) || [])[1] || "";
      const one = fmtNum(toNum(a) * f, unit);
      return b ? `${one}–${fmtNum(toNum(b) * f, unit)}` : one;
    });
  }
  const scale = { id: null, n: null };
  const ticked = new Set();

  // ---- optional extras ("+ Add shrimp (400 g)"), same as the PC's Food log: switched on here, not saved
  const addOn = new Set();                                     // "<recipe id>:<extra index>"
  const activeAddons = (r) => r.addons.map((a, ai) => ({ ...a, ai })).filter((a) => addOn.has(`${r.id}:${a.ai}`));
  function addonButton(r, a, ai, f) {
    const key = `${r.id}:${ai}`, on = addOn.has(key);
    const amount = a.items.length === 1 && a.items[0][0] ? ` (${scaleText(a.items[0][0], f)})` : "";
    const what = a.name.toLowerCase();
    return el("button", { class: `ghost sm rc-addon ${on ? "on" : ""}`, "aria-pressed": String(on),
      onclick: () => { on ? addOn.delete(key) : addOn.add(key); render(); } },
      on ? `✓ ${a.name} added. Remove ${what}` : `+ Add ${what}${amount}`);
  }
  function stepsWith(r) {
    const out = r.steps.map((x) => ({ text: x, extra: null }));
    activeAddons(r).filter((a) => a.step).sort((x, y) => (y.step_at || 999) - (x.step_at || 999)).forEach((a) => {
      const at = a.step_at ? Math.min(a.step_at - 1, out.length) : out.length;
      out.splice(at, 0, { text: a.step, extra: a.name });
    });
    return out;
  }

  // ---- keep the screen on while a recipe is open (tablet on the kitchen counter)
  let lock = null;
  async function syncWake() {
    const want = S.tab === "recipes" && !!R.sel && !document.hidden;
    try {
      if (want && !lock && navigator.wakeLock) { lock = await navigator.wakeLock.request("screen"); lock.addEventListener("release", () => { lock = null; }); }
      else if (!want && lock) { await lock.release(); lock = null; }
    } catch { lock = null; }
  }
  document.addEventListener("visibilitychange", syncWake);
  document.querySelectorAll("nav button").forEach((b) => b.addEventListener("click", () => setTimeout(syncWake)));

  // ---- drawing
  // the recipe's photo (food_photos/<id>.jpg in OneDrive), or `fallback` while it loads / when there is none
  function photo(r, cls, fallback = null) {
    if (!r.photo || !Store.photoURL) return fallback;
    const img = el("img", { class: cls, alt: "", decoding: "async" });
    Store.photoURL(r.photo).then((u) => { if (u) { img.src = u; if (fallback) fallback.replaceWith(img); } else if (!fallback) img.remove(); })
      .catch(() => { if (!fallback) img.remove(); });
    return fallback || img;
  }
  const stars = (n) => el("span", { class: "rc-stars", role: "img", "aria-label": n ? `${n} of 5 stars` : "Not rated" },
    ...[1, 2, 3, 4, 5].map((i) => el("i", { class: i <= n ? "on" : "" }, "★")));
  const total = (r) => fmtMin(r.prep + r.cook);
  function open(id) {
    R.sel = id;
    render();
    window.scrollTo(0, 0);
  }

  const search = (() => {
    const input = el("input", { type: "search", placeholder: Phone.active ? "Search" : "Search recipes and ingredients", "aria-label": "Search recipes", enterkeyhint: "search" });
    input.addEventListener("input", () => {
      R.q = input.value;
      render();
      const again = document.querySelector(".rc-search input");
      if (again) again.focus({ preventScroll: true });
    });
    return () => input;
  })();

  function rows() {
    const q = R.q.trim().toLowerCase();
    let out = (R.list || []).filter((r) => !q || q.split(/\s+/).every((w) => r.text.includes(w)));
    if (R.sort === "best") out = [...out].sort((a, b) => b.rating - a.rating || a.title.localeCompare(b.title));
    else if (R.sort === "az") out = [...out].sort((a, b) => a.title.localeCompare(b.title));
    else out = [...out].sort((a, b) => (b.date || "").localeCompare(a.date || ""));
    return out;
  }

  // the phone: search, filter chips, and one card per recipe with time, servings and rating (Figma "Phone · Recipes")
  function phoneList(list) {
    const filters = [["all", "All"], ["quick", "Under 30 min"], ["top", "Rated 5★"]];
    const shown = list.filter((r) => (R.f === "quick" ? r.prep + r.cook > 0 && r.prep + r.cook < 30 : R.f === "top" ? r.rating === 5 : true));
    return el("div", { class: "rc-left ph-rc" },
      el("label", { class: "ph-search rc-search" }, icon("search"), search()),
      el("div", { class: "ph-chips dots" }, ...filters.map(([k, t]) => el("button", { class: `ph-chip${(R.f || "all") === k ? " on" : ""}`,
        "aria-pressed": String((R.f || "all") === k), onclick: () => { R.f = k; render(); } }, t))),
      ...(shown.length ? shown.map((r) => el("button", { class: "card ph-recipe", onclick: () => open(r.id) },
        photo(r, "ph-thumb rc-thumb", el("span", { class: "ph-thumb", "aria-hidden": "true" }, r.title.charAt(0).toUpperCase())),
        el("span", { class: "grow" }, el("b", {}, r.title),
          el("small", {}, [total(r), r.serves ? `serves ${r.serves}` : ""].filter(Boolean).join(" · ")),
          r.rating ? stars(r.rating) : el("small", {}, "Not rated")),
        icon("chev"))) : [el("p", { class: "ph-none" }, "Nothing matches.")]));
  }

  function listPane(list, cur) {
    if (Phone.active) return phoneList(list);
    const sorts = [["new", "Newest"], ["best", "Best rated"], ["az", "A to Z"]];
    return el("div", { class: "rc-left" },
      el("div", { class: "field rc-search" }, search()),
      el("div", { class: "chips rc-sorts" }, ...sorts.map(([k, t]) => el("button", { class: `chip ${R.sort === k ? "rc-on" : ""}`,
        "aria-pressed": String(R.sort === k), onclick: () => { R.sort = k; render(); } }, t))),
      el("section", { class: "card rc-list" }, ...(list.length ? list.map((r) => el("button", {
        class: `rc-row ${cur && cur.id === r.id ? "on" : ""}`, "aria-current": cur && cur.id === r.id ? "true" : null, onclick: () => open(r.id) },
        photo(r, "rc-row-img"),
        el("span", { class: "rc-row-t" }, r.title),
        el("span", { class: "rc-row-m" }, r.rating ? stars(r.rating) : el("small", { class: "rc-unrated" }, "Not rated"),
          el("small", {}, [total(r), r.serves ? `serves ${r.serves}` : ""].filter(Boolean).join(" · ")))))
        : [el("p", { class: "muted rc-none" }, "Nothing matches that search.")])));
  }

  function servingsBar(r) {
    const base = r.serves;
    const n = scale.id === r.id && scale.n ? scale.n : base || 1;
    const set = (v) => { scale.id = r.id; scale.n = Math.max(1, Math.min(24, v)); render(); };
    return el("div", { class: "rc-scale" },
      el("span", { class: "rc-scale-l" }, base ? "Servings" : "Batch"),
      el("div", { class: "rc-stepper" },
        el("button", { class: "icon", "aria-label": "Fewer servings", onclick: () => set(n - 1) }, "−"),
        el("b", { "aria-live": "polite" }, base ? String(n) : `×${n}`),
        el("button", { class: "icon", "aria-label": "More servings", onclick: () => set(n + 1) }, "+")),
      base ? el("div", { class: "chips rc-quick" }, ...[1, 2, 4, 6].map((v) =>
        el("button", { class: `chip ${n === v ? "rc-on" : ""}`, onclick: () => set(v) }, String(v)))) : null);
  }

  function detail(r) {
    if (scale.id !== r.id) { scale.id = r.id; scale.n = null; ticked.clear(); }
    const n = scale.n || r.serves || 1;
    const f = r.serves ? n / r.serves : n;
    const facts = [r.serves ? ["Serves", String(r.serves)] : null, r.prep ? ["Prep", fmtMin(r.prep)] : null,
      r.cook ? ["Cook", fmtMin(r.cook)] : null, r.prep && r.cook ? ["Total", total(r)] : null].filter(Boolean);
    const rateRow = el("div", { class: "rc-rate", role: "radiogroup", "aria-label": "Your rating" },
      ...[1, 2, 3, 4, 5].map((i) => el("button", { class: `rc-star ${i <= r.rating ? "on" : ""}`, role: "radio",
        "aria-checked": String(i === r.rating), "aria-label": `${i} star${i > 1 ? "s" : ""}`, onclick: () => rate(r, r.rating === i ? 0 : i) }, "★")),
      r.rating ? null : el("span", { class: "rc-hint" }, "Rate it after you've made it"));

    const ing = el("div", { class: "rc-ing" },
      el("div", { class: "rc-h" }, el("h3", {}, "Ingredients"), servingsBar(r)),
      r.addons.length ? el("div", { class: "rc-addons", role: "group", "aria-label": "Optional extras" },
        ...r.addons.map((a, ai) => addonButton(r, a, ai, f))) : null,
      ...(r.ingredients.length ? [...r.ingredients.map((g, gi) => ({ ...g, k: String(gi) })),
        ...activeAddons(r).map((a) => ({ group: `${a.name} (extra)`, items: a.items, k: `a${a.ai}` }))].map((g) => el("div", { class: "rc-group" },
        g.group ? el("h4", {}, g.group) : null,
        el("ul", {}, ...g.items.map(([q, name], ii) => {
          const key = `${g.k}:${ii}`, on = ticked.has(key);
          return el("li", { class: on ? "done" : "" }, el("button", { class: "rc-tick", "aria-pressed": String(on),
            onclick: () => { on ? ticked.delete(key) : ticked.add(key); render(); } },
            el("i", { "aria-hidden": "true" }),
            el("span", {}, q ? el("b", {}, scaleText(q, f)) : null, q ? " " : null, scaleText(name, f))));
        })))) : [el("p", { class: "muted" }, "No ingredients yet.")]),
      r.serve ? el("div", { class: "rc-group" }, el("h4", {}, "To serve"), el("p", { class: "rc-serve" }, r.serve)) : null);

    const steps = stepsWith(r);
    const method = el("div", { class: "rc-method" },
      el("div", { class: "rc-h" }, el("h3", {}, "Method"), steps.length ? el("span", { class: "muted" }, `${steps.length} steps`) : null),
      steps.length ? el("ol", {}, ...steps.map((x, i) => el("li", {}, el("span", { class: "rc-num" }, String(i + 1)),
        el("p", {}, x.extra ? el("small", { class: "rc-extra-tag" }, `${x.extra} (extra) · `) : null, x.text))))
        : el("p", { class: "muted" }, "No steps yet."));

    return el("section", { class: "card rc-detail", "data-key": `rc:${r.id}` },
      el("button", { class: "ghost sm rc-back", onclick: () => { R.sel = null; render(); window.scrollTo(0, 0); syncWake(); } }, "‹ All recipes"),
      photo(r, "rc-photo"),
      r.source.name || r.source.url ? el("p", { class: "caps rc-src" }, r.source.url
        ? el("a", { href: r.source.url, target: "_blank", rel: "noopener" }, (r.source.name || "Original recipe") + " ↗") : r.source.name) : null,
      el("h2", { class: "rc-title" }, r.title),
      rateRow,
      r.desc ? el("p", { class: "rc-desc" }, r.desc) : null,
      facts.length ? el("div", { class: "rc-facts" }, ...facts.map(([k, v]) => el("div", {}, el("span", {}, k), el("b", {}, v)))) : null,
      el("div", { class: "rc-body" }, ing, method));
  }

  function viewRecipes() {
    if (stale()) fetchFood();
    queueMicrotask(syncWake);
    const n = R.list ? R.list.length : 0;
    const h = Phone.active ? Phone.head("Recipes") : header("Recipes", R.list ? (n ? `${n} in your food log` : "Your food log is empty") : "Loading…");
    if (R.error && !R.list) return [h, el("section", { class: "card center" }, bubble("alert"), el("h2", {}, "Couldn't load your recipes"),
      el("p", {}, R.error), el("button", { class: "primary", onclick: () => { R.at = null; fetchFood(); } }, "Try again"))];
    if (!R.list) return [h, el("div", { class: "card skel", "aria-hidden": "true" }, el("i"), el("i"), el("i"))];
    if (!n) return [h, el("section", { class: "card" }, empty("dinner", "No recipes yet. Add them in the Food log on your PC."))];

    // the list, or one recipe using the whole page (a back button returns to the list)
    const cur = R.list.find((r) => r.id === R.sel) || null;
    if (cur) return [h, detail(cur)];
    R.sel = null;
    return [h, listPane(rows(), null)];
  }

  VIEWS.recipes = viewRecipes;
  // tapping Recipes while it is open goes back to the list
  document.addEventListener("tab-again", (e) => { if (e.detail === "recipes" && R.sel) { R.sel = null; render(); syncWake(); } });
})();
