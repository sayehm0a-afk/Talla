/* طلّة — the phone app's bridge to the phone (iPhone and Android). On the web this file only sets TallaApp.native = false.
   In the app it adds: Google sign-in in the system sheet (iPhone) or a browser tab (Android), Sign in with Apple (iPhone),
   App Store or Google Play subscriptions, the share sheet, links in an in-app browser, haptics, the Android back
   button, and the screenshot mode the build machines use for the store pictures. */
(function () {
  "use strict";
  var Cap = window.Capacitor;
  var native = !!(Cap && Cap.isNativePlatform && Cap.isNativePlatform());
  var C = window.TALLA_CONFIG || (window.TALLA_CONFIG = {});
  var PUBLIC = C.PUBLIC_BASE || "https://sayehm0a-afk.github.io/Talla/";
  var N = null;
  var platform = native && Cap.getPlatform ? Cap.getPlatform() : "web"; // "ios" | "android" | "web"
  var android = platform === "android";
  if (native) N = Cap.registerPlugin ? Cap.registerPlugin("TallaNative") : (Cap.Plugins && Cap.Plugins.TallaNative) || null;
  function ls(k, v) { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { return null; } }

  var IDS = { month: "com.tallaphoto.app.monthly", year: "com.tallaphoto.app.yearly" };
  var store = {
    ids: IDS,
    ready: false,
    products: {},          // plan id -> { price, eligible, introDays }
    status: { active: false },
    async load() {
      if (!N) return;
      try {
        var r = await N.products({ ids: [IDS.month, IDS.year] });
        (r.products || []).forEach(function (p) {
          var plan = p.id === IDS.year ? "year" : "month";
          var days = p.introUnit === "day" ? p.introCount : p.introUnit === "week" ? p.introCount * 7 : p.introUnit === "month" ? p.introCount * 30 : 0;
          store.products[plan] = { price: p.price, amount: p.amount, eligible: p.eligible !== false, introDays: p.introFree ? days : 0 };
        });
      } catch (e) { /* the App Store is not reachable: plans still show, buying says so */ }
      await store.refresh();
      store.ready = true;
    },
    async refresh() {
      if (!N) return store.status;
      try { store.status = await N.entitlements(); } catch (e) {}
      return store.status;
    },
    /* returns "ok" | "cancelled" | "pending" | "unavailable" | "error" */
    async buy(plan) {
      if (!N) return "unavailable";
      if (!store.products[plan]) { await store.load(); if (!store.products[plan]) return "unavailable"; }
      try {
        var r = await N.purchase({ id: IDS[plan] });
        if (r.status === "ok") { store.status = r; return "ok"; }
        return r.status || "error";
      } catch (e) { return "error"; }
    },
    async restore() { if (!N) return store.status; try { store.status = await N.restore(); } catch (e) {} return store.status; },
    /* where the subscription is paid and managed: "apple" on iPhone, "google" on Android */
    get vendor() { return android ? "google" : "apple"; },
    manage() { if (N) N.manage().catch(function () {}); },
    plan() { var s = store.status; return !s.active ? "" : s.productId === IDS.year ? "year" : "month"; },
  };
  if (N && N.addListener) N.addListener("subscription", function () { store.refresh(); });

  /* Sign in with Apple: who the photographer is. Photos still go to their Google Drive. */
  var apple = {
    get account() { try { return JSON.parse(ls("talla:apple") || "null"); } catch (e) { return null; } },
    async signIn() {
      var r = await N.appleSignIn();
      var prev = apple.account || {};
      var acc = { user: r.user, email: r.email || (prev.user === r.user ? prev.email : "") || "", name: [r.givenName, r.familyName].filter(Boolean).join(" ") || (prev.user === r.user ? prev.name : "") || "" };
      ls("talla:apple", JSON.stringify(acc));
      return acc;
    },
    forget() { ls("talla:apple", null); },
  };

  /* Google's answer: after # on iPhone (talla://oauth#...), after ? on Android (talla://oauth?...) */
  function answer(u) { u = String(u || ""); return u.split("#")[1] || u.split("?")[1] || ""; }

  /* Android: if the phone closed Talla while the photographer was on Google's page, the answer reopens the app */
  async function launchAnswer() {
    if (!android || !N || !N.takeLaunchUrl) return;
    try {
      var r = await N.takeLaunchUrl();
      if (!r || !r.url) return;
      var res = window.TallaAuth && window.TallaAuth.consume(answer(r.url), false);
      if (!res) return;
      sessionStorage.setItem("talla:authres", JSON.stringify(res));
      if (res.back) history.replaceState(null, "", location.pathname + res.back);
      location.reload();
      await new Promise(function () {}); // the page is reloading
    } catch (e) {}
  }

  /* Android back button: close an open sheet, then go back a screen; false lets the app go to the background */
  function onBack() {
    var scrim = document.querySelector(".scrim");
    if (scrim) { scrim.click(); return true; }
    var h = location.hash || "#/";
    if (/\/g\.html$/.test(location.pathname)) { location.href = "index.html#/"; return true; }
    if (h !== "#/" && h !== "#" && history.length > 1) { history.back(); return true; }
    return false;
  }

  /* the phone version of TallaAuth.signIn: Google's page opens in the system sheet and comes back here */
  function patchAuth() {
    var AU = window.TallaAuth;
    if (!AU || !N) return;
    AU.signIn = async function (opts) {
      var url = AU.authUrl(opts, android ? "android." : "ios.");
      var res;
      try {
        var r = await N.auth({ url: url, scheme: "talla" });
        res = AU.consume(answer(r.url), false) || { ok: false, error: "state" };
      } catch (e) {
        if (String(e && (e.code || e.message)).indexOf("cancel") >= 0) return; // they closed the sheet: stay where they were
        res = { ok: false, error: "network" };
      }
      try { sessionStorage.setItem("talla:authres", JSON.stringify(res)); } catch (e) {}
      if (res.back) history.replaceState(null, "", location.pathname + res.back);
      location.reload();
    };
  }

  /* links: our own pages and the web open in in-app Safari; demo guest pages open inside the app */
  function openUrl(href) {
    var u = new URL(href, PUBLIC);
    if (/^capacitor:|^talla:/.test(u.protocol) || u.origin === location.origin) return false;
    N.openUrl({ url: u.href }).catch(function () {});
    return true;
  }
  function patchLinks() {
    document.addEventListener("click", function (e) {
      var a = e.target && e.target.closest ? e.target.closest("a[href]") : null;
      if (!a) return;
      var href = a.getAttribute("href") || "";
      if (!href || href.charAt(0) === "#") return;
      if (/^(tel|mailto|sms):/i.test(href)) { e.preventDefault(); N.openUrl({ url: href }).catch(function () {}); return; }
      var local = new URL(href, location.href);
      if (local.origin === location.origin && /\/g\.html$/.test(local.pathname)) { e.preventDefault(); location.href = local.href; return; } // the demo guest page lives on this phone
      if (a.target === "_blank" || local.origin !== location.origin || /\/(privacy|terms)\.html$/.test(local.pathname)) {
        e.preventDefault();
        openUrl(local.origin === location.origin ? local.pathname.replace(/^\//, "") + local.search + local.hash : local.href);
      }
    }, true);
  }

  /* navigator.share → the phone's share sheet (iPhone: Save Image, AirDrop, WhatsApp...; Android: WhatsApp, Drive, Gallery...) */
  function blobToB64(b) {
    return new Promise(function (res, rej) { var r = new FileReader(); r.onload = function () { res(String(r.result).split(",")[1] || ""); }; r.onerror = rej; r.readAsDataURL(b); });
  }
  function patchShare() {
    navigator.canShare = function () { return true; };
    navigator.share = async function (d) {
      d = d || {};
      var files = [];
      for (var i = 0; i < (d.files || []).length; i++) files.push({ name: d.files[i].name || "talla.png", data: await blobToB64(d.files[i]) });
      var r = await N.share({ text: d.text || (files.length || d.url ? "" : d.title || ""), url: d.url || "", files: files });
      if (r && r.done === false) { var err = new Error("AbortError"); err.name = "AbortError"; throw err; }
    };
  }

  function haptic(kind) { if (N) N.haptic({ kind: kind || "light" }).catch(function () {}); }

  /* the build machine opens the app with -tallaShot <screen> to take App Store screenshots */
  async function shotMode() {
    if (!N) return null;
    var info = {}; try { info = await N.info(); } catch (e) {}
    if (!info.shot) return null;
    var lang = info.shotLang === "en" ? "en" : "ar";
    try {
      sessionStorage.setItem("talla:splash", "1");
      localStorage.setItem("talla:lang", lang);
      localStorage.setItem("talla:mode", "demo");
    } catch (e) {}
    return { shot: info.shot, lang: lang };
  }

  var ready = Promise.resolve(null);
  if (native) {
    document.documentElement.classList.add("native");
    C.REDIRECT_URI = PUBLIC;
    patchAuth(); patchLinks(); patchShare();
    ready = launchAnswer().then(function () { return Promise.all([store.load().catch(function () {}), shotMode()]); }).then(function (x) { return x[1]; });
  }

  window.TallaApp = {
    native: native,
    platform: platform,
    android: android,
    onBack: onBack,
    publicBase: PUBLIC,
    store: store,
    apple: apple,
    haptic: haptic,
    openUrl: function (h) { return native ? openUrl(h) : (window.open(new URL(h, location.href).href, "_blank", "noopener"), true); },
    ready: ready,
  };
})();
