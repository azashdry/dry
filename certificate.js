// certificate.js - AdusTech
// Issues a verifiable certificate (saved in Firestore) and draws it as a PNG.
import { db } from "./firebase.js";
import { doc, getDoc, setDoc, updateDoc, serverTimestamp }
  from "https://www.gstatic.com/firebasejs/12.1.0/firebase-firestore.js";

const CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const newId = () => "AT-" + new Date().getFullYear() + "-" +
  Array.from(crypto.getRandomValues(new Uint8Array(6)), b => CHARS[b % CHARS.length]).join("");

// verify.html sits next to index.html, on whatever address the site is hosted.
// Canza wannan zuwa adireshin dandalin ka na dindindin (ka bar "" idan kana so ya bi adireshin da ake ciki).
const VERIFY_BASE = "https://azashdry.github.io/dry/";
export const verifyUrl = id => new URL("verify.html?id=" + encodeURIComponent(id), VERIFY_BASE || location.href).href;

function fmtDate(d) { return d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }); }

// Returns { id, name, course, date, instructor }. Re-uses the certificate if one was already issued.
export async function issueCertificate(user, enr, course) {
  const enrRef = doc(db, "enrollments", user.uid + "_" + course.id);
  let id = enr.certId, data;
  if (id) {
    const s = await getDoc(doc(db, "certificates", id));
    if (s.exists()) data = s.data();
    if (data?.revoked) throw new Error("This certificate has been revoked. Please contact an administrator.");
  }
  if (!data) {
    id = newId();
    // The name comes from the account record; the database rules reject anything else.
    const userRef = doc(db, "users", user.uid), u = await getDoc(userRef);
    let name = u.exists() ? u.data().name || "" : "";
    if (!name) {                       // older account with no saved name: save it once
      name = (user.displayName || "").trim();
      if (name.length < 3) throw new Error("Your account has no full name. Please contact an administrator.");
      await setDoc(userRef, u.exists() ? { name } : { name, email: user.email, role: "student" }, { merge: true });
    }
    data = { uid: user.uid, name, courseId: course.id,
      courseTitle: course.title, instructor: course.instructor || "", dateText: fmtDate(new Date()),
      issuedAt: serverTimestamp() };
    await setDoc(doc(db, "certificates", id), data);
    await updateDoc(enrRef, { certId: id });
    enr.certId = id;
  }
  let photo = "";
  try { const u = await getDoc(doc(db, "users", user.uid)); if (u.exists()) photo = u.data().photo || ""; } catch (e) {}
  return { id, name: data.name, course: data.courseTitle, date: data.dateText, instructor: data.instructor, photo };
}

function loadQr() {
  return window.qrcode ? Promise.resolve() : new Promise((ok, no) => {
    const s = document.createElement("script");
    s.src = "https://cdnjs.cloudflare.com/ajax/libs/qrcode-generator/1.4.4/qrcode.min.js";
    s.onload = ok; s.onerror = no; document.head.appendChild(s);
  });
}

if (typeof CanvasRenderingContext2D !== "undefined" && !CanvasRenderingContext2D.prototype.roundRect) {
  CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, r) {
    r = Math.min(r || 0, w / 2, h / 2);
    this.moveTo(x + r, y); this.arcTo(x + w, y, x + w, y + h, r); this.arcTo(x + w, y + h, x, y + h, r);
    this.arcTo(x, y + h, x, y, r); this.arcTo(x, y, x + w, y, r); this.closePath();
  };
}

function fit(ctx, text, weight, size, max, fam) {
  for (; size > 20; size -= 2) { ctx.font = weight + " " + size + "px " + (fam || "Inter,system-ui,sans-serif"); if (ctx.measureText(text).width <= max) break; }
  return size;
}
function diamond(ctx, cx, cy, r) { ctx.beginPath(); ctx.moveTo(cx, cy - r); ctx.lineTo(cx + r, cy); ctx.lineTo(cx, cy + r); ctx.lineTo(cx - r, cy); ctx.closePath(); }
function loadImg(src) {
  return new Promise(ok => { if (!src) return ok(null); const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src; });
}
// draw an image to fill a circle (like CSS object-fit: cover)
function coverCircle(x, img, cx, cy, r) {
  const sc = Math.max(2 * r / img.width, 2 * r / img.height), w = img.width * sc, h = img.height * sc;
  x.save(); x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.clip(); x.drawImage(img, cx - w / 2, cy - h / 2, w, h); x.restore();
}

// Colour themes: "emerald" (default), "ivory" (light), "midnight" (navy). Choose with c.theme.
const THEMES = {
  emerald: { bg: ["#021f14", "#05442a", "#02301d"], glow1: "rgba(15,178,74,.35)", glow2: "rgba(227,193,90,.18)", text: "#fff", muted: "rgba(255,255,255,.78)",
    gold: "#e3c15a", gold2: "#b8912f", goldMid: "#fff2b8", motifA: 1, pillText: "#03261a", inner: "#04321d", av: ["#0b6b37", "#04321d"], ini: "#e3c15a", qrBg: "#fff", qrInk: "#03261a" },
  ivory: { bg: ["#fffdf6", "#f6f1e1", "#ece5cc"], glow1: "rgba(15,178,74,.13)", glow2: "rgba(184,145,47,.16)", text: "#06311c", muted: "rgba(6,49,28,.72)",
    gold: "#b8912f", gold2: "#8a6a1c", goldMid: "#ecd48a", motifA: 1.6, pillText: "#fff", inner: "#fffdf6", av: ["#d6ead9", "#a6d1b1"], ini: "#06603a", qrBg: "#fff", qrInk: "#06311c" },
  midnight: { bg: ["#040a1d", "#0b1b4a", "#061031"], glow1: "rgba(47,107,255,.38)", glow2: "rgba(227,193,90,.16)", text: "#fff", muted: "rgba(255,255,255,.78)",
    gold: "#e3c15a", gold2: "#b8912f", goldMid: "#fff2b8", motifA: 1, pillText: "#050b1f", inner: "#071233", av: ["#1e3a8a", "#071233"], ini: "#e3c15a", qrBg: "#fff", qrInk: "#050b1f" }
};

export async function drawCertificate(c) {
  await loadQr();
  const [seal, photo] = await Promise.all([loadImg(new URL("icon-512.png", import.meta.url).href), loadImg(c.photo)]);
  const cv = document.createElement("canvas"); cv.width = 2400; cv.height = 1700;
  const x = cv.getContext("2d"); x.scale(2, 2);
  const SANS = "Inter,system-ui,sans-serif", SERIF = "Georgia,'Times New Roman',serif";
  const T = THEMES[c.theme] || THEMES.emerald, GOLD = T.gold, GOLD2 = T.gold2;
  const gold = (x0, y0, x1, y1) => { const g = x.createLinearGradient(x0, y0, x1, y1); g.addColorStop(0, GOLD); g.addColorStop(.5, T.goldMid); g.addColorStop(1, GOLD2); return g; };
  const spaced = (px) => { try { x.letterSpacing = px + "px"; } catch (e) {} };

  // background: deep emerald with soft glows
  let g = x.createLinearGradient(0, 0, 1200, 850);
  g.addColorStop(0, T.bg[0]); g.addColorStop(.55, T.bg[1]); g.addColorStop(1, T.bg[2]);
  x.fillStyle = g; x.fillRect(0, 0, 1200, 850);
  g = x.createRadialGradient(150, 800, 0, 150, 800, 520); g.addColorStop(0, T.glow1); g.addColorStop(1, "rgba(0,0,0,0)");
  x.fillStyle = g; x.fillRect(0, 0, 1200, 850);
  g = x.createRadialGradient(1000, 330, 0, 1000, 330, 380); g.addColorStop(0, T.glow2); g.addColorStop(1, "rgba(0,0,0,0)");
  x.fillStyle = g; x.fillRect(0, 0, 1200, 850);
  // diamond motif (from the AdusTech logo)
  x.strokeStyle = GOLD; x.lineJoin = "round";
  [[430, .10], [330, .10], [230, .12]].forEach(([r, a]) => { x.globalAlpha = Math.min(1, a * T.motifA); x.lineWidth = 1.6; diamond(x, 1000, 330, r); x.stroke(); });
  x.globalAlpha = 1;

  // double gold frame
  x.strokeStyle = gold(0, 0, 1200, 850); x.lineWidth = 3; x.strokeRect(26, 26, 1148, 798);
  x.globalAlpha = .45; x.lineWidth = 1; x.strokeRect(40, 40, 1120, 770); x.globalAlpha = 1;
  x.fillStyle = gold(0, 0, 1200, 850);
  [[26, 26], [1174, 26], [26, 824], [1174, 824]].forEach(([cx, cy]) => { diamond(x, cx, cy, 11); x.fill(); });

  // seal + school name
  const SX = 128, SY = 122, SR = 48;
  x.beginPath(); x.arc(SX, SY, SR + 6, 0, Math.PI * 2); x.fillStyle = gold(SX - 60, SY - 60, SX + 60, SY + 60); x.fill();
  if (seal) coverCircle(x, seal, SX, SY, SR); else { x.beginPath(); x.arc(SX, SY, SR, 0, Math.PI * 2); x.fillStyle = T.inner; x.fill(); }
  x.textBaseline = "alphabetic"; x.fillStyle = T.text; x.font = "700 15px " + SANS; spaced(2);
  x.fillText("ALIKO DANGOTE UNIVERSITY OF", 196, 108); x.fillText("SCIENCE & TECHNOLOGY, WUDIL", 196, 130);
  x.fillStyle = GOLD; x.font = "600 14px " + SANS; spaced(3); x.fillText("ADUSTECH LEARNING", 196, 156); spaced(0);

  // title + body (left column)
  x.fillStyle = GOLD; x.font = "600 19px " + SANS; spaced(7); x.fillText("CERTIFICATE OF COMPLETION", 84, 250); spaced(0);
  x.fillStyle = T.muted; x.font = "400 25px " + SERIF; x.fillText("This is proudly presented to", 84, 306);
  const name = c.name || "";
  const ns = fit(x, name, "italic 700", 88, 740, SERIF);
  x.fillStyle = T.text; x.fillText(name, 84, 306 + 24 + ns * .8);
  const ny = 306 + 24 + ns * .8 + 22;
  g = x.createLinearGradient(84, 0, 824, 0); g.addColorStop(0, GOLD); g.addColorStop(1, "rgba(184,145,47,0)");
  x.fillStyle = g; x.fillRect(84, ny, 740, 3);
  x.fillStyle = T.muted; x.font = "400 22px " + SANS; x.fillText("for successfully completing every lesson in", 84, ny + 52);
  x.fillStyle = T.text; fit(x, c.course || "", "700", 44, 740); x.fillText(c.course || "", 84, ny + 108);

  // participant photo (right)
  const PX = 985, PY = 322, PR = 112;
  x.beginPath(); x.arc(PX, PY, PR + 12, 0, Math.PI * 2); x.fillStyle = gold(PX - PR, PY - PR, PX + PR, PY + PR); x.fill();
  x.beginPath(); x.arc(PX, PY, PR + 5, 0, Math.PI * 2); x.fillStyle = T.inner; x.fill();
  if (photo) coverCircle(x, photo, PX, PY, PR);
  else {
    const pg = x.createLinearGradient(PX - PR, PY - PR, PX + PR, PY + PR); pg.addColorStop(0, T.av[0]); pg.addColorStop(1, T.av[1]);
    x.beginPath(); x.arc(PX, PY, PR, 0, Math.PI * 2); x.fillStyle = pg; x.fill();
    const ini = name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join("");
    x.fillStyle = T.ini; x.font = "700 78px " + SERIF; x.textAlign = "center"; x.fillText(ini, PX, PY + 27); x.textAlign = "left";
  }
  x.font = "700 13px " + SANS; spaced(3); const pl = "PARTICIPANT", pw = x.measureText(pl).width + 40;
  x.fillStyle = gold(PX - pw / 2, 0, PX + pw / 2, 0); x.beginPath(); x.roundRect(PX - pw / 2, PY + PR + 26, pw, 30, 15); x.fill();
  x.fillStyle = T.pillText; x.textAlign = "center"; x.fillText(pl, PX + 1.5, PY + PR + 46); x.textAlign = "left"; spaced(0);

  // footer meta
  let mx = 84;
  [[c.date, "DATE ISSUED"], [c.id, "CERTIFICATE ID"], c.instructor ? [c.instructor, "INSTRUCTOR"] : null].filter(Boolean).forEach(([v, l]) => {
    x.font = "600 20px " + SANS; x.fillStyle = T.text; x.fillText(v, mx, 742);
    const vw = x.measureText(v).width;
    x.font = "600 12px " + SANS; spaced(2); x.fillStyle = GOLD; x.fillText(l, mx, 768); const lw = x.measureText(l).width; spaced(0);
    mx += Math.max(lw, vw) + 56;
  });

  // QR
  x.fillStyle = T.qrBg; x.beginPath(); x.roundRect(968, 592, 148, 178, 18); x.fill();
  if (c.theme === "ivory") { x.strokeStyle = "rgba(184,145,47,.55)"; x.lineWidth = 1.5; x.stroke(); }
  const q = qrcode(0, "M"); q.addData(verifyUrl(c.id)); q.make();
  const n = q.getModuleCount(), m = 124 / n; x.fillStyle = T.qrInk;
  for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (q.isDark(r, k)) x.fillRect(980 + k * m, 604 + r * m, m + .3, m + .3);
  x.font = "600 11px " + SANS; x.textAlign = "center"; x.fillText("Scan to verify", 1042, 758); x.textAlign = "left";
  return cv;
}

export async function downloadCertificate(c) {
  const cv = await drawCertificate(c);
  const a = document.createElement("a");
  a.href = cv.toDataURL("image/png"); a.download = "AdusTech-Certificate-" + c.id + ".png"; a.click();
}
