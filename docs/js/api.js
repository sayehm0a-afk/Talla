// طلّة — الاتصال بخادم المناسبة (Google Apps Script في حساب المصور، أو خادم التجربة المحلي).
(function () {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const GAS = /^[A-Za-z0-9_-]{20,120}$/;

  /** رابط الخادم من معرّف النشر (AKfy…) أو من رابط كامل. */
  function backendUrl(s) {
    s = String(s || "").trim();
    const m = s.match(/\/macros\/s\/([A-Za-z0-9_-]+)\//) || s.match(/^([A-Za-z0-9_-]+)$/);
    if (m && GAS.test(m[1])) return { url: `https://script.google.com/macros/s/${m[1]}/exec`, id: m[1] };
    if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\//.test(s)) return { url: s, id: "u:" + s }; // تجربة محلية
    return null;
  }
  function fromId(id) { return String(id).startsWith("u:") ? backendUrl(String(id).slice(2)) : backendUrl(id); }

  class Api {
    constructor(b) { this.url = b.url; this.id = b.id; }
    /** طلب واحد مع إعادة المحاولة عند ضغط الخادم أو انقطاع الشبكة. */
    async call(a, p = {}, { post = false, tries = 4, timeout = 90000 } = {}) {
      let last = "network";
      for (let i = 0; i < tries; i++) {
        const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), timeout);
        try {
          const r = post
            ? await fetch(this.url, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify({ a, p }), signal: ctl.signal, redirect: "follow" })
            : await fetch(`${this.url}${this.url.includes("?") ? "&" : "?"}a=${encodeURIComponent(a)}&p=${encodeURIComponent(JSON.stringify(p))}`, { signal: ctl.signal, redirect: "follow" });
          clearTimeout(tm);
          const txt = await r.text();
          let j; try { j = JSON.parse(txt); } catch { j = null; }
          if (!j) { last = r.status === 429 ? "busy" : "bad_reply"; }
          else if (j.ok) return j.r;
          else if (j.err === "busy" || j.err === "server") last = j.err;
          else { const e = new Error(j.err); e.code = j.err; throw e; }
        } catch (e) {
          clearTimeout(tm);
          if (e.code) throw e;
          last = e.name === "AbortError" ? "timeout" : "network";
        }
        if (i < tries - 1) await sleep(800 * Math.pow(2, i) + Math.random() * 600);
      }
      const e = new Error(last); e.code = last; throw e;
    }
  }

  /** رابط مصغّرة صورة: من Google Drive مباشرة (أسرع وما يضغط على الخادم)، وفي التجربة المحلية من الخادم. */
  function thumb(api, f, size) {
    if (api.id.startsWith("u:")) return api.url.replace(/\/api.*$/, "") + `/mock/img/${encodeURIComponent(f)}?s=${size}`;
    return `https://drive.google.com/thumbnail?id=${encodeURIComponent(f)}&sz=w${size}`;
  }

  window.TallaApi = { Api, backendUrl, fromId, thumb };
})();
