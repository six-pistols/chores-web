// Rhythm's own data server (Cloudflare Worker, "rhythm-data"): passkey sign-in, recovery code, consents and the documents
// (gym, coach, ...). Shared by Rhythm GO and later the owner's Rhythm. Global: RD. Needs CONFIG.data.url (the server's address) and
// CONFIG.prefix (localStorage prefix; Rhythm GO "rgym.").
//
// Keys (localStorage, all under the prefix): rd.token, rd.user, rd.doc.<name> = {version, data}. The gym write queue (gym-ui.js) is
// <prefix>pending.gym. sessionStorage <prefix>rd.recovery keeps a new recovery code only until the person says it is saved.
//
// RD.store has the same three functions as Cloud (cloud.js): readJSON, cachedJSON, update. A file name maps to a document
// name ("gym.json" -> "gym"). The etag is the document's version number as text (null while the document does not exist).
// A save that finds the document changed elsewhere (409) redoes the change on the copy the server sends back, up to 3 tries.
// Errors are plain English and carry .code and .status. A refused save (4xx other than 401 and 429) is marked .fromOp so the
// gym queue drops that one change instead of retrying it for ever.
"use strict";

const RD = (() => {
  const PFX = (typeof CONFIG !== "undefined" && CONFIG.prefix) || "chores.";
  const K = { notice: PFX + "rd.notice", token: PFX + "rd.token", user: PFX + "rd.user", doc: PFX + "rd.doc.", recovery: PFX + "rd.recovery", controller: PFX + "rd.controller" };
  const TIMEOUT = 20000;
  const KEEP_ON_CLEAR = new Set([PFX + "restAlert", PFX + "restVia"]);   // phone settings, not the person's data
  const base = () => String((typeof CONFIG !== "undefined" && CONFIG.data && CONFIG.data.url) || "").replace(/\/+$/, "");
  const ls = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch { /* storage full or private mode */ } },
    del(k) { try { localStorage.removeItem(k); } catch { /* nothing to remove */ } },
  };
  const parse = (t) => { try { return JSON.parse(t); } catch { return null; } };
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const noticeNow = () => (typeof Privacy !== "undefined" && Privacy.NOTICE_VERSION) || null;

  // ---------------------------------------------------------------- errors
  function fail(message, code, status, extra) {
    const e = new Error(message);
    e.code = code || "error"; e.status = status || 0;
    if (extra) e.data = extra;
    return e;
  }
  const token = () => ls.get(K.token);
  // The owner's name and contact email for the privacy note. They come from the server (after a valid invite code, or with /v1/me), never from the app files.
  let controllerNow = null;
  const cleanController = (c) => (c && typeof c === "object" ? { name: String(c.name || ""), email: String(c.email || "") } : null);
  function setController(c) {
    c = cleanController(c);
    if (!c) return;
    controllerNow = c;
    ls.set(K.controller, JSON.stringify(c));
  }

  // everything this phone keeps of the person's data (their sign-in, copies of the documents, queued changes, drafts, the plan)
  function clearLocal() {
    try {
      for (const k of Object.keys(localStorage)) if (k.startsWith(PFX) && !KEEP_ON_CLEAR.has(k)) localStorage.removeItem(k);
    } catch { /* nothing to clear */ }
    try { sessionStorage.removeItem(K.recovery); } catch { /* nothing to clear */ }
    controllerNow = null;
  }
  function dropSession() {          // the server says this phone is not signed in (any more)
    const had = !!token();
    ls.del(K.token); ls.del(K.user); ls.del(K.controller); controllerNow = null;
    if (had) window.dispatchEvent(new CustomEvent("rd-signed-out"));
  }
  function keepSession(tok, user) {
    const old = parse(ls.get(K.user));
    if (old && user && old.id !== user.id) { const c = RDapi.controller(); clearLocal(); if (c) setController(c); }   // someone else on this phone: never mix their copies (the controller's details are not theirs)
    ls.set(K.token, tok);
    if (user) ls.set(K.user, JSON.stringify({ id: user.id, name: user.name, role: user.role }));
  }

  // ---------------------------------------------------------------- requests
  async function call(method, path, body, auth = true, timeout = TIMEOUT) {
    const headers = {};
    if (body !== undefined) headers["Content-Type"] = "application/json";
    if (auth) {
      const t = token();
      if (!t) throw fail("Please sign in again.", "unauthorized", 401);
      headers.Authorization = "Bearer " + t;
    }
    const ac = new AbortController(), timer = setTimeout(() => ac.abort(), timeout);
    let res, text;
    try {
      res = await fetch(base() + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: ac.signal, cache: "no-store" });
      text = await res.text();
    } catch (e) {
      const err = fail(ac.signal.aborted ? "The server didn't answer in time. Check your signal and try again." : "Can't reach the server. Check your signal and try again.", "offline", 0);
      err.offline = true;
      throw err;
    } finally { clearTimeout(timer); }
    const json = parse(text);
    if (res.status === 401 && auth) {
      dropSession();
      throw fail("You were signed out. Please sign in again.", "unauthorized", 401);
    }
    if (!res.ok) {
      const e = fail((json && json.error) || "Something went wrong. Please try again.", (json && json.code) || "error", res.status, json || undefined);
      if (res.status >= 400 && res.status < 500 && res.status !== 429 && res.status !== 408) e.fromOp = true;
      throw e;
    }
    return json || {};
  }

  // ---------------------------------------------------------------- WebAuthn JSON <-> binary (no library)
  const b64uToBytes = (s) => {
    const t = String(s).replace(/-/g, "+").replace(/_/g, "/"), pad = t + "=".repeat((4 - (t.length % 4)) % 4), bin = atob(pad);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  };
  const bytesToB64u = (buf) => {
    const b = new Uint8Array(buf);
    let s = "";
    for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  };
  const descriptor = (d) => ({ ...d, id: b64uToBytes(d.id) });
  function creationOptions(json) {
    if (window.PublicKeyCredential && typeof PublicKeyCredential.parseCreationOptionsFromJSON === "function") return PublicKeyCredential.parseCreationOptionsFromJSON(json);
    return { ...json, challenge: b64uToBytes(json.challenge), user: { ...json.user, id: b64uToBytes(json.user.id) },
      excludeCredentials: (json.excludeCredentials || []).map(descriptor) };
  }
  function requestOptions(json) {
    if (window.PublicKeyCredential && typeof PublicKeyCredential.parseRequestOptionsFromJSON === "function") return PublicKeyCredential.parseRequestOptionsFromJSON(json);
    return { ...json, challenge: b64uToBytes(json.challenge), allowCredentials: (json.allowCredentials || []).map(descriptor) };
  }
  function credentialJSON(cred) {
    if (typeof cred.toJSON === "function") return cred.toJSON();
    const r = cred.response, out = { id: cred.id, rawId: bytesToB64u(cred.rawId), type: cred.type,
      clientExtensionResults: cred.getClientExtensionResults ? cred.getClientExtensionResults() : {}, response: { clientDataJSON: bytesToB64u(r.clientDataJSON) } };
    if (cred.authenticatorAttachment) out.authenticatorAttachment = cred.authenticatorAttachment;
    if (r.attestationObject) {
      out.response.attestationObject = bytesToB64u(r.attestationObject);
      out.response.transports = r.getTransports ? r.getTransports() : [];
    } else {
      out.response.authenticatorData = bytesToB64u(r.authenticatorData);
      out.response.signature = bytesToB64u(r.signature);
      if (r.userHandle) out.response.userHandle = bytesToB64u(r.userHandle);
    }
    return out;
  }
  function passkeyError(e, making) {
    const n = e && e.name;
    if (n === "NotAllowedError" || n === "AbortError") return fail("Face ID or your passcode was cancelled, or took too long. Please try again." + (making ? "" : " If this phone has no passkey for Rhythm GO yet, use your recovery code."), "cancelled");
    if (n === "InvalidStateError") return fail("This phone already has a passkey for this account. Use \"Sign in with passkey\" instead.", "exists");
    if (n === "NotSupportedError" || n === "SecurityError") return fail("This browser can't use passkeys here. Try Safari on your iPhone or Chrome.", "unsupported");
    return fail(making ? "Couldn't make the passkey. Please try again." : "Couldn't use the passkey. Please try again.", "passkey");
  }
  const supported = () => !!(window.PublicKeyCredential && navigator.credentials);
  async function makePasskey(options) {
    if (!supported()) throw fail("This browser can't use passkeys. Try Safari on your iPhone or Chrome.", "unsupported");
    let cred;
    try { cred = await navigator.credentials.create({ publicKey: creationOptions(options) }); } catch (e) { throw passkeyError(e, true); }
    if (!cred) throw fail("Couldn't make the passkey. Please try again.", "passkey");
    return credentialJSON(cred);
  }
  async function usePasskey(options) {
    if (!supported()) throw fail("This browser can't use passkeys. Try Safari on your iPhone or Chrome.", "unsupported");
    let cred;
    try { cred = await navigator.credentials.get({ publicKey: requestOptions(options) }); } catch (e) { throw passkeyError(e, false); }
    if (!cred) throw fail("Couldn't use the passkey. Please try again.", "passkey");
    return credentialJSON(cred);
  }

  // ---------------------------------------------------------------- account
  const remember = (recovery) => { try { sessionStorage.setItem(K.recovery, recovery); } catch { /* the screen still shows it once */ } };
  const RDapi = {
    enabled: () => !!base(),
    supported,
    signedIn: () => !!token(),
    user: () => parse(ls.get(K.user)),
    // {name, email} from the server (empty strings when it has none), or null when this phone hasn't been told yet
    controller: () => controllerNow || (controllerNow = cleanController(parse(ls.get(K.controller)))),
    // Checks an invite code. A valid one also brings the controller's contact details. Throws the server's message when it is not valid.
    async checkInvite(invite) {
      const r = await call("POST", "/v1/signup/check", { invite }, false);
      setController(r.controller);
      return r.controller || null;
    },
    b64uToBytes, bytesToB64u,

    // A new recovery code waits here until the person ticks "I've saved my recovery code" (so a reload cannot lose it).
    pendingRecovery: () => { try { return sessionStorage.getItem(K.recovery); } catch { return null; } },
    clearPendingRecovery: () => { try { sessionStorage.removeItem(K.recovery); } catch { /* nothing */ } },

    async signup({ invite, name, ai }) {
      const s = await call("POST", "/v1/signup/start", { invite, name, store: true, ai: !!ai, notice: noticeNow() }, false);
      const credential = await makePasskey(s.options);
      const f = await call("POST", "/v1/signup/finish", { challengeId: s.challengeId, credential }, false);
      keepSession(f.token, f.user);
      ls.set(K.notice, noticeNow());
      remember(f.recovery);
      return { recovery: f.recovery, user: f.user };
    },
    async login() {
      const s = await call("POST", "/v1/login/start", {}, false);
      const credential = await usePasskey(s.options);
      const f = await call("POST", "/v1/login/finish", { challengeId: s.challengeId, credential }, false);
      keepSession(f.token, f.user);
      return { user: f.user };
    },
    async recover(code) {
      const s = await call("POST", "/v1/recover/start", { code }, false);
      const credential = await makePasskey(s.options);
      const f = await call("POST", "/v1/recover/finish", { challengeId: s.challengeId, credential }, false);
      keepSession(f.token, f.user);
      remember(f.recovery);
      return { recovery: f.recovery, user: f.user };
    },
    async me() {
      const m = await call("GET", "/v1/me");
      setController(m.controller);
      if (m.user) ls.set(K.user, JSON.stringify({ id: m.user.id, name: m.user.name, role: m.user.role }));
      if (m.needsConsent) ls.del(K.notice); else ls.set(K.notice, m.notice);
      return m;
    },
    // the privacy note version this person last agreed to here (the app opens at once when it is the current one)
    consentedNotice: () => ls.get(K.notice),
    async consent(kind, given) {
      const r = await call("POST", "/v1/me/consent", { kind, given: !!given, notice: noticeNow() });
      if (kind === "store" && given) ls.set(K.notice, noticeNow());
      return r;
    },
    async exportData() {
      const data = await call("GET", "/v1/me/export");
      const d = new Date(), pad = (n) => String(n).padStart(2, "0");
      const name = `rhythm-go-my-data-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.json`;
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
      const a = document.createElement("a");
      a.href = url; a.download = name; a.hidden = true;
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      return name;
    },
    async newRecovery() { return (await call("POST", "/v1/me/recovery", {})).recovery; },
    async deleteAccount() {
      await call("POST", "/v1/me/delete", { confirm: "DELETE" });
      ls.del(K.token);
      clearLocal();
    },
    async logout() {
      if (token()) { try { await call("POST", "/v1/logout", {}, true, 5000); } catch { /* signed out here anyway */ } }
      ls.del(K.token);
      clearLocal();
    },
  };

  // ---------------------------------------------------------------- documents (the same interface as Cloud)
  const docName = (file) => String(file).replace(/\.json$/, "");
  const cache = {
    get(name) { const c = parse(ls.get(K.doc + name)); return c && Number.isInteger(c.version) && "data" in c ? c : null; },
    set(name, version, data) { ls.set(K.doc + name, JSON.stringify({ version, data })); },
  };
  const etagOf = (version) => (version > 0 ? String(version) : null);

  async function fetchDoc(name) {
    const r = await call("GET", "/v1/docs/" + encodeURIComponent(name));
    if (r.version > 0 && r.data != null) cache.set(name, r.version, r.data);
    return { version: r.version || 0, data: r.data == null ? null : r.data };
  }
  async function readJSON(file, fallback) {
    const d = await fetchDoc(docName(file));
    return { data: d.data == null ? fallback : d.data, etag: etagOf(d.version) };
  }
  // What this phone last saw of a document, without asking the server; null if it has never loaded it.
  function cachedJSON(file, fallback) {
    const c = cache.get(docName(file));
    if (!c) return null;
    return { data: c.data == null ? fallback : clone(c.data), etag: etagOf(c.version) };
  }
  // Change and save. The first try uses the phone's last copy (one round trip); if the document moved on the server answers 409
  // with its copy, and the change is made again on that.
  async function update(file, fallback, mutate) {
    const name = docName(file);
    let fromServer = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      let cur, kept = false;
      if (fromServer) { cur = fromServer; fromServer = null; }
      else if (attempt === 0 && cache.get(name)) { cur = clone(cache.get(name)); kept = true; }
      else cur = await fetchDoc(name);
      const data = cur.data == null ? clone(fallback) : clone(cur.data);
      let result;
      try { result = mutate(data); } catch (e) {
        if (kept) continue;                 // the phone's copy may just be old: try again on a fresh read
        throw e;
      }
      try {
        const r = await call("PUT", "/v1/docs/" + encodeURIComponent(name), { base: cur.version || 0, data });
        cache.set(name, r.version, data);
        return { data, result };
      } catch (e) {
        if (e.status !== 409) throw e;
        const s = e.data || {};
        fromServer = { version: s.version || 0, data: s.data == null ? null : s.data };
        if (fromServer.version > 0 && fromServer.data != null) cache.set(name, fromServer.version, fromServer.data);
      }
    }
    throw fail("Your data kept changing on another device. Please try again.", "conflict", 409);
  }
  RDapi.store = { readJSON, cachedJSON, update };
  RDapi.PFX = PFX;
  return RDapi;
})();
