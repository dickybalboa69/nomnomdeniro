// Build one of the two targets from the same sources.
//   node build.mjs [--min] --target=artifact  → dist/index.html  (claude.ai artifact; runtime from window.claude)
//   node build.mjs [--min] --target=android   → www/index.html + www/fonts (Capacitor webDir; offline, local data)
// The JS (ES modules under src/) is bundled into one IIFE and inlined with the CSS.
import { build, transform } from "esbuild";
import { readFile, writeFile, mkdir, copyFile } from "node:fs/promises";

const arg = (k, d) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || "").split("=")[1] || d;
const target = arg("target", "artifact");
const min = process.argv.includes("--min");
if (!["artifact", "android"].includes(target)) throw new Error("unknown target " + target);
const android = target === "android";
const pkg = JSON.parse(await readFile("package.json", "utf8"));

const js = await build({
  entryPoints: [android ? "src/app.android.js" : "src/app.js"],
  bundle: true,
  format: "iife",
  target: ["chrome111", "safari16.4", "firefox115"],
  write: false,
  minify: min,
  legalComments: "none",
  charset: "utf8",
  define: { __NND_TARGET__: JSON.stringify(target), __NND_VERSION__: JSON.stringify(pkg.version) },
});
let code = js.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");

let css = (await Promise.all(["tokens", "base", "components", "screens"].map((n) => readFile(`src/styles/${n}.css`, "utf8")))).join("\n");
if (min) css = (await transform(css, { loader: "css", minify: true })).code;

const tpl = await readFile(android ? "src/index.android.html" : "src/index.html", "utf8");
const out = tpl.replace("/*__CSS__*/", () => css).replace("/*__JS__*/", () => code);
const dir = android ? "www" : "dist";
await mkdir(dir, { recursive: true });
await writeFile(`${dir}/index.html`, out);
if (android) {
  await mkdir("www/fonts", { recursive: true });
  const F = "node_modules/@fontsource-variable";
  await copyFile(`${F}/inter/files/inter-latin-wght-normal.woff2`, "www/fonts/inter-latin.woff2");
  await copyFile(`${F}/inter/files/inter-latin-ext-wght-normal.woff2`, "www/fonts/inter-latin-ext.woff2");
  await copyFile(`${F}/inter-tight/files/inter-tight-latin-wght-normal.woff2`, "www/fonts/inter-tight-latin.woff2");
  await copyFile(`${F}/inter-tight/files/inter-tight-latin-ext-wght-normal.woff2`, "www/fonts/inter-tight-latin-ext.woff2");
}
console.log(`${target}: ${dir}/index.html ${(out.length / 1024).toFixed(1)} KB (js ${(code.length / 1024).toFixed(1)} KB, css ${(css.length / 1024).toFixed(1)} KB)`);
