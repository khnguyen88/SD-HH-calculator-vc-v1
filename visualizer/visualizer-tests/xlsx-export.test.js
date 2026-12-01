/*
 * Spec: docs/superpowers/specs/2026-12-01-xlsx-export-parity-design.md
 */
const test = require("node:test");
const assert = require("node:assert");
const { loadVisualizer } = require("./_harness");

test("visualizer window exposes __xlsxWriter after inline", () => {
  const { window } = loadVisualizer();
  assert.ok(window.__xlsxWriter, "window.__xlsxWriter missing");
  assert.equal(typeof window.__xlsxWriter.buildRobustWorkbook, "function");
  assert.equal(typeof window.__xlsxWriter.buildSimpleWorkbook, "function");
});

test("visualizer window exposes __xlsxExportAdapter after inline", () => {
  const { window } = loadVisualizer();
  assert.ok(window.__xlsxExportAdapter, "window.__xlsxExportAdapter missing");
  assert.equal(typeof window.__xlsxExportAdapter.buildStateForWriter, "function");
  assert.equal(typeof window.__xlsxExportAdapter.exportVisualizerAsXlsx, "function");
});

test("visualizer carries the golden-template bytes", () => {
  const { window } = loadVisualizer();
  assert.ok(typeof window.__TEMPLATE_GOLDEN_B64 === "string"
         && window.__TEMPLATE_GOLDEN_B64.length > 1000,
    "golden-template bytes not available (len = "
      + (window.__TEMPLATE_GOLDEN_B64 ? window.__TEMPLATE_GOLDEN_B64.length : "undef")
      + ")");
});
