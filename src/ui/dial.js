// The day dial: a 24-hour watch face for today. Noon at the top, midnight at the bottom,
// time running clockwise. Arcs show sleep, training and work; dots are meals at their
// (shifted) times; the inner ring is water; a needle marks now.

import { raw, esc } from "../core/dom.js";

const SIZE = 340,
  C = SIZE / 2;
const R = { label: 158, tick: 148, act: 130, meal: 110, water: 92 };

/** Degrees clockwise from the top for minutes since midnight. */
export const angleOf = (min) => ((((min / 60 + 12) % 24) + 24) % 24) * 15;
const rad = (deg) => (deg * Math.PI) / 180;
const pt = (r, deg) => [C + r * Math.sin(rad(deg)), C - r * Math.cos(rad(deg))];
const f = (v) => Math.round(v * 100) / 100;

function arc(key, r, fromMin, toMin, cls, width) {
  if (fromMin == null || toMin == null) return "";
  const a1 = angleOf(fromMin);
  let len = (angleOf(toMin) - a1 + 360) % 360;
  if (len < 1.2) len = 1.2;
  return `<circle data-key="${key}" class="dial-arc ${cls}" cx="${C}" cy="${C}" r="${r}" pathLength="360"
    stroke-width="${width}" transform="rotate(-90 ${C} ${C})"
    style="stroke-dasharray:${f(len)} ${f(360 - len)};stroke-dashoffset:${f(-a1)}"></circle>`;
}

/**
 * m: {
 *   now: minutes, sleep:{from,to,planned}, train:{from,to,planned,live}, work:{from,to,planned,live},
 *   meals:[{id, min, state:"ok"|"off"|"skip"|"due"|"next"|"late"}], water: 0..1
 * }
 */
export function dial(m) {
  const ticks = [];
  for (let h = 0; h < 24; h++) {
    const deg = angleOf(h * 60);
    const major = h % 6 === 0;
    const [x1, y1] = pt(R.tick - (major ? 7 : 3.5), deg);
    const [x2, y2] = pt(R.tick + (major ? 1 : 0), deg);
    ticks.push(`<line class="dial-tick ${major ? "major" : ""}" x1="${f(x1)}" y1="${f(y1)}" x2="${f(x2)}" y2="${f(y2)}"></line>`);
  }
  const labels = [
    [0, "00"],
    [6, "06"],
    [12, "12"],
    [18, "18"],
  ]
    .map(([h, t]) => {
      const [x, y] = pt(R.label, angleOf(h * 60));
      return `<text class="dial-label" x="${f(x)}" y="${f(y + 4)}" text-anchor="middle">${t}</text>`;
    })
    .join("");

  const arcs = [];
  arcs.push(`<circle class="dial-track" cx="${C}" cy="${C}" r="${R.act}" stroke-width="12"></circle>`);
  const add = (key, seg, cls) => {
    if (!seg) return;
    if (seg.planned) arcs.push(arc(key + "-p", R.act, seg.planned[0], seg.planned[1], cls + " is-planned", 12));
    if (seg.from != null) arcs.push(arc(key, R.act, seg.from, seg.to, cls + (seg.live ? " is-live" : ""), 12));
  };
  add("sleep", m.sleep, "sleep");
  add("work", m.work, "work");
  add("train", m.train, "train");

  const meals = (m.meals || [])
    .map((x) => {
      const [cx, cy] = pt(R.meal, angleOf(x.min));
      const r = x.state === "next" ? 7 : 5.5;
      return `<g data-key="meal-${esc(x.id)}" class="dial-meal is-${x.state}">
        ${x.state === "next" ? `<circle class="halo" cx="${f(cx)}" cy="${f(cy)}" r="7"></circle>` : ""}
        <circle class="dot" cx="${f(cx)}" cy="${f(cy)}" r="${r}"></circle></g>`;
    })
    .join("");

  const wp = Math.max(0, Math.min(1, m.water || 0));
  const water = `<circle class="dial-water-track" cx="${C}" cy="${C}" r="${R.water}" stroke-width="6"></circle>
    <circle data-key="water" class="dial-water" cx="${C}" cy="${C}" r="${R.water}" stroke-width="6" pathLength="100"
      transform="rotate(-90 ${C} ${C})" style="stroke-dasharray:100 100;stroke-dashoffset:${f(100 - wp * 100)};opacity:${wp > 0 ? 1 : 0}"></circle>`;

  const nd = angleOf(m.now);
  const hand = `<g class="dial-hand" data-key="hand" style="transform:rotate(${f(nd)}deg)">
      <line x1="${C}" y1="${f(C - (R.meal + 12))}" x2="${C}" y2="${f(C - (R.tick + 3))}"></line>
      <circle cx="${C}" cy="${f(C - (R.tick + 3))}" r="4"></circle>
    </g>`;

  return raw(`<svg class="dial" viewBox="0 0 ${SIZE} ${SIZE}" aria-hidden="true">
    <g class="dial-ticks">${ticks.join("")}</g>
    ${labels}
    ${arcs.join("")}
    ${water}
    ${meals}
    ${hand}
  </svg>`);
}
