// Number tickers: an element with data-tick="<number>" counts from its previous value to the
// new one when a render changes it. The markup always carries the final text, so a skipped
// animation (reduced motion, background tab) still shows the right number.

import { afterRender, reducedMotion } from "../core/render.js";
import { n1, n2 } from "../core/time.js";

const FMT = { n1, n2, int: (v) => String(Math.round(v)) };
const last = new WeakMap();

afterRender(() => {
  document.querySelectorAll("[data-tick]").forEach((el) => {
    const to = parseFloat(el.dataset.tick);
    const from = last.get(el);
    last.set(el, to);
    if (from == null || from === to || !Number.isFinite(to) || reducedMotion() || document.hidden) return;
    const fmt = FMT[el.dataset.fmt] || n1;
    const t0 = performance.now(),
      dur = 520;
    const step = (now) => {
      if (last.get(el) !== to) return; // a newer value took over
      const k = Math.min(1, (now - t0) / dur);
      const e = 1 - Math.pow(1 - k, 3);
      el.textContent = fmt(from + (to - from) * e);
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
});
