/* طلّة — Google Drive (REST v3) with the photographer's own sign-in, and a public reader for guests.
   Scope is drive.file: Talla only ever sees the files Talla itself created. */
(function (root) {
  "use strict";
  var API = "https://www.googleapis.com/drive/v3/files", UP = "https://www.googleapis.com/upload/drive/v3/files";
  var FOLDER = "application/vnd.google-apps.folder";
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  function err(code, status) { var e = new Error(code); e.code = code; e.status = status; return e; }

  /* one request with retries for network hiccups and Google's "slow down" answers */
  async function request(url, init, opts) {
    opts = opts || {};
    var tries = opts.tries || 5, last = "net";
    for (var i = 0; i < tries; i++) {
      var ctl = new AbortController(), tm = setTimeout(function () { ctl.abort(); }, opts.timeout || 120000);
      try {
        var h = Object.assign({}, init && init.headers);
        if (opts.token) { var tk = await opts.token(); if (!tk) throw err("auth"); h.Authorization = "Bearer " + tk; }
        var r = await fetch(url, Object.assign({}, init, { headers: h, signal: ctl.signal, cache: "no-store" }));
        clearTimeout(tm);
        if (r.ok) return r;
        var body = ""; try { body = await r.text(); } catch (x) {}
        if (r.status === 401) throw err("auth", 401);
        if (r.status === 404) throw err("notfound", 404);
        if (r.status === 403 && /storageQuotaExceeded|quotaExceeded/.test(body)) throw err("quota", 403);
        if (r.status === 403 && /insufficient|scope|PERMISSION/i.test(body) && !/rateLimit/i.test(body)) throw err("scope", 403);
        if (r.status === 429 || r.status >= 500 || (r.status === 403 && /rateLimit|userRateLimit/i.test(body))) last = "busy";
        else throw err("drive", r.status);
      } catch (e) {
        clearTimeout(tm);
        if (e.code && e.code !== "net") throw e;
        last = "net";
      }
      if (i < tries - 1) await sleep(700 * Math.pow(2, i) + Math.random() * 700);
    }
    throw err(last);
  }
  function qstr(q) {
    var parts = ["trashed = false"];
    if (q.parent) parts.push("'" + q.parent + "' in parents");
    if (q.folder) parts.push("mimeType = '" + FOLDER + "'");
    Object.keys(q.app || {}).forEach(function (k) { parts.push("appProperties has { key='" + k + "' and value='" + String(q.app[k]).replace(/'/g, "") + "' }"); });
    return parts.join(" and ");
  }
  function multipart(meta, body, mime) {
    var b = "talla" + Math.random().toString(36).slice(2);
    var head = "--" + b + "\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n" + JSON.stringify(meta) + "\r\n--" + b + "\r\nContent-Type: " + mime + "\r\n\r\n";
    return { body: new Blob([head, body, "\r\n--" + b + "--"]), type: "multipart/related; boundary=" + b };
  }

  /* the photographer's Drive */
  function GDrive(tokenFn) { this.token = tokenFn; }
  GDrive.prototype._r = function (url, init, o) { return request(url, init, Object.assign({ token: this.token }, o)); };
  GDrive.prototype.list = async function (q) {
    var out = [], page = "";
    do {
      var u = API + "?spaces=drive&pageSize=1000&fields=" + encodeURIComponent("nextPageToken,files(id,name,appProperties,modifiedTime)") + "&q=" + encodeURIComponent(qstr(q)) + (page ? "&pageToken=" + page : "");
      var j = await (await this._r(u)).json();
      out = out.concat(j.files || []); page = j.nextPageToken || "";
    } while (page);
    return out;
  };
  GDrive.prototype.mkdir = async function (name, parent, app) {
    var r = await this._r(API + "?fields=id", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: name, mimeType: FOLDER, parents: parent ? [parent] : undefined, appProperties: app }) });
    return (await r.json()).id;
  };
  GDrive.prototype.create = async function (name, parent, mime, body, app) {
    var m = multipart({ name: name, mimeType: mime, parents: parent ? [parent] : undefined, appProperties: app }, body, mime);
    var r = await this._r(UP + "?uploadType=multipart&fields=id", { method: "POST", headers: { "Content-Type": m.type }, body: m.body }, { timeout: 180000 });
    return (await r.json()).id;
  };
  GDrive.prototype.write = async function (id, body, mime) {
    await this._r(UP + "/" + id + "?uploadType=media&fields=id", { method: "PATCH", headers: { "Content-Type": mime || "application/json" }, body: body });
  };
  GDrive.prototype.setApp = async function (id, app) {
    await this._r(API + "/" + id + "?fields=id", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ appProperties: app }) });
  };
  GDrive.prototype.rename = async function (id, name) {
    await this._r(API + "/" + id + "?fields=id", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: name }) });
  };
  GDrive.prototype.name = async function (id) {
    var r = await this._r(API + "/" + id + "?fields=name");
    return (await r.json()).name || "";
  };
  GDrive.prototype.share = async function (id) {
    await this._r(API + "/" + id + "/permissions?fields=id", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "anyone", role: "reader", allowFileDiscovery: false }) });
  };
  GDrive.prototype.trash = async function (id) {
    await this._r(API + "/" + id + "?fields=id", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ trashed: true }) });
  };
  GDrive.prototype.read = async function (id, as) {
    var r = await this._r(API + "/" + id + "?alt=media");
    return as === "blob" ? r.blob() : r.text();
  };
  GDrive.prototype.thumb = function (id, size) { return thumbUrl(id, size); };
  GDrive.prototype.folderUrl = function (id) { return "https://drive.google.com/drive/folders/" + id; };

  function thumbUrl(id, size) { return "https://drive.google.com/thumbnail?id=" + encodeURIComponent(id) + "&sz=w" + (size || 800); }

  /* guests: public files only, through Talla's API key (no sign-in) */
  function PublicReader(key) {
    return {
      read: async function (id, as) {
        var r = await request(API + "/" + encodeURIComponent(id) + "?alt=media&key=" + encodeURIComponent(key), {}, { tries: 4 });
        return as === "blob" ? r.blob() : r.text();
      },
      thumb: thumbUrl,
    };
  }

  var api = { GDrive: GDrive, PublicReader: PublicReader, thumbUrl: thumbUrl, request: request };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.TallaDrive = api;
})(typeof window !== "undefined" ? window : globalThis);
