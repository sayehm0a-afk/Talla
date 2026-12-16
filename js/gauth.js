/* طلّة — "Continue with Google": the photographer signs in on Google's own page and comes back.
   Redirect sign-in works in Safari and when Talla is added to the home screen. The pass lasts an hour;
   after that one tap renews it, and any photos waiting to upload carry on (they're kept on the phone). */
(function () {
  "use strict";
  var C = window.TALLA_CONFIG || {};
  var SCOPES = ["openid", "email", "profile", "https://www.googleapis.com/auth/drive.file"];
  var KEY = "talla:auth", STATE = "talla:oauth";
  var tok = null; try { tok = JSON.parse(localStorage.getItem(KEY) || "null"); } catch (e) {}

  function redirectUri() { return location.origin + location.pathname.replace(/index\.html$/, ""); }
  function save() { try { tok ? localStorage.setItem(KEY, JSON.stringify(tok)) : localStorage.removeItem(KEY); } catch (e) {} }

  /** Reads Google's answer (the part after #). Used by the web redirect and by the iPhone app's sign-in sheet. */
  function consume(h, fixUrl) {
    if (!/(^|&)(access_token|error)=/.test(h)) return null;
    var p = new URLSearchParams(h), st = null;
    try { st = JSON.parse(sessionStorage.getItem(STATE) || localStorage.getItem(STATE) || "null"); } catch (e) {}
    sessionStorage.removeItem(STATE); localStorage.removeItem(STATE);
    if (fixUrl) history.replaceState(null, "", location.pathname + location.search + ((st && st.back) || "#/"));
    var got = String(p.get("state") || "").replace(/^(ios|android)\./, "");
    if (!st || got !== st.s) return { ok: false, error: "state" };
    if (p.get("error")) return { ok: false, error: p.get("error") === "access_denied" ? "denied" : p.get("error"), back: st.back };
    var granted = (p.get("scope") || "").split(" ");
    tok = { t: p.get("access_token"), exp: Date.now() + (+p.get("expires_in") || 3599) * 1000 - 60000, email: (tok && tok.email) || st.hint || "", drive: granted.indexOf(SCOPES[3]) >= 0 };
    save();
    return { ok: true, drive: tok.drive, back: st.back };
  }
  /** Call once on load. Returns {ok, error, back} if we just came back from Google. */
  function takeRedirect() {
    var r = consume(location.hash.slice(1), true);
    if (r) return r;
    try { var kept = JSON.parse(sessionStorage.getItem("talla:authres") || "null"); sessionStorage.removeItem("talla:authres"); return kept; } catch (e) { return null; }
  }

  /** Builds Google's sign-in address. prefix "ios." or "android." marks a sign-in from the phone app. */
  function authUrl(opts, prefix) {
    opts = opts || {};
    var s = Math.random().toString(36).slice(2) + Date.now().toString(36);
    var st = JSON.stringify({ s: s, back: opts.back || location.hash || "#/", hint: opts.hint || (tok && tok.email) || "" });
    sessionStorage.setItem(STATE, st); localStorage.setItem(STATE, st); // iOS home-screen apps can lose sessionStorage on the way back
    var q = new URLSearchParams({ client_id: C.CLIENT_ID, redirect_uri: C.REDIRECT_URI || redirectUri(), response_type: "token", scope: SCOPES.join(" "), include_granted_scopes: "true", state: (prefix || "") + s });
    var hint = opts.hint || (tok && tok.email);
    if (opts.quiet && hint) { q.set("login_hint", hint); }
    else q.set("prompt", opts.switchAccount ? "select_account consent" : "select_account");
    if (opts.lang) q.set("hl", opts.lang);
    return "https://accounts.google.com/o/oauth2/v2/auth?" + q.toString();
  }
  /** Go to Google's sign-in page. quiet = renew without asking again (same account). */
  function signIn(opts) { location.assign(authUrl(opts)); }
  function valid() { return !!(tok && tok.t && tok.exp > Date.now()); }
  async function token() { return valid() ? tok.t : null; }
  async function me() {
    var r = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", { headers: { Authorization: "Bearer " + tok.t } });
    if (!r.ok) throw Object.assign(new Error("auth"), { code: "auth" });
    var j = await r.json();
    tok.email = j.email || tok.email; tok.name = j.name || ""; tok.picture = j.picture || ""; save();
    return { email: tok.email, name: tok.name, picture: tok.picture };
  }
  async function signOut() {
    var t = tok && tok.t; tok = null; save();
    if (t) { try { await fetch("https://oauth2.googleapis.com/revoke?token=" + encodeURIComponent(t), { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" } }); } catch (e) {} }
  }

  window.TallaAuth = {
    configured: !!C.CLIENT_ID, takeRedirect: takeRedirect, consume: consume, authUrl: authUrl, signIn: signIn, signOut: signOut, token: token, me: me, valid: valid,
    get account() { return tok ? { email: tok.email || "", name: tok.name || "", picture: tok.picture || "" } : null; },
    get hasDrive() { return !!(tok && tok.drive); },
    get minutesLeft() { return tok ? Math.max(0, Math.round((tok.exp - Date.now()) / 60000)) : 0; },
    get known() { return !!(tok && tok.email); },
  };
})();
