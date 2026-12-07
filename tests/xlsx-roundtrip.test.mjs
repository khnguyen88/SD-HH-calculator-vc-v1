/*
 * Spec 2026-12-01: export parity.
 *
 * Boots the calculator in jsdom, lets its seedExample() populate state,
 * calls __xlsxWriter.buildRobustWorkbook, serializes with bookSST:true,
 * then parses the bytes through the shared shape reader
 * (__xlsxShapeReader) to simulate the visualizer's import path.
 * Asserts counts + ids survive.
 */
import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";
import { test } from "node:test";
import assert from "node:assert/strict";
import XLSX_NODE from "xlsx";

const html = readFileSync(
  new URL("../drainage-calculator/storm-drain-design-calculator.html", import.meta.url),
  "utf8"
);
const dom = new JSDOM(html, {
  runScripts: "dangerously",
  resources: "usable",
  pretendToBeVisual: true,
});
const { window } = dom;
await new Promise((resolve, reject) => {
  const start = Date.now();
  const interval = setInterval(() => {
    if (window.__sdc) { clearInterval(interval); resolve(); }
    else if (Date.now() - start > 4000) {
      clearInterval(interval);
      reject(new Error("__sdc not populated after 4s"));
    }
  }, 20);
});

test("calculator robust export round-trips through the shape reader", async () => {
  // Calculator's init already calls seedExample(), so state.pipes is populated.
  assert.ok(window.__sdc.state.pipes.length > 0, "seeded calc has no pipes");
  const seedStructures = window.__sdc.state.structures.length;
  const seedPipes = window.__sdc.state.pipes.length;

  const wb = await window.__xlsxWriter.buildRobustWorkbook(window.__sdc.state);
  const buf = window.XLSX.write(wb, {
    bookType: "xlsx", type: "buffer", bookSST: true,
  });
  // Parse the exported bytes with Node-realm XLSX (same engine).
  const reParsed = XLSX_NODE.read(buf, { type: "buffer" });

  const reader = window.__xlsxShapeReader;
  assert.strictEqual(reader.detectShape(reParsed), "robust",
    "round-tripped wb must still be robust-shape");
  const model = reader.readRobustWorkbook(reParsed);

  assert.strictEqual(model.structures.length, seedStructures,
    "structure count drift: " + seedStructures + " -> " + model.structures.length);
  assert.strictEqual(model.pipes.length, seedPipes,
    "pipe count drift: " + seedPipes + " -> " + model.pipes.length);

  // Ids survive unchanged — compare labelled form (what the writer writes).
  const findStructure = window.__calcEngine.findStructure;
  const seedPipeIds = window.__sdc.state.pipes
    .map(p => (findStructure(p.fromStructureId) || {}).structureId
            || p.fromStructureId)
    .sort();
  const parsedPipeIds = model.pipes.map(p => p.fromId).sort();
  assert.deepStrictEqual(parsedPipeIds, seedPipeIds,
    "pipe fromId set drifted between calc export and shape reader");
});

test("calculator reads docs/calc-templates/template_advanced.xlsx without errors", () => {
  // Golden template is simple-shape (no 'Outlet Structures' sheet) by design;
  // detectShape returns 'simple'. readSimpleWorkbook must read it cleanly.
  const goldenBytes = readFileSync(
    new URL("../docs/calc-templates/template_advanced.xlsx", import.meta.url));
  const wb = XLSX_NODE.read(goldenBytes, { type: "buffer" });
  const reader = window.__xlsxShapeReader;
  assert.strictEqual(reader.detectShape(wb), "simple",
    "golden template must detect as simple shape");
  const model = reader.readSimpleWorkbook(wb);
  assert.ok(Array.isArray(model.pipes), "model.pipes must be an array");
  assert.ok(Array.isArray(model.structures), "model.structures must be an array");
});

// 2026-12-07: O = first dimension (span / width), P = second (rise /
// height). Before this, a non-circular "SPANxRISE" size exported only its
// span to O and left P blank (the template then looked up span x span),
// and re-import dropped the rise.
for (const build of ["buildRobustWorkbook", "buildSimpleWorkbook"]) {
  test(`${build}: non-circular SPANxRISE round-trips through O/P`, async () => {
    const state = JSON.parse(JSON.stringify(window.__sdc.state));
    state.pipes[0].shape = "elliptical"; state.pipes[0].size = "23x14"; state.pipes[0].width = "";
    state.pipes[1].shape = "rectangular"; state.pipes[1].size = "48"; state.pipes[1].width = "24";
    const wb = await window.__xlsxWriter[build](state);
    const buf = window.XLSX.write(wb, { bookType: "xlsx", type: "buffer", bookSST: true });
    const re = XLSX_NODE.read(buf, { type: "buffer" });
    const sdc = re.Sheets["STORM DRAIN COMPS"];
    assert.strictEqual(sdc.O8.v, "Size/Span/Width (in)");
    assert.strictEqual(sdc.P8.v, "Rise/Height (in)");
    assert.strictEqual(sdc.O10.v, 23); assert.strictEqual(sdc.P10.v, 14);
    assert.strictEqual(sdc.O11.v, 48); assert.strictEqual(sdc.P11.v, 24);
    const model = window.__xlsxShapeReader.readSimpleWorkbook(re);
    assert.strictEqual(model.pipes[0].size, "23x14");
    assert.strictEqual(model.pipes[1].size, "48x24");
  });
}

test("reader still accepts the pre-2026-12-07 'Width (in)' header for P", () => {
  const re = XLSX_NODE.read(readFileSync(
    new URL("../docs/calc-templates/template_advanced.xlsx", import.meta.url)), { type: "buffer" });
  const sdc = re.Sheets["STORM DRAIN COMPS"];
  sdc.P8 = { t: "s", v: "Width (in)" };
  sdc.A10 = { t: "s", v: "S1" }; sdc.N10 = { t: "s", v: "elliptical" };
  sdc.O10 = { t: "n", v: 23 }; sdc.P10 = { t: "n", v: 14 };
  const model = window.__xlsxShapeReader.readSimpleWorkbook(re);
  assert.strictEqual(model.pipes.find(p => p.fromId === "S1").size, "23x14");
});
