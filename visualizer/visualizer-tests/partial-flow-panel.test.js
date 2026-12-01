/*
 * Spec 7c Task 6: pipe reach panel gains a partial-flow block.
 *
 * The visualizer's renderExpandedRow for a kind: "hf" row now renders a
 * partial-flow block that comes from calc-engine.js's partialFlowSteps —
 * the same shared module the calculator uses. No duplicated solve.
 *
 * Tests here use the inverts-walk.test.js pattern: applyImportedJson a
 * small hermetic network, walk it, pick an hf row, render.
 */
const test = require("node:test");
const assert = require("node:assert");
const { loadVisualizer } = require("./_harness");

function loadMiniNetwork() {
  const viz = loadVisualizer();
  const apply = viz.fn("applyImportedJson");
  const obj = {
    schemaVersion: 1,
    sourceApp: "test",
    outfall: { structureId: "OUT", tailwaterElev: 100 },
    structures: [
      { id: "OUT", type: "outfall", rim: 100, startElev: 100 },
      { id: "A",   type: "manhole", rim: 110 },
    ],
    pipes: [
      { id: "P1", fromId: "A", toId: "OUT",
        shape: "circular", size: "18",
        n: 0.013, slope: 0.012, length: 100, angle: 0, splitRole: "",
        usInvert: 101.20, dsInvert: 100.00,
        designQ: 4.82 },
    ],
  };
  apply(obj, "mini.json");
  assert.strictEqual(viz.window.state.imported.pipes.length, 1,
    "mini network did not import");
  return viz;
}

function miniRows(viz) {
  const buildLedger = viz.fn("buildLedger");
  return buildLedger(
    ["OUT", "P1", "A"],
    viz.window.state,
    viz.window.state.imported.kbTable,
    "hec22"
  );
}

test("an hf row's expanded panel carries a partial-flow block", () => {
  const viz = loadMiniNetwork();
  const rows = miniRows(viz);
  const hf = rows.find((r) => r.kind === "hf");
  assert.ok(hf, "mini network must produce at least one hf row (got kinds: "
    + rows.map((r) => r.kind).join(",") + ")");
  const node = viz.window.renderExpandedRow(hf);
  assert.ok(node.querySelector("[data-pf-block]"),
    "no partial-flow block rendered inside the hf panel");
});

test("every visualizer partial-flow block names its method", () => {
  const viz = loadMiniNetwork();
  const rows = miniRows(viz);
  for (const row of rows.filter((r) => r.kind === "hf")) {
    const node = viz.window.renderExpandedRow(row);
    const block = node.querySelector("[data-pf-block]");
    assert.ok(block, "no partial-flow block on " + row.label);
    assert.ok(/method/i.test(block.textContent),
      "block without a method label on row " + row.label);
  }
});

test("the block states that the HGL used the full-area velocity", () => {
  const viz = loadMiniNetwork();
  const hf = miniRows(viz).find((r) => r.kind === "hf");
  const text = viz.window.renderExpandedRow(hf).textContent;
  assert.ok(/full pipe area/i.test(text),
    "block must explain the HGL used full pipe area, not partial depth");
  assert.ok(/Vout/.test(text), "block must name Vout explicitly");
});

test("the visualizer's partial-flow numbers come from the shared module", () => {
  const viz = loadMiniNetwork();
  const hf = miniRows(viz).find((r) => r.kind === "hf");
  const steps = viz.window.pipePartialFlowSteps(hf);
  const direct = viz.window.__calcEngine.solvePartialFlow({
    Q: steps.inputs.Q, n: steps.inputs.n, S: steps.inputs.S,
    diamFt: steps.inputs.diamFt,
  });
  assert.strictEqual(steps.block.steps.length > 0, direct.solved);
  if (direct.solved && !direct.surcharged) {
    const text = viz.window.renderExpandedRow(hf).textContent;
    assert.ok(text.includes(direct.V.toFixed(2)),
      "panel must print the shared module's velocity (" + direct.V.toFixed(2)
        + "), not a locally recomputed one");
  }
});
