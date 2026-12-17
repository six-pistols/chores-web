// Settings > "Rhythm GO friends" (pc_pages/friends.py): invite links, who has joined, and per friend: download their data,
// reset their sign-in, delete them and their data. Drawn by web/pc/settings.js (PCFriends.tile). Until the data server is
// deployed the tile only says so. The list is loaded in the background; codes are shown once, in a sheet, and never kept.
"use strict";

window.PCFriends = (() => {
  const FR = { data: null, at: 0, busy: false, timer: null };

  async function copyText(text, what) {
    try { await navigator.clipboard.writeText(text); } catch {
      const t = el("textarea", { style: "position:fixed;opacity:0" });
      t.value = text; document.body.append(t); t.select();
      try { document.execCommand("copy"); } finally { t.remove(); }
    }
    toast(`${what} copied.`);
  }

  async function load(refresh) {
    clearTimeout(FR.timer);
    FR.busy = true;
    try {
      FR.data = await PC.view("settings.friends", refresh ? { refresh: "1" } : {});
    } catch (e) {
      FR.data = { setup: true, loading: false, loaded: false, error: e.message || String(e), invites: [], friends: [] };
    }
    FR.busy = false;
    FR.at = Date.now();
    if (FR.data.loading) FR.timer = setTimeout(() => load(false), 1200);
    if (S.tab === "settings") render();
  }

  const b = (text, fn, cls = "ghost sm") => el("button", { class: cls, onclick: fn }, text);
  const closeRow = (close, ...more) => el("div", { class: "row end" }, ...more, b("Close", () => close(), "ghost"));

  // ---------------------------------------------------------------- invites
  function inviteSheet() {
    const label = el("input", { type: "text", maxlength: "30", "aria-label": "Who is it for? (nickname, only you see it)" });
    const days = el("input", { type: "number", min: "1", max: "60", value: "7", "aria-label": "Days the invite works" });
    let close;
    const make = async () => {
      const out = await PC.act("settings.friend_invite", { label: label.value, days: Number(days.value) }, { quiet: true });
      if (out && out.ok) { close(); invitedSheet(out); load(true); }
    };
    label.addEventListener("keydown", (e) => { if (e.key === "Enter") make(); });
    close = sheet("Invite a friend to Rhythm GO", "You get a link and a code. Each works once.",
      el("label", { class: "field" }, el("span", {}, "Who is it for? (nickname, only you see it)"), label),
      el("label", { class: "field" }, el("span", {}, "Days the invite works"), days),
      el("div", { class: "row end" }, b("Cancel", () => close(), "ghost"), b("Make the invite link", make, "primary")));
    setTimeout(() => label.focus(), 150);
  }
  function invitedSheet(out) {
    let close;
    close = sheet("Invite ready", `Send it straight to your friend. It works once and expires on ${out.expires}.`,
      el("p", { class: "fx-sub" }, "Invite link"),
      el("p", { class: "set-link" }, out.link),
      el("p", { class: "fx-sub" }, "Invite code (the link already contains it)"),
      el("p", { class: "set-code" }, out.code),
      el("p", { class: "fx-sub" }, "This is the only time the code is shown."),
      closeRow(close, b("Copy invite code", () => copyText(out.code, "Invite code")), b("Copy invite link", () => copyText(out.link, "Invite link"), "primary")));
  }

  // ---------------------------------------------------------------- one friend
  async function download(f) {
    let d;
    try { d = await PC.view("settings.friend_export", { id: f.id }); } catch (e) { toast(e.message || String(e)); return; }
    if (d.error) { toast(d.error); return; }
    const url = URL.createObjectURL(new Blob([JSON.stringify(d.data, null, 2)], { type: "application/json" }));
    const a = el("a", { href: url, download: d.filename });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    toast(`Saved ${d.filename} in your Downloads folder.`);
  }
  function reset(f) {
    confirmSheet(`Reset ${f.name}'s sign-in?`,
      "Their passkeys and signed-in devices are removed. They can only get back in with a new recovery code, which you see once and pass on to them.",
      "Reset their sign-in", async () => {
        const out = await PC.act("settings.friend_reset", { id: f.id }, { quiet: true });
        if (!out || !out.ok) return;
        load(true);
        let close;
        close = sheet(`New recovery code for ${f.name}`,
          "Give it to them privately. They type it under “Lost your phone? Use your recovery code”. It is shown only now.",
          el("p", { class: "set-code" }, out.recovery),
          closeRow(close, b("Copy recovery code", () => copyText(out.recovery, "Recovery code"), "primary")));
      });
  }
  function remove(f) {
    confirmSheet(`Delete ${f.name} and all their data?`,
      "Their account, passkeys, gym data and notes are removed from the server, and also from the backups saved on this PC and on the archive disk. This cannot be undone.",
      "Delete friend and their data", async () => { const out = await PC.act("settings.friend_delete", { id: f.id }); if (out && out.ok) load(true); });
  }

  // ---------------------------------------------------------------- the tile
  function tile(srow) {
    if (!FR.busy && (!FR.data || Date.now() - FR.at > 30000)) load(false);
    const d = FR.data;
    const kids = [];
    if (!d) kids.push(el("p", { class: "fx-sub" }, "Loading Rhythm GO friends…"));
    else if (!d.setup) kids.push(el("p", { class: "fx-sub" }, "Not set up yet: run deploy_rhythm_data.ps1"));
    else {
      kids.push(srow("people", "Invite a friend", "Makes a link and a code that work once and expire after 7 days (you can change that).",
        b("Make an invite link", inviteSheet, "primary sm")));
      if (d.error) kids.push(el("p", { class: "fx-sub" }, d.error));
      else if (d.loading && !d.loaded) kids.push(el("p", { class: "fx-sub" }, "Loading…"));
      for (const i of d.invites) {
        kids.push(srow("link", `Open invite: ${i.label}`, `Made on ${i.created}. ${i.expires}. Not used yet.`,
          b("Cancel this invite", () => PC.act("settings.friend_invite_cancel", { id: i.id }).then(() => load(true)))));
      }
      if (d.loaded && !d.friends.length) kids.push(el("p", { class: "fx-sub" }, "No friends have joined yet."));
      for (const f of d.friends) {
        const sub = [f.joined, f.opened, f.claude, f.delete_on, f.locked ? "Locked after wrong recovery codes: reset their sign-in to unlock" : ""].filter(Boolean).join(" · ");
        const r = srow("people", f.name, sub);
        if (f.locked || f.delete_on) r.classList.add("late");
        kids.push(r, el("div", { class: "row set-fr-act" },
          b("Download their data", () => download(f)), b("Reset their sign-in", () => reset(f)), b("Delete friend and their data", () => remove(f))));
      }
    }
    return FX.tile("set-t set-fr", "Rhythm GO friends", null, ...kids);
  }

  return { tile };
})();
