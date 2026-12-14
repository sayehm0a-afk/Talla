/* طلّة — a small stand-in for Google Drive with the same interface as gdrive.js.
   Used by the demo mode (kept in this browser's IndexedDB) and by the automated tests (in memory). */
(function (root) {
  "use strict";
  var FOLDER = "application/vnd.google-apps.folder";
  function err(code) { var e = new Error(code); e.code = code; return e; }
  function idgen() { var a = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_", s = "1"; for (var i = 0; i < 32; i++) s += a.charAt(Math.floor(Math.random() * a.length)); return s; }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  /* persistence: memory only (tests) or IndexedDB (demo in the browser) */
  function memStore() { var m = new Map(); return { load: async function () { return m; }, put: async function () {}, }; }
  function idbStore(name) {
    var dbp = null;
    function db() {
      return dbp || (dbp = new Promise(function (res, rej) {
        var q = indexedDB.open(name, 1);
        q.onupgradeneeded = function () { q.result.createObjectStore("files", { keyPath: "id" }); };
        q.onsuccess = function () { res(q.result); }; q.onerror = function () { rej(q.error); };
      }));
    }
    return {
      load: async function () {
        var d = await db(), m = new Map();
        await new Promise(function (res, rej) { var t = d.transaction("files").objectStore("files").openCursor(); t.onsuccess = function () { var c = t.result; if (c) { m.set(c.key, c.value); c.continue(); } else res(); }; t.onerror = function () { rej(t.error); }; });
        return m;
      },
      put: async function (f) { var d = await db(); await new Promise(function (res, rej) { var t = d.transaction("files", "readwrite"); t.objectStore("files").put(f); t.oncomplete = res; t.onerror = function () { rej(t.error); }; }); },
      wipe: async function () { var d = await db(); await new Promise(function (res) { var t = d.transaction("files", "readwrite"); t.objectStore("files").clear(); t.oncomplete = res; }); },
    };
  }

  function MockDrive(opts) {
    opts = opts || {};
    this.store = opts.idb ? idbStore(opts.idb) : memStore();
    this.files = null;
    this.latency = opts.latency || 0;
    this.flaky = opts.flaky || 0;   // chance a call fails with a network error (tests)
    this.urls = {};
    this.account = opts.account || { email: "demo@talla.app", name: "Demo" };
  }
  MockDrive.prototype._ready = async function () {
    if (!this.files) this.files = await this.store.load();
    if (this.latency) await sleep(this.latency * (0.5 + Math.random()));
    if (this.flaky && Math.random() < this.flaky) throw err("net");
    return this.files;
  };
  MockDrive.prototype._save = function (f) { return this.store.put(f); };
  MockDrive.prototype._get = function (id) { var f = this.files.get(id); if (!f || f.trashed) throw err("notfound"); return f; };
  MockDrive.prototype.list = async function (q) {
    var files = await this._ready(), out = [];
    files.forEach(function (f) {
      if (f.trashed) return;
      if (q.parent && f.parents.indexOf(q.parent) < 0) return;
      if (q.folder && f.mime !== FOLDER) return;
      for (var k in (q.app || {})) if (!f.app || f.app[k] !== q.app[k]) return;
      out.push({ id: f.id, name: f.name, appProperties: Object.assign({}, f.app) });
    });
    return out;
  };
  MockDrive.prototype._new = async function (name, parent, mime, body, app) {
    await this._ready();
    if (parent) this._get(parent);
    var f = { id: idgen(), name: name, mime: mime, parents: parent ? [parent] : [], app: Object.assign({}, app || {}), body: body == null ? "" : body, shared: false, trashed: false, at: Date.now() };
    this.files.set(f.id, f); await this._save(f); return f.id;
  };
  MockDrive.prototype.mkdir = function (name, parent, app) { return this._new(name, parent, FOLDER, null, app); };
  MockDrive.prototype.create = function (name, parent, mime, body, app) { return this._new(name, parent, mime, body, app); };
  MockDrive.prototype.write = async function (id, body) { await this._ready(); var f = this._get(id); f.body = body; f.at = Date.now(); await this._save(f); };
  MockDrive.prototype.setApp = async function (id, app) { await this._ready(); var f = this._get(id); f.app = Object.assign({}, f.app, app); await this._save(f); };
  MockDrive.prototype.rename = async function (id, name) { await this._ready(); var f = this._get(id); f.name = name; await this._save(f); };
  MockDrive.prototype.name = async function (id) { await this._ready(); return this._get(id).name; };
  MockDrive.prototype.share = async function (id) { await this._ready(); var f = this._get(id); f.shared = true; await this._save(f); };
  MockDrive.prototype.trash = async function (id) { await this._ready(); var f = this._get(id); f.trashed = true; await this._save(f); };
  MockDrive.prototype.read = async function (id, as) {
    await this._ready(); var f = this._get(id);
    return readBody(f.body, as, f.mime);
  };
  function readBody(b, as, mime) {
    if (as === "blob") return b instanceof Blob ? b : new Blob([b], { type: mime });
    if (typeof b === "string") return b;
    return b.text();
  }
  MockDrive.prototype.thumb = function (id) {
    var self = this;
    if (typeof URL === "undefined" || !URL.createObjectURL || !this.files) return "mock://" + id;
    if (this.urls[id]) return this.urls[id];
    var f = this.files.get(id);
    if (!f || !(f.body instanceof Blob)) return "";
    return (self.urls[id] = URL.createObjectURL(f.body));
  };
  MockDrive.prototype.folderUrl = function () { return ""; };
  MockDrive.prototype.wipe = async function () { this.files = new Map(); if (this.store.wipe) await this.store.wipe(); };

  /* what a guest without any account can open: files inside a shared folder (or shared files), not trashed */
  MockDrive.prototype.reader = function () {
    var self = this;
    function visible(f) {
      if (!f || f.trashed) return false;
      if (f.shared) return true;
      return f.parents.some(function (p) { var pf = self.files.get(p); return pf && !pf.trashed && visible(pf); });
    }
    return {
      read: async function (id, as) { await self._ready(); var f = self.files.get(id); if (!visible(f)) throw err("notfound"); return readBody(f.body, as, f.mime); },
      thumb: function (id) { return self.thumb(id); },
    };
  };

  var api = { MockDrive: MockDrive };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.TallaMock = api;
})(typeof window !== "undefined" ? window : globalThis);
