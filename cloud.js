// Microsoft sign-in (OAuth 2 authorization code + PKCE, no library) and OneDrive files via Microsoft Graph.
"use strict";

const Auth = (() => {
  const BASE = "https://login.microsoftonline.com/consumers/oauth2/v2.0";
  const SCOPES = "Files.ReadWrite offline_access openid profile";
  const PFX = (typeof CONFIG !== "undefined" && CONFIG.prefix) || "chores.";      // localStorage prefix (a second app on the same origin sets its own)
  const KEY = PFX + "tokens";
  const PKCE = PFX + "pkce";
  const redirectUri = () => location.origin + location.pathname;

  function b64url(bytes) {
    return btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }
  function random(n) {
    return b64url(crypto.getRandomValues(new Uint8Array(n)));
  }
  function load() {
    try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch { return null; }
  }
  function save(t) { localStorage.setItem(KEY, JSON.stringify(t)); }

  async function login() {
    const verifier = random(48);
    const state = random(16);
    const challenge = b64url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
    localStorage.setItem(PKCE, JSON.stringify({ verifier, state }));
    const q = new URLSearchParams({
      client_id: CONFIG.clientId, response_type: "code", redirect_uri: redirectUri(), scope: SCOPES,
      code_challenge: challenge, code_challenge_method: "S256", state, response_mode: "query",
    });
    location.assign(`${BASE}/authorize?${q}`);
    return new Promise(() => {}); // page is leaving
  }

  async function tokenRequest(params) {
    const res = await fetch(`${BASE}/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: CONFIG.clientId, scope: SCOPES, ...params }),
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error_description || body.error || "sign-in failed");
    const t = { access: body.access_token, refresh: body.refresh_token, exp: Date.now() + (body.expires_in - 120) * 1000 };
    save(t);
    return t;
  }

  // Call once at start: finishes a sign-in that just came back from Microsoft.
  async function handleRedirect() {
    const p = new URLSearchParams(location.search);
    if (!p.has("code") && !p.has("error")) return;
    history.replaceState(null, "", redirectUri());
    if (p.has("error")) throw new Error(p.get("error_description") || p.get("error"));
    const saved = JSON.parse(localStorage.getItem(PKCE) || "{}");
    localStorage.removeItem(PKCE);
    if (!saved.state || saved.state !== p.get("state")) throw new Error("Sign-in expired, please try again.");
    await tokenRequest({ grant_type: "authorization_code", code: p.get("code"), redirect_uri: redirectUri(),
      code_verifier: saved.verifier });
  }

  // A valid access token, refreshing it if needed; null if you need to sign in.
  // Several files load at once: they share one refresh instead of each asking Microsoft for a new token.
  let refreshing = null;
  async function token(force = false) {
    const t = load();
    if (!t) return null;
    if (!force && t.access && t.exp > Date.now()) return t.access;
    if (!t.refresh) return null;
    if (!refreshing) {
      refreshing = tokenRequest({ grant_type: "refresh_token", refresh_token: t.refresh })
        .then((n) => n.access, () => { localStorage.removeItem(KEY); return null; })
        .finally(() => { refreshing = null; });
    }
    return refreshing;
  }

  return {
    login, handleRedirect, token,
    signedIn: () => !!load(),
    logout() { localStorage.removeItem(KEY); },
  };
})();

const Cloud = (() => {
  const GRAPH = "https://graph.microsoft.com/v1.0";

  class Conflict extends Error {}

  async function graph(path, opts = {}, retried = false) {
    const tok = await Auth.token(retried);
    if (!tok) return Auth.login();
    // a weak signal can leave a request hanging for minutes: give up after 20 s (the caller keeps the change)
    const ac = new AbortController(), timer = setTimeout(() => ac.abort(), 20000);
    let res;
    try { res = await fetch(GRAPH + path, { ...opts, signal: ac.signal, headers: { Authorization: "Bearer " + tok, ...(opts.headers || {}) } }); }
    catch (e) { throw ac.signal.aborted ? new Error("OneDrive didn't answer") : e; }
    finally { clearTimeout(timer); }
    if (res.status === 401 && !retried) return graph(path, opts, true);
    return res;
  }

  const itemPath = (name) => `/me/drive/root:/${encodeURIComponent(CONFIG.folder)}/${encodeURIComponent(name)}`;

  // The last copy of each file (text + etag) stays on the phone, so the app opens on it at once, a file that
  // didn't change isn't downloaded again, and a save goes straight out without reading the file first.
  const PFX = (typeof CONFIG !== "undefined" && CONFIG.prefix) || "chores.";
  const CACHE = PFX + "file.";
  const cache = {
    get(name) { try { return JSON.parse(localStorage.getItem(CACHE + name)) || null; } catch { return null; } },
    set(name, text, etag) {
      try {
        // A copy that suddenly lost most of its content (the 11 Dec wipe) doesn't push out the last good one:
        // that stays under <prefix>prev.<name> so it can be put back.
        const old = this.get(name);
        if (old && old.text && old.text.length > 1500 && (!text || text.length < old.text.length * 0.5))
          localStorage.setItem(PFX + "prev." + name, JSON.stringify({ ...old, at: new Date().toISOString() }));
        localStorage.setItem(CACHE + name, JSON.stringify({ text, etag }));
      } catch { /* full: just don't keep it */ }
    },
  };

  // -> {text, etag}; text is null if the file does not exist yet
  async function read(name) {
    const meta = await graph(itemPath(name));
    if (meta.status === 404) {
      // Missing on OneDrive but this phone has had it: it's being swapped by a sync, not new. Never start it
      // over from defaults (11 Dec: that's how gym.json got wiped).
      const had = cache.get(name);
      if (had && had.text && had.text.trim()) throw new Error(`${name} is being synced right now. Nothing was changed; try again in a moment`);
      return { text: null, etag: null };
    }
    if (!meta.ok) throw new Error(`Could not read ${name} (${meta.status})`);
    const item = await meta.json();
    const kept = cache.get(name);
    if (kept && kept.etag && kept.etag === item.eTag && kept.text != null) return kept;
    const res = await fetch(item["@microsoft.graph.downloadUrl"], { cache: "no-store" });
    if (!res.ok) throw new Error(`Could not download ${name} (${res.status})`);
    const got = { text: await res.text(), etag: item.eTag };
    cache.set(name, got.text, got.etag);
    return got;
  }

  // Writes only if the file is unchanged since it was read (etag), so the phone never
  // overwrites something the PC saved a moment ago.
  async function write(name, text, etag) {
    const headers = { "Content-Type": "text/plain" };
    if (etag) headers["If-Match"] = etag;
    // no etag = creating the file: fail if it exists after all (then it's read and the change redone on it)
    const q = etag ? "" : "?@microsoft.graph.conflictBehavior=fail";
    const res = await graph(itemPath(name) + ":/content" + q, { method: "PUT", headers, body: text });
    if (res.status === 412 || res.status === 409) throw new Conflict(name);
    if (!res.ok) throw new Error(`Could not save ${name} (${res.status})`);
    const tag = (await res.json()).eTag;
    cache.set(name, text, tag);
    return tag;
  }

  async function readJSON(name, fallback) {
    const { text, etag } = await read(name);
    if (text != null && !text.trim()) throw new Error(`${name} is being synced right now. Nothing was changed; try again in a moment`);
    return { data: text ? JSON.parse(text) : fallback, etag };
  }

  // What this phone last saw of a file, without asking OneDrive; null if it has never loaded it.
  function cachedJSON(name, fallback) {
    const kept = cache.get(name);
    if (!kept || (kept.text != null && !kept.text.trim())) return null;
    try { return { data: kept.text ? JSON.parse(kept.text) : fallback, etag: kept.etag }; } catch { return null; }
  }

  // Change and write; on a clash with another device, read again and redo the change. The first try uses the
  // phone's last copy (one round trip instead of three); OneDrive refuses it if the file moved on since.
  async function update(name, fallback, mutate) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const kept = attempt === 0 ? cachedJSON(name, fallback) : null;
      const { data, etag } = kept || await readJSON(name, fallback);
      let result;
      try { result = mutate(data); } catch (e) {
        if (kept) continue;                 // the phone's copy may just be old: try again on a fresh read
        throw e;
      }
      try {
        await write(name, JSON.stringify(data, null, 2), etag);
        return { data, result };
      } catch (e) {
        if (!(e instanceof Conflict)) throw e;
      }
    }
    throw new Error("Another device kept changing " + name + ". Try again.");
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

  // A Food log photo (e.g. "food_photos/4d5d147b.jpg") -> an object URL, or null. Kept in the browser's cache
  // after the first download, so the tablet shows it offline and never downloads it twice.
  const photoURLs = {};
  async function photoURL(path) {
    if (!/^food_photos\/[0-9a-f]{8}\.jpg$/.test(path || "")) return null;
    if (photoURLs[path]) return photoURLs[path];
    const key = new Request("/onedrive-photo/" + path);
    const box = self.caches ? await caches.open("chores-photos").catch(() => null) : null;
    let blob = box ? await box.match(key).then((r) => (r ? r.blob() : null)).catch(() => null) : null;
    if (!blob) {
      const meta = await graph(`/me/drive/root:/${encodeURIComponent(CONFIG.folder)}/${path.split("/").map(encodeURIComponent).join("/")}`);
      if (!meta || !meta.ok) return null;
      const res = await fetch((await meta.json())["@microsoft.graph.downloadUrl"]);
      if (!res.ok) return null;
      blob = await res.blob();
      if (box) box.put(key, new Response(blob, { headers: { "Content-Type": "image/jpeg" } })).catch(() => {});
    }
    return (photoURLs[path] = URL.createObjectURL(blob));
  }

  return { readJSON, cachedJSON, update, appendLine, photoURL };
})();
