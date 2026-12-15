/* طلّة — picks where an event lives: the photographer's own Google Drive, or the on-device demo. */
(function () {
  "use strict";
  var C = window.TALLA_CONFIG || {};
  var MODE = "talla:mode";
  var mock = null;
  function ls(k, v) { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { return null; } }
  var local = { get: function (k) { return ls(k); }, set: function (k, v) { ls(k, v); }, del: function (k) { ls(k, null); } };
  function demoDrive() { return mock || (mock = new TallaMock.MockDrive({ idb: "talla-demo" })); }
  function device() {
    var d = ls("talla:dev");
    if (!d) { d = TallaCloud.rid(8); ls("talla:dev", d); }
    return d;
  }
  function base(demo) {
    var app = window.TallaApp && window.TallaApp.native && !demo; // the iPhone app hands guests the public page
    return new URL("g.html", app ? window.TallaApp.publicBase : location.href).href.split("#")[0];
  }

  window.TallaBackend = {
    get mode() { return ls(MODE) || ""; },
    setMode: function (m) { ls(MODE, m || null); },
    get demo() { return ls(MODE) === "demo"; },
    get googleReady() { return !!(C.CLIENT_ID && C.API_KEY); },
    studio: function () {
      var demo = this.demo;
      var drive = demo ? demoDrive() : new TallaDrive.GDrive(function () { return TallaAuth.token(); });
      return new TallaCloud.Studio(drive, { device: device() + (demo ? "x" : ""), local: local });
    },
    /* guests open g.html#<event card id>; demo links carry demo: and only open on this device */
    guestLink: function (ev) { return base(this.demo) + "#" + (this.demo ? "demo:" : "") + ev.pub; },
    parseGuest: function (hash) {
      var h = decodeURIComponent(String(hash || "").replace(/^#/, ""));
      var m = h.match(/^(demo:)?([A-Za-z0-9_-]{10,80})$/);
      return m ? { demo: !!m[1], pub: m[2] } : null;
    },
    guest: function (link) {
      var reader = link.demo ? demoDrive().reader() : new TallaDrive.PublicReader(C.API_KEY);
      return new TallaCloud.Guest(reader);
    },
    endDemo: async function () {
      await demoDrive().wipe();
      try { Object.keys(localStorage).forEach(function (k) { if (/^talla:(sh:|g:)/.test(k)) localStorage.removeItem(k); }); } catch (e) {}
      ls(MODE, null);
    },
  };
})();
