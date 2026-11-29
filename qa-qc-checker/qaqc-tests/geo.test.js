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
