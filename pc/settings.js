// Settings in the full PC app (pc_pages/settings.py):
//  - (The gym routine, the last 30 days and the weight chart moved to the PC's own Gym page, web/pc/gym.js.)
//  - Settings (the one rail item at the bottom): the data buttons (Sync now, Check phone inbox, Open data folder;
//    pc_pages/data.py), then iPhone & calendar: the phone app link, the Outlook "Chores" calendar, and the iCal links this PC reads,
//    then "Rhythm GO friends" (web/pc/friends.js: invites, friends, reset, delete).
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

  // ---------------------------------------------------------------- iPhone & calendar
  let poll = null;
  function keepPolling(on) {
    clearTimeout(poll);
    poll = null;
    if (!on) return;
    poll = setTimeout(async () => {
      poll = null;
      if (S.tab !== "settings") return;
      await PC.reload("settings");
      if (S.tab === "settings") render();
    }, 2500);
  }

  // Figma "PC · Settings": only what you actually do, as grouped rows with one button each. The how-to steps and
  // the iCal link fields open in a sheet instead of sitting on the page.
  const SICON = {
    sync: '<path d="M20 11a8 8 0 1 0-2.3 6.4"/><path d="M20 4v7h-7"/>',
    inbox: '<path d="M3 13l2.5-8h13L21 13v6H3z"/><path d="M3 13h5l1.5 2.5h5L16 13h5"/>',
    folder: '<path d="M3 6.5A1.5 1.5 0 0 1 4.5 5H9l2 2.5h8.5A1.5 1.5 0 0 1 21 9v9.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5z"/>',
    phone: '<rect x="6.5" y="2.5" width="11" height="19" rx="2.5"/><path d="M11 18h2"/>',
    calendar: '<rect x="3" y="4" width="18" height="17" rx="2.5"/><path d="M3 10h18M8 2v4M16 2v4"/>',
    heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
    shield: '<path d="M12 3l7 3v5c0 4.5-3 8.3-7 10-4-1.7-7-5.5-7-10V6z"/><path d="M9 12l2 2 4-4"/>',
    people: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><path d="M16 5.2a3.2 3.2 0 0 1 0 5.6M18 14.3c1.8.8 3 2.6 3 4.7"/>',
    link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  };
  const sic = (name, on) => {
    const x = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    x.setAttribute("viewBox", "0 0 24 24"); x.setAttribute("class", `i set-ic ${on ? "on" : ""}`); x.setAttribute("aria-hidden", "true");
    x.innerHTML = SICON[name];
    return x;
  };
  const srow = (ic, title, sub, ...right) => el("div", { class: "fx-row set-r" }, sic(ic, ic === "sync"),
    el("div", { class: "grow" }, el("b", {}, title), sub ? el("small", {}, sub) : null), ...right.filter(Boolean));
  const stepsSheet = (title, sub, lines, ...extra) => {
    let close;
    close = sheet(title, sub, el("ol", { class: "set-steps" }, ...lines.map((x) => el("li", {}, x))), ...extra.filter(Boolean),
      el("div", { class: "row end" }, el("button", { class: "ghost", onclick: () => close() }, "Close")));
  };
  function feedSheet(f) {
    const input = el("input", { type: "url", placeholder: "https://… or webcal://…", value: f.url, "aria-label": f.title + " link" });
    let close;
    const save = async (url) => { const out = await PC.act("settings.set_url", { which: f.key, url }); if (out && out.ok) close(); };
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") save(input.value); });
    close = sheet(f.title, f.sub + " The link is kept on this PC and read every hour.",
      el("label", { class: "field" }, el("span", {}, "iCal link"), input),
      el("div", { class: "row end" },
        f.url ? el("button", { class: "ghost", onclick: () => save("") }, "Remove") : null,
        el("button", { class: "ghost", onclick: () => close() }, "Cancel"),
        el("button", { class: "primary", onclick: () => save(input.value) }, "Save")));
    setTimeout(() => input.focus(), 150);
  }

  // ---------------------------------------------------------------- data backups (chores_store.py)
  const stampTxt = (s) => {                        // "2026-12-11_204512_123" -> "Fri 11 Dec 20:45"
    const t = new Date(`${s.slice(0, 10)}T${s.slice(11, 13)}:${s.slice(13, 15)}:${s.slice(15, 17)}`);
    return t.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }) + " " + s.slice(11, 13) + ":" + s.slice(13, 15);
  };
  const FILE_NAMES = { "gym.json": "Gym (sessions, sets, weights)", "tasks.json": "Chores", "tickets.json": "Chore history",
    "food.json": "Food log", "shopping.json": "Shopping list", "coach.json": "Coach (goal, measurements)", "health.json": "Apple Health",
    "ui.json": "Settings", "meals.json": "Meal plan", "inbox.txt": "Phone inbox" };
  async function versionsSheet(name) {
    const d = await PC.view("settings.backup_list", { name });
    let close;
    const rows = d.versions.length ? d.versions.map((v) => el("div", { class: "fx-row set-r" },
      el("div", { class: "grow" }, el("b", {}, stampTxt(v.stamp) + (v.tag ? ` · ${v.tag.replace("-", " ")}` : "")), el("small", {}, v.what)),
      el("button", { class: "ghost sm", onclick: async () => {
        const out = await PC.act("settings.restore", { name, stamp: v.stamp });
        if (out && out.ok) close();
      } }, "Restore")))
      : [el("p", { class: "fx-sub" }, "No backups of this file yet.")];
    close = sheet(FILE_NAMES[name] || name, `Now: ${d.now}. Restoring keeps a copy of the current version too, so it can be undone the same way.`,
      el("div", { class: "set-versions", style: "max-height:55vh;overflow:auto" }, ...rows),
      el("div", { class: "row end" }, el("button", { class: "ghost", onclick: () => close() }, "Close")));
  }
  function backupsSheet(bk) {
    let close;
    close = sheet("Data backups", "A copy is kept before every change and every few minutes when the phone changes something. Everything from the last 2 days, then one per day for 90 days. Stored on this PC, outside OneDrive.",
      ...bk.files.map((f) => el("div", { class: "fx-row set-r" },
        el("div", { class: "grow" }, el("b", {}, FILE_NAMES[f.name] || f.name), el("small", {}, `${f.name} · ${f.count} versions`)),
        el("button", { class: "ghost sm", onclick: () => { close(); versionsSheet(f.name); } }, "Versions"))),
      el("p", { class: "set-link" }, bk.folder + (bk.mirror ? `\nDaily copy: ${bk.mirror}` : "")),
      el("div", { class: "row end" }, el("button", { class: "ghost", onclick: () => PC.act("settings.backup_now") }, "Back up now"),
        el("button", { class: "ghost", onclick: () => close() }, "Close")));
  }
  function backupRows(bk) {
    if (!bk) return [];
    const b = (text, fn) => el("button", { class: "ghost sm", onclick: fn }, text);
    const rows = [srow("shield", "Data backups", bk.newest ? `Last backup ${stampTxt(bk.newest)} · ${bk.total} versions kept` : "No backups yet",
      b("Restore…", () => backupsSheet(bk)))];
    for (const c of bk.conflicts || []) {
      const r = srow("shield", `OneDrive conflict copy: ${c.file}`, `Another version of ${c.of} from ${c.modified.replace("T", " ")}. The app doesn't read it; check it before deleting.`,
        b("Open folder", () => PC.act("data.folder", {}, { quiet: true })));
      r.classList.add("late");
      rows.push(r);
    }
    return rows;
  }

  function drawPhone(d) {
    keepPolling(d.starting || !!d.flow || d.busy || d.busy_feeds);
    const b = (text, fn, cls = "ghost sm") => el("button", { class: cls, onclick: fn }, text);
    const hhmm = S.loaded ? `${String(S.loaded.getHours()).padStart(2, "0")}:${String(S.loaded.getMinutes()).padStart(2, "0")}` : "";

    const sync = FX.tile("set-t", "Sync", null,
      srow("sync", hhmm ? `Last synced ${hhmm}` : "Sync", "OneDrive · Chores folder", b("Sync now", () => PC.act("data.sync"))),
      srow("inbox", "Phone inbox", "Things you added on the phone that haven't shown up here yet", b("Check", () => PC.act("data.inbox"))),
      srow("folder", "Data folder", "The files behind everything in this app", b("Open data folder", () => PC.act("data.folder", {}, { quiet: true }))),
      ...backupRows(d.backups));

    // the Outlook "Chores" calendar: one row, with the sign-in code under it while connecting
    const cal = [];
    if (!d.ready) cal.push(srow("calendar", "iPhone calendar", "Waiting for the one-time Microsoft app registration."));
    else if (d.flow) cal.push(srow("calendar", "iPhone calendar", "Enter this code on Microsoft's sign-in page, then come back here.",
      b("Open sign-in page", () => window.open(d.flow.verification_uri, "_blank", "noopener"), "primary sm"),
      b("Copy code", () => copyText(d.flow.user_code, "Code")), b("Cancel", () => PC.act("settings.outlook_cancel", {}, { quiet: true }))),
      el("p", { class: "set-code" }, d.flow.user_code));
    else if (d.starting) cal.push(srow("calendar", "iPhone calendar", "Getting a sign-in code from Microsoft…"));
    else if (d.connected) cal.push(srow("calendar", "iPhone calendar", d.error || d.status || "Chores and gym days in your Outlook “Chores” calendar",
      b("How to see it", () => stepsSheet("Chores in the iPhone Calendar", "Gym visits remind you an hour before. Only the “Chores” calendar is ever changed.",
        ["On your iPhone: Settings › Apps › Calendar › Calendar Accounts › Add Account › Outlook.com.",
          "Sign in, keep Calendars switched on. The “Chores” calendar appears in the Calendar app."])),
      b("Sync now", () => PC.act("settings.outlook_sync")), b("Disconnect", () => PC.act("settings.outlook_disconnect"))));
    else cal.push(srow("calendar", "iPhone calendar", d.error || "Chores and gym days in a separate “Chores” calendar in your Outlook.com account",
      b("Connect", () => PC.act("settings.outlook_connect"))));
    if (d.error && (d.connected || !d.flow)) cal[0].classList.add("late");

    // Apple Health: Health Auto Export on the iPhone posts to this PC over the home Wi-Fi (chores_health.py)
    const h = d.health;
    const whenTxt = (iso) => {
      const t = new Date(iso), now = new Date();
      const hm = `${String(t.getHours()).padStart(2, "0")}:${String(t.getMinutes()).padStart(2, "0")}`;
      return t.toDateString() === now.toDateString() ? `today ${hm}` : `${t.getDate()}/${t.getMonth() + 1} ${hm}`;
    };
    const healthRow = h ? srow("heart", "Apple Health",
      h.last ? `Last data ${whenTxt(h.last)} · ${h.days} days kept` : "Not connected yet · Health Auto Export on your iPhone",
      b(h.last ? "Setup" : "How to connect", () => stepsSheet("Apple Health → Rhythm",
        "Health Auto Export sends your weight, body fat and steps, and your Fitbit's sleep, resting pulse and breathing rate, to this PC when your iPhone is home on Wi-Fi and this PC is on. Each run sends yesterday and today, so a day away is caught up the next evening.",
        ["If you wear a Fitbit: in the Google Health app, open Connections › Apple Health and allow it to write sleep, resting heart rate, respiratory rate and steps. Then in Apple Health › Steps › Data Sources, drag Google Health above your iPhone.",
          "In Health Auto Export: Automations › + › REST API. Name it “Rhythm”.",
          "URL: paste the address below. Under HTTP Headers add one: key Authorization, value: paste the key below.",
          "Data Type: Health Metrics. Pick Weight & Body Mass, Body Fat Percentage, Step Count, Flights Climbed, Sleep Analysis, Resting Heart Rate and Respiratory Rate. The rest isn't used.",
          "Export Format JSON, Version 2, Date Range Default, Summarize Data on, Time Grouping Day. Sync Frequency every 1 hour. Turn on Enabled and tap Update.",
          "Tap Manual Sync once. If iOS asks to find devices on your local network, allow it. If Windows asks whether Python may use the network, allow Private networks."],
        el("p", { class: "set-link" }, h.url),
        el("div", { class: "row" }, b("Copy address", () => copyText(h.url, "Address")), b("Copy key", () => copyText("Bearer " + h.token, "Key"))))))
      : null;

    const phone = FX.tile("set-t", "iPhone & calendar", null,
      srow("phone", "Phone app", d.web_url.replace(/^https?:\/\//, "").replace(/\/$/, ""),
        b("How to add it", () => stepsSheet("Rhythm on your iPhone", "It uses the same OneDrive files as this PC, so ticking something off on the phone shows up here within a minute.",
          ["On your iPhone, open the link in Safari and sign in with your Microsoft account.", "Tap Share, then “Add to Home Screen”. Rhythm now has its own icon."],
          el("p", { class: "set-link" }, d.web_url))),
        b("Copy link", () => copyText(d.web_url, "Link"))),
      ...cal,
      healthRow,
      ...d.feeds.map((f) => srow("link", f.title, f.url ? (f.note || "Connected · read every hour") : "No link yet",
        f.url ? b("Copy link", () => copyText(f.url, "Link")) : null, b(f.url ? "Change" : "Add link", () => feedSheet(f)))));

    const friends = window.PCFriends ? PCFriends.tile(srow) : null;

    const v = (/[?&]v=([\d.]+)/.exec(document.querySelector('link[rel="stylesheet"]')?.href || "") || [])[1];
    const about = FX.tile("set-about", "About", null, el("b", { class: "set-name" }, v ? `Rhythm ${v}` : "Rhythm"), el("p", { class: "fx-sub" }, "Charcoal & mint · dark"));
    const go = (title, fn) => el("button", { class: "set-go", onclick: fn }, el("span", { class: "grow" }, title), el("span", { class: "set-chev", "aria-hidden": "true" }, "›"));
    const more = FX.tile("set-more", "More", null,
      PC.pages.recurring ? go("Manage recurring tasks", () => PC.open("recurring", { from: "settings" })) : null,
      go("Your gym routine", () => PC.go("gym-plan")));
    return [FX.head("Settings"), FX.page("setg", el("div", { class: "set-col" }, sync, phone, friends), el("div", { class: "set-col" }, about, more))];
  }

  PC.page({ id: "settings", title: "Settings", group: "Settings", order: 90, icon: "gear",
    load: async () => {
      const [d, backups] = await Promise.all([PC.view("settings.phone"), PC.view("settings.backups").catch(() => null)]);
      return { ...d, backups };
    }, draw: drawPhone });
})();
