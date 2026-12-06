// Food log of the PC app (pc_pages/food.py): what you cooked or ate, with a title, a description, a 1-5 star
// rating and a short recipe. Replaced the Meal planner page. Drawing only; saving runs in Python.
"use strict";

(() => {
  const btn = (text, cls, onclick, label) => el("button", { class: cls, onclick, "aria-label": label || null }, text);
  const stars = (n) => el("span", { class: "fd-stars", role: "img", "aria-label": `${n} of 5 stars` },
    ...[1, 2, 3, 4, 5].map((i) => el("i", { class: i <= n ? "on" : "" }, "★")));
  const params = () => (PC.state.food && PC.state.food.params) || {};

  function form(e) {
    const title = el("input", { type: "text", value: e ? e.title : "", placeholder: "e.g.  Chicken curry", maxlength: "120" });
    const desc = el("textarea", { rows: "3", placeholder: "How was it? Where from, who made it, what to change next time" });
    desc.value = e ? e.desc : "";
    const date = el("input", { type: "date", value: e ? e.date : (PC.state.food?.data?.today || "") });
    let rating = e ? e.rating : 0;
    const row = el("div", { class: "fd-pick", role: "radiogroup", "aria-label": "Rating" });
    const paint = () => row.replaceChildren(...[1, 2, 3, 4, 5].map((i) => el("button", {
      class: `fd-star ${i <= rating ? "on" : ""}`, role: "radio", "aria-checked": String(i === rating), "aria-label": `${i} star${i > 1 ? "s" : ""}`,
      onclick: () => { rating = i; paint(); } }, "★")));
    paint();

    // the recipe: one line per step or ingredient, added with Enter
    const lines = e ? [...e.recipe] : [];
    const list = el("ol", { class: "fd-lines" });
    const add = el("input", { type: "text", placeholder: "Add a line and press Enter  ·  e.g.  2 dl cream" });
    const paintLines = () => list.replaceChildren(...lines.map((t, i) => el("li", {}, el("span", {}, t),
      btn("×", "icon sm ghost", () => { lines.splice(i, 1); paintLines(); }, `Remove ${t}`))));
    paintLines();
    const push = () => { const t = add.value.trim(); if (t) { lines.push(t); add.value = ""; paintLines(); } };
    add.addEventListener("keydown", (ev) => { if (ev.key === "Enter") { ev.preventDefault(); push(); } });

    const save = async () => {
      push();
      const out = await PC.act("food.save", { id: e ? e.id : "", title: title.value, desc: desc.value, rating, recipe: lines, date: date.value });
      if (out && out.ok) { close(); if (out.id) select(out.id); }      // a new dish opens selected
    };
    title.addEventListener("keydown", (ev) => { if (ev.key === "Enter") save(); });
    const close = sheet(e ? "Edit food" : "Log food", "Keep the good ones, remember the bad ones.",
      el("label", { class: "field" }, el("span", {}, "Title"), title),
      el("div", { class: "fd-two" },
        el("div", { class: "field" }, el("span", {}, "Rating"), row),
        el("label", { class: "field" }, el("span", {}, "Date"), date)),
      el("label", { class: "field" }, el("span", {}, "Description"), desc),
      el("div", { class: "field" }, el("span", {}, "Short recipe"), list, add),
      el("div", { class: "row end" },
        e ? btn("Delete", "ghost late fd-del", () => { close(); remove(e); }) : null,
        btn("Cancel", "ghost", () => close()), btn(e ? "Save" : "Add to log", "primary", save)));
    if (!e) setTimeout(() => title.focus(), 50);
  }
  const remove = (e) => confirmSheet(`Delete “${e.title}”?`, "It is removed from the food log for good.", "Delete",
    () => PC.act("food.delete", { id: e.id }));

  // one search box kept across redraws, so typing doesn't lose focus
  const search = (() => {
    const input = el("input", { type: "search", placeholder: "Search titles, notes and recipes", "aria-label": "Search the food log" });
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
      el("span", { class: "fd-row-m" }, stars(r.rating), r.when ? el("small", {}, r.when) : null));
  }

  // the selected dish in full
  function detail(r) {
    if (!r) return el("section", { class: "card fd-detail fd-none" }, empty("dinner", "Pick a dish on the left to see it here."));
    return el("section", { class: "card fd-detail", "data-key": `fdd:${r.id}` },
      el("div", { class: "fd-d-top" },
        el("div", { class: "grow" },
          el("h2", { class: "fd-d-title" }, r.title),
          el("div", { class: "fd-meta" }, stars(r.rating), r.when ? el("span", {}, r.when) : null)),
        el("div", { class: "fd-d-acts" },
          btn("Edit", "ghost sm", () => form(r)),
          btn("Delete", "ghost sm late", () => remove(r)))),
      el("div", { class: "fd-d-sec" }, el("p", { class: "caps" }, "Notes"),
        r.desc ? el("p", { class: "fd-d-desc" }, r.desc) : el("p", { class: "muted" }, "No notes. Edit it to add how it was.")),
      el("div", { class: "fd-d-sec" }, el("p", { class: "caps" }, "Recipe"),
        r.recipe.length ? el("ol", { class: "fd-d-recipe" }, ...r.recipe.map((x) => el("li", {}, el("span", {}, x))))
          : el("p", { class: "muted" }, "No recipe yet.")));
  }

  PC.page({
    id: "food", title: "Food log", group: "Planning", order: 50, icon: "pot",
    load: (p) => PC.view("food.list", { sort: p.sort || "new", q: p.q || "" }),
    draw(d, p) {
      const sub = d.total ? `${d.total} logged · ${d.avg.toFixed(1)} ★ on average` : "Dishes you made or ate, rated";
      const h = header("Food log", sub);
      h.classList.add("ch-head");
      h.insertBefore(btn("+ Log food", "primary sm fd-new", () => form(null)), h.querySelector("button.icon"));
      if (!d.total) return [h, el("section", { class: "card wide full fd-wrap" }, el("div", { class: "fd-empty" },
        el("section", { class: "card" }, empty("dinner", "Nothing logged yet. Press “Log food” after your next good (or bad) dinner."),
          el("div", { class: "row end" }, btn("+ Log food", "primary", () => form(null))))))];

      // the selection: kept in the page's params; the first row when it isn't there (deleted, filtered out)
      const cur = d.rows.find((r) => r.id === p.sel) || d.rows[0] || null;
      if (cur && p.sel !== cur.id) PC.state.food.params = { ...p, sel: cur.id };

      const sorts = [["new", "Newest"], ["best", "Best rated"], ["az", "A to Z"]];
      const list = el("section", { class: "card fd-list" }, ...(d.rows.length
        ? d.rows.map((r) => listRow(r, cur && r.id === cur.id, d.rows))
        : [el("p", { class: "muted fd-nomatch" }, "Nothing matches that search.")]));
      const left = el("div", { class: "fp fd-left" },
        el("div", { class: "fd-tools" },
          el("div", { class: "field fd-search" }, search()),
          el("div", { class: "chips fd-sorts" }, ...sorts.map(([k, t]) => el("button", { class: `chip ${d.sort === k ? "home-on" : ""}`,
            "aria-pressed": String(d.sort === k), onclick: () => sortBy(k) }, t)))),
        list);
      const right = el("div", { class: "fp fd-right" }, detail(cur));
      return [h, el("section", { class: "card wide full fd-wrap" }, el("div", { class: "fd-split fgrid" }, left, right))];
    },
  });
})();
