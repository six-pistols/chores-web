// Food log of the PC app (pc_pages/food.py): dishes you cooked or ate, rated 1-5, each with a recipe laid out like
// a cookbook: source, servings and times on top, grouped ingredients (scaled to the servings you pick, ticked off
// while cooking) beside the numbered method. Replaced the Meal planner page. Drawing only; saving runs in Python.
"use strict";

(() => {
  const btn = (text, cls, onclick, label) => el("button", { class: cls, onclick, "aria-label": label || null }, text);
  const stars = (n) => el("span", { class: "fd-stars", role: "img", "aria-label": `${n} of 5 stars` },
    ...[1, 2, 3, 4, 5].map((i) => el("i", { class: i <= n ? "on" : "" }, "★")));
  const params = () => (PC.state.food && PC.state.food.params) || {};

  // ---- the form: a few fields, and the recipe as two text boxes (one line each; a heading line starts a group)
  const groupsText = (gs) => (gs || []).map((g) => [g.group ? g.group.toUpperCase() : null, ...(g.raw || g.items)]
    .filter((x) => x != null).join("\n")).join("\n\n");
  const addonsText = (as) => (as || []).map((a) => [a.name.toUpperCase(), ...(a.raw || []),
    a.step ? `Step${a.step_at ? " " + a.step_at : ""}: ${a.step}` : null].filter((x) => x != null).join("\n")).join("\n\n");
  function form(e) {
    const inp = (v, attrs = {}) => el("input", { type: "text", value: v == null ? "" : String(v), ...attrs });
    const title = inp(e ? e.title : "", { placeholder: "e.g.  Korean meatballs", maxlength: "120" });
    const date = el("input", { type: "date", value: e ? e.date : (PC.state.food?.data?.today || "") });
    const serves = inp(e ? e.serves : "", { inputmode: "numeric", placeholder: "4" });
    const prep = inp(e ? e.prep : "", { inputmode: "numeric", placeholder: "min" });
    const cook = inp(e ? e.cook : "", { inputmode: "numeric", placeholder: "min" });
    const srcName = inp(e ? e.source.name : "", { placeholder: "e.g.  Andy Cooks, Mom, ICA" });
    const srcUrl = inp(e ? e.source.url : "", { placeholder: "Link to the recipe (optional)" });
    const area = (v, rows, ph) => { const t = el("textarea", { rows: String(rows), placeholder: ph }); t.value = v || ""; return t; };
    const desc = area(e ? e.desc : "", 3, "How was it? What to change next time");
    const ing = area(e ? groupsText(e.ingredients) : "", 9, "One ingredient per line\n500 g beef mince\n3 garlic cloves\n\nSAUCE   ← a line in capitals starts a group\n80 ml soy sauce");
    const steps = area(e ? e.steps.join("\n") : "", 7, "One step per line (no need to number them)");
    const serve = inp(e ? e.serve : "", { placeholder: "e.g.  Rice, spring onion, sesame seeds" });
    const addons = area(e ? addonsText(e.addons) : "", 4, "Extras the recipe page can switch on, e.g.\nSHRIMP   ← a line in capitals names the extra\n400 g shell-on shrimp\nStep 7: Peel the shrimp and put them on top.");
    let rating = e ? e.rating : 0;
    const row = el("div", { class: "fd-pick", role: "radiogroup", "aria-label": "Rating" });
    const paint = () => row.replaceChildren(...[1, 2, 3, 4, 5].map((i) => el("button", {
      class: `fd-star ${i <= rating ? "on" : ""}`, role: "radio", "aria-checked": String(i === rating), "aria-label": `${i} star${i > 1 ? "s" : ""}`,
      onclick: () => { rating = rating === i ? 0 : i; paint(); } }, "★")));
    paint();
    const f = (label, node, cls = "") => el("label", { class: `field ${cls}` }, el("span", {}, label), node);
    const save = async () => {
      const out = await PC.act("food.save", { id: e ? e.id : "", title: title.value, date: date.value, rating, desc: desc.value,
        serves: serves.value, prep: prep.value, cook: cook.value, source_name: srcName.value, source_url: srcUrl.value,
        ingredients: ing.value.split("\n"), steps: steps.value.split("\n"), serve: serve.value, addons: addons.value.split("\n") });
      if (out && out.ok) { close(); if (out.id) select(out.id); }      // a new dish opens selected
    };
    title.addEventListener("keydown", (ev) => { if (ev.key === "Enter") save(); });
    const close = sheet(e ? "Edit recipe" : "Log food", "Only the title is needed. Fill in the rest when you have it.",
      f("Title", title),
      el("div", { class: "fd-grid3" }, el("div", { class: "field" }, el("span", {}, "Rating"), row), f("Date", date)),
      el("div", { class: "fd-grid3" }, f("Serves", serves), f("Prep", prep), f("Cook", cook)),
      el("div", { class: "fd-grid2" }, f("From", srcName), f("Link", srcUrl)),
      f("Ingredients", ing),
      f("Method", steps),
      f("To serve", serve),
      f("Optional extras (each gets an “Add …” button)", addons),
      f("Notes", desc),
      el("div", { class: "row end" },
        e ? btn("Delete", "ghost late fd-del", () => { close(); remove(e); }) : null,
        btn("Cancel", "ghost", () => close()), btn(e ? "Save" : "Add to log", "primary", save)));
    if (!e) setTimeout(() => title.focus(), 50);
  }
  const remove = (e) => confirmSheet(`Delete “${e.title}”?`, "It is removed from the food log for good.", "Delete",
    () => PC.act("food.delete", { id: e.id }));

  // one search box kept across redraws, so typing doesn't lose focus
  const search = (() => {
    const input = el("input", { type: "search", placeholder: "Search recipes", "aria-label": "Search the food log" });
    let t = null;
    input.addEventListener("input", () => {
      clearTimeout(t);
      t = setTimeout(async () => {
        await PC.reload("food", { ...params(), q: input.value });
        if (S.tab === "food") { render(); input.focus({ preventScroll: true }); }
      }, 200);
    });
    return () => input;
  })();
  const sortBy = async (sort) => { await PC.reload("food", { ...params(), sort }); if (S.tab === "food") render(); };
  const select = (id) => {
    const st = PC.state.food || (PC.state.food = {});
    st.params = { ...(st.params || {}), sel: id };
    render();
    const row = document.querySelector(`.fd-row[data-key="fd:${id}"]`);
    if (row) row.focus({ preventScroll: true });
  };

  // the list on the left: one compact row per dish; arrow keys move the selection
  function listRow(r, on, rows) {
    const move = (by) => { const i = rows.findIndex((x) => x.id === r.id) + by; if (rows[i]) select(rows[i].id); };
    return el("button", { class: `fd-row ${on ? "on" : ""}`, "data-key": `fd:${r.id}`, "aria-current": on ? "true" : null,
      onclick: () => select(r.id), ondblclick: () => form(r),
      onkeydown: (ev) => {
        if (ev.key === "ArrowDown") { ev.preventDefault(); move(1); }
        else if (ev.key === "ArrowUp") { ev.preventDefault(); move(-1); }
      } },
      el("span", { class: "fd-row-t" }, r.title),
      el("small", { class: "fd-row-s" }, [r.total_text, r.serves ? `serves ${r.serves}` : "", r.when].filter(Boolean).slice(0, 2).join(" · ")),
      r.rating ? stars(r.rating) : el("small", { class: "fd-unrated" }, "Not rated"));
  }

  // ---- scaling: every amount in the ingredient lines follows the servings you pick
  const FR = { "½": 0.5, "¼": 0.25, "¾": 0.75, "⅓": 1 / 3, "⅔": 2 / 3 };
  const NUM = /(\d+(?:[.,]\d+)?(?:\s*[½¼¾⅓⅔])?|[½¼¾⅓⅔])(\s*[–-]\s*(\d+(?:[.,]\d+)?))?/g;
  const toNum = (t) => { t = t.replace(",", ".").replace(/\s+/g, ""); const m = /^(\d*\.?\d*)([½¼¾⅓⅔]?)$/.exec(t);
    return m ? (Number(m[1] || 0) + (FR[m[2]] || 0)) : Number(t); };
  function fmtNum(x, unit) {
    const u = (unit || "").toLowerCase();
    if (["g", "ml"].includes(u)) return String(x >= 100 ? Math.round(x / 5) * 5 : x >= 10 ? Math.round(x) : String(Math.round(x * 2) / 2).replace(".", ","));
    if (["kg", "l", "dl", "cl", "cm"].includes(u)) return String(Math.round(x * 10) / 10).replace(".", ",");
    // counts and spoons: whole numbers or halves/quarters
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
  const scale = { id: null, n: null };                         // the servings picked for the open dish
  const ticked = new Set();                                    // ingredients ticked off while cooking (not saved)

  // ---- optional extras ("Add shrimp (400 g)"): switched on per dish on this screen, not saved
  const addOn = new Set();                                     // "<dish id>:<extra index>"
  const activeAddons = (r) => (r.addons || []).map((a, ai) => ({ ...a, ai })).filter((a) => addOn.has(`${r.id}:${a.ai}`));
  function addonButton(r, a, ai, f) {
    const key = `${r.id}:${ai}`, on = addOn.has(key);
    const amount = a.items.length === 1 && a.items[0][0] ? ` (${scaleText(a.items[0][0], f)})` : "";
    const what = a.name.toLowerCase();
    return el("button", { class: `ghost sm fd-addon ${on ? "on" : ""}`, "aria-pressed": String(on),
      onclick: () => { on ? addOn.delete(key) : addOn.add(key); render(); } },
      on ? `✓ ${a.name} added. Remove ${what}` : `+ Add ${what}${amount}`);
  }
  // the method with the switched-on extras' steps put in where they belong
  function stepsWith(r) {
    const out = r.steps.map((x) => ({ text: x, extra: null }));
    activeAddons(r).filter((a) => a.step).sort((x, y) => (y.step_at || 999) - (x.step_at || 999)).forEach((a) => {
      const at = a.step_at ? Math.min(a.step_at - 1, out.length) : out.length;
      out.splice(at, 0, { text: a.step, extra: a.name });
    });
    return out;
  }

  function servingsBar(r) {
    const base = r.serves || null;
    const n = scale.id === r.id && scale.n ? scale.n : base || 1;
    const set = (v) => { scale.id = r.id; scale.n = Math.max(1, Math.min(24, v)); render(); };
    return el("div", { class: "fd-scale" },
      el("span", { class: "fd-scale-l" }, base ? "Servings" : "Batch"),
      el("div", { class: "fd-stepper" },
        btn("−", "icon sm", () => set(n - 1), "Fewer servings"),
        el("b", { "aria-live": "polite" }, base ? String(n) : `×${n}`),
        btn("+", "icon sm", () => set(n + 1), "More servings")),
      base ? el("div", { class: "chips fd-scale-q" }, ...[1, 2, 4, 6].map((v) =>
        el("button", { class: `chip ${n === v ? "home-on" : ""}`, onclick: () => set(v) }, `${v}`))) : null,
      base && n !== base ? el("button", { class: "ghost sm fd-reset", onclick: () => set(base) }, `Back to ${base} servings`) : null);
  }

  // "Add to shopping": the ingredients you haven't ticked off go on the shopping list (names only, no amounts)
  async function toShopping(r) {
    const names = [];
    r.ingredients.forEach((g, gi) => g.items.forEach(([, name], ii) => { if (!ticked.has(`${gi}:${ii}`) && name.trim()) names.push(name.trim()); }));
    activeAddons(r).forEach((a) => a.items.forEach(([, name], ii) => { if (!ticked.has(`a${a.ai}:${ii}`) && name.trim()) names.push(name.trim()); }));
    if (!names.length) { toast("Everything is ticked off: nothing to add."); return; }
    await guard(async () => {
      for (const name of names.slice(0, -1)) await PC.post("act/home.shop_add", { name });
      await PC.act("home.shop_add", { name: names[names.length - 1] }, { quiet: true });
      toast(`${names.length} ingredient${names.length === 1 ? "" : "s"} added to the shopping list.`);
    });
  }

  // the dish's photo (a small copy in OneDrive\Chores\food_photos), loaded once with the page's token
  const photos = {};
  function photo(r) {
    if (!r.photo) return null;
    const img = el("img", { class: "fd-photo", alt: "", decoding: "async" });
    const show = (url) => { img.src = url; };
    if (photos[r.id]) show(photos[r.id]);
    else fetch(`/api/photos/${r.id}.jpg`, { headers: { "X-Chores-Token": document.querySelector('meta[name="chores-token"]')?.content || "" } })
      .then((res) => (res.ok ? res.blob() : null))
      .then((b) => { if (b) show(photos[r.id] = URL.createObjectURL(b)); else img.remove(); })
      .catch(() => img.remove());
    return img;
  }

  // the selected dish in full: title and facts on top, ingredients beside the method, notes last
  function detail(r) {
    if (!r) return el("section", { class: "card fd-detail fd-none" }, empty("dinner", "Pick a dish on the left to see it here."));
    if (scale.id !== r.id) { scale.id = r.id; scale.n = null; ticked.clear(); }
    const n = scale.n || r.serves || 1;
    const f = r.serves ? n / r.serves : n;
    const facts = [
      r.serves ? ["Serves", String(r.serves)] : null,
      r.prep_text ? ["Prep", r.prep_text] : null,
      r.cook_text ? ["Cook", r.cook_text] : null,
      r.prep && r.cook ? ["Total", r.total_text] : null,
    ].filter(Boolean);
    const rate = el("div", { class: "fd-rate", role: "radiogroup", "aria-label": "Your rating" }, ...[1, 2, 3, 4, 5].map((i) =>
      el("button", { class: `fd-star ${i <= r.rating ? "on" : ""}`, role: "radio", "aria-checked": String(i === r.rating),
        "aria-label": `${i} star${i > 1 ? "s" : ""}`, onclick: () => PC.act("food.rate", { id: r.id, rating: r.rating === i ? 0 : i }) }, "★")),
      r.rating ? null : el("span", { class: "fd-rate-hint" }, "Rate it after you've made it"));

    const ingredients = el("div", { class: "fd-ing" },
      el("div", { class: "fd-h" }, el("h3", {}, "Ingredients"), servingsBar(r)),
      r.addons && r.addons.length ? el("div", { class: "fd-addons", role: "group", "aria-label": "Optional extras" },
        ...r.addons.map((a, ai) => addonButton(r, a, ai, f))) : null,
      ...(r.ingredients.length ? [...r.ingredients.map((g, gi) => ({ ...g, k: String(gi) })),
        ...activeAddons(r).map((a) => ({ group: `${a.name} (extra)`, items: a.items, k: `a${a.ai}` }))].map((g) => el("div", { class: "fd-group" },
        g.group ? el("h4", {}, g.group) : null,
        el("ul", {}, ...g.items.map(([q, name], ii) => {
          const key = `${g.k}:${ii}`, on = ticked.has(key);
          return el("li", { class: on ? "done" : "" }, el("button", { class: "fd-tick", "aria-pressed": String(on),
            onclick: () => { on ? ticked.delete(key) : ticked.add(key); render(); } },
            el("i", { "aria-hidden": "true" }),
            el("span", {}, q ? el("b", {}, scaleText(q, f)) : null, q ? " " : null, scaleText(name, f))));
        })))) : [el("p", { class: "muted" }, "No ingredients yet. Edit the recipe to add them.")]),
      r.serve ? el("div", { class: "fd-group fd-serve" }, el("h4", {}, "To serve"), el("p", {}, r.serve)) : null);

    const steps = stepsWith(r);
    const method = el("div", { class: "fd-method" },
      el("div", { class: "fd-h" }, el("h3", {}, "Method"), steps.length ? el("span", { class: "fd-count" }, `${steps.length} steps`) : null),
      steps.length ? el("ol", {}, ...steps.map((x, i) => el("li", { class: x.extra ? "fd-extra" : "" }, el("span", { class: "fd-num" }, String(i + 1)),
        el("p", {}, x.extra ? el("small", { class: "fd-extra-tag" }, `${x.extra} (extra) · `) : null, x.text))))
        : el("p", { class: "muted" }, "No steps yet."));

    return el("section", { class: "card fd-detail", "data-key": `fdd:${r.id}` },
      photo(r),
      el("div", { class: "fd-d-top" },
        el("div", { class: "grow" },
          r.source.name || r.source.url ? el("p", { class: "caps fd-src" }, r.source.url
            ? el("a", { href: r.source.url, target: "_blank", rel: "noopener" }, (r.source.name || "Original recipe") + " ↗")
            : r.source.name) : null,
          el("h2", { class: "fd-d-title" }, r.title),
          rate,
          r.desc ? el("p", { class: "fd-d-desc" }, r.desc) : null),
        el("div", { class: "fd-d-acts" }, btn("Edit", "ghost sm", () => form(r)), btn("Delete", "ghost sm late", () => remove(r)))),
      r.ingredients.length ? el("div", { class: "fd-d-foot" }, btn("Add to shopping", "ghost", () => toShopping(r))) : null,
      facts.length ? el("div", { class: "fd-facts" }, ...facts.map(([k, v]) => el("div", {}, el("span", {}, k), el("b", {}, v)))) : null,
      el("div", { class: "fd-body" }, ingredients, method),
      el("p", { class: "fd-added muted" }, r.when ? `Logged ${r.when}` : ""));
  }

  PC.page({
    id: "food", title: "Food log", group: "Planning", order: 50, icon: "pot",
    load: (p) => PC.view("food.list", { sort: p.sort || "new", q: p.q || "" }),
    draw(d, p) {
      // Figma "PC · Food log": search plus one main action in the header, the dishes as cards, the open one beside them
      const h = FX.head("Food log", null, null, d.total ? el("div", { class: "field fd-search fd-hsearch" }, search()) : null,
        btn("+ Add recipe", "primary fd-new", () => form(null)));
      if (!d.total) return [h, el("section", { class: "card wide full fd-wrap" }, el("div", { class: "fd-empty" },
        el("section", { class: "card" }, empty("dinner", "Nothing logged yet. Press “Log food” after your next good (or bad) dinner."),
          el("div", { class: "row end" }, btn("+ Add recipe", "primary", () => form(null))))))];

      // the selection: kept in the page's params; the first row when it isn't there (deleted, filtered out)
      const cur = d.rows.find((r) => r.id === p.sel) || d.rows[0] || null;
      if (cur && p.sel !== cur.id) PC.state.food.params = { ...p, sel: cur.id };

      const sorts = [["new", "Newest"], ["best", "Best rated"], ["az", "A to Z"]];
      const list = el("section", { class: "card fd-list" }, ...(d.rows.length
        ? d.rows.map((r) => listRow(r, cur && r.id === cur.id, d.rows))
        : [el("p", { class: "muted fd-nomatch" }, "Nothing matches that search.")]));
      const left = el("div", { class: "fp fd-left" },
        el("div", { class: "fx-seg fd-sortseg" }, ...sorts.map(([k, t]) => el("button", { class: d.sort === k ? "on" : "",
          "aria-pressed": String(d.sort === k), onclick: () => sortBy(k) }, t))),
        list);
      const right = el("div", { class: "fp fd-right" }, detail(cur));
      return [h, el("section", { class: "card wide full fd-wrap" }, el("div", { class: "fd-split fgrid" }, left, right))];
    },
  });
})();
