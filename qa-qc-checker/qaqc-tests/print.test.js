"use strict";
const test = require("node:test");
const assert = require("node:assert");
const { loadShell } = require("./_shell");
const { cleanModel, withDefect } = require("./_model.js");

test("print sheet lists every finding regardless of the active filter", async () => {
  const { win, doc } = await loadShell();
  win.__qaqcShell.check(cleanModel(), "none");
  const all = win.__qaqcShell.getLastRun().findings.length;

  doc.querySelector('[data-sev-filter="fail"]').click();   // hide everything but failures
  const html = win.__qaqcShell.buildPrintSheet();
  const rows = html.match(/data-print-row/g) || [];
  assert.strictEqual(rows.length, all);
});

test("print sheet rows are in rule-ID order", async () => {
  const { win } = await loadShell();
  win.__qaqcShell.check(cleanModel(), "none");
  const html = win.__qaqcShell.buildPrintSheet();
  const ids = [...html.matchAll(/data-print-rule="([^"]+)"/g)].map((m) => m[1]);
  const sorted = [...ids].sort();
  assert.deepStrictEqual(ids, sorted);
});

test("print header carries file name, shape, contract version, overlay, catalog version", async () => {
  const { win } = await loadShell();
  win.__qaqcShell.check(cleanModel(), "pgco");
  const html = win.__qaqcShell.buildPrintSheet();
  for (const key of ["File", "Template shape", "Contract version", "Checklist overlay",
                     "Rule catalog", "Reviewed"]) {
    assert.ok(html.includes(key), "missing header field: " + key);
  }
});

test("print sheet has a signature block", async () => {
  const { win } = await loadShell();
  win.__qaqcShell.check(cleanModel(), "none");
  const html = win.__qaqcShell.buildPrintSheet();
  assert.ok(/Reviewed by/.test(html));
  assert.ok(/Date/.test(html));
});

test("a defect appears in the print sheet with its citation", async () => {
  const { win } = await loadShell();
  const bad = withDefect((m) => { m.pipes[0].dsInvert = m.pipes[0].usInvert + 1; });
  win.__qaqcShell.check(bad, "none");
  const html = win.__qaqcShell.buildPrintSheet();
  assert.ok(html.includes("GEO-001"));
  assert.ok(/HEC-22/.test(html), "citation text must print — it is the whole point of the record");
});
