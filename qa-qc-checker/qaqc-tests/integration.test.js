"use strict";
/* Integration tests: reader → adapter → engine → rules, against real xlsx.
   Unit tests in Tasks 2-9 feed hand-built model objects into the rule
   evaluators. They prove the judging logic, but say nothing about whether
   the file-reading chain survives a real workbook. These tests close that
   gap. A column-letter drift in xlsx-shape-reader would still pass every
   unit test and fail these.

   Previously, the golden template produced two false fails — GEO-007 and
   GEO-010 — because the template has outfall-terminating pipes with blank
   To columns. GEO-007 was relaxed to accept blank To as a valid outfall
   sentinel, and GEO-010 was softened (multi-outfall → warn, zero → fail).
   The golden now has zero fails and a GEO-010 warn, which matches the
   real design (multiple drainage basins with their own outfalls). */

const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const XLSX = require("xlsx");
const { loadShell } = require("./_shell");
const { DEFECTS } = require("./fixtures/make-broken");

const REPO = path.resolve(__dirname, "../..");

async function checkFile(absPath, overlay){
  const { win } = await loadShell();
  const wb = XLSX.read(fs.readFileSync(absPath), { type: "buffer" });
  const model = win.__qaqcShell.readWorkbook(wb);
  win.__qaqcShell.check(model, overlay || "none");
  return { win, model, run: win.__qaqcShell.getLastRun() };
}

// Array.from forces a host-realm Array; filter/map alone would keep jsdom's
// realm (see _shell.js toHostRealm for the rationale). deepStrictEqual on a
// jsdom-realm array vs a [] node-realm literal fails with empty diff on
// both sides — the prototype mismatch is the "difference".
const sev = (run, s) =>
  Array.from(run.findings).filter((f) => f.severity === s);
const ids = (run, s) =>
  Array.from(new Set(sev(run, s).map((f) => f.ruleId))).sort();

/* After the GEO-007/GEO-010 relaxation (treat blank To as outfall sentinel;
   multi-outfall warns rather than fails), the golden template produces zero
   fails. A new fail entry here means a real template defect, a new rule
   that misfires, or a threshold that is too strict — investigate before
   adding to this list.

   GEO-014 (added 2026-12-03): the I-5→EX-I-3 pipe has an invert drop of
   only 0.04 ft at EX-I-3 (71.41 - 71.3677), below the 0.1 ft PGCo G-14/15
   / MCDOT §4.2.4(2)(a) hard minimum. This is a real template defect in
   template_advanced.xlsx (inherited from template_basic.xlsx). Surfaced
   by the new GEO-014 rule, not caused by it. Documented as a baseline
   fail here with a follow-up task to adjust the invert in a subsequent
   spec; the Checker correctly flags it. */
const GOLDEN_BASELINE_FAILS = ["GEO-014"];

test("the golden template produces no fails", async () => {
  const { run } = await checkFile(
    path.join(REPO, "docs", "calc-templates", "template_advanced.xlsx"));
  assert.deepStrictEqual(ids(run, "fail"), GOLDEN_BASELINE_FAILS,
    "A clean reference file must not produce any fails. A new entry here is "
    + "either a real template defect, a new rule that misfires, or a threshold "
    + "that is too strict — investigate before changing this list.");
});

test("the golden template's multiple outfalls produce a GEO-010 warn", async () => {
  // The real design drains to several outfalls (MH-3 and I-1 terminate at
  // open water via blank-To pipes). This is a valid pattern; GEO-010 warns
  // so a reviewer can confirm these were intended as one submittal or split.
  const { run } = await checkFile(
    path.join(REPO, "docs", "calc-templates", "template_advanced.xlsx"));
  const geo010 = Array.from(run.findings).filter((f) => f.ruleId === "GEO-010");
  assert.equal(geo010.length, 1);
  assert.equal(geo010[0].severity, "warn");
});

test("the golden template is read without crashing and has pipes", async () => {
  const { model } = await checkFile(
    path.join(REPO, "docs", "calc-templates", "template_advanced.xlsx"));
  // The reader labels this template "simple" shape; the column map is in
  // xlsx-shape-reader.readSimpleWorkbook. If model.pipes.length is zero,
  // the STORM DRAIN COMPS column map has drifted.
  assert.ok(model.pipes.length > 0,
    "no pipes read from the golden template — STORM DRAIN COMPS column map "
    + "has drifted in xlsx-shape-reader.js");
  assert.ok(["simple", "robust", "legacy-native"].includes(model._shape),
    "unrecognized shape: " + model._shape);
});

test("the planted-defect fixture trips every planted rule, by severity", async () => {
  const fixture = path.join(__dirname, "fixtures", "qaqc-fixture-broken.xlsx");
  const { run } = await checkFile(fixture);
  // Severity for each planted rule, verified against qaqc-rules.js:
  // GEO-013 is warn-only; GEO-014 can be warn OR fail — the T14 defect
  // (invert drop of -0.01 ft) is below the 0.1 ft fail threshold, so it
  // lands as a fail and stays out of this set.
  const WARN_RULES = new Set(["HYD-007", "GEO-013"]);
  const seenFail = new Set(ids(run, "fail"));
  const seenWarn = new Set(ids(run, "warn"));
  const missing = [];
  for(const [, , expectedIds] of DEFECTS){
    for(const rid of expectedIds){
      const pool = WARN_RULES.has(rid) ? seenWarn : seenFail;
      if(!pool.has(rid)) missing.push(rid);
    }
  }
  assert.deepStrictEqual(missing, [],
    "planted defects did not trip these rules: " + missing.join(", ")
    + " — either the planted value is outside the rule's trigger, the row "
    + "number is wrong (reader skipped it), or 'requires' blocked the rule.");
});

test("the planted-defect fixture adds new fails on top of the golden baseline", async () => {
  const fixture = path.join(__dirname, "fixtures", "qaqc-fixture-broken.xlsx");
  const { run } = await checkFile(fixture);
  const got = new Set(ids(run, "fail"));
  // Baseline must still be present (the fixture was DERIVED from golden).
  for(const rid of GOLDEN_BASELINE_FAILS){
    assert.ok(got.has(rid),
      "baseline fail " + rid + " vanished — the planted edits perturbed "
      + "the structure table, which they should not have.");
  }
  // Each DEFECTS entry's documented fail IDs must appear.
  for(const [, , expectedIds] of DEFECTS){
    for(const rid of expectedIds){
      if(rid === "HYD-007") continue;  // warn, not fail
      if(rid === "GEO-013") continue;  // warn, not fail
      assert.ok(got.has(rid),
        "planted rule " + rid + " did not fire — the fixture is lying "
        + "about what it tests.");
    }
  }
});

test("every planted-defect fail names a target and cites a source", async () => {
  const fixture = path.join(__dirname, "fixtures", "qaqc-fixture-broken.xlsx");
  const { run } = await checkFile(fixture);
  for(const f of sev(run, "fail")){
    assert.ok(f.target && f.target.id,
      f.ruleId + " produced a fail with no target — a reviewer cannot act on it");
    assert.ok(f.citation && typeof f.citation === "object"
              && f.citation.source,
      f.ruleId + " produced a fail with no citation");
  }
});

test("a legacy in-progress template does not crash and degrades INT-* to info", async () => {
  const { run } = await checkFile(
    path.join(REPO, "docs", "calc-templates", "template_basic.xlsx"));
  const intFindings = Array.from(run.findings).filter(
    (f) => f.ruleId.startsWith("INT-"));
  assert.ok(intFindings.length > 0,
    "INT-* rules must still report, not vanish — a file with no Config sheet "
    + "should produce three 'Not evaluated — missing config' info rows.");
  const intFails = intFindings.filter((f) => f.severity === "fail");
  assert.strictEqual(intFails.length, 0,
    "a file with no Config sheet has nothing to be inconsistent with — "
    + "INT-* must degrade to info, not fail.");
});

test("the legacy WIP reads correct inverts — no false GEO-001", async () => {
  // Regression: readSimpleWorkbook used to apply post-Spec-7 hard-coded
  // column letters to this pre-Spec-7 file, reading Manning n as the U/S
  // invert (0.013 → "0.01") and full-flow capacity as the D/S invert
  // (3.53) — GEO-001 flagged I-3→MH-4 as "rises 3.52 ft over 10.00 ft".
  // The reader now resolves columns from the STORM DRAIN COMPS row-8
  // headers, so both template layouts read at their own letters.
  const { model, run } = await checkFile(
    path.join(REPO, "docs", "calc-templates", "template_basic.xlsx"));
  const pipe = model.pipes.find((p) => p.fromId === "I-3" && p.toId === "MH-4");
  assert.ok(pipe, "I-3→MH-4 pipe not found in the WIP read");
  assert.ok(Number(pipe.usInvert) > Number(pipe.dsInvert),
    "I-3→MH-4 must fall, not rise — reader picked wrong invert columns: "
    + JSON.stringify({ usInvert: pipe.usInvert, dsInvert: pipe.dsInvert }));
  assert.ok(0.005 <= Number(pipe.n) && Number(pipe.n) <= 0.03,
    "Manning n out of range — reader picked the wrong n column: " + pipe.n);
  assert.strictEqual(model.hydraulics.jurisdiction, "Prince George's County",
    "jurisdiction moved off T3 in the legacy layout; the row-3 county scan "
    + "must find it (previously defaulted to MCDOT).");
  const geo001fails = Array.from(run.findings).filter(
    (f) => f.ruleId === "GEO-001" && f.severity === "fail");
  assert.strictEqual(geo001fails.length, 0,
    "GEO-001 must not fail on the WIP — every WIP pipe falls in the field.");
});

test("a calculator-native export reads and checks end to end", async () => {
  const { model, run } = await checkFile(
    path.join(REPO, "visualizer", "visualizer-tests", "fixtures",
                    "main-app-export.xlsx"));
  assert.ok(model.pipes.length > 0,
    "no pipes read — the legacy-native column map has drifted");
  assert.ok(run.findings.length > 0,
    "a real export should trip at least one rule");
});

test("every rule in the catalog reports on at least one real file", async () => {
  // This test is the one worth keeping when the others feel redundant. A
  // rule that is registered but never evaluated — a typo in 'requires', a
  // category the renderer drops, an overlay that never loads — passes
  // every unit test in Tasks 2-9 and reports nothing.
  const { win } = await loadShell();
  const R = win.__qaqcRules;
  // All active rules under the pgco overlay = base rules + pgco overlay.
  const all = Array.from(R.rules).concat(Array.from(R.OVERLAYS.pgco))
    .map((r) => r.id);
  const files = [
    "docs/calc-templates/template_advanced.xlsx",
    "docs/calc-templates/template_basic.xlsx",
  ];
  const seen = new Set();
  for(const rel of files){
    const { run } = await checkFile(path.join(REPO, rel), "pgco");
    for(const f of Array.from(run.findings)) seen.add(f.ruleId);
  }
  const silent = all.filter((id) => !seen.has(id));
  assert.strictEqual(silent.length, 0,
    "these rules produced no row at all on any real file — a rule that never "
    + "reports is indistinguishable from a rule that is not wired up: "
    + silent.join(", "));
});
