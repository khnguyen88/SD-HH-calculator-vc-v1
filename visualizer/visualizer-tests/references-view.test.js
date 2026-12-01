/*
 * Spec: docs/superpowers/specs/2026-12-01-references-tables-design.md
 *
 * References view embeds:
 *   1. External doc list with hyperlinks
 *   2. Full 100-row DATA2 table (collapsible)
 *   3. HEC-22 Table 9.4 (5 knots)
 *   4. TABLE46 (HDS-5 Chart 24 proxy)
 */
const test = require("node:test");
const assert = require("node:assert");
const { loadVisualizer } = require("./_harness");

function renderRefs() {
  const { window } = loadVisualizer();
  window.state.ui.view = "references";
  window.renderActiveView();
  return window;
}

test("references view mounts when state.ui.view = 'references'", () => {
  const win = renderRefs();
  const host = win.document.getElementById("referencesHost");
  assert.ok(host, "referencesHost missing");
  assert.notStrictEqual(host.style.display, "none",
    "referencesHost must be visible");
  assert.ok(host.querySelector("#referencesView"),
    "referencesView section missing");
});

test("external references block contains at least one hyperlink to a known host", () => {
  const win = renderRefs();
  const block = win.document.querySelector("[data-refs-block='external']");
  assert.ok(block, "external refs block missing");
  const hrefs = Array.from(block.querySelectorAll("a[href]"))
    .map((a) => a.getAttribute("href"));
  const knownHost = (h) => /fhwa\.dot\.gov|roads\.maryland\.gov|montgomerycountymd\.gov|princegeorgescountymd\.gov/.test(h);
  assert.ok(hrefs.some(knownHost),
    "no hyperlink to a known reference host; got " + hrefs.join(", "));
});

test("full DATA2 table shows 100 data rows + 1 header", () => {
  const win = renderRefs();
  const tbl = win.document.querySelector("[data-data2-full]");
  assert.ok(tbl, "DATA2-full table missing");
  const rows = tbl.querySelectorAll("tr");
  assert.strictEqual(rows.length, 101,
    "DATA2 must show 1 header + 100 data rows, got " + rows.length);
});

test("DATA2 row at y/d₀ = 0.50 shows A/d₀² = 0.3927 (= π/8 to 4 decimals)", () => {
  const win = renderRefs();
  const tbl = win.document.querySelector("[data-data2-full]");
  const rows = Array.from(tbl.querySelectorAll("tr"));
  // Skip header; rows[1] is y/d=0.01, rows[50] is y/d=0.50.
  const halfFull = rows[50].querySelectorAll("td");
  assert.strictEqual(halfFull[0].textContent, "0.50");
  assert.strictEqual(halfFull[2].textContent, "0.3927",
    "A/d² at y/d=0.50 must display π/8 = 0.3927");
});

test("HEC-22 Table 9.4 block has exactly 5 knots and the 90° row shows k_Ah = 1.000", () => {
  const win = renderRefs();
  const block = win.document.querySelector("[data-refs-block='hec22-9-4']");
  assert.ok(block, "HEC-22 block missing");
  const knots = block.querySelectorAll("tr[data-kb-knot]");
  assert.strictEqual(knots.length, 5,
    "HEC-22 Table 9.4 must show exactly 5 knots, got " + knots.length);
  // Last knot = deflection 90°, k_Ah = 1.00
  const lastCells = knots[4].querySelectorAll("td");
  assert.strictEqual(lastCells[1].textContent, "90.0");
  assert.strictEqual(lastCells[2].textContent, "1.000");
});

test("TABLE46 block includes the 24-in / 30×19 elliptical entry with area 4.10", () => {
  const win = renderRefs();
  const tbl = win.document.querySelector("[data-table46]");
  assert.ok(tbl, "TABLE46 block missing");
  const text = tbl.textContent;
  assert.ok(/24[\s\S]{0,40}30[\s\S]{0,20}19[\s\S]{0,20}4\.10/.test(text),
    "TABLE46 must show the 24-in → 30×19 elliptical row with area 4.10");
});
