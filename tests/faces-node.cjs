// تحليل صور حقيقية في Node بنفس خطوات المتصفح (كامل + أربعة أجزاء للصور الكبيرة) — للاختبار فقط.
const tf = require("@tensorflow/tfjs-node");
const faceapi = require("@vladmandic/face-api/dist/face-api.node.js");
const fs = require("fs"), path = require("path");
const MODELS = path.join(__dirname, "..", "docs", "models");
let loaded = false;
async function load() {
  if (loaded) return;
  await faceapi.nets.ssdMobilenetv1.loadFromDisk(MODELS);
  await faceapi.nets.faceLandmark68Net.loadFromDisk(MODELS);
  await faceapi.nets.faceRecognitionNet.loadFromDisk(MODELS);
  loaded = true;
}
function upright(p, box) {
  const avg = (a) => a.reduce((s, q) => ({ x: s.x + q.x / a.length, y: s.y + q.y / a.length }), { x: 0, y: 0 });
  const le = avg(p.slice(36, 42)), re = avg(p.slice(42, 48)), mo = avg(p.slice(48, 68));
  const ed = Math.hypot(re.x - le.x, re.y - le.y);
  if (!ed || !box.width) return false;
  const em = (mo.y - (le.y + re.y) / 2) / ed, jaw = Math.hypot(p[16].x - p[0].x, p[16].y - p[0].y) / box.width;
  return ed / box.width >= 0.3 && em >= 0.85 && em <= 1.35 && jaw >= 0.75 && jaw <= 1.15;
}
async function faces(t, minConfidence) {
  const res = await faceapi.detectAllFaces(t, new faceapi.SsdMobilenetv1Options({ minConfidence, maxResults: 60 })).withFaceLandmarks().withFaceDescriptors();
  const [H, W] = t.shape;
  return res.map((r) => { const b = r.detection.box; return { s: +r.detection.score.toFixed(3), b: [b.x / W, b.y / H, b.width / W, b.height / H].map((v) => +v.toFixed(4)), d: Array.from(r.descriptor), q: upright(r.landmarks.positions, b) ? 1 : 0 }; });
}
function iou(a, b) { const x1 = Math.max(a[0], b[0]), y1 = Math.max(a[1], b[1]), x2 = Math.min(a[0] + a[2], b[0] + b[2]), y2 = Math.min(a[1] + a[3], b[1] + b[3]); const i = Math.max(0, x2 - x1) * Math.max(0, y2 - y1); return i / (a[2] * a[3] + b[2] * b[3] - i); }
function centerIn(a, b) { const cx = a[0] + a[2] / 2, cy = a[1] + a[3] / 2; return cx > b[0] && cx < b[0] + b[2] && cy > b[1] && cy < b[1] + b[3]; }
function resize(t, max) { const [h, w] = t.shape, s = Math.min(1, max / Math.max(w, h)); return s === 1 ? t : tf.image.resizeBilinear(t, [Math.round(h * s), Math.round(w * s)]).round().toInt(); }
function rot(t, k) { let r = t; for (let i = 0; i < k; i++) r = tf.reverse(tf.transpose(r, [1, 0, 2]), 1); return r; }
async function detectAll(t) {
  const [H, W] = t.shape, all = (await faces(t, 0.5)).map((f) => ({ ...f, full: true }));
  if (Math.max(W, H) >= 1200) {
    const tw = Math.round(W * 0.56), th = Math.round(H * 0.56), e = 3;
    for (const [x, y] of [[0, 0], [W - tw, 0], [0, H - th], [W - tw, H - th]]) {
      const tc = tf.slice(t, [y, x, 0], [th, tw, 3]);
      for (const f of await faces(tc, 0.6)) {
        const px = f.b[0] * tw, py = f.b[1] * th, pw = f.b[2] * tw, ph = f.b[3] * th;
        if ((x > 0 && px < e) || (y > 0 && py < e) || (x + tw < W && px + pw > tw - e) || (y + th < H && py + ph > th - e)) continue;
        all.push({ ...f, b: [(x + px) / W, (y + py) / H, pw / W, ph / H].map((v) => +v.toFixed(4)) });
      }
    }
  }
  all.sort((a, b) => (b.full ? 1 : 0) - (a.full ? 1 : 0) || b.s - a.s);
  const keep = [];
  for (const f of all) if (!keep.some((g) => iou(g.b, f.b) > 0.3 || centerIn(g.b, f.b) || centerIn(f.b, g.b))) keep.push(f);
  return keep.map(({ s, b, d, q }) => ({ s, b, d, q }));
}
async function decode(file, exifRot = 0) {
  let t = tf.node.decodeImage(fs.readFileSync(file), 3);
  // قصاصات الوجه الصغيرة (150 بكسل) نحطها وسط خلفية عشان تشبه صورة حقيقية فيها مساحة حول الوجه
  if (Math.max(t.shape[0], t.shape[1]) <= 200) t = tf.pad(t, [[150, 150], [150, 150], [0, 0]], 120);
  if (exifRot) t = rot(t, exifRot);
  return t;
}
async function analyse(file, { max = 1600, exifRot = 0 } = {}) {
  await load();
  const t0 = resize(await decode(file, exifRot), max);
  let best = { k: 0, fs: await detectAll(t0) };
  if (!best.fs.filter((f) => f.q).length) for (const k of [3, 1]) { const fs2 = await detectAll(rot(t0, k)); if (fs2.filter((f) => f.q).length > best.fs.filter((f) => f.q).length) best = { k, fs: fs2 }; }
  return { ...best, w: t0.shape[1], h: t0.shape[0] };
}
async function selfie(file, exifRot = 0) {
  await load();
  const t = resize(await decode(file, exifRot), 1024);
  let fs2 = await faces(t, 0.3);
  if (!fs2.length) for (const k of [1, 3]) { fs2 = await faces(rot(t, k), 0.3); if (fs2.length) break; }
  return fs2.sort((a, b) => b.b[2] * b.b[3] - a.b[2] * a.b[3])[0] || null;
}
function encode(list) {
  const b = Buffer.alloc(list.length * 256);
  list.forEach((d, k) => { for (let i = 0; i < 128; i++) b.writeInt16LE(Math.max(-32767, Math.min(32767, Math.round(d[i] * 32767))), k * 256 + i * 2); });
  return b.toString("base64");
}
module.exports = { analyse, selfie, encode, load };
