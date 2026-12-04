// Generates qaqc-fixture-broken.xlsx from the golden template by planting a
// known, enumerated set of defects. Regenerate with: node make-broken.js
//
// Column map for STORM DRAIN COMPS (verified in
// drainage-calculator/lib/xlsx-shape-reader.js):
//   A fromId   B toId    O shape   P width   Q barrels
//   R length   S usInv   T dsInv   U angle   V mannings n
// Pipe rows start at row 10.
//
// Each entry is [cell, value, [expectedRuleIds...]] — the third element is
// documentation and is also asserted by integration.test.js, so this array is
// the single source of truth for which fail rules the fixture must trip.
//
// Rule IDs verified against qa-qc-checker/lib/qaqc-rules.js:
//   GEO-001 = us invert below ds invert (reversal)
//   GEO-002 = slope zero or negative (consequence of the GEO-001 planting)
//   GEO-005 = pipe length is zero or negative
//   GEO-013 = outbound crown rises above inbound crown (match-crown warn)
//   GEO-014 = invert drop at structure below minimum (warn < 0.2, fail < 0.1)
//   HYD-007 = Manning's n outside the material band

"use strict";
const fs = require("fs");
const path = require("path");
const XLSX = require("xlsx");

const REPO = path.resolve(__dirname, "../../..");
const SRC = path.join(REPO, "docs", "calc-templates", "template_advanced.xlsx");
const OUT = path.join(__dirname, "qaqc-fixture-broken.xlsx");

const DEFECTS = [
  // Row 10: us (S) sits BELOW ds (T) — a geometric reversal.
  // This also makes slope <= 0, so GEO-002 fires too; both are legitimate.
  ["S10", 100.00, ["GEO-001", "GEO-002"]],
  ["T10", 101.50, ["GEO-001", "GEO-002"]],
  // Row 11: Manning's n far outside any published material band.
  ["V11", 0.400, ["HYD-007"]],
  // Row 12: zero length.
  ["R12", 0,     ["GEO-005"]],
  // Row 14 (I-2 → MH-2, 15" circular): lower the D/S invert to 0.01 ft BELOW
  // the outbound U/S invert at MH-2 (S15 = 67.43). Same-size inbound/outbound
  // means the crown offset equals the invert offset, so this single edit
  // simultaneously trips GEO-013 (outbound crown rises 0.01 ft above inbound
  // crown, match-crown warn) and GEO-014 (invert drop of -0.01 ft is well
  // below the 0.1 ft hard minimum, fail). Lands at MH-2, which has no
  // baseline GEO-013/GEO-014 contribution — the finding is genuinely new
  // on top of the golden baseline, not a reshuffle of an existing warn.
  ["T14", 67.42, ["GEO-013", "GEO-014"]],
];

const wb = XLSX.readFile(SRC, { cellStyles: true, cellNF: true });
const ws = wb.Sheets["STORM DRAIN COMPS"];
if(!ws) throw new Error("golden template has no STORM DRAIN COMPS sheet");

for(const [addr, value] of DEFECTS){
  // The reader treats a blank column A as end-of-data, so a planted value on
  // an unpopulated row looks broken in Excel but reads as clean — a silently
  // passing test. Fail loudly instead.
  if(!ws[addr]) throw new Error(
    "Cell " + addr + " is empty in the golden template. The fixture must "
    + "plant defects on rows that already carry a pipe, otherwise the defect "
    + "lands on a row the reader skips (the reader stops reading a row when "
    + "column A is blank). Pick a populated row.");
  ws[addr] = { t: "n", v: value };
}

XLSX.writeFile(wb, OUT, { bookType: "xlsx", bookSST: true });
console.log("Wrote " + OUT + " with " + DEFECTS.length + " planted defects");

module.exports = { DEFECTS };
