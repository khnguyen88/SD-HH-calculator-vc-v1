# Spec 8a-pre — Calculator Test Suite Repair Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Take `tests/run-tests.mjs` from 88 pass / 27 fail to 98 pass / 0 fail, so Spec 8a's "zero behavior change, verified by the existing suites" acceptance becomes a meaningful claim.

**Architecture:** One additive production change (expose the two current workbook writers on `window.__sdc`), then 4 test repoints, 6 test rewrites, and 17 test deletions. No calculation logic changes.

**Tech Stack:** Node's built-in `node --test` runner, jsdom 25, SheetJS (`xlsx` 0.18.5). The suite loads the **built** `storm-drain-design-calculator.html`, so `node drainage-calculator/build.js` must run after every dev-file edit.

**Spec:** `docs/superpowers/specs/2026-11-28-spec8a-pre-test-suite-repair-design.md`

---

## Orientation — read this before Task 1

You are working in a storm drain design calculator. Three things will trip you up if nobody tells you:

1. **Never edit `drainage-calculator/storm-drain-design-calculator.html`.** It is generated. Edit
   `storm-drain-design-calculator-dev.html` and run `node drainage-calculator/build.js`. The test
   suite loads the *generated* file, so an edit with no build looks like an edit with no effect.
   This is the single most common wasted hour on this repo.

2. **The Excel export format changed in a prior commit and the tests did not.** The calculator used
   to build a workbook from scratch with row-oriented sheets named `Drainage Area`, `Pipe Sizing`,
   `Junction Structure`, `Inlet Spacing`. It now starts from a pre-built "golden" template workbook
   and writes individual cells into that template's sheets — `STORM DRAIN COMPS`, `C_FACTOR`,
   `Config`. The old sheet names no longer exist anywhere. When a test asserts
   `wb.Sheets["Junction Structure"]`, it is describing a format that is gone, not a renamed
   function.

3. **The two current writers are `async`.** `buildRobustWorkbook()` and `buildSimpleWorkbook()` both
   `await loadGoldenBase()`. Any test that calls one must be declared `async` and must `await`. A
   missing `await` gives you a Promise that passes `assert.ok(wb)` while asserting nothing — this
   plan therefore has you assert a concrete property of the workbook in every repaired test, never
   just its existence.

**Which writer to use:** always `buildRobustWorkbook`. `buildSimpleWorkbook` writes a strict subset
of the same cells and appends no extra sheets, so it can satisfy no assertion that Robust cannot.

---

## File Structure

| File | Change | Responsibility |
|---|---|---|
| `drainage-calculator/storm-drain-design-calculator-dev.html` | Modify line 7017-7031 (`window.__sdc`) | Add two symbols. Only production change in this plan. |
| `drainage-calculator/storm-drain-design-calculator.html` | Regenerated | Build output the suite loads. Never hand-edited. |
| `tests/run-tests.mjs` | Modify | 4 repoints, 6 rewrites, 17 deletions. |

No new files.

---

## Task 1: Expose the two current writers on `window.__sdc`

Every other task depends on this. Until it lands, 18 of the 27 failures cannot even be attempted.

**Files:**
- Modify: `drainage-calculator/storm-drain-design-calculator-dev.html:7031`
- Build: `drainage-calculator/build.js`
- Test: `tests/run-tests.mjs:35`

- [ ] **Step 1: Rewrite the `__sdc` surface test to name the real symbols**

This is test #2 (`__sdc exposes key functions`), currently at `tests/run-tests.mjs:35`. Replace the
whole test body:

```js
test("__sdc exposes key functions", () => {
  assert.equal(typeof sdc.computeTotalFlow, "function", "computeTotalFlow missing");
  assert.equal(typeof sdc.buildRobustWorkbook, "function", "buildRobustWorkbook missing");
  assert.equal(typeof sdc.buildSimpleWorkbook, "function", "buildSimpleWorkbook missing");
  assert.equal(typeof sdc.state, "object", "state missing");
});
```

The only change from the original is that the single `buildWorkbook` line becomes two lines naming
the writers that actually exist.

- [ ] **Step 2: Run it to confirm it fails for the right reason**

```bash
cd tests && node --test --test-name-pattern="__sdc exposes key functions" run-tests.mjs
```

Expected: FAIL with `buildRobustWorkbook missing`. If it fails with `computeTotalFlow missing`
instead, the jsdom harness did not finish booting the app and you have a different problem — stop
and investigate before continuing.

- [ ] **Step 3: Add the two symbols to the export object**

In `drainage-calculator/storm-drain-design-calculator-dev.html`, find the last line of the
`window.__sdc` object literal (line 7031):

```js
  kAhFromAngle, resolveStructureCategory, STRUCTURE_CATALOG };
```

Replace it with:

```js
  kAhFromAngle, resolveStructureCategory, STRUCTURE_CATALOG,
  buildRobustWorkbook, buildSimpleWorkbook };
```

Purely additive. No existing key is touched, so no currently-passing test can be affected.

- [ ] **Step 4: Build, then run the test again**

```bash
node drainage-calculator/build.js
cd tests && node --test --test-name-pattern="__sdc exposes key functions" run-tests.mjs
```

Expected: PASS. If it still fails, you skipped the build — that is step one of debugging anything
in this repo.

- [ ] **Step 5: Commit**

```bash
git add drainage-calculator/storm-drain-design-calculator-dev.html \
        drainage-calculator/storm-drain-design-calculator.html \
        tests/run-tests.mjs
git commit -m "test(calc): expose buildRobustWorkbook/buildSimpleWorkbook on __sdc"
```

---

## Task 2: Repoint the four tests whose assertions still hold

These four assert things the current writer genuinely still does. Only the function name and the
`async` plumbing change. Do them one at a time and verify each individually — a batch failure here
is ambiguous and the spec's Risk 1 says a substantive failure is a real finding to report, not an
assertion to relax.

**Files:**
- Modify: `tests/run-tests.mjs:362`, `:700`, `:719`, `:1294`

- [ ] **Step 1: Repoint #36 — Rainfall Settings sheet keys**

At `tests/run-tests.mjs:362`. `Rainfall Settings` is appended only by the Robust writer
(dev HTML line 6414), so this is the one test that *requires* Robust rather than merely preferring
it. Replace the whole test:

```js
test("buildRobustWorkbook: Rainfall Settings sheet exists with correct keys", async () => {
  const wb = await sdc.buildRobustWorkbook();
  assert.ok(wb.SheetNames.includes("Rainfall Settings"), "Rainfall Settings sheet missing");
  const ws = wb.Sheets["Rainfall Settings"];
  const XLSX = window.XLSX;
  const aoa = XLSX.utils.sheet_to_json(ws, {header:1, defval:""});
  const keys = aoa.map(r => r[0]);
  assert.ok(keys.includes("Rainfall Source"), "Rainfall Source row missing");
  assert.ok(keys.includes("Pipe & HGL Design Storm"), "Pipe storm row missing");
  assert.ok(keys.includes("Inlet Design Storm"), "Inlet storm row missing");
});
```

- [ ] **Step 2: Verify #36 passes**

```bash
cd tests && node --test --test-name-pattern="Rainfall Settings sheet exists" run-tests.mjs
```

Expected: PASS, 1 test.

- [ ] **Step 3: Repoint #73 — OOXML `t='str'` check**

At `tests/run-tests.mjs:700`. The assertion walks every sheet in the workbook and is entirely
sheet-name-agnostic, so only the first line changes. Replace:

```js
  const wb = sdc.buildWorkbook();
```

with:

```js
  const wb = await sdc.buildRobustWorkbook();
```

and change the test's callback from `() => {` to `async () => {`. The full repaired test:

```js
test("OOXML: no t='str' cell without a formula (bookSST compliance)", async () => {
  const wb = await sdc.buildRobustWorkbook();
  const buf = window.XLSX.write(wb, { bookType: "xlsx", type: "array", bookSST: true });
  const wbRead = XLSX_NODE.read(buf, { type: "array" });
  const violations = [];
  for (const sheetName of wbRead.SheetNames) {
    const ws = wbRead.Sheets[sheetName];
    for (const addr of Object.keys(ws)) {
      if (addr.startsWith("!")) continue;
      const cell = ws[addr];
      if (cell.t === "str" && !cell.f) {
        violations.push(`${sheetName}!${addr}`);
      }
    }
  }
  assert.deepEqual(violations, [],
    "Cells with t='str' and no formula (spec-invalid): " + violations.slice(0,5).join(", "));
});
```

- [ ] **Step 4: Verify #73 passes**

```bash
cd tests && node --test --test-name-pattern="no t='str' cell without a formula" run-tests.mjs
```

Expected: PASS.

If it FAILS listing violating cells, **stop and report**. That means the golden template or the
current writer emits spec-invalid cells (CLAUDE.md: export must use `bookSST: true` or files are
spec-invalid). That is a real product bug this repair just uncovered — it is not something to work
around by loosening the assertion.

- [ ] **Step 5: Repoint #74 — shared-string cells present**

At `tests/run-tests.mjs:719`. Same single-line change plus `async`:

```js
test("OOXML: shared-string cells present (bookSST:true worked)", async () => {
  const wb = await sdc.buildRobustWorkbook();
  const buf = window.XLSX.write(wb, { bookType: "xlsx", type: "array", bookSST: true });
  const wbRead = XLSX_NODE.read(buf, { type: "array" });
  let foundSst = false;
  outer: for (const sheetName of wbRead.SheetNames) {
    const ws = wbRead.Sheets[sheetName];
    for (const addr of Object.keys(ws)) {
      if (addr.startsWith("!")) continue;
      if (ws[addr].t === "s") { foundSst = true; break outer; }
    }
  }
  assert.ok(foundSst, "No shared-string (t='s') cells found — bookSST may not be active");
});
```

- [ ] **Step 6: Verify #74 passes**

```bash
cd tests && node --test --test-name-pattern="shared-string cells present" run-tests.mjs
```

Expected: PASS.

- [ ] **Step 7: Repoint #102 — the visualizer drift guard**

This is the most valuable test in the file and the one guard this repair genuinely restores. It
exports a workbook, feeds the bytes through the **visualizer's real xlsx import path**, and compares
the result field-by-field against the JSON handoff payload built from the same live state. It
therefore exercises `computeStructureCalc` and `calcPipeRow` end to end on both sides.

The change is in the shared helper at `tests/run-tests.mjs:1293`, not in the test body. Replace:

```js
async function importExportedWorkbook(viz){
  const ab = window.XLSX.write(sdc.buildWorkbook(), { bookType:"xlsx", type:"array", bookSST:true });
```

with:

```js
async function importExportedWorkbook(viz){
  const wb = await sdc.buildRobustWorkbook();
  const ab = window.XLSX.write(wb, { bookType:"xlsx", type:"array", bookSST:true });
```

The helper is already `async`, and test #102 already `await`s it, so no signature changes are needed
in the test itself.

- [ ] **Step 8: Verify #102 passes**

```bash
cd tests && node --test --test-name-pattern="drift guard, HEC-22" run-tests.mjs
```

Expected: PASS.

If it fails on a `deepEqual` field mismatch, that is a genuine drift between the JSON payload and
the xlsx serialization of the same state — **report it, do not add the offending field to
`curatedImported`'s exclusion list.** Widening that exclusion list is exactly how this guard would
be silently hollowed out before Spec 8a relies on it.

- [ ] **Step 9: Commit**

```bash
git add tests/run-tests.mjs
git commit -m "test(calc): repoint four writer tests to buildRobustWorkbook"
```

---

## Task 3: Rewrite the three format-dependent tests

These assert real current behavior, but against cell addresses in the golden template rather than
header strings in a removed sheet.

**Files:**
- Modify: `tests/run-tests.mjs:478`, `:735`, `:984`

- [ ] **Step 1: Rewrite #47 — pipe inverts**

At `tests/run-tests.mjs:478`. The original asserted a `Pipe Sizing` sheet carried `US Invert (ft)`
and `DS Invert (ft)` header columns. That sheet is gone; the writer now puts the upstream invert in
`STORM DRAIN COMPS` column `S` and the downstream invert in column `T`, on rows starting at 10
(dev HTML lines 6445-6446, one row per pipe in `state.pipes` order). Replace the whole test:

```js
test("buildRobustWorkbook: pipe inverts land in STORM DRAIN COMPS S/T", async () => {
  const pipes = sdc.state.pipes;
  assert.ok(pipes.length > 0, "pre-condition: pipe rows must exist");
  const withInverts = pipes.findIndex(p =>
    p.upstreamInvert !== "" && p.upstreamInvert != null &&
    p.downstreamInvert !== "" && p.downstreamInvert != null);
  assert.ok(withInverts >= 0, "pre-condition: at least one pipe must have both inverts set");

  const wb = await sdc.buildRobustWorkbook();
  const ws = wb.Sheets["STORM DRAIN COMPS"];
  assert.ok(ws, "STORM DRAIN COMPS sheet missing");

  const row = withInverts + 10;
  const us = ws["S" + row];
  const ds = ws["T" + row];
  assert.ok(us, "upstream invert cell S" + row + " not written");
  assert.ok(ds, "downstream invert cell T" + row + " not written");
  isClose(us.v, parseFloat(pipes[withInverts].upstreamInvert), 0.0001,
    "S" + row + " must carry the upstream invert");
  isClose(ds.v, parseFloat(pipes[withInverts].downstreamInvert), 0.0001,
    "T" + row + " must carry the downstream invert");
});
```

The two pre-condition assertions matter: without them, a seed-state change that drops pipe inverts
would turn this into a test that silently verifies nothing.

- [ ] **Step 2: Verify #47 passes**

```bash
cd tests && node --test --test-name-pattern="pipe inverts land in STORM DRAIN COMPS" run-tests.mjs
```

Expected: PASS. If the pre-condition fails, read the seed state in the dev HTML and pick a pipe that
does have inverts, or set them in the test before building.

- [ ] **Step 3: Rewrite #75 — round-trip row placement**

At `tests/run-tests.mjs:735`. The original counted data rows on three removed sheets. A row *count*
is no longer the right assertion anyway: the golden template arrives with its own content, so
counting non-empty rows cannot distinguish template content from written content.

Assert placement instead — every live pipe's endpoint labels and every live drainage area's
structure ID must appear at their expected address. This is strictly stronger than the original
count. Pipes write `A{i+10}` / `B{i+10}` on `STORM DRAIN COMPS` (dev HTML lines 6437-6438);
drainage writes `B{i+6}` on `C_FACTOR` (line 6463). Replace the whole test:

```js
test("round-trip: every live row is written at its expected golden-template address", async () => {
  const before = {
    drainage:   sdc.state.drainage.length,
    structures: sdc.state.structures.length,
    pipes:      sdc.state.pipes.length,
  };
  assert.ok(before.drainage > 0,   "pre-condition: drainage rows must exist");
  assert.ok(before.structures > 0, "pre-condition: structure rows must exist");
  assert.ok(before.pipes > 0,      "pre-condition: pipe rows must exist");

  const wb  = await sdc.buildRobustWorkbook();
  const buf = window.XLSX.write(wb, { bookType: "xlsx", type: "array", bookSST: true });
  const wbCheck = window.XLSX.read(new Uint8Array(buf), { type: "array", cellFormula: false });

  const comps = wbCheck.Sheets["STORM DRAIN COMPS"];
  const cf    = wbCheck.Sheets["C_FACTOR"];
  assert.ok(comps, "STORM DRAIN COMPS sheet missing from exported workbook");
  assert.ok(cf,    "C_FACTOR sheet missing from exported workbook");

  // Pipes: one row each from row 10 down, from-label in A, to-label in B.
  let pipesChecked = 0;
  sdc.state.pipes.forEach((p, i) => {
    const row = i + 10;
    if (row > 98) return;                       // writer's own cap (dev HTML line 6432)
    const expectFrom = (sdc.findStructure(p.fromStructureId) || {}).structureId
                       || p.fromStructureId || "";
    if (!expectFrom) return;
    const cell = comps["A" + row];
    assert.ok(cell, `pipe ${i} from-label not written at A${row}`);
    assert.equal(String(cell.v), String(expectFrom),
      `pipe ${i} from-label at A${row}: got ${cell.v}, expected ${expectFrom}`);
    pipesChecked++;
  });
  assert.equal(pipesChecked, Math.min(before.pipes, 89),
    "every live pipe must be written to STORM DRAIN COMPS");

  // Drainage areas: one row each from row 6 down, structure ID in B.
  let daChecked = 0;
  sdc.state.drainage.forEach((d, i) => {
    const row = i + 6;
    if (row > 88) return;                       // writer's own cap (dev HTML line 6462)
    if (!d.structureId) return;
    const cell = cf["B" + row];
    assert.ok(cell, `drainage ${i} structureId not written at C_FACTOR!B${row}`);
    assert.equal(String(cell.v), String(d.structureId),
      `drainage ${i} at B${row}: got ${cell.v}, expected ${d.structureId}`);
    daChecked++;
  });
  assert.equal(daChecked, Math.min(before.drainage, 83),
    "every live drainage area must be written to C_FACTOR");
});
```

The `89` and `83` caps come from the writers' own `if(row > 98) return;` and `if(row > 88) return;`
guards: rows 10..98 is 89 pipe slots, rows 6..88 is 83 drainage slots.

- [ ] **Step 4: Verify #75 passes**

```bash
cd tests && node --test --test-name-pattern="every live row is written at its expected" run-tests.mjs
```

Expected: PASS.

If a label mismatches, check whether the seed state has a pipe whose `fromStructureId` does not
resolve through `findStructure` — the writer falls back to the raw ID in that case and so does this
test, so they should agree.

- [ ] **Step 5: Rewrite #88 — HGL Method row value**

At `tests/run-tests.mjs:984`. The original set `state.hydraulics.hglMethod = "conservative"` and
expected the exported row to read `"Conservative"`. After Spec 6 the writer hardcodes `"HEC-22"`
(dev HTML line 6389) and ignores state entirely. The valuable assertion now is that it is
*unconditionally* `"HEC-22"` — which is what prevents the dead "conservative" label from creeping
back into the export. Replace the whole test:

```js
test("round-trip: HGL Method row is unconditionally HEC-22 on Rainfall Settings", async () => {
  const s0 = sdc.state;
  const orig = s0.hydraulics;
  // Even with a stale "conservative" value in state, the export must say HEC-22:
  // Spec 6 removed the second method, so there is nothing else it can legally be.
  s0.hydraulics = { hglMethod: "conservative" };
  let wb;
  try {
    wb = await sdc.buildRobustWorkbook();
  } finally {
    s0.hydraulics = orig;
  }
  const ws = wb.Sheets["Rainfall Settings"];
  assert.ok(ws, "Rainfall Settings sheet missing");
  const rows = window.XLSX.utils.sheet_to_json(ws, {header:1, raw:false, defval:""});
  const row = rows.find(r => String(r[0]).trim() === "HGL Method");
  assert.ok(row, "HGL Method row missing from Rainfall Settings sheet");
  assert.equal(String(row[1]).trim(), "HEC-22",
    "exported HGL Method must be HEC-22 regardless of state (Spec 6 removed the alternative)");
});
```

Note the `try`/`finally`: the original restored `s0.hydraulics` on the line after the build, which
would leak a mutated singleton into every later test if the build threw. Since the build is now
`async` and can reject, the restore must be in a `finally`.

- [ ] **Step 6: Verify #88 passes**

```bash
cd tests && node --test --test-name-pattern="HGL Method row is unconditionally" run-tests.mjs
```

Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add tests/run-tests.mjs
git commit -m "test(calc): rewrite format-dependent export tests against golden-template layout"
```

---

## Task 4: Rewrite the two Spec-6 single-method tests

Both still describe something true — there is now exactly one HGL method — so they are rewritten
rather than deleted. Each becomes a guard against the removed method coming back.

**Files:**
- Modify: `tests/run-tests.mjs:974`, `:1253`

- [ ] **Step 1: Rewrite #87 — `hglMethodFromLabel`**

At `tests/run-tests.mjs:974`. The function is now `function hglMethodFromLabel(_v){ return "hec22"; }`
(dev HTML line 2135) — it ignores its argument. The test should assert exactly that, including for
the label that used to map elsewhere. Replace the whole test:

```js
test("hglMethodFromLabel: every input maps to hec22 after Spec 6", () => {
  for (const input of ["HEC-22", "Conservative", "conservative", "Nonsense", "", null, undefined]) {
    assert.equal(sdc.hglMethodFromLabel(input), "hec22",
      "hglMethodFromLabel(" + JSON.stringify(input) + ") must be hec22 — Spec 6 removed "
      + "the both-end crown floor method, so no label may resolve to anything else");
  }
});
```

- [ ] **Step 2: Verify #87 passes**

```bash
cd tests && node --test --test-name-pattern="every input maps to hec22" run-tests.mjs
```

Expected: PASS.

- [ ] **Step 3: Rewrite #101 — visualizer payload method mapping**

At `tests/run-tests.mjs:1253`. The original asserted `hec22 → "hec22"` and
`conservative → "legacy-both-crown"`. The second mapping is dead. Keep the first and assert the
visualizer never receives the retired name. Replace the whole test:

```js
test("payload config maps HGL method to the single surviving visualizer name", () => {
  const prev = sdc.state.hydraulics.hglMethod;
  try {
    sdc.state.hydraulics.hglMethod = "hec22";
    assert.equal(sdc.buildVisualizerPayload().config.hglMethod, "hec22");
    // A stale "conservative" in state must not resurrect the retired visualizer
    // method name; Spec 6 removed that code path from the calculator.
    sdc.state.hydraulics.hglMethod = "conservative";
    assert.notEqual(sdc.buildVisualizerPayload().config.hglMethod, "legacy-both-crown",
      "legacy-both-crown was retired with Spec 6 and must never be emitted again");
  } finally {
    sdc.state.hydraulics.hglMethod = prev;
  }
});
```

- [ ] **Step 4: Verify #101 passes**

```bash
cd tests && node --test --test-name-pattern="single surviving visualizer name" run-tests.mjs
```

Expected: PASS.

If the second assertion fails — i.e. `buildVisualizerPayload` still emits `legacy-both-crown` when
state holds a stale `"conservative"` — that is a genuine Spec 6 cleanup miss in production code.
**Report it rather than inverting the assertion.** The correct fix would be removing that mapping
from `buildVisualizerPayload`, which is a production change and therefore outside 8a-pre's scope;
it needs a decision from the user first.

- [ ] **Step 5: Commit**

```bash
git add tests/run-tests.mjs
git commit -m "test(calc): rewrite HGL method tests for Spec 6 single-method behavior"
```

---

## Task 5: Delete the seventeen obsolete tests

Do this **last**, and only after Tasks 1-4 are green. Rationale: test #102 passing proves the export
path is intact end to end, which is what licenses deleting the narrower export assertions. Deleting
first would remove the evidence.

Delete each test in full — the `test(...)` call and its body. Also delete any helper used *only* by
deleted tests (see Step 3).

**Files:**
- Modify: `tests/run-tests.mjs`

- [ ] **Step 1: Delete the eleven removed-schema and removed-value tests**

Delete these by name. Line numbers are from the pre-repair file and will have shifted — match on the
test name string, not the line.

| Test name | Why it goes |
|---|---|
| `buildWorkbook: Drainage Area has CA column, no old i column` | `Drainage Area` sheet removed |
| `buildWorkbook: Inlet Spacing sheet has Linked Structure column` | `Inlet Spacing` sheet removed |
| `buildWorkbook: new structure fields present in Junction Structure sheet` | `Junction Structure` sheet removed |
| `round-trip: exported HGL elevation matches live computed value` | HGL values are no longer exported; the golden template computes them with Excel formulas that SheetJS does not evaluate |
| `Excel export: conservative HGL formula implements the conditional crown pin` | sheet, column, and formula all removed |
| `Excel export: HEC-22 export keeps the plain chain formula, no pin branch` | same sheet removed |
| `Excel export: cached HGL value is the pinned 101.00 (conservative) and 100.00 (HEC-22)` | Spec 6 removed the pin; sheet removed |
| `round-trip: exported Upstream EGL matches live computed EGL for every structure` | EGL values are no longer exported |
| `Excel export: Upstream EGL is a live formula Q+P^2/(2*32.2) on base and chained rows` | sheet and column R removed |
| `visualizer payload matches xlsx import (drift guard, Conservative)` | after Spec 6, a duplicate of the HEC-22 drift guard kept in Task 2 |
| `buildFormulasReferenceSheet: conservative pin note when the worked example pins` | the pin note was removed from the print sheet |

- [ ] **Step 2: Delete the six Spec-6 behavior tests**

| Test name | Why it goes |
|---|---|
| `HGL method: conservative pins HGL below crown to crown` | method removed |
| `HGL method: pinned elevation propagates upstream` | method removed |
| `HGL method: conservative applies to 25-yr override chain` | method removed |
| `HGL method: assumed-invert crown is still pinned and flagged` | method removed |
| `renderRainfall: HGL method selector present and bound to state` | the `rf:hglMethod` control was removed from the UI — grepping the dev HTML for `rf:hglMethod` returns nothing |
| `buildHglRowSheet: method label and pin note under conservative` | pin note removed |

Note that `buildHglRowSheet: no pin note under HEC-22` and
`buildHglDetailSheet: title carries method label` are **currently passing** and must be left alone.
They sit immediately after a test you are deleting, so read carefully before cutting.

- [ ] **Step 3: Remove helpers orphaned by the deletions**

Two helpers exist only to serve deleted tests. Check each with a grep before removing it — if
anything still calls it, leave it.

```bash
cd tests && grep -n "jsStructRowFor\|twoInflowPinFixture\|pinFixture" run-tests.mjs
```

- `jsStructRowFor` (defined around line 1051) reads `wb.Sheets["Junction Structure"]`. All three of
  its callers are being deleted, so delete it along with its explanatory comment block.
- `pinFixture` and `twoInflowPinFixture` — **check before deleting.** `pinFixture` is used by
  `buildHglRowSheet: no pin note under HEC-22` and `buildHglDetailSheet: title carries method
  label`, both of which survive. Expect to **keep** `pinFixture`. Delete `twoInflowPinFixture` only
  if the grep shows no remaining caller.

- [ ] **Step 4: Run the full calculator suite**

```bash
cd tests && node --test run-tests.mjs 2>&1 | tail -20
```

Expected:

```
# pass 98
# fail 0
```

If the count is not exactly 98, reconcile before continuing: 115 original − 17 deleted = 98. A
count of 99 means a deletion was missed; 97 means one was deleted twice or a passing test was cut
by accident. `git diff` the test file against `HEAD~1` and count the removed `test(` calls.

- [ ] **Step 5: Commit**

```bash
git add tests/run-tests.mjs
git commit -m "test(calc): delete 17 tests for removed export schema and Spec 6 HGL method"
```

---

## Task 6: Verify all three suites and record the baseline

Spec 8a's entire acceptance is "these numbers do not move," so the numbers have to be recorded
somewhere durable rather than left in a terminal scrollback.

**Files:**
- Modify: `docs/superpowers/specs/2026-11-28-spec8a-calc-engine-extraction-design.md`

- [ ] **Step 1: Run the calculator suite**

```bash
cd tests && node --test run-tests.mjs 2>&1 | tail -20
```

Expected: `# pass 98`, `# fail 0`.

- [ ] **Step 2: Run the visualizer suite**

```bash
cd visualizer/visualizer-tests && npm test 2>&1 | tail -20
```

Expected: `# pass 133`, `# fail 0` — unchanged. 8a-pre touched no visualizer file, so any movement
here means the `__sdc` addition had a side effect nobody predicted. Investigate rather than
accepting it.

- [ ] **Step 3: Run the template suite**

```bash
python -m pytest docs/template-analysis/ -q 2>&1 | tail -10
```

Expected: `87 passed, 5 skipped` — unchanged. Warnings about `pass_a.json` churn and `WIP_SHA256`
re-pinning are pre-existing and do not fail the run (backlog §4.4, §4.5).

- [ ] **Step 4: Record the confirmed baseline in the 8a spec**

In `docs/superpowers/specs/2026-11-28-spec8a-calc-engine-extraction-design.md`, replace the
`## Acceptance — strict` table's `Expected` column with the actual confirmed numbers, and add the
prerequisite line. Replace:

```markdown
| Suite | Command | Expected |
|---|---|---|
| Calculator | `node tests/run-tests.mjs` | identical pass count, identical values |
| Visualizer | `npm test` in `visualizer/visualizer-tests/` | identical pass count |
| Template | `pytest docs/template-analysis/` | identical pass count |
| Built output | `node drainage-calculator/build.js` | single file, opens offline, no 404 for `lib/calc-engine.js` |
```

with:

```markdown
**Prerequisite:** Spec 8a-pre must be complete. Against a red baseline this acceptance is
unverifiable, because a post-refactor failure cannot be distinguished from a pre-existing one.

| Suite | Command | Expected |
|---|---|---|
| Calculator | `node --test tests/run-tests.mjs` | **98 pass / 0 fail**, identical values |
| Visualizer | `npm test` in `visualizer/visualizer-tests/` | **133 pass / 0 fail** |
| Template | `pytest docs/template-analysis/` | **87 passed / 5 skipped** |
| Built output | `node drainage-calculator/build.js` | single file, opens offline, no 404 for `lib/calc-engine.js` |
```

If step 1-3 produced different numbers than these, use the numbers you actually measured — the
point is that the figures are real, not that they match this plan.

- [ ] **Step 5: Commit**

```bash
git add docs/superpowers/specs/2026-11-28-spec8a-pre-test-suite-repair-design.md \
        docs/superpowers/specs/2026-11-28-spec8a-calc-engine-extraction-design.md
git commit -m "docs(spec): record post-repair test baseline as Spec 8a's hold-steady target"
```

---

## Done when

- `node --test tests/run-tests.mjs` → 98 pass / 0 fail
- `npm test` in `visualizer/visualizer-tests/` → 133 pass / 0 fail
- `pytest docs/template-analysis/` → 87 passed / 5 skipped
- `window.__sdc` exposes `buildRobustWorkbook` and `buildSimpleWorkbook`
- The built `storm-drain-design-calculator.html` is regenerated and committed alongside the dev file
- Spec 8a's acceptance table names 98 as the exact figure to hold

## Report rather than work around

Three failures in this plan are findings, not obstacles. If you hit one, stop and surface it:

1. **#73 lists `t='str'` violations** — the export is spec-invalid per CLAUDE.md. Product bug.
2. **#102 fails on a field mismatch** — real drift between the JSON payload and the xlsx
   serialization. Do not add the field to `curatedImported`'s exclusion list.
3. **#101's second assertion fails** — `buildVisualizerPayload` still emits the retired
   `legacy-both-crown`. Fixing it is a production change outside this plan's scope.
