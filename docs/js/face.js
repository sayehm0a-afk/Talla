// طلّة — محرك التعرف على الوجوه داخل المتصفح. المكتبة وأوزانها محفوظة مع الموقع نفسه (بدون أي خدمة خارجية).
(function () {
  const BASE = (document.currentScript && document.currentScript.src.replace(/js\/face\.js.*$/, "")) || "./";
  const LIB = BASE + "lib/face-api.js";
  const DIR = BASE + "models/";
  const NETS = [
    ["ssdMobilenetv1", "ssd_mobilenetv1_model", 5616957],
    ["faceLandmark68Net", "face_landmark_68_model", 356840],
    ["faceRecognitionNet", "face_recognition_model", 6444032],
  ];
  const LIB_SHARE = 0.12;
  const TOTAL = NETS.reduce((a, n) => a + n[2], 0);

  let ready = null; const state = { phase: "idle", progress: 0, error: null };
  const listeners = new Set();
  const emit = (p) => { Object.assign(state, p); listeners.forEach((f) => { try { f(state); } catch {} }); };

  function loadScript(src) {
    return new Promise((res, rej) => {
      if (window.faceapi) return res();
      const s = document.createElement("script");
      s.src = src; s.async = true;
      s.onload = () => (window.faceapi ? res() : rej(new Error("lib")));
      s.onerror = () => rej(new Error("lib"));
      document.head.appendChild(s);
    });
  }
  async function fetchBytes(url, onBytes) {
    for (let attempt = 0; ; attempt++) {
      try {
        const r = await fetch(url, { cache: "force-cache" });
        if (!r.ok) throw new Error("http " + r.status);
        if (!r.body || !r.body.getReader) { const b = new Uint8Array(await r.arrayBuffer()); onBytes(b.length); return b; }
        const reader = r.body.getReader(), chunks = []; let n = 0;
        for (;;) { const { done, value } = await reader.read(); if (done) break; chunks.push(value); n += value.length; onBytes(value.length); }
        const out = new Uint8Array(n); let o = 0; for (const c of chunks) { out.set(c, o); o += c.length; }
        return out;
      } catch (e) {
        if (attempt >= 2) throw e;
        await new Promise((r) => setTimeout(r, 1200 * (attempt + 1)));
      }
    }
  }

  async function init() {
    emit({ phase: "loading", progress: 0.02, error: null });
    await loadScript(LIB);
    const fa = window.faceapi, tf = fa.tf;
    emit({ progress: LIB_SHARE });
    try { await tf.setBackend("webgl"); await tf.ready(); }
    catch { await tf.setBackend("cpu"); await tf.ready(); }
    let got = 0;
    for (const [net, name] of NETS) {
      const manifest = JSON.parse(new TextDecoder().decode(await fetchBytes(DIR + name + "-weights_manifest.json", () => {})));
      const parts = [];
      for (const g of manifest) for (const p of g.paths) {
        parts.push(await fetchBytes(DIR + p, (n) => { got += n; emit({ progress: LIB_SHARE + (1 - LIB_SHARE) * 0.95 * Math.min(1, got / TOTAL) }); }));
      }
      const len = parts.reduce((a, b) => a + b.length, 0), buf = new Uint8Array(len); let o = 0;
      for (const b of parts) { buf.set(b, o); o += b.length; }
      fa.nets[net].loadFromWeightMap(tf.io.decodeWeights(buf.buffer, manifest.flatMap((g) => g.weights)));
    }
    const c = document.createElement("canvas"); c.width = c.height = 160;
    await fa.detectAllFaces(c, new fa.SsdMobilenetv1Options({ minConfidence: 0.9 })).withFaceLandmarks().withFaceDescriptors();
    emit({ phase: "ready", progress: 1, backend: tf.getBackend() });
  }
  function start() {
    if (!ready) ready = init().catch((e) => { ready = null; emit({ phase: "error", error: (e && e.message) || "error" }); throw e; });
    return ready;
  }

  /** كل الوجوه في صورة: صندوق نسبي (0..1) + بصمة 128 رقماً + هل الوجه معدول. */
  async function faces(canvas, minConfidence = 0.5) {
    await start();
    const fa = window.faceapi;
    const res = await fa.detectAllFaces(canvas, new fa.SsdMobilenetv1Options({ minConfidence, maxResults: 60 })).withFaceLandmarks().withFaceDescriptors();
    const W = canvas.width, H = canvas.height;
    return res.map((r) => {
      const b = r.detection.box;
      return { s: +r.detection.score.toFixed(3), b: [b.x / W, b.y / H, b.width / W, b.height / H].map((v) => +v.toFixed(4)), d: Array.from(r.descriptor), q: upright(r.landmarks.positions, b) ? 1 : 0 };
    });
  }
  function upright(p, box) {
    const avg = (a) => a.reduce((s, q) => ({ x: s.x + q.x / a.length, y: s.y + q.y / a.length }), { x: 0, y: 0 });
    const le = avg(p.slice(36, 42)), re = avg(p.slice(42, 48)), mo = avg(p.slice(48, 68));
    const ed = Math.hypot(re.x - le.x, re.y - le.y);
    if (!ed || !box.width) return false;
    const em = (mo.y - (le.y + re.y) / 2) / ed, jaw = Math.hypot(p[16].x - p[0].x, p[16].y - p[0].y) / box.width;
    return ed / box.width >= 0.3 && em >= 0.85 && em <= 1.35 && jaw >= 0.75 && jaw <= 1.15;
  }

  /** البصمة كـ Int16 مرمّزة base64 (نفس صيغة الخادم). */
  function encode(list) {
    const buf = new ArrayBuffer(list.length * 256), dv = new DataView(buf);
    list.forEach((d, k) => { for (let i = 0; i < 128; i++) dv.setInt16(k * 256 + i * 2, Math.max(-32767, Math.min(32767, Math.round(d[i] * 32767))), true); });
    let s = ""; const u = new Uint8Array(buf);
    for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
    return btoa(s);
  }

  window.TallaFace = {
    start, faces, encode, upright,
    get state() { return state; },
    on(f) { listeners.add(f); f(state); return () => listeners.delete(f); },
  };
})();
