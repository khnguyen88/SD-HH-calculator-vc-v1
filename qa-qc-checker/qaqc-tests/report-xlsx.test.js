"use strict";
const test = require("node:test");
const assert = require("node:assert");
const XLSX = require("xlsx");
const { loadShell } = require("./_shell");
const { cleanModel, withDefect } = require("./_model");

async function buildReport(model, overlay){
  const { win } = await loadShell();
  win.__qaqcShell.check(model, overlay || "none");
  const wb = win.__qaqcShell.buildReportWorkbook();
  return { win, wb };
}

test("report has exactly the Findings and Summary sheets", async () => {
  const { wb } = await buildReport(cleanModel());
  assert.deepStrictEqual(wb.SheetNames, ["Findings", "Summary"]);
});

test("Findings has one data row per finding plus a header row", async () => {
  const { win, wb } = await buildReport(cleanModel());
  const rows = XLSX.utils.sheet_to_json(wb.Sheets.Findings, { header: 1 });
  assert.strictEqual(rows.length, win.__qaqcShell.getLastRun().findings.length + 1);
});

test("Findings header names every field of the finding model", async () => {
  const { wb } = await buildReport(cleanModel());
  const header = XLSX.utils.sheet_to_json(wb.Sheets.Findings, { header: 1 })[0];
  assert.deepStrictEqual(header, ["Rule", "Result", "Category", "Target Kind", "Target",
                                  "Title", "Detail", "Expected", "Actual", "Citation"]);
});

test("Summary carries the header block and per-category counts", async () => {
  const { wb } = await buildReport(cleanModel(), "pgco");
  const text = XLSX.utils.sheet_to_csv(wb.Sheets.Summary);
  for (const key of ["File", "Template shape", "Contract version", "Checklist overlay",
                     "Rule catalog", "Reviewed"]) {
    assert.ok(text.includes(key), "missing header field: " + key);
  }
  for (const cat of ["Geometry", "Hydraulics", "Recompute", "Checklist", "Integrity"]) {
    assert.ok(text.includes(cat), "missing category row: " + cat);
  }
});

test("Summary severity totals match the findings list", async () => {
  const { win, wb } = await buildReport(withDefect((m) => {
    m.pipes[0].dsInvert = m.pipes[0].usInvert + 1;
  }));
  const findings = win.__qaqcShell.getLastRun().findings;
  const fails = findings.filter((f) => f.severity === "fail").length;
  const rows = XLSX.utils.sheet_to_json(wb.Sheets.Summary, { header: 1 });
  const totalRow = rows.find((r) => String(r[0]).toLowerCase() === "total");
  assert.ok(totalRow, "Summary must have a Total row");
  assert.strictEqual(Number(totalRow[1]), fails);
});

test("the imported workbook object is not mutated", async () => {
  const { win } = await loadShell();
  const src = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(src, XLSX.utils.aoa_to_sheet([["untouched"]]), "Only");
  const before = JSON.stringify(src);
  win.__qaqcShell.check(cleanModel(), "none");
  win.__qaqcShell.buildReportWorkbook(src);
  assert.strictEqual(JSON.stringify(src), before,
    "the checker is read-only — it must never write into the reviewed file");
});

test("writing uses bookSST", async () => {
  const { win, wb } = await buildReport(cleanModel());
  const opts = win.__qaqcShell.getWriteOptions();
  assert.strictEqual(opts.bookSST, true);
  const buf = XLSX.write(wb, opts);
  const back = XLSX.read(buf, { type: opts.type === "array" ? "array" : "buffer" });
  assert.deepStrictEqual(back.SheetNames, ["Findings", "Summary"]);
});
