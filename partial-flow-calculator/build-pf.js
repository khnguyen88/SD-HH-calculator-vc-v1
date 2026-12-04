// Inlines lib/*.js into partial-flow-calculator.html (single offline file).
// Usage: node partial-flow-calculator/build-pf.js
"use strict";
const fs = require("fs");
const path = require("path");

const DIR = __dirname;
const SRC = path.join(DIR, "partial-flow-calculator-dev.html");
const OUT = path.join(DIR, "partial-flow-calculator.html");

let html = fs.readFileSync(SRC, "utf8");
let count = 0;
html = html.replace(/<script src="(lib\/[\w.-]+\.js)"><\/script>/g, (_, rel) => {
  count++;
  const js = fs.readFileSync(path.join(DIR, rel), "utf8").replace(/<\/script/gi, "<\/script");
  return "<script>/* " + rel + " */\n" + js + "\n</script>";
});
if (count !== 2) throw new Error("expected 2 lib scripts to inline, found " + count);
if (/<script[^>]+src=/i.test(html)) throw new Error("external <script src> remains");
fs.writeFileSync(OUT, html);
console.log("Built " + path.relative(process.cwd(), OUT) + " (" + Math.round(html.length / 1024) + " KB)");
