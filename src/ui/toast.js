// Transient messages at the bottom of the screen, optionally with an Undo action.

import { S, invalidate } from "../core/state.js";
import { html } from "../core/dom.js";
import { icon } from "./icons.js";
import { $t } from "../core/i18n.js";

let seq = 0;
const timers = new Map();

/**
 * Show a toast. opts: { undo: () => void, kind: "error" | "", ms }
 * Returns the toast id.
 */
export function toast(text, opts = {}) {
  const id = ++seq;
  const t = { id, text, kind: opts.kind || "", undo: opts.undo || null, leaving: false };
  S.toasts.filter((x) => !x.leaving).forEach((x) => dismiss(x.id));
  S.toasts = [...S.toasts, t];
  const ms = opts.ms ?? (t.kind === "error" ? 7000 : t.undo ? 5000 : 2600);
  timers.set(id, setTimeout(() => dismiss(id), ms));
  invalidate();
  return id;
}

export function dismiss(id) {
  const t = S.toasts.find((x) => x.id === id);
  if (!t || t.leaving) return;
  clearTimeout(timers.get(id));
  timers.delete(id);
  t.leaving = true;
  invalidate();
  setTimeout(() => {
    S.toasts = S.toasts.filter((x) => x.id !== id);
    invalidate();
  }, 260);
}

export function undoToast(id) {
  const t = S.toasts.find((x) => x.id === id);
  if (t && t.undo) {
    const fn = t.undo;
    t.undo = null;
    try {
      fn();
    } catch (e) {
      /* the undo target may be gone */
    }
  }
  dismiss(id);
}

export function toastsView() {
  return html`${S.toasts.map(
    (t) => html`<div class="toast ${t.kind === "error" ? "is-error" : ""} ${t.leaving ? "is-leaving" : ""}"
      data-key="t${t.id}" role="status">
      <span class="toast-text">${t.text}</span>
      ${t.undo ? html`<button class="toast-btn" data-a="toastUndo" data-id="${t.id}">${$t("Geri al")}</button>` : ""}
      ${t.kind === "error"
        ? html`<button class="toast-x" data-a="toastClose" data-id="${t.id}" aria-label="${$t("Kapat")}">${icon("x", 18)}</button>`
        : ""}
    </div>`
  )}`;
}
