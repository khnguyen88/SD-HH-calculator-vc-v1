"use strict";
const test = require("node:test");
const assert = require("node:assert");
const { cleanModel, withDefect, cleanRecomputed } = require("./_model.js");
const R = require("../lib/qaqc-rules.js");

function only(model, id){
  return R.run(model, cleanRecomputed(model)).filter(f => f.ruleId === id);
}

test("GEO-001 passes on a clean model", () => {
  const got = only(cleanModel(), "GEO-001");
  assert.equal(got.length, 1);
  assert.equal(got[0].severity, "pass");
});

test("GEO-001 fails when the downstream invert is higher", () => {
  const m = withDefect(mm => { mm.pipes[0].dsInvert = 312.95; });
  const got = only(m, "GEO-001");
  assert.equal(got.length, 1);
  assert.equal(got[0].severity, "fail");
  assert.equal(got[0].target.id, "I-1→MH-1");
  assert.match(got[0].actual, /\+0\.45 ft/);
});

test("GEO-001 ignores a pipe with a blank invert instead of reporting NaN", () => {
  const m = withDefect(mm => { mm.pipes[1].usInvert = ""; });
  const got = only(m, "GEO-001");
  assert.equal(got.length, 1);
  assert.equal(got[0].severity, "pass");
});

test("GEO-001 treats a 0.00 invert as present, not missing", () => {
  const m = withDefect(mm => {
    mm.pipes[0].usInvert = 0.00; mm.pipes[0].dsInvert = 0.50;
  });
  const got = only(m, "GEO-001");
  assert.equal(got[0].severity, "fail");
});

test("GEO-002 fails on a non-positive slope", () => {
  const m = withDefect(mm => { mm.pipes[0].dsInvert = mm.pipes[0].usInvert; });
  const got = only(m, "GEO-002");
  assert.equal(got[0].severity, "fail");
  assert.equal(only(cleanModel(), "GEO-002")[0].severity, "pass");
});

test("GEO-003 fails when an invert sits above the rim", () => {
  const m = withDefect(mm => { mm.structures[0].rim = 310.00; });
  assert.equal(only(m, "GEO-003")[0].severity, "fail");
  assert.equal(only(cleanModel(), "GEO-003")[0].severity, "pass");
});

test("GEO-004 fails on negative cover (crown above rim)", () => {
  const m = withDefect(mm => {
    mm.structures[0].rim = 313.00;
    mm.pipes[0]._rim = 313.00;
  });
  assert.equal(only(m, "GEO-004")[0].severity, "fail");
  assert.equal(only(cleanModel(), "GEO-004")[0].severity, "pass");
});

test("GEO-005 fails on a non-positive pipe length", () => {
  const m = withDefect(mm => { mm.pipes[2].length = 0; });
  assert.equal(only(m, "GEO-005")[0].severity, "fail");
  assert.equal(only(cleanModel(), "GEO-005")[0].severity, "pass");
});

test("GEO-006 fails when pipe size decreases downstream", () => {
  const m = withDefect(mm => { mm.pipes[2].size = 12; });
  const got = only(m, "GEO-006");
  assert.equal(got[0].severity, "fail");
  assert.equal(got[0].target.id, "MH-1→OUT-1");
  assert.equal(only(cleanModel(), "GEO-006")[0].severity, "pass");
});

test("GEO-007 fails on a dangling structure reference", () => {
  const m = withDefect(mm => { mm.pipes[0].toId = "GHOST-9"; });
  assert.equal(only(m, "GEO-007")[0].severity, "fail");
  assert.equal(only(cleanModel(), "GEO-007")[0].severity, "pass");
});

test("GEO-008 fails on a duplicate structure ID", () => {
  const m = withDefect(mm => { mm.structures[1].structureId = "I-1"; });
  assert.equal(only(m, "GEO-008")[0].severity, "fail");
  assert.equal(only(cleanModel(), "GEO-008")[0].severity, "pass");
});

test("GEO-009 fails on a loop in the network graph", () => {
  const m = withDefect(mm => { mm.pipes[2].toId = "I-1"; });
  assert.equal(only(m, "GEO-009")[0].severity, "fail");
  assert.equal(only(cleanModel(), "GEO-009")[0].severity, "pass");
});

test("GEO-010 fails on zero outfalls", () => {
  const m = withDefect(mm => { mm.pipes[2].toId = "MH-1"; });
  assert.equal(only(m, "GEO-010")[0].severity, "fail");
});

test("GEO-010 warns on multiple outfalls", () => {
  // A design with two terminals is valid (two separate drainage basins) but
  // warrants reviewer attention — hence warn, not fail. Zero outfalls (above)
  // stays fail because that is a genuine network-closure error.
  const m = withDefect(mm => {
    mm.pipes.push({ fromId:"MH-1", toId:"OUT-2", size:24, width:"",
      shape:"circular", barrelCount:1, length:100, usInvert:311.90,
      dsInvert:311.20, angle:0, n:0.013, _structureType:"manhole",
      _rim:316.80, _inflowAngle1:"", _inflowAngle2:"",
      _capturedQOverride:"" });
    mm.structures.push({ structureId:"OUT-2", type:"outfall", rim:"",
      capturedQOverride:"" });
  });
  const got = only(m, "GEO-010");
  assert.equal(got[0].severity, "warn");
  assert.match(got[0].actual, /2 outfalls/);
  assert.equal(only(cleanModel(), "GEO-010")[0].severity, "pass");
});

test("GEO-007 accepts a blank toId as an outfall sentinel", () => {
  // Blank To is how real submittals represent an outfall-terminating pipe
  // that drains to open water, a culvert, or outside the mapped network.
  // GEO-007 must not flag it as dangling. The From on this pipe is still
  // a real network node — that is enforced via the graph helper.
  const m = withDefect(mm => { mm.pipes[2].toId = ""; });
  assert.equal(only(m, "GEO-007")[0].severity, "pass");
});

test("GEO-007 still fails on a blank fromId", () => {
  const m = withDefect(mm => { mm.pipes[0].fromId = ""; });
  assert.equal(only(m, "GEO-007")[0].severity, "fail");
});

test("GEO-010 counts a blank-To pipe as one implicit outfall", () => {
  // Blank-To is the outfall sentinel. If the network has a single real
  // terminal plus a blank-To pipe hanging off a mid-network junction,
  // that is two outfalls — warn.
  const m = withDefect(mm => {
    mm.pipes.push({ fromId:"MH-1", toId:"", size:24, width:"",
      shape:"circular", barrelCount:1, length:50, usInvert:311.90,
      dsInvert:311.50, angle:0, n:0.013, _structureType:"manhole",
      _rim:316.80, _inflowAngle1:"", _inflowAngle2:"",
      _capturedQOverride:"" });
  });
  const got = only(m, "GEO-010");
  assert.equal(got[0].severity, "warn");
  assert.match(got[0].actual, /2 outfalls/);
});

test("GEO-011 fails when C is outside [0,1]", () => {
  const m = withDefect(mm => { mm.drainage[0].C = 1.4; });
  assert.equal(only(m, "GEO-011")[0].severity, "fail");
  assert.equal(only(cleanModel(), "GEO-011")[0].severity, "pass");
});

test("GEO-012 fails on a non-positive drainage area", () => {
  const m = withDefect(mm => { mm.drainage[1].area = 0; });
  assert.equal(only(m, "GEO-012")[0].severity, "fail");
  assert.equal(only(cleanModel(), "GEO-012")[0].severity, "pass");
});

test("GEO-013 passes on a clean model", () => {
  const got = only(cleanModel(), "GEO-013");
  assert.equal(got.length, 1);
  assert.equal(got[0].severity, "pass");
});

test("GEO-013 warns when outbound crown rises above inbound", () => {
  // Raise MH-1→OUT-1's usInvert so its crown (usInvert + 24/12) exceeds
  // the inbound dsInvert + 18/12 = 311.90 + 1.50 = 313.40.
  // Set usInvert = 312.00 → crown = 314.00 → rises 0.60 ft above inbound.
  const m = withDefect(mm => { mm.pipes[2].usInvert = 312.00; });
  const got = only(m, "GEO-013").filter(f => f.severity === "warn");
  // Both I-1→MH-1 and I-2→MH-1 are inbound to MH-1; both warn.
  assert.equal(got.length, 2, `expected 2 warns, got ${got.length}`);
  const targets = got.map(f => f.target.id).sort();
  assert.deepStrictEqual(targets, ["I-1→MH-1", "I-2→MH-1"]);
});

test("GEO-013 skips outfall pipes (no outbound)", () => {
  const got = only(cleanModel(), "GEO-013").filter(f => f.severity !== "pass");
  // MH-1→OUT-1 is an outfall pipe; no finding about it.
  const outfallTarget = got.find(f => f.target.id === "MH-1→OUT-1");
  assert.equal(outfallTarget, undefined);
});

test("GEO-013 picks the worst-case (highest) outbound crown at a branching structure", () => {
  // Scenario: inbound dsCrown = 313.40 (matches clean model MH-1 inbound).
  // Keep the existing outbound MH-1→OUT-1 AS-IS (crown 313.40, match).
  // Add a second outbound MH-1→OUT-2 with a RISING crown (e.g.,
  // usInvert 312.50, crown = 312.50 + 24/12 = 314.50 — rises 1.10 ft
  // above inbound). Worst-case = max = 314.50 → warn on both inbounds.
  //
  // This proves the strict/max semantic: even when one outbound is
  // perfectly fine, a single violating branch triggers the warn.
  const m = withDefect(mm => {
    mm.pipes.push({
      fromId:"MH-1", toId:"OUT-2", size:24, width:"", shape:"circular",
      barrelCount:1, length:50, usInvert:312.50, dsInvert:311.50,
      angle:0, n:0.013, _structureType:"manhole", _rim:316.80,
      _inflowAngle1:"", _inflowAngle2:"", _capturedQOverride:"",
    });
    mm.structures.push({ structureId:"OUT-2", type:"outfall",
                         rim:"", capturedQOverride:"" });
  });
  const got = only(m, "GEO-013").filter(f => f.severity === "warn");
  assert.equal(got.length, 2, `expected 2 warns (one per inbound to MH-1), got ${got.length}`);
  // Confirm the aggregated-crown value (314.50) is reported in the detail
  // string, proving the max semantic rather than min (which would report 313.40).
  for(const f of got){
    assert.ok(f.detail.includes("314.50"),
      `detail must reference the max-outbound crown 314.50, got: ${f.detail}`);
  }
});

test("GEO-014 passes on a clean model (0.50 ft drop at MH-1)", () => {
  const got = only(cleanModel(), "GEO-014");
  assert.equal(got.length, 1);
  assert.equal(got[0].severity, "pass");
});

test("GEO-014 warns when inbound→outbound drop is between 0.1 and 0.2 ft", () => {
  // Raise outbound usInvert from 311.40 to 311.75. Drop = 311.90 - 311.75 = 0.15 ft.
  const m = withDefect(mm => { mm.pipes[2].usInvert = 311.75; });
  const got = only(m, "GEO-014").filter(f => f.severity === "warn");
  // Both inbound pipes to MH-1 warn.
  assert.equal(got.length, 2);
  for(const f of got){
    assert.match(f.actual, /0\.15/);
  }
});

test("GEO-014 fails when inbound→outbound drop is below 0.1 ft", () => {
  // Raise outbound usInvert to 311.85. Drop = 311.90 - 311.85 = 0.05 ft.
  const m = withDefect(mm => { mm.pipes[2].usInvert = 311.85; });
  const got = only(m, "GEO-014").filter(f => f.severity === "fail");
  assert.equal(got.length, 2);
});

test("GEO-014 skips outfall pipes", () => {
  const got = only(cleanModel(), "GEO-014").filter(f => f.severity !== "pass");
  const outfallTarget = got.find(f => f.target.id === "MH-1→OUT-1");
  assert.equal(outfallTarget, undefined);
});

test("GEO-014 picks the worst-case (highest) outbound invert at a branching structure", () => {
  // Keep the existing MH-1→OUT-1 (usInvert 311.40, drop 0.50 from inbound dsInv 311.90).
  // Add a second outbound MH-1→OUT-2 with a very HIGH usInvert so the drop
  // for that branch is near zero. Worst-case = max(311.40, 311.88) = 311.88
  // → drop = 311.90 - 311.88 = 0.02 ft → fail on both inbounds.
  const m = withDefect(mm => {
    mm.pipes.push({
      fromId:"MH-1", toId:"OUT-2", size:24, width:"", shape:"circular",
      barrelCount:1, length:50, usInvert:311.88, dsInvert:311.60,
      angle:0, n:0.013, _structureType:"manhole", _rim:316.80,
      _inflowAngle1:"", _inflowAngle2:"", _capturedQOverride:"",
    });
    mm.structures.push({ structureId:"OUT-2", type:"outfall",
                         rim:"", capturedQOverride:"" });
  });
  const got = only(m, "GEO-014").filter(f => f.severity === "fail");
  // Drop = 311.90 - 311.88 = 0.02 ft < 0.1 → fail on both inbounds.
  assert.equal(got.length, 2, `expected 2 fails from worst-case max aggregation, got ${got.length}`);
  for(const f of got){
    assert.ok(f.actual.includes("0.02"),
      `detail must reference worst-case drop 0.02 ft, got: ${f.actual}`);
  }
});
