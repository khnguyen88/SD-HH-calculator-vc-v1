// Shared test harness: boots the dev HTML in jsdom and exposes its globals.
const fs = require("fs");
const path = require("path");
const { JSDOM } = require("jsdom");

const DEV_HTML_PATH = path.join(__dirname, "..", "storm-drain-visualizer-dev.html");
const SHAPE_READER_PATH = path.join(__dirname, "..", "..",
  "drainage-calculator", "lib", "xlsx-shape-reader.js");
const CALC_ENGINE_PATH = path.join(__dirname, "..", "..",
  "drainage-calculator", "lib", "calc-engine.js");
const EXAMPLES_DATA_PATH = path.join(__dirname, "..", "lib", "examples-data.js");
const EXAMPLES_RENDERER_PATH = path.join(__dirname, "..", "lib", "examples-renderer.js");
const REFERENCES_DATA_PATH = path.join(__dirname, "..", "lib", "references-data.js");
const REFERENCES_RENDERER_PATH = path.join(__dirname, "..", "lib", "references-renderer.js");

function loadVisualizer(extraHeadScripts, opts) {
  opts = opts || {};
  let html = fs.readFileSync(DEV_HTML_PATH, "utf8");

  // Spec 5 fix: jsdom can't resolve <script src="../drainage-calculator/...">
  // because the dev file lives at an unusual relative path. Inline the
  // shape reader source directly into the HTML so jsdom never has to fetch
  // it. The build-visualizer.js prod inliner does the same thing; this
  // harness just performs it eagerly for tests.
  const shapeReaderSrc = fs.readFileSync(SHAPE_READER_PATH, "utf8");
  html = html.replace(
    /<script src="\.\.\/drainage-calculator\/lib\/xlsx-shape-reader\.js"><\/script>/,
    "<script>\n" + shapeReaderSrc + "\n</script>"
  );

  // Spec 8a: same eager inline for the calc engine — jsdom cannot fetch it
  // by relative src either.
  const calcEngineSrc = fs.readFileSync(CALC_ENGINE_PATH, "utf8");
  html = html.replace(
    /<script src="\.\.\/drainage-calculator\/lib\/calc-engine\.js"><\/script>/,
    () => "<script>\n" + calcEngineSrc + "\n</script>"
  );

  // 2026-12-01: golden-template B64 + xlsx-writer + xlsx-export-adapter.
  const goldenBytes = fs.readFileSync(
    path.join(__dirname, "..", "..", "docs", "calc-templates", "template_advanced.xlsx")
  );
  const goldenB64 = goldenBytes.toString("base64");
  html = html.replace(
    /<script>window\.__TEMPLATE_GOLDEN_B64\s*=\s*"[^"]*";<\/script>/,
    () => '<script>window.__TEMPLATE_GOLDEN_B64 = "' + goldenB64 + '";</script>'
  );

  const XLSX_WRITER_PATH = path.join(__dirname, "..", "..",
    "drainage-calculator", "lib", "xlsx-writer.js");
  const xlsxWriterSrc = fs.readFileSync(XLSX_WRITER_PATH, "utf8");
  html = html.replace(
    /<script src="\.\.\/drainage-calculator\/lib\/xlsx-writer\.js"><\/script>/,
    () => "<script>\n" + xlsxWriterSrc + "\n</script>"
  );

  const XLSX_ADAPTER_PATH = path.join(__dirname, "..", "lib", "xlsx-export-adapter.js");
  const xlsxAdapterSrc = fs.readFileSync(XLSX_ADAPTER_PATH, "utf8");
  html = html.replace(
    /<script src="\.\/lib\/xlsx-export-adapter\.js"><\/script>/,
    () => "<script>\n" + xlsxAdapterSrc + "\n</script>"
  );

  // 2026-11-30: examples-data + examples-renderer. Same eager-inline
  // reason as the modules above — jsdom cannot fetch relative src.
  const examplesDataSrc = fs.readFileSync(EXAMPLES_DATA_PATH, "utf8");
  html = html.replace(
    /<script src="\.\/lib\/examples-data\.js"><\/script>/,
    () => "<script>\n" + examplesDataSrc + "\n</script>"
  );
  const examplesRendererSrc = fs.readFileSync(EXAMPLES_RENDERER_PATH, "utf8");
  html = html.replace(
    /<script src="\.\/lib\/examples-renderer\.js"><\/script>/,
    () => "<script>\n" + examplesRendererSrc + "\n</script>"
  );

  // 2026-12-01: references-data + references-renderer.
  const referencesDataSrc = fs.readFileSync(REFERENCES_DATA_PATH, "utf8");
  html = html.replace(
    /<script src="\.\/lib\/references-data\.js"><\/script>/,
    () => "<script>\n" + referencesDataSrc + "\n</script>"
  );
  const referencesRendererSrc = fs.readFileSync(REFERENCES_RENDERER_PATH, "utf8");
  html = html.replace(
    /<script src="\.\/lib\/references-renderer\.js"><\/script>/,
    () => "<script>\n" + referencesRendererSrc + "\n</script>"
  );

  const dom = new JSDOM(html, {
    runScripts: "dangerously",
    resources: "usable",
    pretendToBeVisual: true,
    url: opts.url,
    virtualConsole: opts.virtualConsole,
    beforeParse(window) {
      if (extraHeadScripts && extraHeadScripts.XLSX) window.XLSX = extraHeadScripts.XLSX;
    }
  });
  return {
    dom,
    window: dom.window,
    document: dom.window.document,
    // Grab any inlined function by name from window scope.
    fn: (name) => dom.window[name]
  };
}

module.exports = { loadVisualizer, DEV_HTML_PATH };
