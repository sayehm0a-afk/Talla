// طلّة — مصمم الباركود (نفس قوالب نسخة العرض) مع باركود حقيقي لرابط المناسبة.
(function () {
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
let P = { qr: [], design: {}, code: "", brand: true, studio: "", contact: {} };
/* contact row under the QR: icon + handle, centred, shrinking to fit */
const ROW = ["instagram", "snapchat", "tiktok", "x", "phone", "whatsapp", "website"];
function contactRow(cx, y, maxW, size, color) {
  const c = P.contact || {}, G = (window.TallaIcons && window.TallaIcons.glyph) || {};
  let items = ROW.filter((k) => c[k] && G[k]);
  if (c.phone && c.whatsapp && c.phone === c.whatsapp) items = items.filter((k) => k !== "whatsapp");
  items = items.slice(0, 4).map((k) => ({ k, txt: ["phone", "whatsapp", "website"].includes(k) ? c[k] : "@" + c[k] }));
  if (!items.length) return "";
  const widthAt = (sz) => items.reduce((a, it) => a + sz * 1.25 + it.txt.length * sz * 0.52, 0) + (items.length - 1) * sz * 1.5;
  let sz = size; while (sz > size * 0.5 && widthAt(sz) > maxW) sz *= 0.92;
  let x = cx - widthAt(sz) / 2, out = "";
  for (const it of items) {
    out += `<g transform="translate(${x.toFixed(2)} ${(y - sz * 0.86).toFixed(2)}) scale(${(sz / 24 * 1.05).toFixed(4)})" fill="none" stroke="${color}" color="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${G[it.k]}</g>`;
    x += sz * 1.25;
    out += `<text x="${x.toFixed(2)}" y="${y.toFixed(2)}" text-anchor="start" font-family="IBM Plex Sans Arabic" font-size="${sz.toFixed(2)}" fill="${color}">${esc(it.txt)}</text>`;
    x += it.txt.length * sz * 0.52 + sz * 1.5;
  }
  return `<g direction="ltr">${out}</g>`;
}
/** صفوف الباركود (0/1) لأي رابط، بتصحيح أخطاء عالي عشان الشعار في الوسط ما يأثر. */
function qrRows(text) {
  const q = qrcode(0, "H"); q.addData(text); q.make();
  const n = q.getModuleCount(), rows = [];
  for (let r = 0; r < n; r++) { let s = ""; for (let c = 0; c < n; c++) s += q.isDark(r, c) ? "1" : "0"; rows.push(s); }
  return rows;
}
/* ───────── مصمم الباركود ───────── */
const TEMPLATES = {
  talla:   { name: { ar: "طلّة — كحلي وذهبي", en: "Talla — Navy & Gold" }, bg: "#1B1F3B", bg2: "#2A3060", accent: "#D4AF37", text: "#FFFFFF", muted: "#C9CBE0", card: "#FFFFFF", qrDark: "#1B1F3B", titleAr: "IBM Plex Sans Arabic", titleEn: "Playfair Display", orn: "deco" },
  ivory:   { name: { ar: "عاجي ملكي", en: "Royal Ivory" }, bg: "#F8F2E4", bg2: "#EFE4CB", accent: "#B08D2E", text: "#1B1F3B", muted: "#6B6352", card: "#FFFFFF", qrDark: "#1B1F3B", titleAr: "Amiri", titleEn: "Playfair Display", orn: "classic" },
  noir:    { name: { ar: "أسود وذهبي", en: "Noir & Gold" }, bg: "#0C0C0E", bg2: "#1D1A14", accent: "#D4AF37", text: "#F4EAD0", muted: "#B9AE92", card: "#FBF6E9", qrDark: "#0C0C0E", titleAr: "Amiri", titleEn: "Playfair Display", orn: "deco" },
  emerald: { name: { ar: "زمردي", en: "Emerald" }, bg: "#0E3B2E", bg2: "#165442", accent: "#D4AF37", text: "#F6EFD9", muted: "#BFD3C6", card: "#FFFDF6", qrDark: "#0E3B2E", titleAr: "Amiri", titleEn: "Playfair Display", orn: "classic" },
  pearl:   { name: { ar: "لؤلؤي للشركات", en: "Pearl Corporate" }, bg: "#FFFFFF", bg2: "#F3F4F8", accent: "#B08D2E", text: "#1B1F3B", muted: "#5E6380", card: "#FFFFFF", qrDark: "#1B1F3B", titleAr: "IBM Plex Sans Arabic", titleEn: "IBM Plex Sans Arabic", orn: "minimal" },
};
const PHRASES = [
  { id: "find", ar: "امسح الكود وشوف صورك", en: "Scan to find your photos" },
  { id: "moments", ar: "لحظاتك من الليلة تنتظرك", en: "Your moments from tonight await" },
  { id: "selfie", ar: "سيلفي واحد، وكل صورك معك", en: "One selfie. All your photos." },
  { id: "memory", ar: "شاركونا الفرحة واحتفظوا بالذكرى", en: "Share the joy, keep the memory" },
  { id: "welcome", ar: "حيّاكم الله، صوركم جاهزة", en: "Welcome — your photos are ready" },
];
const FORMATS = {
  poster: { name: { ar: "لوحة مدخل 60×90", en: "Entrance board 60×90" }, w: 600, h: 900, mm: true, dpi: 150 },
  table:  { name: { ar: "كرت طاولة 10×15", en: "Table card 10×15" }, w: 100, h: 150, mm: true, dpi: 300 },
  rollup: { name: { ar: "رول أب 85×200", en: "Roll-up 85×200" }, w: 850, h: 2000, mm: true, dpi: 100 },
  screen: { name: { ar: "شاشة 1920×1080", en: "Screen 1920×1080" }, w: 1920, h: 1080, mm: false, dpi: 72 },
};
const isAr = (s) => /[؀-ۿ]/.test(s);
function fitText(text, maxW, size, maxLines = 2) {
  const f = isAr(text) ? 0.5 : 0.55;
  for (let s = size; s > size * 0.45; s *= 0.92) {
    const per = Math.max(1, Math.floor(maxW / (s * f))); const lines = []; let cur = "";
    for (const w of text.split(/\s+/).filter(Boolean)) { const nx = cur ? cur + " " + w : w; if (nx.length > per && cur) { lines.push(cur); cur = w; } else cur = nx; }
    if (cur) lines.push(cur);
    if (lines.length <= maxLines && lines.every((l) => l.length <= per)) return { lines, size: s };
  }
  return { lines: [text], size: size * 0.45 };
}
function textBlock(text, cx, y, maxW, size, font, fill, o = {}) {
  if (!text) return { svg: "", h: 0 };
  const { lines, size: s } = fitText(text, maxW, size, o.maxLines || 2), lh = s * 1.4;
  return { svg: lines.map((l, i) => `<text x="${cx}" y="${y + s + i * lh}" text-anchor="middle" font-family="${font}" font-size="${s.toFixed(2)}" font-weight="${o.weight || 400}"${o.italic ? ' font-style="italic"' : ""}${o.spacing ? ` letter-spacing="${o.spacing}"` : ""} fill="${fill}">${esc(l)}</text>`).join(""), h: s + (lines.length - 1) * lh + s * 0.35 };
}
function qrSvg(x, y, size, t) {
  const rows = P.qr, n = rows.length, quiet = 4, m = size / (n + quiet * 2), ox = x + quiet * m, oy = y + quiet * m, round = t.orn !== "minimal";
  const badge = Math.ceil(n * 0.2) | 1, b0 = (n - badge) / 2, b1 = b0 + badge;
  const fin = (r, c) => (r < 7 && c < 7) || (r < 7 && c >= n - 7) || (r >= n - 7 && c < 7);
  let dots = "";
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    if (rows[r][c] !== "1" || fin(r, c) || (r >= b0 && r < b1 && c >= b0 && c < b1)) continue;
    dots += round ? `<rect x="${(ox + c * m + m * .06).toFixed(3)}" y="${(oy + r * m + m * .06).toFixed(3)}" width="${(m * .88).toFixed(3)}" height="${(m * .88).toFixed(3)}" rx="${(m * .32).toFixed(3)}"/>`
      : `<rect x="${(ox + c * m).toFixed(3)}" y="${(oy + r * m).toFixed(3)}" width="${(m + .01).toFixed(3)}" height="${(m + .01).toFixed(3)}"/>`;
  }
  const finder = (r, c) => { const fx = ox + c * m, fy = oy + r * m; return `<rect x="${fx + m / 2}" y="${fy + m / 2}" width="${m * 6}" height="${m * 6}" rx="${round ? m * 1.6 : 0}" fill="none" stroke="${t.qrDark}" stroke-width="${m}"/><rect x="${fx + m * 2}" y="${fy + m * 2}" width="${m * 3}" height="${m * 3}" rx="${round ? m * .8 : 0}" fill="${t.qrDark}"/>`; };
  const cx = ox + n / 2 * m, cy = oy + n / 2 * m, br = badge * m / 2;
  return `<g fill="${t.qrDark}">${dots}</g>${finder(0, 0)}${finder(0, n - 7)}${finder(n - 7, 0)}<circle cx="${cx}" cy="${cy}" r="${br * .98}" fill="${t.card}"/><circle cx="${cx}" cy="${cy}" r="${br * .78}" fill="${t.qrDark}"/><circle cx="${cx}" cy="${cy}" r="${br * .52}" fill="none" stroke="#D4AF37" stroke-width="${br * .1}"/><circle cx="${cx}" cy="${cy}" r="${br * .2}" fill="#D4AF37"/>`;
}
function ornaments(t, W, H) {
  const u = Math.min(W, H), m = u * .035, sw = u * .0025;
  if (t.orn === "minimal") return `<rect width="${W}" height="${u * .012}" fill="${t.accent}"/><rect y="${H - u * .012}" width="${W}" height="${u * .012}" fill="${t.accent}"/><rect x="${m}" y="${m}" width="${W - 2 * m}" height="${H - 2 * m}" fill="none" stroke="${t.accent}" stroke-width="${sw}"/>`;
  const m2 = m + u * .012;
  let s = `<rect x="${m}" y="${m}" width="${W - 2 * m}" height="${H - 2 * m}" fill="none" stroke="${t.accent}" stroke-width="${sw}"/><rect x="${m2}" y="${m2}" width="${W - 2 * m2}" height="${H - 2 * m2}" fill="none" stroke="${t.accent}" stroke-width="${sw * .5}" opacity=".7"/>`;
  const corner = (x, y, sx, sy) => {
    if (t.orn === "deco") { const r = u * .12; let g = ""; for (let i = 1; i <= 3; i++) g += `<path d="M ${x + sx * r * i / 3} ${y} A ${r * i / 3} ${r * i / 3} 0 0 ${sx * sy > 0 ? 1 : 0} ${x} ${y + sy * r * i / 3}" fill="none" stroke="${t.accent}" stroke-width="${sw * .8}"/>`;
      for (let k = 1; k <= 4; k++) { const a = Math.PI / 2 * (k / 5); g += `<line x1="${x}" y1="${y}" x2="${x + sx * r * Math.cos(a)}" y2="${y + sy * r * Math.sin(a)}" stroke="${t.accent}" stroke-width="${sw * .5}" opacity=".8"/>`; } return g; }
    const d = u * .022; return `<path d="M ${x} ${y - sy * d} L ${x + sx * d} ${y} L ${x} ${y + sy * d} L ${x - sx * d} ${y} Z" fill="${t.accent}"/>`;
  };
  const c = m2 + sw;
  return s + corner(c, c, 1, 1) + corner(W - c, c, -1, 1) + corner(c, H - c, 1, -1) + corner(W - c, H - c, -1, -1);
}
const divider = (cx, y, w, t) => { const d = w * .03; return `<line x1="${cx - w / 2}" y1="${y}" x2="${cx - d * 2}" y2="${y}" stroke="${t.accent}" stroke-width="${w * .004}"/><path d="M ${cx} ${y - d} L ${cx + d} ${y} L ${cx} ${y + d} L ${cx - d} ${y} Z" fill="${t.accent}"/><line x1="${cx + d * 2}" y1="${y}" x2="${cx + w / 2}" y2="${y}" stroke="${t.accent}" stroke-width="${w * .004}"/>`; };

function renderSvg(fmtId, logoHref, extraDefs = "") {
  const f = FORMATS[fmtId], d = P.design, t = TEMPLATES[d.template], W = f.w, H = f.h;
  const ph = d.phrase === "custom" ? { ar: d.customAr, en: d.customEn } : PHRASES.find((p) => p.id === d.phrase);
  const showAr = d.languages !== "en", showEn = d.languages !== "ar";
  const tf = isAr(d.title) ? t.titleAr : t.titleEn;
  const shortUrl = P.code ? (d.languages === "en" ? "Access code: " : "رمز الدخول: ") + P.code : "";
  const foot = P.brand ? "طلّة · TALLA" : (P.studio || "");
  const logo = logoHref || null;
  const logoEl = (x, y, w, h) => !logo ? "" : (d.logoPlate ? `<rect x="${x - w * .08}" y="${y - h * .08}" width="${w * 1.16}" height="${h * 1.16}" rx="${w * .08}" fill="#fff"/>` : "") + `<image href="${logo}" x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="xMidYMid meet"/>`;
  const B = [], parts = [];
  if (W > H) {
    const qs = H * .62, qx = W * .09, qy = (H - qs) / 2, cx = W * .66, cw = W * .52;
    parts.push(`<rect x="${qx - qs * .04}" y="${qy - qs * .04}" width="${qs * 1.08}" height="${qs * 1.08}" rx="${qs * .05}" fill="${t.card}" stroke="${t.accent}" stroke-width="${H * .004}"/>` + qrSvg(qx, qy, qs, t));
    if (logo) B.push([H * .2, (y) => logoEl(cx - H * .16, y, H * .32, H * .16)]);
    B.push([textBlock(d.title, cx, 0, cw, H * .085, tf, t.text, { weight: 700 }).h, (y) => textBlock(d.title, cx, y, cw, H * .085, tf, t.text, { weight: 700 }).svg]);
    if (d.subtitle) B.push([H * .06, (y) => textBlock(d.subtitle, cx, y, cw, H * .036, isAr(d.subtitle) ? "IBM Plex Sans Arabic" : t.titleEn, t.muted).svg]);
    B.push([H * .07, (y) => divider(cx, y + H * .03, cw * .5, t)]);
    if (showAr && ph.ar) B.push([H * .085, (y) => textBlock(ph.ar, cx, y, cw, H * .05, "IBM Plex Sans Arabic", t.accent, { weight: 600, maxLines: 1 }).svg]);
    if (showEn && ph.en) B.push([H * .07, (y) => textBlock(ph.en, cx, y, cw, H * .042, "Playfair Display", t.accent, { italic: true, maxLines: 1 }).svg]);
    if (shortUrl) B.push([H * .05, (y) => textBlock(shortUrl, cx, y + H * .01, cw, H * .024, "IBM Plex Sans Arabic", t.muted, { maxLines: 1 }).svg]);
    let y = (H - B.reduce((a, b) => a + b[0], 0)) / 2; for (const [h, dr] of B) { parts.push(dr(y)); y += h; }
  } else {
    const cx = W / 2, cw = W * .78, qs = W * (fmtId === "table" ? .56 : .5), pad = qs * .04;
    if (logo) B.push([W * .2, (y) => logoEl(cx - W * .2, y, W * .4, W * .15)]);
    B.push([textBlock(d.title, cx, 0, cw, W * .075, tf, t.text, { weight: 700 }).h + W * .01, (y) => textBlock(d.title, cx, y, cw, W * .075, tf, t.text, { weight: 700 }).svg]);
    if (d.subtitle) B.push([W * .055, (y) => textBlock(d.subtitle, cx, y, cw, W * .034, isAr(d.subtitle) ? "IBM Plex Sans Arabic" : t.titleEn, t.muted, { maxLines: 1 }).svg]);
    B.push([W * .08, (y) => divider(cx, y + W * .035, W * .4, t)]);
    B.push([qs + pad * 2 + W * .05, (y) => `<rect x="${cx - qs / 2 - pad}" y="${y}" width="${qs + pad * 2}" height="${qs + pad * 2}" rx="${qs * .05}" fill="${t.card}" stroke="${t.accent}" stroke-width="${W * .003}"/>` + qrSvg(cx - qs / 2, y + pad, qs, t)]);
    if (showAr && ph.ar) B.push([W * .075, (y) => textBlock(ph.ar, cx, y, cw, W * .05, "IBM Plex Sans Arabic", t.accent, { weight: 600, maxLines: 1 }).svg]);
    if (showEn && ph.en) B.push([W * .065, (y) => textBlock(ph.en, cx, y, cw, W * .04, "Playfair Display", t.accent, { italic: true, maxLines: 1 }).svg]);
    if (shortUrl) B.push([W * .04, (y) => textBlock(shortUrl, cx, y + W * .005, cw, W * .022, "IBM Plex Sans Arabic", t.muted, { maxLines: 1 }).svg]);
    const total = B.reduce((a, b) => a + b[0], 0), region = fmtId === "rollup" ? H * .72 : H;
    let y = Math.max(W * .1, (region - total) / 2); for (const [h, dr] of B) { parts.push(dr(y)); y += h; }
  }
  const u = Math.min(W, H), latin = foot.includes("TALLA");
  if (d.contact !== false) parts.push(W > H ? contactRow(W * .66, H * .86, W * .5, H * .03, t.muted) : contactRow(W / 2, H - u * .16, W * .6, u * .028, t.muted));
  parts.push(textBlock(foot, W / 2, H - u * .11, W * .8, u * .024, latin ? "Playfair Display" : "IBM Plex Sans Arabic", t.muted, { maxLines: 1, spacing: latin ? u * .004 : 0 }).svg);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}">${extraDefs}<defs><radialGradient id="bg-${fmtId}" cx="50%" cy="35%" r="80%"><stop offset="0" stop-color="${t.bg2}"/><stop offset="1" stop-color="${t.bg}"/></radialGradient></defs><rect width="${W}" height="${H}" fill="url(#bg-${fmtId})"/>${ornaments(t, W, H)}${parts.join("")}</svg>`;
}

const FONTS = [["IBM Plex Sans Arabic", "normal", "400", "IBMPlexSansArabic-Regular"], ["IBM Plex Sans Arabic", "normal", "600", "IBMPlexSansArabic-SemiBold"], ["IBM Plex Sans Arabic", "normal", "700", "IBMPlexSansArabic-Bold"], ["Playfair Display", "normal", "400 900", "PlayfairDisplay-VF"], ["Playfair Display", "italic", "400 900", "PlayfairDisplay-Italic-VF"], ["Amiri", "normal", "700", "Amiri-Bold"]];
let fontCss = null;
const readDataUrl = (b) => new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(b); });
const toDataUrl = async (src) => readDataUrl(await (await fetch(src)).blob());
/** ملف PNG للطباعة بالخطوط مضمّنة. */
async function png(fmtId, logoHref) {
  fontCss ??= (await Promise.all(FONTS.map(async ([fam, st, w, file]) => `@font-face{font-family:"${fam}";font-style:${st};font-weight:${w};src:url(${await toDataUrl("fonts/" + file + ".ttf")})}`))).join("");
  const f = FORMATS[fmtId];
  const pxW = f.mm ? Math.round(f.w / 25.4 * f.dpi) : f.w, pxH = Math.round(pxW * f.h / f.w);
  const logo = logoHref && !logoHref.startsWith("data:") ? await toDataUrl(logoHref) : logoHref;
  const svg = renderSvg(fmtId, logo, `<style>${fontCss}</style>`).replace("<svg ", `<svg width="${pxW}" height="${pxH}" `);
  const img = new Image(); img.src = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" })); await img.decode();
  await new Promise((r) => setTimeout(r, 400));
  const c = document.createElement("canvas"); c.width = pxW; c.height = pxH; c.getContext("2d").drawImage(img, 0, 0, pxW, pxH);
  return new Promise((r, j) => c.toBlob((b) => (b ? r(b) : j(new Error("png"))), "image/png"));
}
window.TallaPoster = {
  TEMPLATES, PHRASES, FORMATS, qrRows,
  set(p) { P = { ...P, ...p }; },
  svg: (fmtId, logo) => renderSvg(fmtId, logo),
  png,
};
})();
