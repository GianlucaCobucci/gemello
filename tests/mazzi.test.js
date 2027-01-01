/* Controlla i file in docs/mazzi prima di pubblicare: node tests/mazzi.test.js */
"use strict";
var fs = require("fs"), path = require("path"), dir = path.join(__dirname, "..", "docs", "mazzi");
var BASIC = /^(Snow-Covered )?(Plains|Island|Swamp|Mountain|Forest|Wastes)$/;
var ids = JSON.parse(fs.readFileSync(path.join(dir, "indice.json"), "utf8")), bad = [];
fs.readdirSync(dir).forEach(function (f) { if (/\.txt$/.test(f) && ids.indexOf(f.slice(0, -4)) < 0) bad.push(f + ": manca in indice.json"); });
ids.forEach(function (id) {
  var total = 0, seen = {}, first = "", nome = "";
  fs.readFileSync(path.join(dir, id + ".txt"), "utf8").split(/\r?\n/).forEach(function (line) {
    var m = /^(\d+)\s+(.+?)\s*$/.exec(line), n = /^Nome:\s*(.+)$/.exec(line);
    if (n) nome = n[1];
    if (!m) return;
    first = first || m[2]; total += +m[1];
    if ((seen[m[2]] || +m[1] > 1) && !BASIC.test(m[2])) bad.push(id + ": carta doppia, " + m[2]);
    seen[m[2]] = true;
  });
  if (total !== 100) bad.push(id + ": " + total + " carte invece di 100");
  if (nome !== first) bad.push(id + ": la prima carta deve essere il comandante (" + nome + ")");
});
var seenOwn = {};
fs.readFileSync(path.join(dir, "..", "collezione.txt"), "utf8").split(/\r?\n/).forEach(function (n) {
  if (!n || n[0] === "#") return;
  var k = n.split(" // ")[0].toLowerCase();
  if (seenOwn[k]) bad.push("collezione: doppione, " + n);
  seenOwn[k] = true;
});
if (bad.length) { console.error(bad.join("\n")); process.exit(1); }
console.log(ids.length + " mazzi a posto");
