// طلّة — فتح الصور بالاتجاه الصحيح، تصغيرها، وتحليل وجوهها (نفس طريقة نسخة العرض المجرّبة).
(function () {
  const F = () => window.TallaFace;

  async function loadImg(blob) {
    const u = URL.createObjectURL(blob), img = new Image();
    img.src = u;
    try { await img.decode(); } finally { URL.revokeObjectURL(u); }
    if (!img.naturalWidth) throw new Error("image");
    return img;
  }
  function toCanvas(img, max) {
    const w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
    const s = Math.min(1, max / Math.max(w, h));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(w * s)); c.height = Math.max(1, Math.round(h * s));
    const x = c.getContext("2d"); x.imageSmoothingQuality = "high"; x.drawImage(img, 0, 0, c.width, c.height);
    return c;
  }
  const toBlob = (c, q = 0.86) => new Promise((r, j) => c.toBlob((b) => (b ? r(b) : j(new Error("encode"))), "image/jpeg", q));
  const blobToB64 = (b) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1]); r.onerror = rej; r.readAsDataURL(b); });
  function b64ToBlob(b64, mime) {
    const bin = atob(b64), u = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return new Blob([u], { type: mime || "image/jpeg" });
  }

  function iou(a, b) {
    const x1 = Math.max(a[0], b[0]), y1 = Math.max(a[1], b[1]), x2 = Math.min(a[0] + a[2], b[0] + b[2]), y2 = Math.min(a[1] + a[3], b[1] + b[3]);
    const i = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
    return i / (a[2] * a[3] + b[2] * b[3] - i);
  }
  function centerIn(a, b) { const cx = a[0] + a[2] / 2, cy = a[1] + a[3] / 2; return cx > b[0] && cx < b[0] + b[2] && cy > b[1] && cy < b[1] + b[3]; }

  /* الصورة كاملة، ثم (للصور الكبيرة) أربعة أجزاء متداخلة عشان الوجوه الصغيرة في الصور الجماعية ما تفوت. */
  async function detectAll(c) {
    const W = c.width, H = c.height, all = (await F().faces(c, 0.5)).map((f) => ({ ...f, full: true }));
    if (Math.max(W, H) >= 1200) {
      const tw = Math.round(W * 0.56), th = Math.round(H * 0.56), e = 3;
      for (const [x, y] of [[0, 0], [W - tw, 0], [0, H - th], [W - tw, H - th]]) {
        const tc = document.createElement("canvas"); tc.width = tw; tc.height = th;
        tc.getContext("2d").drawImage(c, x, y, tw, th, 0, 0, tw, th);
        for (const f of await F().faces(tc, 0.6)) {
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
  function rotCanvas(c, k) {
    if (!k) return c;
    const r = document.createElement("canvas");
    const odd = k % 2 === 1; r.width = odd ? c.height : c.width; r.height = odd ? c.width : c.height;
    const g = r.getContext("2d"); g.translate(r.width / 2, r.height / 2); g.rotate((k * Math.PI) / 2); g.drawImage(c, -c.width / 2, -c.height / 2);
    return r;
  }
  /* صورة محفوظة على جنبها: إذا ما لقينا وجه معدول نجرّب ربع لفة يمين ويسار ونأخذ الاتجاه اللي فيه وجوه معدولة أكثر. */
  async function detectUpright(c) {
    const good = (fs) => fs.filter((f) => f.q).length;
    let best = { k: 0, c, fs: await detectAll(c) }, n = good(best.fs);
    if (n > 0) return best;
    for (const k of [3, 1]) {
      const rc = rotCanvas(c, k), fs = await detectAll(rc), m = good(fs);
      if (m > n) { n = m; best = { k, c: rc, fs }; }
    }
    return best;
  }

  /** تجهيز صورة مناسبة للرفع: تحليل على 1600 بكسل، والملف المرفوع 2048 بكسل بنفس الاتجاه. */
  async function prepare(file) {
    const img = await loadImg(file);
    const { k, fs } = await detectUpright(toCanvas(img, 1600));
    const big = rotCanvas(toCanvas(img, 2048), k);
    const blob = await toBlob(big);
    return { blob, w: big.width, h: big.height, faces: fs };
  }
  /** السيلفي: أكبر وجه في الصورة. */
  async function selfie(file) {
    const img = await loadImg(file);
    const c = toCanvas(img, 1024);
    const preview = URL.createObjectURL(await toBlob(c, 0.8));
    return {
      preview,
      async face() {
        let fs = await F().faces(c, 0.3);
        if (!fs.length) { // سيلفي مقلوب على جنبه
          for (const k of [1, 3]) { fs = await F().faces(rotCanvas(c, k), 0.3); if (fs.length) break; }
        }
        if (!fs.length) {
          // سيلفي قريب جداً: الوجه يملأ الصورة فما يُكتشف. نحطّه وسط إطار رمادي ونرجّع المربع لإحداثيات الصورة الأصلية.
          const W = c.width, H = c.height, px = Math.round(W * 0.35), py = Math.round(H * 0.35);
          const p = document.createElement("canvas"); p.width = W + 2 * px; p.height = H + 2 * py;
          const g = p.getContext("2d"); g.fillStyle = "rgb(120,120,120)"; g.fillRect(0, 0, p.width, p.height); g.drawImage(c, px, py);
          fs = (await F().faces(p, 0.3)).map((f) => Object.assign({}, f, { b: [(f.b[0] * p.width - px) / W, (f.b[1] * p.height - py) / H, (f.b[2] * p.width) / W, (f.b[3] * p.height) / H] }));
        }
        if (!fs.length) return null;
        return fs.sort((a, b) => b.b[2] * b.b[3] - a.b[2] * a.b[3])[0];
      },
    };
  }

  window.TallaImg = { loadImg, toCanvas, toBlob, blobToB64, b64ToBlob, detectAll, detectUpright, rotCanvas, prepare, selfie };
})();
