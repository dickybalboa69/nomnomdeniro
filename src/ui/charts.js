// SVG charts: a smooth time-series line (with optional goal path and projection),
// bars, and rings. Lines draw in on first paint; touching a chart scrubs through
// its points with a tooltip. Scrubbing is imperative (no re-render per pointer move).

import { html, raw, esc } from "../core/dom.js";
import { pd } from "../core/time.js";

const models = new Map();
const W = 340;

const fx = (v) => Math.round(v * 10) / 10;
const dayNum = (s) => Math.round(pd(s).getTime() / 864e5);

/** Monotone cubic (Fritsch–Carlson) path through points; never overshoots the data. */
function smoothPath(P) {
  const n = P.length;
  if (!n) return "";
  if (n === 1) return `M${fx(P[0][0])},${fx(P[0][1])}`;
  if (n === 2) return `M${fx(P[0][0])},${fx(P[0][1])}L${fx(P[1][0])},${fx(P[1][1])}`;
  const dx = [],
    dy = [],
    m = [];
  for (let i = 0; i < n - 1; i++) {
    dx.push(P[i + 1][0] - P[i][0]);
    dy.push(P[i + 1][1] - P[i][1]);
    m.push(dy[i] / (dx[i] || 1e-6));
  }
  const t = [m[0]];
  for (let i = 1; i < n - 1; i++) t.push(m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2);
  t.push(m[n - 2]);
  for (let i = 0; i < n - 1; i++) {
    if (m[i] === 0) {
      t[i] = 0;
      t[i + 1] = 0;
      continue;
    }
    const a = t[i] / m[i],
      b = t[i + 1] / m[i],
      s = a * a + b * b;
    if (s > 9) {
      const k = 3 / Math.sqrt(s);
      t[i] = k * a * m[i];
      t[i + 1] = k * b * m[i];
    }
  }
  let d = `M${fx(P[0][0])},${fx(P[0][1])}`;
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3;
    d += `C${fx(P[i][0] + h)},${fx(P[i][1] + t[i] * h)} ${fx(P[i + 1][0] - h)},${fx(P[i + 1][1] - t[i + 1] * h)} ${fx(P[i + 1][0])},${fx(P[i + 1][1])}`;
  }
  return d;
}

function niceTicks(lo, hi, count = 4) {
  const span = hi - lo || 1;
  const raw0 = span / count;
  const p = Math.pow(10, Math.floor(Math.log10(raw0)));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * p).find((s) => span / s <= count) || 10 * p;
  const a = Math.floor(lo / step) * step,
    b = Math.ceil(hi / step) * step;
  const out = [];
  for (let v = a; v <= b + 1e-9; v += step) out.push(Math.round(v * 1000) / 1000);
  return out;
}

/**
 * Time-series line chart.
 * o: { id, pts:[{d:"YYYY-MM-DD", v:number, tip?:string}], goal?:{from:{d,v}, to:{d,v}},
 *      proj?:{from:{d,v}, to:{d,v}}, fmt:(v)=>string, xfmt:(d)=>string, h?:number, minSpan?:number, tone? }
 */
export function lineChart(o) {
  const H = o.h || 190;
  const L = 4,
    R = W - 36,
    T = 14,
    B = H - 24;
  const pts = o.pts.filter((p) => p.v != null && !Number.isNaN(+p.v));
  if (!pts.length) return "";
  const extra = [o.goal?.from, o.goal?.to, o.proj?.from, o.proj?.to].filter(Boolean);
  const all = pts.concat(extra);
  let x0 = Math.min(...all.map((p) => dayNum(p.d))),
    x1 = Math.max(...all.map((p) => dayNum(p.d)));
  if (x1 - x0 < 6) x1 = x0 + 6;
  let y0 = Math.min(...all.map((p) => +p.v)),
    y1 = Math.max(...all.map((p) => +p.v));
  const minSpan = o.minSpan ?? 2;
  if (y1 - y0 < minSpan) {
    const c = (y0 + y1) / 2;
    y0 = c - minSpan / 2;
    y1 = c + minSpan / 2;
  }
  const ticks = niceTicks(y0, y1, 3);
  y0 = Math.min(y0, ticks[0]);
  y1 = Math.max(y1, ticks[ticks.length - 1]);
  const sx = (d) => L + ((dayNum(d) - x0) / (x1 - x0)) * (R - L);
  const sy = (v) => B - ((v - y0) / (y1 - y0 || 1)) * (B - T);
  const P = pts.map((p) => [sx(p.d), sy(+p.v)]);
  const line = smoothPath(P);
  const area = line + `L${fx(P[P.length - 1][0])},${B}L${fx(P[0][0])},${B}Z`;
  const gid = "g-" + o.id;
  const tone = o.tone || "var(--ink)";
  const fmt = o.fmt || ((v) => String(v));
  const xfmt = o.xfmt || ((d) => d);

  // x labels: first, last data point and goal end (if far enough apart)
  const xl = [];
  const pushX = (d) => {
    const x = sx(d);
    if (xl.every((q) => Math.abs(q.x - x) > 56)) xl.push({ x, d });
  };
  pushX(pts[0].d);
  pushX(pts[pts.length - 1].d);
  if (o.goal) pushX(o.goal.to.d);

  models.set(o.id, {
    xs: P.map((p) => p[0] / W),
    ys: P.map((p) => p[1] / H),
    tips: pts.map((p) => p.tip || fmt(+p.v)),
  });

  return html`<div class="chart" data-chart="${o.id}" data-key="chart-${o.id}">
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${o.label || ""}">
      <defs>
        <linearGradient id="${gid}" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stop-color="${tone}" stop-opacity="0.14"></stop>
          <stop offset="1" stop-color="${tone}" stop-opacity="0"></stop>
        </linearGradient>
      </defs>
      <g class="grid">
        ${ticks.map((v) => raw(`<line x1="${L}" x2="${R}" y1="${fx(sy(v))}" y2="${fx(sy(v))}"></line>`))}
      </g>
      <g class="axis">
        ${ticks.map((v) => raw(`<text x="${W - 2}" y="${fx(sy(v) + 4)}" text-anchor="end">${esc(fmt(v))}</text>`))}
        ${xl.map((q, i) =>
          raw(`<text x="${fx(Math.min(Math.max(q.x, L + 16), R - 16))}" y="${H - 6}" text-anchor="${i === 0 ? "start" : "middle"}">${esc(xfmt(q.d))}</text>`)
        )}
      </g>
      ${o.goal
        ? raw(`<path class="goal" d="M${fx(sx(o.goal.from.d))},${fx(sy(o.goal.from.v))}L${fx(sx(o.goal.to.d))},${fx(sy(o.goal.to.v))}"></path>
               <circle cx="${fx(sx(o.goal.to.d))}" cy="${fx(sy(o.goal.to.v))}" r="4" fill="var(--accent)"></circle>`)
        : ""}
      ${o.proj
        ? raw(`<path class="proj" d="M${fx(sx(o.proj.from.d))},${fx(sy(o.proj.from.v))}L${fx(sx(o.proj.to.d))},${fx(sy(o.proj.to.v))}"></path>`)
        : ""}
      <path class="area" d="${area}" fill="url(#${gid})"></path>
      <path class="line" d="${line}" pathLength="1" style="stroke:${tone}"></path>
      ${P.map((p, i) =>
        raw(`<circle class="pt ${i === P.length - 1 ? "last" : ""}" cx="${fx(p[0])}" cy="${fx(p[1])}" r="${i === P.length - 1 ? 4.5 : 3.5}" style="animation-delay:${300 + i * 60}ms;${tone !== "var(--ink)" ? `stroke:${tone};` : ""}${i === P.length - 1 && tone !== "var(--ink)" ? `fill:${tone}` : ""}"></circle>`)
      )}
    </svg>
    <div class="chart-scrub" data-keep>
      <div class="scrub-line"></div>
      <div class="scrub-dot"></div>
      <div class="scrub-tip"></div>
    </div>
  </div>`;
}

/**
 * Bar chart. o: { id, bars:[{label, v, tone?, tip?}], max?, target?, fmt, h? }
 */
export function barChart(o) {
  const H = o.h || 128;
  const T = 10,
    B = H - 24,
    n = o.bars.length;
  if (!n) return "";
  const max = Math.max(o.max || 0, o.target || 0, ...o.bars.map((b) => b.v || 0)) || 1;
  const slot = W / n;
  const bw = Math.min(o.barW || 22, slot * 0.62);
  const sy = (v) => B - (v / max) * (B - T);
  const xs = [],
    ys = [],
    tips = [];
  const rects = o.bars.map((b, i) => {
    const x = i * slot + (slot - bw) / 2;
    const v = Math.max(0, b.v || 0);
    const y = sy(v);
    const h = Math.max(v > 0 ? 3 : 0, B - y);
    xs.push((x + bw / 2) / W);
    ys.push((B - h) / H);
    tips.push(b.tip || (o.fmt ? o.fmt(v) : String(v)));
    const r = Math.min(6, bw / 2);
    return raw(
      `<rect class="bar-rect ${b.tone || ""}" x="${fx(x)}" y="${fx(B - h)}" width="${fx(bw)}" height="${fx(h)}" rx="${fx(r)}" style="animation-delay:${i * 35}ms"></rect>` +
        `<text x="${fx(x + bw / 2)}" y="${H - 6}" text-anchor="middle">${esc(b.label)}</text>`
    );
  });
  models.set(o.id, { xs, ys, tips });
  return html`<div class="chart" data-chart="${o.id}" data-key="chart-${o.id}">
    <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${o.label || ""}">
      <g class="axis">${rects}</g>
      ${o.target ? raw(`<line class="target" x1="0" x2="${W}" y1="${fx(sy(o.target))}" y2="${fx(sy(o.target))}"></line>`) : ""}
    </svg>
    <div class="chart-scrub" data-keep>
      <div class="scrub-line" style="display:none"></div>
      <div class="scrub-dot" style="display:none"></div>
      <div class="scrub-tip"></div>
    </div>
  </div>`;
}

/** Progress ring. pct 0..1. */
export function ring({ size = 64, stroke = 6, pct = 0, tone = "var(--ink)", track = "var(--surface-2)", key = "" }) {
  const r = (size - stroke) / 2;
  const p = Math.max(0, Math.min(1, pct || 0));
  return raw(`<svg class="ring" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true" data-key="ring-${esc(key)}">
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${track}" stroke-width="${stroke}"></circle>
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${tone}" stroke-width="${stroke}" stroke-linecap="round"
      pathLength="100" stroke-dasharray="100 100" transform="rotate(-90 ${size / 2} ${size / 2})"
      style="stroke-dashoffset:${fx(100 - p * 100)};opacity:${p > 0 ? 1 : 0};transition:stroke-dashoffset 900ms var(--spring),opacity 200ms linear"></circle>
  </svg>`);
}

/* ---------- scrubbing ---------- */

let active = null;

function scrubAt(el, clientX) {
  const m = models.get(el.dataset.chart);
  if (!m || !m.xs.length) return;
  const rect = el.getBoundingClientRect();
  const fxp = (clientX - rect.left) / rect.width;
  let best = 0;
  m.xs.forEach((x, i) => {
    if (Math.abs(x - fxp) < Math.abs(m.xs[best] - fxp)) best = i;
  });
  const ov = el.querySelector(".chart-scrub");
  if (!ov) return;
  const lx = m.xs[best] * 100 + "%";
  const line = ov.querySelector(".scrub-line"),
    dot = ov.querySelector(".scrub-dot"),
    tip = ov.querySelector(".scrub-tip");
  line.style.left = lx;
  dot.style.left = lx;
  dot.style.top = m.ys[best] * 100 + "%";
  tip.style.left = `clamp(36px, ${lx}, calc(100% - 36px))`;
  tip.style.top = `calc(${m.ys[best] * 100}% - 10px)`;
  tip.textContent = m.tips[best];
  if (active && active.i !== best) {
    try {
      if (navigator.vibrate) navigator.vibrate(4);
    } catch (e) {
      /* optional */
    }
  }
  if (active) active.i = best;
}

document.addEventListener("pointerdown", (e) => {
  const el = e.target.closest && e.target.closest(".chart[data-chart]");
  if (!el) return;
  active = { el, i: -1, x0: e.clientX, y0: e.clientY, locked: e.pointerType === "mouse" };
  el.classList.add("is-scrub");
  scrubAt(el, e.clientX);
});
document.addEventListener(
  "pointermove",
  (e) => {
    if (!active) {
      // hover on desktop
      const el = e.pointerType === "mouse" && e.target.closest && e.target.closest(".chart[data-chart]");
      document.querySelectorAll(".chart.is-hover").forEach((c) => {
        if (c !== el) c.classList.remove("is-hover", "is-scrub");
      });
      if (el) {
        el.classList.add("is-hover", "is-scrub");
        scrubAt(el, e.clientX);
      }
      return;
    }
    if (!active.locked) {
      const dx = Math.abs(e.clientX - active.x0),
        dy = Math.abs(e.clientY - active.y0);
      if (dy > 8 && dy > dx) {
        active.el.classList.remove("is-scrub"); // the page is scrolling
        active = null;
        return;
      }
      if (dx > 6) active.locked = true;
    }
    scrubAt(active.el, e.clientX);
  },
  { passive: true }
);
const end = () => {
  if (!active) return;
  const el = active.el;
  active = null;
  setTimeout(() => {
    if (!active || active.el !== el) el.classList.remove("is-scrub");
  }, 1400);
};
document.addEventListener("pointerup", end);
document.addEventListener("pointercancel", end);
