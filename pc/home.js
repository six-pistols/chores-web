// Home pages of the PC app (pc_pages/home.py): the Shopping page's quick-add shelves and rotation (added
// under the phone's own Shop list). The Meal planner page was replaced by the Food log (web/pc/food.js) and the
// dashboard's "cook for 2 or 1" strip. Drawing only; the rules run in Python.
"use strict";

(() => {
  const btn = (text, cls, onclick, label) => el("button", { class: cls, onclick, "aria-label": label || null }, text);
  const stop = (fn) => (e) => { e.stopPropagation(); fn(); };
  const say = (text) => el("p", { class: "sub home-empty" }, text);

  // ---------------------------------------------------------------- shopping: quick add + rotation
  // The Shop tab draws synchronously from S.shop; this part needs Python (shelves, due dates), so it is
  // fetched after each load or change of the list and the tab redrawn when it arrives.
  const shop = { data: null, key: null, busy: false, shelf: "Often" };
  const shopKey = () => JSON.stringify([S.loaded && S.loaded.getTime(), shop.shelf,
    S.shop.items.map((i) => [i.id, !!i.done, i.source || ""]), (S.shop.rotation || []).length]);
  async function fetchShop() {
    if (shop.busy) return;
    shop.busy = true;
    try {
      for (;;) {
        // the phone's own ticks and adds are saved in the background: let them land first
        if (typeof shopQueue !== "undefined") await shopQueue;
        const key = shopKey();
        shop.data = await PC.view("home.shop", { shelf: shop.shelf });
        shop.key = key;
        shop.error = null;
        if (key === shopKey()) break;
      }
    } catch (e) { shop.error = e.message || String(e); shop.key = shopKey(); }
    finally { shop.busy = false; }
    if (S.tab === "shop") render();
  }
  const addItem = (name) => PC.act("home.shop_add", { name });

  function rotForm(r) {
    const name = el("input", { type: "text", value: r ? r.name : "", placeholder: "e.g.  Cat food" });
    const note = el("input", { type: "text", value: r ? r.note : "", placeholder: "Optional: brand, size, which store" });
    const n = el("input", { type: "number", min: "1", step: "1", value: String(r ? r.n : 3), "aria-label": "How many" });
    const unit = el("select", { "aria-label": "Days or weeks" },
      el("option", { value: "days" }, "days"), el("option", { value: "weeks" }, "weeks"));
    unit.value = r ? r.unit : "weeks";
    let now = false;
    const nowRow = el("div", { class: "tog-grid home-two" });
    const paintNow = () => nowRow.replaceChildren(...[[false, "Have enough for now"], [true, "Need it now"]].map(([v, t]) =>
      el("button", { class: `tog ${now === v ? "on" : ""}`, "aria-pressed": String(now === v), onclick: () => { now = v; paintNow(); } }, t)));
    paintNow();
    const save = async () => {
      const out = await PC.act("home.rot_save", { id: r ? r.id : "", name: name.value, note: note.value, every: n.value, unit: unit.value, now });
      if (out && out.ok) close();
    };
    for (const i of [name, note, n]) i.addEventListener("keydown", (e) => { if (e.key === "Enter") save(); });
    const close = sheet(r ? "Edit rotation item" : "New rotation item",
      "It puts itself on the shopping list when it is time, counted from when you last bought it.",
      el("label", { class: "field" }, el("span", {}, "Item"), name),
      el("label", { class: "field" }, el("span", {}, "Note"), note),
      el("div", { class: "field" }, el("span", {}, "Buy every"), el("div", { class: "home-every" }, n, unit)),
      r ? null : el("div", { class: "field" }, el("span", {}, "Right now"), nowRow),
      el("div", { class: "row end" }, btn("Cancel", "ghost", () => close()), btn(r ? "Save" : "Add item", "primary", save)));
    if (!r) setTimeout(() => name.focus(), 50);
  }
  const rotDelete = (r) => confirmSheet(`Delete “${r.name}” from the rotation?`,
    "It stops coming back on the list. If it is on the list now, it stays there as a normal item.", "Delete",
    () => PC.act("home.rot_delete", { id: r.id }));

  // type-ahead over your own items and the whole catalogue (the phone's box only knows the staples).
  // One input kept across redraws, so typing and adding several things in a row keeps the focus.
  const search = (() => {
    const input = el("input", { type: "text", placeholder: "Search the catalogue  ·  Tab takes the first suggestion", "aria-label": "Search things to buy" });
    const hits = el("div", { class: "chips" });
    const box = el("div", { class: "field home-search" }, input);
    let names = [], seq = 0, keep = false;
    const show = async () => {
      const my = ++seq, q = input.value;
      const out = q.trim() ? await PC.view("home.suggest", { text: q }).catch(() => ({ names: [] })) : { names: [] };
      if (my !== seq) return;
      names = out.names;
      hits.replaceChildren(...names.map((n) => el("button", { class: "chip", onclick: () => take(n) }, "+ " + n)));
    };
    const take = (n) => {
      input.value = ""; show(); keep = true;
      addItem(n).finally(() => setTimeout(() => { keep = false; }, 1500));
    };
    input.addEventListener("input", show);
    input.addEventListener("keydown", (e) => {
      if (e.key === "Tab" && names.length && input.value.trim()) { e.preventDefault(); take(names[0]); }
      if (e.key === "Enter" && input.value.trim()) take(input.value.trim());
    });
    return () => {
      if (keep || document.activeElement === input) setTimeout(() => input.focus({ preventScroll: true }), 0);
      return [box, hits];
    };
  })();

  PC.extend("shop", () => {
    if (shop.key !== shopKey()) fetchShop();
    const d = shop.data;
    if (!d) return shop.error ? [section("Rotation"), el("section", { class: "card" }, say("Couldn't load: " + shop.error))] : [];
    const shelf = el("div", { class: "chips" }, ...d.shelves.map((c) =>
      el("button", { class: `chip ${c === d.shelf ? "home-on" : ""}`, "aria-pressed": String(c === d.shelf),
        onclick: () => { shop.shelf = c; fetchShop(); } }, c)));
    const quick = d.quick.length
      ? el("div", { class: "chips" }, ...d.quick.map((n) => el("button", { class: "chip", onclick: () => addItem(n) }, "+ " + n)))
      : say("Everything on this shelf is already on the list.");
    const out = [section("Quick add"), el("section", { class: "card" }, ...search(), el("hr", { class: "home-line" }), shelf,
      el("hr", { class: "home-line" }), quick)];

    out.push(section("Rotation", el("button", { class: "sm home-push", onclick: () => rotForm(null) }, "+ Rotation item")));
    if (!d.rotation.length) {
      out.push(el("section", { class: "card" }, say("Nothing here yet. Add things like cat food or litter with “Rotation item”: they put themselves on the list when it is time.")));
    } else {
      out.push(el("section", { class: "card wide" }, el("table", { class: "pc-table home-squeeze" },
        el("thead", {}, el("tr", {}, el("th", {}, "Item"), el("th", {}, "Buy"), el("th", {}, "Next"), el("th", {}))),
        el("tbody", {}, ...d.rotation.map((r) => el("tr", { class: "click", onclick: () => rotForm(r) },
          el("td", {}, el("b", {}, r.name), r.note ? el("small", {}, r.note) : null,
            el("small", { class: "home-narrow" }, `${r.every} · ${r.on_list ? r.next : "next " + r.next}`)),
          el("td", { class: "num" }, r.every),
          el("td", { class: "num" }, r.on_list ? el("span", { class: "tag accent" }, r.next) : r.next),
          el("td", { class: "home-acts" },
            btn("Edit", "sm ghost", stop(() => rotForm(r))),
            btn("Delete", "sm ghost late", stop(() => rotDelete(r)), `Delete ${r.name}`))))))));
    }
    return out;
  });
})();
