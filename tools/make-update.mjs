// Make a weekly update pack for the Android app from plain document files.
//
//   node tools/make-update.mjs --note "Yeni liste ve ölçüm" \
//     plans/2027-01-04=plan.json measurements/2027-01-04=olcum.json > guncelleme.json
//
// Each argument is <path>=<json file>; the file holds the document data exactly as the app
// stores it (see the shape notes at the top of src/domain/*.js). The user loads the pack in
// Ayarlar → Güncelleme ve yedek.

import { readFileSync } from "node:fs";

const args = process.argv.slice(2);
let note = "";
const docs = {};
const remove = [];
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === "--note") note = args[++i] || "";
  else if (a === "--remove") remove.push(args[++i]);
  else {
    const [path, file] = a.split("=");
    if (!path || !file) throw new Error("expected <path>=<file.json>, got " + a);
    docs[path] = JSON.parse(readFileSync(file, "utf8"));
  }
}
const created = new Date().toISOString().slice(0, 10);
process.stdout.write(JSON.stringify({ nnd: "update", v: 1, created, note, docs, remove }, null, 1) + "\n");
