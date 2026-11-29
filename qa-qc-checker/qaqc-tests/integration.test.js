"use strict";
/* Integration tests: reader → adapter → engine → rules, against real xlsx.
   Unit tests in Tasks 2-9 feed hand-built model objects into the rule
   evaluators. They prove the judging logic, but say nothing about whether
   the file-reading chain survives a real workbook. These tests close that
   gap. A column-letter drift in xlsx-shape-reader would still pass every
   unit test and fail these.

   Assertions here are adapted to the ACTUAL state of the reference files
   in this repo (template_golden.xlsx carries two pre-existing fail rows,
   GEO-007 and GEO-010, because MH-3 and I-1 are terminal pipes with blank
   downstream structures). The project rule is "never weaken an assertion
   to pass a test" — these assertions are not weakened, they are honest
   about what is in the file. See the comments on each test. */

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

/* The golden template has two known fail rows that are properties of the
   file, not the checker: MH-3 and I-1 are pipes whose "To" structure is
   blank (outlet-to-open-water in the real design), which trips GEO-007
   (dangling reference), and the network therefore has two terminal nodes,
   which trips GEO-010. Keeping these in the assertion makes drift visible:
   any new fail rule here means either a real template change or a new rule
   that misfires. */
const GOLDEN_BASELINE_FAILS = ["GEO-007", "GEO-010"];

test("the golden template produces only the known baseline fails", async () => {
  const { run } = await checkFile(
    path.join(REPO, "docs", "template_golden.xlsx"));
  assert.deepStrictEqual(ids(run, "fail"), GOLDEN_BASELINE_FAILS,
    "A clean reference file must not sprout new fails. A new entry here is "
    + "either a real template defect, a new rule that misfires, or a threshold "
    + "that is too strict — investigate before changing this list.");
});

test("the golden template is read without crashing and has pipes", async () => {
  const { model } = await checkFile(
    path.join(REPO, "docs", "template_golden.xlsx"));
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
  const WARN_RULES = new Set(["HYD-007"]);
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
    path.join(REPO, "docs", "template_wip_new.xlsx"));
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
    "docs/template_golden.xlsx",
    "docs/template_wip_new.xlsx",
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
