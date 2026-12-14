// خادم تجربة محلي: نفس منطق خادم Google (backend/core.js) مع تخزين في الذاكرة، ويقدّم ملفات الموقع.
const http = require("http"), fs = require("fs"), path = require("path"), url = require("url");
const core = require("../backend/core.js");

function MemStore() {
  let key = "";
  const events = new Map(), rows = new Map(), photos = new Map(), guests = new Map();
  let chain = Promise.resolve();
  return {
    photos,
    getKey: () => key, setKey: (k) => { key = k; },
    account: () => "talla.test@gmail.com",
    lock: (fn) => fn(), // Node بخيط واحد
    b64bytes: (s) => Array.from(Buffer.from(s, "base64")),
    listEvents: () => [...events.values()].map((e) => JSON.parse(JSON.stringify(e))).sort((a, b) => b.created - a.created),
    getEvent: (id) => (events.has(id) ? JSON.parse(JSON.stringify(events.get(id))) : null),
    createEvent: (ev) => { ev.folder = "folder-" + ev.id; events.set(ev.id, JSON.parse(JSON.stringify(ev))); rows.set(ev.id, []); },
    saveEvent: (ev) => events.set(ev.id, JSON.parse(JSON.stringify(ev))),
    savePhoto: (ev, b64) => { const f = "f" + Math.random().toString(36).slice(2, 12); photos.set(f, Buffer.from(b64, "base64")); return f; },
    readPhoto: (ev, f) => photos.get(f).toString("base64"),
    trashPhoto: (ev, f) => photos.delete(f),
    appendRow: (ev, row) => rows.get(ev.id).push({ ...row, removed: false }),
    rows: (ev) => (rows.get(ev.id) || []).map((r) => ({ ...r })),
    removeRow: (ev, f) => { const r = (rows.get(ev.id) || []).find((x) => x.f === f && !x.removed); if (!r) return null; r.removed = true; return r; },
    guestSeen: (ev, gid, found) => {
      const k = ev.id + ":" + gid, prev = guests.get(k);
      guests.set(k, Math.max(prev || 0, found));
      return { isNew: prev === undefined, becameFound: !prev && found > 0 };
    },
  };
}

function start(port = 0, opts = {}) {
  const store = MemStore(), root = path.join(__dirname, "..", "docs");
  const log = [];
  const run = (a, p) => {
    log.push(a);
    if (opts.failEvery && log.length % opts.failEvery === 0) return { ok: false, err: "busy" }; // محاكاة ضغط Google
    if (opts.run) return opts.run(a, p); // خادم Apps Script المحاكى (tests/gas-sim.cjs)
    try { return { ok: true, r: core.handle(a, p, store) }; }
    catch (e) { return { ok: false, err: e.talla || "server", msg: e.talla ? undefined : String(e.stack) }; }
  };
  const srv = http.createServer((req, res) => {
    const u = url.parse(req.url, true);
    res.setHeader("Access-Control-Allow-Origin", "*");
    if (u.pathname === "/api") {
      if (req.method === "POST") {
        let body = ""; req.on("data", (c) => (body += c)); req.on("end", () => {
          let j = {}; try { j = JSON.parse(body); } catch {}
          res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify(run(j.a, j.p || {})));
        });
        return;
      }
      let p = {}; try { p = JSON.parse(u.query.p || "{}"); } catch {}
      res.setHeader("Content-Type", "application/json");
      return res.end(JSON.stringify(u.query.a ? run(u.query.a, p) : { ok: true, r: { talla: core.TALLA_VERSION } }));
    }
    const m = u.pathname.match(/^\/mock\/img\/(.+)$/);
    if (m) { const b = opts.img ? opts.img(decodeURIComponent(m[1])) : store.photos.get(decodeURIComponent(m[1])); if (!b) { res.statusCode = 404; return res.end(); } res.setHeader("Content-Type", "image/jpeg"); return res.end(b); }
    let f = path.normalize(path.join(root, decodeURIComponent(u.pathname)));
    if (!f.startsWith(root)) { res.statusCode = 403; return res.end(); }
    if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, "index.html");
    if (!fs.existsSync(f)) { res.statusCode = 404; return res.end("not found"); }
    const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml", ".ttf": "font/ttf", ".bin": "application/octet-stream", ".webmanifest": "application/manifest+json" };
    res.setHeader("Content-Type", types[path.extname(f)] || "application/octet-stream");
    fs.createReadStream(f).pipe(res);
  });
  return new Promise((r) => srv.listen(port, "127.0.0.1", () => r({ srv, store, log, port: srv.address().port, url: `http://127.0.0.1:${srv.address().port}` })));
}

if (require.main === module) start(+process.env.PORT || 8765).then((s) => console.log("Talla mock on " + s.url + "  (backend: " + s.url + "/api)"));
module.exports = { start, MemStore };
