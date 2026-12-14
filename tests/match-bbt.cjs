// اختبار المطابقة عبر الخادم نفسه (core.handle) بصور حقيقية: 8 أشخاص × 5 صور + 5 صور جماعية.
const path = require("path"), fs = require("fs");
const N = require("./faces-node.cjs");
const core = require("../backend/core.js");
const { MemStore } = require("../mock/server.js");
const DIR = "/home/user/testimg/bbt", CACHE = "/home/user/pilot/tests/.cache-bbt.json";
const people = ["amy", "bernadette", "howard", "leonard", "penny", "raj", "sheldon", "stuart"];

(async () => {
  let cache = fs.existsSync(CACHE) ? JSON.parse(fs.readFileSync(CACHE)) : {};
  const files = fs.readdirSync(DIR).sort();
  for (const f of files) if (!cache[f]) { cache[f] = await N.analyse(path.join(DIR, f)); process.stdout.write("."); }
  for (const p of people) if (!cache["selfie:" + p]) cache["selfie:" + p] = await N.selfie(path.join(DIR, p + "1.png"));
  fs.writeFileSync(CACHE, JSON.stringify(cache));

  const store = MemStore(), H = (a, p) => core.handle(a, p, store);
  const { key } = H("claim", {});
  const ev = H("create", { key, name: "زفاف تجربة" }).event;
  const owner = {};
  for (const f of files) {
    if (/1\.png$/.test(f)) continue; // الصورة الأولى لكل شخص نستخدمها سيلفي
    const a = cache[f];
    const r = H("upload", { key, id: ev.id, img: "AAAA", w: a.w, h: a.h, faces: a.fs.map(({ b, s, q }) => ({ b, s, q })), desc: N.encode(a.fs.map((x) => x.d)), name: f });
    owner[r.f] = f;
  }
  console.log("\nevent photos:", H("photos", { key, id: ev.id }).photos.length, "faces:", H("events", { key }).events[0].faces);
  let wrong = 0, missed = 0;
  for (const p of people) {
    const s = cache["selfie:" + p];
    const res = H("find", { id: ev.id, d: N.encode([s.d]), gid: "g-" + p });
    const got = res.list.map((m) => owner[m.f] + "(" + m.x + ")");
    const ind = res.list.map((m) => owner[m.f]).filter((f) => /png$/.test(f));
    const w = ind.filter((f) => !f.startsWith(p)); wrong += w.length;
    const miss = [2, 3, 4, 5].map((i) => p + i + ".png").filter((f) => !ind.includes(f)); missed += miss.length;
    console.log(p.padEnd(11), res.unsure ? "UNSURE" : "", got.join(" "), w.length ? " WRONG:" + w : "", miss.length ? " MISSED:" + miss : "");
  }
  const st = H("events", { key }).events[0];
  console.log("wrong individual photos:", wrong, " missed individual photos:", missed, " guests:", st.guests, "found:", st.found, "searches:", st.searches);
})();
