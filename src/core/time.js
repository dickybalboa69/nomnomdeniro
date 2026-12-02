// Dates, times and Turkish number formatting. Pure functions; no DOM.

export const TR_MON = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];
export const TR_MON_F = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];
export const TR_DAY = ["Pazar", "Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi"];
export const TR_DAY_S = ["Paz", "Pzt", "Sal", "Çar", "Per", "Cum", "Cmt"];

let clock = () => new Date();
/** Test hook: replace the clock. */
export function setClock(fn) {
  clock = fn || (() => new Date());
}
export const now = () => clock();

export const pad = (n) => String(n).padStart(2, "0");
export const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = () => ymd(now());

/** Parse "YYYY-MM-DD" as a local date. */
export function pd(s) {
  const [y, m, d] = String(s).split("-").map(Number);
  return new Date(y, m - 1, d);
}
export function addDays(s, n) {
  const d = pd(s);
  d.setDate(d.getDate() + n);
  return ymd(d);
}
/** Whole days from a to b (b − a). */
export const diffDays = (a, b) => Math.round((pd(b) - pd(a)) / 864e5);
export const weekday = (s) => pd(s).getDay();
export const isWeekend = (s) => {
  const g = weekday(s);
  return g === 0 || g === 6;
};
export function mondayOf(s) {
  const g = weekday(s);
  return addDays(s, g === 0 ? -6 : 1 - g);
}

export function toMin(hm) {
  if (!hm) return null;
  const [h, m] = String(hm).split(":").map(Number);
  return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : null;
}
export function fromMin(m) {
  const v = ((Math.round(m) % 1440) + 1440) % 1440;
  return `${pad(Math.floor(v / 60))}:${pad(v % 60)}`;
}
export const nowHM = () => {
  const d = now();
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
export const nowMin = () => {
  const d = now();
  return d.getHours() * 60 + d.getMinutes();
};

export const RE_DATE = /^\d{4}-\d{2}-\d{2}$/;
export const RE_TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/* ---------- formatting ---------- */

const comma = (s) => s.replace(".", ",");

/** One decimal, Turkish comma, no trailing ",0". */
export function n1(v) {
  if (v == null || Number.isNaN(+v)) return "–";
  return comma(String(Math.round(+v * 10) / 10));
}
/** Up to two decimals (litres). */
export function n2(v) {
  if (v == null || Number.isNaN(+v)) return "–";
  return comma(String(Math.round(+v * 100) / 100));
}
/** Signed with a real minus sign. */
export function sign(v, f = n1) {
  if (v == null || Number.isNaN(+v)) return "–";
  const r = Math.round(+v * 10) / 10;
  if (r === 0) return "0";
  return (r > 0 ? "+" : "−") + f(Math.abs(r));
}
/** Parse user number input with comma or dot. */
export function num(v) {
  if (v === "" || v == null) return null;
  const x = parseFloat(String(v).replace(",", "."));
  return Number.isNaN(x) ? null : x;
}

export const fd = (s) => {
  const d = pd(s);
  return `${d.getDate()} ${TR_MON[d.getMonth()]}`;
};
export const fdLong = (s) => {
  const d = pd(s);
  return `${d.getDate()} ${TR_MON_F[d.getMonth()]}`;
};
export const fdDay = (s) => `${fd(s)} ${TR_DAY_S[weekday(s)]}`;

/** Minutes → "1 sa 5 dk" / "35 dk". */
export function fhm(m) {
  const v = Math.round(Math.abs(m));
  const h = Math.floor(v / 60);
  const r = v % 60;
  if (!h) return `${r} dk`;
  return r ? `${h} sa ${r} dk` : `${h} sa`;
}
export function fdays(n) {
  if (n === 0) return "bugün";
  if (n === 1) return "yarın";
  if (n === -1) return "dün";
  return n > 0 ? `${n} gün sonra` : `${-n} gün önce`;
}
export function relDay(s) {
  const n = diffDays(today(), s);
  if (n === 0) return "Bugün";
  if (n === -1) return "Dün";
  if (n === 1) return "Yarın";
  return fdDay(s);
}
export function greeting(h = now().getHours()) {
  if (h < 5) return "İyi geceler";
  if (h < 12) return "Günaydın";
  if (h < 18) return "İyi günler";
  return "İyi akşamlar";
}
export const uid = (p) => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
export const clone = (o) => (o == null ? o : JSON.parse(JSON.stringify(o)));
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
