/* build-qaqc.js — inlines every dependency into one offline HTML file.
   Order matters: SheetJS, then the calc engine, then the shape reader,
   then this app's three modules. Run after every dev-file edit. */
const fs = require("fs");
const path = require("path");

const HERE = __dirname;
const SHARED = path.join(HERE, "..", "drainage-calculator", "lib");

const dev = fs.readFileSync(
  path.join(HERE, "qa-qc-checker-dev.html"), "utf8");

// SheetJS goes in through the same comment placeholder the other two apps use.
const bundle = fs.readFileSync(path.join(SHARED, "sheetjs-bundle.js"), "utf8");
if (dev.indexOf("/* SHEETJS_BUNDLE */") === -1) {
  throw new Error("SHEETJS_BUNDLE placeholder missing from the dev file");
}
let out = dev.replace("/* SHEETJS_BUNDLE */", () => bundle);

// Each entry: marker comment, the dev-mode script tag to replace, source path.
const INLINES = [
  ["CALC_ENGINE_PLACEHOLDER",
   '<script src="../drainage-calculator/lib/calc-engine.js"></script>',
   path.join(SHARED, "calc-engine.js")],
  ["XLSX_SHAPE_READER_PLACEHOLDER",
   '<script src="../drainage-calculator/lib/xlsx-shape-reader.js"></script>',
   path.join(SHARED, "xlsx-shape-reader.js")],
  ["QAQC_ADAPTER_PLACEHOLDER",
   '<script src="lib/qaqc-adapter.js"></script>',
   path.join(HERE, "lib", "qaqc-adapter.js")],
  ["QAQC_RECOMPUTE_PLACEHOLDER",
   '<script src="lib/qaqc-recompute.js"></script>',
   path.join(HERE, "lib", "qaqc-recompute.js")],
  ["QAQC_RULES_PLACEHOLDER",
   '<script src="lib/qaqc-rules.js"></script>',
   path.join(HERE, "lib", "qaqc-rules.js")],
];

for (const [marker, tag, srcPath] of INLINES) {
  const re = new RegExp("<!--\\s*" + marker + "\\s*-->[\\s\\S]*?"
    + tag.replace(/[.*+?^${}()|[\]\\\/]/g, "\\$&"));
  if (!re.test(out)) {
    throw new Error("Marker or script tag missing for " + marker
      + " — the built file would reference an external script, which breaks "
      + "the single-file offline rule.");
  }
  const src = fs.readFileSync(srcPath, "utf8");
  // Function replacer: a string replacement would interpret $& and $$.
  out = out.replace(re, () => "<script>\n" + src + "\n</script>");
}

if (out.indexOf("<script src=") !== -1) {
  throw new Error("Built output still contains a <script src=> — refusing "
    + "to write a file that is not self-contained.");
}

fs.writeFileSync(path.join(HERE, "qa-qc-checker.html"), out);
console.log("Wrote qa-qc-checker.html (" + (out.length / 1024).toFixed(0)
  + " KB)");
