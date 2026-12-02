// Every user-facing string is wrapped in $t()/$tk() with the Turkish text as key; the English
// dictionary must cover every key, and placeholder functions must return text.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import EN from "../src/i18n/en.js";
import { $t, setLang } from "../src/core/i18n.js";
import { setClock, n1, n2, fd, fdLong, fhm, fdays, TR_DAY } from "../src/core/time.js";

const KEY = /(?<![\w.])\$tk?\(\s*"((?:[^"\\]|\\.)*)"/g;
function files(dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) return f === "i18n" ? [] : files(p);
    return p.endsWith(".js") && !p.endsWith("core/i18n.js") ? [p] : [];
  });
}
const keys = new Map();
for (const f of files("src")) for (const m of readFileSync(f, "utf8").matchAll(KEY)) keys.set(JSON.parse('"' + m[1] + '"'), f);

test("every translation key has an English entry", () => {
  const missing = [...keys].filter(([k]) => !(k in EN)).map(([k, f]) => `${f}: ${k}`);
  assert.deepEqual(missing, []);
});

test("English entries are used and keep their placeholders", () => {
  const unused = Object.keys(EN).filter((k) => !keys.has(k));
  assert.deepEqual(unused, []);
  for (const [k, v] of Object.entries(EN)) {
    const ph = (k.match(/\{\w+\}/g) || []).sort();
    if (typeof v === "function") {
      const vals = Object.fromEntries(ph.map((p) => [p.slice(1, -1), 2]));
      assert.equal(typeof v(vals), "string", k);
      assert.doesNotMatch(v(vals), /\{\w+\}/, k);
    } else assert.deepEqual((v.match(/\{\w+\}/g) || []).sort(), ph, k);
  }
});

test("language switch changes text, numbers and dates", () => {
  setClock(() => new Date("2026-12-02T10:00:00"));
  setLang("en");
  try {
    assert.equal($t("Kaydet"), "Save");
    assert.equal($t("{n} gün", { n: 1 }), "1 day");
    assert.equal($t("{n} gün", { n: 3 }), "3 days");
    assert.equal(n1(78.3), "78.3");
    assert.equal(n2(2.75), "2.75");
    assert.equal(fd("2026-12-02"), "Dec 2");
    assert.equal(fdLong("2026-12-02"), "December 2");
    assert.equal(fhm(65), "1 h 5 min");
    assert.equal(fdays(-2), "2 days ago");
    assert.equal(TR_DAY[3], "Wednesday");
  } finally {
    setLang("tr");
  }
  assert.equal($t("Kaydet"), "Kaydet");
  assert.equal(n1(78.3), "78,3");
  assert.equal(fd("2026-12-02"), "2 Ara");
  assert.equal(TR_DAY[3], "Çarşamba");
});
