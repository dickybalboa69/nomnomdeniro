// Small view helpers shared by every screen. They return html`` fragments.

import { html, raw, cx } from "../core/dom.js";
import { icon } from "./icons.js";
import { $t } from "../core/i18n.js";

/** Screen header. o: { title, kicker?, sub?, back?: {href,label}, action? (html) } */
export function head(o) {
  return html`<header class="head">
    ${o.back || o.action
      ? html`<div class="head-top">
          ${o.back ? html`<a class="back" href="${o.back.href}">${icon("chevL", 22)}${o.back.label || $t("Geri")}</a>` : html`<span></span>`}
          ${o.action || ""}
        </div>`
      : ""}
    ${o.kicker ? html`<div class="head-kicker">${o.kicker}</div>` : ""}
    <h1 class="title">${o.title}</h1>
    ${o.sub ? html`<p class="subtitle">${o.sub}</p>` : ""}
  </header>`;
}

/** Section with a title and an optional right-aligned link/button. */
export function section(title, body, o = {}) {
  return html`<section class="section ${o.cls || ""}" ${o.key ? raw(`data-key="${o.key}"`) : ""}>
    ${title
      ? html`<div class="section-head">
          <h2 class="section-title">${title}</h2>
          ${o.link || ""}
        </div>`
      : ""}
    ${body}
  </section>`;
}

export const badge = (text, tone = "") => html`<span class="badge ${tone}">${text}</span>`;

/** Segmented control. opts: [[value,label]], cur, action, extra data attrs (object). */
export function seg(opts, cur, action, data = {}) {
  const extra = Object.entries(data)
    .map(([k, v]) => ` data-${k}="${String(v).replace(/"/g, "&quot;")}"`)
    .join("");
  return html`<div class="seg" role="group">
    ${opts.map(
      ([v, l]) =>
        html`<button type="button" aria-pressed="${String(v) === String(cur)}" data-a="${action}" data-v="${v}" ${raw(extra)}>${l}</button>`
    )}
  </div>`;
}

export function chip(label, pressed, action, data = {}, count) {
  const extra = Object.entries(data)
    .map(([k, v]) => ` data-${k}="${String(v).replace(/"/g, "&quot;")}"`)
    .join("");
  return html`<button type="button" class="chip" aria-pressed="${!!pressed}" data-a="${action}" ${raw(extra)}>
    ${label}${count != null ? html`<span class="count">${count}</span>` : ""}
  </button>`;
}

export function switchBtn(on, action, data = {}, label = "") {
  const extra = Object.entries(data)
    .map(([k, v]) => ` data-${k}="${String(v).replace(/"/g, "&quot;")}"`)
    .join("");
  return html`<button type="button" class="switch" role="switch" aria-checked="${!!on}" aria-label="${label}" data-a="${action}" ${raw(extra)}></button>`;
}

/** Number stepper with an editable value. */
export function stepper({ value, minus, plus, input, unit, size = "", data = {}, label = "" }) {
  const extra = Object.entries(data)
    .map(([k, v]) => ` data-${k}="${String(v).replace(/"/g, "&quot;")}"`)
    .join("");
  return html`<div>
    <div class="stepper ${size}">
      <button type="button" class="step-btn" data-a="${minus}" ${raw(extra)} aria-label="${$t("{x} azalt", { x: label })}">${icon("minus", 22)}</button>
      <input class="step-val" inputmode="decimal" autocomplete="off" value="${value ?? ""}" data-in="${input}" ${raw(extra)} aria-label="${label}" />
      <button type="button" class="step-btn" data-a="${plus}" ${raw(extra)} aria-label="${$t("{x} artır", { x: label })}">${icon("plus", 22)}</button>
    </div>
    ${unit ? html`<div class="step-unit">${unit}</div>` : ""}
  </div>`;
}

/** Labelled field. inner: html of the input. */
export const field = (label, inner, o = {}) =>
  html`<div class="${cx("field", o.cls)}">${label ? html`<label>${label}</label>` : ""}${inner}</div>`;

export function input({ type = "text", value = "", key, ph = "", attrs = "" }) {
  return html`<input class="input" type="${type}" value="${value ?? ""}" placeholder="${ph}" data-in="form" data-f="${key}" ${raw(attrs)} />`;
}
export function textarea({ value = "", key, ph = "", rows = 4 }) {
  return html`<textarea class="input" rows="${rows}" placeholder="${ph}" data-in="form" data-f="${key}">${value ?? ""}</textarea>`;
}

export const empty = (text, ic) => html`<div class="empty">${ic ? icon(ic, 28) : ""}${text}</div>`;

export const err = (msg) => (msg ? html`<p class="error mt8" role="alert">${msg}</p>` : "");

/** A tappable row. o: { a?, href?, data?, icon?, title, sub?, end?, cls? } */
export function li(o) {
  const extra = Object.entries(o.data || {})
    .map(([k, v]) => ` data-${k}="${String(v).replace(/"/g, "&quot;")}"`)
    .join("");
  const inner = html`${o.icon ? html`<span class="li-icon">${o.icon}</span>` : ""}
    <span class="li-main"><span class="li-title">${o.title}</span>${o.sub ? html`<span class="li-sub">${o.sub}</span>` : ""}</span>
    ${o.end != null ? html`<span class="li-end">${o.end}</span>` : ""}`;
  const key = o.key ? raw(` data-key="${o.key}"`) : "";
  if (o.href) return html`<a class="${cx("li", o.cls)}" href="${o.href}"${key}>${inner}</a>`;
  if (o.a) return html`<button type="button" class="${cx("li", o.cls)}" data-a="${o.a}"${raw(extra)}${key}>${inner}</button>`;
  return html`<div class="${cx("li", o.cls)}"${key}>${inner}</div>`;
}
