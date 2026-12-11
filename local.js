// On the PC: the same files as Cloud (cloud.js), read and written through the Chores background
// program (chores_service.pyw) on this computer. No Microsoft sign-in; same interface as Cloud.
// Every call carries the per-install token that the background program puts in this page only.
"use strict";

const LocalStore = (() => {
  class Conflict extends Error {}
  const url = (name) => "/api/files/" + encodeURIComponent(name);
  const token = () => document.querySelector('meta[name="chores-token"]')?.content || "";
  const down = () => new Error("The Rhythm background program isn't running. Start chores_service.pyw and try again.");

  async function call(name, opts = {}) {
    let res;
    try {
      res = await fetch(url(name), { cache: "no-store", ...opts,
        headers: { "X-Chores-Token": token(), ...(opts.headers || {}) } });
    } catch { throw down(); }
    if (res.status === 403) throw new Error("The Rhythm background program refused this page. Reload it.");
    return res;
  }

  // -> {text, etag}; text is null if the file does not exist yet
  async function read(name) {
    const res = await call(name);
    if (res.status === 404) return { text: null, etag: null };
    if (res.status === 503) throw new Error(`${name} is being synced right now. Try again in a moment`);
    if (!res.ok) throw new Error(`Could not read ${name} (${res.status})`);
    return res.json();
  }

  // Writes only if the file is unchanged since it was read (etag null: only if it doesn't exist yet), so the
  // web app never overwrites something the phone (through OneDrive) or the PC window saved a moment ago.
  async function write(name, text, etag) {
    const res = await call(name, { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, etag: etag || null }) });
    if (res.status === 412) throw new Conflict(name);
    if (res.status === 503) throw new Error(`${name} is being synced right now. Nothing was changed; try again in a moment`);
    if (res.status === 409) throw new Error(((await res.json().catch(() => ({}))).error || "Not saved") + ". Nothing was lost; see Settings › Backups");
    if (!res.ok) throw new Error(`Could not save ${name} (${res.status})`);
    return (await res.json()).etag;
  }

  async function readJSON(name, fallback) {
    const { text, etag } = await read(name);
    if (text != null && !text.trim()) throw new Error(`${name} is being synced right now. Nothing was changed; try again in a moment`);
    return { data: text ? JSON.parse(text) : fallback, etag };
  }

  async function update(name, fallback, mutate) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const { data, etag } = await readJSON(name, fallback);
      const result = mutate(data);
      try {
        await write(name, JSON.stringify(data, null, 2), etag);
        return { data, result };
      } catch (e) {
        if (!(e instanceof Conflict)) throw e;
      }
    }
    throw new Error("Something else kept changing " + name + ". Try again.");
  }

  async function appendLine(name, line) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const { text, etag } = await read(name);
      const body = (text || "").replace(/\s*$/, "\n") + line + "\n";
      try {
        return await write(name, body.replace(/^\n/, ""), etag);
      } catch (e) {
        if (!(e instanceof Conflict)) throw e;
      }
    }
    throw new Error("Could not add it, try again.");
  }

  return { readJSON, update, appendLine, local: true };
})();
