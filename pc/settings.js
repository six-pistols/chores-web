// Settings in the full PC app (pc_pages/settings.py):
//  - (The gym routine, the last 30 days and the weight chart moved to the PC's own Gym page, web/pc/gym.js.)
//  - Settings (the one rail item at the bottom): the data buttons (Sync now, Check phone inbox, Open data folder;
//    pc_pages/data.py), then iPhone & calendar: the phone app link, the Outlook "Chores" calendar, and the iCal links this PC reads.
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

  function drawPhone(d) {
    keepPolling(d.starting || !!d.flow || d.busy || d.busy_feeds);
    const steps = (lines) => el("ol", { class: "set-steps" }, ...lines.map((x) => el("li", {}, x)));
    const out = [header("Settings", "Your data, and your chores and gym days on your phone")];

    out.push(section("Data"));
    out.push(el("section", { class: "card" },
      el("p", { class: "hint" }, "For when something you did on the phone hasn't shown up here yet."),
      el("div", { class: "row set-btns" },
        el("button", { class: "ghost sm", onclick: () => PC.act("data.sync") }, "Sync now"),
        el("button", { class: "ghost sm", onclick: () => PC.act("data.inbox") }, "Check phone inbox"),
        el("button", { class: "ghost sm", onclick: () => PC.act("data.folder", {}, { quiet: true }) }, "Open data folder"))));

    out.push(section("Phone app"));
    out.push(el("section", { class: "card" },
      el("p", { class: "hint" }, "Today's chores, gym days and quick add. It uses the same OneDrive files as this PC, "
        + "so ticking something off on the phone shows up here within a minute."),
      steps(["On your iPhone, open the link below in Safari and sign in with your Microsoft account.",
        "Tap Share, then “Add to Home Screen”. Chores now has its own icon."]),
      el("p", { class: "set-link" }, d.web_url),
      el("div", { class: "row set-btns" },
        el("button", { class: "ghost sm", onclick: () => copyText(d.web_url, "Link") }, "Copy link"),
        el("button", { class: "ghost sm", onclick: () => window.open(d.web_url, "_blank", "noopener") }, "Open in browser"))));

    const cal = el("section", { class: "card" },
      el("p", { class: "hint" }, "Chores and gym days in a separate “Chores” calendar in your Outlook.com account. "
        + "Gym visits remind you an hour before. Only that calendar is ever changed."));
    const err = d.error ? el("p", { class: "late set-msg" }, d.error) : null;
    if (!d.ready) cal.append(el("p", { class: "set-msg warn" }, "Waiting for the one-time Microsoft app registration."));
    else if (d.flow) {
      cal.append(el("p", {}, "Enter this code on Microsoft's sign-in page:"),
        el("p", { class: "set-code" }, d.flow.user_code),
        el("p", { class: "hint" }, "Waiting for you to finish signing in…"),
        el("div", { class: "row set-btns" },
          el("button", { class: "primary sm", onclick: () => window.open(d.flow.verification_uri, "_blank", "noopener") }, "Open sign-in page"),
          el("button", { class: "ghost sm", onclick: () => copyText(d.flow.user_code, "Code") }, "Copy code"),
          el("button", { class: "ghost sm", onclick: () => PC.act("settings.outlook_cancel", {}, { quiet: true }) }, "Cancel")));
    } else if (d.starting) cal.append(el("p", { class: "hint" }, "Getting a sign-in code from Microsoft…"));
    else if (d.connected) {
      cal.append(...[el("p", { class: "set-msg ok" }, d.status), err].filter(Boolean),
        steps(["On your iPhone: Settings › Apps › Calendar › Calendar Accounts › Add Account › Outlook.com.",
          "Sign in, keep Calendars switched on. The “Chores” calendar appears in the Calendar app."]),
        el("div", { class: "row set-btns" },
          el("button", { class: "ghost sm", onclick: () => PC.act("settings.outlook_sync") }, "Sync now"),
          el("button", { class: "ghost sm", onclick: () => PC.act("settings.outlook_disconnect") }, "Disconnect")));
    } else cal.append(...[err].filter(Boolean), el("div", { class: "row set-btns" },
      el("button", { class: "primary sm", onclick: () => PC.act("settings.outlook_connect") }, "Connect Outlook calendar")));
    out.push(section("iPhone Calendar"), cal);

    out.push(section("Calendars this PC reads"));
    for (const f of d.feeds) {
      const input = el("input", { type: "url", placeholder: "https://… or webcal://…", value: f.url, "aria-label": f.title + " link" });
      const save = () => PC.act("settings.set_url", { which: f.key, url: input.value });
      input.addEventListener("keydown", (e) => { if (e.key === "Enter") save(); });
      out.push(el("section", { class: "card" },
        el("h3", { class: "set-h" }, f.title), el("p", { class: "hint" }, f.sub),
        el("label", { class: "field" }, el("span", {}, "iCal link"), input),
        el("div", { class: "row set-btns" },
          el("button", { class: "primary sm", onclick: save }, "Save"),
          f.url ? el("button", { class: "ghost sm", onclick: () => copyText(f.url, "Link") }, "Copy") : null,
          f.url ? el("button", { class: "ghost sm", onclick: () => PC.act("settings.set_url", { which: f.key, url: "" }) }, "Remove") : null,
          f.note ? el("span", { class: "set-aside" }, f.note) : null)));
    }
    out.push(el("p", { class: "note" }, "The links are kept on this PC (ui.json in the Chores folder) and read every hour."));
    return out;
  }

  PC.page({ id: "settings", title: "Settings", group: "Settings", order: 90, icon: "gear",
    load: () => PC.view("settings.phone"), draw: drawPhone });
})();
