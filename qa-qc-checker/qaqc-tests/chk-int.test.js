"use strict";
const test = require("node:test");
const assert = require("node:assert");
const { cleanModel, withDefect, cleanRecomputed } = require("./_model.js");
const R = require("../lib/qaqc-rules.js");

function only(model, id){
  return R.run(model, cleanRecomputed(model)).filter(f => f.ruleId === id);
}

test("CHK-001 warns when project name, designer, or date is blank", () => {
  const m = withDefect(mm => { mm.config.projectName = ""; });
  assert.equal(only(m, "CHK-001")[0].severity, "warn");
  assert.equal(only(cleanModel(), "CHK-001")[0].severity, "pass");
});

test("CHK-002 warns when the design return period is not stated", () => {
  const m = withDefect(mm => {
    mm.rainfallSettings["Design Storm"] = "";
    mm.hydraulics.pipeStorm = "";
  });
  assert.equal(only(m, "CHK-002")[0].severity, "warn");
  assert.equal(only(cleanModel(), "CHK-002")[0].severity, "pass");
});

test("CHK-003 warns when the rainfall source is not cited", () => {
  const m = withDefect(mm => { mm.rainfallSettings["Rainfall Source"] = ""; });
  assert.equal(only(m, "CHK-003")[0].severity, "warn");
  assert.equal(only(cleanModel(), "CHK-003")[0].severity, "pass");
});

test("CHK-004 warns when a structure has no type assigned", () => {
  const m = withDefect(mm => { mm.structures[1].type = ""; });
  const got = only(m, "CHK-004");
  assert.equal(got[0].severity, "warn");
  assert.equal(got[0].target.id, "I-2");
  assert.equal(only(cleanModel(), "CHK-004")[0].severity, "pass");
});

test("CHK-005 warns when a pipe has no Manning's n", () => {
  const m = withDefect(mm => { mm.pipes[2].n = ""; });
  assert.equal(only(m, "CHK-005")[0].severity, "warn");
  assert.equal(only(cleanModel(), "CHK-005")[0].severity, "pass");
});

test("CHK-006 warns when the tailwater condition is not stated", () => {
  const m = withDefect(mm => {
    delete mm.rainfallSettings["Tailwater Condition"];
  });
  assert.equal(only(m, "CHK-006")[0].severity, "warn");
  assert.equal(only(cleanModel(), "CHK-006")[0].severity, "pass");
});

test("INT-001 fails on an out-of-enum Config toggle", () => {
  const m = withDefect(mm => { mm.config.hglCrownCeilingRule = "whatever"; });
  assert.equal(only(m, "INT-001")[0].severity, "fail");
  assert.equal(only(cleanModel(), "INT-001")[0].severity, "pass");
});

test("INT-002 warns on an unrecognized contract version", () => {
  const m = withDefect(mm => { mm.config.contractVersion = 99; });
  assert.equal(only(m, "INT-002")[0].severity, "warn");
  assert.equal(only(cleanModel(), "INT-002")[0].severity, "pass");
});

test("INT-003 passes when the Config HGL method is HEC-22", () => {
  assert.equal(only(cleanModel(), "INT-003")[0].severity, "pass");
});

test("INT-003 warns on a pre-Spec-6 conservative HGL method label", () => {
  const m = withDefect(mm => { mm.config.hglMethod = "Conservative"; });
  const got = only(m, "INT-003");
  assert.equal(got[0].severity, "warn");
  assert.match(got[0].detail, /Spec 6/);
});

test("every INT rule degrades to info on a shape with no Config sheet", () => {
  const m = withDefect(mm => { mm._shape = "simple"; });
  for(const id of ["INT-001", "INT-002", "INT-003"]){
    const got = only(m, id);
    assert.equal(got[0].severity, "info", id + " should be info, got "
      + got[0].severity);
    assert.match(got[0].detail, /not evaluated/i);
  }
});

test("a legacy shape produces zero fail findings from the INT group", () => {
  const m = withDefect(mm => { mm._shape = "legacy-native"; });
  const fails = R.run(m, cleanRecomputed(m))
    .filter(f => f.category === "integrity" && f.severity === "fail");
  assert.equal(fails.length, 0);
});
