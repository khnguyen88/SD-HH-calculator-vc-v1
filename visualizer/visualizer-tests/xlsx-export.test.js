/*
 * Spec: docs/superpowers/specs/2026-12-01-xlsx-export-parity-design.md
 */
const test = require("node:test");
const assert = require("node:assert");
const XLSX = require("xlsx");
const { loadVisualizer } = require("./_harness");

test("visualizer window exposes __xlsxWriter after inline", () => {
  const { window } = loadVisualizer({ XLSX });
  assert.ok(window.__xlsxWriter, "window.__xlsxWriter missing");
  assert.equal(typeof window.__xlsxWriter.buildRobustWorkbook, "function");
  assert.equal(typeof window.__xlsxWriter.buildSimpleWorkbook, "function");
});

test("visualizer window exposes __xlsxExportAdapter after inline", () => {
  const { window } = loadVisualizer({ XLSX });
  assert.ok(window.__xlsxExportAdapter, "window.__xlsxExportAdapter missing");
  assert.equal(typeof window.__xlsxExportAdapter.buildStateForWriter, "function");
  assert.equal(typeof window.__xlsxExportAdapter.exportVisualizerAsXlsx, "function");
});

test("visualizer carries the golden-template bytes", () => {
  const { window } = loadVisualizer({ XLSX });
  assert.ok(typeof window.__TEMPLATE_GOLDEN_B64 === "string"
         && window.__TEMPLATE_GOLDEN_B64.length > 1000,
    "golden-template bytes not available (len = "
      + (window.__TEMPLATE_GOLDEN_B64 ? window.__TEMPLATE_GOLDEN_B64.length : "undef")
      + ")");
});

test("export button exists in the toolbar", () => {
  const { window } = loadVisualizer({ XLSX });
  const btn = window.document.getElementById("exportXlsxBtn");
  assert.ok(btn, "exportXlsxBtn missing from toolbar");
  assert.equal(btn.tagName, "BUTTON");
  assert.ok(/xlsx|Excel/i.test(btn.textContent),
    "button label should mention xlsx / Excel");
});

test("exportVisualizerAsXlsx produces a workbook with STORM DRAIN COMPS + Outlet Structures", async () => {
  const { window } = loadVisualizer({ XLSX });
  window.loadSample("calculator-demo");
  const imp = window.state.imported;
  const wb = await window.__xlsxExportAdapter.exportVisualizerAsXlsx(
    imp, window.__xlsxWriter, window.__calcEngine);
  assert.ok(wb, "no workbook returned");
  assert.ok(wb.SheetNames.indexOf("STORM DRAIN COMPS") !== -1,
    "exported workbook missing STORM DRAIN COMPS sheet");
  assert.ok(wb.SheetNames.indexOf("Outlet Structures") !== -1,
    "exported workbook missing Outlet Structures sheet (robust shape)");
});

test("exportVisualizerAsXlsx writes bookSST:true round-trip", async () => {
  const { window } = loadVisualizer({ XLSX });
  window.loadSample("calculator-demo");
  const imp = window.state.imported;
  const wb = await window.__xlsxExportAdapter.exportVisualizerAsXlsx(
    imp, window.__xlsxWriter, window.__calcEngine);
  const buf = window.XLSX.write(wb, { bookType: "xlsx", type: "buffer", bookSST: true });
  const re = window.XLSX.read(buf, { type: "buffer" });
  assert.ok(re.SheetNames.indexOf("STORM DRAIN COMPS") !== -1,
    "bookSST:true round-trip lost STORM DRAIN COMPS");
});
