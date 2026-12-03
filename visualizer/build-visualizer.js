#!/usr/bin/env node
// Builds storm-drain-visualizer.html from the dev HTML by inlining SheetJS.
// Run: node visualizer/build-visualizer.js

const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname);
const DEV = path.join(ROOT, "storm-drain-visualizer-dev.html");
const OUT = path.join(ROOT, "storm-drain-visualizer.html");
// Shared with the main app build; the visualizer does not carry its own copy.
const SHEETJS = path.join(ROOT, "..", "drainage-calculator", "lib", "sheetjs-bundle.js");
// Spec 3 Task 22: share the Simple/Robust xlsx reader with the calculator.
const SHAPE_READER = path.join(ROOT, "..", "drainage-calculator", "lib", "xlsx-shape-reader.js");
// Spec 8a: share the calculation engine with the calculator.
const CALC_ENGINE = path.join(ROOT, "..", "drainage-calculator", "lib", "calc-engine.js");
const EXAMPLES_DATA = path.join(ROOT, "lib", "examples-data.js");
const EXAMPLES_RENDERER = path.join(ROOT, "lib", "examples-renderer.js");
const REFERENCES_DATA = path.join(ROOT, "lib", "references-data.js");
const REFERENCES_RENDERER = path.join(ROOT, "lib", "references-renderer.js");
const SENTINEL = "<!-- SHEETJS -->";

function build() {
  if (!fs.existsSync(DEV)) throw new Error("dev HTML not found: " + DEV);
  if (!fs.existsSync(SHEETJS)) throw new Error("sheetjs bundle not found: " + SHEETJS);
  if (!fs.existsSync(SHAPE_READER)) throw new Error("shape reader not found: " + SHAPE_READER);
  if (!fs.existsSync(CALC_ENGINE)) throw new Error("calc engine not found: " + CALC_ENGINE);

  const html = fs.readFileSync(DEV, "utf8");
  if (!html.includes(SENTINEL)) throw new Error("sentinel not found in dev HTML: " + SENTINEL);

  const bundle = fs.readFileSync(SHEETJS, "utf8");
  const scriptTag = "<script>\n/* ==== SheetJS (inlined by build-visualizer.js) ==== */\n"
                  + bundle
                  + "\n/* ==== end SheetJS ==== */\n</script>";
  // Use a function replacer so `$&` / `$$` sequences inside the minified bundle
  // are not interpreted as replacement patterns (the main build.js escapes `$`
  // for the same reason).
  let out = html.replace(SENTINEL, () => scriptTag);

  // Spec 3 Task 22: inline the shape reader after SheetJS so
  // window.__xlsxShapeReader is available before bootstrap. Match the
  // placeholder comment AND the dev-mode <script src="..."> that follows,
  // so the built file does not try to fetch the external file. Mirrors the
  // pattern in drainage-calculator/build.js (its xlsx-shape-reader inline).
  const shapeReaderSrc = fs.readFileSync(SHAPE_READER, "utf8");
  const shapeReaderRe = /<!--\s*XLSX_SHAPE_READER_PLACEHOLDER\s*-->[\s\S]*?<script src="\.\.\/drainage-calculator\/lib\/xlsx-shape-reader\.js"><\/script>/;
  if (!shapeReaderRe.test(out)) {
    throw new Error("XLSX_SHAPE_READER_PLACEHOLDER marker not found in dev HTML");
  }
  out = out.replace(
    shapeReaderRe,
    () => "<script>\n/* ==== xlsx-shape-reader (inlined by build-visualizer.js) ==== */\n"
        + shapeReaderSrc
        + "\n/* ==== end xlsx-shape-reader ==== */\n</script>"
  );

  // Spec 8a: inline the calc engine. Availability only for 8a — the
  // visualizer's own geometry code is untouched (de-dup is Spec 8d).
  const calcEngineSrc = fs.readFileSync(CALC_ENGINE, "utf8");
  const calcEngineRe = /<!--\s*CALC_ENGINE_PLACEHOLDER\s*-->[\s\S]*?<script src="\.\.\/drainage-calculator\/lib\/calc-engine\.js"><\/script>/;
  if (!calcEngineRe.test(out)) {
    throw new Error("CALC_ENGINE_PLACEHOLDER marker not found in dev HTML");
  }
  out = out.replace(
    calcEngineRe,
    () => "<script>\n/* ==== calc-engine (inlined by build-visualizer.js) ==== */\n"
        + calcEngineSrc
        + "\n/* ==== end calc-engine ==== */\n</script>"
  );

  // Spec 2026-12-01 xlsx-export-parity: embed the golden template
  // bytes + inline the shared xlsx-writer + inline the visualizer-side
  // adapter. The visualizer now has the same writer API the calculator
  // uses, so a project can be exported from either app.
  const goldenBytes = fs.readFileSync(
    path.join(ROOT, "..", "docs", "calc-templates", "template_advanced.xlsx")
  );
  const goldenB64 = goldenBytes.toString("base64");
  const goldenRe = /<!--\s*TEMPLATE_GOLDEN_B64_PLACEHOLDER\s*-->\s*<script>window\.__TEMPLATE_GOLDEN_B64\s*=\s*"[^"]*";<\/script>/;
  if (!goldenRe.test(out)) {
    throw new Error("TEMPLATE_GOLDEN_B64_PLACEHOLDER marker not found in visualizer dev HTML");
  }
  out = out.replace(goldenRe,
    () => '<script>window.__TEMPLATE_GOLDEN_B64 = "' + goldenB64 + '";</script>');

  const xlsxWriterSrc = fs.readFileSync(
    path.join(ROOT, "..", "drainage-calculator", "lib", "xlsx-writer.js"),
    "utf8"
  );
  const xlsxWriterRe = /<!--\s*XLSX_WRITER_PLACEHOLDER\s*-->[\s\S]*?<script src="\.\.\/drainage-calculator\/lib\/xlsx-writer\.js"><\/script>/;
  if (!xlsxWriterRe.test(out)) {
    throw new Error("XLSX_WRITER_PLACEHOLDER marker not found in visualizer dev HTML");
  }
  out = out.replace(xlsxWriterRe,
    () => "<script>\n/* ==== xlsx-writer (inlined by build-visualizer.js) ==== */\n"
        + xlsxWriterSrc
        + "\n/* ==== end xlsx-writer ==== */\n</script>");

  const xlsxAdapterSrc = fs.readFileSync(
    path.join(ROOT, "lib", "xlsx-export-adapter.js"), "utf8"
  );
  const xlsxAdapterRe = /<!--\s*XLSX_EXPORT_ADAPTER_PLACEHOLDER\s*-->[\s\S]*?<script src="\.\/lib\/xlsx-export-adapter\.js"><\/script>/;
  if (!xlsxAdapterRe.test(out)) {
    throw new Error("XLSX_EXPORT_ADAPTER_PLACEHOLDER marker not found in visualizer dev HTML");
  }
  out = out.replace(xlsxAdapterRe,
    () => "<script>\n/* ==== xlsx-export-adapter (inlined by build-visualizer.js) ==== */\n"
        + xlsxAdapterSrc
        + "\n/* ==== end xlsx-export-adapter ==== */\n</script>");

  // Spec: 2026-11-30 Visualizer Examples view. Inline both lib modules
  // after calc-engine so the renderer can read window.__calcEngine.
  const examplesDataSrc = fs.readFileSync(EXAMPLES_DATA, "utf8");
  const examplesDataRe = /<!--\s*EXAMPLES_DATA_PLACEHOLDER\s*-->[\s\S]*?<script src="\.\/lib\/examples-data\.js"><\/script>/;
  if (!examplesDataRe.test(out)) {
    throw new Error("EXAMPLES_DATA_PLACEHOLDER marker not found in dev HTML");
  }
  out = out.replace(
    examplesDataRe,
    () => "<script>\n/* ==== examples-data (inlined by build-visualizer.js) ==== */\n"
        + examplesDataSrc
        + "\n/* ==== end examples-data ==== */\n</script>"
  );

  const examplesRendererSrc = fs.readFileSync(EXAMPLES_RENDERER, "utf8");
  const examplesRendererRe = /<!--\s*EXAMPLES_RENDERER_PLACEHOLDER\s*-->[\s\S]*?<script src="\.\/lib\/examples-renderer\.js"><\/script>/;
  if (!examplesRendererRe.test(out)) {
    throw new Error("EXAMPLES_RENDERER_PLACEHOLDER marker not found in dev HTML");
  }
  out = out.replace(
    examplesRendererRe,
    () => "<script>\n/* ==== examples-renderer (inlined by build-visualizer.js) ==== */\n"
        + examplesRendererSrc
        + "\n/* ==== end examples-renderer ==== */\n</script>"
  );

  // Spec: 2026-12-01 References & Lookup Tables.
  const referencesDataSrc = fs.readFileSync(REFERENCES_DATA, "utf8");
  const referencesDataRe = /<!--\s*REFERENCES_DATA_PLACEHOLDER\s*-->[\s\S]*?<script src="\.\/lib\/references-data\.js"><\/script>/;
  if (!referencesDataRe.test(out)) {
    throw new Error("REFERENCES_DATA_PLACEHOLDER marker not found in dev HTML");
  }
  out = out.replace(
    referencesDataRe,
    () => "<script>\n/* ==== references-data (inlined by build-visualizer.js) ==== */\n"
        + referencesDataSrc
        + "\n/* ==== end references-data ==== */\n</script>"
  );

  const referencesRendererSrc = fs.readFileSync(REFERENCES_RENDERER, "utf8");
  const referencesRendererRe = /<!--\s*REFERENCES_RENDERER_PLACEHOLDER\s*-->[\s\S]*?<script src="\.\/lib\/references-renderer\.js"><\/script>/;
  if (!referencesRendererRe.test(out)) {
    throw new Error("REFERENCES_RENDERER_PLACEHOLDER marker not found in dev HTML");
  }
  out = out.replace(
    referencesRendererRe,
    () => "<script>\n/* ==== references-renderer (inlined by build-visualizer.js) ==== */\n"
        + referencesRendererSrc
        + "\n/* ==== end references-renderer ==== */\n</script>"
  );

  fs.writeFileSync(OUT, out, "utf8");
  const kb = Math.round(fs.statSync(OUT).size / 1024);
  console.log("visualizer: built OK (" + kb + " KB) -> " + OUT);
}

try { build(); }
catch (err) { console.error("visualizer build failed:", err.message); process.exit(1); }
